//! Source discovery and whole-tree compilation, shared by `kirana-style check`, the language server's
//! indexing and the lint plugin's project pass.

use std::fs;
use std::path::{Path, PathBuf};

use kirana_diagnostics::{Diagnostic, Span};
use kirana_frontend::sfc::{COMPONENT_EXTENSIONS, framework_of};
use kirana_shared::FxHashSet;

use crate::Project;
use crate::component::Module;

pub fn absolute(path: &Path) -> PathBuf {
    // The resolved form, as imports resolve to it: `apps/x/../../packages/ui/a.ts` and the
    // resolver's path to the same file must be one module, or its token namespaces collide with
    // themselves. A path that does not exist stays as given, and fails to read like any missing file.
    fs::canonicalize(path).map(plain_path).unwrap_or_else(|_| std::path::absolute(path).unwrap_or_default())
}

/// The plain form of a Windows verbatim path: `canonicalize` there returns `\\?\D:\app\a.tsx`, from which
/// tsconfig discovery finds no `paths` and every `@/…` import would be unresolved. `\\?\UNC\…` network
/// paths and every other path are returned as they are.
#[doc(hidden)]
pub fn plain_path(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        Some(rest) if !rest.starts_with(r"UNC\") => PathBuf::from(rest),
        _ => path,
    }
}

/// Script files a check compiles.
pub const SCRIPT_EXTENSIONS: &[&str] = &["ts", "tsx", "js", "jsx", "mts", "mjs"];

/// Appends the files under `path` (a file or a directory) with one of `extensions`, resolved, skipping
/// `node_modules`, `dist`, hidden directories and declaration files.
pub fn collect_sources(path: &Path, files: &mut Vec<PathBuf>, extensions: &[&str]) {
    if path.is_dir() {
        for entry in fs::read_dir(path).into_iter().flatten().flatten() {
            let child = entry.path();
            let name = entry.file_name();
            if name == "node_modules" || name == "dist" || name.to_string_lossy().starts_with('.') {
                continue;
            }
            collect_sources(&child, files, extensions);
        }
    } else if path.extension().is_some_and(|extension| extensions.iter().any(|known| extension == *known))
        && !path.to_string_lossy().ends_with(".d.ts")
    {
        files.push(absolute(path));
    }
}

/// What [`Project::compile_tree`] compiled.
#[derive(Debug, Default)]
pub struct Tree {
    /// Every diagnostic, project-wide ones included; a component's are placed in the component.
    pub diagnostics: Vec<Diagnostic>,
    /// The text of each file that has a diagnostic: every module that reported one, and every file a
    /// project-wide diagnostic has a span in. No other file's text is held.
    pub sources: Vec<(String, String)>,
    /// Each Vue, Svelte or Astro component: its block modules and its own diagnostics.
    pub components: Vec<(PathBuf, Vec<Module>, Vec<Diagnostic>)>,
    /// Each Angular component (D-068), its `.ts` file or its `.html` template: its module and the
    /// diagnostics in it, which `diagnostics` already holds as the script's.
    pub angular: Vec<(PathBuf, Module, Vec<Diagnostic>)>,
    /// How many scripts and components it compiled: none tells a check of nothing apart from a clean
    /// one.
    pub checked: usize,
}

impl Project {
    /// Compiles every source file under `paths` (files or directories); returns every diagnostic,
    /// project-wide ones included, and the text of each file that has one ([`Tree::sources`]).
    /// `kirana-style check`, the lint plugin's project pass and `Driver.check()` share it.
    pub fn compile_paths(&self, paths: &[PathBuf]) -> (Vec<Diagnostic>, Vec<(String, String)>) {
        let tree = self.compile_tree(paths);
        (tree.diagnostics, tree.sources)
    }

    /// [`Project::compile_paths`], with the components it compiled, as the language server indexes.
    /// A Vue, Svelte or Astro component compiles as the build compiles it: its script blocks, the one
    /// the template sees with the template's `sx` bindings, so a relation anchored or read in a
    /// component counts, and its blocks' diagnostics are reported in it. An Angular component's
    /// script compiles again with its template's `[sx]` bindings, inline or in its `.html` file.
    pub fn compile_tree(&self, paths: &[PathBuf]) -> Tree {
        let mut files = Vec::new();
        let mut components = Vec::new();
        let mut angular = Vec::new();
        for path in paths {
            collect_sources(path, &mut files, SCRIPT_EXTENSIONS);
            collect_sources(path, &mut components, COMPONENT_EXTENSIONS);
            collect_sources(path, &mut angular, &["ts", "html"]);
        }
        self.walked.store(true, std::sync::atomic::Ordering::Relaxed);
        let mut tree = Tree { checked: files.len() + components.len(), ..Tree::default() };
        // Only each module's diagnostics are kept: its code and source map, which a check never
        // reads, would otherwise be held for every module until the last compiles, and the map is
        // not written at all. Its text is kept only when it reported something.
        let compiled = self.each(&files, |path| {
            let result = self
                .fs
                .read_to_string(path)
                .map(|source| {
                    let diagnostics = self.transform_with(path, &source, false).diagnostics;
                    let source = (!diagnostics.is_empty()).then_some(source);
                    (diagnostics, source)
                })
                .map_err(|error| error.to_string());
            (path.clone(), result)
        });
        for (path, result) in compiled {
            match result {
                Ok((diagnostics, source)) => {
                    if let Some(source) = source {
                        tree.sources.push((self.display_name(&path), source));
                    }
                    tree.diagnostics.extend(diagnostics);
                }
                Err(error) => tree.diagnostics.push(Diagnostic::new(
                    kirana_diagnostics::Code::ParseError,
                    self.display_name(&path),
                    Span::default(),
                    error,
                )),
            }
        }
        // A component that cannot be read has no blocks, as one with no script.
        let compiled = self.each(&components, |path| {
            let text = self.fs.read_to_string(path).unwrap_or_default();
            let framework = framework_of(path).expect("collected by a component's extension");
            let (modules, diagnostics) = self.compile_component(path, &text, framework);
            (path.clone(), text, modules, diagnostics)
        });
        // Angular (D-068): only a file that mentions `[sx]` is compiled again. What the script reports
        // is the `.ts` file's own, already reported, and what the template's bindings report is
        // dropped, so only what they apply counts.
        let read = |file: &Path| self.fs.read_to_string(file).ok();
        tree.angular = self
            .each(&angular, |path| {
                let text = read(path).filter(|text| text.contains("sx]") || text.contains("bind-sx"))?;
                let (module, diagnostics) = self.compile_angular(path, &text, &read)?;
                Some((path.clone(), module, diagnostics))
            })
            .into_iter()
            .flatten()
            .collect();
        // A project-wide diagnostic that names a component's block is reported in the component.
        let all = self.diagnostics();
        let blocks: FxHashSet<String> = compiled
            .iter()
            .flat_map(|(_, _, modules, _)| modules.iter().map(|module| self.display_name(&module.id)))
            .collect();
        let mut placed = Vec::new();
        for (path, text, modules, own) in compiled {
            let file = self.display_name(&path);
            let project = self.component_diagnostics(&modules, &file, &all);
            if !own.is_empty() || !project.is_empty() {
                tree.sources.push((file, text));
            }
            tree.diagnostics.extend(own.iter().cloned());
            placed.extend(project);
            tree.components.push((path, modules, own));
        }
        tree.diagnostics.extend(all.into_iter().filter(|diagnostic| !blocks.contains(&diagnostic.file)));
        tree.diagnostics.extend(placed);
        // A project-wide diagnostic (a relation read and never anchored, or anchored and never read)
        // points into a module that may have reported nothing itself: that module's text is read
        // now, so every report locates it, and no other module's text is held.
        let held: FxHashSet<&str> = tree.sources.iter().map(|(file, _)| file.as_str()).collect();
        let mut missing: Vec<String> = tree
            .diagnostics
            .iter()
            .filter(|diagnostic| {
                diagnostic.span != Span::default()
                    && !diagnostic.file.is_empty()
                    && !held.contains(diagnostic.file.as_str())
            })
            .map(|diagnostic| diagnostic.file.clone())
            .collect();
        missing.sort_unstable();
        missing.dedup();
        for file in missing {
            if let Ok(text) = self.fs.read_to_string(&self.path_of(&file)) {
                tree.sources.push((file, text));
            }
        }
        tree
    }
}
