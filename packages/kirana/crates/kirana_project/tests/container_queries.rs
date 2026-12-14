//! What the compiler writes and warns for a container query whose first word is no container's name
//! (spec 08, condition kinds): a style or scroll-state query, written with a space after its colon or
//! without one, is one condition, ranked, negated and written as the query it is.

use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::Project;
use kirana_shared::OsFs;

/// The diagnostics and the stylesheet of `css({ … })` holding `declarations`, compiled as `input.ts`
/// in a package named `app`.
fn compile(declarations: &str) -> (Vec<Code>, String) {
    let root = std::env::temp_dir().join(format!(
        "kirana-container-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    let config = serde_json::json!({ "root": root }).to_string();
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let source =
        format!("import {{ css }} from \"@kirana-style/core\"\nexport const box = css({{ {declarations} }})\n");
    let result = project.transform(&root.join("input.ts"), &source);
    let codes = result.diagnostics.iter().map(|diagnostic| diagnostic.code).collect();
    let sheet = project.stylesheet(false);
    std::fs::remove_dir_all(root).unwrap();
    (codes, sheet)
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
