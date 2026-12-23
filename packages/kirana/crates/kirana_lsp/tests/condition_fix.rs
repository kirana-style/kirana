//! The quick fix for a condition written as a style's key (`unknown-condition`): its declarations
//! move into the properties they set, and nothing is offered where that could change a style.

mod common;

use common::{Project, applied, codes, project};
use serde_json::{Value, json};

const TOKENS: &str = r#"import { defineTokens, relation, select } from "@kirana-style/core"
export const space = defineTokens("space", { 4: "1rem", 8: "2rem" }, { variable: true })
export const md = "@media (width >= 48rem)"
export const breakpoint = { md, lg: "@media (width >= 64rem)" }
export const icon = select.child("svg")
const card = relation("panel")
export const panel = card
export const lit = card.within(":hover")
"#;

const HEAD: &str = r#"import { css, recipe, relation, select } from "@kirana-style/core"
import { breakpoint, icon, lit, md, panel, space } from "./tokens"
const card = relation("card")
const sm = "@media (width >= 40rem)"
const plain = "color"
const typed: string = ":hover"
const template = `:hover`
const base = { color: "green" }
"#;

/// The title of each fix offered for each `unknown-condition` of the code, with what the code is
/// after it and the diagnostics' codes then.
fn fixes(p: &mut Project, code: &str) -> Vec<(String, String, Vec<String>)> {
    // A relation is anchored where one is read, so neither is reported.
    let anchor = if code.contains("[lit]") {
        "\nexport const anchored = <i sx={panel.anchor} />\n"
    } else if code.contains("card.") {
        "\nexport const anchored = <i sx={card.anchor} />\n"
    } else {
        "\n"
    };
    let text = format!("{HEAD}{code}{anchor}");
    let diagnostics = p.open("a.tsx", &text);
    assert!(codes(&diagnostics).contains(&"unknown-condition"), "{code}: {diagnostics:?}");
    let mut actions: Vec<Value> = Vec::new();
    // Every diagnostic at once, as an editor sends those under the cursor.
    let params = json!({
        "textDocument": { "uri": p.uri("a.tsx") },
        "range": diagnostics[0]["range"],
        "context": { "diagnostics": diagnostics },
    });
    actions.extend(p.ask("codeAction", params).unwrap().as_array().unwrap().iter().cloned());
    actions.retain(|action| action["kind"] == "quickfix");
    let out: Vec<_> = actions
        .iter()
        .map(|action| {
            assert_eq!(action["diagnostics"].as_array().unwrap().len(), 1);
            let after = applied(&text, &action["edit"]["changes"][p.uri("a.tsx")]);
            let left = codes(&p.open("a.tsx", &after)).into_iter().map(str::to_owned).collect();
            let shown = after.strip_prefix(HEAD).unwrap().strip_suffix(anchor).unwrap();
            (action["title"].as_str().unwrap().to_owned(), shown.to_owned(), left)
        })
        .collect();
    out
}

/// The one fix, which leaves no diagnostic.
fn fixed(p: &mut Project, code: &str) -> (String, String) {
    let mut offered = fixes(p, code);
    assert_eq!(offered.len(), 1, "{code}: {offered:?}");
    let (title, after, left) = offered.remove(0);
    assert!(left.is_empty(), "{after}: {left:?}");
    (title, after)
}

fn app() -> Project {
    project(&[("tokens.ts", TOKENS)], json!({ "extraProperties": ["corner-smoothing"] }))
}

#[test]
fn a_condition_moves_into_the_values_it_changes() {
    let mut p = app();
    for (code, title, after) in [
        (
            r#"export const a = css({ color: "red", ":hover": { color: "blue" } })"#,
            "Move :hover into its properties",
            r#"export const a = css({ color: { base: "red", ":hover": "blue" } })"#,
        ),
        // A property only the condition sets takes the condition's place.
        (
            r#"export const a = css({ [md]: { padding: space[4] }, color: "red" })"#,
            "Move [md] into its properties",
            r#"export const a = css({ padding: { [md]: space[4] }, color: "red" })"#,
        ),
        (
            r#"export const a = css({ [breakpoint.md]: { color: "blue" }, 'color': 'red' })"#,
            "Move [breakpoint.md] into its properties",
            r#"export const a = css({ 'color': { base: 'red', [breakpoint.md]: "blue" } })"#,
        ),
        // A name bound to a condition in the file, and a condition written in brackets.
        (
            r#"export const a = css({ [ sm ]: { "backgroundColor": "blue", gap: 0 }, "background-color": "red", })"#,
            "Move [ sm ] into its properties",
            r#"export const a = css({ gap: { [ sm ]: 0 }, "background-color": { base: "red", [ sm ]: "blue" }, })"#,
        ),
        (
            r#"export const a = css({ color: "red", [':hover']: { color: "blue" }, })"#,
            "Move [':hover'] into its properties",
            r#"export const a = css({ color: { base: "red", [':hover']: "blue" }, })"#,
        ),
        (
            r#"export const a = css({ [card.within(":hover")]: { color: "blue" } })"#,
            "Move [card.within(\":hover\")] into its properties",
            r#"export const a = css({ color: { [card.within(":hover")]: "blue" } })"#,
        ),
        (
            r#"export const a = css({ [lit]: { color: "blue" }, [icon]: { width: 0 }, [select.child("b")]: { width: 0 } })"#,
            "Move [lit] into its properties",
            r#"export const a = css({ color: { [lit]: "blue" }, [icon]: { width: 0 }, [select.child("b")]: { width: 0 } })"#,
        ),
        // A property written under a name bound to it, and a brace in a string.
        (
            r#"export const a = css({ [plain]: "red", [md]: { color: "blue" }, "::after": { content: "'{'" } })"#,
            "Move [md] into its properties",
            r#"export const a = css({ [plain]: { base: "red", [md]: "blue" }, "::after": { content: "'{'" } })"#,
        ),
        // A brace in a string before the condition opens no object.
        (
            r#"export const a = css({ "::after": { content: "'{'", color: "red", [md]: { color: "blue" } } })"#,
            "Move [md] into its properties",
            r#"export const a = css({ "::after": { content: "'{'", color: { base: "red", [md]: "blue" } } })"#,
        ),
        (
            r#"export const a = css({ "::after": { content: '"{"', ":hover": { color: "blue" }, color: "red" } })"#,
            "Move :hover into its properties",
            r#"export const a = css({ "::after": { content: '"{"', color: { base: "red", ":hover": "blue" } } })"#,
        ),
        // A property with conditions gets one more; an empty one is written.
        (
            r#"export const a = css({ color: { base: "red", ":focus": "navy" }, gap: {}, ":hover": { color: "blue", gap: 0 } })"#,
            "Move :hover into its properties",
            r#"export const a = css({ color: { base: "red", ":focus": "navy", ":hover": "blue" }, gap: { ":hover": 0 } })"#,
        ),
        // A value with conditions of its own keeps them, under the condition.
        (
            r#"export const a = css({ color: "red", ":hover": { color: { base: "blue", ":focus": "navy" } } })"#,
            "Move :hover into its properties",
            r#"export const a = css({ color: { base: "red", ":hover": { base: "blue", ":focus": "navy" } } })"#,
        ),
        // In a pseudo-element's style, a target's and a recipe's; custom and listed properties too.
        (
            r#"export const a = css({ "::after": { content: "''", ":hover": { content: "'}'" } } })"#,
            "Move :hover into its properties",
            r#"export const a = css({ "::after": { content: { base: "''", ":hover": "'}'" } } })"#,
        ),
        (
            r#"export const a = recipe({ base: { ":hover": { "--gap": "1px", cornerSmoothing: "1" } } })"#,
            "Move :hover into its properties",
            r#"export const a = recipe({ base: { "--gap": { ":hover": "1px" }, cornerSmoothing: { ":hover": "1" } } })"#,
        ),
    ] {
        assert_eq!(fixed(&mut p, code), (title.to_owned(), after.to_owned()));
    }
}

#[test]
fn the_edit_keeps_a_style_s_lines() {
    let mut p = app();
    let code = r#"export const a = css({
  // the colour
  color: {
    base: "red",
    ":focus": "navy",
  },
  display: "flex", // a row
  [md]: {
    color: "blue",
    padding: 0,
    margin: 0,
  },
  gap: 0,
})
export const b = css({
  color: "red", // kept
  ":hover": { color: "blue" },
})"#;
    let offered = fixes(&mut p, code);
    let titles: Vec<&str> = offered.iter().map(|(title, ..)| title.as_str()).collect();
    assert_eq!(titles, ["Move [md] into its properties", "Move :hover into its properties"]);
    assert!(offered[0].1.starts_with(
        r#"export const a = css({
  // the colour
  color: {
    base: "red",
    ":focus": "navy",
    [md]: "blue",
  },
  display: "flex", // a row
  padding: { [md]: 0 },
  margin: { [md]: 0 },
  gap: 0,
})"#
    ));
    assert_eq!(offered[0].2, ["unknown-condition"]);
    assert!(
        offered[1].1.ends_with(
            r#"export const b = css({
  color: { base: "red", ":hover": "blue" }, // kept
})"#
        ),
        "{}",
        offered[1].1
    );
}

/// Two misplaced conditions of one style each get a fix, once, whatever the diagnostics' ranges are.
#[test]
fn each_misplaced_condition_gets_its_own_fix() {
    let mut p = app();
    let code = r#"export const a = css({ color: "red", [md]: { color: "blue" }, [breakpoint.lg]: { color: "navy" } })"#;
    let offered = fixes(&mut p, code);
    let shown: Vec<(&str, &str)> = offered.iter().map(|(title, after, _)| (title.as_str(), after.as_str())).collect();
    assert_eq!(
        shown,
        [
            (
                "Move [md] into its properties",
                r#"export const a = css({ color: { base: "red", [md]: "blue" }, [breakpoint.lg]: { color: "navy" } })"#
            ),
            (
                "Move [breakpoint.lg] into its properties",
                r#"export const a = css({ color: { base: "red", [breakpoint.lg]: "navy" }, [md]: { color: "blue" } })"#
            ),
        ]
    );
}

#[test]
fn nothing_is_offered_where_a_move_could_change_the_style() {
    let mut p = app();
    for style in [
        // The value is no plain object of properties.
        r#"":hover": "blue""#,
        r#"":hover": base"#,
        r#"":hover": {}"#,
        r#"":hover": { ...base }"#,
        r#"":hover": { plain }"#,
        r#"":hover": { [plain]: "blue" }"#,
        r#"":hover": { colr: "blue" }"#,
        r#"":hover": { "col\u006fr": "blue" }"#,
        r#"":hover": { "::after": { color: "blue" } }"#,
        r#"":hover": { color: "blue", color: "navy" }"#,
        r#"":hover": { color: "blue" } as const"#,
        // A comment in it would be lost.
        r#"":hover": { /* why */ color: "blue" }"#,
        // The style's own value cannot be kept beside the new one.
        r#"...base, ":hover": { color: "blue" }"#,
        r#"...base, [md]: { color: "blue" }"#,
        r#""col\u006fr": "red", [md]: { color: "blue" }"#,
        r#"[["color"][0]]: "red", [md]: { color: "blue" }"#,
        r#"color: "red", color: "green", ":hover": { color: "blue" }"#,
        r#"color: null, ":hover": { color: "blue" }"#,
        r#"color: { base: "red" } as const, ":hover": { color: "blue" }"#,
        r#"color: { ...base }, ":hover": { color: "blue" }"#,
        // Spread from an object, the style is the one the diagnostic is on, and its key is not in it.
        r#"color: "red", ...{ [md]: { color: "blue" } }"#,
        // The condition is there already, or twice.
        r#"color: { "@media (width >= 48rem)": "red" }, [md]: { color: "blue" }"#,
        r#"":hover": { gap: 0 }, ':hover': { color: "blue" }"#,
        // Keys that are no condition the text names.
        r#"":hovr(": { color: "blue" }"#,
        r#"[card.within(":hover")]: "x", [`:hover`]: { color: "blue" }"#,
        r#"[md + ""]: { color: "blue" }"#,
        r#"[typed]: { color: "blue" }"#,
        r#"[template]: { color: "blue" }"#,
        r#"[icon]: { color: "blue" }, [plain]: { color: "blue" }, ":hover": 1"#,
    ] {
        let offered = fixes(&mut p, &format!("export const a = css({{ {style} }})"));
        assert!(offered.is_empty(), "{style}: {offered:?}");
    }
    // Shorthand for the property the condition changes.
    let offered =
        fixes(&mut p, "const color = \"red\"\nexport const a = css({ color, \":hover\": { color: \"blue\" } })");
    assert!(offered.is_empty(), "{offered:?}");
}

/// A misspelt condition is `unknown-condition` too, and keeps the fix its help names.
#[test]
fn a_misspelt_condition_keeps_its_own_fix() {
    let mut p = app();
    let offered = fixes(&mut p, r#"export const a = css({ color: { hover: "blue" } })"#);
    assert_eq!(offered.len(), 1);
    assert_eq!(offered[0].0, "Change to :hover");
}

#[test]
fn a_component_s_styles_get_the_fix() {
    let mut p = app();
    let text = "<script setup lang=\"ts\">\nimport { css } from \"@kirana-style/core\"\nconst a = css({ color: \"red\", \":hover\": { color: \"blue\" } })\n</script>\n<template><p :sx=\"a\">it's</p></template>\n";
    let diagnostics = p.open("A.vue", text);
    let params = json!({
        "textDocument": { "uri": p.uri("A.vue") },
        "range": diagnostics[0]["range"],
        "context": { "diagnostics": diagnostics },
    });
    let actions = p.ask("codeAction", params).unwrap();
    let after = applied(text, &actions[0]["edit"]["changes"][p.uri("A.vue")]);
    assert!(after.contains(r#"css({ color: { base: "red", ":hover": "blue" } })"#), "{after}");
    assert!(p.open("A.vue", &after).is_empty());
}
