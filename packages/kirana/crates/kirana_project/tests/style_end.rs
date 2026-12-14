//! A definition's text cannot end the `<style>` element of a page that inlines the stylesheet
//! (KRN-OUT-011): a token's or a theme's value, a keyframe's selector, the `media()`, `supports()`
//! and `container()` helpers' text and a functional pseudo-element's argument holding `</style`
//! outside a quoted string are refused where they are written, once, with the reason a style's value
//! gets. Inside a string each is kept, and the stylesheet writes it `<\/style`.

use std::path::Path;
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::Project;
use kirana_shared::MemoryFs;

const REASON: &str =
    "`</style` outside a quoted string would end the `<style>` element of a page that inlines the stylesheet";
const HELP: &str = "write it inside a quoted string, where the stylesheet holds it as `<\\/style`";

/// One module, alone in a project: its diagnostics as `(code, message, the text the span covers)`,
/// and the stylesheet. A refusal tells how to quote, in its help or, for a declaration, its message.
fn compile(body: &str) -> (Vec<(Code, String, String)>, String) {
    let source = format!(
        "import {{ container, css, defineTheme, defineTokens, keyframes, media, supports, viewTransition }} from \"@kirana-style/core\"\n{body}"
    );
    let project = Project::new(r#"{"root":"/app"}"#, Arc::new(MemoryFs::new())).unwrap();
    let result = project.transform(Path::new("/app/input.tsx"), &source);
    let mut diagnostics = Vec::new();
    for diagnostic in result.diagnostics {
        if diagnostic.message.contains(REASON) {
            let told = diagnostic.help == [HELP] || diagnostic.message.ends_with(&format!("; {HELP}"));
            assert!(told, "{diagnostic:?}");
        }
        let (start, end) = (diagnostic.span.start as usize, diagnostic.span.end as usize);
        diagnostics.push((diagnostic.code, diagnostic.message, source[start..end].to_owned()));
    }
    (diagnostics, project.stylesheet(false))
}

/// [`compile`] for a module whose every diagnostic is a refusal for `</style`; its stylesheet holds
/// none of what was refused.
fn refusals(body: &str) -> (Vec<(Code, String, String)>, String) {
    let (diagnostics, sheet) = compile(body);
    for (_, message, _) in &diagnostics {
        assert!(message.contains(REASON), "{message}");
    }
    assert!(!sheet.to_ascii_lowercase().contains("</style"), "{sheet}");
    (diagnostics, sheet)
}

#[test]
fn a_token_value_is_refused_where_it_is_written_once() {
    let (diagnostics, sheet) = refusals(
        "export const t = defineTokens(\"t\", { bad: { value: \"</style><script>x</script>\", variable: true }, plain: \"a </STYLE\", mode: { light: \"1px\", dark: \"</style>\" } })\nexport const a = css({ width: t.plain, height: t.bad, minWidth: t.mode })\nexport const b = css({ maxWidth: t.plain })\n",
    );
    let refused = |name: &str| format!("token t.{name}: {REASON}");
    assert_eq!(
        diagnostics,
        [
            (Code::InvalidValue, refused("bad"), "bad".to_owned()),
            (Code::InvalidValue, refused("plain"), "plain: \"a </STYLE\"".to_owned()),
            (Code::InvalidValue, refused("mode"), "mode".to_owned()),
        ]
    );
    // A use reads a custom property no rule sets, as if the declaration were left out; a token used
    // only through its value, inlined elsewhere, is not refused there a second time.
    assert!(sheet.contains("width: var(--kv") && sheet.contains("max-width: var(--kv"), "{sheet}");
    assert!(!sheet.contains("@layer kirana.tokens {"), "{sheet}");
}

#[test]
fn a_quoted_token_value_is_kept_and_escaped() {
    let (diagnostics, sheet) = compile(
        "export const t = defineTokens(\"t\", { note: { value: '\"</style>\"', variable: true }, plain: \"'</Style>' '>'\", mode: { light: 'url(\"a\")', dark: 'url(x</style>.png)' }, typed: { value: \"0px\", syntax: \"<length> | </style>\" } })\nexport const a = css({ content: t.note, quotes: t.plain, backgroundImage: t.mode, width: t.typed })\n",
    );
    assert!(diagnostics.iter().all(|(code, ..)| *code != Code::InvalidValue), "{diagnostics:?}");
    for kept in
        ["\"<\\/style>\";", "quotes: '<\\/Style>' '>'", "url(x<\\/style>.png)", "syntax: \"<length> | <\\/style>\""]
    {
        assert!(sheet.contains(kept), "{kept} in {sheet}");
    }
}

#[test]
fn a_theme_value_is_refused_as_a_token_value_is() {
    let (diagnostics, sheet) = refusals(
        "export const t = defineTokens(\"t\", { size: \"1px\", mode: { light: \"1px\", dark: \"2px\" } }, { variable: true })\nexport const theme = defineTheme(t, { size: \"</style>\", mode: { light: \"</style>\", dark: \"2px\" } })\nexport const a = css({ width: t.size, height: t.mode })\n",
    );
    assert_eq!(
        diagnostics,
        [
            (Code::InvalidValue, format!("theme value for t.size: {REASON}"), "size: \"</style>\"".to_owned()),
            (Code::InvalidValue, format!("theme value for t.mode: {REASON}"), "mode".to_owned()),
        ]
    );
    // The theme leaves both tokens as they are.
    let themes = &sheet[sheet.find("@layer kirana.themes {").unwrap()..sheet.find("@layer kirana.atoms {").unwrap()];
    assert!(!themes.contains("--kv"), "{sheet}");
    let (diagnostics, sheet) = compile(
        "export const t = defineTokens(\"t\", { note: \"none\" }, { variable: true })\nexport const theme = defineTheme(t, { note: \"'</style>'\" })\nexport const a = css({ content: t.note })\n",
    );
    assert_eq!(diagnostics, []);
    assert!(sheet.contains("--kv") && sheet.contains(": '<\\/style>';"), "{sheet}");
}

#[test]
fn a_keyframe_selector_is_refused_and_a_declaration_says_why() {
    let (diagnostics, sheet) = refusals(
        "const spin = keyframes({ \"from, </style>\": { opacity: 0 }, to: { opacity: \"</Style>\" } })\nexport const a = css({ animationName: spin })\n",
    );
    assert_eq!(
        diagnostics,
        [
            (
                Code::InvalidValue,
                format!("keyframe declaration opacity: \"</Style>\" is invalid: {REASON}; {HELP}"),
                "keyframes({ \"from, </style>\": { opacity: 0 }, to: { opacity: \"</Style>\" } })".to_owned()
            ),
            (
                Code::InvalidValue,
                format!("keyframe selector \"from, </style>\": {REASON}"),
                "\"from, </style>\"".to_owned()
            ),
        ]
    );
    // The frame is left out; the rule keeps the others.
    assert!(sheet.contains("to {\n    }") && !sheet.contains("from"), "{sheet}");
    // Quoted, a selector is kept as written, escaped; an unknown property is named as before.
    let (diagnostics, sheet) = compile(
        "const spin = keyframes({ '\"</style>\"': { opacity: 0 }, to: { colour: \"red\" } })\nexport const a = css({ animationName: spin })\n",
    );
    assert_eq!(
        diagnostics.iter().map(|(code, message, _)| (*code, message.as_str())).collect::<Vec<_>>(),
        [(Code::InvalidValue, "keyframe declaration colour: \"red\" is invalid")]
    );
    assert!(sheet.contains("\"<\\/style>\" {"), "{sheet}");
}

#[test]
fn the_query_helpers_are_refused_as_condition_keys_are() {
    let (diagnostics, sheet) = refusals(
        "const m = media(\"screen and </style>\")\nconst s = supports(\"</STYLE>\")\nconst c = container(\"</style>\")\nconst n = container(\"(width > 1px)\", \"a</style>\")\nexport const a = css({ padding: { base: \"1px\", [m]: \"2px\" }, margin: { base: \"1px\", [s]: \"2px\" }, width: { base: \"1px\", [c]: \"2px\" }, height: { base: \"1px\", [n]: \"2px\" } })\nexport const b = css({ color: { base: \"red\", [media(\"</style>\")]: \"blue\" } })\nexport const v = viewTransition({ old: { opacity: { base: 1, [m]: 0 } } })\n",
    );
    let refused = |key: &str| format!("{key:?}: {REASON}");
    // One error each, where the helper is called: a key or a value it makes reports nothing more.
    assert_eq!(
        diagnostics,
        [
            (
                Code::UnknownCondition,
                refused("@media screen and </style>"),
                "media(\"screen and </style>\")".to_owned()
            ),
            (Code::UnknownCondition, refused("@supports </STYLE>"), "supports(\"</STYLE>\")".to_owned()),
            (Code::UnknownCondition, refused("@container </style>"), "container(\"</style>\")".to_owned()),
            (
                Code::UnknownCondition,
                refused("@container a</style> (width > 1px)"),
                "container(\"(width > 1px)\", \"a</style>\")".to_owned()
            ),
            (Code::UnknownCondition, refused("@media </style>"), "media(\"</style>\")".to_owned()),
        ]
    );
    assert!(!sheet.contains("@media") && !sheet.contains("@supports") && !sheet.contains("@container"), "{sheet}");
    // Inside a string each is a query, written with the escape.
    let (diagnostics, sheet) = compile(
        "export const a = css({ padding: { base: \"1px\", [supports('(content: \"</style>\")')]: \"2px\", [container('style(--x: \"</style>\")', '\"</style>\"')]: \"3px\", [media('(--x: \"</style>\")')]: \"4px\" } })\n",
    );
    assert!(diagnostics.iter().all(|(code, ..)| *code != Code::UnknownCondition), "{diagnostics:?}");
    for kept in [
        "@supports (content: \"<\\/style>\")",
        "@container \"<\\/style>\" style(--x: \"<\\/style>\")",
        "@media (--x: \"<\\/style>\")",
    ] {
        assert!(sheet.contains(kept), "{kept} in {sheet}");
    }
}

#[test]
fn a_functional_pseudo_element_is_refused() {
    let (diagnostics, _) = refusals(
        "export const a = css({ \"::part(label </Style>)\": { color: \"red\" }, \"::before\": { content: '\"\"' } })\n",
    );
    assert_eq!(
        diagnostics,
        [(
            Code::UnknownCondition,
            format!("\"::part(label </Style>)\": {REASON}"),
            "\"::part(label </Style>)\"".to_owned()
        )]
    );
    let (diagnostics, sheet) = compile("export const a = css({ '::highlight(\"</style>\")': { color: \"red\" } })\n");
    assert_eq!(diagnostics, []);
    assert!(sheet.contains("::highlight(\"<\\/style>\")"), "{sheet}");
}

/// What the inspection API shows is the author's text, not the stylesheet's: the escape is the same
/// CSS, and a hover or a lint message reads as the value was written.
#[test]
fn inspection_shows_the_value_as_written() {
    let project = Project::new(r#"{"root":"/app"}"#, Arc::new(MemoryFs::new())).unwrap();
    let path = Path::new("/app/input.tsx");
    let source = "import { css } from \"@kirana-style/core\"\nexport const a = css({ content: '\"</style>\"' })\n";
    assert_eq!(project.transform(path, source).diagnostics, []);
    let sites = project.sites(path);
    let atom = &sites[0].atoms[0];
    assert_eq!(atom.value, "\"</style>\"");
    assert!(atom.rule.ends_with("{ content: \"</style>\" }"), "{}", atom.rule);
    assert!(project.stylesheet(false).contains("content: \"<\\/style>\";"));
}
