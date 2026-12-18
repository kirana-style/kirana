//! `extraProperties` (D-135): a property the configuration lists is known in every module the
//! project evaluates, its own and those it imports, and in no other project's.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::Project;
use kirana_shared::OsFs;

fn temp_root() -> PathBuf {
    let root = std::env::temp_dir().join(format!("kirana-extra-properties-{}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    fs::write(
        root.join("trim.ts"),
        "import { css } from \"@kirana-style/core\"\nexport const trim = css({ whiteSpaceTrim: \"discard-inner\" })\n",
    )
    .unwrap();
    fs::canonicalize(root).unwrap()
}

fn unknown(project: &Project, path: &std::path::Path, source: &str) -> Vec<String> {
    let result = project.transform(path, source);
    result
        .diagnostics
        .iter()
        .filter(|diagnostic| diagnostic.code == Code::UnknownProperty)
        .map(|diagnostic| diagnostic.message.clone())
        .collect()
}

#[test]
fn a_listed_property_is_known_in_its_project_alone() {
    let root = temp_root();
    let config =
        |extra: &[&str]| serde_json::json!({ "root": root.to_string_lossy(), "extraProperties": extra }).to_string();
    let listing = Project::new(&config(&["white-space-trim", "wrap-inside"]), Arc::new(OsFs)).unwrap();
    let plain = Project::new(&config(&[]), Arc::new(OsFs)).unwrap();
    assert_eq!(listing.extra_properties().map(|names| names.len()), Some(2));
    assert!(plain.extra_properties().is_none());
    // The module imports a listed property from another, which the project evaluates for it.
    let path = root.join("input.tsx");
    let source = "import { css } from \"@kirana-style/core\"\nimport { trim } from \"./trim\"\nexport const a = css(trim, { wrapInside: \"avoid\" })\n";
    // One thread, the two projects in turn: what one learnt never answers the other.
    for _ in 0..2 {
        assert_eq!(unknown(&listing, &path, source), Vec::<String>::new());
        let refused = unknown(&plain, &path, source);
        assert!(refused.contains(&"wrapInside is not a CSS property".to_owned()), "{refused:?}");
    }
    let compiled = listing.transform(&path, source).code.unwrap();
    assert!(compiled.contains("export const a = \"k"), "{compiled}");
    // A tool outside a compile asks inside the project's scope.
    assert!(listing.with_extra_properties(|| kirana_css_data::is_known_property("wrap-inside")));
    assert!(!plain.with_extra_properties(|| kirana_css_data::is_known_property("wrap-inside")));
    fs::remove_dir_all(root).unwrap();
}

/// A name near no known property may be a property newer than the data: its help names the setting,
/// with the name as the list takes it. A misspelling keeps its suggestion, and a key that is no
/// property name gets no help.
#[test]
fn an_unknown_property_names_the_setting_that_lists_it() {
    let root = temp_root();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let source = "import { css } from \"@kirana-style/core\"\nexport const a = css({ rowRuleColor: \"red\", colr: \"red\", \"row rule\": \"red\" })\n";
    let result = project.transform(&root.join("help.tsx"), source);
    let helps: Vec<(&str, &[String])> = result
        .diagnostics
        .iter()
        .filter(|diagnostic| diagnostic.code == Code::UnknownProperty)
        .map(|diagnostic| (diagnostic.message.as_str(), diagnostic.help.as_slice()))
        .collect();
    let listing = "if `row-rule-color` is a CSS property newer than Kirana's data, list it in the configuration: \
                   `extraProperties: [\"row-rule-color\"]`"
        .to_owned();
    assert_eq!(
        helps,
        [
            ("rowRuleColor is not a CSS property", &[listing][..]),
            ("colr is not a CSS property", &["did you mean `color`?".to_owned()][..]),
            ("row rule is not a CSS property", &[][..]),
        ]
    );
}
