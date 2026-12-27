//! Writes a module's code and its source map in one walk over the source.
//!
//! Both are the same few kinds of text in the same order: source kept as it is, a range replaced, and
//! the runtime's import. A segment is written to the map as its place is reached, so a compile holds
//! no list of chunks and none of segments, which cost more than the text they described.

/// A range of the source, by byte offset, and the text that takes its place.
pub(crate) struct Replaced {
    pub start: u32,
    pub end: u32,
    pub text: String,
}

/// `source` with every range of `replaced` (in order, none overlapping or empty) written as its text
/// and `inserted` placed at its offset, which is inside no range. `path` asks for the map as well,
/// and is what it names its source.
///
/// The map is version 3, holds the source, and has a segment at the start of each word and at every
/// other character of the text it keeps, and at the start of each line of a replacement: precise
/// enough for a breakpoint, a coverage tool and the next tool's map. The import maps to nothing.
pub(crate) fn rewrite(
    source: &str,
    replaced: &[Replaced],
    mut inserted: Option<(u32, String)>,
    path: Option<&str>,
) -> (String, Option<String>) {
    let grown: usize = replaced.iter().map(|range| range.text.len()).sum();
    let mut code = String::with_capacity(source.len() + grown + inserted.as_ref().map_or(0, |(_, text)| text.len()));
    let mut map = path.map(|path| Map::new(source, path));
    let mut cursor = 0;
    let end = Replaced { start: source.len() as u32, end: source.len() as u32, text: String::new() };
    for range in replaced.iter().chain([&end]) {
        if let Some((at, text)) = inserted.take_if(|(at, _)| *at <= range.start) {
            let kept = &source[cursor..at as usize];
            code.push_str(kept);
            code.push_str(&text);
            if let Some(map) = &mut map {
                map.keep(kept);
                map.skip_generated(&text);
            }
            cursor = at as usize;
        }
        let kept = &source[cursor..range.start as usize];
        code.push_str(kept);
        code.push_str(&range.text);
        if let Some(map) = &mut map {
            map.keep(kept);
            map.replace(&source[range.start as usize..range.end as usize], &range.text);
        }
        cursor = range.end as usize;
    }
    (code, map.map(Map::finish))
}

/// A place in a text: a line, and a column in UTF-16 units, as a source map counts them.
#[derive(Clone, Copy, Default)]
struct Place {
    line: u32,
    column: u32,
}

impl Place {
    /// The place after `text`, which starts here.
    fn after(self, text: &str) -> Self {
        match memchr::memrchr(b'\n', text.as_bytes()) {
            None => Self { column: self.column + utf16_len(text), ..self },
            Some(last) => Self {
                line: self.line + memchr::memchr_iter(b'\n', text.as_bytes()).count() as u32,
                column: utf16_len(&text[last + 1..]),
            },
        }
    }
}

/// The UTF-16 units of `text`: one for each character, and one more for each past the first plane.
fn utf16_len(text: &str) -> u32 {
    if text.is_ascii() {
        return text.len() as u32;
    }
    text.bytes().map(|byte| u32::from(byte & 0xC0 != 0x80) + u32::from(byte >= 0xF0)).sum()
}

/// What a byte of kept text does to the map.
#[derive(Clone, Copy, PartialEq)]
enum Class {
    /// Part of a word: only its first character has a segment.
    Word,
    /// Any other character: it has a segment of its own.
    Other,
    Newline,
    /// The first byte of a character past ASCII, read whole to tell which it is.
    Wide,
}

const CLASSES: [Class; 256] = {
    let mut classes = [Class::Other; 256];
    let mut byte = 0;
    while byte < 256 {
        if (byte as u8).is_ascii_alphanumeric() || byte as u8 == b'_' {
            classes[byte] = Class::Word;
        } else if byte as u8 == b'\n' {
            classes[byte] = Class::Newline;
        } else if byte >= 128 {
            classes[byte] = Class::Wide;
        }
        byte += 1;
    }
    classes
};

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// The segment most kept text writes, by its distance from the one before: both columns move by it,
/// and neither the source nor its line changes. Past the last, the numbers take two digits.
const STEPS: [[u8; 5]; 16] = {
    let mut steps = [*b",AAAA"; 16];
    let mut distance = 0;
    while distance < 16 {
        steps[distance][1] = BASE64[distance << 1];
        steps[distance][4] = BASE64[distance << 1];
        distance += 1;
    }
    steps
};

/// A source map as JSON, written up to the segment of the place the walk has reached.
struct Map {
    json: Vec<u8>,
    /// Lines written since the last segment, each a `;` once another follows.
    breaks: u32,
    /// Whether a segment is written: the first has no comma.
    started: bool,
    generated: u32,
    original: Place,
    /// The column and the place the last segment holds, which the next is written against.
    last_generated: u32,
    last_original: Place,
}

impl Map {
    fn new(source: &str, path: &str) -> Self {
        // Escaping a text asks for the room its longest form would take, six bytes for each, which is
        // more than the text and its segments come to.
        let mut json = Vec::with_capacity((source.len() + path.len()) * 6 + 256);
        json.extend_from_slice(b"{\"version\":3,\"names\":[],\"sources\":[");
        json_escape_simd::escape_into(path, &mut json);
        json.extend_from_slice(b"],\"sourcesContent\":[");
        json_escape_simd::escape_into(source, &mut json);
        json.extend_from_slice(b"],\"mappings\":\"");
        Self {
            json,
            breaks: 0,
            started: false,
            generated: 0,
            original: Place::default(),
            last_generated: 0,
            last_original: Place::default(),
        }
    }

    fn finish(mut self) -> String {
        self.json.extend_from_slice(b"\"}");
        String::from_utf8(self.json).expect("escaped text and base 64")
    }

    /// Source written as it is.
    fn keep(&mut self, text: &str) {
        let bytes = text.as_bytes();
        // What a byte's index is short of its columns: only a line end and a character past ASCII
        // change them, so a word is walked by its index alone.
        let mut generated = self.generated;
        let mut original = self.original.column;
        // Whether the last segment is on this line in both texts, and in kept text of it.
        let mut level = false;
        let mut in_word = false;
        let mut at = 0;
        while let Some(byte) = bytes.get(at) {
            let mut wide = None;
            let word = match CLASSES[*byte as usize] {
                Class::Newline => {
                    at += 1;
                    self.breaks += 1;
                    self.original.line += 1;
                    generated = 0u32.wrapping_sub(at as u32);
                    original = generated;
                    (level, in_word) = (false, false);
                    continue;
                }
                Class::Word => true,
                Class::Other => false,
                Class::Wide => {
                    let character = text[at..].chars().next().expect("a character starts here");
                    wide = Some(character);
                    character.is_alphanumeric()
                }
            };
            if !(word && in_word) {
                let column = original.wrapping_add(at as u32);
                let distance = column.wrapping_sub(self.last_original.column) as usize;
                if level && distance < STEPS.len() {
                    self.json.extend_from_slice(&STEPS[distance]);
                    self.last_generated += distance as u32;
                    self.last_original.column = column;
                } else {
                    self.generated = generated.wrapping_add(at as u32);
                    self.original.column = column;
                    self.segment();
                    level = true;
                }
            }
            in_word = word;
            at += 1;
            if let Some(character) = wide {
                let short = (character.len_utf8() - character.len_utf16()) as u32;
                at += character.len_utf8() - 1;
                generated = generated.wrapping_sub(short);
                original = original.wrapping_sub(short);
            } else if word {
                at += bytes[at..].iter().take_while(|byte| CLASSES[**byte as usize] == Class::Word).count();
            }
        }
        self.generated = generated.wrapping_add(at as u32);
        self.original.column = original.wrapping_add(at as u32);
    }

    /// `text` written in place of `source`: each of its lines maps to where the source starts.
    fn replace(&mut self, source: &str, text: &str) {
        for line in text.split_inclusive('\n') {
            self.segment();
            self.skip_generated(line);
        }
        self.original = self.original.after(source);
    }

    /// Text written that no source stands for.
    fn skip_generated(&mut self, text: &str) {
        let place = Place { line: 0, column: self.generated }.after(text);
        self.breaks += place.line;
        self.generated = place.column;
    }

    /// Writes a segment for the place reached.
    fn segment(&mut self) {
        if self.breaks > 0 {
            self.json.resize(self.json.len() + self.breaks as usize, b';');
            (self.breaks, self.last_generated) = (0, 0);
        } else if self.started {
            self.json.push(b',');
        }
        self.started = true;
        self.number(self.generated, self.last_generated);
        // The one source.
        self.json.push(b'A');
        self.number(self.original.line, self.last_original.line);
        self.number(self.original.column, self.last_original.column);
        (self.last_generated, self.last_original) = (self.generated, self.original);
    }

    /// One field: how far `to` is from `from`, in base-64 VLQ.
    fn number(&mut self, to: u32, from: u32) {
        let mut rest = (u64::from(to.abs_diff(from)) << 1) | u64::from(to < from);
        loop {
            let digit = (rest & 31) as usize;
            rest >>= 5;
            if rest == 0 {
                self.json.push(BASE64[digit]);
                return;
            }
            self.json.push(BASE64[digit | 32]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Replaced, rewrite};

    /// The code, and the map's `mappings`.
    fn written(source: &str, replaced: &[(u32, u32, &str)], inserted: Option<(u32, &str)>) -> (String, String) {
        let replaced: Vec<Replaced> = replaced
            .iter()
            .map(|(start, end, text)| Replaced { start: *start, end: *end, text: (*text).into() })
            .collect();
        let inserted = inserted.map(|(at, text)| (at, text.to_owned()));
        let (code, map) = rewrite(source, &replaced, inserted, Some("a.ts"));
        let map: serde_json::Value = serde_json::from_str(&map.unwrap()).unwrap();
        assert_eq!(map["version"], 3);
        assert_eq!(map["names"], serde_json::json!([]));
        assert_eq!(map["sources"], serde_json::json!(["a.ts"]));
        assert_eq!(map["sourcesContent"], serde_json::json!([source]));
        (code, map["mappings"].as_str().unwrap().to_owned())
    }

    #[test]
    fn a_kept_word_has_one_segment_and_every_other_character_its_own() {
        let (code, mappings) = written("ab_1 = c;", &[], None);
        assert_eq!(code, "ab_1 = c;");
        assert_eq!(mappings, "AAAA,IAAI,CAAC,CAAC,CAAC,CAAC");
    }

    #[test]
    fn a_line_of_a_replacement_maps_to_where_the_source_it_replaces_starts() {
        let (code, mappings) = written("a(b\n);c", &[(2, 4, "x\ny")], None);
        assert_eq!(code, "a(x\ny);c");
        // `a`, `(`, `x`, then `y` on the next line, all from line 0; `)` is from line 1.
        assert_eq!(mappings, "AAAA,CAAC,CAAC;AAAA,CACF,CAAC,CAAC");
    }

    #[test]
    fn an_import_maps_to_nothing_and_moves_what_follows() {
        assert_eq!(written("a", &[], Some((0, "import b\n"))), ("import b\na".into(), ";AAAA".into()));
        let (code, mappings) = written("'c'\na", &[(4, 5, "b")], Some((3, "\nimport b\n")));
        assert_eq!(code, "'c'\nimport b\n\nb");
        assert_eq!(mappings, "AAAA,CAAC,CAAC;;;AACF");
    }

    #[test]
    fn a_column_counts_utf_16_units() {
        // A letter past ASCII continues a word, a symbol past the first plane takes two columns.
        let (_, mappings) = written("aé b🎉c", &[], None);
        assert_eq!(mappings, "AAAA,EAAE,CAAC,CAAC,EAAE");
        // A replacement of either moves the columns after it alike.
        let (code, mappings) = written("é🎉b", &[(0, 6, "🎉")], None);
        assert_eq!((code.as_str(), mappings.as_str()), ("🎉b", "AAAA,EAAG"));
    }

    #[test]
    fn a_distance_past_one_digit_is_written_in_two() {
        let word = "a".repeat(16);
        assert_eq!(written(&format!("{word}."), &[], None).1, "AAAA,gBAAgB");
    }

    #[test]
    fn a_map_is_written_only_when_asked_for() {
        let replaced = [Replaced { start: 0, end: 1, text: "b".into() }];
        assert_eq!(rewrite("a", &replaced, None, None), ("b".to_owned(), None));
    }
}
