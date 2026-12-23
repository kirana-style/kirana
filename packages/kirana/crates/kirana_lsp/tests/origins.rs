//! Where a card finds the style an element applies (KRN-DX-013): in the document and in the files it
//! reads, never in a file that only writes the same declaration.

mod common;

use common::project;
use serde_json::json;

const APART: &str = "import { css } from \"@kirana-style/core\"\nexport const apart = css({ display: \"grid\" })\n";
const STYLES: &str = "import { css } from \"@kirana-style/core\"\nexport const grid = css({ display: \"grid\" })\n";
/// The handle under a name of the document's own: the element's text does not name `grid`.
const USES: &str = "import { grid as g } from \"./styles\"\nexport const U = () => <i sx={g} />\n";

#[test]
fn a_style_comes_from_a_file_the_document_reads() {
    // Equal declarations share a class, and `a-apart.ts` is the first file that produces it.
    let mut p = project(&[("a-apart.ts", APART), ("styles.ts", STYLES), ("uses.tsx", USES)], json!({}));
    p.open("uses.tsx", USES);
    let hover = p.ask("hover", p.at("uses.tsx", USES, "sx={g}", 1)).unwrap();
    let card = hover["contents"]["value"].as_str().unwrap();
    assert!(card.contains("From [`grid`]("), "{card}");
    assert!(card.contains("styles.ts#L2"), "{card}");
    assert!(!card.contains("apart"), "{card}");
    // The summary beside the element resolves the same origins.
    let hints = p
        .ask("inlayHint", json!({ "textDocument": { "uri": p.uri("uses.tsx") }, "range": { "start": { "line": 0, "character": 0 }, "end": { "line": 3, "character": 0 } } }))
        .unwrap();
    assert_eq!(hints.as_array().unwrap().len(), 1, "{hints}");
}
