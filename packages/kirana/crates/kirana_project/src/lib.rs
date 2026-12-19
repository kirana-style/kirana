//! The project façade (tier 3, KRN-CMP-008): the only crate hosts talk to. It owns the module
//! records, the cross-file export cache with provenance (KRN-CMP-004), the atom registry, the
//! stylesheet, project-wide diagnostics and precedence tracing.

mod analyze;
mod classes;
pub mod component;
mod describe;
mod export;
mod files;
mod inspect;
mod path;
mod registry;
mod resolve;
mod source_map;
mod trace;

use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use kirana_config::Config;
use kirana_diagnostics::{Diagnostic, apply_level};
use kirana_evaluator::{Context, Evaluator, Host, ImportName};
use kirana_ir::{Names, Value};
use kirana_shared::{Fs, FxHashMap, FxHashSet, hash64};
use rayon::prelude::*;

use path::{ModulePath, key};

pub use analyze::{
    Analysis, AtomUse, Finding, LayerSize, ModuleSize, ReuseBucket, ThemeUse, UnprovenRead, UnusedToken, layer_sizes,
};
pub use classes::ClassMap;
pub use describe::ConditionInfo;
pub use export::{
    Definition, DesignSystem, EntryExport, NamedExport, RecipeExport, RecipePartExport, StyleExport, ThemeExport,
    TokenExport,
};
pub use files::{SCRIPT_EXTENSIONS, Tree, absolute, collect_sources, plain_path};
pub use inspect::{Origin, RelationInfo, Site, SiteAtom, TokenInfo, split_light_dark};
pub use registry::ModuleRecord;
pub use source_map::MapOptions;
pub use trace::{RecipePart, TraceAnswer, TraceLine, TraceQuery};

/// The result of transforming one module.
#[derive(Debug, Clone, PartialEq)]
pub struct Transformed {
    /// `None` when the module is returned unchanged.
    pub code: Option<String>,
    pub map: Option<String>,
    pub diagnostics: Vec<Diagnostic>,
    /// Whether the stylesheet changed because of this module.
    pub css_changed: bool,
    /// Files whose exports this module read (for watchers).
    pub dependencies: Vec<PathBuf>,
    /// Whether this is the module's previous transform, answered again (`Project::reuse_transforms`).
    pub reused: bool,
    /// Whether the same source will be answered with this transform until the module or a file it
    /// read changes: reuse is on and every import resolved. A host may answer it again itself.
    pub reusable: bool,
    /// The session's hash epoch (`State::hash_epoch`) once the transform recorded the module's own
    /// hash, and as it ended. When both are equal no file the session knew changed while it ran,
    /// and a reusable transform is answered again for as long as the epoch holds, unless an
    /// invalidation or a removal names the module first. A host keeping answers keeps them while
    /// the epoch is the latest it has seen (D-085).
    pub began: u64,
    pub ended: u64,
}

/// What [`Project::invalidate_with_epochs`] did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Invalidation {
    /// The modules whose output may depend on the file, transitively (KRN-INT-009).
    pub affected: Vec<PathBuf>,
    /// Whether every reusable transform but the file's and the affected modules' is answered as
    /// before: no file appeared or disappeared, and no manifest changed.
    pub kept: bool,
    /// The hash epoch before the call, and after it.
    pub before: u64,
    pub after: u64,
}

/// A compilation session.
pub struct Project {
    pub(crate) config: Config,
    pub(crate) names: Names,
    /// `names` marking what the compiler writes, for a dense build (D-084).
    pub(crate) marked: Names,
    /// Whether transforms write marked names: set by a host building with dense names.
    pub(crate) dense: std::sync::atomic::AtomicBool,
    /// Whether a transform of unchanged input returns the previous one (`Project::reuse_transforms`).
    pub(crate) reuse: std::sync::atomic::AtomicBool,
    /// Whether every source file was compiled (`compile_paths`), as `kirana-style check` and the
    /// language server do. A bundler build compiles only what it reaches, so it cannot tell that an
    /// exported relation has no reader (D-090).
    pub(crate) walked: std::sync::atomic::AtomicBool,
    /// Whether `build` compiles one file after another on the calling thread (`Project::compile_serially`).
    pub(crate) serial: std::sync::atomic::AtomicBool,
    /// Whether every entry records how it was written: on for `export --definitions`, which
    /// alone reads the record, and off in a build, which would pay for a record per declaration.
    pub(crate) record_written: std::sync::atomic::AtomicBool,
    /// What the session did (`Project::work`), counted without a lock: a count takes no turn at
    /// `state`, where a transform on another thread may be writing.
    pub(crate) work: Counters,
    pub(crate) root: PathBuf,
    pub(crate) fs: resolve::Files,
    /// Made the first time an import is resolved ([`Project::resolvers`]).
    pub(crate) resolvers: std::sync::OnceLock<resolve::Resolvers>,
    /// Why each importing file's tsconfig could not be loaded, where one could not, cleared with
    /// `resolutions`.
    pub(crate) unread_tsconfigs: RwLock<FxHashMap<ModulePath, String>>,
    /// What each specifier resolved to from each importing file (`Project::resolved`), cleared
    /// with the resolver's own cache.
    pub(crate) resolutions: RwLock<FxHashMap<ModulePath, FxHashMap<String, Option<PathBuf>>>>,
    pub(crate) state: RwLock<State>,
    /// `css()` and `recipe()` values compiled from source written out in full, by that source, with
    /// the values of the bindings it reads. Such a value depends on nothing
    /// else a later change in the session can touch, so it is never cleared: the evaluator compares
    /// the bindings before it answers from one.
    pub(crate) styles: RwLock<FxHashMap<String, Value>>,
    /// The configuration's `extraProperties`, known while a module of this project is evaluated
    /// (D-135); `None` when it lists none.
    pub(crate) extra_properties: Option<Arc<[String]>>,
}

/// What the project knows about one `package.json`.
#[derive(Debug, Clone, Default)]
pub(crate) struct PackageInfo {
    pub name: String,
    pub kirana: bool,
}

#[derive(Default)]
pub(crate) struct State {
    pub modules: FxHashMap<ModulePath, ModuleRecord>,
    pub exports: FxHashMap<ModulePath, Arc<resolve::ExportsEntry>>,
    pub hashes: FxHashMap<ModulePath, u64>,
    /// Moves on whenever a hash in `hashes` changes or is forgotten (a module transformed with
    /// other source, a file invalidated); a new entry moves nothing. A cached result verified
    /// against every file it read at one epoch (`Reusable::verified`, `ExportsEntry::verified`) is
    /// still current while the epoch holds, and is not verified file by file again.
    pub hash_epoch: u64,
    pub packages: FxHashMap<ModulePath, PackageInfo>,
    pub tokens: FxHashMap<String, Arc<kirana_ir::TokenDef>>,
    pub keyframes: FxHashMap<String, Arc<kirana_ir::KeyframesDef>>,
    pub position_tries: FxHashMap<String, Arc<kirana_ir::PositionTryDef>>,
    pub view_transitions: FxHashMap<String, Arc<kirana_ir::ViewTransitionDef>>,
    pub counter_styles: FxHashMap<String, Arc<kirana_ir::CounterStyleDef>>,
    /// dependency → modules whose output used its exports.
    pub importers: FxHashMap<ModulePath, FxHashSet<ModulePath>>,
    /// module → the files its last compile read, sorted: what it stops importing leaves `importers`,
    /// so an edit there no longer compiles it again.
    pub imports: FxHashMap<ModulePath, Vec<PathBuf>>,
    /// file → the names its last evaluation defined (variable tokens, keyframes, position-try
    /// fallbacks, view transitions, counter styles), and name → the files defining it. A name no
    /// file defines any more leaves the registries: a content-hashed name changes with every edit.
    pub definers: FxHashMap<String, Vec<String>>,
    pub defined_by: FxHashMap<String, FxHashSet<String>>,
    /// Modules whose last compile had an import that did not resolve: a file created since may be
    /// the one it names.
    pub unresolved: FxHashSet<ModulePath>,
    /// `(package, namespace)` → files declaring that token namespace, from every evaluation.
    pub namespaces: std::collections::BTreeMap<(String, String), std::collections::BTreeSet<String>>,
    /// Module → the token groups, as `(package, namespace)`, its last compile declared or imported
    /// a binding of: the groups in use, which `token-namespace-shared` weighs.
    pub groups: FxHashMap<ModulePath, std::collections::BTreeSet<(String, String)>>,
    /// Relation marker → `(name, files declaring it)`. A relation is identified by package and name,
    /// so two modules declaring one name share a marker (`relation-name-collision`).
    pub relations: std::collections::BTreeMap<String, (String, std::collections::BTreeSet<String>)>,
    /// File → `(package, tokens it declares)`, for tooling.
    pub catalogue: std::collections::BTreeMap<String, (String, Vec<kirana_evaluator::TokenEntry>)>,
    /// Dense-name codes assigned so far (D-084), and whether a module changed since they were.
    pub dense: kirana_ir::dense::DenseNames,
    pub dense_stale: bool,
    /// Codes of the definitions finished stylesheets named alone (D-084).
    pub dense_definitions: kirana_ir::dense::DenseDefinitions,
    /// The last transform of each module, when transforms are reused (`Project::reuse_transforms`).
    pub reused: FxHashMap<ModulePath, Arc<Reusable>>,
    /// Whether compiling each module adds nothing to the build (D-118): no rule, relation or
    /// diagnostic. A module's compile reads others, so every change clears it.
    pub inert: FxHashMap<ModulePath, bool>,
    /// Bumped whenever a module's record or a declaration changes. The stylesheet and the
    /// project's diagnostics hold from one bump to the next, so they are kept with the revision
    /// they were computed at.
    pub revision: u64,
    pub cached: registry::Cached,
    /// The atoms, marker dependencies and unfolds of every record, kept with `modules`.
    pub index: registry::AtomIndex,
    /// Where each class is produced, kept with `modules` once a tool has asked (`Project::origins`).
    pub origins: inspect::OriginIndex,
}

impl State {
    /// Records the content hash of `path`. A hash that changes moves `hash_epoch` on, so what was
    /// verified against the old one is verified again; a new one moves nothing.
    pub(crate) fn set_hash(&mut self, path: &Path, hash: u64) {
        if self.hashes.insert(ModulePath::new(path), hash).is_some_and(|previous| previous != hash) {
            self.hash_epoch += 1;
        }
    }

    /// Records `record` for `path`, keeping the atom and origin indexes in step; returns the record
    /// it replaced.
    pub(crate) fn put_module(&mut self, names: &Names, path: &Path, record: ModuleRecord) -> Option<ModuleRecord> {
        let previous = self.modules.remove(&*key(path));
        self.index.replace(path, previous.as_ref(), &record);
        self.origins.replace(names, path, previous.as_ref(), Some(&record));
        self.modules.insert(ModulePath::new(path), record);
        previous
    }

    /// Forgets the record for `path`, keeping the atom and origin indexes in step.
    pub(crate) fn take_module(&mut self, names: &Names, path: &Path) -> Option<ModuleRecord> {
        let previous = self.modules.remove(&*key(path))?;
        self.index.replace(path, Some(&previous), &ModuleRecord::default());
        self.origins.replace(names, path, Some(&previous), None);
        Some(previous)
    }

    /// Records what `path`'s compile read, taking back the edges of what it no longer imports and
    /// adding those of what it imports now; returns how many pairs of paths it compared. Both lists
    /// are kept sorted and walked side by side, so the comparisons stay within their two lengths: a
    /// module that reads thousands of files (every module a barrel's `export *` re-exports, in each
    /// of a thousand importers) is recorded again in linear time, and one that reads what it read
    /// before touches no edge.
    pub(crate) fn set_imports(&mut self, path: &Path, dependencies: &[PathBuf]) -> usize {
        // PERF: a module compiled again mostly reads what it read before, byte for byte the list kept,
        // sorted and without repeats: no edge moves, and no path is compared by its components.
        let names = |paths: &[PathBuf]| {
            paths.iter().map(|path| path.as_os_str()).eq(dependencies.iter().map(|path| path.as_os_str()))
        };
        if self.imports.get(&*key(path)).is_some_and(|previous| names(previous)) {
            return dependencies.len();
        }
        let previous = self.imports.remove(&*key(path)).unwrap_or_default();
        // A compile lists what it read sorted already (`ModuleHost::dependencies`), which sorting
        // finds in one pass.
        let mut current = dependencies.to_vec();
        current.sort_unstable();
        current.dedup_by(|a, b| a.as_os_str() == b.as_os_str());
        let (mut at, mut to, mut compared) = (0, 0, 0);
        loop {
            let order = match (previous.get(at), current.get(to)) {
                (Some(old), Some(new)) => {
                    compared += 1;
                    old.cmp(new)
                }
                (Some(_), None) => std::cmp::Ordering::Less,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (None, None) => break,
            };
            match order {
                // Read before and not now.
                std::cmp::Ordering::Less => {
                    let old = &previous[at];
                    let importers = self.importers.get_mut(&*key(old)).expect("recorded with the import");
                    importers.remove(&*key(path));
                    if importers.is_empty() {
                        self.importers.remove(&*key(old));
                    }
                    at += 1;
                }
                // Read now and not before.
                std::cmp::Ordering::Greater => {
                    self.importers.entry(ModulePath::new(&current[to])).or_default().insert(ModulePath::new(path));
                    to += 1;
                }
                std::cmp::Ordering::Equal => {
                    at += 1;
                    to += 1;
                }
            }
        }
        if !current.is_empty() {
            self.imports.insert(ModulePath::new(path), current);
        }
        compared
    }

    /// Records the names `file` defines now; one no file defines any more leaves the registries.
    pub(crate) fn set_definitions(&mut self, file: &str, names: Vec<String>) {
        let current: FxHashSet<&str> = names.iter().map(String::as_str).collect();
        for old in self.definers.remove(file).unwrap_or_default() {
            if current.contains(old.as_str()) {
                continue;
            }
            let files = self.defined_by.get_mut(&old).expect("recorded with the file");
            files.remove(file);
            if files.is_empty() {
                self.defined_by.remove(&old);
                self.tokens.remove(&old);
                self.keyframes.remove(&old);
                self.position_tries.remove(&old);
                self.view_transitions.remove(&old);
                self.counter_styles.remove(&old);
            }
        }
        for name in &names {
            self.defined_by.entry(name.clone()).or_default().insert(file.to_owned());
        }
        if !names.is_empty() {
            self.definers.insert(file.to_owned(), names);
        }
    }
}

/// A module's last transform, and what it depended on: the source, how it was parsed and written,
/// and every file its evaluation read, each with the hash it had.
pub(crate) struct Reusable {
    hash: u64,
    jsx: bool,
    marked: bool,
    maps: bool,
    provenance: Vec<(PathBuf, u64)>,
    output: Transformed,
    /// The `hash_epoch` the provenance was last verified at (`State::hash_epoch`).
    verified: std::sync::atomic::AtomicU64,
}

/// What the session did, for KRN-PERF-002.
///
/// They count the claim that work is proportional to styling, not to the dependency graph: most
/// modules carry no styles, and the prefilter keeps them from being parsed.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Work {
    /// Modules handed to `transform`.
    pub seen: u64,
    /// Of those, the ones the byte prefilter rejected without parsing (KRN-CMP-002).
    pub prefiltered: u64,
    /// Modules parsed for their own transform. Imported modules parsed for evaluation are counted
    /// by `resolved` instead.
    pub parsed: u64,
    /// Modules parsed to read another module's imports, after the cache missed.
    pub resolved: u64,
    /// Transforms answered from the module's previous transform (`Project::reuse_transforms`).
    pub reused: u64,
    /// `css()` and `recipe()` calls answered from one of the same source compiled earlier in the
    /// session, reading the same values.
    pub styles: u64,
    /// Imported modules compiled only to learn whether their import can go (D-118).
    pub answered: u64,
}

/// The counters behind [`Work`]: atomics, so a transform counts without taking the state's lock.
#[derive(Default)]
pub(crate) struct Counters {
    pub seen: std::sync::atomic::AtomicU64,
    pub prefiltered: std::sync::atomic::AtomicU64,
    pub parsed: std::sync::atomic::AtomicU64,
    pub resolved: std::sync::atomic::AtomicU64,
    pub reused: std::sync::atomic::AtomicU64,
    pub styles: std::sync::atomic::AtomicU64,
    pub answered: std::sync::atomic::AtomicU64,
    /// Lookups the walk deciding whether an import can go made in the modules it found (D-118): one
    /// for each module it reaches, however many it found before. Not in [`Work`]: a test holds it.
    pub checked: std::sync::atomic::AtomicU64,
}

impl Counters {
    pub fn count(counter: &std::sync::atomic::AtomicU64) {
        counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }
}

impl Project {
    /// Creates a session from resolved configuration JSON.
    pub fn new(config_json: &str, fs: Arc<dyn Fs>) -> Result<Project, Vec<Diagnostic>> {
        let config = Config::from_json(config_json)?;
        let names = Names { prefix: config.names.prefix.clone(), mark: false };
        let marked = Names { mark: true, ..names.clone() };
        let root = PathBuf::from(&config.root);
        Ok(Project {
            fs: resolve::Files::new(fs, root.clone()),
            resolvers: std::sync::OnceLock::new(),
            unread_tsconfigs: RwLock::default(),
            resolutions: RwLock::default(),
            names,
            marked,
            dense: std::sync::atomic::AtomicBool::new(false),
            reuse: std::sync::atomic::AtomicBool::new(false),
            walked: std::sync::atomic::AtomicBool::new(false),
            serial: std::sync::atomic::AtomicBool::new(false),
            record_written: std::sync::atomic::AtomicBool::new(false),
            root,
            extra_properties: (!config.extra_properties.is_empty()).then(|| config.extra_properties.as_slice().into()),
            config,
            state: RwLock::default(),
            styles: RwLock::default(),
            work: Counters::default(),
        })
    }

    /// The session's resolvers, made the first time an import is resolved: they read whether a
    /// Plug'n'Play manifest governs the root, which a session that resolves nothing never asks.
    pub(crate) fn resolvers(&self) -> &resolve::Resolvers {
        self.resolvers.get_or_init(|| resolve::Resolvers::new(self.fs.plug_n_play()))
    }

    /// Whether entries record how they were written.
    pub(crate) fn records_written(&self) -> bool {
        self.record_written.load(std::sync::atomic::Ordering::Relaxed)
    }

    /// From now on every entry records how it was written, for `export --definitions`. What
    /// the session evaluated without the record (module exports, reused transforms, the literal-style
    /// cache, the import answers) is dropped, so the next compile builds it with the record.
    pub fn record_written(&self) {
        if self.record_written.swap(true, std::sync::atomic::Ordering::Relaxed) {
            return;
        }
        self.styles.write().expect("not poisoned").clear();
        let mut state = self.state.write().expect("not poisoned");
        state.exports.clear();
        state.reused.clear();
        state.inert.clear();
        state.revision += 1;
    }

    /// What this session has done so far.
    pub fn work(&self) -> Work {
        let load = |counter: &std::sync::atomic::AtomicU64| counter.load(std::sync::atomic::Ordering::Relaxed);
        Work {
            seen: load(&self.work.seen),
            prefiltered: load(&self.work.prefiltered),
            parsed: load(&self.work.parsed),
            resolved: load(&self.work.resolved),
            reused: load(&self.work.reused),
            styles: load(&self.work.styles),
            answered: load(&self.work.answered),
        }
    }

    /// Moves on whenever a module's record or a declaration changes: what a tool computed from the
    /// session's records holds while it stands.
    pub fn revision(&self) -> u64 {
        self.state.read().expect("not poisoned").revision
    }

    /// The configuration in use.
    pub fn config(&self) -> &Config {
        &self.config
    }

    /// Runs `body` with the properties the configuration lists (`extraProperties`, D-135) known on
    /// this thread, as every module the project evaluates runs: a tool that asks whether a name is a
    /// property outside a compile (a codemod) asks inside this.
    pub fn with_extra_properties<R>(&self, body: impl FnOnce() -> R) -> R {
        kirana_css_data::with_extra_properties(self.extra_properties(), body)
    }

    /// The properties the configuration lists (`extraProperties`, D-135), or `None` when it lists none.
    pub fn extra_properties(&self) -> Option<&Arc<[String]>> {
        self.extra_properties.as_ref()
    }

    /// The project root, as configured.
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The value `name` exported by `specifier` has, imported from `from` (for codemods, which read
    /// token scales the way a module would).
    pub fn import_value(&self, from: &Path, specifier: &str, name: &str) -> Value {
        resolve::ModuleHost::new(self, vec![from.to_path_buf()]).import(
            from,
            specifier,
            &ImportName::Named(name.to_owned()),
        )
    }

    /// The file `specifier` resolves to from `from`.
    pub fn resolve(&self, from: &Path, specifier: &str) -> Option<PathBuf> {
        self.resolved(from, specifier)
    }

    /// [`Project::resolve`], from the session when the same file asked before: every import of
    /// every module resolves, and a resolution walks the importer's directories and finds its
    /// tsconfig, which a module that reads four bindings from a preset would pay four times, and
    /// again on each edit of the module. The importing file, not its directory, is the key: the
    /// tsconfig that applies can depend on the file. Cleared with the resolver's own cache, when a
    /// file appears or disappears.
    pub(crate) fn resolved(&self, from: &Path, specifier: &str) -> Option<PathBuf> {
        let known =
            self.resolutions.read().expect("not poisoned").get(&*key(from)).and_then(|by| by.get(specifier).cloned());
        if let Some(resolved) = known {
            return resolved;
        }
        let shown = |path: &Path| self.display_name(path);
        let resolvers = self.resolvers();
        let resolved = match resolvers.typed().resolve_file(from, specifier) {
            Ok(resolution) => Some(resolution.full_path()),
            // A tsconfig that cannot be loaded fails every import of the files it governs, relative
            // ones too: they resolve without it, its `paths` unread, and why is kept for the import
            // that still fails. A tsconfig whose `extends` cannot be found does not fail the
            // resolution: it loads without that base and keeps why as a diagnostic, read here.
            Err(error) => resolve::unread_tsconfig(&error, &self.tsconfig_of(from), &shown)
                .or_else(|| {
                    let tsconfig = resolvers.typed().find_tsconfig(from).ok().flatten()?;
                    tsconfig.diagnostics().iter().find_map(|diagnostic| {
                        resolve::unread_tsconfig(&diagnostic.error, &self.tsconfig_of(from), &shown)
                    })
                })
                .and_then(|reason| {
                    self.unread_tsconfigs.write().expect("not poisoned").insert(ModulePath::new(from), reason);
                    resolvers.untyped().resolve_file(from, specifier).ok().map(|resolution| resolution.full_path())
                }),
        };
        self.resolutions
            .write()
            .expect("not poisoned")
            .entry(ModulePath::new(from))
            .or_default()
            .insert(specifier.to_owned(), resolved.clone());
        resolved
    }

    /// The tsconfig that governs `from`, as diagnostics name it: the nearest `tsconfig.json` at or
    /// above its folder, as the resolver finds it.
    fn tsconfig_of(&self, from: &Path) -> String {
        from.ancestors()
            .skip(1)
            .map(|directory| directory.join("tsconfig.json"))
            .find(|tsconfig| self.fs.read_to_string(tsconfig).is_ok())
            .map_or("tsconfig.json".to_owned(), |tsconfig| self.display_name(&tsconfig))
    }

    /// Why the tsconfig that governs `from` could not be loaded, when it could not.
    pub(crate) fn unread_tsconfig(&self, from: &Path) -> Option<String> {
        self.unread_tsconfigs.read().expect("not poisoned").get(&*key(from)).cloned()
    }

    /// Whether `specifier`, imported from `from`, is an installed package the application does not
    /// compile as its own, rather than project source or a listed library.
    pub fn is_external(&self, from: &Path, specifier: &str) -> bool {
        resolve::ModuleHost::new(self, Vec::new()).is_external(from, specifier)
    }

    /// Whether `path` is in an installed package the application does not compile as its own: under
    /// `node_modules`, and not in a package listed in `libraries`, matched as `node_modules/<name>/`
    /// as the hosts match it (KRN-INT-008). A listed library's components are compiled with the
    /// application's, so they read `sx` as its own do.
    pub(crate) fn outside_application(&self, path: &Path) -> bool {
        let path = path.to_string_lossy().replace('\\', "/");
        path.contains("/node_modules/")
            && !self.config.libraries.iter().any(|name| path.contains(&format!("/node_modules/{name}/")))
    }

    /// The file name used in diagnostics, and in every message that names a file: relative to the
    /// root, with `..` for a file outside it (`../../packages/ui/src/a.ts`), so a CI log or a bug
    /// report never carries the folders above the project. A path no relative path reaches, on
    /// another Windows drive, keeps its absolute form.
    pub fn display_name(&self, path: &Path) -> String {
        let relative = path::relative(&self.root, path);
        relative.as_deref().unwrap_or(path).to_string_lossy().replace('\\', "/")
    }

    /// The path a [`Project::display_name`] stands for, as the session keys the file: what reads the
    /// file a name stands for, or opens it in an editor, goes through this rather than joining the
    /// root, which would leave the `..` in.
    pub fn path_of(&self, name: &str) -> PathBuf {
        path::joined(&self.root, Path::new(name))
    }

    /// Transforms one module (KRN-CMP-007).
    pub fn transform(&self, path: &Path, source: &str) -> Transformed {
        self.transform_with(path, source, true)
    }

    /// [`Project::transform`], with its source map only when `maps`: a host that writes none (a
    /// build without `sourcemap`, a lint, a stylesheet-only host) asks for none.
    pub fn transform_with(&self, path: &Path, source: &str, maps: bool) -> Transformed {
        self.transform_as(path, source, kirana_frontend::source_type(path), maps)
    }

    /// [`Project::transform`] parsing with JSX whatever the path's extension: the language server
    /// appends a component's template bindings to its script block as JSX (`Card.vue.setup.ts`).
    pub fn transform_jsx(&self, path: &Path, source: &str) -> Transformed {
        self.transform_as(path, source, kirana_frontend::source_type(path).with_jsx(true), true)
    }

    /// From now on, a transform of a module whose source, and every file its evaluation read, are
    /// unchanged returns the previous transform instead of compiling it again. A bundler host turns
    /// this on, in a build, a watch build and a dev server alike: Vite compiles the same modules for
    /// the client and again for the server, and sends unchanged ones again.
    pub fn reuse_transforms(&self) {
        self.reuse.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    /// Whether the last evaluation of `path` defined a token `runtime: true` (D-086).
    pub(crate) fn declares_runtime(&self, path: &Path) -> bool {
        let file = self.display_name(path);
        let state = self.state.read().expect("not poisoned");
        state
            .definers
            .get(&file)
            .is_some_and(|names| names.iter().any(|name| state.tokens.get(name).is_some_and(|token| token.runtime)))
    }

    /// Whether compiling the module at `path` adds nothing to the build (D-118): it reports no
    /// diagnostic and writes no rule, relation, anchor or class, so whether the bundler compiles it
    /// or never loads it is the same build. Compiled for the answer and not recorded; `compiling` are
    /// the transforms in progress on this thread.
    pub(crate) fn compiles_to_nothing(&self, path: &Path, compiling: &[PathBuf]) -> bool {
        {
            let state = self.state.read().expect("not poisoned");
            if let Some(inert) = state.inert.get(&*key(path)) {
                return *inert;
            }
            // Its exports were evaluated for the import, which registered what it defines: a variable
            // token, keyframes or another definition is written into the build, and a relation is
            // recorded, so such a module never compiles to nothing. Its first statement answers what
            // compiling it again would.
            let file = self.display_name(path);
            if state.definers.contains_key(&file) || state.relations.values().any(|(_, files)| files.contains(&file)) {
                return false;
            }
        }
        // Read when its exports were: a file gone since is not answered for.
        let inert = self.fs.read_to_string(path).is_ok_and(|source| {
            if !kirana_frontend::may_be_style_bearing(&source) {
                return true;
            }
            Counters::count(&self.work.answered);
            let host = resolve::ModuleHost::new(self, vec![path.to_path_buf()])
                .compiling(compiling.iter().cloned().chain([path.to_path_buf()]).collect());
            let (file, package) = (self.display_name(path), self.package_name(path));
            let outcome = self.compile(
                path,
                &source,
                kirana_frontend::source_type(path),
                false,
                (&file, &package),
                &self.names,
                &host,
            );
            host.keep_styles();
            outcome.is_ok_and(|(output, diagnostics, definitions)| {
                ModuleRecord::new(&self.names, &output, &definitions) == ModuleRecord::default()
                    && diagnostics.into_iter().all(|diagnostic| {
                        let level = self.config.level(diagnostic.code);
                        apply_level(diagnostic, level).is_none()
                    })
            })
        });
        self.state.write().expect("not poisoned").inert.insert(ModulePath::new(path), inert);
        inert
    }

    /// Parses, evaluates and rewrites `source` as the module at `path` (`file` in `package`) through
    /// `host`: its output, its diagnostics before their levels apply, and what it defines.
    #[allow(clippy::too_many_arguments)]
    fn compile(
        &self,
        path: &Path,
        source: &str,
        source_type: kirana_frontend::SourceType,
        maps: bool,
        (file, package): (&str, &str),
        names: &Names,
        host: &resolve::ModuleHost<'_>,
    ) -> Result<(kirana_transform::TransformOutput, Vec<Diagnostic>, kirana_evaluator::Definitions), Vec<Diagnostic>>
    {
        let context = Context { path, file, package, names, config: &self.config, written: self.records_written() };
        self.with_extra_properties(|| {
            kirana_frontend::with_parsed_as(source_type, file, source, |parsed| {
                let evaluator = Evaluator::new(parsed, context, host);
                let output = kirana_transform::transform(&evaluator, maps);
                let (mut diagnostics, definitions) = evaluator.finish();
                diagnostics.extend(output.diagnostics.iter().cloned());
                (output, diagnostics, definitions)
            })
        })
    }

    fn transform_as(
        &self,
        path: &Path,
        source: &str,
        source_type: kirana_frontend::SourceType,
        maps: bool,
    ) -> Transformed {
        // A transform takes two turns at the state's write lock: the hash as it starts, and
        // everything it learnt as it ends. A parallel build has a transform on every thread, and
        // each turn a thread waits for is a context switch (KRN-CMP-009).
        let hash = hash64(source.as_bytes());
        Counters::count(&self.work.seen);
        let epoch = {
            let mut state = self.state.write().expect("not poisoned");
            state.set_hash(path, hash);
            state.hash_epoch
        };
        let reuse = self.reuse.load(std::sync::atomic::Ordering::Relaxed);
        let marked = self.dense.load(std::sync::atomic::Ordering::Relaxed);
        let jsx = source_type.is_jsx();
        if reuse && let Some((previous, ended)) = self.reusable(path, hash, jsx, marked, maps) {
            Counters::count(&self.work.reused);
            // The module's record is the one this transform wrote: the stylesheet is unchanged.
            return Transformed { css_changed: false, reused: true, began: epoch, ended, ..previous };
        }
        let nothing = |css_changed: bool, diagnostics: Vec<Diagnostic>| Transformed {
            code: None,
            map: None,
            diagnostics,
            css_changed,
            dependencies: Vec::new(),
            reused: false,
            reusable: false,
            began: epoch,
            ended: epoch,
        };
        if !kirana_frontend::may_be_style_bearing(source) {
            Counters::count(&self.work.prefiltered);
            let css_changed = self.finish(path, ModuleRecord::default(), &[], false, None);
            return nothing(css_changed, Vec::new());
        }
        Counters::count(&self.work.parsed);
        let file = self.display_name(path);
        let package = self.package_name(path);
        let host = resolve::ModuleHost::new(self, vec![path.to_path_buf()]).compiling(vec![path.to_path_buf()]);
        let names = if marked { &self.marked } else { &self.names };
        let outcome = self.compile(path, source, source_type, maps, (&file, &package), names, &host);
        host.keep_styles();
        let (output, diagnostics, definitions) = match outcome {
            Ok(result) => result,
            Err(diagnostics) => {
                let css_changed = self.finish(path, ModuleRecord::default(), &[], false, None);
                return nothing(css_changed, diagnostics);
            }
        };
        let provenance = host.provenance();
        let dependencies = resolve::ModuleHost::dependencies(&provenance);
        let mut diagnostics: Vec<Diagnostic> = diagnostics
            .into_iter()
            .filter_map(|diagnostic| {
                let level = self.config.level(diagnostic.code);
                apply_level(diagnostic, level)
            })
            .collect();
        diagnostics.sort_by(|a, b| a.span.start.cmp(&b.span.start).then(a.code.code().cmp(b.code.code())));
        let missed = host.missed();
        let record = ModuleRecord::new(&self.names, &output, &definitions);
        let mut groups = host.carried();
        groups.extend(definitions.namespaces.iter().map(|(namespace, _)| (package.clone(), namespace.clone())));
        let mut transformed = Transformed {
            code: output.code,
            map: output.map,
            diagnostics,
            // Whether the stylesheet changed is known once the record is in; a reused answer says
            // it did not (`reusable`), so the kept copy need not know.
            css_changed: false,
            dependencies,
            reused: false,
            reusable: reuse && !missed,
            began: epoch,
            ended: epoch,
        };
        // Verified as of the epoch the transform began at: the hashes it read are those, unless a
        // known file changed meanwhile, which moved the epoch on.
        let entry = reuse.then(|| Reusable {
            hash,
            jsx,
            marked,
            maps,
            provenance,
            output: transformed.clone(),
            verified: std::sync::atomic::AtomicU64::new(epoch),
        });
        let mut state = self.state.write().expect("not poisoned");
        if register_definitions_in(&mut state, &definitions, &package, &file) {
            state.revision += 1;
        }
        transformed.css_changed =
            finish_in(&mut state, &self.names, path, (record, groups), &transformed.dependencies, missed, entry);
        transformed.ended = state.hash_epoch;
        transformed
    }

    /// Records what a transform of `path` learnt, in one turn at the lock: the files it read, whether
    /// an import did not resolve, its record, and the transform itself when transforms are reused.
    /// Returns whether the stylesheet changed.
    fn finish(
        &self,
        path: &Path,
        record: ModuleRecord,
        dependencies: &[PathBuf],
        missed: bool,
        reusable: Option<Reusable>,
    ) -> bool {
        finish_in(
            &mut self.state.write().expect("not poisoned"),
            &self.names,
            path,
            (record, Default::default()),
            dependencies,
            missed,
            reusable,
        )
    }

    /// The previous transform of `path`, when it was of this source, parsed and written the same
    /// way, and every file it read still has the hash it had then. One that missed an import is
    /// never reused: it compiles each time, as without reuse, so the file it names is found once it
    /// exists and the session has been told. With it, the epoch it was verified at.
    fn reusable(&self, path: &Path, hash: u64, jsx: bool, marked: bool, maps: bool) -> Option<(Transformed, u64)> {
        // The output is copied while the lock is held: measured, a copy made after it is let go
        // made a reused pass through the host's per-module tasks four times slower.
        let (entry, output, epoch, verified) = {
            let state = self.state.read().expect("not poisoned");
            if state.unresolved.contains(&*key(path)) {
                return None;
            }
            let entry = state.reused.get(&*key(path))?;
            if entry.hash != hash || entry.jsx != jsx || entry.marked != marked || entry.maps != maps {
                return None;
            }
            // Verified at this epoch already: every file it read still has the hash it had.
            let epoch = state.hash_epoch;
            let verified = entry.verified.load(std::sync::atomic::Ordering::Relaxed) == epoch;
            (Arc::clone(entry), entry.output.clone(), epoch, verified)
        };
        // Otherwise verified file by file and stamped. The stamp lands on this entry, never on one
        // another thread put in its place meanwhile, which was verified at its own epoch.
        if !verified {
            if !entry.provenance.iter().all(|(file, seen)| self.current_hash(file) == Some(*seen)) {
                return None;
            }
            entry.verified.store(epoch, std::sync::atomic::Ordering::Relaxed);
        }
        Some((output, epoch))
    }

    /// The content hash of a file as the project last saw it, reading it when unknown.
    pub(crate) fn current_hash(&self, path: &Path) -> Option<u64> {
        if let Some(hash) = self.state.read().expect("not poisoned").hashes.get(&*key(path)) {
            return Some(*hash);
        }
        let hash = hash64(self.fs.read_to_string(path).ok()?.as_bytes());
        self.state.write().expect("not poisoned").set_hash(path, hash);
        Some(hash)
    }

    /// Records that a file changed on disk or was deleted; returns the modules whose output may
    /// depend on it, transitively (KRN-INT-009).
    pub fn invalidate(&self, path: &Path) -> Vec<PathBuf> {
        self.invalidate_with_epochs(path).affected
    }

    /// [`Project::invalidate`], saying whether the other modules' transforms are kept and how the
    /// hash epoch moved. Every module whose reusable transform read the file is affected: a
    /// transform's provenance and the `importers` edges come from one list of reads, and a compile
    /// that keeps no transform takes the previous one back (`finish_in`). So when nothing appeared
    /// or disappeared, a host keeping answers drops the file's and the affected modules' alone.
    pub fn invalidate_with_epochs(&self, path: &Path) -> Invalidation {
        let file = self.display_name(path);
        // A component's script block (`Card.vue.setup.ts`) is never on disk: it is there while its
        // component is. A block the component no longer has leaves through `remove`, and no other
        // module imports one, so saving a component reshapes nothing.
        let exists = if kirana_frontend::sfc::is_block_id(path) {
            self.fs.read_to_string(&path.with_extension("").with_extension("")).is_ok()
        } else {
            self.fs.read_to_string(path).is_ok()
        };
        let mut state = self.state.write().expect("not poisoned");
        // A file the session never read may be new, and one it read may be gone: either can change
        // what an import resolves to, which the resolver caches. Every resolution is made again, and
        // the modules that failed one compile again. Hosts invalidate between transforms, never
        // during one, as clearing the resolver's cache requires.
        let reshaped = !exists || !state.hashes.contains_key(&*key(path));
        if reshaped {
            if let Some(resolvers) = self.resolvers.get() {
                resolvers.clear();
            }
            self.resolutions.write().expect("not poisoned").clear();
            self.unread_tsconfigs.write().expect("not poisoned").clear();
            state.exports.clear();
            state.reused.clear();
        }
        state.inert.clear();
        state.revision += 1;
        // Its declarations are recorded again when it is next evaluated; a long-lived session (the
        // language server) must not keep a namespace or relation the file no longer declares.
        forget_declarations(&mut state, &file);
        // A new or changed manifest can rename a package, or make a directory a Kirana package.
        let manifest = path.file_name().is_some_and(|name| name == "package.json");
        if manifest {
            state.packages.clear();
            // Package names are in class names and definitions: nothing compiled before is current.
            state.reused.clear();
        }
        state.reused.remove(&*key(path));
        state.hashes.remove(&*key(path));
        let before = state.hash_epoch;
        state.hash_epoch += 1;
        state.exports.remove(&*key(path));
        let mut affected: Vec<PathBuf> = Vec::new();
        let mut queue = vec![ModulePath::new(path)];
        let mut seen: FxHashSet<ModulePath> = FxHashSet::default();
        if reshaped {
            // Kept until each compiles again: a host that does not recompile what is returned asks
            // again at the next change.
            let unresolved: Vec<ModulePath> = state.unresolved.iter().cloned().collect();
            for module in unresolved {
                seen.insert(module.clone());
                affected.push(module.as_path().to_path_buf());
                queue.push(module);
            }
        }
        while let Some(current) = queue.pop() {
            for importer in state.importers.get(&current).into_iter().flatten() {
                if seen.insert(importer.clone()) {
                    affected.push(importer.as_path().to_path_buf());
                    queue.push(importer.clone());
                }
            }
        }
        for module in &affected {
            state.exports.remove(&*key(module));
        }
        affected.sort();
        Invalidation { affected, kept: !reshaped && !manifest, before, after: state.hash_epoch }
    }

    /// Removes a module from the build graph (KRN-OUT-008).
    pub fn remove(&self, path: &Path) -> bool {
        let file = self.display_name(path);
        let mut state = self.state.write().expect("not poisoned");
        state.revision += 1;
        forget_declarations(&mut state, &file);
        state.set_definitions(&file, Vec::new());
        state.set_imports(path, &[]);
        state.reused.remove(&*key(path));
        state.unresolved.remove(&*key(path));
        state.groups.remove(&*key(path));
        state.take_module(&self.names, path).is_some_and(|record| !record.is_empty())
    }

    /// Transforms many files in parallel (KRN-CMP-009). Registry updates are ordered by path, so
    /// the result does not depend on thread scheduling.
    pub fn build(&self, paths: &[PathBuf]) -> Vec<(PathBuf, Result<Transformed, String>)> {
        self.each(paths, |path| {
            let result = self
                .fs
                .read_to_string(path)
                .map(|source| self.transform(path, &source))
                .map_err(|error| error.to_string());
            (path.clone(), result)
        })
    }

    /// [`Project::transform_with`] for every `(path, source)` of `modules` at once, in parallel
    /// unless the project compiles serially; the results in the modules' order. A bundler hands a
    /// host hundreds of modules in one turn of its event loop, and the host crosses into the engine
    /// once for all of them instead of once per module (KRN-CMP-009).
    pub fn transform_many(&self, modules: &[(&Path, &str)], maps: bool) -> Vec<Transformed> {
        let compile = |&(path, source): &(&Path, &str)| self.transform_with(path, source, maps);
        if self.serial.load(std::sync::atomic::Ordering::Relaxed) {
            modules.iter().map(compile).collect()
        } else {
            modules.par_iter().map(compile).collect()
        }
    }

    /// `compile` for each of `paths`, sorted and without repeats, in parallel unless the project
    /// compiles serially; the results in path order.
    pub(crate) fn each<T: Send>(&self, paths: &[PathBuf], compile: impl Fn(&PathBuf) -> T + Sync + Send) -> Vec<T> {
        let mut sorted = paths.to_vec();
        sorted.sort();
        sorted.dedup();
        if self.serial.load(std::sync::atomic::Ordering::Relaxed) {
            sorted.iter().map(compile).collect()
        } else {
            sorted.par_iter().map(compile).collect()
        }
    }

    /// From now on, `build` compiles one file after another on the calling thread. A browser page's
    /// main thread may not block, and a parallel build waits there for the threads compiling with it
    /// (`Atomics.wait`), so the language server a page runs indexes this way.
    pub fn compile_serially(&self) {
        self.serial.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    fn package_name(&self, path: &Path) -> String {
        self.package(path).name
    }

    /// The nearest `package.json` above `path`: its name, and whether it is a Kirana package (it is
    /// `@kirana-style/*` or depends on `@kirana-style/core`), which decides whether an installed copy is evaluated.
    fn package(&self, path: &Path) -> PackageInfo {
        // Every directory walked is remembered, not only the one that holds the manifest: a module
        // several directories down otherwise costs a failed read per level, on every transform.
        let mut walked: Vec<&Path> = Vec::new();
        let mut directory = path.parent();
        let found = loop {
            let Some(current) = directory else { break PackageInfo::default() };
            if let Some(info) = self.state.read().expect("not poisoned").packages.get(&*key(current)) {
                break info.clone();
            }
            walked.push(current);
            if let Ok(text) = self.fs.read_to_string(&current.join("package.json")) {
                let json = serde_json::from_str::<serde_json::Value>(&text).unwrap_or_default();
                let name = json.get("name").and_then(|name| name.as_str()).unwrap_or_default().to_owned();
                let depends = ["dependencies", "peerDependencies"]
                    .iter()
                    .any(|field| json.get(field).and_then(|deps| deps.get("@kirana-style/core")).is_some());
                break PackageInfo { kirana: depends || name.starts_with("@kirana-style/"), name };
            }
            directory = current.parent();
        };
        if !walked.is_empty() {
            let mut state = self.state.write().expect("not poisoned");
            for current in walked {
                state.packages.insert(ModulePath::new(current), found.clone());
            }
        }
        found
    }

    /// [`register_definitions_in`] for a module evaluated for its exports, which moves the revision
    /// whatever it records: the exports it caches next are read by the project check.
    fn register_definitions(&self, definitions: &kirana_evaluator::Definitions, package: &str, file: &str) {
        let mut state = self.state.write().expect("not poisoned");
        register_definitions_in(&mut state, definitions, package, file);
        state.revision += 1;
    }
}

/// [`Project::finish`] on a state already locked, with the token groups the compile declared or
/// imported a binding of.
fn finish_in(
    state: &mut State,
    names: &Names,
    path: &Path,
    (record, groups): (ModuleRecord, std::collections::BTreeSet<(String, String)>),
    dependencies: &[PathBuf],
    missed: bool,
    reusable: Option<Reusable>,
) -> bool {
    state.set_imports(path, dependencies);
    // The groups in use are the project check's: a change moves the revision, as a record's does.
    let groups_changed = state.groups.get(&*key(path)).map_or(!groups.is_empty(), |previous| *previous != groups);
    if groups.is_empty() {
        state.groups.remove(&*key(path));
    } else {
        state.groups.insert(ModulePath::new(path), groups);
    }
    if missed {
        state.unresolved.insert(ModulePath::new(path));
    } else {
        state.unresolved.remove(&*key(path));
    }
    let previous = state.put_module(names, path, record);
    // A module compiled for the first time to an empty record adds nothing to the stylesheet, the
    // check or the dense codes, as one compiled again to the record it had: what was computed from
    // the records before it holds.
    let record_changed = {
        let current = state.modules.get(&*key(path)).expect("just inserted");
        previous.as_ref().map_or_else(|| *current != ModuleRecord::default(), |previous| previous != current)
    };
    if record_changed {
        state.dense_stale = true;
    }
    if record_changed || groups_changed {
        state.revision += 1;
    }
    let current = state.modules.get(&*key(path)).expect("just inserted");
    let css_changed = previous.as_ref().map_or(!current.is_empty(), |previous| previous.css_key() != current.css_key());
    // A compile that keeps no transform (the prefilter's, a parse error's) takes back the module's
    // previous one: the edges of what that one read are gone from `importers`, so a change there
    // would not name the module, and a host keeping answers would keep a stale one.
    match reusable {
        Some(entry) => state.reused.insert(ModulePath::new(path), Arc::new(entry)),
        None => state.reused.remove(&*key(path)),
    };
    css_changed
}

/// Records what `file` (in `package`) defines, on a state already locked; returns whether that may
/// change anything, which the caller marks by moving the revision. A file that defines nothing, and
/// defined no name and no token before, changes nothing: the registries hold no entry for it, and an
/// empty catalogue entry lists no token.
fn register_definitions_in(
    state: &mut State,
    definitions: &kirana_evaluator::Definitions,
    package: &str,
    file: &str,
) -> bool {
    let defines_nothing = definitions.tokens.is_empty()
        && definitions.keyframes.is_empty()
        && definitions.position_tries.is_empty()
        && definitions.view_transitions.is_empty()
        && definitions.counter_styles.is_empty()
        && definitions.namespaces.is_empty()
        && definitions.relations.is_empty()
        && definitions.catalogue.is_empty();
    if defines_nothing
        && !state.definers.contains_key(file)
        && state.catalogue.get(file).is_none_or(|(_, tokens)| tokens.is_empty())
    {
        return false;
    }
    {
        for (namespace, _) in &definitions.namespaces {
            state.namespaces.entry((package.to_owned(), namespace.clone())).or_default().insert(file.to_owned());
        }
        state.catalogue.insert(file.to_owned(), (package.to_owned(), definitions.catalogue.clone()));
        for (name, marker, _) in &definitions.relations {
            let entry = state.relations.entry(marker.clone()).or_insert_with(|| (name.clone(), Default::default()));
            entry.1.insert(file.to_owned());
        }
        for token in &definitions.tokens {
            state.tokens.insert(token.variable.clone(), token.clone());
        }
        for frames in &definitions.keyframes {
            state.keyframes.insert(frames.name.clone(), frames.clone());
        }
        for fallback in &definitions.position_tries {
            state.position_tries.insert(fallback.name.clone(), fallback.clone());
        }
        for transition in &definitions.view_transitions {
            state.view_transitions.insert(transition.class.clone(), transition.clone());
        }
        for style in &definitions.counter_styles {
            state.counter_styles.insert(style.name.clone(), style.clone());
        }
        let names = definitions
            .tokens
            .iter()
            .map(|token| token.variable.clone())
            .chain(definitions.keyframes.iter().map(|frames| frames.name.clone()))
            .chain(definitions.position_tries.iter().map(|fallback| fallback.name.clone()))
            .chain(definitions.view_transitions.iter().map(|transition| transition.class.clone()))
            .chain(definitions.counter_styles.iter().map(|style| style.name.clone()))
            .collect();
        state.set_definitions(file, names);
    }
    true
}

/// Drops the token namespaces and relations `file` declared.
fn forget_declarations(state: &mut State, file: &str) {
    state.namespaces.retain(|_, files| {
        files.remove(file);
        !files.is_empty()
    });
    state.catalogue.remove(file);
    state.relations.retain(|_, (_, files)| {
        files.remove(file);
        !files.is_empty()
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(names: &[&str]) -> Vec<PathBuf> {
        names.iter().map(|name| PathBuf::from(format!("/app/{name}.ts"))).collect()
    }

    fn imported_by(state: &State, name: &str) -> Vec<PathBuf> {
        let mut importers: Vec<PathBuf> = state
            .importers
            .get(&*key(Path::new(&format!("/app/{name}.ts"))))
            .into_iter()
            .flatten()
            .map(|importer| importer.as_path().to_path_buf())
            .collect();
        importers.sort();
        importers
    }

    /// A module's dependencies are compared with what it read before in time linear in the two
    /// lists, not in their product: compiled again reading the same two thousand files, it compares
    /// each once; reading half of them, it compares no more than both lists hold.
    #[test]
    fn a_module_s_dependencies_are_compared_in_linear_time() {
        let mut state = State::default();
        let module = Path::new("/app/module.ts");
        let many: Vec<PathBuf> = (0..2000).map(|index| PathBuf::from(format!("/app/parts/{index:04}.ts"))).collect();
        assert_eq!(state.set_imports(module, &many), 0);
        assert_eq!(state.set_imports(module, &many), many.len());
        let half: Vec<PathBuf> = many.iter().step_by(2).cloned().collect();
        assert!(state.set_imports(module, &half) <= many.len() + half.len());
        assert_eq!(state.importers.len(), half.len());
        assert!(state.set_imports(module, &many) <= half.len() + many.len());
        assert_eq!(state.importers.len(), many.len());
    }

    /// The edges follow the files a module reads, whatever order they come in: one it stops reading
    /// loses the edge, one it starts reading gains it, and another module's edge to a shared file
    /// stays.
    #[test]
    fn a_module_s_edges_follow_what_it_reads() {
        let mut state = State::default();
        let (module, other) = (Path::new("/app/module.ts"), Path::new("/app/other.ts"));
        state.set_imports(module, &files(&["a", "c", "d"]));
        state.set_imports(other, &files(&["d"]));
        // Unsorted and repeated, as no compile lists them: recorded sorted and once.
        state.set_imports(module, &files(&["e", "c", "b", "c"]));
        assert_eq!(state.imports[&*key(module)], files(&["b", "c", "e"]));
        assert_eq!(imported_by(&state, "a"), Vec::<PathBuf>::new());
        assert!(!state.importers.contains_key(&*key(Path::new("/app/a.ts"))));
        for name in ["b", "c", "e"] {
            assert_eq!(imported_by(&state, name), vec![module.to_path_buf()], "{name}");
        }
        assert_eq!(imported_by(&state, "d"), vec![other.to_path_buf()]);
        // Reading nothing takes back every edge and the list.
        state.set_imports(module, &[]);
        assert!(!state.imports.contains_key(&*key(module)));
        assert_eq!(state.importers.keys().map(|file| file.as_path().to_path_buf()).collect::<Vec<_>>(), files(&["d"]));
    }
}
