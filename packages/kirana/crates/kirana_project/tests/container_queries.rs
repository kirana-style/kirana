//! What the compiler writes and warns for a container query (spec 08, condition kinds): a style or
//! scroll-state query, whose first word is no container's name, written with a space after its colon
//! or without one, is one condition, ranked, negated and written as the query it is; and the
//! `container()` helper reads its query's name as a `@container` key does.

use std::sync::Arc;

use kirana_diagnostics::{Code, Diagnostic};
use kirana_project::Project;
use kirana_shared::OsFs;

/// The diagnostics and the stylesheet of `css({ … })` holding `declarations`, compiled as `input.ts`
/// in a package named `app`.
fn compile(declarations: &str) -> (Vec<Code>, String) {
    let (diagnostics, sheet) = compile_module("", declarations);
    (diagnostics.iter().map(|diagnostic| diagnostic.code).collect(), sheet)
}

/// The diagnostics, the module's and then the project's (`class-name-collision` among them), and the
/// stylesheet of a module that first runs `statements`, which may call `container()`, then exports
/// `css({ … })` holding `declarations`.
fn compile_module(statements: &str, declarations: &str) -> (Vec<Diagnostic>, String) {
    let root = std::env::temp_dir().join(format!(
        "kirana-container-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    let config = serde_json::json!({ "root": root }).to_string();
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let source = format!(
        "import {{ container, css }} from \"@kirana-style/core\"\n{statements}\nexport const box = css({{ {declarations} }})\n"
    );
    let mut diagnostics = project.transform(&root.join("input.ts"), &source).diagnostics;
    diagnostics.extend(project.diagnostics());
    let sheet = project.stylesheet(false);
    std::fs::remove_dir_all(root).unwrap();
    (diagnostics, sheet)
}

/// Two spellings of one style query are one condition, as two spellings of one `@media` query are:
/// the later replaces the earlier, with no warning that the two tie.
#[test]
fn two_spellings_of_a_style_query_are_one_condition() {
    for (spaced, packed) in [
        ("@container style(--x: 1)", "@container style(--x:1)"),
        ("@container card style(--x: 1)", "@container card style(--x:1)"),
        ("@container scroll-state(stuck: top)", "@container scroll-state(stuck:top)"),
    ] {
        let (codes, sheet) =
            compile(&format!("color: {{ base: \"black\", \"{spaced}\": \"red\", \"{packed}\": \"blue\" }}"));
        assert!(codes.is_empty(), "{spaced}: {codes:?}");
        assert_eq!(sheet.matches("@container").count(), 1, "{sheet}");
        assert!(sheet.contains(&format!("{spaced} {{")), "{sheet}");
        assert!(sheet.contains("color: blue") && !sheet.contains("color: red"), "{sheet}");
    }
}

/// A style query and its negation never match together, whichever spelling either has: an entry
/// under both is unreachable, and two entries, one under each, do not tie.
#[test]
fn a_style_query_and_its_negation_are_exclusive() {
    let (codes, sheet) =
        compile("color: { \"@container style(--x: 1)\": { \"@container not style(--x:1)\": \"red\" } }");
    assert_eq!(codes, [Code::UnreachableEntry]);
    assert!(!sheet.contains("@container"), "{sheet}");
    let (codes, sheet) = compile(
        "color: { base: \"black\", \"@container style(--x: 1)\": \"red\", \"@container not style(--x: 1)\": \"blue\" }",
    );
    assert!(codes.is_empty(), "{codes:?}");
    assert!(sheet.contains("@container style(--x: 1) {") && sheet.contains("@container not style(--x: 1) {"));
}

/// A width named in a style query is a property's, not the container's: it is written as written,
/// whatever the spacing, and ranks above a width query as other features do.
#[test]
fn a_style_query_on_a_width_property_stays_one() {
    let (codes, sheet) = compile(
        "color: { base: \"black\", \"@container style(min-width:10px)\": \"red\", \"@container (width >= 50px)\": \"blue\" }",
    );
    assert!(codes.is_empty(), "{codes:?}");
    assert!(!sheet.contains("style(width"), "{sheet}");
    let style = sheet.find("@container style(min-width: 10px) {").unwrap_or_else(|| panic!("{sheet}"));
    let width = sheet.find("@container (width >= 50px) {").unwrap_or_else(|| panic!("{sheet}"));
    assert!(width < style, "{sheet}");
}

/// A name written at the start of the helper's query is the container's, as it is at the start of a
/// key's: the helper and the key make one condition, and the later entry replaces the earlier, as two
/// spellings of one key do, instead of two conditions with one class name.
#[test]
fn a_name_in_the_helpers_query_is_the_containers() {
    for (statements, later) in [
        ("const c = container(\"card (width >= 1px)\")", "\"@container card (width >= 1px)\": \"blue\""),
        ("const c = container(\"card  (min-width:1px)\")", "\"@container card (width >= 1px)\": \"blue\""),
        ("const c = container(\"card (width >= 1px)\")", "[container(\"(width >= 1px)\", \"card\")]: \"blue\""),
        ("const c = container(\"(width >= 1px)\", \" card \")", "\"@container card (width >= 1px)\": \"blue\""),
    ] {
        let (diagnostics, sheet) =
            compile_module(statements, &format!("color: {{ base: \"black\", [c]: \"red\", {later} }}"));
        assert!(diagnostics.is_empty(), "{statements}: {diagnostics:?}");
        assert_eq!(sheet.matches("@container").count(), 1, "{sheet}");
        assert!(sheet.contains("@container card (width >= 1px) {"), "{sheet}");
        assert!(sheet.contains("color: blue") && !sheet.contains("color: red"), "{sheet}");
    }
    // The key first, the helper later: the helper's value is the one kept.
    let (diagnostics, sheet) = compile_module(
        "const c = container(\"card (width >= 1px)\")",
        "color: { base: \"black\", \"@container card (width >= 1px)\": \"blue\", [c]: \"red\" }",
    );
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    assert!(sheet.contains("color: red") && !sheet.contains("color: blue"), "{sheet}");
}

/// A name given both in the query and as the second argument, the same or not, and a second argument
/// the grammar does not read as a name, are `unknown-condition` at the call: the key the two make would
/// name another container, or none.
#[test]
fn a_name_the_key_would_not_read_is_refused() {
    for (call, reason) in [
        (
            "container(\"card (width >= 1px)\", \"panel\")",
            "\"@container panel card (width >= 1px)\": the query names the container `card` and the second argument names it `panel`",
        ),
        (
            "container(\"card (width >= 1px)\", \"card\")",
            "\"@container card card (width >= 1px)\": the container `card` is named twice, in the query and as the second argument",
        ),
        (
            "container(\"(width >= 1px)\", \"none\")",
            "\"@container none (width >= 1px)\": \"none\" is not a container name",
        ),
        (
            "container(\"(width >= 1px)\", \"card x\")",
            "\"@container card x (width >= 1px)\": \"card x\" is not a container name",
        ),
        ("container(\"(width >= 1px)\", \"\")", "\"@container  (width >= 1px)\": \"\" is not a container name"),
    ] {
        let (diagnostics, sheet) =
            compile_module(&format!("const c = {call}"), "color: { base: \"black\", [c]: \"red\" }");
        let [diagnostic] = diagnostics.as_slice() else { panic!("{call}: {diagnostics:?}") };
        assert_eq!(diagnostic.code, Code::UnknownCondition, "{call}");
        assert_eq!(diagnostic.message, reason, "{call}");
        assert!(!sheet.contains("@container"), "{sheet}");
    }
}
