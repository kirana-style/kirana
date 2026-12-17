//! A call of the global `Number` with a value known at build time is folded to the number the unary
//! `+` makes of that value, in a style and inside a helper; anything else leaves the call a runtime
//! value. What it shares with `String` (its arguments, shadowing) is in `string_call.rs`.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::{Project, Transformed};
use kirana_shared::OsFs;

fn temp_project(files: &[(&str, &str)]) -> (PathBuf, Project) {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-number-call-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"number-call"}"#).unwrap();
    for (name, contents) in files {
        fs::write(root.join(name), contents).unwrap();
    }
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    (root.clone(), Project::new(&config, Arc::new(OsFs)).unwrap())
}

const PRELUDE: &str = "import { css, defineTokens } from \"@kirana-style/core\"\nconst ROW = \"1.8\"\nconst space = defineTokens(\"space\", { x: \"4px\" })\n";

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

/// Whether `value`, as a custom property, which takes any number, compiles to a class, with the
/// stylesheet.
fn folds(value: &str) -> (bool, String) {
    let (result, stylesheet) = compile(&[], &format!("export const a = css({{ \"--row\": {value} }})"));
    let code = result.code.clone().unwrap();
    let folded = code.contains("export const a = \"k");
    assert_eq!(folded, !codes(&result).contains(&Code::DynamicBridged), "{value}\n{code}");
    (folded, stylesheet)
}

/// `Number(x)` is what `+x` is, for every value the operator converts: one class, one rule.
#[test]
fn number_of_a_known_value_is_what_the_unary_plus_makes_of_it() {
    for argument in [
        "ROW",
        "1.8",
        "\" 0x10 \"",
        "\"\"",
        "\"1e3\"",
        "\"-0\"",
        "true",
        "null",
        "undefined",
        "\"4px\"",
        "`${ROW}5`",
        "ROW as string",
    ] {
        let (number, number_css) = folds(&format!("Number({argument})"));
        let (plus, plus_css) = folds(&format!("+({argument})"));
        assert!(number && plus, "{argument}");
        assert_eq!(number_css, plus_css, "{argument}");
    }
    for (value, written) in [
        ("Number(ROW)", "1.8"),
        ("Number(\" 0x10 \")", "16"),
        ("Number(\"4px\")", "NaN"),
        ("Number()", "0"),
        ("Number(ROW) * 2", "3.6"),
        ("Number(String(ROW), 2)", "1.8"),
    ] {
        let (folded, css) = folds(value);
        assert!(folded && css.contains(&format!("--row: {written};")), "{value}\n{css}");
    }
}

/// What the operator does not convert, what is not a call of the global `Number`, and a value known
/// only at runtime keep the call a runtime value, bridged as before. A token is CSS text whose
/// number is not the compiler's to read.
#[test]
fn anything_else_stays_a_runtime_value() {
    for value in [
        "Number(Date.now())",
        "Number(...[ROW])",
        "Number([ROW])",
        "Number({ row: ROW })",
        "Number(space.x)",
        "Number(ROW, log())",
        "Number.parseFloat(ROW)",
        "globalThis.Number(ROW)",
    ] {
        assert!(!folds(value).0, "{value}");
    }
}

/// A text that is no number is the same mistake written with `Number` as with `+`: a property that
/// takes no `NaN` says so at build time.
#[test]
fn a_text_that_is_no_number_is_reported() {
    for value in ["Number(\"top\")", "+\"top\""] {
        let (result, _) = compile(&[], &format!("export const a = css({{ zIndex: {value} }})"));
        assert_eq!(codes(&result), [Code::InvalidValue], "{value}");
    }
}

/// A `Number` the module declares, takes as a parameter or imports is the author's own function.
#[test]
fn a_number_the_module_binds_is_its_own_function() {
    let own = "const Number = (value: string) => `${value}em`\nexport const a = css({ lineHeight: Number(ROW) })";
    let (result, css) = compile(&[], own);
    assert_eq!(codes(&result), []);
    assert!(css.contains("line-height: 1.8em;"), "{css}");

    let (result, css) = compile(
        &[("own.ts", "export const Number = (value: string) => `${value}px`\n")],
        "import { Number } from \"./own\"\nexport const a = css({ lineHeight: Number(ROW) })",
    );
    assert_eq!(codes(&result), []);
    assert!(css.contains("line-height: 1.8px;"), "{css}");
}

/// Inside a helper the evaluator applies, `Number(x)` folds on the helper's arguments, with no
/// argument too. The helper builds its object at build time, so it is a style and no error.
#[test]
fn a_helper_folds_number_of_its_parameters() {
    let (result, css) = compile(
        &[],
        "const layer = (value: string) => ({ zIndex: Number(value) * 2, order: Number() })\nexport const a = css(layer(\"4\"))",
    );
    assert_eq!(codes(&result), []);
    assert!(css.contains("z-index: 8;"), "{css}");
    assert!(css.contains("order: 0;"), "{css}");
}

/// A constant holding a folded `Number(x)` only builds its value, as one holding `+x` does: once
/// every read of it is folded away, it goes with them.
#[test]
fn a_constant_holding_a_folded_call_goes_with_its_reads() {
    let (result, css) = compile(&[], "const LINE = Number(ROW)\nexport const a = css({ lineHeight: LINE })");
    let code = result.code.clone().unwrap();
    assert!(!code.contains("LINE"), "{code}");
    assert!(css.contains("line-height: 1.8;"), "{css}");
}
