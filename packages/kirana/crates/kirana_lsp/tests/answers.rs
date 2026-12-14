//! What a hover and go to definition answer inside a style (KRN-DX-002, KRN-DX-006): a value is
//! answered as its property is, with pixels, token values and its MDN page; a token with its
//! values, pixels, swatch and definition; an element's `sx` goes to the handles it applies.

use std::path::PathBuf;

use kirana_lsp::Server;
use kirana_lsp::text::{LineIndex, path_to_uri};
use lsp_server::{Notification, Request, RequestId};
use serde_json::{Value, json};

const TOKENS: &str = r##"import { defineTokens } from "@kirana-style/core"
export const color = defineTokens("color", {
  ink: { light: "black", dark: "white" },
  brand: "#0af",
  pair: { light: "#000", dark: "#fff" },
}, { variable: true })
export const space = defineTokens("space", { md: "1rem" }, { variable: true })
export const blend = defineTokens("blend", { soft: { light: "multiply", dark: "multiply" } }, { variable: true })
"##;

const CARD: &str = r##"import { css } from "@kirana-style/core"
import { blend, color, space } from "./tokens"

const base = css({
  display: "grid",
  padding: { base: "1rem", ":hover": "1rem" },
  gap: space.md,
  color: color.ink,
  mixBlendMode: blend.soft,
  "--gutter": "1px",
})
const wide = css({ margin: "2rem", borderColor: color.brand, outlineColor: color.pair })
const steps = css({ width: { base: "1rem", WIDTHS } })
export function Card({ on }: { on: boolean }) {
  return (
    <article sx={[base, on && wide]}>
      <p sx={[wide, css({ padding: { base: "1rem", ":hover": "1rem" } })]} />
      <i sx={css({ width: "3px" })} />
      <b sx={[on && wide, !on && wide]} />
    </article>
  )
}
"##;

struct Fixture {
    root: PathBuf,
    server: Server,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

/// The card, with `steps` written under 40 breakpoints, each its own `rem` width.
fn card() -> String {
    let widths: Vec<String> = (2..=40).map(|i| format!("\"@media (width >= {i}0rem)\": \"{i}rem\"")).collect();
    CARD.replace("WIDTHS", &widths.join(", "))
}

fn fixture(options: Value) -> Fixture {
    let root = std::env::temp_dir().join(format!(
        "kirana-answers-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    std::fs::write(root.join("tokens.ts"), TOKENS).unwrap();
    std::fs::write(root.join("card.tsx"), card()).unwrap();
    let mut server =
        Server::start(&json!({ "root": root }).to_string(), &json!({ "initializationOptions": options })).unwrap();
    let uri = path_to_uri(&root.join("card.tsx")).as_str().to_owned();
    server.notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": card() } }),
    ));
    Fixture { root, server }
}

impl Fixture {
    fn uri(&self, name: &str) -> String {
        path_to_uri(&self.root.join(name)).as_str().to_owned()
    }

    fn ask(&mut self, method: &str, needle: &str, delta: usize) -> Value {
        let text = card();
        let offset = text.find(needle).unwrap_or_else(|| panic!("{needle}")) + delta;
        let params = json!({ "textDocument": { "uri": self.uri("card.tsx") }, "position": LineIndex::new(&text).position(offset) });
        let response = self.server.request(&Request::new(RequestId::from(1), method.to_owned(), params));
        response.response_result.unwrap_or_else(|error| panic!("{method}: {error:?}"))
    }

    fn hover(&mut self, needle: &str, delta: usize) -> String {
        self.ask("textDocument/hover", needle, delta)["contents"]["value"].as_str().unwrap_or_default().to_owned()
    }
}

/// The 0-based line of `needle` in `text`.
fn line_of(text: &str, needle: &str) -> usize {
    text[..text.find(needle).unwrap()].matches('\n').count()
}

#[test]
fn a_value_is_answered_as_its_property_with_pixels_tokens_and_its_page() {
    let mut f = fixture(json!({ "rootFontSize": 10 }));
    // On the value string, the property's hover, not the whole card.
    let value = f.hover("\"grid\"", 2);
    assert!(value.starts_with("**Kirana** · `css()` · 1 declaration"), "{value}");
    assert!(value.contains("display: grid") && !value.contains("**Compiled CSS**"), "{value}");
    assert!(value.contains("[MDN: display](https://developer.mozilla.org/docs/Web/CSS/display)"), "{value}");
    // A `rem` value in pixels at the client's root font size, each once over the four sides.
    let padding = f.hover("padding: {", 2);
    assert_eq!(padding.matches("`1rem` is 10px").count(), 1, "{padding}");
    // A token's value with its pixels, and a mode token's two values.
    let gap = f.hover("gap: space", 1);
    assert!(gap.contains("Reads `space.md` (`1rem`, 10px)."), "{gap}");
    let ink = f.hover("color: color.ink", 1);
    assert!(ink.contains("Reads `color.ink` (`black` / `white`)."), "{ink}");
    // A mode token whose two values are equal reads as one.
    let soft = f.hover("mixBlendMode", 1);
    assert!(soft.contains("Reads `blend.soft` (`multiply`)."), "{soft}");
    // A custom property has no MDN page and no trace.
    let custom = f.hover("\"--gutter\": \"1px\"", 14);
    assert!(custom.contains("--gutter: 1px") && !custom.contains("MDN") && !custom.contains("trace"), "{custom}");
    // A string that is no property's value is the style's card.
    assert!(f.hover("\"--gutter\"", 2).contains("--gutter"));
    // Past 32 lengths, the rest are counted.
    let steps = f.hover("width: { base", 1);
    assert!(steps.contains("`32rem` is 320px and 8 more."), "{steps}");
    // The card's token pixels read the same root font size.
    let card = f.hover("sx={[base", 2);
    assert!(card.contains("`space.md` · `1rem` · 10px"), "{card}");
}

#[test]
fn a_token_shows_its_values_pixels_swatch_and_definition() {
    let mut f = fixture(json!({ "images": true, "rootFontSize": 20 }));
    let tokens = f.uri("tokens.ts");
    let brand = f.hover("color.brand", 7);
    assert!(brand.starts_with(&format!("**Kirana** · token `color.brand` · [tokens.ts:4]({tokens}#L4)")), "{brand}");
    assert!(brand.contains("![style](data:image/svg+xml;base64,") && brand.contains("`#0af`"), "{brand}");
    // A colour pair: a swatch split in two and both values.
    let pair = f.hover("color.pair", 7);
    assert!(pair.contains("![style](data:") && pair.contains("| `#000` | `#fff` |"), "{pair}");
    // A length in pixels, and no swatch for what is no colour.
    let gap = f.hover("space.md", 7);
    assert!(gap.contains("`1rem` · 20px") && !gap.contains("data:"), "{gap}");
    let ink = f.hover("color.ink", 7);
    assert!(ink.contains("| `black` | `white` |") && ink.contains("![style](data:"), "{ink}");
    let soft = f.hover("blend.soft", 7);
    assert!(soft.contains("| `multiply` | `multiply` |") && !soft.contains("data:"), "{soft}");
    // A token whose file is gone from disk is named without a link.
    std::fs::remove_file(f.root.join("tokens.ts")).unwrap();
    let gone = f.hover("color.brand", 7);
    assert!(gone.starts_with("**Kirana** · token `color.brand` · tokens.ts\n"), "{gone}");
}

#[test]
fn an_element_goes_to_the_handles_it_applies() {
    let mut f = fixture(json!({}));
    let card = f.uri("card.tsx");
    let lines = |found: &Value| -> Vec<u64> {
        found.as_array().unwrap().iter().map(|location| location["range"]["start"]["line"].as_u64().unwrap()).collect()
    };
    let base = line_of(CARD, "display: \"grid\"") as u64;
    let wide = line_of(CARD, "const wide") as u64;
    // On the attribute, every handle the element merges; on a handle's name, that one.
    let both = f.ask("textDocument/definition", "sx={[base", 1);
    assert_eq!(lines(&both), [base, wide], "{both}");
    assert_eq!(both[0]["uri"], json!(card));
    assert_eq!(lines(&f.ask("textDocument/definition", "on && wide", 7)), [wide]);
    // On a key, where that key's value comes from: the inline padding is the one `base` declares.
    let padding = f.ask("textDocument/definition", "css({ padding", 7);
    assert_eq!(lines(&padding), [line_of(CARD, "padding: {") as u64], "{padding}");
    // A handle applied under two guards is one place.
    assert_eq!(lines(&f.ask("textDocument/definition", "sx={[on && wide, !on", 1)), [wide]);
    // A definition is its own source, and an element whose values no handle declares has none.
    assert_eq!(f.ask("textDocument/definition", "display: \"grid\"", 1), Value::Null);
    assert_eq!(f.ask("textDocument/definition", "sx={css({ width", 1), Value::Null);
}

/// A property the configuration lists (`extraProperties`, D-135) compiles in the editor as in a
/// build: its hover shows its rule and no MDN page, which `mdn-data` does not know, and its value's
/// completion offers the CSS-wide keywords, the only ones a grammar-less property is known to take.
#[test]
fn a_listed_property_is_answered_as_a_property() {
    let root = std::env::temp_dir().join(format!("kirana-answers-listed-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ wrapInside: \"avoid\" })\n";
    std::fs::write(root.join("a.tsx"), text).unwrap();
    let config = json!({ "root": root, "extraProperties": ["wrap-inside"] });
    let mut server = Server::start(&config.to_string(), &json!({})).unwrap();
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    server.notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
    ));
    let mut ask = |method: &str, offset: usize| {
        let params = json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(text).position(offset) });
        server.request(&Request::new(RequestId::from(1), method.to_owned(), params)).response_result.unwrap()
    };
    let hover = ask("textDocument/hover", text.find("wrapInside").unwrap() + 1);
    let hover = hover["contents"]["value"].as_str().unwrap().to_owned();
    assert!(hover.contains("wrap-inside: avoid") && !hover.contains("MDN"), "{hover}");
    let values = ask("textDocument/completion", text.find("\"avoid\"").unwrap() + 1);
    let items = values.get("items").unwrap_or(&values).as_array().unwrap().clone();
    let labels: Vec<&str> = items.iter().map(|item| item["label"].as_str().unwrap()).collect();
    assert_eq!(labels, ["inherit", "initial", "unset", "revert", "revert-layer"]);
    std::fs::remove_dir_all(root).unwrap();
}
