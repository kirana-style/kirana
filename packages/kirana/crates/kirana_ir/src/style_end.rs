//! The text that ends a `<style>` element (KRN-OUT-011). A page that inlines the stylesheet puts it
//! in a `<style>` element, whose text the HTML parser ends at the first `</style` in any case (the
//! HTML standard's raw text elements), so no stylesheet text the compiler writes may hold it.
//! Inside a quoted string or a `url()` it is written `<\/style`, the same text to CSS; anywhere else
//! that escape would change the tokens, so a value or condition holding it there is refused.

/// Why a value or condition holding `</style` outside a string is refused.
pub const STYLE_END_REASON: &str =
    "`</style` outside a quoted string would end the `<style>` element of a page that inlines the stylesheet";

/// What to write instead.
pub const STYLE_END_HELP: &str = "write it inside a quoted string, where the stylesheet holds it as `<\\/style`";

/// Whether `</style`, in any case, starts at byte `at` of `bytes`.
fn is_style_end(bytes: &[u8], at: usize) -> bool {
    bytes.get(at..at + 7).is_some_and(|tag| tag.eq_ignore_ascii_case(b"</style"))
}

/// Where the first `</style`, in any case, starts in `text` at or after byte `from`. A scan for
/// `<`, which most CSS lacks: every value and condition is asked, and `str::find` on a string
/// prepares a substring searcher on every call, which costs more than the scan on text that short.
pub fn find_style_end(text: &str, from: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut at = from;
    while let Some(offset) = bytes[at..].iter().position(|byte| *byte == b'<') {
        let start = at + offset;
        if is_style_end(bytes, start) {
            return Some(start);
        }
        at = start + 1;
    }
    None
}

/// Whether `text` holds `</style` outside a quoted string and the inside of an unquoted `url()`:
/// there `<\/style` would read as other tokens. A backslash escapes the character after it, except
/// a `<`, which still opens the end tag the HTML parser sees.
pub fn style_end_outside_string(text: &str) -> bool {
    if find_style_end(text, 0).is_none() {
        return false;
    }
    let bytes = text.as_bytes();
    let mut quote: Option<u8> = None;
    let mut url = false;
    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'\\' {
            index += if bytes.get(index + 1) == Some(&b'<') { 1 } else { 2 };
            continue;
        }
        match quote {
            Some(open) if byte == open => quote = None,
            Some(_) => {}
            None if url => url = byte != b')',
            None if byte == b'"' || byte == b'\'' => quote = Some(byte),
            None if is_style_end(bytes, index) => return true,
            None if byte == b'(' => url = opens_unquoted_url(bytes, index),
            None => {}
        }
        index += 1;
    }
    false
}

/// Whether the `(` at `open` opens a `url(` whose address is not quoted: an unquoted address is one
/// token, which may hold `\/`, where a quoted one is a string inside a function.
#[inline]
pub(crate) fn opens_unquoted_url(bytes: &[u8], open: usize) -> bool {
    if open < 3 || !bytes[open - 3..open].eq_ignore_ascii_case(b"url") {
        return false;
    }
    let whole_name = open < 4 || !matches!(bytes[open - 4], b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_');
    let quoted = bytes[open + 1..]
        .iter()
        .find(|byte| !byte.is_ascii_whitespace())
        .is_some_and(|byte| matches!(byte, b'"' | b'\''));
    whole_name && !quoted
}
