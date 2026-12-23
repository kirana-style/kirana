//! Tokens offered as a property's value: those of the groups a document imports, written as it
//! would write them, with their values, where the property can take them.

mod common;

use common::{Project, project};
use kirana_lsp::text::LineIndex;
use serde_json::{Value, json};

const TOKENS: &str = r##"import { css, defineTokens, select } from "@kirana-style/core"
export const space = defineTokens("space", { 4: "1rem", "1.5": "0.375rem", card: "2rem" })
export const color = defineTokens("color", {
  ink: { light: "#000", dark: "white" },
  red: { 500: "oklch(0.6 0.2 30)" },
  same: "light-dark(red, red)",
})
export const theme = defineTokens(
  "theme",
  { wash: `color-mix(in oklab, ${color.red[500]} 80%, transparent)`, glow: "0 0 4px var(--tint)", dim: { light: "none", dark: "blur(1px)" } },
  { variable: true }
)
export const breakpoint = { md: "@media (width >= 48rem)" }
export const row = css({ display: "flex" })
export const mixed = { [select.child("svg")]: "1px" }
"##;

fn app() -> Project {
    project(
        &[("tokens.ts", TOKENS), ("kit.ts", "export { space as spacing, color } from \"./tokens\"\n")],
        json!({ "extraProperties": ["corner-smoothing"] }),
    )
}

/// What is offered at the `|` of `text`, opened as `name`.
fn offered(p: &mut Project, name: &str, text: &str) -> Value {
    let at = text.find('|').unwrap();
    let text = text.replacen('|', "", 1);
    p.open(name, &text);
    let position = LineIndex::new(&text).position(at);
    p.ask("completion", json!({ "textDocument": { "uri": p.uri(name) }, "position": position })).unwrap()
}

/// `label = detail` of each token offered in a style, in order.
fn tokens(p: &mut Project, style: &str) -> Vec<String> {
    let text = format!(
        "import {{ css, recipe }} from \"@kirana-style/core\"\nimport {{ breakpoint, color, spacing }} from \"./kit\"\nimport {{ mixed, row, breakpoint as at, theme }} from \"./tokens\"\nexport const a = {style}\n"
    );
    let found = offered(p, "a.tsx", &text);
    let items = found.as_array().cloned().unwrap_or_default();
    items
        .iter()
        .map(|item| format!("{} = {}", item["label"].as_str().unwrap(), item["detail"].as_str().unwrap()))
        .collect()
}

#[test]
fn a_property_s_value_offers_the_tokens_it_takes() {
    let mut p = app();
    // The group's name here, and each key as it is read: a number, a quoted key, a name.
    let space = ["spacing[4] = 1rem", "spacing[\"1.5\"] = 0.375rem", "spacing.card = 2rem"];
    // A value the property's grammar cannot judge (`var()`) is offered wherever more than a colour goes.
    let with_glow = [&space[..], &["theme.glow = 0 0 4px var(--tint)"]].concat();
    let colour = ["color.ink = #000 / white", "color.red[500] = oklch(0.6 0.2 30)", "color.same = red"];
    let wash = "theme.wash = color-mix(in oklab, oklch(0.6 0.2 30) 80%, transparent)";
    let with_wash = [&colour[..], &[wash]].concat();
    assert_eq!(tokens(&mut p, "css({ padding: | })"), with_glow);
    assert_eq!(tokens(&mut p, "css({ padding: sp| })"), with_glow);
    // A property that takes only a colour, one that takes one or a length, and one that takes neither.
    assert_eq!(tokens(&mut p, "css({ backgroundColor: | })"), with_wash);
    assert_eq!(tokens(&mut p, "css({ zIndex: | })"), with_glow[3..]);
    let border = tokens(&mut p, "css({ borderTop: | })");
    assert!(border.contains(&space[0].to_owned()) && border.contains(&colour[0].to_owned()), "{border:?}");
    // A shadow, and a token with a value per mode, read as its light one.
    assert!(tokens(&mut p, "css({ boxShadow: | })").iter().any(|token| token.starts_with("theme.glow = ")));
    assert!(tokens(&mut p, "css({ filter: | })").contains(&"theme.dim = none / blur(1px)".to_owned()));
    // Under a condition, however it is keyed, and in a pseudo-element's or a recipe's style.
    for style in [
        "css({ color: { base: | } })",
        "css({ color: { \":hover\": | } })",
        "css({ color: { base: \"red\", [at.md]: | } })",
        "css({ color: { [at.md]: { \":hover\": | } } })",
        "css({ \"::after\": { color: | } })",
        "recipe({ variants: { tone: { ink: { color: | } } } })",
    ] {
        assert_eq!(tokens(&mut p, style), with_wash, "{style}");
    }
    // Custom properties and the configured ones may be anything.
    assert_eq!(tokens(&mut p, "css({ \"--x\": | })").len(), 9);
    assert_eq!(tokens(&mut p, "css({ cornerSmoothing: | })").len(), 9);
}

#[test]
fn nothing_is_offered_where_a_token_is_no_value() {
    let mut p = app();
    for style in [
        // After the group's name the keys are TypeScript's.
        "css({ padding: spacing.| })",
        "css({ padding: spacing[| })",
        "css({ padding: 4| })",
        "css({ padding: spa|cing[4] })",
        "css({ padding: spacing|[4] })",
        "css({ | })",
        "css({ paddin: | })",
        "css({ [at.md]: | })",
        "css({ gap: 0, // padding: |\n })",
        "recipe({ variants: { color: {} }, defaultVariants: { color: | } })",
        "{ padding: | }",
        "|",
    ] {
        assert_eq!(tokens(&mut p, style), Vec::<String>::new(), "{style}");
    }
}

#[test]
fn a_token_s_item_draws_its_colour_and_comes_first() {
    let mut p = app();
    let text = "import { css } from \"@kirana-style/core\"\nimport { color, spacing } from \"./kit\"\nexport const a = css({ border: co| })\n";
    let found = offered(&mut p, "a.tsx", text);
    let red = found.as_array().unwrap().iter().find(|item| item["label"] == "color.red[500]").unwrap();
    // Hex, which every editor draws; the detail keeps the token's own notation.
    assert_eq!(
        *red,
        json!({
            "label": "color.red[500]",
            "kind": 16,
            "detail": "oklch(0.6 0.2 30)",
            "documentation": red["documentation"],
            "insertTextFormat": 1,
            // The value again, for the item's own row.
            "labelDetails": { "description": "oklch(0.6 0.2 30)" },
            "sortText": "000001",
            "textEdit": {
                "newText": "color.red[500]",
                "range": { "start": { "line": 2, "character": 31 }, "end": { "line": 2, "character": 33 } },
            },
        })
    );
    let hex = red["documentation"].as_str().unwrap();
    assert!(hex.len() == 7 && hex.starts_with('#'), "{hex}");
    let space = found.as_array().unwrap().iter().find(|item| item["label"] == "spacing[4]").unwrap();
    assert_eq!((space["kind"].as_u64(), space.get("documentation")), (Some(12), None));
}

/// A token made of others shows their values, in each colour mode, rather than custom properties.
#[test]
fn a_token_made_of_others_shows_what_they_are() {
    let tokens = r##"import { defineTokens } from "@kirana-style/core"
export const theme = defineTokens("theme", {
  ink: "light-dark(#000, #fff)",
  base: "0.75rem",
  dim: { light: "0px", dark: "1px" },
  odd: { value: "1px", syntax: "*" },
  unset: { syntax: "*" },
}, { variable: true })
export const made = defineTokens("made", {
  tint: `color-mix(in srgb, ${theme.ink} 50%, transparent)`,
  half: `calc(${theme.base} * 0.5)`,
  mode: theme.dim,
  free: `var(--mine) ${theme.unset}`,
}, { variable: true })
"##;
    let mut p = project(&[("app/a.ts", ""), ("tokens.ts", tokens)], json!({}));
    let text = "import { css } from \"@kirana-style/core\"\nimport { made } from \"../tokens\"\nexport const a = css({ \"--x\": | })\n";
    let items = offered(&mut p, "app/a.tsx", text);
    let shown = |item: &Value, key: &str| item[key].as_str().unwrap().to_owned();
    let after: Vec<(String, String, Value)> = items
        .as_array()
        .unwrap()
        .iter()
        .map(|item| (shown(item, "label"), shown(item, "detail"), item["documentation"].clone()))
        .collect();
    let shown: Vec<(&str, &str)> = after.iter().map(|(label, detail, _)| (label.as_str(), detail.as_str())).collect();
    assert_eq!(
        shown[..3],
        [
            ("made.tint", "color-mix(in srgb, #000 50%, transparent) / color-mix(in srgb, #fff 50%, transparent)"),
            ("made.half", "calc(0.75rem * 0.5)"),
            ("made.mode", "0px / 1px"),
        ]
    );
    // The author's own custom property stays, and so does a token with no value to show.
    assert!(shown[3].1.starts_with("var(--mine) var(--"), "{shown:?}");
    assert_eq!((after[0].2.as_str(), &after[1].2), (Some("#00000080"), &Value::Null));
}

/// The keys and values are those on the disk until the tokens' file is saved, as an import reads it.
#[test]
fn an_unsaved_value_is_not_shown_yet() {
    let mut p = app();
    p.open("tokens.ts", &TOKENS.replace("4: \"1rem\"", "4: \"5rem\""));
    assert_eq!(tokens(&mut p, "css({ padding: | })")[0], "spacing[4] = 1rem");
}

/// A component's attributes are written in double quotes, so a key there takes single ones.
#[test]
fn a_component_writes_keys_in_single_quotes() {
    let mut p = app();
    let text = "<script setup lang=\"ts\">\nimport { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\n</script>\n<template><p :sx=\"css({ padding: | })\" /></template>\n";
    let found = offered(&mut p, "A.vue", text);
    let labels: Vec<&str> = found.as_array().unwrap().iter().filter_map(|item| item["label"].as_str()).collect();
    assert_eq!(labels, ["spacing[4]", "spacing['1.5']", "spacing.card"]);
}

/// A group read through a namespace (`import * as tokens`) is not one the file names.
#[test]
fn a_file_with_no_tokens_is_offered_none() {
    let mut p = app();
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ padding: | })\n";
    assert_eq!(offered(&mut p, "a.tsx", text), Value::Null);
    let text = "import { css } from \"@kirana-style/core\"\nimport * as all from \"./tokens\"\nexport const a = css({ padding: | })\n";
    assert_eq!(offered(&mut p, "a.tsx", text), Value::Null);
}
