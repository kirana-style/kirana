//! The canonical text definitions are named from. Every expected string is written out here, never
//! taken from `Debug` at test time: the text must not follow the toolchain.

use kirana_ir::canonical::{Canonical, text};
use kirana_ir::{TokenValue, TransitionPart, TransitionRule};

#[test]
fn a_string_is_quoted_with_its_escapes() {
    assert_eq!(text("plain text"), r#""plain text""#);
    assert_eq!(text(""), r#""""#);
    assert_eq!(text(r#"say "hi""#), r#""say \"hi\"""#);
    assert_eq!(text(r"a\b"), r#""a\\b""#);
    assert_eq!(text("a\nb\rc\td\0e"), r#""a\nb\rc\td\0e""#);
    assert_eq!(text("'single'"), r#""'single'""#);
}

/// The other control characters, C0 and C1, as `\u{…}` in lower-case hex without leading zeros.
#[test]
fn a_control_character_is_written_by_its_code_point() {
    assert_eq!(text("\u{1}\u{8}\u{b}\u{c}\u{1b}\u{1f}"), r#""\u{1}\u{8}\u{b}\u{c}\u{1b}\u{1f}""#);
    assert_eq!(text("\u{7f}\u{80}\u{85}\u{9f}"), r#""\u{7f}\u{80}\u{85}\u{9f}""#);
    assert_eq!(text(" ~"), r#"" ~""#);
}

/// What lies before, between and after the characters escaped is kept as it is, and so is a
/// character whose first byte is the one the C1 controls start with.
#[test]
fn the_text_around_an_escape_is_kept() {
    assert_eq!(text("url(\"a\\b\") \u{a9} c\u{85}\u{bf}\n"), "\"url(\\\"a\\\\b\\\") \u{a9} c\\u{85}\u{bf}\\n\"");
    assert_eq!(text("\"\""), r#""\"\"""#);
    assert_eq!(text(""), r#""""#);
}

/// Everything else is itself, whatever a Unicode table says of it: the part of a toolchain's text
/// that changes between releases.
#[test]
fn every_other_character_is_itself() {
    assert_eq!(text("→ é ✓ 😀 \u{a0}"), "\"→ é ✓ 😀 \u{a0}\"");
    assert_eq!(
        text("\u{301}e\u{301} \u{200b}\u{200d}\u{fe0f} \u{3164}"),
        "\"\u{301}e\u{301} \u{200b}\u{200d}\u{fe0f} \u{3164}\""
    );
    assert_eq!(text("\u{e000}\u{378}"), "\"\u{e000}\u{378}\"");
    assert_eq!(text(&String::from("owned")), r#""owned""#);
}

#[test]
fn lists_and_pairs_nest() {
    let empty: Vec<String> = Vec::new();
    assert_eq!(text(&empty), "[]");
    assert_eq!(text(&vec!["one".to_owned()]), r#"["one"]"#);
    let declarations = vec![("color".to_owned(), "red".to_owned()), ("width".to_owned(), "1px".to_owned())];
    assert_eq!(text(&declarations), r#"[("color", "red"), ("width", "1px")]"#);
    let frames = vec![("from".to_owned(), declarations.clone()), ("to".to_owned(), Vec::new())];
    assert_eq!(text(&frames), r#"[("from", [("color", "red"), ("width", "1px")]), ("to", [])]"#);
    assert_eq!(text(&declarations[..1]), r#"[("color", "red")]"#);
}

#[test]
fn a_token_value_is_written_as_its_variant() {
    let plain = TokenValue::Plain("\"x\"".to_owned());
    let modes = TokenValue::Modes { light: "1px".to_owned(), dark: "2px".to_owned() };
    assert_eq!(text(&plain), r#"Plain("\"x\"")"#);
    assert_eq!(text(&modes), r#"Modes { light: "1px", dark: "2px" }"#);
    let declarations = vec![("--kv0".to_owned(), plain), ("--kv1".to_owned(), modes)];
    assert_eq!(text(&declarations), r#"[("--kv0", Plain("\"x\"")), ("--kv1", Modes { light: "1px", dark: "2px" })]"#);
}

#[test]
fn a_transition_part_is_written_as_its_variant() {
    let names: Vec<String> = TransitionPart::ALL.iter().map(text).collect();
    assert_eq!(names, ["Group", "ImagePair", "Old", "New"]);
    let rule: TransitionRule =
        (vec!["@media (prefers-reduced-motion: reduce)".to_owned()], vec![("opacity".to_owned(), "1".to_owned())]);
    let parts = vec![(TransitionPart::Old, vec![(Vec::new(), vec![("opacity".to_owned(), "0".to_owned())]), rule])];
    assert_eq!(
        text(&parts),
        r#"[(Old, [([], [("opacity", "0")]), (["@media (prefers-reduced-motion: reduce)"], [("opacity", "1")])])]"#
    );
}

/// `write_canonical` appends: a caller builds one text from several parts.
#[test]
fn writing_appends() {
    let mut out = String::from("50%{");
    vec![("opacity".to_owned(), "0".to_owned())].write_canonical(&mut out);
    out.push('}');
    assert_eq!(out, r#"50%{[("opacity", "0")]}"#);
}
