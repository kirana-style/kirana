//! Quick fixes (KRN-DX-007): every diagnostic whose help reads "did you mean `name`?" offers the
//! name, written over the misspelt word in its range and nowhere else. Each code's fix is pinned to
//! the exact text it replaces, since a wrong edit is worse than none. A fix is the server's for the
//! text as it is now, whatever `data` the client sends back with the diagnostic.

use std::path::PathBuf;

use kirana_lsp::Server;
use kirana_lsp::text::{LineIndex, path_to_uri};
use lsp_server::{Notification, Request, RequestId};
use serde_json::{Value, json};

const STYLES: &str = r##"import { css, defineTheme, defineTokens, mode, recipe, relation } from "@kirana-style/core"
export const theme = defineTokens("theme", { primary: "blue", surface: "white" }, { variable: true })
export const dark = defineTheme(theme, { primray: "navy" })
export const names = css({
  justifyContnet: "center",
  "justify-contnet": "center",
  color: theme.primray,
  "::befor": { content: "''" },
  borderTopColor: { ":focus-visble": "blue", hover: "green" },
  outlineColor: { "@meda (width >= 40rem)": "red", "focus": "blue" },
})
const palette: Record<string, string> = { accent: "teal" }
export const read = css({ color: palette.accnet, backgroundColor: palette["accnet"] })
const card = relation("card")
export const members = css({ positionAnchor: card.nmae })
export const scheme = recipe({ variants: { scheme: { dark: mode.drak, light: mode.light } } })
export const keywords = css({
  display: "flx",
  border: "1px soild red",
  flexDirection: "columns",
})
export const button = recipe({
  slots: ["root", "label"],
  base: { root: { display: "flex" }, lable: { color: "red" } },
  variants: { tone: { primary: { root: { color: "white" } }, ghost: {} } },
  defaultVariants: { tone: "primay" },
})
export function View() {
  return [button({ tone: "ghots" }), button({ tnoe: "primary" }), <p sx="flx hovr:p-4 pp-4" />]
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

fn fixture() -> Fixture {
    let root = std::env::temp_dir().join(format!(
        "kirana-fixes-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    let config = json!({
        "root": root,
        "utilities": {
            "utilities": {
                "flex": [{ "static": { "display": "flex" } }],
                "p": [{ "properties": ["padding"], "values": { "4": "1rem" } }],
            },
            "variants": { "hover": ":hover" },
        },
    });
    let server = Server::start(&config.to_string(), &json!({})).unwrap();
    Fixture { root, server }
}

impl Fixture {
    /// Opens `text` as `name` and returns the diagnostics published for it.
    fn open(&mut self, name: &str, text: &str) -> Vec<Value> {
        let uri = path_to_uri(&self.root.join(name)).as_str().to_owned();
        let published = self.server.notification(Notification::new(
            "textDocument/didOpen".to_owned(),
            json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
        ));
        let mine = published.into_iter().find(|n| n.params["uri"] == json!(uri)).expect("published");
        mine.params["diagnostics"].as_array().cloned().unwrap_or_default()
    }

    fn actions(&mut self, name: &str, diagnostic: &Value) -> Vec<Value> {
        let uri = path_to_uri(&self.root.join(name)).as_str().to_owned();
        let params = json!({
            "textDocument": { "uri": uri },
            // A made-up diagnostic without a range is asked about at the start of the file.
            "range": diagnostic.get("range").unwrap_or(&json!({ "start": { "line": 0, "character": 0 }, "end": { "line": 0, "character": 0 } })),
            "context": { "diagnostics": [diagnostic] },
        });
        let response =
            self.server.request(&Request::new(RequestId::from(1), "textDocument/codeAction".to_owned(), params));
        response.response_result.unwrap().as_array().cloned().unwrap_or_default()
    }
}

/// Each quick fix as `(code, the text it replaces, its new text, preferred)`.
fn fixes(f: &mut Fixture, name: &str, text: &str, diagnostics: &[Value]) -> Vec<(String, String, String, bool)> {
    let index = LineIndex::new(text);
    let uri = path_to_uri(&f.root.join(name)).as_str().to_owned();
    let mut out = Vec::new();
    for diagnostic in diagnostics {
        for action in f.actions(name, diagnostic).into_iter().filter(|action| action["kind"] == "quickfix") {
            let edits = action["edit"]["changes"][&uri].as_array().unwrap();
            assert_eq!(edits.len(), 1, "{action}");
            let range: lsp_types::Range = serde_json::from_value(edits[0]["range"].clone()).unwrap();
            let replaced = &text[index.offset(range.start)..index.offset(range.end)];
            let code = diagnostic["code"].as_str().unwrap().to_owned();
            assert_eq!(
                action["title"],
                format!("Change to {}", edits[0]["newText"].as_str().unwrap().trim_matches('"'))
            );
            out.push((
                code,
                replaced.to_owned(),
                edits[0]["newText"].as_str().unwrap().to_owned(),
                action["isPreferred"] == true,
            ));
        }
    }
    out.sort();
    out
}

#[test]
fn every_did_you_mean_replaces_exactly_the_misspelt_word() {
    let mut f = fixture();
    let diagnostics = f.open("styles.tsx", STYLES);
    let found = fixes(&mut f, "styles.tsx", STYLES, &diagnostics);
    let expected: Vec<(String, String, String, bool)> = [
        ("invalid-value", "columns", "column"),
        // `palette.accnet` and `palette["accnet"]`: the key, not the object.
        ("missing-key", "accnet", "accent"),
        ("missing-key", "accnet", "accent"),
        // A member a relation or `mode` lacks: the nearest it has.
        ("missing-key", "drak", "dark"),
        ("missing-key", "nmae", "name"),
        ("unknown-condition", "::befor", "::before"),
        ("unknown-condition", ":focus-visble", ":focus-visible"),
        ("unknown-condition", "@meda", "@media"),
        // A quoted key keeps its quotes.
        ("unknown-condition", "focus", ":focus"),
        // An unquoted key becomes a quoted one: `hover:` is `":hover":`.
        ("unknown-condition", "hover", "\":hover\""),
        ("unknown-keyword", "flx", "flex"),
        ("unknown-keyword", "soild", "solid"),
        ("unknown-property", "justify-contnet", "justify-content"),
        ("unknown-property", "justifyContnet", "justifyContent"),
        ("unknown-slot", "lable", "label"),
        // In `defineTheme(…)` and in `theme.primray`.
        ("unknown-token", "primray", "primary"),
        ("unknown-token", "primray", "primary"),
        ("unknown-utility", "flx", "flex"),
        ("unknown-utility-variant", "hovr", "hover"),
        ("unknown-variant", "ghots", "ghost"),
        ("unknown-variant", "primay", "primary"),
        ("unknown-variant", "tnoe", "tone"),
    ]
    .into_iter()
    .map(|(code, old, new)| (code.to_owned(), old.to_owned(), new.to_owned(), true))
    .collect();
    assert_eq!(found, expected);
    // `pp-4` is not one edit from `p`, the utility its help names: nothing is offered for it.
    let utility = diagnostics.iter().find(|d| d["message"].as_str().unwrap().contains("`pp-4`")).unwrap();
    assert!(utility["message"].as_str().unwrap().contains("did you mean `p`?"), "{utility}");
    assert!(f.actions("styles.tsx", utility).iter().all(|action| action["kind"] != "quickfix"));
}

#[test]
fn no_fix_where_the_word_is_not_written_once_or_cannot_be_written_safely() {
    let mut f = fixture();
    // `lable` twice in the recipe the diagnostics span; `"lable"` quoted once; `hover` as an unquoted
    // key of a component, where the quotes it would need depend on the template.
    let twice = r#"import { recipe } from "@kirana-style/core"
export const two = recipe({
  slots: ["root", "label"],
  base: { root: {}, lable: { color: "red" } },
  variants: { tone: { ghost: { lable: {} } } },
})
export const one = recipe({ slots: ["root", "label"], base: { root: {}, "lable": {} } })
"#;
    let diagnostics = f.open("twice.tsx", twice);
    let found = fixes(&mut f, "twice.tsx", twice, &diagnostics);
    assert_eq!(found, [("unknown-slot".to_owned(), "lable".to_owned(), "label".to_owned(), true)]);
    let vue = "<script setup lang=\"ts\">\nimport { css } from \"@kirana-style/core\"\nconst a = css({ color: { hover: \"red\", \":hovr\": \"blue\" } })\n</script>\n";
    let diagnostics = f.open("Card.vue", vue);
    let found = fixes(&mut f, "Card.vue", vue, &diagnostics);
    assert_eq!(found, [("unknown-condition".to_owned(), ":hovr".to_owned(), ":hover".to_owned(), true)]);
    // Diagnostics the server does not have get no fix, whatever help they carry: a code it did not
    // report there, a range that ends before it starts, a range that is not the diagnostic's, none.
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ colr: \"red\" })\n";
    let published = f.open("made.tsx", text);
    assert_eq!(published[0]["range"], at(text, "colr: \"red\""), "{published:?}");
    let start = text.find("colr").unwrap();
    let backwards =
        json!({ "start": LineIndex::new(text).position(start + 4), "end": LineIndex::new(text).position(start) });
    let help = json!({ "help": ["did you mean `color`?"] });
    let made = [
        json!({ "range": at(text, "colr: \"red\""), "message": "colr is not a CSS property", "code": "x", "data": help }),
        json!({ "range": at(text, "colr: \"red\""), "message": "colr is not a CSS property", "code": "unknown-property", "data": { "code": "KRN1203" } }),
        json!({ "range": backwards, "message": "colr is not a CSS property", "code": "unknown-property", "data": help }),
        json!({ "range": at(text, "colr"), "message": "colr is not a CSS property", "code": "unknown-property", "data": help }),
        json!({ "message": "colr", "code": "unknown-property", "data": help }),
    ];
    assert!(fixes(&mut f, "made.tsx", text, &made).is_empty());
    // A unitless length written as a variable: its value is not in the range to quote.
    let variable =
        "import { css } from \"@kirana-style/core\"\nconst five = 5\nexport const a = css({ width: five })\n";
    let published = f.open("variable.tsx", variable);
    assert_eq!(published[0]["code"], "unitless-length", "{published:?}");
    assert_eq!(published[0]["range"], at(variable, "width: five"));
    let actions = f.actions("variable.tsx", &published[0]);
    assert!(actions.iter().all(|action| action["kind"] != "quickfix"), "{actions:?}");
}

/// The range of `needle` in `text`.
fn at(text: &str, needle: &str) -> Value {
    let start = text.find(needle).unwrap_or_else(|| panic!("{needle}"));
    json!(LineIndex::new(text).range(start, start + needle.len()))
}

/// Each quick fix's title and the text it replaces, for a code action asked with `diagnostics`.
fn offered(f: &mut Fixture, name: &str, text: &str, diagnostics: &[Value]) -> Vec<(String, String)> {
    let uri = path_to_uri(&f.root.join(name)).as_str().to_owned();
    let index = LineIndex::new(text);
    let params = json!({
        "textDocument": { "uri": uri },
        "range": at(text, "export"),
        "context": { "diagnostics": diagnostics },
    });
    let response = f.server.request(&Request::new(RequestId::from(1), "textDocument/codeAction".to_owned(), params));
    let actions = response.response_result.unwrap();
    actions
        .as_array()
        .unwrap()
        .iter()
        .filter(|action| action["kind"] == "quickfix")
        .map(|action| {
            let edit = &action["edit"]["changes"][&uri][0];
            let range: lsp_types::Range = serde_json::from_value(edit["range"].clone()).unwrap();
            let replaced = &text[index.offset(range.start)..index.offset(range.end)];
            (action["title"].as_str().unwrap().to_owned(), replaced.to_owned())
        })
        .collect()
}

/// The published diagnostic with its `data` replaced (`Some`) or removed (`None`).
fn sent_back(published: &Value, data: Option<Value>) -> Value {
    let mut diagnostic = published.clone();
    let fields = diagnostic.as_object_mut().unwrap();
    match data {
        Some(data) => fields.insert("data".to_owned(), data),
        None => fields.remove("data"),
    };
    diagnostic
}

#[test]
fn a_fix_does_not_depend_on_the_data_a_client_sends_back() {
    let mut f = fixture();
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ colr: \"red\", width: 5, bakground: \"x\" })\n";
    let published = f.open("data.tsx", text);
    let find = |needle: &str| published.iter().find(|d| d["message"].as_str().unwrap().contains(needle)).unwrap();
    let (colr, width, bakground) = (find("colr"), find("width"), find("bakground"));
    let color = vec![("Change to color".to_owned(), "colr".to_owned())];
    let unit = vec![("Write \"5px\"".to_owned(), "5".to_owned())];
    // The published diagnostic whole, with its code alone in `data`, and with no `data`.
    let sent = [colr.clone(), sent_back(colr, Some(json!({ "code": "KRN1201" }))), sent_back(colr, None)];
    for sent in sent.iter().chain([&sent_back(colr, Some(json!({})))]) {
        assert_eq!(offered(&mut f, "data.tsx", text, std::slice::from_ref(sent)), color, "{sent}");
    }
    // The unit fix the same.
    for sent in [width.clone(), sent_back(width, Some(json!({ "code": "KRN1203" }))), sent_back(width, None)] {
        assert_eq!(offered(&mut f, "data.tsx", text, &[sent]), unit);
    }
    // A diagnostic with nothing but its range is the server's at that range.
    let bare = json!({ "range": colr["range"] });
    assert_eq!(offered(&mut f, "data.tsx", text, &[bare]), color);
    // Two misspelt names on one line: each fix replaces its own word.
    let both = [sent_back(colr, None), sent_back(bakground, Some(json!({ "code": "KRN1201" })))];
    assert_eq!(
        offered(&mut f, "data.tsx", text, &both),
        [color[0].clone(), ("Change to background".to_owned(), "bakground".to_owned())]
    );
    // The server's help wins over a client's: `cols` is one edit from `colr` too, but not what the
    // compiler meant.
    let cols = sent_back(colr, Some(json!({ "code": "KRN1201", "help": ["did you mean `cols`?"] })));
    assert_eq!(offered(&mut f, "data.tsx", text, &[cols]), color);
    // A diagnostic the server never published gets nothing, with or without help.
    let never = json!({
        "range": at(text, "red"),
        "message": "red is not a CSS property",
        "code": "unknown-property",
        "data": { "code": "KRN1201", "help": ["did you mean `rem`?"] },
    });
    assert!(offered(&mut f, "data.tsx", text, &[never.clone(), sent_back(&never, None)]).is_empty());
    // After an edit, a diagnostic published for the earlier text is matched against the new one: its
    // range now holds `color: colr`, a variable, which no fix touches.
    let uri = path_to_uri(&f.root.join("data.tsx")).as_str().to_owned();
    let edited =
        "import { css } from \"@kirana-style/core\"; const colr = \"red\"\nexport const a = css({ color: colr })\n";
    f.server.notification(Notification::new(
        "textDocument/didChange".to_owned(),
        json!({ "textDocument": { "uri": uri, "version": 2 }, "contentChanges": [{ "text": edited }] }),
    ));
    assert_eq!(&edited[edited.find("color").unwrap()..][..11], "color: colr");
    assert!(offered(&mut f, "data.tsx", edited, &[colr.clone(), sent_back(colr, None)]).is_empty());
    // Where the range now holds another misspelt name, the fix is the new name's.
    let renamed = text.replace("colr: \"red\"", "cloor: \"re\"");
    f.server.notification(Notification::new(
        "textDocument/didChange".to_owned(),
        json!({ "textDocument": { "uri": uri, "version": 3 }, "contentChanges": [{ "text": renamed }] }),
    ));
    assert_eq!(
        offered(&mut f, "data.tsx", &renamed, std::slice::from_ref(colr)),
        [("Change to color".to_owned(), "cloor".to_owned())]
    );
    // A closed document has no diagnostics, so no fixes.
    f.server
        .notification(Notification::new("textDocument/didClose".to_owned(), json!({ "textDocument": { "uri": uri } })));
    std::fs::write(f.root.join("data.tsx"), text).unwrap();
    assert!(offered(&mut f, "data.tsx", text, std::slice::from_ref(colr)).is_empty());
}

#[test]
fn every_name_a_help_offers_is_a_fix_of_its_own() {
    let root = std::env::temp_dir().join(format!(
        "kirana-fixes-two-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    let config = json!({
        "root": root,
        "utilities": {
            "utilities": { "flex": [{ "static": { "display": "flex" } }], "flux": [{ "static": { "display": "block" } }] },
        },
    });
    let server = Server::start(&config.to_string(), &json!({})).unwrap();
    let mut f = Fixture { root, server };
    let text = "export const View = () => <p sx=\"flx\" />\n";
    let published = f.open("two.tsx", text);
    assert!(published[0]["message"].as_str().unwrap().contains("did you mean `flex`, `flux`?"), "{published:?}");
    // Two names, each one edit from the misspelt word: one fix each, neither preferred, without `data`.
    let found = fixes(&mut f, "two.tsx", text, &[sent_back(&published[0], None)]);
    assert_eq!(
        found,
        [
            ("unknown-utility".to_owned(), "flx".to_owned(), "flex".to_owned(), false),
            ("unknown-utility".to_owned(), "flx".to_owned(), "flux".to_owned(), false)
        ]
    );
}
