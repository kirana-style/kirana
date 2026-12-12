//! Quick fixes (KRN-DX-007): every diagnostic whose help reads "did you mean `name`?" offers the
//! name, written over the misspelt word in its range and nowhere else. Each code's fix is pinned to
//! the exact text it replaces, since a wrong edit is worse than none.

use std::path::PathBuf;

use kirana_lsp::Server;
use kirana_lsp::text::{LineIndex, path_to_uri};
use lsp_server::{Notification, Request, RequestId};
use serde_json::{Value, json};

const STYLES: &str = r##"import { css, defineTheme, defineTokens, recipe } from "@kirana-style/core"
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
    // Diagnostics a client made up: a help of another shape, a range that ends before it starts,
    // none at all, a name with a stray backtick, and no message.
    let text = "import { css } from \"@kirana-style/core\"\nexport const a = css({ colr: \"red\" })\n";
    f.open("made.tsx", text);
    let at = |needle: &str| {
        let start = text.find(needle).unwrap();
        json!(LineIndex::new(text).range(start, start + needle.len()))
    };
    let start = text.find("colr").unwrap();
    let backwards =
        json!({ "start": LineIndex::new(text).position(start + 4), "end": LineIndex::new(text).position(start) });
    let made = [
        json!({ "range": at("colr: \"red\""), "message": "colr is not a CSS property", "code": "x", "data": { "help": ["write `color` instead"] } }),
        json!({ "range": backwards, "message": "colr is not a CSS property", "code": "x", "data": { "help": ["did you mean `color`?"] } }),
        json!({ "range": at("colr: \"red\""), "message": "colr is not a CSS property", "code": "x" }),
        json!({ "range": at("colr: \"red\""), "message": "colr is not a CSS property", "code": "x", "data": { "help": ["did you mean `co`lor`?", "did you mean ``?", "did you mean `color`, nothing?"] } }),
        json!({ "range": at("colr: \"red\""), "code": "x", "data": { "help": ["did you mean `color`?"] } }),
        json!({ "message": "colr", "code": "x", "data": { "help": ["did you mean `color`?"] } }),
    ];
    assert!(fixes(&mut f, "made.tsx", text, &made).is_empty());
    // Two names, each one edit from a word the message names: one fix each, neither preferred.
    let both = json!({
        "range": at("colr: \"red\""),
        "message": "colr is not a CSS property",
        "code": "x",
        "data": { "help": ["did you mean `color`, `cols`?"] },
    });
    // A dotted name's segment is a word of its own.
    let dotted = json!({
        "range": at("colr: \"red\""),
        "message": "`names.colr` is not a CSS property",
        "code": "x",
        "data": { "help": ["did you mean `color`?"] },
    });
    assert_eq!(
        fixes(&mut f, "made.tsx", text, &[dotted]),
        [("x".to_owned(), "colr".to_owned(), "color".to_owned(), true)]
    );
    let found = fixes(&mut f, "made.tsx", text, &[both]);
    assert_eq!(
        found,
        [
            ("x".to_owned(), "colr".to_owned(), "color".to_owned(), false),
            ("x".to_owned(), "colr".to_owned(), "cols".to_owned(), false)
        ]
    );
}
