//! The names definitions get. A definition's name is hashed from its declarations as
//! `kirana_ir::canonical` writes them, which is the compiler's own text and not the toolchain's
//! `Debug` output. Every literal below is the name its input has always had, so a change to the
//! written form, or to a toolchain, that would rename a definition fails here.

use std::sync::Arc;

use kirana_project::Project;
use kirana_shared::OsFs;

const CORE: &str = "import { counterStyle, css, defineTheme, defineTokens, keyframes, positionTry, viewTransition } from \"@kirana-style/core\"\n";

/// The stylesheet of `source`, compiled as `input.ts` in a package named `app` beside `files`, which
/// must compile without a diagnostic.
fn stylesheet(files: &[(&str, &str)], source: &str) -> String {
    let root = std::env::temp_dir().join(format!(
        "kirana-names-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    for (name, contents) in files {
        std::fs::write(root.join(name), contents).unwrap();
    }
    let config = serde_json::json!({ "root": root }).to_string();
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let result = project.transform(&root.join("input.ts"), &[CORE, source].concat());
    let diagnostics: Vec<_> = result.diagnostics.iter().map(|d| d.message.clone()).collect();
    assert!(diagnostics.is_empty(), "{diagnostics:?}");
    let sheet = project.stylesheet(false);
    std::fs::remove_dir_all(root).unwrap();
    sheet
}

fn assert_named(sheet: &str, expected: &str) {
    assert!(sheet.contains(expected), "{expected} not in\n{sheet}");
}

/// The overrides hold a plain value, one per mode, and a string with a quote, a backslash and
/// characters outside ASCII.
#[test]
fn a_theme_keeps_its_name() {
    let sheet = stylesheet(
        &[],
        r#"const tone = defineTokens("tone", { ink: "black", mark: '"x"', gap: { light: "1px", dark: "2px" } }, { variable: true })
export const dark = defineTheme(tone, { ink: "navy", mark: '"→ \\\\ \\" é"', gap: { light: "3px", dark: "4px" } })
export const a = css(dark, { color: tone.ink, content: tone.mark, gap: tone.gap })
"#,
    );
    assert_named(&sheet, "--kvHkz3: \"→ \\\\ \\\" é\";");
    assert_named(&sheet, ".ktp8b6 {");
}

/// Frames with a shorthand expanded, a backslash and characters outside ASCII.
#[test]
fn keyframes_keep_their_name() {
    let sheet = stylesheet(
        &[],
        r#"export const fade = keyframes({ from: { opacity: 0 }, "50%": { fontFamily: '"→ é", serif', margin: "1px 2px" }, "75%": { fontFamily: '"a\\\\b", serif' }, to: { transform: "rotate(1turn)" } })
export const a = css({ animationName: fade })
"#,
    );
    assert_named(&sheet, "@keyframes kf3QAJ {");
}

#[test]
fn a_position_try_keeps_its_name() {
    let sheet = stylesheet(
        &[],
        r#"export const below = positionTry({ positionArea: "bottom", margin: "4px 2px" })
export const a = css({ positionTryFallbacks: below })
"#,
    );
    assert_named(&sheet, "@position-try --kpHUgd {");
}

/// Symbols with an escaped backslash, an escaped quote and characters outside ASCII.
#[test]
fn a_counter_style_keeps_its_name() {
    let sheet = stylesheet(
        &[],
        r#"export const marks = counterStyle({ system: "cyclic", symbols: '"✓" "→" "\\\\" "\\"" "é"', suffix: '" "' })
export const a = css({ listStyleType: marks })
"#,
    );
    assert_named(&sheet, "@counter-style kcVd0l {");
}

/// Three parts written out of order, one with a rule under a media query.
#[test]
fn a_view_transition_keeps_its_name() {
    let sheet = stylesheet(
        &[],
        r#"export const slide = viewTransition({ new: { opacity: 1 }, old: { opacity: { base: 0, "@media (prefers-reduced-motion: reduce)": 1 }, animationDuration: "0.2s" }, group: { animationTimingFunction: "ease" } })
export const a = css(slide)
"#,
    );
    assert_named(&sheet, ".kwe5xe {\n    view-transition-class: kwe5xe;");
}

/// A namespace object lists its members in the order of each name as the written form quotes it,
/// which is not the order of the names themselves: a space, `!` and `$` sort around the closing
/// quote, and a quote, a backslash and control characters take a backslash. Here the namespace is
/// read as the frames of a keyframes rule, whose name and frames keep that order.
#[test]
fn a_namespace_keeps_its_order() {
    let names = ["a", "a!", "a b", "a\"\"", "a\\b", "a[]", "a\n", "a\t", "a\u{1}", "aé", "ab", "a$", "b"];
    let mut module = String::new();
    for (index, name) in names.iter().enumerate() {
        let quoted = serde_json::to_string(name).unwrap();
        module.push_str(&format!("const f{index} = {{ opacity: 0.{index:02} }}\nexport {{ f{index} as {quoted} }}\n"));
    }
    let sheet = stylesheet(
        &[("t.ts", &module)],
        "import * as t from \"./t\"\nexport const k = keyframes(t)\nexport const a = css({ animationName: k })\n",
    );
    assert_named(&sheet, "@keyframes kfFY1J {");
    let order: Vec<&str> =
        sheet.lines().filter_map(|line| line.trim().strip_prefix("opacity: ")?.strip_suffix(';')).collect();
    // "a b", "a!", "a", "a$", "a[]", "a\"\"", "a\\b", "a\n", "a\t", "a\u{1}", "ab", "aé", "b".
    assert_eq!(
        order,
        ["0.02", "0.01", "0", "0.11", "0.05", "0.03", "0.04", "0.06", "0.07", "0.08", "0.1", "0.09", "0.12"]
    );
}

/// Two modules that call `positionTry()` with the same block get one name, and the stylesheet writes
/// its rule once, each declaration in it once; a different block gets a rule of its own.
#[test]
fn one_position_try_block_is_one_rule() {
    let root = std::env::temp_dir().join(format!(
        "kirana-names-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    let config = serde_json::json!({ "root": root }).to_string();
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let below = "positionTry({ positionArea: \"bottom\", marginTop: \"4px\" })";
    let first = format!(
        "{CORE}const below = {below}\nconst above = positionTry({{ positionArea: \"top\" }})\nexport const a = css({{ positionTryFallbacks: `${{below}}, ${{above}}` }})\n"
    );
    let second = format!("{CORE}const below = {below}\nexport const b = css({{ positionTryFallbacks: below }})\n");
    let (a, b) = (root.join("a.ts"), root.join("b.ts"));
    let results = project.transform_many(&[(a.as_path(), first.as_str()), (b.as_path(), second.as_str())], false);
    for result in &results {
        let diagnostics: Vec<_> = result.diagnostics.iter().map(|d| d.message.clone()).collect();
        assert!(diagnostics.is_empty(), "{diagnostics:?}");
    }
    let sheet = project.stylesheet(false);
    std::fs::remove_dir_all(root).unwrap();
    let count = |text: &str| sheet.matches(text).count();
    let rules: Vec<&str> =
        sheet.lines().filter_map(|line| line.trim().strip_prefix("@position-try ")?.strip_suffix(" {")).collect();
    assert_eq!(rules.len(), 2, "{sheet}");
    for rule in &rules {
        assert_eq!(count(&format!("@position-try {rule} {{")), 1, "{sheet}");
    }
    assert_eq!(count("position-area: bottom;"), 1, "{sheet}");
    assert_eq!(count("margin-top: 4px;"), 1, "{sheet}");
    assert_eq!(count("position-area: top;"), 1, "{sheet}");
    // Both styles name the one rule: `a` with the other block's after it, `b` alone.
    let fallbacks: Vec<&str> = sheet
        .lines()
        .filter_map(|line| line.trim().strip_prefix("position-try-fallbacks: ")?.strip_suffix(';'))
        .collect();
    assert_eq!(fallbacks.len(), 2, "{sheet}");
    let alone = fallbacks.iter().find(|list| !list.contains(',')).unwrap();
    let both = fallbacks.iter().find(|list| list.contains(',')).unwrap();
    assert!(rules.contains(alone), "{sheet}");
    assert!(both.starts_with(&format!("{alone}, ")), "{sheet}");
    assert!(rules.contains(&&both[alone.len() + 2..]), "{sheet}");
}
