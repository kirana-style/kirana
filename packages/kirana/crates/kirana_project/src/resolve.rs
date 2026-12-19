//! Cross-file resolution (KRN-CMP-004): `oxc_resolver` finds modules; each module's exports are
//! evaluated once and cached with the content hashes they were computed from.

use std::cell::{Cell, RefCell};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock, RwLock, Weak};

use kirana_evaluator::{Ambiguous, Context, Evaluator, Host, ImportName, portable};
use kirana_ir::{Dep, Key, Value};
use kirana_shared::{Fs, FxHashMap, FxHashSet, hash64};
use oxc_resolver::{FileSystem, FileSystemOs, ResolveError, ResolveOptions, Resolver, TsconfigDiscovery};

use crate::Project;
use crate::path::{ModulePath, key};

/// How many styles written out in full a session keeps: a large application's distinct
/// literal styles fit, a long editing session's every keystroke does not.
pub(crate) const STYLES: usize = 1 << 14;

/// The directory of the Yarn Plug'n'Play manifest (`.pnp.cjs`) that governs `root`, the nearest one
/// at or above it, when there is one.
pub(crate) fn plug_n_play(root: &Path) -> Option<PathBuf> {
    root.ancestors().find(|directory| directory.join(".pnp.cjs").is_file()).map(Path::to_path_buf)
}

/// The project's resolvers. Under Yarn's Plug'n'Play (`pnp`, the manifest's directory) there is no
/// `node_modules`: each bare import is looked up in the manifest, as Yarn's runtime does, and
/// resolves into the zip archive Yarn keeps the package in. Without a manifest the lookup stays off:
/// the resolver would fail every bare import for want of one, rather than walk `node_modules`.
pub(crate) struct Resolvers {
    pnp: Option<PathBuf>,
    resolver: Resolver,
    /// The resolver without tsconfigs, what an import falls back to when the importer's tsconfig
    /// cannot be loaded: made the first time one cannot. It keeps a cache of its own, cleared with
    /// the other's.
    untyped: OnceLock<Resolver>,
}

impl Resolvers {
    pub fn new(pnp: Option<&Path>) -> Self {
        Self { pnp: pnp.map(Path::to_path_buf), resolver: Resolver::new(options(pnp)), untyped: OnceLock::new() }
    }

    pub fn typed(&self) -> &Resolver {
        &self.resolver
    }

    pub fn untyped(&self) -> &Resolver {
        self.untyped.get_or_init(|| {
            self.resolver.clone_with_options(ResolveOptions { tsconfig: None, ..options(self.pnp.as_deref()) })
        })
    }

    /// Forgets every file either resolver has looked at: one may have appeared or gone.
    pub fn clear(&self) {
        self.resolver.clear_cache();
        if let Some(untyped) = self.untyped.get() {
            untyped.clear_cache();
        }
    }
}

/// The resolver's options (`Resolvers`).
fn options(pnp: Option<&Path>) -> ResolveOptions {
    ResolveOptions {
        yarn_pnp: pnp.is_some(),
        cwd: pnp.map(Path::to_path_buf),
        tsconfig: Some(TsconfigDiscovery::Auto),
        extensions: [".tsx", ".ts", ".jsx", ".js", ".mts", ".mjs"].map(str::to_owned).to_vec(),
        extension_alias: vec![(".js".to_owned(), vec![".ts".to_owned(), ".tsx".to_owned(), ".js".to_owned()])],
        condition_names: ["import", "module", "default"].map(str::to_owned).to_vec(),
        main_fields: vec!["module".to_owned(), "main".to_owned()],
        symlinks: true,
        ..ResolveOptions::default()
    }
}

/// Why a resolution failed, when it failed because a tsconfig could not be loaded: one it extends
/// that cannot be found, a file that cannot be read as one, a cycle of them. `tsconfig`
/// names the one that governs the importer, and `shown` names each other file as diagnostics do.
pub(crate) fn unread_tsconfig(error: &ResolveError, tsconfig: &str, shown: &dyn Fn(&Path) -> String) -> Option<String> {
    match error {
        ResolveError::TsconfigNotFound(extended) => {
            Some(format!("{tsconfig} extends \"{}\", which cannot be found", shown(extended)))
        }
        ResolveError::TsconfigCircularExtend(chain) => {
            let chain: Vec<String> = chain.paths().iter().map(|path| format!("{:?}", shown(path))).collect();
            Some(format!("{tsconfig} extends itself, {}", chain.join(" -> ")))
        }
        ResolveError::TsconfigSelfReference(_) => Some(format!("{tsconfig} lists itself in its references")),
        // What fails to load is a file that is not JSON (one that cannot be read is not found).
        ResolveError::TsconfigLoadFailed { path, .. } => Some(format!("{} cannot be read as JSON", shown(path))),
        _ => None,
    }
}

/// The project's file system: the host's, and under Yarn's Plug'n'Play the resolver's own reader
/// for the paths only it can open. There a package resolves to a path inside a zip archive
/// (`.yarn/cache/<package>.zip/node_modules/<name>/index.js`), or to a `__virtual__` path standing
/// for one with its peer dependencies.
///
/// Whether a manifest governs the root is asked the first time an import is resolved or such a path
/// is read, not when the session opens: a session that resolves nothing, as a host opening one per
/// file often does, never walks the folders above its root.
pub(crate) struct Files {
    fs: Arc<dyn Fs>,
    root: PathBuf,
    pnp: OnceLock<Option<PathBuf>>,
    archives: OnceLock<FileSystemOs>,
}

impl Files {
    pub fn new(fs: Arc<dyn Fs>, root: PathBuf) -> Self {
        Self { fs, root, pnp: OnceLock::new(), archives: OnceLock::new() }
    }

    /// The directory of the Plug'n'Play manifest that governs the root, looked for once.
    pub fn plug_n_play(&self) -> Option<&Path> {
        self.pnp.get_or_init(|| plug_n_play(&self.root)).as_deref()
    }

    /// Whether the manifest has been looked for.
    #[cfg(test)]
    pub fn looked(&self) -> bool {
        self.pnp.get().is_some()
    }

    /// Reads a whole UTF-8 file.
    pub fn read_to_string(&self, path: &Path) -> std::io::Result<String> {
        if archived(path) && self.plug_n_play().is_some() {
            self.archives.get_or_init(|| FileSystemOs::new(true)).read_to_string(path)
        } else {
            self.fs.read_to_string(path)
        }
    }
}

/// Whether `path` is inside a zip archive or a `__virtual__` folder, which only a reader of Yarn's
/// archives opens.
fn archived(path: &Path) -> bool {
    path.components().any(|component| {
        let name = component.as_os_str().to_string_lossy();
        name == "__virtual__" || name.ends_with(".zip")
    })
}

/// A module's evaluated exports and its `export *` sources.
#[derive(Debug, Default)]
pub(crate) struct Exports {
    pub values: FxHashMap<String, Value>,
    /// Exported components' own handle on the element they apply `sx` to, before it.
    pub sx_roots: FxHashMap<String, kirana_ir::Handle>,
    pub stars: Vec<String>,
    /// Exported components that spread `sx`, unread, into an installed package: name → package.
    pub sx_forwarding: FxHashMap<String, String>,
    /// The modules loading this one loads, when that is all it does beyond declaring its values
    /// (`Evaluator::top_level_loads`, D-118); `None` when its top level may act.
    pub loads: Option<Vec<String>>,
    /// Whether evaluating the module defined a token `runtime: true` (D-086).
    pub runtime: bool,
    /// Export → the token groups, as `(package, namespace)`, whose tokens its value carries: the
    /// module's own, or ones it imported.
    pub groups: FxHashMap<String, Vec<(String, String)>>,
    /// The module as a namespace object (`import * as ns`), kept from the first time one is built
    /// while the modules its `export *` re-exports reach stay the same ([`ModuleHost::namespace`]).
    pub namespace: RwLock<Option<Arc<Namespace>>>,
}

/// A module's namespace object as built, and what it was built from.
#[derive(Debug)]
pub(crate) struct Namespace {
    /// Its members, sorted by key.
    entries: Arc<Vec<(Key, Value)>>,
    /// The token groups its members carry: each module importing it uses them.
    groups: Vec<(String, String)>,
    /// What each `export *` met on the way named, in the order the walk met them: a module's exports,
    /// compared by address (held weakly, which keeps the address from being reused while kept and
    /// keeps no old exports alive), or none for a module not evaluated ([`Linked::reached`]).
    reached: Vec<Option<Weak<Exports>>>,
}

impl Namespace {
    /// The namespace object: one allocation for as long as the namespace is kept.
    fn value(&self) -> Value {
        Value::Object(self.entries.clone())
    }

    /// Whether it was built from the modules `linked` reaches.
    fn built_from(&self, linked: &Linked) -> bool {
        self.reached.len() == linked.reached.len()
            && self.reached.iter().zip(&linked.reached).all(|(kept, now)| match (kept, now) {
                (Some(kept), Some(now)) => std::ptr::eq(kept.as_ptr(), Arc::as_ptr(now)),
                (kept, now) => kept.is_none() && now.is_none(),
            })
    }
}

/// What a name a module exports resolves to (ECMAScript's ResolveExport).
#[derive(Debug, PartialEq)]
enum Resolution {
    /// No module the name could come from has it.
    Missing,
    /// The value, and the module ([`Linked::modules`]) that holds it as its own export.
    Found(usize, Value),
    /// Two `export *` sources bring the name with different values, from the modules
    /// ([`Linked::modules`]) that hold each as their own export: a namespace leaves it out.
    Ambiguous(usize, usize),
    /// Only a module that is not evaluated may have it: the value every import of that module is.
    Opaque(Value),
}

/// Where one `export *` leads: the module it names (an index in [`Linked::modules`]) or, for a module
/// that is not evaluated (a built-in, an unresolved or external module, one closing an import
/// cycle), the value every import of it is.
type Star = Result<usize, Value>;

/// A module and every module its `export *` re-exports reach, linked once: what each name it exports
/// resolves to, for a named import and a namespace object alike.
#[derive(Default)]
struct Linked {
    /// The module first, then each module a star reaches, once: its exports and where each of its
    /// `export *` re-exports leads.
    modules: Vec<(Arc<Exports>, Vec<Star>)>,
    /// Where each of [`Linked::modules`] is.
    paths: Vec<PathBuf>,
    /// What each star named, in the order the walk met them: the exports of the module, or none.
    reached: Vec<Option<Arc<Exports>>>,
    /// Whether every module reached was evaluated whole: a namespace built from one a cycle cut short
    /// is not kept.
    whole: bool,
}

impl Linked {
    /// What `name` resolves to in module `at`: its own export, else the one value its `export *`
    /// sources bring under that name. `default` never comes through a star; two stars bringing
    /// different values make it ambiguous; a module met before on this resolution (a cycle of stars,
    /// or a second way to one module) adds nothing. A module that is not evaluated is the answer only
    /// when no evaluated one has the name.
    fn resolve(&self, at: usize, name: &str, seen: &mut [bool]) -> Resolution {
        if std::mem::replace(&mut seen[at], true) {
            return Resolution::Missing;
        }
        let (exports, stars) = &self.modules[at];
        if let Some(value) = exports.values.get(name) {
            return Resolution::Found(at, value.clone());
        }
        if name == "default" {
            return Resolution::Missing;
        }
        let mut resolution = Resolution::Missing;
        for star in stars {
            let next = match star {
                Ok(module) => self.resolve(*module, name, seen),
                Err(value) => Resolution::Opaque(value.clone()),
            };
            resolution = match (resolution, next) {
                (_, ambiguous @ Resolution::Ambiguous(..)) => return ambiguous,
                (Resolution::Found(at, first), Resolution::Found(other_at, other)) if first != other => {
                    return Resolution::Ambiguous(at, other_at);
                }
                (found @ Resolution::Found(..), _)
                | (Resolution::Missing | Resolution::Opaque(_), found @ Resolution::Found(..)) => found,
                (Resolution::Missing, next) => next,
                (opaque, _) => opaque,
            };
        }
        resolution
    }

    /// What `name` resolves to in the module ([`Linked::resolve`]).
    fn resolve_name(&self, name: &str) -> Resolution {
        self.resolve(0, name, &mut vec![false; self.modules.len()])
    }

    /// The module's namespace: each name it or a module its stars reach exports (`default` only its
    /// own), with the value it resolves to, ambiguous ones left out; sorted by key.
    fn namespace(&self) -> Namespace {
        let mut names: Vec<&str> = Vec::new();
        let mut listed = FxHashSet::default();
        for (at, (exports, _)) in self.modules.iter().enumerate() {
            for name in exports.values.keys() {
                if (at == 0 || name != "default") && listed.insert(name.as_str()) {
                    names.push(name);
                }
            }
        }
        let mut groups = BTreeSet::new();
        let mut seen = vec![false; self.modules.len()];
        let mut entries: Vec<(Key, Value)> = names
            .into_iter()
            .filter_map(|name| {
                seen.fill(false);
                match self.resolve(0, name, &mut seen) {
                    Resolution::Found(at, value) => {
                        groups.extend(self.modules[at].0.groups.get(name).into_iter().flatten().cloned());
                        Some((Key::Str(Arc::from(name)), value))
                    }
                    _ => None,
                }
            })
            .collect();
        // By each name as the canonical text quotes it, so no toolchain's formatting decides the order.
        entries.sort_by_cached_key(|(key, _)| key.as_str().map(kirana_ir::canonical::text));
        Namespace {
            entries: Arc::new(entries),
            groups: groups.into_iter().collect(),
            reached: self.reached.iter().map(|exports| exports.as_ref().map(Arc::downgrade)).collect(),
        }
    }
}

/// One module's evaluated exports.
pub(crate) struct ExportsEntry {
    pub hash: u64,
    pub exports: Arc<Exports>,
    /// `(dependency, hash seen)` for every module read while evaluating.
    pub provenance: Vec<(PathBuf, u64)>,
    /// Whether an import failed to resolve while evaluating ([`ModuleHost::missed`]).
    pub missed: bool,
    /// The `hash_epoch` the provenance was last verified at (`State::hash_epoch`).
    pub verified: std::sync::atomic::AtomicU64,
}

/// The evaluator host for one module: resolves imports through the project and records which
/// files were read.
pub(crate) struct ModuleHost<'p> {
    project: &'p Project,
    stack: Vec<PathBuf>,
    read: RefCell<Vec<(PathBuf, u64)>>,
    /// The lowest place on `stack` an import cycle closed at while this module was evaluated,
    /// directly or in a module it imported: what was read there was cut short.
    cut: Cell<usize>,
    /// Every import cycle closed while this module was evaluated, as `a.ts → b.ts → a.ts`.
    cycles: RefCell<Vec<String>>,
    /// Whether an import failed to resolve, here or in a module it imported.
    missed: Cell<bool>,
    /// The exports this module's evaluation has read whole, by module: a second binding from the
    /// same module needs neither its checks nor its provenance again, since no file changes during
    /// a transform. Exports a cycle cut short are not kept, as the project does not keep them
    /// either: each read evaluates them again.
    exports: RefCell<FxHashMap<ModulePath, Arc<Exports>>>,
    /// The `css()` values this evaluation kept, put in the project's cache together when it ends
    /// (`keep_styles`): one turn at the cache's write lock per module, not one per style. By key,
    /// with the order each was kept in: every style of the module asks it, and a list searched for
    /// each would make a module of twenty thousand styles quadratic.
    styles: RefCell<FxHashMap<String, (usize, Value)>>,
    /// The modules being transformed on this thread, this one last: one of them is never dropped
    /// from an import, so compiling what an import would load ends (D-118).
    compiling: Vec<PathBuf>,
    /// The token groups, as `(package, namespace)`, the bindings this module imported carry.
    carried: RefCell<BTreeSet<(String, String)>>,
    /// Whether the project evaluates each module asked of so far ([`ModuleHost::evaluates`]): every
    /// binding a module imports asks it of each file between it and the value.
    evaluated: RefCell<FxHashMap<ModulePath, bool>>,
}

impl<'p> ModuleHost<'p> {
    pub fn new(project: &'p Project, stack: Vec<PathBuf>) -> Self {
        Self {
            project,
            stack,
            read: RefCell::default(),
            cut: Cell::new(usize::MAX),
            cycles: RefCell::default(),
            missed: Cell::new(false),
            exports: RefCell::default(),
            styles: RefCell::default(),
            compiling: Vec::new(),
            carried: RefCell::default(),
            evaluated: RefCell::default(),
        }
    }

    /// Puts the `css()` values this evaluation kept in the project's cache, in one turn at its lock.
    pub(crate) fn keep_styles(&self) {
        let mut kept: Vec<_> = self.styles.take().into_iter().collect();
        if kept.is_empty() {
            return;
        }
        // In the order they were kept, so the bound below starts over at the same style it did.
        kept.sort_unstable_by_key(|(_, (order, _))| *order);
        let mut styles = self.project.styles.write().expect("not poisoned");
        for (key, (_, value)) in kept {
            // An editor session compiles every keystroke of a style it types: past the bound the
            // cache starts over, as the runtime's merge cache does, rather than holding every one.
            if styles.len() >= STYLES {
                styles.clear();
            }
            styles.insert(key, value);
        }
    }

    /// The host of a transform run while `compiling` (this module last) are transformed.
    pub fn compiling(self, compiling: Vec<PathBuf>) -> Self {
        Self { compiling, ..self }
    }

    /// Whether the module at `path` is one the project evaluates. An installed package is evaluated
    /// only when it is a Kirana package: a preset or design system from npm must fold to the same
    /// values it does as a workspace package (KRN-TOK-008 rule 4), while evaluating every icon set
    /// or utility library would multiply build time.
    fn evaluates(&self, path: &Path) -> bool {
        if let Some(evaluates) = self.evaluated.borrow().get(&*key(path)) {
            return *evaluates;
        }
        let installed = path.components().any(|component| component.as_os_str() == "node_modules");
        let script = path
            .extension()
            .is_some_and(|extension| ["ts", "tsx", "js", "jsx", "mts", "mjs"].iter().any(|known| extension == *known));
        let evaluates = script && (!installed || self.project.package(path).kirana);
        self.evaluated.borrow_mut().insert(ModulePath::new(path), evaluates);
        evaluates
    }

    /// Whether loading the module at `path` does nothing but declare values and load modules that do
    /// the same (D-118), adding each to `closure` in the order found and to `found`. `path` holds the
    /// modules the walk is in: reaching one again closes a cycle, which counts as acting, as does a
    /// module that does not resolve, one the project does not evaluate, and one being transformed on
    /// this thread. Reading each one's exports makes it a dependency of this module, so an edit there
    /// compiles it again. Whether a module was found already is one lookup in `found`: searching
    /// `closure` would compare each of a barrel's thousand re-exported modules with every one found
    /// before it, in each of its importers.
    fn loads_only(
        &self,
        module: &Path,
        path: &mut Vec<PathBuf>,
        closure: &mut Vec<PathBuf>,
        found: &mut FxHashSet<ModulePath>,
    ) -> bool {
        crate::Counters::count(&self.project.work.checked);
        let name = key(module);
        if found.contains(&*name) {
            return true;
        }
        if path.iter().chain(&self.stack).chain(&self.compiling).any(|entered| key(entered) == name)
            || !self.evaluates(module)
        {
            return false;
        }
        let exports = self.exports_of(module);
        let Some(loads) = exports.as_ref().and_then(|exports| exports.loads.as_ref()) else { return false };
        path.push(module.to_path_buf());
        let only = loads.iter().all(|load| {
            self.project.resolved(module, load).is_some_and(|loaded| self.loads_only(&loaded, path, closure, found))
        });
        path.pop();
        if only {
            found.insert(ModulePath::new(module));
            closure.push(module.to_path_buf());
        }
        only
    }

    /// Whether `module`, or a module it loads, declares a token `runtime: true` (D-086), as evaluating
    /// its exports found. A module that acts as it loads is judged by its own definitions, since what
    /// it loads is not listed. One reached before, one being transformed on this thread and one the
    /// project does not evaluate add nothing.
    fn runtime_in(&self, module: &Path, seen: &mut FxHashSet<ModulePath>) -> bool {
        let name = key(module);
        if seen.contains(&*name)
            || self.stack.iter().chain(&self.compiling).any(|entered| key(entered) == name)
            || !self.evaluates(module)
        {
            return false;
        }
        seen.insert(ModulePath::new(module));
        self.exports_of(module).is_some_and(|exports| {
            exports.runtime
                || exports.loads.as_ref().is_some_and(|loads| {
                    loads.iter().any(|load| {
                        self.project.resolved(module, load).is_some_and(|loaded| self.runtime_in(&loaded, seen))
                    })
                })
        })
    }

    /// The token groups, as `(package, namespace)`, the bindings this module imported carry.
    pub(crate) fn carried(&self) -> BTreeSet<(String, String)> {
        self.carried.take()
    }

    /// Notes the token groups export `name` of `exports` carries as imported here.
    fn carry(&self, exports: &Exports, name: &str) {
        if let Some(groups) = exports.groups.get(name) {
            self.carried.borrow_mut().extend(groups.iter().cloned());
        }
    }

    /// Whether an import failed to resolve, here or in a module it imported: a file created later
    /// may be the one it names.
    pub fn missed(&self) -> bool {
        self.missed.get()
    }

    /// The cycle importing `path` closes, when it is already on the stack: noted as a cut.
    fn closes_cycle(&self, path: &Path) -> Option<String> {
        let name = key(path);
        let at = self.stack.iter().position(|entry| key(entry) == name)?;
        self.cut.set(self.cut.get().min(at));
        let chain: Vec<String> = self.stack[at..]
            .iter()
            .chain([&path.to_path_buf()])
            .map(|module| self.project.display_name(module))
            .collect();
        let chain = chain.join(" → ");
        self.cycles.borrow_mut().push(chain.clone());
        Some(chain)
    }

    /// `(file, hash seen)` for every file read, directly or through re-exports, deduplicated and
    /// sorted by file.
    pub fn provenance(&self) -> Vec<(PathBuf, u64)> {
        // Deduplicated before sorting: a path compares component by component, and each import of
        // a preset brings every file the preset reads.
        let mut seen = FxHashSet::default();
        let mut read: Vec<(PathBuf, u64)> =
            self.read.borrow().iter().filter(|(path, hash)| seen.insert((path.as_os_str(), *hash))).cloned().collect();
        read.sort();
        read
    }

    /// The files of `provenance`, each once and in its order.
    pub fn dependencies(provenance: &[(PathBuf, u64)]) -> Vec<PathBuf> {
        let mut paths: Vec<PathBuf> = provenance.iter().map(|(path, _)| path.clone()).collect();
        // A file read before and after it changed is listed with each hash.
        paths.dedup_by(|a, b| a.as_os_str() == b.as_os_str());
        paths
    }

    /// Every export of the module at `path`, as its namespace object holds them: its own, and those
    /// its `export *` sources bring.
    pub fn exported(&self, path: &Path) -> Vec<(String, Value)> {
        let Some(exports) = self.exports_of(path) else { return Vec::new() };
        let namespace = self.namespace(path, &exports);
        namespace
            .entries
            .iter()
            .map(|(key, value)| (key.as_str().unwrap_or_default().to_owned(), value.clone()))
            .collect()
    }

    pub(crate) fn exports_of(&self, path: &Path) -> Option<Arc<Exports>> {
        self.whole_exports_of(path).map(|(exports, _)| exports)
    }

    /// [`ModuleHost::exports_of`], and whether they are whole: a cycle cut none of their values short.
    fn whole_exports_of(&self, path: &Path) -> Option<(Arc<Exports>, bool)> {
        if let Some(exports) = self.exports.borrow().get(&*key(path)) {
            return Some((exports.clone(), true));
        }
        let (exports, whole) = self.evaluated_exports(path)?;
        if whole {
            self.exports.borrow_mut().insert(ModulePath::new(path), exports.clone());
        }
        Some((exports, whole))
    }

    /// The module `specifier` names from `from`, with its exports and whether they are whole; or,
    /// for a module that is not evaluated, the value every import of it is.
    fn module(&self, from: &Path, specifier: &str) -> Result<(PathBuf, Arc<Exports>, bool), Value> {
        // A Node.js built-in holds no styles, and is not unresolved: it is a runtime value, quietly.
        if specifier.starts_with("node:") {
            return Err(Value::unknown("external module"));
        }
        // `resolve_file`, not `resolve`: only it finds the importer's tsconfig, so `paths` aliases apply.
        let Some(path) = self.project.resolved(from, specifier) else {
            // A module the bundler provides (`externals`) is a runtime value, as a Node.js built-in is,
            // and no miss: it is never on disk, so the module is reused and no new file is waited for.
            if self.project.config.externals.iter().any(|prefix| specifier.starts_with(prefix.as_str())) {
                return Err(Value::unknown("external module"));
            }
            self.missed.set(true);
            // Why the importer's tsconfig could not be read goes with it: its `paths` may be what
            // was missing.
            let from = match self.project.unread_tsconfig(from) {
                Some(reason) => format!("{} ({reason}, so its paths are not read)", self.project.display_name(from)),
                None => self.project.display_name(from),
            };
            return Err(Value::unresolved(specifier, &from));
        };
        if let Some(chain) = self.closes_cycle(&path) {
            return Err(Value::cycle(&chain));
        }
        if !self.evaluates(&path) {
            return Err(Value::unknown("external module"));
        }
        let Some((exports, whole)) = self.whole_exports_of(&path) else {
            return Err(Value::unknown("module could not be evaluated"));
        };
        Ok((path, exports, whole))
    }

    /// The module at `path` and every module its `export *` re-exports reach, each read once; reading
    /// them makes each a dependency of this module.
    fn link(&self, path: &Path, exports: &Arc<Exports>) -> Linked {
        let mut indices: FxHashMap<PathBuf, usize> = FxHashMap::default();
        indices.insert(path.to_path_buf(), 0);
        let mut linked = Linked {
            modules: vec![(exports.clone(), Vec::new())],
            paths: vec![path.to_path_buf()],
            whole: true,
            ..Linked::default()
        };
        let mut at = 0;
        while at < linked.modules.len() {
            let source = linked.modules[at].0.clone();
            let mut edges = Vec::with_capacity(source.stars.len());
            for star in &source.stars {
                match self.module(&linked.paths[at], star) {
                    Ok((target, exports, whole)) => {
                        linked.whole &= whole;
                        linked.reached.push(Some(exports.clone()));
                        let index = *indices.entry(target.clone()).or_insert_with(|| {
                            linked.paths.push(target);
                            linked.modules.push((exports, Vec::new()));
                            linked.paths.len() - 1
                        });
                        edges.push(Ok(index));
                    }
                    Err(value) => {
                        linked.whole &= value.import_cycle().is_none();
                        linked.reached.push(None);
                        edges.push(Err(value));
                    }
                }
            }
            linked.modules[at].1 = edges;
            at += 1;
        }
        linked
    }

    /// The module at `path` as a namespace object (`import * as ns`). Kept on its exports while the
    /// modules its stars reach are the same, so every module importing it holds one allocation, and a
    /// style written out in full that reads `ns.x` is matched to the kept one by address rather than
    /// by walking the whole namespace. The token groups its members carry are in use here.
    fn namespace(&self, path: &Path, exports: &Arc<Exports>) -> Arc<Namespace> {
        let linked = self.link(path, exports);
        let kept = exports.namespace.read().expect("not poisoned").clone();
        let namespace = match kept {
            Some(kept) if kept.built_from(&linked) => kept,
            _ => {
                let built = Arc::new(linked.namespace());
                // One a cycle cut short is this read's alone. Two threads building at once each keep
                // theirs, the later one staying: an importer holding the other compares by contents.
                if linked.whole {
                    *exports.namespace.write().expect("not poisoned") = Some(built.clone());
                }
                built
            }
        };
        self.carried.borrow_mut().extend(namespace.groups.iter().cloned());
        namespace
    }

    /// The module's exports, and whether they are whole: from the project's cache, or evaluated
    /// without a cycle cutting a value short.
    fn evaluated_exports(&self, path: &Path) -> Option<(Arc<Exports>, bool)> {
        if self.closes_cycle(path).is_some() {
            return None;
        }
        // A cache hit is answered from the project's hash cache, without touching the file; the
        // source is read once, and only when the cached exports turn out to be stale. An entry
        // verified at the current epoch is current (`State::hash_epoch`); the hit records what the
        // entry read as this module's own reads.
        let hit = |entry: &ExportsEntry| {
            self.read.borrow_mut().push((path.to_path_buf(), entry.hash));
            self.read.borrow_mut().extend(entry.provenance.iter().cloned());
            self.missed.set(self.missed.get() || entry.missed);
            Some((entry.exports.clone(), true))
        };
        let (cached, epoch) = {
            let state = self.project.state.read().expect("not poisoned");
            let epoch = state.hash_epoch;
            match state.exports.get(&*key(path)) {
                Some(entry) if entry.verified.load(std::sync::atomic::Ordering::Relaxed) == epoch => return hit(entry),
                entry => (entry.map(Arc::clone), epoch),
            }
        };
        // Verified file by file and stamped; the stamp lands on this entry, never on one another
        // thread put in its place meanwhile.
        if let Some(entry) = cached
            && self.project.current_hash(path) == Some(entry.hash)
            && entry.provenance.iter().all(|(dependency, seen)| self.project.current_hash(dependency) == Some(*seen))
        {
            entry.verified.store(epoch, std::sync::atomic::Ordering::Relaxed);
            return hit(&entry);
        }
        let source = self.project.fs.read_to_string(path).ok()?;
        let hash = hash64(source.as_bytes());
        crate::Counters::count(&self.project.work.resolved);
        let mut stack = self.stack.clone();
        stack.push(path.to_path_buf());
        let nested = ModuleHost::new(self.project, stack);
        let file = self.project.display_name(path);
        let package = self.project.package_name(path);
        let context = Context {
            path,
            file: &file,
            package: &package,
            names: &self.project.names,
            config: &self.project.config,
            written: self.project.records_written(),
        };
        // Evaluated with this project's listed properties, as a module it compiles is (D-135).
        let (mut exports, definitions) = self
            .project
            .with_extra_properties(|| {
                kirana_frontend::with_parsed(path, &file, &source, |parsed| {
                    let evaluator = Evaluator::new(parsed, context, &nested);
                    let values = evaluator
                        .export_names()
                        .into_iter()
                        .map(|name| {
                            let before = nested.cycles.borrow().len();
                            let value = portable(&evaluator.export(&name));
                            // A value left unknown by a cycle closed while it was evaluated says so, however
                            // far it travels: the module that reads it names the cycle.
                            let value = match nested.cycles.borrow().get(before) {
                                Some(chain) => through_cycle(value, chain),
                                None => value,
                            };
                            (name, value)
                        })
                        .collect();
                    let exports = Exports {
                        values,
                        sx_roots: evaluator.sx_root_exports().into_iter().collect(),
                        stars: evaluator.star_exports(),
                        sx_forwarding: evaluator.sx_forwarding_exports().into_iter().collect(),
                        loads: evaluator.top_level_loads(),
                        runtime: false,
                        groups: FxHashMap::default(),
                        namespace: RwLock::default(),
                    };
                    let (_, definitions) = evaluator.finish();
                    (exports, definitions)
                })
            })
            .ok()?;
        exports.runtime = definitions.tokens.iter().any(|token| token.runtime);
        nested.keep_styles();
        // A group travels with the tokens of an export's value, whether the module declares it or
        // imported it: a barrel re-exporting a preset's groups carries each in its own export, so
        // importing one of them never counts the others as in use.
        let carried = nested.carried();
        let groups: Vec<(String, String)> = definitions
            .namespaces
            .iter()
            .map(|(namespace, _)| (package.clone(), namespace.clone()))
            .chain(carried)
            .collect();
        if !groups.is_empty() {
            let mut by_namespace: FxHashMap<&str, Vec<usize>> = FxHashMap::default();
            for (index, (_, namespace)) in groups.iter().enumerate() {
                by_namespace.entry(namespace).or_default().push(index);
            }
            for (name, value) in &exports.values {
                let mut held = BTreeSet::new();
                carried_groups(value, &by_namespace, &mut held);
                if !held.is_empty() {
                    let held = held.into_iter().map(|index| groups[index].clone()).collect();
                    exports.groups.insert(name.clone(), held);
                }
            }
        }
        self.project.register_definitions(&definitions, &package, &file);
        let exports = Arc::new(exports);
        // Kept deduplicated: every importer's cache hit checks and copies it.
        let provenance = nested.provenance();
        // A cycle that closed at this module leaves its exports as every importer sees them. One that
        // closed further up the stack cut a value this module read, which another starting point
        // would have had in full: those exports stay this evaluation's own.
        self.cycles.borrow_mut().extend(nested.cycles.take());
        let missed = nested.missed.get();
        self.missed.set(self.missed.get() || missed);
        let depth = self.stack.len();
        let cut = nested.cut.get();
        let whole = cut >= depth;
        if !whole {
            self.cut.set(self.cut.get().min(cut));
        } else {
            let mut state = self.project.state.write().expect("not poisoned");
            state.set_hash(path, hash);
            // Verified as of the epoch the evaluation began at: what it read had these hashes then,
            // unless a known file changed meanwhile, which moved the epoch on.
            state.exports.insert(
                ModulePath::new(path),
                Arc::new(ExportsEntry {
                    hash,
                    exports: exports.clone(),
                    provenance: provenance.clone(),
                    missed,
                    verified: std::sync::atomic::AtomicU64::new(epoch),
                }),
            );
        }
        self.read.borrow_mut().push((path.to_path_buf(), hash));
        self.read.borrow_mut().extend(provenance);
        Some((exports, whole))
    }
}

impl Host for ModuleHost<'_> {
    fn import(&self, from: &Path, specifier: &str, name: &ImportName) -> Value {
        let (path, exports) = match self.module(from, specifier) {
            Ok((path, exports, _)) => (path, exports),
            Err(value) => return value,
        };
        // The token groups the binding carries are in use here.
        match name {
            ImportName::Named(name) => match exports.values.get(name) {
                Some(value) => {
                    self.carry(&exports, name);
                    value.clone()
                }
                // A name the module does not declare resolves through its `export *` sources, as its
                // namespace object's member does.
                None => {
                    let linked = self.link(&path, &exports);
                    match linked.resolve_name(name) {
                        Resolution::Found(at, value) => {
                            self.carry(&linked.modules[at].0, name);
                            value
                        }
                        Resolution::Opaque(value) => value,
                        Resolution::Missing | Resolution::Ambiguous(..) => Value::Undefined,
                    }
                }
            },
            ImportName::Default => {
                self.carry(&exports, "default");
                exports.values.get("default").cloned().unwrap_or(Value::Undefined)
            }
            ImportName::Namespace => self.namespace(&path, &exports).value(),
        }
    }

    fn ambiguous(&self, from: &Path, specifier: &str, name: &str) -> Option<Ambiguous> {
        // The module resolved and was evaluated when its import gave `undefined`.
        let linked = self.module(from, specifier).ok().map(|(path, exports, _)| self.link(&path, &exports));
        let Some((linked, Resolution::Ambiguous(first, second))) = linked.map(|linked| {
            let resolution = linked.resolve_name(name);
            (linked, resolution)
        }) else {
            return None;
        };
        let barrel = &linked.paths[0];
        let directory = barrel.parent().unwrap_or(barrel);
        // Relative to the barrel, where `export { name } from` it goes.
        let specifier = |at: usize| {
            let source = &linked.paths[at];
            let relative = crate::path::relative(directory, source).unwrap_or(source.clone());
            let relative = relative.with_extension("").to_string_lossy().replace('\\', "/");
            if relative.starts_with("..") { relative } else { format!("./{relative}") }
        };
        Some(Ambiguous {
            module: self.project.display_name(barrel),
            sources: [first, second].map(|at| self.project.display_name(&linked.paths[at])),
            specifiers: [specifier(first), specifier(second)],
        })
    }

    fn droppable(&self, from: &Path, specifier: &str) -> bool {
        let (mut closure, mut found) = (Vec::new(), FxHashSet::default());
        self.project
            .resolved(from, specifier)
            .is_some_and(|path| self.loads_only(&path, &mut Vec::new(), &mut closure, &mut found))
            // Whether the bundler would have loaded and compiled each, or never loaded it (a TypeScript
            // transform drops an import whose bindings the compiled code no longer reads), the build
            // is the same: compiling it adds nothing. An installed package the application does not
            // compile never does.
            && closure.iter().all(|module| {
                self.project.outside_application(module) || self.project.compiles_to_nothing(module, &self.compiling)
            })
    }

    fn loads_runtime(&self, from: &Path, specifier: &str) -> bool {
        self.project.resolved(from, specifier).is_some_and(|path| self.runtime_in(&path, &mut FxHashSet::default()))
    }

    fn is_external(&self, from: &Path, specifier: &str) -> bool {
        self.project.resolved(from, specifier).is_some_and(|path| self.project.outside_application(&path))
    }

    /// Asked only for specifiers that are not installed packages (the transform checks first).
    fn sx_forwarded(&self, from: &Path, specifier: &str, name: &str) -> Option<String> {
        let path = self.project.resolved(from, specifier)?;
        self.exports_of(&path)?.sx_forwarding.get(name).cloned()
    }

    fn sx_root(&self, from: &Path, specifier: &str, name: &str) -> Option<kirana_ir::Handle> {
        let path = self.project.resolve(from, specifier)?;
        self.exports_of(&path)?.sx_roots.get(name).cloned()
    }

    fn cached_style(&self, key: &str) -> Option<Value> {
        // Kept by this evaluation, or by one before it.
        self.styles
            .borrow()
            .get(key)
            .map(|(_, value)| value.clone())
            .or_else(|| self.project.styles.read().expect("not poisoned").get(key).cloned())
    }

    fn answered_style(&self) {
        crate::Counters::count(&self.project.work.styles);
    }

    fn keep_style(&self, key: String, value: &Value) {
        let mut styles = self.styles.borrow_mut();
        let order = styles.len();
        styles.entry(key).or_insert_with(|| (order, value.clone()));
    }

    fn lookup_dep(&self, name: &str) -> Option<Dep> {
        let state = self.project.state.read().expect("not poisoned");
        state
            .tokens
            .get(name)
            .cloned()
            .map(Dep::Token)
            .or_else(|| state.keyframes.get(name).cloned().map(Dep::Keyframes))
            .or_else(|| state.position_tries.get(name).cloned().map(Dep::PositionTry))
            .or_else(|| state.view_transitions.get(name).cloned().map(Dep::ViewTransition))
            .or_else(|| state.counter_styles.get(name).cloned().map(Dep::CounterStyle))
    }
}

/// `value` with each part a cycle left unknown naming `chain`: a module-scope value that read the
/// cycle's other half before it was evaluated is unknown in its module, whatever it was meant to be.
fn through_cycle(value: Value, chain: &str) -> Value {
    match value {
        Value::Unknown(_) if value.unresolved_import().is_none() => Value::cycle(chain),
        Value::Array(items) => {
            Value::Array(Arc::new(items.iter().map(|item| through_cycle(item.clone(), chain)).collect()))
        }
        Value::Object(entries) => Value::Object(Arc::new(
            entries.iter().map(|(key, value)| (key.clone(), through_cycle(value.clone(), chain))).collect(),
        )),
        other => other,
    }
}

/// Adds to `held` the groups, listed in `groups` by their namespace, whose tokens `value` holds in a
/// group, a nested object or a list. One walk of the value whatever the number of groups: a preset
/// declares a dozen, and a token's identity (`color.red.500`) names the ones it can be of.
fn carried_groups(value: &Value, groups: &FxHashMap<&str, Vec<usize>>, held: &mut BTreeSet<usize>) {
    match value {
        Value::Token(token) => {
            for (end, _) in token.identity.match_indices('.') {
                held.extend(groups.get(&token.identity[..end]).into_iter().flatten());
            }
        }
        Value::Object(entries) => entries.iter().for_each(|(_, value)| carried_groups(value, groups, held)),
        Value::Array(items) => items.iter().for_each(|item| carried_groups(item, groups, held)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn exports(values: &[(&str, f64)], groups: &[(&str, &str)]) -> Arc<Exports> {
        Arc::new(Exports {
            values: values.iter().map(|(name, value)| ((*name).to_owned(), Value::Number(*value))).collect(),
            groups: groups
                .iter()
                .map(|(name, group)| ((*name).to_owned(), vec![("app".to_owned(), (*group).to_owned())]))
                .collect(),
            ..Exports::default()
        })
    }

    /// A value carries each group one of its tokens is of, wherever the token is, in the order the
    /// groups are listed: both of two packages that declare one namespace, and a namespace written
    /// inside another. A name that only starts as a namespace does is none of its tokens.
    #[test]
    fn a_value_carries_the_groups_of_the_tokens_it_holds() {
        let token = |identity: &str| {
            let (css, identity) = ("1px".to_owned(), identity.to_owned());
            Value::Token(Arc::new(kirana_ir::TokenRef { css, variable: None, identity, deps: Vec::new() }))
        };
        let object = |value: Value| Value::Object(Arc::new(vec![(kirana_ir::Key::Str("key".into()), value)]));
        let namespaces = ["space", "color", "color.red", "color"];
        let mut groups: FxHashMap<&str, Vec<usize>> = FxHashMap::default();
        for (index, namespace) in namespaces.into_iter().enumerate() {
            groups.entry(namespace).or_default().push(index);
        }
        let held = |value: Value| {
            let mut held = BTreeSet::new();
            carried_groups(&value, &groups, &mut held);
            held.into_iter().collect::<Vec<_>>()
        };
        assert_eq!(held(token("color.blue")), [1, 3]);
        assert_eq!(held(object(object(token("color.red.500")))), [1, 2, 3]);
        assert_eq!(held(Value::Array(Arc::new(vec![token("color.blue"), token("space.4")]))), [0, 1, 3]);
        for none in [token("colors.blue"), token("color"), Value::str("color.blue"), object(Value::Null)] {
            assert_eq!(held(none), Vec::<usize>::new());
        }
    }

    /// A file read before and after it changed is listed with each hash, and is one dependency.
    #[test]
    fn a_file_read_with_two_hashes_is_one_dependency() {
        let read = [("/app/a.ts", 1), ("/app/b.ts", 1), ("/app/b.ts", 2), ("/app/c.ts", 1)];
        let provenance = read.map(|(path, hash)| (PathBuf::from(path), hash));
        let files = ["/app/a.ts", "/app/b.ts", "/app/c.ts"].map(PathBuf::from);
        assert_eq!(ModuleHost::dependencies(&provenance), files);
    }

    /// A barrel and the modules its `export *` re-exports reach, linked by hand: the root stars `a`,
    /// `b` and `c`; `a` stars `d` (a chain), `b` stars the root back (a cycle), and `c` stars a module
    /// that is not evaluated, then `e` and `f`, which bring `deeper` with different values.
    fn barrel() -> Linked {
        let external = || Err(Value::unknown("external module"));
        Linked {
            modules: vec![
                (exports(&[("own", 1.0), ("default", 0.0)], &[]), vec![Ok(1), Ok(2), Ok(3)]),
                (
                    exports(
                        &[("own", 99.0), ("default", 5.0), ("shared", 10.0), ("clash", 1.0), ("same", 7.0)],
                        &[("shared", "theme"), ("own", "unused")],
                    ),
                    vec![Ok(4)],
                ),
                (exports(&[("clash", 2.0), ("same", 7.0)], &[]), vec![Ok(0)]),
                (exports(&[], &[]), vec![external(), Ok(5), Ok(6)]),
                (exports(&[("deep", 4.0)], &[]), Vec::new()),
                (exports(&[("nested", 6.0), ("deeper", 1.0), ("default", 8.0)], &[]), vec![external()]),
                (exports(&[("deeper", 2.0)], &[]), Vec::new()),
            ],
            ..Linked::default()
        }
    }

    /// Each name resolves as ECMAScript's ResolveExport says: an own export over a star's, `default`
    /// never through a star, a chain followed, a cycle and a second way to one module ending, two
    /// different values ambiguous however deep, and a module that is not evaluated the answer only
    /// when no evaluated one has the name.
    #[test]
    fn a_name_resolves_as_ecmascript_links_it() {
        let linked = barrel();
        let resolve = |at: usize, name: &str| linked.resolve(at, name, &mut [false; 7]);
        let found = |at: usize, value: f64| Resolution::Found(at, Value::Number(value));
        let external = Resolution::Opaque(Value::unknown("external module"));
        assert_eq!(resolve(0, "own"), found(0, 1.0));
        assert_eq!(resolve(0, "default"), found(0, 0.0));
        assert_eq!(resolve(3, "default"), Resolution::Missing);
        assert_eq!(resolve(0, "shared"), found(1, 10.0));
        assert_eq!(resolve(0, "deep"), found(4, 4.0));
        assert_eq!(resolve(0, "same"), found(1, 7.0));
        assert_eq!(resolve(0, "clash"), Resolution::Ambiguous(1, 2));
        assert_eq!(resolve(0, "deeper"), Resolution::Ambiguous(5, 6));
        assert_eq!(resolve(0, "nested"), found(5, 6.0));
        assert_eq!(resolve(0, "nothing"), external);
        assert_eq!(resolve(2, "nothing"), external);
        assert_eq!(resolve(4, "nothing"), Resolution::Missing);
    }

    /// The namespace holds every name that resolves, `default` only the module's own, sorted by key,
    /// with the token groups of its members.
    #[test]
    fn a_namespace_holds_what_resolves_in_key_order() {
        let namespace = barrel().namespace();
        let names: Vec<(&str, Value)> =
            namespace.entries.iter().map(|(key, value)| (key.as_str().unwrap(), value.clone())).collect();
        let number = Value::Number;
        assert_eq!(
            names,
            [
                ("deep", number(4.0)),
                ("default", number(0.0)),
                ("nested", number(6.0)),
                ("own", number(1.0)),
                ("same", number(7.0)),
                ("shared", number(10.0)),
            ]
        );
        assert_eq!(namespace.groups, [("app".to_owned(), "theme".to_owned())]);
        assert!(matches!(namespace.value(), Value::Object(entries) if Arc::ptr_eq(&entries, &namespace.entries)));
    }

    /// A kept namespace answers while each star names the same module's exports, or the same module
    /// that is not evaluated.
    #[test]
    fn a_namespace_is_built_from_the_exports_its_stars_reach() {
        let (first, second) = (exports(&[], &[]), exports(&[], &[]));
        let reaching = |reached: Vec<Option<Arc<Exports>>>| Linked { reached, ..barrel() };
        let namespace = reaching(vec![Some(first.clone()), None]).namespace();
        assert!(namespace.built_from(&reaching(vec![Some(first.clone()), None])));
        assert!(!namespace.built_from(&reaching(vec![Some(second.clone()), None])));
        assert!(!namespace.built_from(&reaching(vec![None, None])));
        assert!(!namespace.built_from(&reaching(vec![Some(first.clone()), Some(second)])));
        assert!(!namespace.built_from(&reaching(vec![Some(first)])));
    }

    /// Every module importing `* as t` holds one namespace object while the module and those its
    /// stars reach keep their exports; one a cycle cut short is not kept; a change in a module a star
    /// reaches builds it again, the barrel's own exports still cached.
    #[test]
    fn every_importer_holds_one_namespace_until_a_starred_module_changes() {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("kirana-namespace-{}-{nanos}", std::process::id()));
        for (name, contents) in [
            ("package.json", "{\"name\":\"app\"}"),
            ("app.ts", "export const k = \"1px\"\n"),
            ("t/index.ts", "export * from \"./colors\"\n"),
            ("t/colors.ts", "export const red = \"red\"\n"),
            ("t/cut.ts", "export * from \"./cutting\"\n"),
            ("t/cutting.ts", "import { k } from \"../app\"\nexport const c = k\n"),
        ] {
            std::fs::create_dir_all(root.join(name).parent().unwrap()).unwrap();
            std::fs::write(root.join(name), contents).unwrap();
        }
        let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
        let project = Project::new(&config, Arc::new(kirana_shared::OsFs)).unwrap();
        let app = root.join("app.ts");
        let import = |stack: &[&str], specifier: &str| {
            let stack = stack.iter().map(|name| project.resolved(&app, name).unwrap()).collect();
            ModuleHost::new(&project, stack).import(&app, specifier, &ImportName::Namespace)
        };
        let kept = |specifier: &str| {
            let exports = ModuleHost::new(&project, Vec::new()).exports_of(&project.resolved(&app, specifier).unwrap());
            exports.unwrap().namespace.read().unwrap().is_some()
        };
        let same = |a: &Value, b: &Value| matches!((a, b), (Value::Object(a), Value::Object(b)) if Arc::ptr_eq(a, b));
        let red = |value: &Value| match value {
            Value::Object(entries) => {
                entries.iter().find(|(key, _)| key.as_str() == Some("red")).map(|(_, red)| red.clone())
            }
            _ => None,
        };
        // Read while `colors.ts` is being evaluated, or while `cutting.ts` reads `app.ts` back: cut short.
        assert_eq!(red(&import(&["./t/colors"], "./t")), None);
        assert!(!kept("./t"));
        import(&["./app"], "./t/cut");
        assert!(!kept("./t/cut"));
        // Whole, it is kept, and every importer holds the one object.
        let first = import(&[], "./t");
        assert_eq!(red(&first), Some(Value::str("red")));
        assert!(kept("./t"));
        assert!(same(&first, &import(&[], "./t")));
        assert_eq!(red(&Value::Null), None);
        // `colors.ts` changes: the barrel's exports stay cached, its namespace is built again, once.
        let index = project.resolved(&app, "./t").unwrap();
        let barrel = ModuleHost::new(&project, Vec::new()).exports_of(&index).unwrap();
        std::fs::write(root.join("t/colors.ts"), "export const red = \"blue\"\n").unwrap();
        project.invalidate(&root.join("t/colors.ts"));
        assert!(Arc::ptr_eq(&barrel, &ModuleHost::new(&project, Vec::new()).exports_of(&index).unwrap()));
        let second = import(&[], "./t");
        assert_eq!(red(&second), Some(Value::str("blue")));
        assert!(!same(&first, &second));
        assert!(same(&second, &import(&[], "./t")));
        std::fs::remove_dir_all(root).unwrap();
    }

    /// Whether an import of a barrel can go is decided in one lookup for each module the walk reaches:
    /// a barrel re-exporting two hundred modules, one of them twice, costs two hundred and two, not a
    /// comparison of each module with every one found before it.
    #[test]
    fn whether_an_import_can_go_takes_one_lookup_for_each_module_reached() {
        const PARTS: usize = 200;
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("kirana-droppable-{}-{nanos}", std::process::id()));
        std::fs::create_dir_all(root.join("parts")).unwrap();
        std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
        let mut barrel = String::from("export { v0 as first } from \"./parts/p0\"\n");
        for index in 0..PARTS {
            std::fs::write(root.join(format!("parts/p{index}.ts")), format!("export const v{index} = {index}\n"))
                .unwrap();
            barrel.push_str(&format!("export * from \"./parts/p{index}\"\n"));
        }
        std::fs::write(root.join("barrel.ts"), barrel).unwrap();
        let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
        let project = Project::new(&config, Arc::new(kirana_shared::OsFs)).unwrap();
        let app = root.join("app.ts");
        let host = ModuleHost::new(&project, vec![app.clone()]).compiling(vec![app.clone()]);
        assert!(host.droppable(&app, "./barrel"));
        assert_eq!(project.work.checked.load(std::sync::atomic::Ordering::Relaxed), PARTS as u64 + 2);
        std::fs::remove_dir_all(root).unwrap();
    }

    /// A session looks for a Plug'n'Play manifest, and makes its resolvers, the first time it resolves
    /// an import or reads a path only Yarn's archives hold, not when it opens: one that compiles a
    /// module importing nothing but the core walks no folder above its root.
    #[test]
    fn the_manifest_is_looked_for_when_first_needed() {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("kirana-lazy-pnp-{}-{nanos}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
        std::fs::write(root.join("tokens.ts"), "export const red = \"red\"\n").unwrap();
        let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
        let open = || Project::new(&config, Arc::new(kirana_shared::OsFs)).unwrap();
        let project = open();
        let asked = |project: &Project| (project.fs.looked(), project.resolvers.get().is_some());
        assert_eq!(asked(&project), (false, false));
        let alone = "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: \"red\" })\n";
        assert!(project.transform(&root.join("alone.ts"), alone).diagnostics.is_empty());
        project.invalidate(&root.join("tokens.ts"));
        assert_eq!(asked(&project), (false, false));
        let reading = "import { css } from \"@kirana-style/core\"\nimport { red } from \"./tokens\"\nexport const b = css({ color: red })\n";
        assert!(project.transform(&root.join("reading.ts"), reading).diagnostics.is_empty());
        assert_eq!(asked(&project), (true, true));
        project.invalidate(&root.join("new.ts"));
        assert!(project.transform(&root.join("reading.ts"), reading).diagnostics.is_empty());
        // A path inside an archive asks; without a manifest it is read as any other.
        let archived = open();
        assert!(archived.fs.read_to_string(&root.join("cache/a.zip/index.js")).is_err());
        assert_eq!(asked(&archived), (true, false));
        std::fs::remove_dir_all(root).unwrap();
    }
}
