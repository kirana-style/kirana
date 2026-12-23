//! A project on disk with a language server over it, asked as an editor asks.

#![allow(dead_code)]

use std::path::PathBuf;

use kirana_lsp::Server;
use kirana_lsp::text::{LineIndex, path_to_uri};
use lsp_server::{Notification, Request, RequestId};
use serde_json::{Value, json};

pub struct Project {
    pub root: PathBuf,
    pub server: Server,
}

impl Drop for Project {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

/// The project's files, each as its path and its text, with the configuration's other keys. The
/// server's root is `app/` when a file is written there, so the others are outside the project.
pub fn project(files: &[(&str, &str)], config: Value) -> Project {
    static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!("kirana-editor-{}-{next}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(&root).unwrap();
    std::fs::write(root.join("package.json"), r#"{"name":"app"}"#).unwrap();
    for (name, text) in files {
        let path = root.join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let inside = root.join("app");
    let mut config = config;
    config["root"] = json!(if inside.is_dir() { &inside } else { &root });
    let server = Server::start(&config.to_string(), &json!({})).unwrap();
    Project { root, server }
}

impl Project {
    pub fn uri(&self, name: &str) -> String {
        path_to_uri(&self.root.join(name)).as_str().to_owned()
    }

    pub fn ask(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let request = Request::new(RequestId::from(1), format!("textDocument/{method}"), params);
        self.server.request(&request).response_result.map_err(|error| error.message)
    }

    /// Opens or changes a document and returns its diagnostics' codes.
    pub fn open(&mut self, name: &str, text: &str) -> Vec<Value> {
        let uri = self.uri(name);
        let published = self.server.notification(Notification::new(
            "textDocument/didOpen".to_owned(),
            json!({ "textDocument": { "uri": uri, "languageId": "typescriptreact", "version": 1, "text": text } }),
        ));
        let mine = published.into_iter().find(|sent| sent.params["uri"] == json!(uri)).expect("published");
        mine.params["diagnostics"].as_array().cloned().unwrap()
    }

    /// The parameters of a request at the first `needle` in a file's text, `delta` bytes in.
    pub fn at(&self, name: &str, text: &str, needle: &str, delta: usize) -> Value {
        let offset = text.find(needle).unwrap_or_else(|| panic!("no {needle} in {text}")) + delta;
        json!({ "textDocument": { "uri": self.uri(name) }, "position": LineIndex::new(text).position(offset) })
    }
}

/// `text` with one file's edits made.
pub fn applied(text: &str, edits: &Value) -> String {
    let index = LineIndex::new(text);
    let mut edits: Vec<(usize, usize, &str)> = edits
        .as_array()
        .unwrap()
        .iter()
        .map(|edit| {
            let range: lsp_types::Range = serde_json::from_value(edit["range"].clone()).unwrap();
            (index.offset(range.start), index.offset(range.end), edit["newText"].as_str().unwrap())
        })
        .collect();
    edits.sort();
    assert!(edits.windows(2).all(|pair| pair[0].1 <= pair[1].0), "edits overlap: {edits:?}");
    let mut out = text.to_owned();
    for (start, end, new) in edits.into_iter().rev() {
        out.replace_range(start..end, new);
    }
    out
}

pub fn codes(diagnostics: &[Value]) -> Vec<&str> {
    diagnostics.iter().filter_map(|diagnostic| diagnostic["code"].as_str()).collect()
}
