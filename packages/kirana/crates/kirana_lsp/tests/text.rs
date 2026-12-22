//! Positions, URIs and cursor context.

use std::path::{Path, PathBuf};
use std::str::FromStr;

use kirana_lsp::text::{
    LineIndex, Slot, chain_at, enclosing_call, inert_ranges, path_to_uri, slot_of, string_at, uri_to_path,
};
use lsp_types::{Position, Uri};

#[test]
fn positions_count_utf16_and_offsets_clamp() {
    let text = "a\né𝄞b\nlast";
    let index = LineIndex::new(text);
    // `é` is two bytes and one UTF-16 unit; `𝄞` four bytes and two units.
    assert_eq!(index.position(2), Position::new(1, 0));
    assert_eq!(index.position(4), Position::new(1, 1));
    assert_eq!(index.position(8), Position::new(1, 3));
    // An offset inside a character counts the character's start; past the end, the end.
    assert_eq!(index.position(3), Position::new(1, 0));
    assert_eq!(index.position(100), Position::new(2, 4));
    assert_eq!(index.offset(Position::new(1, 3)), 8);
    // Past a line's end clamps to it; past the last line, to the text's end.
    assert_eq!(index.offset(Position::new(0, 9)), 1);
    assert_eq!(index.offset(Position::new(9, 0)), text.len());
    assert_eq!(index.range(2, 4).end, Position::new(1, 1));
}

#[test]
fn uris_round_trip_with_escapes_and_drives() {
    let path = Path::new("/home/a b/ç.tsx");
    let uri = path_to_uri(path);
    assert_eq!(uri.as_str(), "file:///home/a%20b/%C3%A7.tsx");
    assert_eq!(uri_to_path(&uri), Some(PathBuf::from("/home/a b/ç.tsx")));
    assert_eq!(path_to_uri(Path::new(r"C:\app\a.tsx")).as_str(), "file:///C:/app/a.tsx");
    let drive = Uri::from_str("file:///C:/app/a.tsx").unwrap();
    assert_eq!(uri_to_path(&drive), Some(PathBuf::from("C:/app/a.tsx")));
    // Escapes that are not UTF-8 are no path.
    assert_eq!(uri_to_path(&Uri::from_str("file:///a%FF").unwrap()), None);
    assert_eq!(uri_to_path(&Uri::from_str("untitled:Untitled-1").unwrap()), None);
}

/// The chain under the cursor as its dotted name, with the range it is written over.
fn chain(text: &str, offset: usize) -> Option<(String, usize, usize)> {
    chain_at(text, offset).map(|(chain, start, end)| (chain.into_owned(), start, end))
}

fn some(chain: &str, start: usize, end: usize) -> Option<(String, usize, usize)> {
    Some((chain.to_owned(), start, end))
}

#[test]
fn chains_and_strings_under_the_cursor() {
    let text = "x = color.brand.500 + .a";
    assert_eq!(chain(text, 6), some("color.brand.500", 4, 19));
    assert_eq!(chain(text, 2), None);
    assert_eq!(chain("1.5", 1), None);
    assert_eq!(chain(text, 23), some("a", 23, 24));
    // A dot typed after a chain still reaches it.
    assert_eq!(chain("color. ", 6), some("color", 0, 5));
    let text = r#"a("x\"y", 'z')"#;
    assert_eq!(string_at(text, 4), Some((3, 7, b'"')));
    assert_eq!(string_at(text, 7), Some((3, 7, b'"')));
    assert_eq!(string_at(text, 12), Some((11, 12, b'\'')));
    assert_eq!(string_at(text, 9), None);
    // An unterminated string runs to the cursor.
    assert_eq!(string_at("a(\"open", 7), Some((3, 7, b'"')));
}

/// A member read with a literal in brackets is the member its dotted form names, from anywhere in
/// the chain; anything else in brackets ends the chain before it.
#[test]
fn chains_read_members_in_brackets() {
    let text = "gap: space[4], color: color[\"ink\"], c: color.brand['500'].x, s: space[0.5]";
    let at = |needle: &str| text.find(needle).unwrap();
    let ink = at("color[");
    for offset in [ink, ink + 5, ink + 6, ink + 8, ink + 12] {
        assert_eq!(chain(text, offset), some("color.ink", ink, ink + 12), "{offset}");
    }
    assert_eq!(chain(text, at("4]")), some("space.4", at("space[4]"), at("space[4]") + 8));
    let brand = at("color.brand");
    assert_eq!(chain(text, brand + 13), some("color.brand.500.x", brand, brand + 20));
    assert_eq!(chain(text, at("0.5")), some("space.0.5", at("space[0"), at("space[0") + 10));
    // A computed member ends the chain; its name is a chain of its own.
    assert_eq!(chain("space[n]", 2), some("space", 0, 5));
    assert_eq!(chain("space[n]", 6), some("n", 6, 7));
    // An escape, a line break, an empty or unclosed member, and a string with no `]` after it.
    assert_eq!(chain(r#"a["x\"y"]"#, 0), some("a", 0, 1));
    assert_eq!(chain("a[\"x\ny\"]", 0), some("a", 0, 1));
    assert_eq!(chain("a[\"x", 0), some("a", 0, 1));
    assert_eq!(chain("a[]", 0), some("a", 0, 1));
    assert_eq!(chain("a[4", 0), some("a", 0, 1));
    assert_eq!(chain("a[\"x\")", 0), some("a", 0, 1));
    assert_eq!(chain("a[", 0), some("a", 0, 1));
    // A bracket that opens an array is no member.
    assert_eq!(chain("sx={[box, wide]}", 6), some("box", 5, 8));
}

#[test]
fn slots_tell_keys_from_values() {
    let slot = |text: &str| slot_of(text, text.rfind('"').unwrap());
    assert_eq!(slot(r#"css({ ""#), Slot::Key { nested: false });
    assert_eq!(slot(r#"css({ color: { ""#), Slot::Key { nested: true });
    assert_eq!(slot(r#"css({ "::before": { ""#), Slot::Key { nested: false });
    // A condition compiles only inside a property's value, however deep the conditions go; the
    // objects a style, a recipe's parts and an unknown key hold are styles.
    assert_eq!(slot(r#"css({ color: { ":hover": { ""#), Slot::Key { nested: true });
    assert_eq!(slot(r#"css({ padding: { [md]: { ""#), Slot::Key { nested: true });
    assert_eq!(slot(r#"css({ "--gap": { ""#), Slot::Key { nested: true });
    assert_eq!(slot(r#"css({ card: { ""#), Slot::Key { nested: false });
    assert_eq!(slot(r#"recipe({ base: { ""#), Slot::Key { nested: false });
    assert_eq!(slot(r#"recipe({ variants: { size: { sm: { ""#), Slot::Key { nested: false });
    assert_eq!(slot(r#"css({ [select.child("a")]: { ""#), Slot::Key { nested: false });
    assert_eq!(slot(r#"css({ display: ""#), Slot::Value { property: "display".to_owned() });
    assert_eq!(slot(r#"css({ "align-items": ""#), Slot::Value { property: "align-items".to_owned() });
    assert_eq!(slot(r#"css({ color: { base: "x", ":hover": ""#), Slot::Value { property: "color".to_owned() });
    assert_eq!(slot(r#"css({ color: { [":hover"]: ""#), Slot::Value { property: "color".to_owned() });
    assert_eq!(slot(r#"css({ color: { [card.within(":hover")]: ""#), Slot::Value { property: "color".to_owned() });
    assert_eq!(
        slot(r#"css({ [select.child("a")]: { color: { "&:hover": ""#),
        Slot::Value { property: "color".to_owned() }
    );
    assert_eq!(
        slot(r#"css({ color: { "@media (width >= 1px)": { ":hover": ""#),
        Slot::Value { property: "color".to_owned() }
    );
    assert_eq!(slot(r#"css({ a: { b: 1 }, color: { "@media x": ""#), Slot::Value { property: "color".to_owned() });
    assert_eq!(slot(r#"css({ color: { a: { b: {} }, ":hover": ""#), Slot::Value { property: "color".to_owned() });
    // A condition with nothing around it, a pseudo-element or `select` value, and other strings.
    assert_eq!(slot(r#"":hover": ""#), Slot::Other);
    assert_eq!(slot(r#"css({ "::before": ""#), Slot::Other);
    assert_eq!(slot(r#"css({ [select.child("a")]: ""#), Slot::Other);
    assert_eq!(slot(r#"css({ "x": ""#), Slot::Value { property: "x".to_owned() });
    assert_eq!(slot(r#"f(""#), Slot::Other);
    assert_eq!(slot(r#": ""#), Slot::Other);
    assert_eq!(slot(r#"css({ ': ""#), Slot::Other);
    assert_eq!(slot(r#"css({ [x]]: ""#), Slot::Other);
    assert_eq!(slot(r#"""#), Slot::Other);
}

#[test]
fn the_call_around_a_string() {
    fn call(text: &str) -> Option<(&str, usize)> {
        enclosing_call(text, text.len())
    }
    // Through objects, arrays and computed keys, past the calls closed before it.
    assert_eq!(call(r#"x = css({ a: f(1), b: [{ ""#), Some(("css", 4)));
    assert_eq!(call(r#"k.css({ [card.within(":hover")]: { ""#), Some(("k.css", 0)));
    // The innermost call, a parenthesised expression, and no call at all.
    assert_eq!(call(r#"css({ width: t("a", ""#), Some(("t", 13)));
    assert_eq!(call(r#"a — ( ["#), Some(("", 5)));
    assert_eq!(call(r#"const o = { a: [""#), None);
}

#[test]
fn offsets_inside_a_character_read_from_its_start() {
    // `—` is three bytes; asking at its second byte must not slice inside it.
    let text = "a — color.brand";
    assert_eq!(chain(text, 3), None);
    assert_eq!(chain(text, 1), some("a", 0, 1));
    let quoted = "x = \"a — b\"";
    assert_eq!(kirana_lsp::text::string_at(quoted, 7).map(|(start, ..)| start), Some(5));
}

#[test]
fn a_panic_fails_one_message_not_the_server() {
    assert_eq!(kirana_lsp::guarded("x", || 1), Ok(1));
    let error = kirana_lsp::guarded("textDocument/hover", || -> u8 { panic!("boom") }).unwrap_err();
    assert_eq!(error, "kirana-style lsp: textDocument/hover failed: boom");
    let error = kirana_lsp::guarded("x", || -> u8 { panic!("{}", String::from("owned")) }).unwrap_err();
    assert!(error.ends_with("owned"));
    let error = kirana_lsp::guarded("x", || -> u8 { std::panic::panic_any(7) }).unwrap_err();
    assert!(error.ends_with("unknown panic"));
}

/// What of a script is no code: comments, strings, and template literals outside their `${…}`.
#[test]
fn comments_and_strings_are_no_code() {
    fn inert(text: &str) -> Vec<&str> {
        inert_ranges(text).into_iter().map(|(start, end)| &text[start..end]).collect()
    }
    assert_eq!(inert("a // b\nc"), ["// b"]);
    assert_eq!(inert("a /* b */ c /* d"), ["/* b */", "/* d"]);
    assert_eq!(inert(r#"a "b\"c" 'd' e"#), [r#""b\"c""#, "'d'"]);
    // A string ends at its line's end, or the text's.
    assert_eq!(inert("<p>don't</p>\nspace[4]"), ["'t</p>\n"]);
    assert_eq!(inert("'a"), ["'a"]);
    // A template's `${…}` is code, braces and nested templates included.
    assert_eq!(inert("`a ${ { b: `c` } } d \\` e` f"), ["`a ${", "`c`", "} d \\` e`"]);
    assert_eq!(inert("`a ${b}"), ["`a ${", "}"]);
    // A brace closing nothing open is no template's.
    assert_eq!(inert("} `a`"), ["`a`"]);
}
