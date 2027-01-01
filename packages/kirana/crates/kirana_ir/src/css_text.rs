//! Reading a CSS text. A quoted string, a comment, an unquoted `url()` and an escaped character hold
//! characters that are not CSS: a quote, a bracket or a run of spaces in one is its own. Every scan
//! of an author's value or condition asks [`opaque`] where such a part ends, so that all of them
//! read one text one way.

use std::borrow::Cow;

use crate::{STYLE_END_HELP, STYLE_END_REASON, opens_unquoted_url, style_end_outside_string};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpaqueKind {
    /// A backslash and the character after it, outside a string.
    Escape,
    String,
    Comment,
    /// The parentheses of a `url()` whose address is not quoted, and the address.
    Url,
}

/// A part of a CSS text whose characters are not read as CSS.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Opaque {
    pub kind: OpaqueKind,
    /// The byte after it.
    pub end: usize,
    /// Whether it ends as CSS has it: a string on its own line, an unquoted address with no quote in it.
    pub closed: bool,
}

/// The opaque part that starts at byte `at` of `text`, when one does.
///
/// PERF: inlined, as a scan asks at every byte and few start one.
#[inline]
pub fn opaque(text: &str, at: usize) -> Option<Opaque> {
    if matches!(text.as_bytes()[at], b'"' | b'\'' | b'/' | b'(' | b'\\') { part_at(text, at) } else { None }
}

fn part_at(text: &str, at: usize) -> Option<Opaque> {
    let bytes = text.as_bytes();
    // The byte after the part, when something closes it.
    let (kind, closed) = match bytes[at] {
        quote @ (b'"' | b'\'') => {
            // A line break ends a string without closing it (CSS Syntax 3, 4.3.5).
            match ends(bytes, at + 1, |byte| byte == quote || matches!(byte, b'\n' | b'\r' | b'\x0c')) {
                Some(end) if bytes[end] != quote => {
                    return Some(Opaque { kind: OpaqueKind::String, end, closed: false });
                }
                end => (OpaqueKind::String, end.map(|end| end + 1)),
            }
        }
        b'/' if bytes.get(at + 1) == Some(&b'*') => {
            let inside = at + 2;
            (OpaqueKind::Comment, bytes[inside..].windows(2).position(|pair| pair == b"*/").map(|to| inside + to + 2))
        }
        b'(' if opens_unquoted_url(bytes, at) => {
            let end = ends(bytes, at + 1, |byte| byte == b')').map(|end| end + 1);
            let quote = ends(bytes, at + 1, |byte| matches!(byte, b'"' | b'\'' | b')'));
            if quote.is_some_and(|quote| bytes[quote] != b')') {
                return Some(Opaque { kind: OpaqueKind::Url, end: end.unwrap_or(bytes.len()), closed: false });
            }
            (OpaqueKind::Url, end)
        }
        b'\\' => (OpaqueKind::Escape, text[at + 1..].chars().next().map(|escaped| at + 1 + escaped.len_utf8())),
        _ => return None,
    };
    Some(Opaque { kind, end: closed.unwrap_or(bytes.len()), closed: closed.is_some() })
}

/// The first byte from `at` that `is_end` takes, past escaped characters.
fn ends(bytes: &[u8], mut at: usize, is_end: impl Fn(u8) -> bool) -> Option<usize> {
    while let Some(&byte) = bytes.get(at) {
        at += match byte {
            b'\\' if bytes[at + 1..].starts_with(b"\r\n") => 3,
            b'\\' => 2,
            _ if is_end(byte) => return Some(at),
            _ => 1,
        };
    }
    None
}

/// The opaque parts of `text`, in order, each with the byte it starts at.
fn parts(text: &str) -> impl Iterator<Item = (usize, Opaque)> + '_ {
    let mut at = 0;
    std::iter::from_fn(move || {
        while at < text.len() {
            if let Some(part) = opaque(text, at) {
                return Some((std::mem::replace(&mut at, part.end), part));
            }
            at += 1;
        }
        None
    })
}

/// The first of `wanted` at or after byte `from` of `text`, outside its opaque parts.
pub fn find_outside(text: &str, from: usize, wanted: &[u8]) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut at = from;
    while at < bytes.len() {
        if let Some(part) = opaque(text, at) {
            at = part.end;
        } else if wanted.contains(&bytes[at]) {
            return Some(at);
        } else {
            at += 1;
        }
    }
    None
}

/// The bytes [`is_plain`] stops at: those an opaque part may start with (a comment at its `*`), `<`,
/// those that may end the place a text is written at, `!`, and those that may be whitespace to
/// collapse.
const MARKS: [bool; 256] = {
    let mut marks = [false; 256];
    let mut byte = 0;
    while byte < 256 {
        marks[byte] = matches!(
            byte as u8,
            b' ' | b'*' | b'(' | b')' | b'"' | b'\'' | b'\\' | b'<' | b'[' | b']' | b'{' | b'}' | b';' | b'!' | b'\t'
                ..=b'\r' | 0x80..
        );
        byte += 1;
    }
    marks
};

/// Whether `text` is its own normal form and holds nothing to look into: no opaque part, no `<`, no
/// `!`, and no bracket but parentheses that match. Most values are.
///
/// PERF: one pass and a table, for every token and every value of a project.
fn is_plain(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut depth = 0i32;
    let plain = bytes.iter().enumerate().all(|(at, &byte)| {
        !MARKS[usize::from(byte)]
            || match byte {
                b' ' => at > 0 && bytes.get(at + 1).is_some_and(|next| *next != b' '),
                b'*' => at == 0 || bytes[at - 1] != b'/',
                b'(' => {
                    depth += 1;
                    at == 0 || !matches!(bytes[at - 1], b'l' | b'L') || !opens_unquoted_url(bytes, at)
                }
                b')' => {
                    depth -= 1;
                    depth >= 0
                }
                _ => false,
            }
    });
    plain && depth == 0
}

/// A value's text in normal form (KRN-CAS-009): trimmed, each run of whitespace one space and each
/// comment too, outside quoted strings.
pub fn normalize_text(text: &str) -> Cow<'_, str> {
    if is_plain(text) { Cow::Borrowed(text) } else { Cow::Owned(collapse_whitespace(&without_comments(text))) }
}

/// A value's text in normal form, or why the stylesheet cannot hold it. It is judged as written,
/// since a line break that ends a quoted string would be a space in the normal form.
pub fn value_text(text: &str) -> Result<Cow<'_, str>, Refusal> {
    if is_plain(text) {
        return Ok(Cow::Borrowed(text));
    }
    if let Some(refusal) = refusal(text, Place::Value) {
        return Err(refusal);
    }
    let normal = normalize_text(text);
    if holds_important(&normal, false) { Err(IMPORTANT) } else { Ok(normal) }
}

/// The refusal of an `!important`, which would win over every condition, mode and theme that comes
/// after it.
pub const IMPORTANT: Refusal =
    Refusal { reason: "`!important` is not supported; the precedence ladder decides order", help: None };

/// Whether a value whose brackets match holds `!important`, with or without a space in it. Inside
/// brackets it is the declaration's own only on a property with a grammar: a custom property may hold
/// a block of declarations.
pub fn holds_important(value: &str, in_brackets: bool) -> bool {
    let (mut at, mut depth) = (0, 0usize);
    while let Some(found) = find_outside(value, at, b"!([{}])") {
        at = found + 1;
        match value.as_bytes()[found] {
            b'(' | b'[' | b'{' => depth += 1,
            b'!' => {
                let flag = value[at..].trim_start().get(..9);
                if (in_brackets || depth == 0) && flag.is_some_and(|flag| flag.eq_ignore_ascii_case("important")) {
                    return true;
                }
            }
            _ => depth -= 1,
        }
    }
    false
}

/// Collapses runs of whitespace to one space and trims. A string, a comment and an escaped character
/// are kept as written.
pub fn collapse_whitespace(text: &str) -> String {
    let text = text.trim_start();
    // PERF: most texts have no whitespace to change, whatever else they hold.
    let mut previous = 0;
    let uneven = text.bytes().any(|byte| {
        let uneven = !byte.is_ascii() || matches!(byte, b'\t'..=b'\r') || byte == b' ' && previous == b' ';
        previous = byte;
        uneven
    });
    if !uneven && previous != b' ' {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    let mut at = 0;
    while let Some(character) = text[at..].chars().next() {
        if character.is_whitespace() {
            space = true;
            at += character.len_utf8();
            continue;
        }
        if std::mem::take(&mut space) {
            out.push(' ');
        }
        let part = opaque(text, at);
        let end = part.map_or(at + character.len_utf8(), |part| part.end);
        let written = &text[at..end];
        if part.is_some_and(|part| part.kind == OpaqueKind::Url) {
            out.push_str(&written.split_whitespace().collect::<Vec<_>>().join(" "));
        } else {
            out.push_str(written);
        }
        at = end;
    }
    out
}

/// `text` with each comment written as the space it may stand for: between two components of a value
/// a comment separates them as a space does.
pub fn without_comments(text: &str) -> Cow<'_, str> {
    if !text.as_bytes().windows(2).any(|pair| pair == b"/*") {
        return Cow::Borrowed(text);
    }
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    for (at, part) in parts(text).filter(|(_, part)| part.kind == OpaqueKind::Comment) {
        out.push_str(&text[copied..at]);
        out.push(' ');
        copied = part.end;
    }
    out.push_str(&text[copied..]);
    Cow::Owned(out)
}

/// Where the stylesheet writes a text, which decides what would end it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    /// After a property's colon, where a block is a part of the value (`--x: { a: b }`).
    Value,
    /// Before a rule's block: a selector, a query, a keyframe's selector.
    Prelude,
}

/// Why the stylesheet cannot hold a text as it is written, and what to write instead where the
/// reason does not say it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Refusal {
    pub reason: &'static str,
    pub help: Option<&'static str>,
}

/// The refusal of a `</style` that would end the page's `<style>` element (KRN-OUT-011).
pub const STYLE_END: Refusal = Refusal { reason: STYLE_END_REASON, help: Some(STYLE_END_HELP) };

/// What makes `text` reach past the place the stylesheet writes it at, so that it would change the
/// rules after it: a `</style`, a part or a bracket left open, a bracket that closes none, and
/// outside brackets a `;` or, before a rule's own block, another.
pub fn refusal(text: &str, place: Place) -> Option<Refusal> {
    if is_plain(text) {
        return None;
    }
    if style_end_outside_string(text) {
        return Some(STYLE_END);
    }
    // What closes each bracket that is open.
    let mut closers = Vec::new();
    let mut at = 0;
    while let Some(&byte) = text.as_bytes().get(at) {
        if let Some(part) = opaque(text, at) {
            if !part.closed {
                return Some(left_open(part.kind));
            }
            at = part.end;
            continue;
        }
        let outside = closers.is_empty();
        let reason = match byte {
            b'(' => {
                closers.push(b')');
                None
            }
            b'[' => {
                closers.push(b']');
                None
            }
            b'{' if outside && place == Place::Prelude => Some("a '{' outside brackets opens a block"),
            b'{' => {
                closers.push(b'}');
                None
            }
            b')' if closers.pop() != Some(byte) => Some("unbalanced ')'"),
            b']' if closers.pop() != Some(byte) => Some("unbalanced ']'"),
            b'}' if closers.pop() != Some(byte) => Some("unbalanced '}'"),
            b';' if outside && place == Place::Prelude => Some("a ';' outside brackets ends the rule"),
            b';' if outside => Some("a value cannot contain ';'"),
            _ => None,
        };
        if let Some(reason) = reason {
            return Some(Refusal { reason, help: None });
        }
        at += 1;
    }
    (!closers.is_empty()).then_some(Refusal { reason: "unclosed bracket", help: None })
}

/// The refusal of a part nothing closes, which would take in the text after it.
fn left_open(kind: OpaqueKind) -> Refusal {
    let (reason, help) = match kind {
        OpaqueKind::String => (
            "unterminated string",
            "close it on its own line; inside it, write its own quote as `\\\"` or `\\'` and a line break as `\\a `",
        ),
        OpaqueKind::Comment => ("unterminated comment", "close it with `*/`"),
        OpaqueKind::Url => ("unterminated `url()`", "close it, and quote an address that holds a quote"),
        OpaqueKind::Escape => ("a backslash escapes nothing", "write `\\\\` for the character itself"),
    };
    Refusal { reason, help: Some(help) }
}
