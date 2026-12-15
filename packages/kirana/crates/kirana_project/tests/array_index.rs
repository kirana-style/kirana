//! An array is read by an index's canonical text alone, as JavaScript reads it: `list["01"]` and
//! `list["+1"]` name no element, though each parses as the number 1.

use std::fs;
use std::sync::Arc;

use kirana_project::Project;
use kirana_shared::OsFs;

fn stylesheet(source: &str) -> String {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-array-index-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"array-index"}"#).unwrap();
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    project.transform(&root.join("app.ts"), source);
    let css = project.stylesheet(true);
    fs::remove_dir_all(root).unwrap();
    css
}

#[test]
fn only_an_index_s_canonical_text_reads_an_element() {
    let css = stylesheet(
        r#"import { css } from "@kirana-style/core"
const list = ["red", "plum"]
export const canonical = css({ color: list["1"], backgroundColor: list[1] })
export const padded = css({ outlineColor: list["01"] })
export const signed = css({ borderColor: list["+1"] })
export const spaced = css({ caretColor: list[" 1"] })
"#,
    );
    assert!(css.contains("color:plum") && css.contains("background-color:plum"), "{css}");
    for property in ["outline-color", "border-color", "caret-color"] {
        assert!(!css.contains(property), "{property} read an element: {css}");
    }
}
