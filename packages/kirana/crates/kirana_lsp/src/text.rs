//! Text plumbing: LSP positions (UTF-16 by default) against the engine's UTF-8 byte offsets, file
//! URIs against paths, and what the cursor is on.

use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::str::FromStr;

use lsp_types::{Position, Range, Uri};

/// Line starts of one text, for offset ↔ position conversion.
pub struct LineIndex<'t> {
    text: &'t str,
    starts: Cow<'t, [usize]>,
}

impl<'t> LineIndex<'t> {
    pub fn new(text: &'t str) -> Self {
        Self { text, starts: Cow::Owned(Self::starts(text)) }
    }

    /// The line starts of `text`, for a caller that keeps them beside a text it owns
    /// ([`LineIndex::over`]).
    pub(crate) fn starts(text: &str) -> Vec<usize> {
        let mut starts = vec![0];
        starts.extend(text.match_indices('\n').map(|(index, _)| index + 1));
        starts
    }

    /// The index of `text` over line starts [`LineIndex::starts`] computed for it.
    pub(crate) fn over(text: &'t str, starts: &'t [usize]) -> Self {
        Self { text, starts: Cow::Borrowed(starts) }
    }

    /// The position of a byte offset; an offset inside a character or past the end is clamped.
    pub fn position(&self, offset: usize) -> Position {
        let offset = offset.min(self.text.len());
        let line = self.starts.partition_point(|start| *start <= offset) - 1;
        let start = self.starts[line];
        let character = self.text[start..floor_char_boundary(self.text, offset)].encode_utf16().count();
        Position::new(line as u32, character as u32)
    }

    /// The byte offset of a position; one past a line's end is clamped to the line's end.
    pub fn offset(&self, position: Position) -> usize {
        let Some(&start) = self.starts.get(position.line as usize) else { return self.text.len() };
        let end = self.starts.get(position.line as usize + 1).map_or(self.text.len(), |next| next - 1);
        let mut units = 0u32;
        for (index, character) in self.text[start..end].char_indices() {
            if units >= position.character {
                return start + index;
            }
            units += character.len_utf16() as u32;
        }
        end
    }

    pub fn range(&self, start: usize, end: usize) -> Range {
        Range::new(self.position(start), self.position(end))
    }
}

fn floor_char_boundary(text: &str, mut offset: usize) -> usize {
    while !text.is_char_boundary(offset) {
        offset -= 1;
    }
    offset
}

/// The path of a `file:` URI, percent-decoded; `None` for other schemes.
pub fn uri_to_path(uri: &Uri) -> Option<PathBuf> {
    let rest = uri.as_str().strip_prefix("file://")?;
    let bytes = rest.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        let hex = |at: usize| bytes.get(at).and_then(|byte| (*byte as char).to_digit(16));
        match (bytes[index], hex(index + 1), hex(index + 2)) {
            (b'%', Some(high), Some(low)) => {
                decoded.push((high * 16 + low) as u8);
                index += 3;
            }
            (byte, ..) => {
                decoded.push(byte);
                index += 1;
            }
        }
    }
    let text = String::from_utf8(decoded).ok()?;
    // `file:///C:/app` names `C:/app` on Windows.
    let windows = text.len() > 2 && text.as_bytes()[2] == b':' && text.starts_with('/');
    Some(PathBuf::from(if windows { &text[1..] } else { &text }))
}

/// The `file:` URI of an absolute path.
pub fn path_to_uri(path: &Path) -> Uri {
    let text = path.to_string_lossy().replace('\\', "/");
    let mut encoded = String::from(if text.starts_with('/') { "file://" } else { "file:///" });
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-._~/:".contains(&byte) {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    Uri::from_str(&encoded).expect("an encoded file URI parses")
}

/// Whether a byte can be part of a JavaScript name.
pub(crate) fn is_word(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$'
}

/// The member chain under the cursor (`color.brand.500`, `card.within`) as its dotted name, with the
/// byte range it is written over. A member read with a literal in brackets is the member the dotted
/// form names: `space[4]` is `space.4`, `color["ink"]` is `color.ink`; a computed one (`space[n]`)
/// ends the chain. Any byte offset is accepted: one inside a multi-byte character (`—`) reads from
/// its start.
pub fn chain_at(text: &str, offset: usize) -> Option<(Cow<'_, str>, usize, usize)> {
    let bytes = text.as_bytes();
    let offset = floor_char_boundary(text, offset.min(bytes.len()));
    // The furthest back the chain can start: over names, dots, and the brackets and quotes of
    // literal members. The first name from there whose chain reaches the cursor is the one.
    let mut from = offset;
    while from > 0 && (is_word(bytes[from - 1]) || matches!(bytes[from - 1], b'.' | b'[' | b']' | b'"' | b'\'')) {
        from -= 1;
    }
    (from..=offset).filter(|&start| start == 0 || !is_word(bytes[start - 1])).find_map(|start| {
        let (chain, end) = chain_from(text, start)?;
        // A dot typed after the chain still belongs to it.
        let reach = end + text[end..].bytes().take_while(|byte| *byte == b'.').count();
        (offset <= reach).then_some((chain, start, end))
    })
}

/// The member chain written from `start` as its dotted name, and where it ends; `None` unless a name
/// starts there.
pub(crate) fn chain_from(text: &str, start: usize) -> Option<(Cow<'_, str>, usize)> {
    let members = members(text, start);
    let end = members.last()?.1;
    let written = &text[start..end];
    let chain = if written.contains('[') {
        Cow::Owned(members.iter().map(|(member, _)| *member).collect::<Vec<_>>().join("."))
    } else {
        Cow::Borrowed(written)
    };
    Some((chain, end))
}

/// The members of the chain written from `start`, each with where it ends as written: `color`,
/// `brand` and `500` in `color.brand.500`, `color.brand[500]` and `color["brand"]["500"]`. Empty
/// unless a name starts at `start`.
pub(crate) fn members(text: &str, start: usize) -> Vec<(&str, usize)> {
    let bytes = text.as_bytes();
    let word = |at: usize| at + bytes[at..].iter().take_while(|byte| is_word(**byte)).count();
    let mut out = Vec::new();
    if !bytes.get(start).is_some_and(|byte| byte.is_ascii_alphabetic() || matches!(byte, b'_' | b'$')) {
        return out;
    }
    let mut at = word(start);
    out.push((&text[start..at], at));
    loop {
        // `(member start, member end, chain end)`.
        let member = match bytes.get(at) {
            Some(b'.') => {
                let end = word(at + 1);
                (end > at + 1).then_some((at + 1, end, end))
            }
            Some(b'[') => bracketed(text, at + 1),
            _ => None,
        };
        let Some((from, to, end)) = member else { return out };
        out.push((&text[from..to], end));
        at = end;
    }
}

/// The member a literal in brackets names, read from just after the `[`: a number (`4`, `0.5`) or a
/// quoted string with no escape in it, as `(member start, member end, after the ])`.
fn bracketed(text: &str, at: usize) -> Option<(usize, usize, usize)> {
    let bytes = text.as_bytes();
    match *bytes.get(at)? {
        quote @ (b'"' | b'\'') => {
            let close = at + 1 + text[at + 1..].find([quote as char, '\\', '\n'])?;
            (bytes[close] == quote && bytes.get(close + 1) == Some(&b']')).then_some((at + 1, close, close + 2))
        }
        _ => {
            let close = at + bytes[at..].iter().take_while(|byte| byte.is_ascii_digit() || **byte == b'.').count();
            (close > at && bytes.get(close) == Some(&b']')).then_some((at, close, close + 1))
        }
    }
}

/// The string literal around the cursor on its line: `(content start, content end, quote)`.
pub fn string_at(text: &str, offset: usize) -> Option<(usize, usize, u8)> {
    let bytes = text.as_bytes();
    let offset = floor_char_boundary(text, offset.min(bytes.len()));
    let line_start = text[..offset].rfind('\n').map_or(0, |index| index + 1);
    let mut open: Option<(usize, u8)> = None;
    let mut index = line_start;
    while index < offset {
        let byte = bytes[index];
        match open {
            Some(_) if byte == b'\\' => index += 1,
            Some((_, quote)) if byte == quote => open = None,
            None if matches!(byte, b'"' | b'\'' | b'`') => open = Some((index + 1, byte)),
            _ => {}
        }
        index += 1;
    }
    let (start, quote) = open?;
    let mut end = offset;
    while end < bytes.len() && bytes[end] != quote && bytes[end] != b'\n' {
        end += if bytes[end] == b'\\' { 2 } else { 1 };
    }
    Some((start, end.min(bytes.len()), quote))
}

/// What a string literal is in a style object.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Slot {
    /// A key: a property, a condition or a pseudo-element. `nested` is true inside a property's
    /// conditional value, the one place a condition compiles.
    Key { nested: bool },
    /// The value of a property (kebab-case), possibly inside its conditional value.
    Value { property: String },
    /// Neither (a call argument, JSX text).
    Other,
}

/// Classifies the string opened at `quote` by reading backwards: what comes before it, and the
/// enclosing keys.
pub fn slot_of(text: &str, quote: usize) -> Slot {
    let before = text[..quote].trim_end();
    match before.as_bytes().last() {
        Some(b'{' | b',' | b'[') => Slot::Key { nested: in_property_value(text, before.len()) },
        Some(b':') => {
            let key_end = before.len() - 1;
            let mut key = key_before(text, key_end);
            let mut from = key_end;
            // A computed key inside a property's value is a condition whatever it is called (`[md]`).
            let computed = |from: usize| {
                let key = text[..from].trim_end().trim_end_matches(':').trim_end();
                key.ends_with(']') && in_property_value(text, from)
            };
            // A condition's value belongs to the property whose value object holds it.
            while key.as_deref().is_some_and(is_condition) || computed(from) {
                match enclosing(text, from) {
                    Some((brace, outer)) => {
                        key = outer;
                        from = brace;
                    }
                    None => return Slot::Other,
                }
            }
            match key {
                Some(key) if !is_structural(&key) => Slot::Value { property: kirana_shared::kebab_case(&key) },
                _ => Slot::Other,
            }
        }
        _ => Slot::Other,
    }
}

/// The innermost call whose arguments hold `at`, through the objects, arrays and computed keys
/// between: its callee as written (`css`, `k.css`, empty for a parenthesised expression) and where
/// the callee starts. `None` when `at` is in no call's arguments. Read from the text alone, which
/// mid-edit often does not compile.
pub fn enclosing_call(text: &str, at: usize) -> Option<(&str, usize)> {
    let bytes = text.as_bytes();
    let mut depth = 0usize;
    let mut index = at.min(bytes.len());
    while index > 0 {
        index -= 1;
        match bytes[index] {
            b')' | b']' | b'}' => depth += 1,
            b'(' | b'[' | b'{' if depth > 0 => depth -= 1,
            b'(' => {
                let before = text[..index].trim_end();
                let is_part = |byte: &u8| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$' | b'.');
                let start = before.len() - before.bytes().rev().take_while(is_part).count();
                return Some((&before[start..], start));
            }
            _ => {}
        }
    }
    None
}

/// A key that names a condition rather than a property.
fn is_condition(key: &str) -> bool {
    key == "base"
        || key.starts_with([':', '@', '[', '&'])
        || key.contains(".within(")
        || key.contains(".parent(")
        || key.contains(".after(")
        || key.contains(".nearest(")
}

/// A key that holds a style object (pseudo-element, `select.*`), not a property's value.
fn is_structural(key: &str) -> bool {
    key.starts_with("::") || key.starts_with("select.")
}

/// Whether the object enclosing `at` is a property's value, through the condition objects between
/// (`color: { ":hover": { … } }`). A style's own object, a pseudo-element's, a `select.*` target's
/// and a recipe's parts (`base`, a variant's options) are not: a condition there does not compile.
fn in_property_value(text: &str, mut at: usize) -> bool {
    loop {
        let (brace, key) = match enclosing(text, at) {
            Some((brace, Some(key))) => (brace, key),
            _ => return false,
        };
        match key {
            key if is_structural(&key) => return false,
            key if key.starts_with("--") || kirana_css_data::is_known_property(&kirana_shared::kebab_case(&key)) => {
                return true;
            }
            // A condition, a computed key (`[md]`) or a recipe's part: the object around it decides.
            _ => at = brace,
        }
    }
}

/// The unmatched `{` before `at`, and the key its object is the value of.
pub(crate) fn enclosing(text: &str, at: usize) -> Option<(usize, Option<String>)> {
    let bytes = text.as_bytes();
    let mut depth = 0usize;
    let mut index = at;
    while index > 0 {
        index -= 1;
        match bytes[index] {
            b'}' => depth += 1,
            b'{' if depth == 0 => {
                let before = text[..index].trim_end();
                let key = before.strip_suffix(':').and_then(|rest| key_before(text, rest.len()));
                return Some((index, key));
            }
            b'{' => depth -= 1,
            _ => {}
        }
    }
    None
}

/// The key written just before the colon at `colon` (`width`, `"width"`, `[":hover"]`,
/// `[card.within(":hover")]`).
fn key_before(text: &str, colon: usize) -> Option<String> {
    let before = text[..colon].trim_end();
    let bytes = before.as_bytes();
    match bytes.last()? {
        &quote @ (b'"' | b'\'') => {
            let quote = quote as char;
            let open = before[..before.len() - 1].rfind(quote)?;
            Some(before[open + 1..before.len() - 1].to_owned())
        }
        b']' => {
            let mut depth = 0usize;
            for (index, byte) in bytes.iter().enumerate().rev() {
                match byte {
                    b']' => depth += 1,
                    b'[' => {
                        depth -= 1;
                        if depth == 0 {
                            let inner = before[index + 1..before.len() - 1].trim();
                            return Some(inner.trim_matches(|c| c == '"' || c == '\'' || c == '`').to_owned());
                        }
                    }
                    _ => {}
                }
            }
            None
        }
        _ => {
            let start = before
                .rfind(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '$'))
                .map_or(0, |index| index + 1);
            (start < before.len()).then(|| before[start..].to_owned())
        }
    }
}

/// The ranges of a script that are no code, in order: comments, and strings and template literals
/// outside their `${…}`. A string ends at its line's end, so a stray quote (an apostrophe in JSX
/// text) hides no more than its line.
pub fn inert_ranges(text: &str) -> Vec<(usize, usize)> {
    let bytes = text.as_bytes();
    let line_end = |from: usize| text[from..].find('\n').map_or(text.len(), |at| from + at);
    let mut out = Vec::new();
    // The brace depth each open `${` was at, innermost last: its `}` resumes the template.
    let mut templates: Vec<usize> = Vec::new();
    let mut depth = 0usize;
    let mut at = 0;
    while at < bytes.len() {
        let (start, end) = match (bytes[at], bytes.get(at + 1)) {
            (b'/', Some(b'/')) => (at, line_end(at)),
            (b'/', Some(b'*')) => (at, text[at + 2..].find("*/").map_or(text.len(), |close| at + 2 + close + 2)),
            (quote @ (b'"' | b'\''), _) => {
                let mut end = at + 1;
                while end < bytes.len() && bytes[end] != quote && bytes[end] != b'\n' {
                    end += if bytes[end] == b'\\' { 2 } else { 1 };
                }
                (at, (end + 1).min(bytes.len()))
            }
            (b'`', _) => template(bytes, at, &mut templates, depth),
            (b'}', _) if templates.last() == Some(&depth) => {
                templates.pop();
                template(bytes, at, &mut templates, depth)
            }
            (byte, _) => {
                match byte {
                    b'{' => depth += 1,
                    b'}' => depth = depth.saturating_sub(1),
                    _ => {}
                }
                at += 1;
                continue;
            }
        };
        out.push((start, end));
        at = end;
    }
    out
}

/// The text of a template literal from its opening backtick, or from the `}` closing one of its
/// `${…}`, to its closing backtick or its next `${`, which opens code at `depth`.
fn template(bytes: &[u8], from: usize, templates: &mut Vec<usize>, depth: usize) -> (usize, usize) {
    let mut end = from + 1;
    while end < bytes.len() {
        match bytes[end] {
            b'\\' => end += 2,
            b'`' => return (from, end + 1),
            b'$' if bytes.get(end + 1) == Some(&b'{') => {
                templates.push(depth);
                return (from, end + 2);
            }
            _ => end += 1,
        }
    }
    (from, bytes.len())
}
