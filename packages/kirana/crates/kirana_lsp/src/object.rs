//! Object literals read from the text: where each entry's key and value are written, for the edits
//! that move or rename an entry (KRN-DX-007), which keep everything else as the author wrote it.

use crate::text::{inert_ranges, is_word};

/// Where an entry's key and its value are.
pub(crate) type Pair = ((usize, usize), (usize, usize));

/// One entry of an object literal, its places as byte ranges of the text.
pub(crate) struct Entry {
    /// The whole entry, without the comma after it.
    pub span: (usize, usize),
    /// The key as written, quotes or brackets included, and its value; `None` for a spread, a
    /// shorthand (`{ color }`) or a method.
    pub pair: Option<Pair>,
}

/// An object literal: its entries, and where its `}` is.
pub(crate) struct Object {
    pub entries: Vec<Entry>,
    pub close: usize,
    /// Whether a comment is written in it, which an edit moving an entry could lose.
    pub commented: bool,
}

/// The object literal opened by the `{` at `open`; `None` when it is not closed or `open` is no `{`.
pub(crate) fn object_at(text: &str, open: usize) -> Option<Object> {
    let bytes = text.as_bytes();
    if bytes.get(open) != Some(&b'{') {
        return None;
    }
    // Strings and comments are found from the brace, so text before it cannot unbalance them.
    let inert: Vec<(usize, usize)> =
        inert_ranges(&text[open..]).into_iter().map(|(from, to)| (open + from, open + to)).collect();
    let mut skipped = inert.iter().peekable();
    let mut object = Object { entries: Vec::new(), close: open, commented: false };
    // The entry being read: where its first character and its colon are.
    let (mut start, mut colon) = (None, None);
    let mut end = open + 1;
    let mut depth = 0usize;
    let mut at = open + 1;
    while at < bytes.len() {
        if let Some((from, to)) = skipped.next_if(|(from, _)| *from == at) {
            at = *to;
            if bytes[*from] == b'/' {
                object.commented = true;
            } else {
                start.get_or_insert(*from);
                end = at;
            }
            continue;
        }
        let byte = bytes[at];
        let closes = byte == b'}' && depth == 0;
        if closes || (byte == b',' && depth == 0) {
            if let Some(start) = start.take() {
                object.entries.push(entry(text, start, end, colon.take()));
            }
            if closes {
                object.close = at;
                return Some(object);
            }
        } else if !byte.is_ascii_whitespace() {
            match byte {
                b'(' | b'[' | b'{' => depth += 1,
                b')' | b']' | b'}' => depth = depth.saturating_sub(1),
                b':' if depth == 0 => colon = colon.or(Some(at)),
                _ => {}
            }
            start.get_or_insert(at);
            end = at + 1;
        }
        at += 1;
    }
    None
}

fn entry(text: &str, start: usize, end: usize, colon: Option<usize>) -> Entry {
    let pair = colon.filter(|_| !text[start..end].starts_with("...")).map(|colon| {
        let key = (start, start + text[start..colon].trim_end().len());
        let value = &text[colon + 1..end];
        (key, (end - value.trim_start().len(), end))
    });
    Entry { span: (start, end), pair }
}

/// The name a key is written for: `color`, `"color"` and `4` name themselves; `None` for a computed
/// key, a method's or one with an escape in it.
pub(crate) fn key_name(key: &str) -> Option<&str> {
    let quoted = ['"', '\''].iter().find_map(|quote| key.strip_prefix(*quote)?.strip_suffix(*quote));
    match quoted {
        Some(name) => (!name.contains('\\')).then_some(name),
        None => key.bytes().all(|byte| is_word(byte) || byte == b'.').then_some(key),
    }
}

/// How a member called `name` is read off the object holding it: `.md`, `[4]`, `["1.5"]`.
pub(crate) fn member_text(name: &str, quote: char) -> String {
    match key_text(name, quote) {
        key if key.starts_with(|first: char| first.is_ascii_digit() || first == quote) => format!("[{key}]"),
        key => format!(".{key}"),
    }
}

/// How `name` is written as a key: as it is for an identifier or a whole number, else quoted.
pub(crate) fn key_text(name: &str, quote: char) -> String {
    let identifier = !name.starts_with(|first: char| first.is_ascii_digit()) && name.bytes().all(is_word);
    // A number JavaScript prints as it is written: `05` and one past its precision are other keys.
    let whole =
        name.bytes().all(|byte| byte.is_ascii_digit()) && name.len() <= 15 && (name == "0" || !name.starts_with('0'));
    if identifier || whole { name.to_owned() } else { format!("{quote}{name}{quote}") }
}
