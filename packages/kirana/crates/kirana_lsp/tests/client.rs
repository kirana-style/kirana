//! What the server asks of its client and what it leaves to it (KRN-DX-001, KRN-DX-004,
//! KRN-DX-007): the files to watch, the hints and lenses to ask for again when an option changes, a
//! message when the configuration changes and the client restarts nothing, and the commands whose
//! result only a client that shows it is offered.

use std::path::PathBuf;

use kirana_lsp::text::{LineIndex, path_to_uri};
use kirana_lsp::{OPTIONS, RESTART, Server, handle_messages};
use lsp_server::{Connection, Message, Notification, Request, RequestId};
use serde_json::{Value, json};

const CARD: &str = r##"import { css } from "@kirana-style/core"
export const card = css({ display: "grid", padding: "1rem" })
export function Card() {
  return <article sx={card} />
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

fn fixture(params: Value) -> Fixture {
    fixture_with(&[], params)
}

/// A project with `files` beside the card, indexed when the server starts.
fn fixture_with(files: &[(&str, &str)], params: Value) -> Fixture {
    let root = std::env::temp_dir().join(format!(
        "kirana-client-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    std::fs::write(root.join("card.tsx"), CARD).unwrap();
    for (name, text) in files {
        std::fs::write(root.join(name), text).unwrap();
    }
    let server = Server::start(&json!({ "root": root }).to_string(), &params).unwrap();
    Fixture { root, server }
}

impl Fixture {
    fn uri(&self) -> String {
        path_to_uri(&self.root.join("card.tsx")).as_str().to_owned()
    }

    fn ok(&mut self, method: &str, params: Value) -> Value {
        let response = self.server.request(&Request::new(RequestId::from(1), method.to_owned(), params));
        response.response_result.unwrap_or_else(|error| panic!("{method}: {error:?}"))
    }

    fn hints(&mut self) -> Value {
        let uri = self.uri();
        self.ok("textDocument/inlayHint", json!({ "textDocument": { "uri": uri } }))
    }

    fn lenses(&mut self) -> Value {
        let uri = self.uri();
        self.ok("textDocument/codeLens", json!({ "textDocument": { "uri": uri } }))
    }

    /// Handles one notification over a connection, as `serve` does, and returns what reached the
    /// client.
    fn send(&mut self, method: &str, params: Value) -> Vec<Message> {
        let (connection, client) = Connection::memory();
        let message = Message::Notification(Notification::new(method.to_owned(), params));
        assert!(!kirana_lsp::handle_messages(&mut self.server, &connection, vec![message]).unwrap());
        client.receiver.try_iter().collect()
    }
}

/// An inlay hint's label: its parts' text joined.
fn label(hint: &Value) -> String {
    hint["label"].as_array().map_or_else(
        || hint["label"].as_str().unwrap_or_default().to_owned(),
        |parts| parts.iter().filter_map(|part| part["value"].as_str()).collect(),
    )
}

fn requests(messages: &[Message]) -> Vec<String> {
    messages
        .iter()
        .filter_map(|message| match message {
            Message::Request(request) => Some(request.method.clone()),
            _ => None,
        })
        .collect()
}

fn notifications(messages: &[Message]) -> Vec<&Notification> {
    messages
        .iter()
        .filter_map(|message| match message {
            Message::Notification(notification) => Some(notification),
            _ => None,
        })
        .collect()
}

#[test]
fn the_server_asks_a_client_that_can_to_watch_what_it_reads() {
    let globs = kirana_lsp::watched_globs();
    assert_eq!(
        globs,
        [
            "**/*.{ts,tsx,js,jsx,mts,mjs,vue,svelte,astro,html}",
            "**/kirana.config.*",
            "**/package.json",
            "**/tsconfig*.json"
        ]
    );
    // Over a connection, the registration follows `initialized`, before anything else is sent.
    let root = std::env::temp_dir().join(format!("kirana-client-serve-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, &config, None));
    let send = |message: Message| client.sender.send(message).unwrap();
    let capabilities = json!({ "workspace": { "didChangeWatchedFiles": { "dynamicRegistration": true } } });
    send(Message::Request(Request::new(
        RequestId::from(1),
        "initialize".to_owned(),
        json!({ "capabilities": capabilities.clone() }),
    )));
    let Message::Response(_) = client.receiver.recv().unwrap() else { panic!("initialize") };
    send(Message::Notification(Notification::new("initialized".to_owned(), json!({}))));
    let Message::Request(register) = client.receiver.recv().unwrap() else { panic!("a registration") };
    assert_eq!(register.method, "client/registerCapability");
    let registration = &register.params["registrations"][0];
    assert_eq!(registration["method"], "workspace/didChangeWatchedFiles");
    let watched: Vec<&str> = registration["registerOptions"]["watchers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|watcher| watcher["globPattern"].as_str().unwrap())
        .collect();
    assert_eq!(watched, globs);
    // The client's answer is taken and ignored.
    send(Message::Response(lsp_server::Response::new_ok(register.id, Value::Null)));
    send(Message::Request(Request::new(RequestId::from(2), "shutdown".to_owned(), Value::Null)));
    let Message::Response(_) = client.receiver.recv().unwrap() else { panic!("shutdown") };
    send(Message::Notification(Notification::new("exit".to_owned(), Value::Null)));
    assert!(thread.join().unwrap().is_ok());
    // A client that stops listening once initialized ends the session.
    let (server, client) = Connection::memory();
    let config = json!({ "root": root }).to_string();
    let thread = std::thread::spawn(move || kirana_lsp::serve(&server, &config, None));
    let Connection { sender, receiver } = client;
    sender
        .send(Message::Request(Request::new(
            RequestId::from(1),
            "initialize".to_owned(),
            json!({ "capabilities": capabilities }),
        )))
        .unwrap();
    let Message::Response(_) = receiver.recv().unwrap() else { panic!("initialize") };
    drop(receiver);
    sender.send(Message::Notification(Notification::new("initialized".to_owned(), json!({})))).unwrap();
    assert!(thread.join().unwrap().is_err());
    std::fs::remove_dir_all(root).unwrap();
    // A client that cannot register watchers is not asked.
    let mut f = fixture(json!({ "capabilities": {} }));
    assert!(f.server.watch_request().is_none());
}

/// Converting Tailwind classes in a project without a utility grammar changes nothing, so the person
/// is shown what the project needs, in any editor: after the command's answer, and for that command
/// alone. A project with one is converted and told nothing.
#[test]
fn converting_without_a_grammar_shows_what_to_set_up() {
    let root = std::env::temp_dir().join(format!("kirana-client-hint-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.tsx"), "export const A = () => <p className=\"mt-2\" />\n").unwrap();
    let uri = path_to_uri(&root.join("a.tsx")).as_str().to_owned();
    let run = |config: Value, command: &str| {
        let (connection, client) = Connection::memory();
        let mut server = Server::start(&config.to_string(), &json!({})).unwrap();
        let params = json!({ "command": command, "arguments": [uri, 38] });
        let request = Request::new(RequestId::from(1), "workspace/executeCommand".to_owned(), params);
        assert!(!handle_messages(&mut server, &connection, vec![Message::Request(request)]).unwrap());
        drop(connection);
        client.receiver.iter().collect::<Vec<_>>()
    };
    let sent = run(json!({ "root": root }), "kirana.convertTailwind");
    let [Message::Response(answer), Message::Notification(shown)] = sent.as_slice() else { panic!("{sent:?}") };
    assert_eq!(answer.response_result.as_ref().unwrap(), &Value::Null);
    assert_eq!(shown.method, "window/showMessage");
    assert_eq!(shown.params["type"], 3);
    let message = shown.params["message"].as_str().unwrap();
    assert!(message.starts_with("Kirana: converting Tailwind classes needs a utility grammar: install"), "{message}");
    assert!(message.contains("import scales from \"@kirana-style/preset-scales/preset\""), "{message}");
    assert_eq!(run(json!({ "root": root }), "kirana.showCompiledCss").len(), 1);
    let grammar = json!({ "scales": {}, "utilities": {}, "variants": {} });
    assert_eq!(run(json!({ "root": root, "utilities": grammar }), "kirana.convertTailwind").len(), 1);
    // A client that has gone away ends the session at the message.
    let (connection, client) = Connection::memory();
    let mut server = Server::start(&json!({ "root": root }).to_string(), &json!({})).unwrap();
    drop(client);
    let params = json!({ "command": "kirana.convertTailwind", "arguments": [uri, 38] });
    let request = Request::new(RequestId::from(1), "workspace/executeCommand".to_owned(), params);
    assert!(handle_messages(&mut server, &connection, vec![Message::Request(request)]).is_err());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn an_option_changes_without_a_restart_and_the_client_asks_again() {
    let capabilities = json!({ "workspace": {
        "inlayHint": { "refreshSupport": true },
        "codeLens": { "refreshSupport": true },
    } });
    let mut f = fixture(json!({ "capabilities": capabilities }));
    let uri = f.uri();
    f.send(
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": CARD } }),
    );
    assert_eq!(f.hints().as_array().unwrap().len(), 1);
    assert_eq!(f.lenses().as_array().unwrap().len(), 2, "the counts and \"used by\"");
    // The summary and the lenses off: the client is asked for both again, and gets none.
    let sent = f.send(OPTIONS, json!({ "summary": false, "codeLens": false }));
    assert_eq!(requests(&sent), ["workspace/inlayHint/refresh", "workspace/codeLens/refresh"]);
    assert!(notifications(&sent).is_empty(), "nothing to publish");
    assert_eq!(f.hints(), json!([]));
    assert_eq!(f.lenses(), json!([]));
    // Back on, cut short, in other pixels: a key that is missing keeps its value.
    f.send(OPTIONS, json!({ "summary": true, "summaryLength": 8, "rootFontSize": 10, "images": true }));
    let text = label(&f.hints()[0]);
    assert!(text.contains('+'), "cut at 8: {text}");
    assert_eq!(f.lenses(), json!([]), "codeLens stays off");
    let at = CARD.find("sx={card}").unwrap() + 2;
    let hover = f.ok(
        "textDocument/hover",
        json!({ "textDocument": { "uri": uri }, "position": LineIndex::new(CARD).position(at) }),
    );
    let hover = hover["contents"]["value"].as_str().unwrap();
    assert!(hover.contains("10px") && hover.contains("data:image/svg+xml"), "{hover}");
    // No limit, and values of the wrong type, which change nothing.
    f.send(OPTIONS, json!({ "summaryLength": 0, "rootFontSize": -1, "summary": "yes", "theme": "dark" }));
    let text = label(&f.hints()[0]);
    assert!(!text.contains('+'), "{text}");
    // A client that has gone away cannot be asked.
    let (connection, client) = Connection::memory();
    drop(client);
    let options = Message::Notification(Notification::new(OPTIONS.to_owned(), json!({})));
    assert!(kirana_lsp::handle_messages(&mut f.server, &connection, vec![options]).is_err());
    // A client that cannot refresh is asked nothing.
    let mut quiet = fixture(json!({}));
    assert!(quiet.send(OPTIONS, json!({ "summary": false })).is_empty());
    assert_eq!(quiet.hints(), json!([]));
}

#[test]
fn a_configuration_change_is_said_to_a_client_that_restarts_nothing() {
    let mut f = fixture(json!({}));
    let config = path_to_uri(&f.root.join("kirana.config.ts")).as_str().to_owned();
    let changed = json!({ "changes": [{ "uri": config, "type": 2 }] });
    let sent = f.send("workspace/didChangeWatchedFiles", changed.clone());
    let sent = notifications(&sent);
    assert_eq!(sent[0].method, RESTART);
    assert_eq!(sent[1].method, "window/showMessage");
    assert_eq!(sent[1].params["type"], 3);
    assert!(sent[1].params["message"].as_str().unwrap().contains("kirana.config.ts changed"), "{:?}", sent[1]);
    // A client that restarts the server on `kirana/restart` gets that alone.
    let mut vscode = fixture(json!({ "initializationOptions": { "restart": true } }));
    let sent = vscode.send("workspace/didChangeWatchedFiles", changed);
    let methods: Vec<&str> = notifications(&sent).iter().map(|n| n.method.as_str()).collect();
    assert_eq!(methods[0], RESTART);
    assert!(!methods.contains(&"window/showMessage"), "{methods:?}");
}

#[test]
fn commands_whose_result_a_client_drops_are_not_offered_to_it() {
    let actions = |f: &mut Fixture| -> Vec<String> {
        let uri = f.uri();
        let at = CARD.find("display").unwrap();
        let range = LineIndex::new(CARD).range(at, at);
        let actions = f.ok(
            "textDocument/codeAction",
            json!({ "textDocument": { "uri": uri }, "range": range, "context": { "diagnostics": [] } }),
        );
        actions.as_array().unwrap().iter().map(|action| action["title"].as_str().unwrap().to_owned()).collect()
    };
    // VS Code shows a command's document and locations.
    let mut shown = fixture(json!({ "initializationOptions": { "commandResults": true } }));
    let titles = actions(&mut shown);
    assert!(titles.contains(&"Kirana: show compiled CSS".to_owned()), "{titles:?}");
    assert!(titles.contains(&"Kirana: explain precedence of display".to_owned()), "{titles:?}");
    let lenses = shown.lenses();
    assert_eq!(lenses[0]["command"]["command"], "kirana.showCompiledCss");
    assert_eq!(lenses[1]["command"]["command"], "kirana.showUses");
    assert_eq!(lenses[1]["command"]["title"], "used by 1 element");
    // Another client: no command-only actions, and the lenses are titles that run nothing.
    let mut other = fixture(json!({}));
    let titles = actions(&mut other);
    assert!(titles.iter().all(|title| !title.contains("compiled CSS") && !title.contains("precedence")), "{titles:?}");
    assert!(titles.iter().any(|title| title.starts_with("Kirana: vary")), "edits stay: {titles:?}");
    let lenses = other.lenses();
    assert_eq!(lenses[1]["command"], json!({ "title": "used by 1 element", "command": "" }));
    assert_eq!(lenses[0]["command"]["command"], "");
    assert!(lenses[0]["command"].get("arguments").is_none());
}

#[test]
fn a_module_rewritten_on_disk_compiles_again_with_or_without_diagnostics() {
    let tokens = |key: &str| {
        format!(
            "import {{ defineTokens }} from \"@kirana-style/core\"\nexport const w = defineTokens(\"w\", {{ {key}: \"#00f\" }})\n"
        )
    };
    // A module with no diagnostics, indexed when the server starts, then renamed on disk.
    let mut f = fixture_with(&[("watched.ts", &tokens("first"))], json!({}));
    let names = |f: &mut Fixture| -> Vec<String> {
        let found = f.ok("workspace/symbol", json!({ "query": "w." }));
        found.as_array().unwrap().iter().map(|symbol| symbol["name"].as_str().unwrap().to_owned()).collect()
    };
    assert_eq!(names(&mut f), ["w.first"]);
    let write = |f: &Fixture, name: &str, text: &str| {
        let path = f.root.join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, text).unwrap();
        json!({ "uri": path_to_uri(&path).as_str(), "type": 2 })
    };
    let changed = write(&f, "watched.ts", &tokens("second"));
    f.send("workspace/didChangeWatchedFiles", json!({ "changes": [changed] }));
    assert_eq!(names(&mut f), ["w.second"]);
    // A new module compiles as the index would have compiled it; one the index skips does not, nor
    // one outside the root.
    let mut changes = vec![write(&f, "more/added.ts", &tokens("third"))];
    for skipped in ["node_modules/x/index.ts", "dist/out.ts", ".cache/a.ts", "types.d.ts", "notes.md"] {
        changes.push(write(&f, skipped, &tokens("skipped")));
    }
    let outside = path_to_uri(&std::env::temp_dir().join("kirana-client-outside.ts")).as_str().to_owned();
    changes.push(json!({ "uri": outside, "type": 1 }));
    f.send("workspace/didChangeWatchedFiles", json!({ "changes": changes }));
    assert_eq!(names(&mut f), ["w.second", "w.third"]);
}
