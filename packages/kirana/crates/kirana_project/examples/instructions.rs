//! The work `scripts/instructions.ts` counts the instructions of: `instructions <work> <workspace>`
//! does one piece of it, and `instructions` alone prints their names. Only what runs inside
//! [`counted`] is counted, so a work's preparation (reading files, opening a session) stays out.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use kirana_project::Project;

/// The native engine's allocator (D-123), so an allocation costs here what it costs there.
#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

/// A module's path and its source.
type Module = (PathBuf, String);

/// A work's name, as the report prints it, and what does it in the workspace at a path.
type Work = (&'static str, fn(&Path));

const WORKS: [Work; 7] = [
    ("session start", start),
    ("another session", another),
    ("build of packages/ui", build),
    ("stylesheet of packages/ui", stylesheet),
    ("changed component", change),
    ("themes", |workspace| again(workspace, "themes.ts")),
    ("styles", |workspace| again(workspace, "styles.ts")),
];

/// Callgrind starts counting when this function is entered and stops when it returns, so its name
/// is part of the script's command line.
#[inline(never)]
fn counted<T>(work: impl FnOnce() -> T) -> T {
    std::hint::black_box(work())
}

/// A session opened, and its first component: the configuration, the resolver and the first imports.
fn start(workspace: &Path) {
    let root = workspace.join("packages/ui");
    let button = read(root.join("src/components/button.styles.ts"));
    let project = counted(|| {
        let project = open(&root);
        compile(&project, &button);
        project
    });
    drop(project);
}

/// A session opened in a process that has had one, and its first module with the module it imports:
/// what a host pays a file when it opens a session for each, as a test runner's transform does.
/// The first session leaves the process's own tables built, so only the session's work is counted.
fn another(workspace: &Path) {
    let root = workspace.join("packages/kirana/budgets/instructions");
    let styles = read(root.join("styles.ts"));
    compile(&open(&root), &styles);
    let project = counted(|| {
        let project = open(&root);
        compile(&project, &styles);
        project
    });
    drop(project);
}

/// Every module of a component library, in a new session: a first build.
fn build(workspace: &Path) {
    let root = workspace.join("packages/ui");
    let (project, modules) = (open(&root), modules(&root.join("src")));
    counted(|| modules.iter().for_each(|module| compile(&project, module)));
}

/// That library's stylesheet, minified.
fn stylesheet(workspace: &Path) {
    let root = workspace.join("packages/ui");
    let project = open(&root);
    modules(&root.join("src")).iter().for_each(|module| compile(&project, module));
    assert!(!counted(|| project.stylesheet(true)).is_empty(), "packages/ui has a stylesheet");
}

/// One component saved in a session that compiled the library: what a dev server does on an edit.
fn change(workspace: &Path) {
    let root = workspace.join("packages/ui");
    let project = open(&root);
    modules(&root.join("src")).iter().for_each(|module| compile(&project, module));
    let select = read(root.join("src/components/select.styles.ts"));
    counted(|| {
        project.invalidate(&select.0);
        compile(&project, &select);
    });
}

/// One of the modules in `budgets/instructions`, compiled in a session that knows its imports.
fn again(workspace: &Path, name: &str) {
    let root = workspace.join("packages/kirana/budgets/instructions");
    let (project, module) = (open(&root), read(root.join(name)));
    compile(&project, &module);
    counted(|| compile(&project, &module));
}

fn open(root: &Path) -> Project {
    let config = serde_json::json!({ "root": root });
    Project::new(&config.to_string(), Arc::new(kirana_shared::OsFs)).expect("the root alone is a configuration")
}

fn read(path: PathBuf) -> Module {
    let source = std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    (path, source)
}

/// The modules under a folder, in the order of their paths.
fn modules(folder: &Path) -> Vec<Module> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_path_buf()];
    while let Some(folder) = folders.pop() {
        for entry in std::fs::read_dir(&folder).expect("the folder is there") {
            let path = entry.expect("the entry can be read").path();
            if path.is_dir() {
                folders.push(path);
            } else if path.extension().is_some_and(|extension| extension == "ts" || extension == "tsx") {
                found.push(read(path));
            }
        }
    }
    found.sort();
    found
}

/// Compiles a module, which must be one Kirana has something to do in or leave alone, never refuse.
fn compile(project: &Project, (path, source): &Module) {
    std::hint::black_box(project.transform_with(path, source, true));
}

fn main() {
    let mut arguments = std::env::args().skip(1);
    let (Some(name), Some(workspace)) = (arguments.next(), arguments.next()) else {
        WORKS.iter().for_each(|(name, _)| println!("{name}"));
        return;
    };
    let (_, work) = WORKS.iter().find(|(known, _)| *known == name).expect("a work this program knows");
    work(Path::new(&workspace));
}
