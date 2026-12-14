//! The stylesheet's source map (version 3, KRN-OUT-012): where each rule of the final text starts,
//! read back out of that text, and the map's encoding.
//!
//! The places are found in the text the host serves, after lowering and minifying, rather than
//! recorded while the writer prints: Lightning CSS reprints a lowered stylesheet, and whatever a pass
//! changes in the final text, the places are read from what it left. A build that asks for no map
//! runs none of this.

/// A place in a stylesheet's text that a source map points from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Place<'a> {
    /// The byte offset in the text.
    pub offset: usize,
    pub kind: PlaceKind<'a>,
}

/// What starts at a [`Place`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlaceKind<'a> {
    /// One selector of a style rule's list, as written; `first` for the first of the list.
    Selector { text: &'a str, first: bool },
    /// A declaration in a block: its property or descriptor name.
    Declaration(&'a str),
    /// An at-rule, from its `@` to its block or its `;`.
    AtRule(&'a str),
}

/// Every place of `css`, in the order of the text: each at-rule, each selector of each style rule,
/// and each declaration. Strings, comments, escapes and anything inside parentheses or brackets
/// start nothing, as CSS parses them.
pub fn places(css: &str) -> Vec<Place<'_>> {
    let bytes = css.as_bytes();
    let mut out = Vec::new();
    let mut at = 0;
    loop {
        at = skip_blank(bytes, at);
        if at >= bytes.len() {
            return out;
        }
        if bytes[at] == b'}' {
            at += 1;
            continue;
        }
        let start = at;
        let (end, stop) = scan(bytes, at, bytes.len(), b"{;}");
        let text = css[start..end].trim_end();
        if stop == Some(b'{') {
            if text.starts_with('@') {
                out.push(Place { offset: start, kind: PlaceKind::AtRule(text) });
            } else {
                selectors(css, start, end, &mut out);
            }
            at = end + 1;
            continue;
        }
        if text.starts_with('@') {
            out.push(Place { offset: start, kind: PlaceKind::AtRule(text) });
        } else if !text.is_empty() {
            let name = text.split(':').next().unwrap_or_default().trim_end();
            out.push(Place { offset: start, kind: PlaceKind::Declaration(name) });
        }
        // A `}` closes the block on the next turn.
        at = if stop == Some(b';') { end + 1 } else { end };
    }
}

/// The selectors of the list `css[start..end]`, split at its top-level commas.
fn selectors<'a>(css: &'a str, start: usize, end: usize, out: &mut Vec<Place<'a>>) {
    let bytes = css.as_bytes();
    let mut at = start;
    let mut first = true;
    while at < end {
        let piece = skip_blank(bytes, at).min(end);
        let (stop, _) = scan(bytes, piece, end, b",");
        let text = css[piece..stop].trim_end();
        out.push(Place { offset: piece, kind: PlaceKind::Selector { text, first } });
        first = false;
        at = stop + 1;
    }
}

/// Whitespace and comments from `at` on: where the next thing starts.
fn skip_blank(bytes: &[u8], mut at: usize) -> usize {
    loop {
        while at < bytes.len() && bytes[at].is_ascii_whitespace() {
            at += 1;
        }
        if !bytes[at..].starts_with(b"/*") {
            return at;
        }
        at = comment_end(bytes, at);
    }
}

/// Past the comment opening at `at`, or the end of the text when it is never closed.
fn comment_end(bytes: &[u8], at: usize) -> usize {
    bytes[at + 2..].windows(2).position(|pair| pair == b"*/").map_or(bytes.len(), |found| at + 2 + found + 2)
}

/// The first of `stops` from `at`, before `end`, outside strings, comments, escapes, parentheses and
/// brackets: its offset and the byte, or `end` and `None`.
fn scan(bytes: &[u8], mut at: usize, end: usize, stops: &[u8]) -> (usize, Option<u8>) {
    let mut depth = 0usize;
    while at < end {
        let byte = bytes[at];
        match byte {
            _ if depth == 0 && stops.contains(&byte) => return (at, Some(byte)),
            b'\\' => at += 1,
            b'"' | b'\'' => {
                at = string_end(bytes, at, end);
                continue;
            }
            b'/' if bytes.get(at + 1) == Some(&b'*') => {
                at = comment_end(bytes, at);
                continue;
            }
            b'(' | b'[' => depth += 1,
            b')' | b']' => depth = depth.saturating_sub(1),
            _ => {}
        }
        at += 1;
    }
    (end, None)
}

/// Past the string whose quote is at `at`, or `end` when it is not closed before it.
fn string_end(bytes: &[u8], mut at: usize, end: usize) -> usize {
    let quote = bytes[at];
    at += 1;
    while at < end && bytes[at] != quote {
        at += if bytes[at] == b'\\' { 2 } else { 1 };
    }
    (at + 1).min(end)
}

/// The class a selector's first `.name` gives that `known` knows, read left to right: an atom's
/// own class wherever its selector puts it (`.k…:where(.r… *)`, `:where(.km-dark) .k…`).
pub fn class_in(selector: &str, known: impl Fn(&str) -> bool) -> Option<&str> {
    let bytes = selector.as_bytes();
    let mut at = 0;
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 2,
            // An attribute selector or a string names no class.
            b'[' => at = scan(bytes, at + 1, bytes.len(), b"]").0 + 1,
            b'"' | b'\'' => at = string_end(bytes, at, bytes.len()),
            b'.' => {
                let start = at + 1;
                let mut end = start;
                while end < bytes.len() && (bytes[end].is_ascii_alphanumeric() || matches!(bytes[end], b'_' | b'-')) {
                    end += 1;
                }
                let class = &selector[start..end];
                if !class.is_empty() && known(class) {
                    return Some(class);
                }
                at = end;
            }
            _ => at += 1,
        }
    }
    None
}

/// Where a mapping points: a source, and a line and column in it, both from 0, the column in UTF-16
/// code units as browsers count it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Original {
    pub source: u32,
    pub line: u32,
    pub column: u32,
}

/// A source map of one stylesheet, its generated places held as byte offsets in the text until it is
/// written ([`SourceMap::to_json`]), so that a pass that edits the text moves them with
/// [`SourceMap::shift`] and nothing else.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SourceMap {
    /// The source files, as the map names them.
    pub sources: Vec<String>,
    /// Each source's text, in the order of `sources`, when the map carries them.
    pub contents: Option<Vec<String>>,
    /// Each mapping: where it starts in the text, and what it points to, `None` for a place no
    /// source wrote (the place before it then stops there).
    pub mappings: Vec<(usize, Option<Original>)>,
}

impl SourceMap {
    /// Moves every mapping at or after byte `from` by `delta` bytes: what a pass over the finished
    /// text calls when it inserts (`delta > 0`) or removes bytes at `from`.
    pub fn shift(&mut self, from: usize, delta: isize) {
        for (offset, _) in &mut self.mappings {
            if *offset >= from {
                *offset = offset.saturating_add_signed(delta);
            }
        }
    }

    /// The map as JSON, for `css`, the text it maps (as it stands after every [`SourceMap::shift`]),
    /// and `file`, the stylesheet's name beside the map.
    pub fn to_json(&self, css: &str, file: Option<&str>) -> String {
        let mut json = String::from("{\"version\":3,");
        if let Some(file) = file {
            json.push_str("\"file\":");
            push_string(&mut json, file);
            json.push(',');
        }
        json.push_str("\"sources\":[");
        push_list(&mut json, &self.sources);
        json.push(']');
        if let Some(contents) = &self.contents {
            json.push_str(",\"sourcesContent\":[");
            push_list(&mut json, contents);
            json.push(']');
        }
        json.push_str(",\"names\":[],\"mappings\":\"");
        json.push_str(&self.encode(css));
        json.push_str("\"}");
        json
    }

    /// The `mappings` field: one group per line of `css`, each segment relative to the one before.
    fn encode(&self, css: &str) -> String {
        let mut mappings = self.mappings.clone();
        mappings.sort_by_key(|(offset, _)| *offset);
        let mut out = String::new();
        let (mut column, mut walked) = (0u32, 0usize);
        let (mut previous_column, mut previous) = (0i64, Original { source: 0, line: 0, column: 0 });
        let mut first_in_line = true;
        for (offset, original) in mappings {
            let offset = offset.min(css.len());
            for character in css[walked..offset].chars() {
                if character == '\n' {
                    out.push(';');
                    column = 0;
                    previous_column = 0;
                    first_in_line = true;
                } else {
                    column += character.len_utf16() as u32;
                }
            }
            walked = offset;
            if !first_in_line {
                out.push(',');
            }
            first_in_line = false;
            vlq(&mut out, i64::from(column) - previous_column);
            previous_column = i64::from(column);
            if let Some(original) = original {
                vlq(&mut out, i64::from(original.source) - i64::from(previous.source));
                vlq(&mut out, i64::from(original.line) - i64::from(previous.line));
                vlq(&mut out, i64::from(original.column) - i64::from(previous.column));
                previous = original;
            }
        }
        out
    }
}

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// One base-64 VLQ number.
fn vlq(out: &mut String, value: i64) {
    let mut rest = if value < 0 { ((-value) << 1) | 1 } else { value << 1 } as u64;
    loop {
        let mut digit = (rest & 31) as usize;
        rest >>= 5;
        if rest > 0 {
            digit |= 32;
        }
        out.push(BASE64[digit] as char);
        if rest == 0 {
            return;
        }
    }
}

fn push_list(json: &mut String, items: &[String]) {
    for (index, item) in items.iter().enumerate() {
        if index > 0 {
            json.push(',');
        }
        push_string(json, item);
    }
}

/// `text` as a JSON string.
fn push_string(json: &mut String, text: &str) {
    json.push('"');
    for character in text.chars() {
        match character {
            '"' => json.push_str("\\\""),
            '\\' => json.push_str("\\\\"),
            '\n' => json.push_str("\\n"),
            '\r' => json.push_str("\\r"),
            '\t' => json.push_str("\\t"),
            control if (control as u32) < 0x20 => json.push_str(&format!("\\u{:04x}", control as u32)),
            other => json.push(other),
        }
    }
    json.push('"');
}

/// One decoded segment of a `mappings` field: its generated column and, for a mapped segment, the
/// original source, line and column, all absolute.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Segment {
    pub column: u32,
    pub original: Option<Original>,
}

/// A `mappings` field decoded, one list of segments per generated line: what a test or a tool reads
/// a map back with. `None` when the field is not one this module writes.
pub fn decode(mappings: &str) -> Option<Vec<Vec<Segment>>> {
    let mut lines = Vec::new();
    let mut previous = [0i64; 4];
    for line in mappings.split(';') {
        let mut segments = Vec::new();
        previous[0] = 0;
        for segment in line.split(',').filter(|segment| !segment.is_empty()) {
            let fields = vlq_fields(segment)?;
            if fields.len() != 1 && fields.len() != 4 {
                return None;
            }
            for (slot, field) in previous.iter_mut().zip(&fields) {
                *slot += field;
            }
            let number = |value: i64| u32::try_from(value).ok();
            let original = if fields.len() == 4 {
                Some(Original {
                    source: number(previous[1])?,
                    line: number(previous[2])?,
                    column: number(previous[3])?,
                })
            } else {
                None
            };
            segments.push(Segment { column: number(previous[0])?, original });
        }
        lines.push(segments);
    }
    Some(lines)
}

/// The numbers of one segment.
fn vlq_fields(segment: &str) -> Option<Vec<i64>> {
    let mut fields = Vec::new();
    let (mut value, mut shift) = (0i64, 0u32);
    for byte in segment.bytes() {
        let digit = BASE64.iter().position(|known| *known == byte)? as i64;
        value |= (digit & 31) << shift;
        if digit & 32 == 0 {
            fields.push(if value & 1 == 1 { -(value >> 1) } else { value >> 1 });
            (value, shift) = (0, 0);
        } else {
            shift += 5;
        }
    }
    (shift == 0).then_some(fields)
}

/// Where each line of a source starts, to place byte offsets as a map does: lines from 0, columns
/// in UTF-16 code units.
pub struct Lines(Vec<usize>);

impl Lines {
    pub fn new(text: &str) -> Self {
        Self(std::iter::once(0).chain(text.match_indices('\n').map(|(at, _)| at + 1)).collect())
    }

    /// The line and column of byte `offset` in `text`, the text the lines were found in.
    pub fn position(&self, text: &str, offset: usize) -> (u32, u32) {
        let offset = offset.min(text.len());
        let line = self.0.partition_point(|start| *start <= offset) - 1;
        let column = text[self.0[line]..offset].encode_utf16().count();
        (line as u32, column as u32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(css: &str) -> Vec<(usize, PlaceKind<'_>)> {
        places(css).into_iter().map(|place| (place.offset, place.kind)).collect()
    }

    #[test]
    fn places_are_read_from_minified_text() {
        let css = "@layer a,b;@layer kirana.atoms{.k1,.k2:where(.r1 *){color:red}@media (width>=40rem){.k3{a:b;c:d}}}";
        assert_eq!(
            kinds(css),
            vec![
                (0, PlaceKind::AtRule("@layer a,b")),
                (11, PlaceKind::AtRule("@layer kirana.atoms")),
                (31, PlaceKind::Selector { text: ".k1", first: true }),
                (35, PlaceKind::Selector { text: ".k2:where(.r1 *)", first: false }),
                (52, PlaceKind::Declaration("color")),
                (62, PlaceKind::AtRule("@media (width>=40rem)")),
                (84, PlaceKind::Selector { text: ".k3", first: true }),
                (88, PlaceKind::Declaration("a")),
                (92, PlaceKind::Declaration("c")),
            ]
        );
    }

    #[test]
    fn places_are_read_from_indented_text() {
        let css = "/* a */\n:root {\n  --a: 1;\n}\n.x, \n  .y {\n  color: red;\n}\n";
        assert_eq!(
            kinds(css),
            vec![
                (8, PlaceKind::Selector { text: ":root", first: true }),
                (18, PlaceKind::Declaration("--a")),
                (28, PlaceKind::Selector { text: ".x", first: true }),
                (35, PlaceKind::Selector { text: ".y", first: false }),
                (42, PlaceKind::Declaration("color")),
            ]
        );
    }

    #[test]
    fn strings_comments_escapes_and_brackets_start_nothing() {
        let css = r#".a\{b[data-x="{,}"]{content:"};{";background:url(x;y)/*;}*/;}"#;
        assert_eq!(
            kinds(css),
            vec![
                (0, PlaceKind::Selector { text: r#".a\{b[data-x="{,}"]"#, first: true }),
                (20, PlaceKind::Declaration("content")),
                (34, PlaceKind::Declaration("background")),
            ]
        );
        // An empty statement, an escaped quote in a string, and a comment never closed.
        assert_eq!(
            kinds(r#"a{;b:"\"";}/* open"#),
            vec![(0, PlaceKind::Selector { text: "a", first: true }), (3, PlaceKind::Declaration("b"))]
        );
        assert_eq!(
            kinds(".a{b:c /* open"),
            vec![(0, PlaceKind::Selector { text: ".a", first: true }), (3, PlaceKind::Declaration("b"))]
        );
        assert_eq!(kinds(""), vec![]);
    }

    #[test]
    fn a_selector_s_class_is_the_first_one_known() {
        let atoms = |class: &str| class.starts_with('k');
        assert_eq!(class_in(".k1:where(.r *)", atoms), Some("k1"));
        assert_eq!(class_in(":where(.m-dark) .k2", atoms), Some("k2"));
        assert_eq!(class_in(r#"[data-k=".k3"] .\.k4 .k5"#, atoms), Some("k5"));
        assert_eq!(class_in(r#"a[title="x"]:is(.r, 'x')"#, atoms), None);
        assert_eq!(class_in(".", atoms), None);
    }

    #[test]
    fn a_map_encodes_and_decodes_position_by_position() {
        let css = ".a{x:y}\n.b{\u{e9}:z}.c{}";
        let map = SourceMap {
            sources: vec!["src/a \"q\".ts".to_owned(), "b.ts".to_owned()],
            contents: Some(vec!["line\n\ttab\r\u{1}\\".to_owned(), String::new()]),
            mappings: vec![
                (0, Some(Original { source: 0, line: 3, column: 4 })),
                (3, None),
                (8, Some(Original { source: 1, line: 0, column: 0 })),
                (11, Some(Original { source: 1, line: 70, column: 2 })),
                (16, Some(Original { source: 0, line: 1, column: 1 })),
            ],
        };
        let json = map.to_json(css, Some("out.css"));
        assert_eq!(
            json,
            r#"{"version":3,"file":"out.css","sources":["src/a \"q\".ts","b.ts"],"sourcesContent":["line\n\ttab\r\u0001\\",""],"names":[],"mappings":"AAGI,G;ACHJ,GAsEE,IDrED"}"#
        );
        let mappings = json.split("\"mappings\":\"").nth(1).unwrap().trim_end_matches("\"}");
        let decoded = decode(mappings).unwrap();
        let at = |source, line, column| Some(Original { source, line, column });
        assert_eq!(
            decoded,
            vec![
                vec![Segment { column: 0, original: at(0, 3, 4) }, Segment { column: 3, original: None }],
                vec![
                    Segment { column: 0, original: at(1, 0, 0) },
                    Segment { column: 3, original: at(1, 70, 2) },
                    // `é` is one UTF-16 unit and two bytes.
                    Segment { column: 7, original: at(0, 1, 1) },
                ],
            ]
        );
        // No file, no contents, no mapping.
        assert_eq!(SourceMap::default().to_json("", None), r#"{"version":3,"sources":[],"names":[],"mappings":""}"#);
    }

    #[test]
    fn a_shift_moves_what_follows_an_edit() {
        let mut map = SourceMap { mappings: vec![(0, None), (5, None), (9, None)], ..SourceMap::default() };
        // One byte inserted at offset 5: the mapping there and the one after it move.
        map.shift(5, 1);
        assert_eq!(map.mappings, vec![(0, None), (6, None), (10, None)]);
        map.shift(10, -3);
        assert_eq!(map.mappings, vec![(0, None), (6, None), (7, None)]);
        // A mapping past the end of the text is written at its end.
        map.shift(7, 100);
        assert_eq!(
            decode(&map.encode("abcdefgh")).unwrap(),
            vec![vec![
                Segment { column: 0, original: None },
                Segment { column: 6, original: None },
                Segment { column: 8, original: None },
            ]]
        );
    }

    #[test]
    fn a_mapping_field_this_module_does_not_write_is_refused() {
        assert_eq!(decode("AA"), None);
        assert_eq!(decode("A!"), None);
        assert_eq!(decode("g"), None);
        assert_eq!(decode("D"), None);
        assert_eq!(decode("ADAA"), None);
        assert_eq!(decode("AADA"), None);
        assert_eq!(decode("AAAD"), None);
        assert_eq!(decode(""), Some(vec![vec![]]));
    }

    #[test]
    fn lines_place_offsets_in_utf16() {
        let text = "a\n\u{1f600}b\nc";
        let lines = Lines::new(text);
        assert_eq!(lines.position(text, 0), (0, 0));
        assert_eq!(lines.position(text, 6), (1, 2));
        assert_eq!(lines.position(text, 8), (2, 0));
        assert_eq!(lines.position(text, 99), (2, 1));
    }
}
