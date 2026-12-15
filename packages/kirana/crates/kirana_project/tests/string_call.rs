//! A call of the global `String` with a value known at build time is folded to the string a
//! template literal makes of that value, in a style and inside a helper; anything else leaves the
//! call a runtime value, as before.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::{Project, Transformed};
use kirana_shared::OsFs;

fn temp_project(files: &[(&str, &str)]) -> (PathBuf, Project) {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-string-call-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"string-call"}"#).unwrap();
    for (name, contents) in files {
        fs::write(root.join(name), contents).unwrap();
    }
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    (root.clone(), Project::new(&config, Arc::new(OsFs)).unwrap())
}

const PRELUDE: &str = "import { css } from \"@kirana-style/core\"\nconst ROW = 1.8\n";

/// The module `body` follows the prelude in, compiled in a project of its own with `files` beside it.
fn compile(files: &[(&str, &str)], body: &str) -> (Transformed, String) {
    let (root, project) = temp_project(files);
    let result = project.transform(&root.join("app.tsx"), &format!("{PRELUDE}{body}\n"));
    let stylesheet = project.stylesheet(false);
    fs::remove_dir_all(root).unwrap();
    (result, stylesheet)
}

fn codes(result: &Transformed) -> Vec<Code> {
    result.diagnostics.iter().map(|diagnostic| diagnostic.code).collect()
}

/// Whether `value`, as a custom property, which takes any text, compiles to a class, with the
/// stylesheet.
fn folds(value: &str) -> (bool, String) {
    let (result, stylesheet) = compile(&[], &format!("export const a = css({{ \"--row\": {value} }})"));
    let code = result.code.clone().unwrap();
    let folded = code.contains("export const a = \"k");
    assert_eq!(folded, !codes(&result).contains(&Code::DynamicBridged), "{value}\n{code}");
    (folded, stylesheet)
}

/// `String(x)` is what `${x}` is, for every value a template converts: one class, one rule.
#[test]
fn string_of_a_known_value_is_what_a_template_makes_of_it() {
    for argument in
        ["ROW", "1.8", "\"1.8\"", "-0", "1e21", "ROW * 2 > 3", "null", "undefined", "(ROW)", "ROW as number"]
    {
        let (string, string_css) = folds(&format!("String({argument})"));
        let (template, template_css) = folds(&format!("`${{{argument}}}`"));
        assert!(string && template, "{argument}");
        assert_eq!(string_css, template_css, "{argument}");
    }
    let (_, css) = folds("String(ROW)");
    assert!(css.contains("--row: 1.8;"), "{css}");
    assert!(!css.contains("var(--"), "{css}");
    // No argument is the empty string; the callee may sit in parentheses.
    let (empty, css) = folds("`${String()}1.5`");
    assert!(empty && css.contains("--row: 1.5;"), "{css}");
    assert!(folds("(String)(ROW)").0);
}

/// JavaScript ignores every argument after the first: the call folds when each of them is known
/// and only builds its value, and stays a runtime value when one may act or is known only then.
#[test]
fn arguments_after_the_first_must_only_build_their_value() {
    let (string, css) = folds("String(ROW, 2, `${ROW}`)");
    assert!(string && css.contains("--row: 1.8;"), "{css}");
    for value in ["String(ROW, log())", "String(ROW, globalThis.later)"] {
        assert!(!folds(value).0, "{value}");
    }
}

/// What a template does not convert, what is not a call of the global `String`, and a value known
/// only at runtime keep the call a runtime value, bridged as before.
#[test]
fn anything_else_stays_a_runtime_value() {
    for value in [
        "String(Date.now())",
        "String(...[ROW])",
        "String([ROW])",
        "String({ row: ROW })",
        "String(css({ color: \"red\" }))",
        "new String(ROW) as unknown as string",
        "String.raw`${ROW}`",
        "String.fromCharCode(49)",
        "globalThis.String(ROW)",
    ] {
        assert!(!folds(value).0, "{value}");
    }
}

/// A `String` the module declares, a parameter or an import is the author's own function: it is
/// applied as any helper is, never taken for the global.
#[test]
fn a_string_the_module_binds_is_its_own_function() {
    let own = "\nconst String = (value: number) => `${value * 2}`";
    let (result, css) = compile(&[], &format!("{own}\nexport const a = css({{ lineHeight: String(ROW) }})"));
    assert_eq!(codes(&result), []);
    assert!(css.contains("line-height: 3.6;"), "{css}");

    let helper = "const line = (String: (value: number) => string) => ({ lineHeight: String(ROW) })";
    let (result, css) =
        compile(&[], &format!("{helper}\nexport const a = css(line((value: number) => `${{value}}px`))"));
    assert_eq!(codes(&result), []);
    assert!(css.contains("line-height: 1.8px;"), "{css}");

    let imported = "export const String = (value: number) => `${value}em`\n";
    let (result, css) = compile(
        &[("own.ts", imported)],
        "import { String } from \"./own\"\nexport const a = css({ lineHeight: String(ROW) })",
    );
    assert_eq!(codes(&result), []);
    assert!(css.contains("line-height: 1.8em;"), "{css}");
}

/// Inside a helper the evaluator applies, `String(x)` folds on the helper's arguments, with no
/// argument too; an argument after the first is run, so one that cannot be read keeps the call a
/// runtime value, and one the helper cannot lower leaves the helper unapplied.
#[test]
fn a_helper_folds_string_of_its_parameters() {
    let helpers = "const line = (value: number) => ({ lineHeight: String(value), content: `\"${String()}\"` })\n\
                   const both = (value: number) => String(value, `${value}`)\n\
                   const deep = (value: number, holder: { inner?: { at: number } }) => String(value, holder.inner.at)\n\
                   const later = (value: number) => String(value, Date.now())\n";
    let (result, css) = compile(
        &[],
        &format!(
            "{helpers}export const a = css(line(1.8))\nexport const b = css({{ opacity: both(0.5) }})\nexport const c = css({{ zIndex: deep(2, {{}}) }})\nexport const d = css({{ order: later(3) }})"
        ),
    );
    let code = result.code.clone().unwrap();
    assert!(code.contains("export const a = \"k"), "{code}");
    assert!(code.contains("export const b = \"k"), "{code}");
    assert!(css.contains("line-height: 1.8;"), "{css}");
    assert!(css.contains("content: \"\";"), "{css}");
    assert!(css.contains("opacity: 0.5;"), "{css}");
    assert!(css.contains("z-index: var(--"), "{css}");
    assert!(css.contains("order: var(--"), "{css}");
    assert_eq!(codes(&result), [Code::DynamicBridged, Code::DynamicBridged]);
}

/// A constant holding a folded `String(x)` only builds its value, as one holding a template does:
/// once every read of it is folded away, it goes with them.
#[test]
fn a_constant_holding_a_folded_call_goes_with_its_reads() {
    let (result, css) = compile(&[], "const LINE = String(ROW)\nexport const a = css({ lineHeight: LINE })");
    let code = result.code.clone().unwrap();
    assert!(!code.contains("LINE"), "{code}");
    assert!(css.contains("line-height: 1.8;"), "{css}");
}

/// `export --definitions` writes `String(token)` as the token, as it writes `${token}`, and keeps
/// what a template given to `String` read.
#[test]
fn the_export_writes_string_of_a_token_as_the_token() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { x: \"4px\" })\n";
    let styles = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\n\
                  export const a = css({ padding: String(space.x), boxShadow: String(`${space.x} 0`), inset: `${space.x}` })\n\
                  export const gap = String(4)\n";
    let (root, project) = temp_project(&[("tokens.ts", tokens), ("styles.ts", styles)]);
    let (json, diagnostics) = project.export(std::slice::from_ref(&root), true);
    fs::remove_dir_all(&root).unwrap();
    assert_eq!(diagnostics.len(), 0, "{diagnostics:?}");
    let entries = json["styles"][0]["entries"].as_array().unwrap().clone();
    let written = |property: &str| {
        entries.iter().find(|entry| entry["property"] == property).map(|entry| entry["written"].clone()).unwrap()
    };
    assert_eq!(written("padding"), written("inset"));
    assert_eq!(written("padding"), serde_json::json!({ "template": [{ "token": "space.x" }] }));
    assert_eq!(written("box-shadow"), serde_json::json!({ "template": [{ "token": "space.x" }, " 0"] }));
}
