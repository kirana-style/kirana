//! The language server, driven the way an editor drives it (KRN-DX-001 … KRN-DX-007).

use std::path::{Path, PathBuf};

use kirana_lsp::text::{LineIndex, path_to_uri};
use kirana_lsp::{RESTART, Server};
use lsp_server::{Connection, Message, Notification, Request, RequestId, Response};
use serde_json::{Value, json};

const TOKENS: &str = r##"import { defineTokens, select } from "@kirana-style/core"
export const color = defineTokens("color", {
  brand: "#0af",
  blend: { light: "multiply", dark: "screen" },
  red: { 500: "#f00" },
  ink: { light: "black", dark: "white" },
  wash: { value: "rgb(0 0 0 / 0.5)", variable: true },
})
export const space = defineTokens("space", { 1: "0.25rem", 4: "1rem" })
export const sizes = { a: "1px", b: 2, [select.child("x")]: "3px", c: true }
"##;

const CARD: &str = r##"import { css, recipe, relation, select } from "@kirana-style/core"
import { color, space } from "./tokens"

const card = relation("card")
export const box = css({
  display: "grid",
  gap: space[4],
  color: { base: color.ink, ":hover": "#ff0000", "@media (width >= 48rem)": "red" },
  outlineColor: color.wash,
  opacity: { [card.within(":hover")]: 0.5 },
  [select.child("svg")]: { width: { base: "1rem", "&:hover": "2rem" } },
  mixBlendMode: color.blend,
  borderColor: "currentcolor",
  zIndex: undefined,
})
export const button = recipe({ base: { color: "blue" }, variants: { size: { sm: { paddingTop: "1px" } } } })
export const broken = css({ width: 5, colr: "red", backgroundColr: "red" })
export const sized = (w: string) => css({ width: w })
export function Card({ w }: { w: string }) {
  return (
    <article sx={card.anchor}>
      <h2 sx={[box, css({ width: w })]} />
      <p sx="flex p-4 hover:bg-brand" />
      <span className="flex p-4" />
    </article>
  )
}
// xcolor.ink is not a use of the token, nor xcard.anchor of the relation.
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

fn config(root: &Path) -> String {
    let tokens = root.join("tokens.ts").to_string_lossy().into_owned();
    json!({
        "root": root,
        "utilities": {
            "scales": {
                "space": [{ "module": tokens, "export": "space" }],
                "sizes": [{ "module": tokens, "export": "missing" }, { "module": tokens, "export": "sizes" }],
                "color": [{ "module": tokens, "export": "color" }],
            },
            "utilities": {
                "flex": [{ "static": { "display": "flex" } }],
                "items": [{ "properties": ["alignItems"], "values": { "center": "center" } }],
                "p": [{ "properties": ["padding"], "scale": "space" }],
                "bg": [{ "properties": ["backgroundColor"], "scale": "color" }],
                "line-clamp": [{ "properties": ["lineClamp"], "number": { "step": 1 } }],
                "size": [{ "properties": ["width"], "scale": "sizes" }],
            },
            "variants": {
                "hover": ":hover",
                "md": "@media (width >= 48rem)",
                "lg": { "module": tokens, "export": "breakpoint", "path": ["lg"] },
            },
            "handles": { "scroll-fade": { "module": tokens, "export": "scrollFade" } },
        },
    })
    .to_string()
}

fn fixture(options: Value) -> Fixture {
    let root = std::env::temp_dir().join(format!(
        "kirana-lsp-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    std::fs::write(root.join("tokens.ts"), TOKENS).unwrap();
    std::fs::write(root.join("card.tsx"), CARD).unwrap();
    let server = Server::start(&config(&root), &json!({ "initializationOptions": options })).unwrap();
    Fixture { root, server }
}

impl Fixture {
    fn card(&self) -> PathBuf {
        self.root.join("card.tsx")
    }

    fn uri(&self) -> String {
        path_to_uri(&self.card()).as_str().to_owned()
    }

    fn request(&mut self, method: &str, params: Value) -> Response {
        self.server.request(&Request::new(RequestId::from(1), method.to_owned(), params))
    }

    fn ok(&mut self, method: &str, params: Value) -> Value {
        let response = self.request(method, params);
        match response.response_result {
            Ok(value) => value,
            Err(error) => panic!("{method}: {error:?}"),
        }
    }

    fn notify(&mut self, method: &str, params: Value) -> Vec<Notification> {
        self.server.notification(Notification::new(method.to_owned(), params))
    }

    fn open(&mut self, text: &str) -> Vec<Notification> {
        let uri = self.uri();
        self.notify(
            "textDocument/didOpen",
            json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
        )
    }

    /// The position of the `nth` occurrence of `needle` in the card, `delta` bytes in.
    fn at(&self, needle: &str, nth: usize, delta: usize) -> Value {
        let offset = CARD.match_indices(needle).nth(nth).unwrap_or_else(|| panic!("{needle}")).0 + delta;
        let position = LineIndex::new(CARD).position(offset);
        json!({ "textDocument": { "uri": self.uri() }, "position": position })
    }

    fn range(&self, needle: &str) -> Value {
        let start = CARD.find(needle).unwrap();
        json!(LineIndex::new(CARD).range(start, start + needle.len()))
    }
}

/// An inlay hint's label: its parts' text joined.
fn label_text(hint: &Value) -> String {
    hint["label"].as_array().map_or_else(
        || hint["label"].as_str().unwrap_or_default().to_owned(),
        |parts| parts.iter().filter_map(|part| part["value"].as_str()).collect(),
    )
}

fn hover_text(value: &Value) -> String {
    value.pointer("/contents/value").and_then(Value::as_str).unwrap_or_default().to_owned()
}

#[test]
fn a_file_s_sites_are_kept_up_to_a_bound() {
    let f = fixture(json!({}));
    let card = f.root.join("card.tsx");
    let tokens = f.root.join("tokens.ts");
    let first = kirana_lsp::sites_kept(&f.server, &card, 1);
    assert!(!first.is_empty());
    // A second file past the bound starts the cache over; both still answer the same.
    let _ = kirana_lsp::sites_kept(&f.server, &tokens, 1);
    let again = kirana_lsp::sites_kept(&f.server, &card, 1);
    assert_eq!(first.len(), again.len());
    assert_eq!(first.len(), kirana_lsp::sites_kept(&f.server, &card, 4096).len());
}

#[test]
fn diagnostics_follow_open_change_and_close() {
    let mut f = fixture(json!({}));
    let published = f.open(CARD);
    let card = published.iter().find(|n| n.params["uri"] == f.uri()).unwrap();
    let names: Vec<&str> =
        card.params["diagnostics"].as_array().unwrap().iter().filter_map(|d| d["code"].as_str()).collect();
    assert!(names.contains(&"unitless-length") && names.contains(&"unknown-property"), "{names:?}");
    let unitless =
        card.params["diagnostics"].as_array().unwrap().iter().find(|d| d["code"] == "unitless-length").unwrap();
    assert!(unitless["message"].as_str().unwrap().contains("help: write the unit"));
    assert_eq!(unitless["severity"], 1);
    // A fixed document publishes without them.
    let fixed = CARD.replace("width: 5, colr: \"red\"", "width: \"5px\"");
    let uri = f.uri();
    let changed = f.notify(
        "textDocument/didChange",
        json!({ "textDocument": { "uri": uri, "version": 2 }, "contentChanges": [{ "text": fixed }] }),
    );
    let names: Vec<&str> =
        changed[0].params["diagnostics"].as_array().unwrap().iter().filter_map(|d| d["code"].as_str()).collect();
    assert!(!names.contains(&"unitless-length"), "{names:?}");
    assert!(
        f.notify(
            "textDocument/didChange",
            json!({ "textDocument": { "uri": uri, "version": 3 }, "contentChanges": [] })
        )
        .is_empty()
    );
    // Closing clears its diagnostics and goes back to the file on disk.
    let closed = f.notify("textDocument/didClose", json!({ "textDocument": { "uri": uri } }));
    assert_eq!(closed.last().unwrap().params["diagnostics"], json!([]));
    // Malformed notifications and unknown ones are ignored.
    for method in [
        "textDocument/didOpen",
        "textDocument/didChange",
        "textDocument/didClose",
        "workspace/didChangeWatchedFiles",
        "$/unknown",
    ] {
        assert!(f.notify(method, json!({ "nonsense": true })).is_empty());
    }
    assert!(
        f.notify(
            "textDocument/didOpen",
            json!({ "textDocument": { "uri": "untitled:x", "languageId": "tsx", "version": 1, "text": "" } })
        )
        .is_empty()
    );
    assert!(f.notify("textDocument/didClose", json!({ "textDocument": { "uri": "untitled:x" } })).is_empty());
}

#[test]
fn watched_files_invalidate_restart_and_remove() {
    let mut f = fixture(json!({}));
    f.open(CARD);
    let tokens = path_to_uri(&f.root.join("tokens.ts")).as_str().to_owned();
    std::fs::write(f.root.join("tokens.ts"), TOKENS.replace("#0af", "#0b0")).unwrap();
    let changed = f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": tokens, "type": 2 }] }));
    assert!(changed.iter().all(|n| n.method == "textDocument/publishDiagnostics"));
    let config = path_to_uri(&f.root.join("kirana.config.ts")).as_str().to_owned();
    let restart = f.notify(
        "workspace/didChangeWatchedFiles",
        json!({ "changes": [{ "uri": config, "type": 2 }, { "uri": "untitled:y", "type": 1 }] }),
    );
    assert_eq!(restart[0].method, RESTART);
    // A module that is not open is re-read from disk; a deleted one leaves the graph.
    std::fs::write(
        f.root.join("other.tsx"),
        "import { css } from \"@kirana-style/core\"\nexport const o = css({ width: 5 })\n",
    )
    .unwrap();
    let other = path_to_uri(&f.root.join("other.tsx")).as_str().to_owned();
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": other, "type": 1 }] }));
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": other, "type": 2 }] }));
    std::fs::remove_file(f.root.join("other.tsx")).unwrap();
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": other, "type": 3 }] }));
}

/// A namespace import holds what `export *` brings, and follows the module it comes from when a
/// watched file changes.
#[test]
fn a_namespace_import_follows_a_starred_module() {
    let mut f = fixture(json!({}));
    std::fs::create_dir_all(f.root.join("t")).unwrap();
    std::fs::write(f.root.join("t/index.ts"), "export * from \"./colors\"\n").unwrap();
    std::fs::write(f.root.join("t/colors.ts"), "export const red = \"red\"\n").unwrap();
    let text = "import { css } from \"@kirana-style/core\"\nimport * as t from \"./t\"\nexport const s = css({ color: t.red })\n";
    std::fs::write(f.root.join("ns.tsx"), text).unwrap();
    let uri = path_to_uri(&f.root.join("ns.tsx")).as_str().to_owned();
    f.notify(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
    );
    let css = |f: &mut Fixture| {
        let shown =
            f.ok("workspace/executeCommand", json!({ "command": "kirana.showCompiledCss", "arguments": [uri] }));
        shown["content"].as_str().unwrap().to_owned()
    };
    assert!(css(&mut f).contains("color: red"), "{}", css(&mut f));
    std::fs::write(f.root.join("t/colors.ts"), "export const red = \"blue\"\n").unwrap();
    let colors = path_to_uri(&f.root.join("t/colors.ts")).as_str().to_owned();
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": colors, "type": 2 }] }));
    let shown = css(&mut f);
    assert!(shown.contains("color: blue") && !shown.contains("color: red"), "{shown}");
}

#[test]
fn hover_explains_styles_properties_conditions_and_tokens() {
    let mut f = fixture(json!({}));
    // A token: both modes.
    let ink = f.ok("textDocument/hover", f.at("color.ink", 0, 7));
    let text = hover_text(&ink);
    assert!(text.contains("`color.ink`") && text.contains("| `black` | `white` |"), "{text}");
    assert!(text.contains("Inlined"));
    let wash = hover_text(&f.ok("textDocument/hover", f.at("color.wash", 0, 7)));
    assert!(wash.contains("rgb(0 0 0 / 0.5)") && wash.contains("custom property"), "{wash}");
    // A property key: its rules, precedence, and the trace command.
    let property = hover_text(&f.ok("textDocument/hover", f.at("color: { base", 0, 2)));
    assert!(
        property.contains("**Precedence**") && property.contains("kirana-style trace card.tsx:8 color"),
        "{property}"
    );
    assert!(property.contains("@media (width >= 48rem) {"), "{property}");
    // A condition key.
    let hovered = hover_text(&f.ok("textDocument/hover", f.at("\":hover\": \"#ff0000\"", 0, 2)));
    assert!(hovered.contains(":where(:hover)"), "{hovered}");
    // One under a target written with `&`: the rules of the key without it, not the site's.
    let own = hover_text(&f.ok("textDocument/hover", f.at("\"&:hover\": \"2rem\"", 0, 2)));
    assert!(own.contains("2 declarations") && own.contains(":where(:hover) > :where(svg)"), "{own}");
    // The site itself, a recipe, an sx attribute, a utility string, a variable token read.
    assert!(hover_text(&f.ok("textDocument/hover", f.at("css({\n  display", 0, 1))).contains("`css()`"));
    assert!(hover_text(&f.ok("textDocument/hover", f.at("recipe(", 0, 1))).contains("`recipe()`"));
    let sx = hover_text(&f.ok("textDocument/hover", f.at("sx={[box", 0, 1)));
    assert!(sx.contains("Merges 2 handles") && sx.contains("display: grid"), "{sx}");
    assert!(hover_text(&f.ok("textDocument/hover", f.at("sx=\"flex", 0, 5))).contains("utility string"));
    assert!(
        hover_text(&f.ok("textDocument/hover", f.at("outlineColor: color.wash", 0, 1))).contains("Reads `color.wash`")
    );
    // A pseudo-element or base key, a key nothing sets, and nowhere at all.
    assert!(!hover_text(&f.ok("textDocument/hover", f.at("base:", 0, 1))).contains("Precedence"));
    assert_eq!(f.ok("textDocument/hover", f.at("import", 0, 2)), Value::Null);
    let error = f.request(
        "textDocument/hover",
        json!({ "textDocument": { "uri": "untitled:z" }, "position": { "line": 0, "character": 0 } }),
    );
    assert!(error.response_result.is_err());
    let missing = path_to_uri(&f.root.join("missing.tsx")).as_str().to_owned();
    assert!(
        f.request(
            "textDocument/hover",
            json!({ "textDocument": { "uri": missing }, "position": { "line": 0, "character": 0 } })
        )
        .response_result
        .is_err()
    );
    assert!(
        f.request("textDocument/hover", json!({ "textDocument": { "uri": f.uri() }, "position": "nope" }))
            .response_result
            .is_err()
    );
    assert!(f.request("textDocument/hover", json!({})).response_result.is_err());
}

#[test]
fn colours_show_literals_and_tokens_and_edit_literals_only() {
    let mut f = fixture(json!({}));
    let colours = f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": f.uri() } }));
    let colours = colours.as_array().unwrap();
    let red = colours.iter().find(|c| c["color"]["red"] == 1.0 && c["color"]["green"] == 0.0).unwrap();
    assert_eq!(red["color"]["alpha"], 1.0);
    // `color.ink` shows its light side, black.
    assert!(colours.iter().any(|c| c["color"] == json!({ "red": 0.0, "green": 0.0, "blue": 0.0, "alpha": 1.0 })));
    let uri = f.uri();
    let literal = f.ok(
        "textDocument/colorPresentation",
        json!({ "textDocument": { "uri": uri }, "range": f.range("#ff0000"), "color": { "red": 1.0, "green": 0.0, "blue": 0.0, "alpha": 0.5 } }),
    );
    let labels: Vec<&str> = literal.as_array().unwrap().iter().filter_map(|p| p["label"].as_str()).collect();
    assert_eq!(labels[0], "#ff000080");
    assert_eq!(labels[1], "rgb(255 0 0 / 0.5)");
    assert!(labels[2].starts_with("oklch(0.628 0.258 29.2"), "{labels:?}");
    let opaque = f.ok(
        "textDocument/colorPresentation",
        json!({ "textDocument": { "uri": uri }, "range": f.range("#ff0000"), "color": { "red": 1.0, "green": 1.0, "blue": 1.0, "alpha": 1.0 } }),
    );
    assert_eq!(opaque[0]["label"], "#ffffff");
    let token = f.ok(
        "textDocument/colorPresentation",
        json!({ "textDocument": { "uri": uri }, "range": f.range("color.ink"), "color": { "red": 0.0, "green": 0.0, "blue": 0.0, "alpha": 1.0 } }),
    );
    assert_eq!(token, json!([]));
    assert!(
        f.request("textDocument/colorPresentation", json!({ "textDocument": { "uri": uri }, "range": 1 }))
            .response_result
            .is_err()
    );
    assert!(
        f.request(
            "textDocument/colorPresentation",
            json!({ "textDocument": { "uri": uri }, "range": f.range("#ff0000"), "color": 1 })
        )
        .response_result
        .is_err()
    );
    assert!(f.request("textDocument/documentColor", json!({})).response_result.is_err());
}

#[test]
fn summaries_and_lenses_describe_sites() {
    let mut f = fixture(json!({}));
    let uri = f.uri();
    let hints = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": f.range(CARD) }));
    let labels: Vec<String> = hints.as_array().unwrap().iter().map(label_text).collect();
    assert!(labels.iter().any(|label| label.starts_with("▦ grid · gap 1rem")), "{labels:?}");
    assert!(labels.iter().any(|label| label.contains("hover: bg")), "{labels:?}");
    let lenses = f.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } }));
    let titles: Vec<&str> = lenses.as_array().unwrap().iter().filter_map(|l| l["command"]["title"].as_str()).collect();
    assert!(titles.iter().any(|title| title.starts_with("css() · ") && title.contains("conditional")), "{titles:?}");
    assert!(titles.iter().any(|title| title.starts_with("recipe() · ")), "{titles:?}");
    assert!(f.request("textDocument/inlayHint", json!({})).response_result.is_err());
    assert!(f.request("textDocument/codeLens", json!({})).response_result.is_err());
    let mut off = fixture(json!({ "summary": false, "codeLens": false }));
    let uri = off.uri();
    assert_eq!(off.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri } })), json!([]));
    assert_eq!(off.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } })), json!([]));
}

#[test]
fn hints_are_computed_for_the_range_asked() {
    let mut f = fixture(json!({}));
    f.open(CARD);
    let uri = f.uri();
    let all = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri } }));
    let all = all.as_array().unwrap();
    assert!(all.len() > 1, "{all:?}");
    // Only the hints in the range, as the whole document's has them; one at the range's end is in it.
    let line = "<h2 sx={[box, css({ width: w })]} />";
    let range = f.range(line);
    let some = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": range }));
    let expected: Vec<&Value> = all.iter().filter(|hint| hint["position"]["line"] == range["start"]["line"]).collect();
    assert_eq!(expected.len(), 1);
    assert_eq!(some.as_array().unwrap().iter().collect::<Vec<_>>(), expected);
    assert_eq!(some[0]["position"], range["end"]);
    // A hint the range holds resolves to its card.
    let resolved = f.ok("inlayHint/resolve", some[0].clone());
    assert!(resolved["tooltip"]["value"].as_str().unwrap().contains("display"), "{resolved}");
    // Lines with no element have no hints; a range that does not parse is the whole document.
    let before = f.range("import");
    assert_eq!(f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": before })), json!([]));
    let unread = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": "all" }));
    assert_eq!(unread.as_array().unwrap(), all);
}

#[test]
fn answers_are_not_kept_past_a_change_or_a_close() {
    let mut f = fixture(json!({}));
    f.open(CARD);
    let uri = f.uri();
    let document = json!({ "textDocument": { "uri": uri } });
    let labels = |hints: &Value| hints.as_array().unwrap().iter().map(label_text).collect::<Vec<_>>();
    let titles = |lenses: &Value| {
        lenses
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|l| l["command"]["title"].as_str().map(str::to_owned))
            .collect::<Vec<_>>()
    };
    let green = |colours: &Value| {
        colours.as_array().unwrap().iter().any(|c| c["color"]["green"] == 1.0 && c["color"]["red"] == 0.0)
    };
    let hints = f.ok("textDocument/inlayHint", document.clone());
    let lenses = f.ok("textDocument/codeLens", document.clone());
    let colours = f.ok("textDocument/documentColor", document.clone());
    assert!(labels(&hints).iter().any(|label| label.starts_with("▦ grid")), "{hints}");
    assert!(titles(&lenses).iter().any(|title| title.starts_with("css() · 11 declarations")), "{lenses}");
    assert!(!green(&colours), "{colours}");
    // Asked again with nothing changed, each answers the same.
    assert_eq!(f.ok("textDocument/inlayHint", document.clone()), hints);
    assert_eq!(f.ok("textDocument/codeLens", document.clone()), lenses);
    assert_eq!(f.ok("textDocument/documentColor", document.clone()), colours);
    // An edit to the style changes the summary, the lens and the swatch.
    let edited = CARD.replace("display: \"grid\",", "display: \"flex\", top: 0,").replace("\"#ff0000\"", "\"#00ff00\"");
    f.notify(
        "textDocument/didChange",
        json!({ "textDocument": { "uri": uri, "version": 2 }, "contentChanges": [{ "text": edited }] }),
    );
    let changed = f.ok("textDocument/inlayHint", document.clone());
    assert!(labels(&changed).iter().any(|label| label.starts_with("⇶ flex")), "{changed}");
    assert!(!labels(&changed).iter().any(|label| label.starts_with("▦ grid")), "{changed}");
    let changed = f.ok("textDocument/codeLens", document.clone());
    assert!(titles(&changed).iter().any(|title| title.starts_with("css() · 12 declarations")), "{changed}");
    assert!(green(&f.ok("textDocument/documentColor", document.clone())));
    // Closed, the document is the file on disk again.
    f.notify("textDocument/didClose", document.clone());
    assert_eq!(f.ok("textDocument/inlayHint", document.clone()), hints);
    assert_eq!(f.ok("textDocument/codeLens", document.clone()), lenses);
    assert_eq!(f.ok("textDocument/documentColor", document), colours);
}

#[test]
fn summary_vocabulary() {
    let mut f = fixture(json!({}));
    let text = CARD.replace(
        "export const broken",
        "export function Many() { return <i sx={css({ display: \"none\", paddingInline: \"1px\", paddingBlock: \"1px\", paddingTop: \"1px\", paddingRight: \"1px\", paddingBottom: \"1px\", paddingLeft: \"1px\", paddingInlineStart: \"1px\", paddingInlineEnd: \"1px\", margin: \"1px\", marginInline: \"1px\", marginBlock: \"1px\", marginTop: \"1px\", marginRight: \"1px\", marginBottom: \"1px\", marginLeft: \"1px\", marginInlineStart: \"1px\", marginInlineEnd: \"1px\", height: \"1px\", minWidth: \"1px\", maxWidth: \"1px\", minHeight: \"1px\", maxHeight: \"1px\", backgroundColor: \"red\", fontSize: \"1px\", fontWeight: 700, lineHeight: 1, letterSpacing: \"1px\", borderRadius: \"1px\", borderWidth: \"1px\", borderColor: \"red\", zIndex: 1, gridTemplateColumns: \"1fr\", gridTemplateRows: \"1fr\", alignItems: \"center\", justifyContent: \"center\", flexDirection: \"row\", boxShadow: \"none\", cursor: \"pointer\", width: { \"@media (width >= 40rem)\": \"1px\", \"@media (width >= 64rem)\": \"2px\", \"@media (width >= 80rem)\": \"3px\", \"@media (width >= 96rem)\": \"4px\", \"@media (width >= 10rem)\": \"5px\" }, \"::before\": { content: \"''\" } })} /> }\nexport const broken",
    );
    f.open(&text);
    let uri = f.uri();
    let hints = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri } }));
    let many = hints.as_array().unwrap().iter().map(label_text).find(|l| l.starts_with("hidden")).unwrap();
    assert!(many.ends_with(" · +34"), "{many}");
    // Every abbreviation and breakpoint is exercised through the summary of a long style.
    let full = kirana_lsp_summary(&mut f, &text);
    for expected in [
        "px 1px",
        "py 1px",
        "pt 1px",
        "pr 1px",
        "pb 1px",
        "pl 1px",
        "ps 1px",
        "pe 1px",
        "m 1px",
        "mx 1px",
        "my 1px",
        "mt 1px",
        "mr 1px",
        "mb 1px",
        "ml 1px",
        "ms 1px",
        "me 1px",
        "h 1px",
        "min-w 1px",
        "max-w 1px",
        "min-h 1px",
        "max-h 1px",
        "bg red",
        "text 1px",
        "font 700",
        "leading 1",
        "tracking 1px",
        "rounded 1px",
        "border 1px",
        "border red",
        "z 1",
        "cols 1fr",
        "rows 1fr",
        "items center",
        "justify center",
        "flex row",
        "shadow none",
        "cursor pointer",
        "sm: w 1px",
        "lg: w 2px",
        "xl: w 3px",
        "2xl: w 4px",
        "@media (width >= 10rem): w 5px",
        "before: content ''",
    ] {
        assert!(full.contains(expected), "{expected} in {full}");
    }
}

/// The untruncated summary of the `Many` element, through the CSS command (every atom) and the
/// same vocabulary.
fn kirana_lsp_summary(f: &mut Fixture, text: &str) -> String {
    let offset = text.find("sx={css({ display: \"none\"").unwrap() as u64;
    let uri = f.uri();
    let css =
        f.ok("workspace/executeCommand", json!({ "command": "kirana.showCompiledCss", "arguments": [uri, offset] }));
    assert!(css["content"].as_str().unwrap().contains("padding-inline: 1px"));
    kirana_lsp::summary_of_document(&f.server, &f.card(), offset as usize)
}

#[test]
fn completion_offers_conditions_values_targets_and_utilities() {
    let mut f = fixture(json!({}));
    let text = CARD
        .replace(
            "display: \"grid\",",
            "display: \"gr\",\n  \":ho\": 1,\n  color: { \"\": 1, \":hover\": \"r\" },\n  [select.]: {},",
        )
        .replace("sx=\"flex p-4", "sx=\"flex p-");
    f.open(&text);
    let uri = f.uri();
    let at = |needle: &str, delta: usize| {
        let offset = text.find(needle).unwrap() + delta;
        json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(&text).position(offset) })
    };
    let labels = |value: &Value| -> Vec<String> {
        let items = value.get("items").unwrap_or(value);
        items.as_array().unwrap().iter().map(|item| item["label"].as_str().unwrap().to_owned()).collect()
    };
    let values = f.ok("textDocument/completion", at("\"gr\"", 3));
    assert!(labels(&values).contains(&"grid".to_owned()) && labels(&values).contains(&"inherit".to_owned()));
    // A condition compiles only inside a property's value: at the top of a style, a string key is a
    // pseudo-element.
    let top = labels(&f.ok("textDocument/completion", at("\":ho\"", 4)));
    assert!(top.contains(&"::before".to_owned()), "{top:?}");
    assert!(top.iter().all(|label| label.starts_with("::")), "{top:?}");
    let nested = labels(&f.ok("textDocument/completion", at("{ \"\": 1", 3)));
    assert!(
        nested.contains(&"base".to_owned())
            && nested.contains(&"@media".to_owned())
            && !nested.contains(&"::before".to_owned())
    );
    let colour = labels(&f.ok("textDocument/completion", at("\"r\" }", 2)));
    assert!(colour.contains(&"currentcolor".to_owned()));
    let targets = labels(&f.ok("textDocument/completion", at("[select.]", 8)));
    assert_eq!(targets, ["descendant", "child"]);
    let utilities = labels(&f.ok("textDocument/completion", at("sx=\"flex p-", 11)));
    assert!(utilities.contains(&"p-4".to_owned()) && utilities.contains(&"bg-".to_owned()), "{utilities:?}");
    let completed = f.ok("textDocument/completion", at("sx=\"flex", 5));
    let roots = labels(&completed);
    assert!(
        roots.contains(&"hover:".to_owned())
            && roots.contains(&"items-center".to_owned())
            && roots.contains(&"flex".to_owned())
    );
    // An exported variant and a handle name where they come from (D-115).
    let detail = |label: &str| {
        let items = completed.get("items").unwrap_or(&completed).as_array().unwrap().clone();
        let item = items.into_iter().find(|item| item["label"] == label).unwrap();
        item["detail"].as_str().unwrap().replace(&f.root.join("tokens.ts").to_string_lossy().into_owned(), "tokens")
    };
    assert_eq!(detail("lg:"), "breakpoint.lg from tokens");
    assert_eq!(detail("scroll-fade"), "the handle scrollFade from tokens");
    // An `sx` array string, a variant prefix, and colour values in a scale.
    let array = text.replace("sx={[box, css({ width: w })]}", "sx={[box, \"hover:bg-\"]}");
    f.open(&array);
    let at_array = json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(&array).position(array.find("hover:bg-").unwrap() + 9) });
    let scaled = labels(&f.ok("textDocument/completion", at_array));
    assert!(scaled.contains(&"bg-brand".to_owned()), "{scaled:?}");
    // Outside strings, in a call argument, and in a string that is not in a style.
    f.open(&text);
    assert_eq!(f.ok("textDocument/completion", at("export function", 1)), Value::Null);
    assert_eq!(f.ok("textDocument/completion", at("relation(\"card\")", 10)), Value::Null);
    assert!(f.request("textDocument/completion", json!({})).response_result.is_err());
}

/// An item that stands for CSS carries it for its own row too (label details), so a list of
/// utilities reads without stepping through it. A keyword's detail is its property and a handle's is
/// where it comes from: neither is repeated on the row.
#[test]
fn a_completion_row_shows_the_css_it_stands_for() {
    let mut f = fixture(json!({}));
    let text = CARD.replace("sx=\"flex p-4", "sx=\"flex p-");
    f.open(&text);
    let uri = f.uri();
    let at = |needle: &str, delta: usize| {
        let offset = text.find(needle).unwrap() + delta;
        json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(&text).position(offset) })
    };
    let row = |value: &Value, label: &str| {
        let items = value.get("items").unwrap_or(value).as_array().unwrap().clone();
        let item = items.into_iter().find(|item| item["label"] == label).unwrap_or_else(|| panic!("no {label}"));
        (item["labelDetails"]["description"].clone(), item["detail"].clone())
    };
    let roots = f.ok("textDocument/completion", at("sx=\"flex", 5));
    for label in ["flex", "items-center", "hover:", "lg:", "bg-"] {
        let (on_row, detail) = row(&roots, label);
        assert!(detail.is_string() && on_row == detail, "{label}: {on_row} {detail}");
    }
    assert_eq!(row(&roots, "flex").0, "display: flex");
    let keys = f.ok("textDocument/completion", at("sx=\"flex p-", 11));
    assert_eq!(row(&keys, "p-4").0, row(&keys, "p-4").1);
    assert!(row(&keys, "p-4").0.as_str().unwrap().starts_with("padding: "), "{keys}");
    assert_eq!(row(&roots, "scroll-fade").0, Value::Null);
    let values = f.ok("textDocument/completion", at("display: \"grid\"", 10));
    assert_eq!(row(&values, "grid"), (Value::Null, json!("display")));
}

#[test]
fn completion_is_offered_only_inside_styles() {
    let mut f = fixture(json!({}));
    let uri = f.uri();
    let labels = |f: &mut Fixture, text: &str, needle: &str| -> Option<Vec<String>> {
        let offset = text.find(needle).unwrap_or_else(|| panic!("{needle}")) + needle.len();
        let position = LineIndex::new(text).position(offset);
        let value = f.ok("textDocument/completion", json!({ "textDocument": { "uri": uri }, "position": position }));
        let items = value.as_array()?;
        Some(items.iter().map(|item| item["label"].as_str().unwrap().to_owned()).collect())
    };
    // Text being typed, which does not compile: the style calls are read from the text.
    let draft = [
        "import { css, keyframes, recipe, \"",
        "import { t } from \"./i18n\"",
        "export const label = t(\"a\", \"",
        "export const list = [\"x\", \"",
        "export const options = { position: \"\", \"\": 1 }",
        "export const inner = css({ width: t(\"a\", \"\") })",
        "export const Field = () => <input style={{ position: \"\" }} data-list={[\"a\", \"\"]} />",
        "export const fade = keyframes({ from: { visibility: \"\" } })",
        "export const sized = recipe({ variants: { size: { sm: { alignItems: \"\" } } } })",
        "export const pseudo = css({ \"::before\": \"\" })",
        "export const draft = css({ color: { \"\": 1 }, display: \"",
    ]
    .join("\n");
    f.open(&draft);
    for outside in [
        "import { css, keyframes, recipe, \"",
        "t(\"a\", \"",
        "[\"x\", \"",
        "{ position: \"",
        "\"\", \"",
        "width: t(\"a\", \"",
        "style={{ position: \"",
        "data-list={[\"a\", \"",
        // In a style, but a pseudo-element's value is a style object, not a string.
        "\"::before\": \"",
    ] {
        assert_eq!(labels(&mut f, &draft, outside), None, "{outside}");
    }
    let has = |found: Option<Vec<String>>, label: &str| found.is_some_and(|found| found.iter().any(|l| l == label));
    assert!(has(labels(&mut f, &draft, "visibility: \""), "hidden"));
    assert!(has(labels(&mut f, &draft, "alignItems: \""), "center"));
    assert!(has(labels(&mut f, &draft, "color: { \""), "base"));
    assert!(has(labels(&mut f, &draft, "display: \""), "grid"));
    // A style the compiler recorded under another name; a plain call beside it is still not one.
    let aliased = "import { css as style } from \"@kirana-style/core\"\nimport { t } from \"./i18n\"\nexport const a = style({ display: \"g\" })\nexport const b = t(\"a\", \"b\")\n";
    f.open(aliased);
    assert!(has(labels(&mut f, aliased, "display: \""), "grid"));
    assert_eq!(labels(&mut f, aliased, "t(\"a\", \""), None);
}

#[test]
fn utilities_need_a_grammar() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-nogrammar-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let text = "export const A = () => <p sx=\"fl\" className=\"flex\" />\n";
    std::fs::write(root.join("a.tsx"), text).unwrap();
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    let request = |method: &str, params: Value| Request::new(RequestId::from(1), method.to_owned(), params);
    let completion = server.request(&request(
        "textDocument/completion",
        json!({ "textDocument": { "uri": uri }, "position": { "line": 0, "character": 32 } }),
    ));
    assert_eq!(completion.response_result.unwrap(), Value::Null);
    let actions = server.request(&request(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": { "start": { "line": 0, "character": 46 }, "end": { "line": 0, "character": 46 } }, "context": { "diagnostics": [] } }),
    ));
    assert_eq!(actions.response_result.unwrap(), json!([]));
    std::fs::remove_dir_all(root).unwrap();
}

/// Without a utility grammar nothing can be converted, so a class list that reads as Tailwind's gets
/// the action under a title that says what is missing, its command answering with how to add it. A
/// stylesheet's own class names get nothing.
#[test]
fn converting_without_a_grammar_says_what_is_missing() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-hint-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let path = root.join("a.tsx");
    let uri = path_to_uri(&path).as_str().to_owned();
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    let mut offered = |attribute: &str| {
        let text = format!("export const A = () => <p {attribute} />\n");
        std::fs::write(&path, &text).unwrap();
        let at = LineIndex::new(&text).position(text.find('"').unwrap() + 1);
        let request = json!({ "textDocument": { "uri": uri }, "range": { "start": at, "end": at }, "context": { "diagnostics": [] } });
        server.call("textDocument/codeAction", request).unwrap()
    };
    for list in
        ["bg-blue-500 p-4 text-white", "mt-2", "card -mt-2", "md:hover:w-full", "!gap-x-[3px]", "flex items-center"]
    {
        let actions = offered(&format!("className=\"{list}\""));
        let [action] = actions.as_array().unwrap().as_slice() else { panic!("{list}: {actions}") };
        assert_eq!(action["title"], "Kirana: convert Tailwind classes to css() (needs the scales preset)", "{list}");
        assert_eq!(action["kind"], "refactor.rewrite");
        assert_eq!(action["command"]["command"], "kirana.convertTailwind");
        assert_eq!(action["command"]["arguments"], json!([uri, 37]));
    }
    for other in ["card", "card-header btn--wide", "p-", "m-auto-ish", "", "text-"] {
        assert_eq!(offered(&format!("className=\"{other}\"")), json!([]), "{other}");
    }
    assert_eq!(offered("title=\"mt-2\""), json!([]));
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn navigation_finds_definitions_uses_anchors_and_symbols() {
    let mut f = fixture(json!({}));
    let definition = f.ok("textDocument/definition", f.at("color.ink", 0, 7));
    assert!(definition[0]["uri"].as_str().unwrap().ends_with("tokens.ts"));
    let anchors = f.ok("textDocument/definition", f.at("card.within", 0, 6));
    assert_eq!(anchors.as_array().unwrap().len(), 1);
    assert!(anchors[0]["uri"].as_str().unwrap().ends_with("card.tsx"));
    let declaration = f.ok("textDocument/definition", f.at("card.anchor", 0, 1));
    assert_eq!(declaration[0]["range"]["start"]["line"], 3);
    assert_eq!(f.ok("textDocument/definition", f.at("import", 0, 2)), json!(null));
    assert_eq!(f.ok("textDocument/definition", f.at("{ w }", 0, 2)), Value::Null);
    let uses = f.ok("textDocument/references", f.at("color.ink", 0, 7));
    assert_eq!(uses.as_array().unwrap().len(), 1);
    let relation = f.ok("textDocument/references", f.at("card.anchor", 0, 1));
    assert_eq!(relation.as_array().unwrap().len(), 2);
    assert_eq!(f.ok("textDocument/references", f.at("import", 0, 2)), Value::Null);
    assert_eq!(f.ok("textDocument/references", f.at("{ w }", 0, 2)), Value::Null);
    let symbols = f.ok("workspace/symbol", json!({ "query": "C" }));
    let names: Vec<&str> = symbols.as_array().unwrap().iter().filter_map(|s| s["name"].as_str()).collect();
    assert!(names.contains(&"color.brand") && names.contains(&"card"), "{names:?}");
    assert!(f.request("textDocument/definition", json!({})).response_result.is_err());
    assert!(f.request("textDocument/references", json!({})).response_result.is_err());
}

/// A token and a relation declared in another package of the workspace, outside the root, which
/// diagnostics name as `../lib/…`: a definition goes to the file itself, with no `..` in its URI, and
/// the relation's warning reaches that file when the editor opens it.
#[test]
fn files_outside_the_root_are_found_through_their_names() {
    let workspace = std::env::temp_dir().join(format!(
        "kirana-lsp-outside-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    let menu = "import { css } from \"@kirana-style/core\"\nimport { theme } from \"../lib/tokens\"\nimport { menu } from \"../lib/markers\"\nconst box = css({ color: theme.paper })\nexport const Menu = () => <div sx={[menu.anchor, box]} />\n";
    let markers = "import { relation } from \"@kirana-style/core\"\nexport const menu = relation(\"menu\")\n";
    for (name, text) in [
        ("app/package.json", "{\"name\":\"app\"}"),
        ("app/menu.tsx", menu),
        ("lib/package.json", "{\"name\":\"@acme/lib\"}"),
        (
            "lib/tokens.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { paper: \"white\" })\n",
        ),
        ("lib/markers.ts", markers),
    ] {
        std::fs::create_dir_all(workspace.join(name).parent().unwrap()).unwrap();
        std::fs::write(workspace.join(name), text).unwrap();
    }
    let lib = std::fs::canonicalize(&workspace).unwrap().join("lib");
    let root = lib.with_file_name("app");
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    let uri = path_to_uri(&root.join("menu.tsx")).as_str().to_owned();
    server.notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": menu } }),
    ));
    let mut definition = |needle: &str, delta: usize| {
        let position = LineIndex::new(menu).position(menu.find(needle).unwrap() + delta);
        let params = json!({ "textDocument": { "uri": uri }, "position": position });
        let response = server.request(&Request::new(RequestId::from(1), "textDocument/definition".to_owned(), params));
        response.response_result.unwrap()[0]["uri"].as_str().unwrap().to_owned()
    };
    assert_eq!(definition("theme.paper", 7), path_to_uri(&lib.join("tokens.ts")).as_str());
    assert_eq!(definition("menu.anchor", 1), path_to_uri(&lib.join("markers.ts")).as_str());
    let declared = path_to_uri(&lib.join("markers.ts")).as_str().to_owned();
    let published = server.notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": declared, "languageId": "typescript", "version": 1, "text": markers } }),
    ));
    let own = published.iter().find(|notification| notification.params["uri"] == declared.as_str()).unwrap();
    let codes: Vec<&str> =
        own.params["diagnostics"].as_array().unwrap().iter().filter_map(|d| d["code"].as_str()).collect();
    assert_eq!(codes, ["relation-unused"]);
    std::fs::remove_dir_all(workspace).unwrap();
}

#[test]
fn navigation_through_imported_relations_and_aliased_tokens() {
    let mut f = fixture(json!({}));
    std::fs::write(
        f.root.join("rel.ts"),
        "import { relation } from \"@kirana-style/core\"\nexport const group = relation('group')\n",
    )
    .unwrap();
    let reader = "import { css } from \"@kirana-style/core\"\nimport { group } from \"./rel\"\nimport { color as palette } from \"./tokens\"\nexport const r = css({ color: { [group.within(\":hover\")]: palette.brand } })\nexport const A = () => <div sx={group.anchor}><p sx={r} /></div>\n";
    std::fs::write(f.root.join("reader.tsx"), reader).unwrap();
    let uri = path_to_uri(&f.root.join("reader.tsx")).as_str().to_owned();
    f.notify(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": reader } }),
    );
    let at = |needle: &str, delta: usize| json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(reader).position(reader.find(needle).unwrap() + delta) });
    let aliased = f.ok("textDocument/definition", at("palette.brand", 9));
    assert!(aliased[0]["uri"].as_str().unwrap().ends_with("tokens.ts"));
    let uses = f.ok("textDocument/references", at("palette.brand", 9));
    assert_eq!(uses.as_array().unwrap().len(), 1);
    let declared = f.ok("textDocument/definition", at("group.anchor", 1));
    assert!(declared[0]["uri"].as_str().unwrap().ends_with("rel.ts"));
    // A read whose anchor is under another name jumps to the declaration instead.
    let elsewhere = reader.replace("sx={group.anchor}", "sx={[group][0].anchor}");
    f.notify(
        "textDocument/didChange",
        json!({ "textDocument": { "uri": uri, "version": 2 }, "contentChanges": [{ "text": elsewhere }] }),
    );
    let read = f.ok("textDocument/definition", json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(&elsewhere).position(elsewhere.find("group.within").unwrap() + 7) }));
    assert!(read[0]["uri"].as_str().unwrap().ends_with("rel.ts"), "{read}");
    // A declaration written in a way the search does not find has no location; a file that is gone
    // has no relation to resolve.
    std::fs::write(
        f.root.join("rel.ts"),
        "import { relation } from \"@kirana-style/core\"\nexport const group = relation( 'group' )\n",
    )
    .unwrap();
    assert_eq!(f.ok("textDocument/definition", at("group.anchor", 1)), json!([]));
    std::fs::remove_file(f.root.join("rel.ts")).unwrap();
    assert_eq!(f.ok("textDocument/definition", at("group.anchor", 1)), Value::Null);
    // A token whose file cannot be read has no location.
    std::fs::remove_file(f.root.join("tokens.ts")).unwrap();
    assert_eq!(f.ok("textDocument/definition", f.at("color.ink", 0, 7)), json!([]));
}

/// Opens `name` in the fixture's root with `text`, and returns its URI.
fn open_file(f: &mut Fixture, name: &str, text: &str) -> String {
    std::fs::write(f.root.join(name), text).unwrap();
    let uri = path_to_uri(&f.root.join(name)).as_str().to_owned();
    f.notify(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
    );
    uri
}

/// The position `delta` bytes into the first `needle` of `text`.
fn position_in(uri: &str, text: &str, needle: &str, delta: usize) -> Value {
    let offset = text.find(needle).unwrap_or_else(|| panic!("{needle}")) + delta;
    json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(text).position(offset) })
}

/// A member read with a literal in brackets names the token its dotted form does, for hover,
/// definition, references and the swatch, over the whole chain as written.
#[test]
fn a_token_read_with_brackets_is_the_token() {
    let mut f = fixture(json!({}));
    let text = "import { css } from \"@kirana-style/core\"\nimport { color, space } from \"./tokens\"\nexport const b = css({ gap: space[4], color: color[\"ink\"], borderColor: color['brand'], outlineColor: color.red[500] })\nconst n = 1\nexport const m = space[n]\n";
    let uri = open_file(&mut f, "brackets.tsx", text);
    let at = |needle: &str, delta: usize| position_in(&uri, text, needle, delta);
    let range = |needle: &str| {
        let start = text.find(needle).unwrap();
        json!(LineIndex::new(text).range(start, start + needle.len()))
    };
    for (written, delta, identity) in [
        ("space[4]", 6, "space.4"),
        ("color[\"ink\"]", 8, "color.ink"),
        ("color['brand']", 1, "color.brand"),
        ("color.red[500]", 11, "color.red.500"),
    ] {
        let hover = f.ok("textDocument/hover", at(written, delta));
        assert!(hover_text(&hover).contains(&format!("token `{identity}`")), "{written}: {hover}");
        assert_eq!(hover["range"], range(written), "{written}");
        let definition = f.ok("textDocument/definition", at(written, delta));
        assert!(definition[0]["uri"].as_str().unwrap().ends_with("tokens.ts"), "{written}: {definition}");
    }
    // Uses are found however they are written: `space[4]` here and in the card, `color.ink` in the
    // card and `color["ink"]` here, each over its whole chain.
    let uses = f.ok("textDocument/references", at("space[4]", 6));
    assert_eq!(uses.as_array().unwrap().len(), 2, "{uses}");
    let here = uses.as_array().unwrap().iter().find(|found| found["uri"] == uri.as_str()).unwrap();
    assert_eq!(here["range"], range("space[4]"));
    let uses = f.ok("textDocument/references", at("color[\"ink\"]", 8));
    assert_eq!(uses.as_array().unwrap().len(), 2, "{uses}");
    // A computed member names no token.
    assert!(!hover_text(&f.ok("textDocument/hover", at("space[n]", 6))).contains("token"));
    assert!(!hover_text(&f.ok("textDocument/hover", at("space[n]", 1))).contains("token"));
    let colours = f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": uri } }));
    let swatch = |written: &str| colours.as_array().unwrap().iter().find(|c| c["range"] == range(written)).cloned();
    assert_eq!(
        swatch("color[\"ink\"]").unwrap()["color"],
        json!({ "red": 0.0, "green": 0.0, "blue": 0.0, "alpha": 1.0 })
    );
    assert!(swatch("color['brand']").is_some(), "{colours}");
    assert_eq!(
        swatch("color.red[500]").unwrap()["color"],
        json!({ "red": 1.0, "green": 0.0, "blue": 0.0, "alpha": 1.0 })
    );
}

/// A name imported under another one reads the group it renames, and nothing else: two groups with
/// a member of the same name, and an imported object that is no token group, never answer for it.
#[test]
fn an_imported_name_reads_only_the_group_it_renames() {
    let mut f = fixture(json!({}));
    std::fs::write(
        f.root.join("scales.ts"),
        "import { defineTokens } from \"@kirana-style/core\"\nexport const radius = defineTokens(\"radius\", { md: \"4px\" })\nexport const blur = defineTokens(\"blur\", { md: \"8px\" })\nexport const breakpoint = { md: \"@media (width >= 48rem)\" }\n",
    )
    .unwrap();
    let text = "import { css } from \"@kirana-style/core\"\nimport {\n  radius as corner,\n  blur,\n  breakpoint,\n} from \"./scales\"\nexport const s = css({ borderRadius: corner.md, filter: \"none\" })\nexport const q = [breakpoint.md, blur.md, radius.md]\n";
    let uri = open_file(&mut f, "scaled.tsx", text);
    let at = |needle: &str, delta: usize| position_in(&uri, text, needle, delta);
    let hover = hover_text(&f.ok("textDocument/hover", at("corner.md", 8)));
    assert!(hover.contains("token `radius.md`") && !hover.contains("blur.md"), "{hover}");
    let definition = f.ok("textDocument/definition", at("corner.md", 8));
    assert_eq!(definition.as_array().unwrap().len(), 1, "{definition}");
    assert!(definition[0]["uri"].as_str().unwrap().ends_with("scales.ts"), "{definition}");
    // An import that keeps its name reads its own group, and a name no import binds (the one
    // `corner` renames) is read as written.
    assert!(hover_text(&f.ok("textDocument/hover", at("blur.md", 6))).contains("token `blur.md`"));
    assert!(hover_text(&f.ok("textDocument/hover", at("radius.md]", 8))).contains("token `radius.md`"));
    // An imported object that is no token group names no token, whatever its members.
    assert_eq!(f.ok("textDocument/hover", at("breakpoint.md", 12)), Value::Null);
    assert_eq!(f.ok("textDocument/definition", at("breakpoint.md", 12)), Value::Null);
    assert_eq!(f.ok("textDocument/references", at("breakpoint.md", 12)), Value::Null);
}

/// What an import binds is read from the module, as the compiler reads it: through a re-export
/// that renames the group, from a group whose namespace is not its export's name, and by a key
/// that holds a dot.
#[test]
fn an_imported_name_is_the_group_its_module_exports() {
    let mut f = fixture(json!({}));
    std::fs::write(
        f.root.join("scales.ts"),
        "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 4: \"1rem\", \"1.5\": \"0.375rem\" })\nexport const palette = defineTokens(\"color\", { ink: \"#111111\" })\nexport const leading = defineTokens(\"leading\", { 4: \"1rem\" })\n",
    )
    .unwrap();
    std::fs::write(f.root.join("kit.ts"), "export { space as spacing, palette } from \"./scales\"\n").unwrap();
    let text = "import { css } from \"@kirana-style/core\"\nimport { spacing, palette } from \"./kit\"\nexport const kit = css({ gap: spacing[4], padding: spacing[\"4\"], margin: spacing[1.5], color: palette.ink })\nexport const lost = spacing.none\n";
    let uri = open_file(&mut f, "kitted.tsx", text);
    let at = |needle: &str, delta: usize| position_in(&uri, text, needle, delta);
    for (needle, delta) in [("spacing[4]", 1), ("spacing[\"4\"]", 9)] {
        let hover = hover_text(&f.ok("textDocument/hover", at(needle, delta)));
        assert!(hover.contains("token `space.4`") && !hover.contains("leading.4"), "{needle}: {hover}");
    }
    assert!(hover_text(&f.ok("textDocument/hover", at("spacing[1.5]", 9))).contains("token `space.1.5`"));
    assert!(hover_text(&f.ok("textDocument/hover", at("palette.ink", 9))).contains("token `color.ink`"));
    let definition = f.ok("textDocument/definition", at("spacing[4]", 1));
    assert!(definition[0]["uri"].as_str().unwrap().ends_with("scales.ts"), "{definition}");
    let colours = f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": uri } }));
    assert_eq!(colours.as_array().unwrap().len(), 1, "{colours}");
    // A member the group lacks names no token, and neither does a name from a module that is not
    // there.
    assert_eq!(f.ok("textDocument/definition", at("spacing.none", 9)), Value::Null);
    let lost = "import { color } from \"./nowhere\"\nexport const lost = color.ink\n";
    let uri = open_file(&mut f, "lost.ts", lost);
    assert_eq!(f.ok("textDocument/definition", position_in(&uri, lost, "color.ink", 7)), Value::Null);
}

/// A colour written as a template literal with no interpolation gets a swatch, as a string does;
/// one with an interpolation is no single colour, though the strings inside it still are.
#[test]
fn a_template_literal_colour_gets_a_swatch() {
    let mut f = fixture(json!({}));
    let text = "import { css } from \"@kirana-style/core\"\nconst tint = \"0f0\"\nexport const t = css({ color: `#00ff00`, borderColor: `#${tint}`, outlineColor: `${\"#0000ff\"}` })\n";
    let uri = open_file(&mut f, "template.tsx", text);
    let colours = f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": uri } }));
    let range = |needle: &str| {
        let start = text.find(needle).unwrap();
        json!(LineIndex::new(text).range(start, start + needle.len()))
    };
    assert_eq!(
        colours,
        json!([
            { "range": range("#00ff00"), "color": { "red": 0.0, "green": 1.0, "blue": 0.0, "alpha": 1.0 } },
            { "range": range("#0000ff"), "color": { "red": 0.0, "green": 0.0, "blue": 1.0, "alpha": 1.0 } },
        ])
    );
}

#[test]
fn code_actions_fix_explain_show_and_convert() {
    let mut f = fixture(json!({ "commandResults": true }));
    f.open(CARD);
    let uri = f.uri();
    let unitless_range = f.range("width: 5");
    let unknown_range = f.range("colr: \"red\"");
    let diagnostics = json!([
        { "range": unitless_range, "message": "m", "data": { "code": "KRN1203" } },
        { "range": unknown_range, "message": "colr is not a CSS property", "data": { "code": "KRN1201", "help": ["did you mean `color`?"] } },
        { "range": unknown_range, "message": "m", "data": { "code": "KRN1202" } },
        { "range": unknown_range, "message": "m" },
    ]);
    let actions = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": unitless_range, "context": { "diagnostics": diagnostics } }),
    );
    let titles: Vec<&str> = actions.as_array().unwrap().iter().filter_map(|a| a["title"].as_str()).collect();
    assert!(titles.contains(&"Write \"5px\"") && titles.contains(&"Change to color"), "{titles:?}");
    let site = f.ok("textDocument/codeAction", json!({ "textDocument": { "uri": uri }, "range": f.range("display: \"grid\""), "context": { "diagnostics": [] } }));
    let titles: Vec<&str> = site.as_array().unwrap().iter().filter_map(|a| a["title"].as_str()).collect();
    assert!(
        titles.contains(&"Kirana: show compiled CSS") && titles.contains(&"Kirana: explain precedence of display"),
        "{titles:?}"
    );
    // Fixes that cannot be made exactly are not offered.
    let odd = json!([
        { "range": f.range("broken"), "message": "m", "data": { "code": "KRN1203" } },
        { "range": f.range("width: 5, colr"), "message": "m", "data": { "code": "KRN1203" } },
        { "range": f.range("display: \"grid\""), "message": "m", "data": { "code": "KRN1201" } },
        { "range": f.range("export"), "message": "m", "data": { "code": "KRN1201" } },
        { "range": "nope", "message": "m", "data": { "code": "KRN1201" } },
    ]);
    let none = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": f.range("import"), "context": { "diagnostics": odd } }),
    );
    assert_eq!(none, json!([]));
    // Converting a class string.
    let convert = f.ok("textDocument/codeAction", json!({ "textDocument": { "uri": uri }, "range": f.range("flex p-4\" />\n    </"), "context": { "diagnostics": [] } }));
    let rewrite = convert.as_array().unwrap().iter().find(|a| a["kind"] == "refactor.rewrite").unwrap();
    let edits = rewrite["edit"]["changes"][&uri].as_array().unwrap();
    let new_text = edits[0]["newText"].as_str().unwrap();
    assert!(
        new_text.starts_with("sx={css({")
            && new_text.contains("display: \"flex\"")
            && new_text.contains("padding: space[4]"),
        "{new_text}"
    );
    // A class the grammar does not know is left as a comment and counted.
    let unknown = CARD.replace("className=\"flex p-4\"", "className=\"flex nope\"");
    f.open(&unknown);
    let at = LineIndex::new(&unknown).range(unknown.find("flex nope").unwrap(), unknown.find("flex nope").unwrap());
    let counted = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
    );
    assert!(counted.as_array().unwrap().iter().any(|a| a["title"].as_str().unwrap().contains("left as comments")));
    // Only `className` strings convert, and not empty ones.
    for (from, to) in [
        ("className=\"flex p-4\"", "title=\"flex p-4\""),
        ("className=\"flex p-4\"", "className=\" \""),
        ("className=\"flex p-4\"", "className={\"flex p-4\"}"),
    ] {
        let other = CARD.replace(from, to);
        f.open(&other);
        let start = other.find(&to[to.len() - 4..]).unwrap();
        let at = LineIndex::new(&other).range(start + 1, start + 1);
        let result = f.ok(
            "textDocument/codeAction",
            json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
        );
        assert!(result.as_array().unwrap().iter().all(|a| a["kind"] != "refactor.rewrite"), "{to}");
    }
    assert!(
        f.request("textDocument/codeAction", json!({ "textDocument": { "uri": uri }, "range": 1 }))
            .response_result
            .is_err()
    );
    assert!(f.request("textDocument/codeAction", json!({})).response_result.is_err());
}

#[test]
fn commands_show_css_explain_and_convert() {
    let mut f = fixture(json!({}));
    let uri = f.uri();
    let all = f.ok("workspace/executeCommand", json!({ "command": "kirana.showCompiledCss", "arguments": [uri] }));
    let content = all["content"].as_str().unwrap();
    assert!(
        content.starts_with("/* card.tsx — compiled by Kirana */") && content.contains("/* line 5: css({ */"),
        "{content}"
    );
    let line = CARD[..CARD.find("color: { base").unwrap()].lines().count() + 1;
    let explain = f.ok(
        "workspace/executeCommand",
        json!({ "command": "kirana.explainPrecedence", "arguments": [uri, line, "color"] }),
    );
    let text = explain["content"].as_str().unwrap();
    assert!(text.contains("— wins") && text.contains("— loses: "), "{text}");
    let nothing = f.ok(
        "workspace/executeCommand",
        json!({ "command": "kirana.explainPrecedence", "arguments": [uri, 1, "color"] }),
    );
    assert!(nothing["content"].as_str().unwrap().contains("Nothing on this line"));
    let offset = CARD.find("flex p-4\" />\n    </").unwrap();
    let edit =
        f.ok("workspace/executeCommand", json!({ "command": "kirana.convertTailwind", "arguments": [uri, offset] }));
    assert!(edit["changes"][&uri].is_array());
    assert_eq!(
        f.ok("workspace/executeCommand", json!({ "command": "kirana.convertTailwind", "arguments": [uri, 0] })),
        Value::Null
    );
    for bad in [
        json!({ "command": "kirana.explainPrecedence", "arguments": [uri] }),
        json!({ "command": "kirana.explainPrecedence", "arguments": [uri, 1] }),
        json!({ "command": "kirana.convertTailwind", "arguments": [uri] }),
        json!({ "command": "kirana.nope", "arguments": [uri] }),
        json!({ "command": "kirana.showCompiledCss", "arguments": ["untitled:q"] }),
        json!({ "command": "kirana.showCompiledCss", "arguments": [path_to_uri(&f.root.join("missing.tsx")).as_str()] }),
        json!({ "command": "kirana.showCompiledCss" }),
    ] {
        assert!(f.request("workspace/executeCommand", bad.clone()).response_result.is_err(), "{bad}");
    }
}

/// A host with no connection asks in process, as the browser binding does.
#[test]
fn answers_in_process_without_a_connection() {
    let mut f = fixture(json!({}));
    let uri = f.uri();
    let open = json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": CARD } });
    let sent = f.server.notify("textDocument/didOpen", open);
    assert_eq!(sent[0]["method"], "textDocument/publishDiagnostics");
    assert_eq!(sent[0]["params"]["uri"], json!(uri));
    let range = f.range(CARD);
    let hints =
        f.server.call("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": range })).unwrap();
    assert!(hints.as_array().is_some_and(|hints| !hints.is_empty()), "{hints}");
    // An error is the message; a notification the server cannot read sends nothing back.
    assert!(f.server.call("textDocument/semanticTokens/full", json!({})).unwrap_err().contains("unhandled request"));
    assert_eq!(f.server.notify("textDocument/didOpen", json!(1)), Vec::<Value>::new());
    // Started for a thread that may not block, it indexes the same project one file after another.
    let mut serial = Server::start_serial(&config(&f.root), &json!({})).unwrap();
    let hints =
        serial.call("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": range })).unwrap();
    assert!(hints.as_array().is_some_and(|hints| !hints.is_empty()), "{hints}");
}

#[test]
fn unknown_requests_are_method_not_found() {
    let mut f = fixture(json!({}));
    let response = f.request("textDocument/semanticTokens/full", json!({}));
    assert_eq!(response.response_result.unwrap_err().code, lsp_server::ErrorCode::MethodNotFound as i32);
}

#[test]
fn start_reports_bad_configuration() {
    assert!(Server::start("not json", &json!({})).is_err());
    assert!(Server::start(r#"{"names":{"prefix":"9"}}"#, &json!({ "rootUri": "file:///nowhere-kirana" })).is_err());
    // Without a root in the configuration, the client's root is used, else the working directory.
    let root = std::env::temp_dir().join(format!("kirana-lsp-root-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let server = Server::start("{}", &json!({ "rootUri": path_to_uri(&root).as_str() }));
    assert!(server.is_ok());
    assert!(Server::start(r#"{"root":""}"#, &json!({ "rootUri": 1 })).is_ok());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn serves_a_session_over_a_connection() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-serve-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("a.tsx"),
        "import { css } from \"@kirana-style/core\"\nexport const a = css({ width: 5 })\n",
    )
    .unwrap();
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, &config, None));
    let send = |message: Message| client.sender.send(message).unwrap();
    send(Message::Request(Request::new(RequestId::from(1), "initialize".to_owned(), json!({ "capabilities": {} }))));
    let Message::Response(initialized) = client.receiver.recv().unwrap() else { panic!() };
    assert_eq!(initialized.response_result.unwrap()["capabilities"]["hoverProvider"], true);
    send(Message::Notification(Notification::new("initialized".to_owned(), json!({}))));
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    send(Message::Notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": "import { css } from \"@kirana-style/core\"\nexport const a = css({ width: 5 })\n" } }),
    )));
    let Message::Notification(published) = client.receiver.recv().unwrap() else { panic!() };
    assert_eq!(published.method, "textDocument/publishDiagnostics");
    send(Message::Request(Request::new(
        RequestId::from(2),
        "textDocument/hover".to_owned(),
        json!({ "textDocument": { "uri": uri }, "position": { "line": 1, "character": 24 } }),
    )));
    let Message::Response(hover) = client.receiver.recv().unwrap() else { panic!() };
    assert!(hover.response_result.is_ok());
    send(Message::Response(Response::new_ok(RequestId::from(9), json!(null))));
    send(Message::Request(Request::new(RequestId::from(3), "shutdown".to_owned(), json!(null))));
    let Message::Response(_) = client.receiver.recv().unwrap() else { panic!() };
    send(Message::Notification(Notification::new("exit".to_owned(), json!(null))));
    assert!(thread.join().unwrap().is_ok());
    std::fs::remove_dir_all(root).unwrap();
}

/// A recipe's card would run to hundreds of rules and conditional rows: a hover shows the first of
/// each and counts the rest, which the inspector shows whole.
#[test]
fn a_large_style_hover_shows_the_first_rules_and_conditions() {
    let mut f = fixture(json!({ "commandLinks": true }));
    const LENGTHS: [&str; 40] = [
        "marginTop",
        "marginRight",
        "marginBottom",
        "marginLeft",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
        "top",
        "right",
        "bottom",
        "left",
        "width",
        "height",
        "minWidth",
        "minHeight",
        "maxWidth",
        "maxHeight",
        "fontSize",
        "lineHeight",
        "letterSpacing",
        "wordSpacing",
        "textIndent",
        "borderTopWidth",
        "borderRightWidth",
        "borderBottomWidth",
        "borderLeftWidth",
        "outlineWidth",
        "outlineOffset",
        "columnGap",
        "rowGap",
        "flexBasis",
        "borderTopLeftRadius",
        "borderTopRightRadius",
        "borderBottomLeftRadius",
        "borderBottomRightRadius",
        "scrollMarginTop",
        "scrollPaddingTop",
        "insetInlineStart",
        "insetBlockStart",
    ];
    // Each property set on the element and under `:hover`: 80 rules, 40 conditional values.
    let declarations: Vec<String> = LENGTHS
        .iter()
        .enumerate()
        .map(|(index, property)| {
            format!("{property}: {{ base: \"{}px\", \":hover\": \"{}px\" }}", index + 1, index + 2)
        })
        .collect();
    let text = format!(
        "import {{ css }} from \"@kirana-style/core\"\nexport const big = css({{ {} }})\nexport const small = css({{ width: {{ base: \"1px\", \":hover\": \"2px\" }} }})\n",
        declarations.join(", ")
    );
    f.open(&text);
    let hover = |f: &mut Fixture, needle: &str| {
        let offset = text.find(needle).unwrap() + 1;
        let position = LineIndex::new(&text).position(offset);
        let params = json!({ "textDocument": { "uri": f.uri() }, "position": position });
        hover_text(&f.ok("textDocument/hover", params))
    };
    let big = hover(&mut f, "css({ marginTop");
    assert!(big.contains("**Compiled CSS** · 80 rules · "), "{big}");
    let css = &big[big.find("```css\n").unwrap()..];
    let shown = css[..css.find("\n```").unwrap()].matches(" { ").count();
    assert_eq!(shown, 32, "{css}");
    assert!(big.contains("*48 more rules — [open the inspector](command:kirana.inspect?"), "{big}");
    let when = &big[big.find("**When**").unwrap()..big.find("**Compiled CSS**").unwrap()];
    assert_eq!(when.matches("\n| ").count(), 32 + 1, "{when}");
    assert!(when.contains("*8 more conditional values — [open the inspector]("), "{when}");
    // A small style shows everything, and counts nothing.
    let small = hover(&mut f, "css({ width");
    assert!(small.contains("**Compiled CSS** · 2 rules · ") && !small.contains("more"), "{small}");
    // A client without command links gets the counts alone; one past the cut is counted singly.
    let mut plain = fixture(json!({}));
    let one_rule: Vec<String> =
        LENGTHS[..33].iter().enumerate().map(|(i, p)| format!("{p}: \"{}px\"", i + 1)).collect();
    let one_value: Vec<String> = LENGTHS[1..34]
        .iter()
        .enumerate()
        .map(|(i, p)| format!("{p}: {{ base: \"{}px\", \":hover\": \"{}px\" }}", i + 1, i + 2))
        .collect();
    let text = format!(
        "{text}export const oneRule = css({{ {} }})\nexport const oneValue = css({{ {} }})\n",
        one_rule.join(", "),
        one_value.join(", ")
    );
    plain.open(&text);
    let hover = |f: &mut Fixture, needle: &str| {
        let offset = text.find(needle).unwrap() + 1;
        let position = LineIndex::new(&text).position(offset);
        let params = json!({ "textDocument": { "uri": f.uri() }, "position": position });
        hover_text(&f.ok("textDocument/hover", params))
    };
    let big = hover(&mut plain, "css({ marginTop");
    assert!(big.contains("*48 more rules*\n\n") && !big.contains("open the inspector"), "{big}");
    let one = hover(&mut plain, "css({ marginTop: \"1px\"");
    assert!(one.contains("*1 more rule*\n\n") && !one.contains("conditional"), "{one}");
    let one = hover(&mut plain, "css({ marginRight: {");
    assert!(one.contains("*1 more conditional value*\n\n") && one.contains("*34 more rules*"), "{one}");
}

#[test]
fn a_variant_hover_shows_the_card_and_a_property_hover_its_first_rules() {
    let mut f = fixture(json!({ "commandLinks": true }));
    let widths: Vec<String> = (1..=40).map(|i| format!("\"@media (width >= {i}rem)\": \"{i}px\"")).collect();
    let text = format!(
        "import {{ css, recipe }} from \"@kirana-style/core\"\nimport {{ color }} from \"./tokens\"\nexport const button = recipe({{\n  base: {{ color: \"blue\" }},\n  variants: {{ size: {{ sm: {{ paddingTop: \"1px\" }} }} }},\n}})\nexport const wide = css({{ width: {{ base: \"0px\", {} }} }})\nexport const tinted = css({{ outlineColor: {{ base: color.wash, \":hover\": color.wash }}, \"--gutter\": \"1px\" }})\n",
        widths.join(", ")
    );
    f.open(&text);
    let hover = |f: &mut Fixture, needle: &str| {
        let offset = text.find(needle).unwrap() + 1;
        let position = LineIndex::new(&text).position(offset);
        let params = json!({ "textDocument": { "uri": f.uri() }, "position": position });
        hover_text(&f.ok("textDocument/hover", params))
    };
    // A recipe's `variants`, a variant and one of its options set no property of their own name:
    // each shows the recipe's card, and no trace of a property that does not exist.
    for key in ["variants:", "size:", "sm:"] {
        let shown = hover(&mut f, key);
        assert!(shown.contains("**Compiled CSS** · 2 rules") && !shown.contains("kirana-style trace"), "{shown}");
    }
    // A property in more rules than the cut shows the first and counts the rest, as the card does.
    let wide = hover(&mut f, "width: {");
    assert!(wide.contains("41 declarations") && wide.contains("kirana-style trace card.tsx:7 width"), "{wide}");
    let css = &wide[wide.find("```css\n").unwrap()..];
    assert_eq!(css[..css.find("\n```").unwrap()].matches(" { ").count(), 32, "{css}");
    assert!(wide.contains("*9 more rules — [open the inspector](command:kirana.inspect?"), "{wide}");
    // A token two of the rules read is named once; a custom property is not traced.
    let tinted = hover(&mut f, "outlineColor");
    assert!(
        tinted.contains("2 declarations") && tinted.contains("Reads `color.wash` (`rgb(0 0 0 / 0.5)`)."),
        "{tinted}"
    );
    assert_eq!(tinted.matches("`color.wash`").count(), 1, "{tinted}");
    let custom = hover(&mut f, "\"--gutter\"");
    assert!(custom.contains("--gutter: 1px") && !custom.contains("kirana-style trace"), "{custom}");
}

/// A keystroke's burst, handled as one: the changes collapse to the last text, a request the burst
/// cancels is answered as cancelled without being computed, the others are answered in order, and
/// the documents' diagnostics come once, after.
#[test]
fn a_burst_of_messages_is_handled_as_one() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-burst-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let source = "import { css } from \"@kirana-style/core\"\nexport const a = css({ width: \"5px\" })\n";
    std::fs::write(root.join("a.tsx"), source).unwrap();
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    let (connection, client) = Connection::memory();
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    let change = |version: u32, text: &str| {
        Message::Notification(Notification::new(
            "textDocument/didChange".to_owned(),
            json!({ "textDocument": { "uri": uri, "version": version }, "contentChanges": [{ "text": text }] }),
        ))
    };
    let hover = |id: i32| {
        Message::Request(Request::new(
            RequestId::from(id),
            "textDocument/hover".to_owned(),
            json!({ "textDocument": { "uri": uri }, "position": { "line": 1, "character": 24 } }),
        ))
    };
    let open = Message::Notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": source } }),
    ));
    let cancel = Message::Notification(Notification::new("$/cancelRequest".to_owned(), json!({ "id": 2 })));
    // A cancellation naming no request cancels nothing.
    let cancel_nothing = Message::Notification(Notification::new("$/cancelRequest".to_owned(), json!({})));
    // The first change's text is never compiled: the second supersedes it. The hover on `width`
    // sees the last text, where the key moved.
    let edited = source.replace("width:", "height:");
    let batch =
        vec![open, change(2, "export const a = 1\n"), hover(2), change(3, &edited), cancel, cancel_nothing, hover(3)];
    assert!(!kirana_lsp::handle_messages(&mut server, &connection, batch).unwrap());
    let mut received = Vec::new();
    while let Ok(message) = client.receiver.try_recv() {
        received.push(message);
    }
    let [Message::Response(cancelled), Message::Response(answered), Message::Notification(published)] =
        received.as_slice()
    else {
        panic!("{received:?}");
    };
    assert_eq!(cancelled.id, RequestId::from(2));
    let code = cancelled.response_result.as_ref().err().map(|error| error.code);
    assert_eq!(code, Some(lsp_server::ErrorCode::RequestCanceled as i32));
    let text = answered.response_result.as_ref().unwrap().pointer("/contents/value").unwrap().as_str().unwrap();
    assert!(text.contains("height"), "{text}");
    assert_eq!(published.method, "textDocument/publishDiagnostics");
    assert_eq!(published.params["uri"], uri);
    // Nothing changed since: nothing to publish. The client's shutdown ends the batch.
    assert!(!kirana_lsp::handle_messages(&mut server, &connection, vec![hover(4)]).unwrap());
    let mut received = Vec::new();
    while let Ok(message) = client.receiver.try_recv() {
        received.push(message);
    }
    assert!(matches!(received.as_slice(), [Message::Response(_)]), "{received:?}");
    // A close in a burst clears the document's diagnostics from the burst's handler; with no
    // document left, nothing follows.
    let close = Message::Notification(Notification::new(
        "textDocument/didClose".to_owned(),
        json!({ "textDocument": { "uri": uri } }),
    ));
    assert!(!kirana_lsp::handle_messages(&mut server, &connection, vec![close]).unwrap());
    let mut received = Vec::new();
    while let Ok(message) = client.receiver.try_recv() {
        received.push(message);
    }
    let [Message::Notification(cleared)] = received.as_slice() else {
        panic!("{received:?}");
    };
    assert_eq!(
        (cleared.method.as_str(), cleared.params["uri"].as_str()),
        ("textDocument/publishDiagnostics", Some(uri.as_str()))
    );
    assert_eq!(cleared.params["diagnostics"], json!([]));
    let shutdown = Message::Request(Request::new(RequestId::from(5), "shutdown".to_owned(), json!(null)));
    // The exit the client sends after its shutdown is awaited on the connection.
    client.sender.send(Message::Notification(Notification::new("exit".to_owned(), json!(null)))).unwrap();
    assert!(kirana_lsp::handle_messages(&mut server, &connection, vec![shutdown]).unwrap());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_change_s_diagnostics_are_published_once_the_client_pauses() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-pause-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let source = "import { css } from \"@kirana-style/core\"\nexport const a = css({ width: \"5px\" })\n";
    std::fs::write(root.join("a.tsx"), source).unwrap();
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    let (connection, client) = Connection::memory();
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    let change = |version: u32, text: &str| {
        Message::Notification(Notification::new(
            "textDocument/didChange".to_owned(),
            json!({ "textDocument": { "uri": uri, "version": version }, "contentChanges": [{ "text": text }] }),
        ))
    };
    let hover = |id: i32| {
        Message::Request(Request::new(
            RequestId::from(id),
            "textDocument/hover".to_owned(),
            json!({ "textDocument": { "uri": uri }, "position": { "line": 1, "character": 24 } }),
        ))
    };
    let open = Message::Notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": source } }),
    ));
    let received = |client: &Connection| {
        let mut received = Vec::new();
        while let Ok(message) = client.receiver.try_recv() {
            received.push(message);
        }
        received
    };
    // A burst with a change publishes nothing by itself.
    let edited = source.replace("width:", "height:");
    assert!(!kirana_lsp::handle_burst(&mut server, &connection, vec![open, change(2, &edited)]).unwrap());
    assert!(received(&client).is_empty());
    // The hover that follows the keystroke is answered before the diagnostics are published. The
    // bound is out of reach: under the default 250 ms, a hover slowed by load (an instrumented build
    // beside the other suites) would skip the wait after it, and a branch the coverage gate counts.
    // The bound itself is reached below, with none at all.
    client.sender.send(hover(2)).unwrap();
    assert!(
        !kirana_lsp::publish_when_paused_within(&mut server, &connection, std::time::Duration::from_secs(60)).unwrap()
    );
    let after_hover = received(&client);
    let [Message::Response(answered), Message::Notification(published)] = after_hover.as_slice() else {
        panic!("not a response then the diagnostics: {after_hover:?}");
    };
    assert_eq!(answered.id, RequestId::from(2));
    assert_eq!(published.method, "textDocument/publishDiagnostics");
    // Nothing pending: nothing waited for.
    assert!(!kirana_lsp::publish_when_paused(&mut server, &connection).unwrap());
    assert!(received(&client).is_empty());
    // A shutdown during the pause ends the server; the client's exit is awaited.
    assert!(!kirana_lsp::handle_burst(&mut server, &connection, vec![change(3, source)]).unwrap());
    client.sender.send(Message::Request(Request::new(RequestId::from(3), "shutdown".to_owned(), json!(null)))).unwrap();
    client.sender.send(Message::Notification(Notification::new("exit".to_owned(), json!(null)))).unwrap();
    assert!(kirana_lsp::publish_when_paused(&mut server, &connection).unwrap());
    // A client that never pauses still gets the diagnostics, after the bound: a request every
    // few milliseconds for longer than it, with the bound at nothing, is answered first and then the
    // diagnostics come, before the flood ends.
    let (connection, client) = Connection::memory();
    assert!(!kirana_lsp::handle_burst(&mut server, &connection, vec![change(4, &edited)]).unwrap());
    let flood = {
        let sender = client.sender.clone();
        let hover = hover(5);
        std::thread::spawn(move || {
            for _ in 0..40 {
                if sender.send(hover.clone()).is_err() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
        })
    };
    client.sender.send(hover(5)).unwrap();
    assert!(!kirana_lsp::publish_when_paused_within(&mut server, &connection, std::time::Duration::ZERO).unwrap());
    let during_flood = received(&client);
    assert!(matches!(during_flood.first(), Some(Message::Response(_))), "{during_flood:?}");
    assert!(
        during_flood.iter().any(
            |message| matches!(message, Message::Notification(n) if n.method == "textDocument/publishDiagnostics")
        ),
        "{during_flood:?}"
    );
    flood.join().unwrap();
    // A client that goes away during the pause ends it too.
    let (connection, client) = Connection::memory();
    assert!(!kirana_lsp::handle_burst(&mut server, &connection, vec![change(6, source)]).unwrap());
    drop(client);
    assert!(kirana_lsp::publish_when_paused(&mut server, &connection).unwrap());
    // A client gone before a burst's diagnostics are sent fails the burst; so does one gone before
    // a request's answer, a shutdown's answer, the diagnostics a pause ends with, or a close's
    // clearing of the diagnostics it had.
    let (connection, client) = Connection::memory();
    drop(client);
    let failed = kirana_lsp::handle_messages(&mut server, &connection, vec![change(7, &edited)]);
    assert!(failed.is_err(), "{failed:?}");
    let failed = kirana_lsp::handle_messages(&mut server, &connection, vec![hover(8)]);
    assert!(failed.is_err(), "{failed:?}");
    let shutdown = Message::Request(Request::new(RequestId::from(9), "shutdown".to_owned(), json!(null)));
    let exit = Message::Notification(Notification::new("exit".to_owned(), json!(null)));
    let failed = kirana_lsp::handle_burst(&mut server, &connection, vec![shutdown, exit]);
    assert!(failed.is_err(), "{failed:?}");
    let (connection, client) = Connection::memory();
    assert!(!kirana_lsp::handle_burst(&mut server, &connection, vec![change(10, source)]).unwrap());
    client.sender.send(hover(11)).unwrap();
    drop(client);
    let failed = kirana_lsp::publish_when_paused(&mut server, &connection);
    assert!(failed.is_err(), "{failed:?}");
    let (connection, client) = Connection::memory();
    assert!(!kirana_lsp::handle_messages(&mut server, &connection, vec![change(12, &edited)]).unwrap());
    drop(client);
    let close = Message::Notification(Notification::new(
        "textDocument/didClose".to_owned(),
        json!({ "textDocument": { "uri": uri } }),
    ));
    let failed = kirana_lsp::handle_burst(&mut server, &connection, vec![close]);
    assert!(failed.is_err(), "{failed:?}");
    std::fs::remove_dir_all(root).unwrap();
}

/// A message that arrives before the client has paused is handled as it comes: the host hears of no
/// pause it did not have.
#[test]
fn a_message_before_the_pause_does_not_tell_its_host() {
    use std::time::Duration;
    let root = std::env::temp_dir().join(format!("kirana-lsp-busy-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let (paused, pauses) = std::sync::mpsc::channel();
    let thread = std::thread::spawn(move || {
        let pause = || paused.send(()).unwrap();
        kirana_lsp::serve(&server, &config, Some((Duration::from_secs(60), &pause)))
    });
    let send = |message: Message| client.sender.send(message).unwrap();
    send(Message::Request(Request::new(RequestId::from(1), "initialize".to_owned(), json!({ "capabilities": {} }))));
    let _ = client.receiver.recv().unwrap();
    send(Message::Notification(Notification::new("initialized".to_owned(), json!({}))));
    // Sent while the server indexes the workspace, so it is waiting when the index is done.
    send(Message::Request(Request::new(RequestId::from(2), "shutdown".to_owned(), json!(null))));
    while !matches!(client.receiver.recv().unwrap(), Message::Response(_)) {}
    send(Message::Notification(Notification::new("exit".to_owned(), json!(null))));
    assert!(thread.join().unwrap().is_ok());
    assert!(pauses.try_recv().is_err());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn tells_its_host_once_each_time_the_client_pauses() {
    // D-123: the Node-API binding gives the engine's freed memory back while the editor is idle.
    use std::time::Duration;
    let root = std::env::temp_dir().join(format!("kirana-lsp-idle-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let (paused, pauses) = std::sync::mpsc::channel();
    let thread = std::thread::spawn(move || {
        let pause = || paused.send(()).unwrap();
        kirana_lsp::serve(&server, &config, Some((Duration::from_millis(50), &pause)))
    });
    let send = |message: Message| client.sender.send(message).unwrap();
    // One pause, then none while the client stays quiet, however long that lasts.
    let once = || {
        pauses.recv_timeout(Duration::from_secs(10)).unwrap();
        assert!(pauses.recv_timeout(Duration::from_millis(300)).is_err());
    };
    send(Message::Request(Request::new(RequestId::from(1), "initialize".to_owned(), json!({ "capabilities": {} }))));
    let _ = client.receiver.recv().unwrap();
    send(Message::Notification(Notification::new("initialized".to_owned(), json!({}))));
    // The workspace's index is the first work, before any message.
    once();
    // Two messages in a row: the second comes while the server waits to publish the first's
    // diagnostics (D-124), and the pause after both is still one.
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    send(Message::Notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": "" } }),
    )));
    send(Message::Notification(Notification::new(
        "textDocument/didChange".to_owned(),
        json!({ "textDocument": { "uri": uri, "version": 2 }, "contentChanges": [{ "text": "// a\n" }] }),
    )));
    once();
    send(Message::Request(Request::new(RequestId::from(2), "shutdown".to_owned(), json!(null))));
    while !matches!(client.receiver.recv().unwrap(), Message::Response(_)) {}
    send(Message::Notification(Notification::new("exit".to_owned(), json!(null))));
    assert!(thread.join().unwrap().is_ok());
    std::fs::remove_dir_all(root).unwrap();
}

/// Everything the client sent while the server was busy is one burst: a request it cancels in the
/// same burst is answered as cancelled, and a shutdown followed by its exit ends the session. The
/// whole session is queued before the server starts, so the burst does not depend on timing (sent one
/// by one, whether a second message waits when the first is taken is up to the threads, and the
/// coverage gate would miss the loop that takes it now and then).
#[test]
fn serve_takes_what_the_client_sent_meanwhile_as_one_burst() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-burst-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let (server, client) = Connection::memory();
    for message in [
        Message::Request(Request::new(RequestId::from(1), "initialize".to_owned(), json!({ "capabilities": {} }))),
        Message::Notification(Notification::new("initialized".to_owned(), json!({}))),
        Message::Request(Request::new(RequestId::from(2), "workspace/symbol".to_owned(), json!({ "query": "" }))),
        Message::Notification(Notification::new("$/cancelRequest".to_owned(), json!({ "id": 2 }))),
        Message::Request(Request::new(RequestId::from(3), "shutdown".to_owned(), json!(null))),
        Message::Notification(Notification::new("exit".to_owned(), json!(null))),
    ] {
        client.sender.send(message).unwrap();
    }
    let config = json!({ "root": root }).to_string();
    assert!(kirana_lsp::serve(&server, &config, None).is_ok());
    let responses: Vec<Response> = client
        .receiver
        .try_iter()
        .filter_map(|message| match message {
            Message::Response(response) => Some(response),
            _ => None,
        })
        .collect();
    let [initialized, cancelled, shut_down] = responses.as_slice() else {
        panic!("not three responses: {responses:?}");
    };
    assert_eq!(initialized.id, RequestId::from(1));
    assert_eq!(cancelled.id, RequestId::from(2));
    assert_eq!(
        cancelled.response_result.as_ref().map_err(|error| error.message.as_str()),
        Err("cancelled by the client")
    );
    assert_eq!(shut_down.id, RequestId::from(3));
    assert_eq!(shut_down.response_result.as_ref().ok(), Some(&Value::Null));
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn serve_fails_without_initialize_and_on_a_closed_connection() {
    let (server, client) = Connection::memory();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, "{}", None));
    client.sender.send(Message::Notification(Notification::new("exit".to_owned(), json!(null)))).unwrap();
    assert!(thread.join().unwrap().is_err());
    // A session whose client goes away without `shutdown` ends.
    let root = std::env::temp_dir().join(format!("kirana-lsp-gone-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, &config, None));
    client
        .sender
        .send(Message::Request(Request::new(
            RequestId::from(1),
            "initialize".to_owned(),
            json!({ "capabilities": {} }),
        )))
        .unwrap();
    let _ = client.receiver.recv().unwrap();
    client.sender.send(Message::Notification(Notification::new("initialized".to_owned(), json!({})))).unwrap();
    drop(client);
    assert!(thread.join().unwrap().is_ok());
    // Bad configuration fails after initialize.
    let (server, client) = Connection::memory();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, "not json", None));
    client
        .sender
        .send(Message::Request(Request::new(
            RequestId::from(1),
            "initialize".to_owned(),
            json!({ "capabilities": {} }),
        )))
        .unwrap();
    client.sender.send(Message::Notification(Notification::new("initialized".to_owned(), json!({})))).unwrap();
    assert!(thread.join().unwrap().is_err());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn edge_paths_of_hover_colours_and_navigation() {
    let mut f = fixture(json!({}));
    // A member chain that is no token falls through to the site; a key nothing sets shows the site.
    assert!(hover_text(&f.ok("textDocument/hover", f.at("select.child", 0, 8))).contains("`css()`"));
    let unset = hover_text(&f.ok("textDocument/hover", f.at("zIndex: undefined", 0, 2)));
    assert!(unset.contains("display: grid"), "{unset}");
    // Whitespace inside a site is the site; between statements, nothing.
    assert!(hover_text(&f.ok("textDocument/hover", f.at("css({\n  display", 0, 5))).contains("`css()`"));
    assert_eq!(f.ok("textDocument/definition", f.at("return (", 0, 7)), Value::Null);
    assert_eq!(f.ok("textDocument/references", f.at("return (", 0, 7)), Value::Null);
    // A handle's name in an element's `sx` goes to where it is defined, and a symbol query that
    // matches nothing finds nothing.
    let defined = f.ok("textDocument/definition", f.at("sx={[box", 0, 6));
    let line = CARD[..CARD.find("display: \"grid\"").unwrap()].lines().count() - 1;
    assert_eq!(defined.as_array().unwrap().len(), 1, "{defined}");
    assert_eq!(defined[0]["range"]["start"]["line"], line, "{defined}");
    assert_eq!(f.ok("workspace/symbol", json!({ "query": "zzz" })), json!([]));
    // `currentcolor` and a mode token that is not a colour have no swatch.
    let uri = f.uri();
    let colours = f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": uri } }));
    let count = colours.as_array().unwrap().len();
    assert!(count >= 3, "{colours}");
    assert!(
        f.request("textDocument/colorPresentation", json!({ "textDocument": { "uri": "untitled:c" } }))
            .response_result
            .is_err()
    );
    // A file changed on disk without a notification keeps its old spans: nothing out of range.
    std::fs::write(f.card(), "x").unwrap();
    assert_eq!(f.ok("textDocument/documentColor", json!({ "textDocument": { "uri": uri } })), json!([]));
    assert_eq!(f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri } })), json!([]));
    assert_eq!(f.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } })), json!([]));
}

#[test]
fn lenses_count_bridged_values_and_singulars() {
    let mut f = fixture(json!({}));
    let uri = f.uri();
    let lenses = f.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } }));
    let titles: Vec<&str> = lenses.as_array().unwrap().iter().filter_map(|l| l["command"]["title"].as_str()).collect();
    assert!(titles.contains(&"css() · 1 declaration · 1 bridged"), "{titles:?}");
}

/// The lenses a keystroke is followed by count bridged values from the module's own diagnostics:
/// the project-wide check runs once, in the publish after the pause.
#[test]
fn lenses_are_answered_before_the_project_is_checked() {
    let mut f = fixture(json!({}));
    let (connection, client) = Connection::memory();
    let uri = f.uri();
    let open = Message::Notification(Notification::new(
        "textDocument/didOpen".to_owned(),
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": CARD } }),
    ));
    let lenses = Message::Request(Request::new(
        RequestId::from(1),
        "textDocument/codeLens".to_owned(),
        json!({ "textDocument": { "uri": uri } }),
    ));
    assert!(!kirana_lsp::handle_burst(&mut f.server, &connection, vec![open, lenses]).unwrap());
    let Ok(Message::Response(answered)) = client.receiver.try_recv() else { panic!("no lenses") };
    let titles = answered.response_result.unwrap();
    assert!(titles.to_string().contains("css() · 1 declaration · 1 bridged"), "{titles}");
    assert_eq!(kirana_lsp::project_checks(&f.server), 0);
    assert!(!kirana_lsp::handle_messages(&mut f.server, &connection, Vec::new()).unwrap());
    assert_eq!(kirana_lsp::project_checks(&f.server), 1);
    assert!(
        matches!(client.receiver.try_recv(), Ok(Message::Notification(published)) if published.method == "textDocument/publishDiagnostics")
    );
}

#[test]
fn utility_scales_flatten_nested_and_plain_values() {
    let mut f = fixture(json!({}));
    let text = CARD.replace("sx=\"flex p-4", "sx=\"flex size-");
    f.open(&text);
    let uri = f.uri();
    let position = LineIndex::new(&text).position(text.find("size-").unwrap() + 5);
    let result = f.ok("textDocument/completion", json!({ "textDocument": { "uri": uri }, "position": position }));
    let labels: Vec<&str> = result["items"].as_array().unwrap().iter().filter_map(|i| i["label"].as_str()).collect();
    assert!(labels.contains(&"size-a") && labels.contains(&"size-b") && !labels.contains(&"size-c"), "{labels:?}");
    let bg = text.replace("sx=\"flex size-", "sx=\"flex bg-");
    f.open(&bg);
    let position = LineIndex::new(&bg).position(bg.find("bg-").unwrap() + 3);
    let result = f.ok("textDocument/completion", json!({ "textDocument": { "uri": uri }, "position": position }));
    let labels: Vec<&str> = result["items"].as_array().unwrap().iter().filter_map(|i| i["label"].as_str()).collect();
    assert!(labels.contains(&"bg-red-500"), "{labels:?}");
    // A string in an `sx` array after a call.
    let array = CARD.replace("sx={[box, css({ width: w })]}", "sx={[box, css({ width: w }), \"p-\"]}");
    f.open(&array);
    let position = LineIndex::new(&array).position(array.find("\"p-\"").unwrap() + 3);
    let result = f.ok("textDocument/completion", json!({ "textDocument": { "uri": uri }, "position": position }));
    assert!(result["items"].as_array().unwrap().iter().any(|i| i["label"] == "p-4"));
}

#[test]
fn documents_closed_without_a_file_and_project_diagnostics() {
    let mut f = fixture(json!({}));
    // A read of a relation nobody anchors is a project-wide error naming this file.
    let unanchored = CARD.replace("<article sx={card.anchor}>", "<article>");
    let published = f.open(&unanchored);
    let codes: Vec<&str> =
        published[0].params["diagnostics"].as_array().unwrap().iter().filter_map(|d| d["code"].as_str()).collect();
    assert!(codes.contains(&"relation-without-anchor"), "{codes:?}");
    // Closing a document that was never opened, and one whose file is gone.
    let never = path_to_uri(&f.root.join("never.tsx")).as_str().to_owned();
    assert!(
        f.notify("textDocument/didClose", json!({ "textDocument": { "uri": never } }))
            .iter()
            .all(|n| n.params["uri"] != never)
    );
    let ghost = f.root.join("ghost.tsx");
    let ghost_uri = path_to_uri(&ghost).as_str().to_owned();
    f.notify(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": ghost_uri, "languageId": "tsx", "version": 1, "text": "export {}" } }),
    );
    let closed = f.notify("textDocument/didClose", json!({ "textDocument": { "uri": ghost_uri } }));
    assert_eq!(closed.last().unwrap().params["diagnostics"], json!([]));
}

#[test]
fn watched_changes_reach_modules_that_are_not_open() {
    let mut f = fixture(json!({}));
    // The card is indexed but not open: a change on disk recompiles it.
    std::fs::write(f.card(), CARD.replace("width: 5", "width: 6")).unwrap();
    let uri = f.uri();
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": uri, "type": 2 }] }));
    let lenses = f.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } }));
    assert!(lenses.as_array().is_some());
    // Its importer gone, a token change has nothing to recompile.
    std::fs::remove_file(f.card()).unwrap();
    let tokens = path_to_uri(&f.root.join("tokens.ts")).as_str().to_owned();
    f.notify("workspace/didChangeWatchedFiles", json!({ "changes": [{ "uri": tokens, "type": 2 }] }));
}

#[test]
fn conversion_adds_missing_imports_and_skips_anchors() {
    let mut f = fixture(json!({ "commandResults": true }));
    let uri = f.uri();
    let without = CARD.replace("import { color, space } from \"./tokens\"\n", "");
    f.open(&without);
    let at =
        LineIndex::new(&without).range(without.find("flex p-4\" />").unwrap(), without.find("flex p-4\" />").unwrap());
    let actions = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
    );
    let rewrite = actions.as_array().unwrap().iter().find(|a| a["kind"] == "refactor.rewrite").unwrap();
    let edits = rewrite["edit"]["changes"][&uri].as_array().unwrap();
    assert_eq!(edits.len(), 2);
    assert_eq!(edits[1]["newText"], "import { space } from \"./tokens\"\n");
    // With every import present, only the attribute changes.
    f.open(CARD);
    let at = f.range("flex p-4\" />");
    let actions = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
    );
    let rewrite = actions.as_array().unwrap().iter().find(|a| a["kind"] == "refactor.rewrite").unwrap();
    assert_eq!(rewrite["edit"]["changes"][&uri].as_array().unwrap().len(), 1);
    // `group` alone is a relation anchor: no `css()` to write.
    let group = CARD.replace("className=\"flex p-4\"", "className=\"group\"");
    f.open(&group);
    let at = LineIndex::new(&group).range(group.find("group\"").unwrap(), group.find("group\"").unwrap());
    let actions = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
    );
    assert!(actions.as_array().unwrap().iter().all(|a| a["kind"] != "refactor.rewrite"));
    // An empty class string has nothing to convert.
    let empty = CARD.replace("className=\"flex p-4\"", "className=\" \"");
    f.open(&empty);
    let inside = empty.find("className=\" \"").unwrap() + "className=\" ".len();
    let at = LineIndex::new(&empty).range(inside, inside);
    let actions = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": at, "context": { "diagnostics": [] } }),
    );
    assert!(actions.as_array().unwrap().iter().all(|a| a["kind"] != "refactor.rewrite"));
    // A camel-case misspelling gets a camel-case fix.
    let fix = f.ok(
        "textDocument/codeAction",
        json!({ "textDocument": { "uri": uri }, "range": f.range("import"), "context": { "diagnostics": [
            { "range": f.range("backgroundColr: \"red\""), "message": "backgroundColr is not a CSS property", "data": { "code": "KRN1201", "help": ["did you mean `backgroundColor`?"] } },
            { "message": "no range", "data": { "code": "KRN1201" } },
        ] } }),
    );
    assert_eq!(fix[0]["title"], "Change to backgroundColor");
    // A site action without a property under the cursor offers the CSS only.
    let site = f.ok("textDocument/codeAction", json!({ "textDocument": { "uri": uri }, "range": f.range("css({\n  display"), "context": { "diagnostics": [] } }));
    let titles: Vec<&str> = site.as_array().unwrap().iter().filter_map(|a| a["title"].as_str()).collect();
    assert_eq!(titles, ["Kirana: show compiled CSS"]);
}

#[test]
fn serve_ends_when_the_client_stops_listening() {
    let root = std::env::temp_dir().join(format!("kirana-lsp-deaf-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let config = json!({ "root": root }).to_string();
    let start = |config: String| {
        let (server, client) = Connection::memory();
        let thread = std::thread::spawn(move || kirana_lsp::serve(&server, &config, None));
        client
            .sender
            .send(Message::Request(Request::new(
                RequestId::from(1),
                "initialize".to_owned(),
                json!({ "capabilities": {} }),
            )))
            .unwrap();
        let _ = client.receiver.recv().unwrap();
        client.sender.send(Message::Notification(Notification::new("initialized".to_owned(), json!({})))).unwrap();
        (thread, client)
    };
    // A response it cannot send.
    let (thread, Connection { sender, receiver }) = start(config.clone());
    drop(receiver);
    sender
        .send(Message::Request(Request::new(RequestId::from(2), "workspace/symbol".to_owned(), json!({ "query": "" }))))
        .unwrap();
    assert!(thread.join().unwrap().is_err());
    // A notification it cannot send.
    let (thread, Connection { sender, receiver }) = start(config.clone());
    drop(receiver);
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    sender
        .send(Message::Notification(Notification::new(
            "textDocument/didOpen".to_owned(),
            json!({ "textDocument": { "uri": uri, "languageId": "tsx", "version": 1, "text": "" } }),
        )))
        .unwrap();
    assert!(thread.join().unwrap().is_err());
    // Something other than `exit` after `shutdown`.
    let (thread, client) = start(config);
    client.sender.send(Message::Request(Request::new(RequestId::from(3), "shutdown".to_owned(), json!(null)))).unwrap();
    let _ = client.receiver.recv().unwrap();
    client.sender.send(Message::Notification(Notification::new("initialized".to_owned(), json!({})))).unwrap();
    assert!(thread.join().unwrap().is_err());
    std::fs::remove_dir_all(root).unwrap();
}

/// A `nearest()` read in the editor (D-136): its key is a condition, which a hover answers with its
/// rule in the style query; the property's precedence names the read as it is written; and go to
/// definition on it finds the anchors, as on any relation read.
#[test]
fn a_nearest_read_is_hovered_and_followed_as_a_relation_read() {
    let mut f = fixture(json!({}));
    let text = "import { css, relation } from \"@kirana-style/core\"\nconst tone = relation(\"tone\")\nconst box = css({ color: { base: \"red\", [tone.nearest(\":focus\")]: \"blue\" } })\nexport const A = () => <div sx={tone.anchor}><p sx={box} /></div>\n";
    let path = f.root.join("tone.tsx");
    std::fs::write(&path, text).unwrap();
    let uri = path_to_uri(&path).as_str().to_owned();
    f.notify(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
    );
    let at = |needle: &str, delta: usize| json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(text).position(text.find(needle).unwrap() + delta) });
    let key = hover_text(&f.ok("textDocument/hover", at("[tone.nearest", 2)));
    assert!(key.contains("@container style(--kv") && key.contains("color: blue"), "{key}");
    let property = hover_text(&f.ok("textDocument/hover", at("color: {", 2)));
    assert!(property.contains("tone.nearest(:focus)"), "{property}");
    let anchors = f.ok("textDocument/definition", at("tone.nearest", 6));
    assert_eq!(anchors.as_array().unwrap().len(), 1, "{anchors}");
}

/// The labels of a completion answer.
fn completion_labels(value: &Value) -> Vec<String> {
    let items = value.get("items").unwrap_or(value);
    items.as_array().unwrap().iter().map(|item| item["label"].as_str().unwrap().to_owned()).collect()
}

/// A condition compiles only inside a property's value (`unknown-condition` anywhere else): there
/// completion offers `base` and the condition keys, and wherever a string key holds a style (the
/// style itself, a pseudo-element's, a recipe's base and options) the pseudo-elements alone.
#[test]
fn completion_offers_a_condition_only_where_it_compiles() {
    let mut f = fixture(json!({}));
    let text = "import { css, recipe } from \"@kirana-style/core\"\nexport const a = css({ \"\": 1, color: { \"\": 1, \":hover\": { \"\": 1 } }, \"::after\": { \"\": 1 } })\nexport const b = recipe({ base: { \"\": 1 }, variants: { size: { sm: { \"\": 1 } } } })\n";
    let uri = open_file(&mut f, "keys.tsx", text);
    let mut labels = |nth: usize| {
        let offset = text.match_indices("\"\"").nth(nth).unwrap().0 + 1;
        let position = LineIndex::new(text).position(offset);
        completion_labels(
            &f.ok("textDocument/completion", json!({ "textDocument": { "uri": uri }, "position": position })),
        )
    };
    for (nth, place) in [(0, "the style"), (3, "a pseudo-element"), (4, "a recipe's base"), (5, "a variant's option")] {
        let keys = labels(nth);
        assert!(keys.contains(&"::before".to_owned()), "{place}: {keys:?}");
        assert!(keys.iter().all(|label| label.starts_with("::")), "{place}: {keys:?}");
    }
    for (nth, place) in [(1, "a property's value"), (2, "a condition's value")] {
        let keys = labels(nth);
        for wanted in ["base", ":hover", "@media", "[data-…]"] {
            assert!(keys.contains(&wanted.to_owned()), "{place}: {keys:?}");
        }
        assert!(!keys.iter().any(|label| label.starts_with("::")), "{place}: {keys:?}");
    }
}

/// A shorthand compiles to every longhand it sets, those its value does not write at the
/// shorthand's defaults (`background: red` sets `background-image: none` and seven more): a
/// summary reads as the shorthand without them, and a hover names them on one line, not a rule
/// each. A shorthand that writes every longhand, or that Lightning CSS cannot write back as one
/// declaration, keeps its longhands.
#[test]
fn a_shorthand_reads_without_the_longhands_it_leaves_at_its_defaults() {
    let mut f = fixture(json!({}));
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ background: { base: \"red\", \":hover\": \"blue\" }, textDecoration: \"underline\" })\nexport const b = css({ border: \"1px solid red\" })\nexport const A = () => <div sx={a} />\n";
    let uri = open_file(&mut f, "short.tsx", text);
    let at = |needle: &str, delta: usize| position_in(&uri, text, needle, delta);
    let hover = hover_text(&f.ok("textDocument/hover", at("background:", 2)));
    assert!(hover.contains("{ background-color: red }") && hover.contains("{ background-color: #00f }"), "{hover}");
    assert!(!hover.contains("{ background-image: none }"), "{hover}");
    assert!(
        hover.contains(
            "`background: red` leaves 8 longhands at the shorthand's defaults: `background-image: none`, `background-position-x: 0%`"
        ),
        "{hover}"
    );
    let border = hover_text(&f.ok("textDocument/hover", at("border:", 2)));
    assert!(border.contains("{ border-left-color: red }") && !border.contains("defaults"), "{border}");
    let card = hover_text(&f.ok("textDocument/hover", at("sx={a}", 5)));
    assert!(card.contains("| background | `red` |") && !card.contains("| background-image |"), "{card}");
    assert!(card.contains("| `:hover` | background | `#00f` |"), "{card}");
    assert!(card.contains("| text-decoration-line | `underline` |"), "{card}");
    let everything = json!({ "start": { "line": 0, "character": 0 }, "end": { "line": 9, "character": 0 } });
    let hints = f.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri }, "range": everything }));
    let label = label_text(&hints[0]);
    assert!(label.starts_with("background red · ") && !label.contains("background-image"), "{label}");
}

/// "Vary at md" writes the breakpoint as the file can already name it: a name its imports bind to
/// the condition, under any name or through a re-export, or a group holding it under `md`; else the
/// media query in full. A declaration with an error is not offered it.
#[test]
fn vary_writes_an_imported_breakpoint_and_not_on_a_declaration_that_fails() {
    let mut f = fixture(json!({}));
    std::fs::write(
        f.root.join("bp.ts"),
        "import { media } from \"@kirana-style/core\"\nexport const md = media(\"(width >= 48rem)\")\nexport const breakpoint = { md: media(\"(width >= 48rem)\") }\nexport const wide = \"@media (width >= 48rem)\"\nexport const label = \"wide\"\n",
    )
    .unwrap();
    std::fs::write(f.root.join("kit.ts"), "export { md as medium } from \"./bp\"\n").unwrap();
    for (imports, key) in [
        ("import { label } from \"./bp\"", "\"@media (width >= 48rem)\""),
        ("import { label, breakpoint } from \"./bp\"", "[breakpoint.md]"),
        ("import { medium } from \"./kit\"", "[medium]"),
        ("import { wide } from \"./bp\"", "[wide]"),
    ] {
        let text = format!(
            "import {{ css }} from \"@kirana-style/core\"\n{imports}\nexport const a = css({{ gap: \"1rem\", width: 5 }})\n"
        );
        let uri = open_file(&mut f, "vary.tsx", &text);
        let mut actions = |needle: &str| -> Vec<Value> {
            let position = position_in(&uri, &text, needle, 1)["position"].clone();
            let params = json!({
                "textDocument": { "uri": uri },
                "range": { "start": position, "end": position },
                "context": { "diagnostics": [] },
            });
            f.ok("textDocument/codeAction", params).as_array().unwrap().clone()
        };
        let gap = actions("gap:");
        let vary = gap.iter().find(|action| action["title"] == "Kirana: vary gap at md").unwrap();
        assert_eq!(vary["edit"]["changes"][&uri][0]["newText"], format!("{{ base: \"1rem\", {key}: \"1rem\" }}"));
        let width = actions("width:");
        assert!(!width.iter().any(|action| action["title"].as_str().unwrap().starts_with("Kirana: vary")), "{width:?}");
    }
}

/// The references a token has are the chains that name it, read as the compiler reads them:
/// through an import that binds its group under any name or through a re-export, and in its own
/// file as its identity; never a comment, a string, a local of the same name, or a generated file.
/// They are searched in the files whose compile read the token's and the open ones, and the
/// declaration comes with them when asked for.
#[test]
fn references_are_the_chains_that_name_the_token() {
    let mut f = fixture(json!({}));
    std::fs::write(f.root.join("kit.ts"), "export { space as gap } from \"./tokens\"\n").unwrap();
    let user = "import { css } from \"@kirana-style/core\"\nimport { gap } from \"./kit\"\n// gap[4] in a comment\nexport const a = css({ padding: gap[4], margin: \"gap[4]\" })\nconst space = { 4: 1 }\nexport const n = [space[4], `${gap[4]} gap[4]`]\n";
    let uri = open_file(&mut f, "user.tsx", user);
    std::fs::create_dir_all(f.root.join("src/generated")).unwrap();
    let generated = "import { css } from \"@kirana-style/core\"\nimport { space } from \"../../tokens\"\nexport const g = css({ gap: space[4] })\n";
    open_file(&mut f, "src/generated/uses.gen.ts", generated);
    // A use outside a style is read by no compile: found in an open document, and in a file on the
    // disk that has no style and was never opened.
    let plain = "import { gap } from \"./kit\"\nexport const p = gap[4]\n";
    open_file(&mut f, "plain.ts", plain);
    let late = "import { gap } from \"./kit\"\nexport const l = gap[4]\n";
    std::fs::write(f.root.join("late.ts"), late).unwrap();
    // Another package's token of the same identity, and the file that reads it, are another token's.
    std::fs::create_dir_all(f.root.join("other")).unwrap();
    let scale = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 4: \"2rem\" })\n";
    open_file(&mut f, "other/scale.ts", scale);
    let wide = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./scale\"\nexport const w = css({ gap: space[4] })\n";
    let wide_uri = open_file(&mut f, "other/wide.tsx", wide);
    let found = |f: &mut Fixture, uri: &str, text: &str, needle: &str, context: Value| -> Vec<(String, u32, u32)> {
        let mut params = position_in(uri, text, needle, 1);
        params["context"] = context;
        let found = f.ok("textDocument/references", params);
        let mut places: Vec<(String, u32, u32)> = found
            .as_array()
            .unwrap()
            .iter()
            .map(|place| {
                let file = place["uri"].as_str().unwrap().rsplit('/').next().unwrap().to_owned();
                let start = &place["range"]["start"];
                (file, start["line"].as_u64().unwrap() as u32, start["character"].as_u64().unwrap() as u32)
            })
            .collect();
        places.sort();
        places
    };
    let place = |file: &str, text: &str, needle: &str| {
        let position = LineIndex::new(text).position(text.find(needle).unwrap());
        (file.to_owned(), position.line, position.character)
    };
    let uses = vec![
        place("card.tsx", CARD, "space[4]"),
        place("late.ts", late, "gap[4]"),
        place("plain.ts", plain, "gap[4]"),
        place("user.tsx", user, "gap[4], margin"),
        place("user.tsx", user, "gap[4]} gap"),
    ];
    assert_eq!(found(&mut f, &uri, user, "gap[4], margin", json!({ "includeDeclaration": false })), uses);
    let mut with = uses.clone();
    with.push(place("tokens.ts", TOKENS, "4: \"1rem\""));
    with.sort();
    assert_eq!(found(&mut f, &uri, user, "gap[4], margin", json!({ "includeDeclaration": true })), with);
    assert_eq!(found(&mut f, &wide_uri, wide, "space[4]", json!({})), [place("wide.tsx", wide, "space[4]")]);
    // From a file the session has not compiled, the same places; and without a file that is gone
    // from the disk.
    let late_uri = path_to_uri(&f.root.join("late.ts")).as_str().to_owned();
    assert_eq!(found(&mut f, &late_uri, late, "gap[4]", json!({})), uses);
    std::fs::remove_file(f.card()).unwrap();
    assert_eq!(found(&mut f, &uri, user, "gap[4], margin", json!({})), uses[1..]);
    // A token's own file reads it under its identity.
    let sizes = "import { defineTokens } from \"@kirana-style/core\"\nexport const size = defineTokens(\"size\", { 4: \"1rem\" })\nexport const twice = `calc(${size[4]} * 2)`\n";
    open_file(&mut f, "sizes.ts", sizes);
    let reader = "import { css } from \"@kirana-style/core\"\nimport { size } from \"./sizes\"\nexport const r = css({ width: size[4] })\n";
    let reader_uri = open_file(&mut f, "reader.tsx", reader);
    let sized = found(&mut f, &reader_uri, reader, "size[4]", json!({}));
    assert_eq!(sized, [place("reader.tsx", reader, "size[4]"), place("sizes.ts", sizes, "size[4]")]);
}
