//! What a published diagnostic carries beside its message: the link from its code to the reference,
//! and the tag an editor fades or strikes its range through with.

mod common;

use common::project;
use kirana_lsp::text::LineIndex;
use serde_json::{Value, json};

/// Each diagnostic of `text` as its code, its tags and the source its range covers.
fn drawn(files: &[(&str, &str)], text: &str) -> Vec<(String, Value, String)> {
    let index = LineIndex::new(text);
    project(files, json!({}))
        .open("card.tsx", text)
        .iter()
        .map(|sent| {
            let range: lsp_types::Range = serde_json::from_value(sent["range"].clone()).unwrap();
            let under = &text[index.offset(range.start)..index.offset(range.end)];
            (sent["code"].as_str().unwrap().to_owned(), sent["tags"].clone(), under.to_owned())
        })
        .collect()
}

fn entry(code: &str, tags: Value, under: &str) -> (String, Value, String) {
    (code.to_owned(), tags, under.to_owned())
}

#[test]
fn a_code_links_to_its_row_in_the_reference() {
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ display: \"flx\", gridGap: 0 })\n";
    let sent = project(&[], json!({})).open("card.tsx", text);
    let links: Vec<&Value> = sent.iter().map(|diagnostic| &diagnostic["codeDescription"]["href"]).collect();
    assert_eq!(
        links,
        [
            "https://kirana.style/docs/tooling/diagnostics#unknown-keyword",
            "https://kirana.style/docs/tooling/diagnostics#obsolete-property",
        ]
    );
}

/// An entry nothing can match is faded and an obsolete property struck through, each over its own
/// source; a mistake to fix is neither.
#[test]
fn an_entry_that_never_applies_is_faded_and_an_obsolete_one_struck_through() {
    let text = r#"import { css, recipe } from "@kirana-style/core"
export const a = css({
  color: { base: "black", '[data-side="top"]': { '[data-side="bottom"]': "red" } },
  gridGap: "1rem",
  display: "flx",
})
export const b = recipe({
  base: { ["gridGap"]: 0 },
  variants: { on: { yes: { color: { ":hover": { "&:not(:hover)": "red", ":not(:hover)": { base: "red" } } } } } },
})
export const Card = ({ sx, ...props }) => <div {...props} />
"#;
    let drawn = drawn(&[], text);
    assert_eq!(
        drawn[..3],
        [
            entry("unreachable-entry", json!([1]), "'[data-side=\"bottom\"]': \"red\""),
            entry("obsolete-property", json!([2]), "gridGap: \"1rem\""),
            entry("unknown-keyword", Value::Null, "display: \"flx\""),
        ]
    );
    assert!(drawn.contains(&entry("obsolete-property", json!([2]), "[\"gridGap\"]: 0")), "{drawn:?}");
    assert!(drawn.contains(&entry("unused-sx", Value::Null, "sx")), "{drawn:?}");
}

/// A range that holds more than the entry, or an entry another style may read, is only underlined:
/// a tag there would fade or strike through code that applies.
#[test]
fn a_range_that_holds_code_that_applies_has_no_tag() {
    let shared = r#"export const nested = { color: { '[data-side="top"]': { '[data-side="bottom"]': "red" } } }
export const old = { gridGap: 0 }
export const key = '[data-side="bottom"]'
"#;
    let text = r#"import { css } from "@kirana-style/core"
import { key, nested, old } from "./shared"
const bottom = { '[data-side="bottom"]': "red" }
export const a = css({ ...nested, display: "grid" })
export const b = css({ ...old, display: "flex" })
export const c = css({ color: { '[data-side="top"]': { base: "blue", [key]: "red" } } })
export const d = css({ color: { '[data-side="top"]': bottom }, fill: bottom })
"#;
    assert_eq!(
        drawn(&[("shared.ts", shared)], text),
        [
            entry("unreachable-entry", Value::Null, "'[data-side=\"bottom\"]': \"red\""),
            entry("unreachable-entry", Value::Null, "{ ...nested, display: \"grid\" }"),
            entry("obsolete-property", Value::Null, "{ ...old, display: \"flex\" }"),
            entry("unreachable-entry", Value::Null, "'[data-side=\"top\"]'"),
        ]
    );
}
