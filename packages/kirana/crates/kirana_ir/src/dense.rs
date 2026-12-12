//! Dense names (D-084): the condition and value hashes of finished class names replaced by codes of
//! 1 or 2 characters assigned from the whole build. A code is never 3 characters, so it is never taken
//! for a target segment. Condition codes are one space; value codes are one space per property
//! family, the properties a runtime unfold can carry a value segment between when it builds a
//! longhand's name from a shorthand atom's (D-045): which family a property is in, the caller says
//! (`kirana_cascade::value_family`), since the unfold table is the cascade's. A custom property's
//! five-character code becomes a code of three characters, a space of its own: a known property's
//! code has one or two, which the runtime decodes to find a box family, so the two never meet. In a
//! chunk only names after a [`MARK`] are renamed; a stylesheet is renamed unmarked. Codes never
//! change once assigned.

use kirana_shared::{FxHashMap, base62};

/// Written before every name the compiler puts into a chunk in a dense build. Printable ASCII, so no
/// minifier escapes it, and never part of a class name, a string delimiter or a template.
pub const MARK: &str = "^~";

/// How many codes of at most two characters exist: 62 of one, 62² of two.
const CAPACITY: usize = 62 + 62 * 62;

/// The code at a rank, or `None` past [`CAPACITY`].
fn code(rank: usize) -> Option<String> {
    match rank {
        0..62 => Some(base62(rank as u64, 1)),
        62..CAPACITY => Some(base62((rank - 62) as u64, 2)),
        _ => None,
    }
}

/// How many three-character codes a custom property's code can take.
const PROPERTY_CAPACITY: usize = 62 * 62 * 62;

/// The three-character code at a rank, or `None` past [`PROPERTY_CAPACITY`].
fn property_code(rank: usize) -> Option<String> {
    (rank < PROPERTY_CAPACITY).then(|| base62(rank as u64, 3))
}

/// Gives `hash` the next code of its space, or leaves it its hash once the space is full.
fn give(map: &mut FxHashMap<String, String>, hash: &str, code: fn(usize) -> Option<String>) {
    if let Some(code) = code(map.len()) {
        map.insert(hash.to_owned(), code);
    }
}

/// Whether a property code (a custom property's, five characters) can take a dense code. One that
/// starts with a definition's kind letter keeps its hash: written bare, `{prefix}{code}` or
/// `--{prefix}{code}`, it is spelt as that definition would be, and only one of the two may be
/// renamed there.
fn codes_property(code: &str) -> bool {
    code.len() == 5 && !DEFINITIONS.iter().any(|&(_, letter)| code.starts_with(letter))
}

/// Which hash segment a use counts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Segment {
    Condition,
    Value,
}

/// One replacement in a text: bytes `start..end` become `text`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Edit {
    pub start: usize,
    pub end: usize,
    pub text: String,
}

/// A property family a value hash is counted and renamed in, as a number: [`family_of_code`] of
/// the code of the family's lowest member, or of a custom property's own code.
pub type Family = u64;

/// Which family a property code, as a class spells it, is in: the caller's table
/// (`kirana_cascade::value_family_of_code`), since the unfolds that bind properties together are the
/// cascade's.
pub type FamilyOf<'f> = &'f dyn Fn(&str) -> Family;

/// A property code as a family number of its own: its base-62 value, with its length above it so
/// that `0`, `00` and a five-character hash with leading zeros never meet. The caller's table maps
/// a code to its family's code and then here.
pub fn family_of_code(code: &str) -> Family {
    kirana_shared::parse_base62(code).unwrap_or(0) | (code.len() as u64) << 48
}

/// Each property's own family: what a caller passes when every property is a family of its own
/// (tests).
pub fn own_family(code: &str) -> Family {
    family_of_code(code)
}

/// One use of a hash, as [`DenseNames::extend`] counts it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Use<'a> {
    Condition(&'a str),
    /// A value hash, with the family it is counted in.
    Value {
        family: Family,
        hash: &'a str,
    },
    /// A custom property's code, the property segment of its classes and bridged variables. One
    /// that [`codes_property`] refuses is passed over.
    Property(&'a str),
}

/// A space a hash is counted in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum SpaceKey {
    Condition,
    Value(Family),
    Property,
}

/// The codes of one build.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DenseNames {
    conditions: FxHashMap<String, String>,
    /// By family, then hash.
    values: FxHashMap<Family, FxHashMap<String, String>>,
    /// A custom property's code → its code of three characters.
    properties: FxHashMap<String, String>,
}

impl DenseNames {
    /// Assigns codes to the hashes in `uses` that have none yet: in each space, the most used first,
    /// ties in the order `uses` first names them, after every code already assigned. A hash may
    /// appear more than once and its counts add up. A caller that lists a stylesheet's names in the
    /// order it writes them gets a property's rules with codes in sequence, which compresses better
    /// than codes in the order of their hashes.
    pub fn extend<'a>(&mut self, uses: impl IntoIterator<Item = (Use<'a>, usize)>) {
        // Each hash's count and where it was first named, by space.
        let mut counts: FxHashMap<(SpaceKey, &str), (usize, usize)> = FxHashMap::default();
        for (seen, (use_, count)) in uses.into_iter().enumerate() {
            let key = match use_ {
                Use::Condition(hash) => (SpaceKey::Condition, hash),
                Use::Value { family, hash } => (SpaceKey::Value(family), hash),
                Use::Property(code) if codes_property(code) => (SpaceKey::Property, code),
                Use::Property(_) => continue,
            };
            counts.entry(key).or_insert((0, seen)).0 += count;
        }
        let mut fresh: Vec<(SpaceKey, &str, usize, usize)> = counts
            .into_iter()
            .filter(|((space, hash), _)| match space {
                SpaceKey::Condition => !self.conditions.contains_key(*hash),
                SpaceKey::Value(family) => !self.values.get(family).is_some_and(|codes| codes.contains_key(*hash)),
                SpaceKey::Property => !self.properties.contains_key(*hash),
            })
            .map(|((space, hash), (count, seen))| (space, hash, count, seen))
            .collect();
        fresh.sort_by(|a, b| b.2.cmp(&a.2).then(a.3.cmp(&b.3)));
        for (space, hash, _, _) in fresh {
            match space {
                SpaceKey::Condition => give(&mut self.conditions, hash, code),
                SpaceKey::Value(family) => give(self.values.entry(family).or_default(), hash, code),
                SpaceKey::Property => give(&mut self.properties, hash, property_code),
            }
        }
    }

    /// Whether no code has been assigned.
    pub fn is_empty(&self) -> bool {
        self.conditions.is_empty() && self.values.is_empty() && self.properties.is_empty()
    }

    /// The edits that rename every Kirana name in `text` written with `prefix`; with `marked`, only
    /// the names after a [`MARK`], removing every mark. `family` says which space a property's value
    /// codes are in.
    pub fn edits(&self, prefix: &str, text: &str, marked: bool, family: FamilyOf<'_>) -> Vec<Edit> {
        let mut edits = Vec::new();
        self.for_each_replacement(prefix, text, marked, family, |start, end, code| {
            edits.push(Edit { start, end, text: code.to_owned() });
        });
        edits
    }

    /// `text` with every Kirana name renamed (with `marked`, as [`DenseNames::edits`]).
    pub fn rename(&self, prefix: &str, text: &str, marked: bool, family: FamilyOf<'_>) -> String {
        self.renamed(prefix, text, marked, family).unwrap_or_else(|| text.to_owned())
    }

    /// [`DenseNames::rename`] written in one pass, or `None` when nothing in `text` changes: a chunk
    /// renamed without a source map needs no list of edits.
    pub fn renamed(&self, prefix: &str, text: &str, marked: bool, family: FamilyOf<'_>) -> Option<String> {
        let mut out: Option<String> = None;
        let mut last = 0;
        self.for_each_replacement(prefix, text, marked, family, |start, end, code| {
            let out = out.get_or_insert_with(|| String::with_capacity(text.len()));
            out.push_str(&text[last..start]);
            out.push_str(code);
            last = end;
        });
        let mut out = out?;
        out.push_str(&text[last..]);
        Some(out)
    }

    /// Calls `replace` with each replacement in order, as `(start, end, text)`: each mark removed,
    /// and each hash that has a code given it.
    fn for_each_replacement(
        &self,
        prefix: &str,
        text: &str,
        marked: bool,
        family: FamilyOf<'_>,
        mut replace: impl FnMut(usize, usize, &str),
    ) {
        for name in names(prefix, text, marked) {
            if let Some((start, end)) = name.mark {
                replace(start, end, "");
            }
            let (from, to) = name.property;
            if let Some(code) = self.properties.get(&text[from..to]) {
                replace(from, to, code);
            }
            if let Some((start, end)) = name.condition
                && let Some(code) = self.conditions.get(&text[start..end])
            {
                replace(start, end, code);
            }
            if let Some((start, end)) = name.value
                && let Some(code) =
                    self.values.get(&family(&text[from..to])).and_then(|codes| codes.get(&text[start..end]))
            {
                replace(start, end, code);
            }
        }
    }
}

/// Where a name's hash segments sit in a text, as byte ranges.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Name {
    /// The [`MARK`] before a marked name.
    pub mark: Option<(usize, usize)>,
    /// The property code after the prefix: which family a value code is in. Empty for a mark that
    /// no name follows.
    pub property: (usize, usize),
    pub condition: Option<(usize, usize)>,
    pub value: Option<(usize, usize)>,
}

const fn alnum(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
}

/// A character that may continue a class name or a custom property's name.
const fn ident(byte: u8) -> bool {
    alnum(byte) || byte == b'_' || byte == b'-'
}

/// The end of the run of alphanumerics starting at `at`.
fn run(bytes: &[u8], at: usize) -> usize {
    bytes[at..].iter().position(|&byte| !alnum(byte)).map_or(bytes.len(), |length| at + length)
}

/// Every Kirana name in `text` and its hash segments. Recognised forms (D-037, D-045):
///
/// - `{prefix}{property}[-{target}][-{conditions}]_{value}`, an atom;
/// - the same without a value, an entry tombstone;
/// - `{prefix}{property}[-{target}]*_`, a property tombstone;
/// - `{prefix}{shorthand}/{codes}[-{target}](-{conditions}|*)_`, an unfold;
/// - `--{prefix}{property}[-{target}][-{conditions}]`, a bridged variable.
///
/// A segment counts by its length: 3 is a target, 4 a hash, and 1 or 2 a code already assigned.
///
/// With `marked`, only names right after a [`MARK`] count, and every mark followed by the prefix
/// is reported, with empty segments when what follows is not a name (a relation marker).
pub fn names(prefix: &str, text: &str, marked: bool) -> Vec<Name> {
    if marked {
        return marked_names(prefix, text);
    }
    let bytes = text.as_bytes();
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(offset) = text[from..].find(prefix) {
        let start = from + offset;
        from = start + 1;
        let bridged = match start.checked_sub(1).map(|at| bytes[at]) {
            None => false,
            Some(b'-') => {
                if start < 2 || bytes[start - 2] != b'-' || (start > 2 && ident(bytes[start - 3])) {
                    continue;
                }
                true
            }
            Some(byte) if ident(byte) => continue,
            Some(_) => false,
        };
        if let Some((name, end)) = parse(bytes, start + prefix.len(), bridged) {
            found.push(name);
            from = end;
        }
    }
    found
}

fn marked_names(prefix: &str, text: &str) -> Vec<Name> {
    let bytes = text.as_bytes();
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(offset) = text[from..].find(MARK) {
        let mark = from + offset;
        let mut at = mark + MARK.len();
        from = at;
        let bridged = text[at..].starts_with("--");
        if bridged {
            at += 2;
        }
        if !text[at..].starts_with(prefix) {
            continue;
        }
        let parsed = parse(bytes, at + prefix.len(), bridged);
        let (name, end) = parsed.unwrap_or((Name::default(), at));
        found.push(Name { mark: Some((mark, mark + MARK.len())), ..name });
        from = end;
    }
    found
}

/// Parses one name after its prefix; returns its segments and where it ends.
fn parse(bytes: &[u8], at: usize, bridged: bool) -> Option<(Name, usize)> {
    let mut at = at;
    let property_end = run(bytes, at);
    if property_end == at {
        return None;
    }
    let property = (at, property_end);
    at = property_end;
    let unfold = !bridged && bytes.get(at) == Some(&b'/');
    if unfold {
        at += 1;
        let codes_start = at;
        while at < bytes.len() && (alnum(bytes[at]) || bytes[at] == b'.') {
            at += 1;
        }
        if at == codes_start {
            return None;
        }
    }
    // Up to two segments: a target (3), then conditions (a hash of 4, or a code of 1 or 2).
    let mut condition = None;
    let mut target = false;
    while bytes.get(at) == Some(&b'-') {
        let end = run(bytes, at + 1);
        match end - at - 1 {
            3 if !target && condition.is_none() => target = true,
            1 | 2 | 4 if condition.is_none() => condition = Some((at + 1, end)),
            _ => return None,
        }
        at = end;
    }
    let boundary = |at: usize| bytes.get(at).is_none_or(|&byte| !ident(byte));
    if bridged {
        return boundary(at).then_some((Name { property, condition, ..Name::default() }, at));
    }
    if bytes.get(at) == Some(&b'*') {
        // A property tombstone carries no conditions; an unfold's `*` stands for all of them.
        if condition.is_some() {
            return None;
        }
        at += 1;
    } else if unfold && condition.is_none() {
        return None;
    }
    if bytes.get(at) != Some(&b'_') {
        return None;
    }
    at += 1;
    let value_end = run(bytes, at);
    let value = match value_end - at {
        0 => None,
        _ if unfold || bytes[at - 2] == b'*' => return None,
        1 | 2 | 4 => Some((at, value_end)),
        _ => return None,
    };
    boundary(value_end).then_some((Name { mark: None, property, condition, value }, value_end))
}

/// Definitions a dense build names by code (D-084): variable tokens (`--{prefix}v`), position-try
/// fallbacks (`--{prefix}p`), keyframes (`{prefix}f`), counter styles (`{prefix}c`), relation
/// markers (`{prefix}r`) and theme classes (`{prefix}t`), each with its kind letter and
/// [`crate::NAME_HASH`] characters. A view transition's class keeps its name (D-084).
const DEFINITIONS: [(&str, char); 6] = [("--", 'v'), ("--", 'p'), ("", 'f'), ("", 'c'), ("", 'r'), ("", 't')];

/// Codes for definition names (D-084), given before any chunk is renamed: the definitions the
/// modules write into code and the stylesheet's rules read, the most used first, and then those only
/// the finished stylesheet holds. A name written somewhere under its full name (a chunk renamed
/// before it had a code, a finished stylesheet, a token code outside the build reads) is kept: it
/// never gets a code, so nothing written earlier needs renaming. Codes never change once assigned.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DenseDefinitions {
    /// A definition's name → its name with a code, as `--kvAbCd` → `--kv0`.
    codes: FxHashMap<String, String>,
    /// How many codes each kind of [`DEFINITIONS`] has given.
    given: [usize; DEFINITIONS.len()],
    /// Names that keep their full names for the rest of the session.
    kept: kirana_shared::FxHashSet<String>,
}

impl DenseDefinitions {
    /// Gives codes to the definitions `stylesheet` names that have none and that `named` does not
    /// hold: the most used first, ties in the order the stylesheet first names them.
    pub fn extend(&mut self, prefix: &str, stylesheet: &str, named: &kirana_shared::FxHashSet<&str>) {
        let uses = definitions(prefix, stylesheet).into_iter().map(|(start, end, _)| &stylesheet[start..end]);
        self.give(prefix, uses.filter(|name| !named.contains(name)).map(|name| (name, 1)));
    }

    /// Gives codes to the definitions in `uses`, each `(name, times used)`, that have none and are
    /// not kept: the most used first, ties in the order `uses` first names them. A name may appear
    /// more than once and its counts add up; one that is no definition is passed over.
    pub fn give<'a>(&mut self, prefix: &str, uses: impl IntoIterator<Item = (&'a str, usize)>) {
        self.give_each(prefix, uses.into_iter().collect());
    }

    /// [`DenseDefinitions::give`], written once for every kind of list it is given.
    fn give_each(&mut self, prefix: &str, uses: Vec<(&str, usize)>) {
        let mut counts: FxHashMap<&str, (usize, usize, usize)> = FxHashMap::default();
        for (seen, (name, times)) in uses.into_iter().enumerate() {
            if self.codes.contains_key(name) || self.kept.contains(name) {
                continue;
            }
            let Some(kind) = kind_of(prefix, name) else { continue };
            counts.entry(name).or_insert((0, seen, kind)).0 += times;
        }
        let mut fresh: Vec<_> = counts.into_iter().collect();
        fresh.sort_by(|(_, a), (_, b)| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
        for (name, (_, _, kind)) in fresh {
            let Some(code) = code(self.given[kind]) else { continue };
            self.given[kind] += 1;
            let (dashes, letter) = DEFINITIONS[kind];
            self.codes.insert(name.to_owned(), format!("{dashes}{prefix}{letter}{code}"));
        }
    }

    /// Keeps the names in `names` that have no code under their full names for the rest of the
    /// session: a token declared `runtime: true`, which code outside the build reads by name.
    pub fn keep<'a>(&mut self, names: impl IntoIterator<Item = &'a str>) {
        for name in names {
            if !self.codes.contains_key(name) {
                self.kept.insert(name.to_owned());
            }
        }
    }

    /// Whether no code has been assigned.
    pub fn is_empty(&self) -> bool {
        self.codes.is_empty()
    }

    /// The edits that rename every definition in `text` that has a code.
    pub fn edits(&self, prefix: &str, text: &str) -> Vec<Edit> {
        if self.is_empty() {
            return Vec::new();
        }
        definitions(prefix, text)
            .into_iter()
            .filter_map(|(start, end, _)| {
                self.codes.get(&text[start..end]).map(|code| Edit { start, end, text: code.clone() })
            })
            .collect()
    }

    /// [`DenseDefinitions::edits`] for `text` as it is written out, a chunk or a finished stylesheet:
    /// every definition in it left without a code is kept, since `text` now names it in full.
    pub fn written(&mut self, prefix: &str, text: &str) -> Vec<Edit> {
        let mut edits = Vec::new();
        for (start, end, _) in definitions(prefix, text) {
            let name = &text[start..end];
            match self.codes.get(name) {
                Some(code) => edits.push(Edit { start, end, text: code.clone() }),
                None if !self.kept.contains(name) => {
                    self.kept.insert(name.to_owned());
                }
                None => {}
            }
        }
        edits
    }
}

/// Which kind of [`DEFINITIONS`] `name` is, when it is one name and nothing else.
fn kind_of(prefix: &str, name: &str) -> Option<usize> {
    let dashes = if name.starts_with("--") { 2 } else { 0 };
    definition_at(prefix, name.as_bytes(), dashes)
        .filter(|&(start, end, _)| start == 0 && end == name.len())
        .map(|(_, _, kind)| kind)
}

/// Every definition name in `text` (see `DEFINITIONS`), as `(start, end, kind)`: the name and,
/// for a custom property, its dashes, ending where a name cannot go on. A keyframes or counter style
/// name also starts where a name cannot, as `definitionNames` in the compiler's hosts reads them.
pub fn definitions(prefix: &str, text: &str) -> Vec<(usize, usize, usize)> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(offset) = text[from..].find(prefix) {
        let at = from + offset;
        from = at + 1;
        if let Some(definition) = definition_at(prefix, text.as_bytes(), at) {
            from = definition.1;
            found.push(definition);
        }
    }
    found
}

/// The definition whose prefix starts at byte `at`, as [`definitions`] reports it.
fn definition_at(prefix: &str, bytes: &[u8], at: usize) -> Option<(usize, usize, usize)> {
    if !bytes[at..].starts_with(prefix.as_bytes()) {
        return None;
    }
    let letter = *bytes.get(at + prefix.len())?;
    let kind = DEFINITIONS.iter().position(|&(dashes, kind)| {
        kind as u8 == letter
            && if dashes.is_empty() {
                at == 0 || !ident(bytes[at - 1])
            } else {
                bytes[..at].ends_with(dashes.as_bytes())
            }
    })?;
    let hash = at + prefix.len() + 1;
    let end = hash + crate::NAME_HASH;
    (end <= bytes.len()
        && bytes[hash..end].iter().all(|&byte| alnum(byte))
        && bytes.get(end).is_none_or(|&byte| !ident(byte)))
    .then_some((at - DEFINITIONS[kind].0.len(), end, kind))
}

/// `text` with a [`MARK`] before every definition name in it that has none: a value the compiler
/// writes into a module in a dense build (a token's value, a keyframes name), so that the build
/// knows which definitions the modules name before any chunk is renamed.
pub fn mark_definitions(prefix: &str, text: &str) -> String {
    let mut out = String::with_capacity(text.len() + MARK.len());
    let mut last = 0;
    for (start, _, _) in definitions(prefix, text) {
        if !text[..start].ends_with(MARK) {
            out.push_str(&text[last..start]);
            out.push_str(MARK);
            last = start;
        }
    }
    out.push_str(&text[last..]);
    out
}

/// The definition names right after a [`MARK`] in `text`, in order: the definitions a module the
/// compiler wrote names.
pub fn marked_definitions<'t>(prefix: &str, text: &'t str) -> Vec<&'t str> {
    let bytes = text.as_bytes();
    text.match_indices(MARK)
        .filter_map(|(mark, _)| {
            let start = mark + MARK.len();
            let at = if bytes[start..].starts_with(b"--") { start + 2 } else { start };
            definition_at(prefix, bytes, at).filter(|definition| definition.0 == start)
        })
        .map(|(start, end, _)| &text[start..end])
        .collect()
}

/// `text` with `edits`, which are in order and do not overlap, applied.
pub fn apply(text: &str, edits: &[Edit]) -> String {
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    for edit in edits {
        out.push_str(&text[last..edit.start]);
        out.push_str(&edit.text);
        last = edit.end;
    }
    out.push_str(&text[last..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    impl DenseNames {
        fn rename_plain(&self, prefix: &str, text: &str) -> String {
            self.rename(prefix, text, false, &own_family)
        }
    }

    /// A condition hash, used once.
    fn c(hash: &str) -> (Use<'_>, usize) {
        (Use::Condition(hash), 1)
    }

    /// A value hash of property code `family`, used `count` times.
    fn v<'a>(family: &str, hash: &'a str, count: usize) -> (Use<'a>, usize) {
        (Use::Value { family: family_of_code(family), hash }, count)
    }

    fn segments(text: &str) -> Vec<(Option<&str>, Option<&str>)> {
        names("k", text, false)
            .into_iter()
            .map(|name| (name.condition.map(|(a, b)| &text[a..b]), name.value.map(|(a, b)| &text[a..b])))
            .collect()
    }

    #[test]
    fn finds_every_form_and_its_hashes() {
        assert_eq!(segments("k50_D9ur"), [(None, Some("D9ur"))]);
        assert_eq!(segments(".k50-KFHz_D9ur:where(:hover){color:red}"), [(Some("KFHz"), Some("D9ur"))]);
        assert_eq!(segments("k87-abc-dKOL_ufrO"), [(Some("dKOL"), Some("ufrO"))]);
        assert_eq!(segments("k87-abc_ufrO"), [(None, Some("ufrO"))]);
        assert_eq!(segments("k50-KFHz_ k50_"), [(Some("KFHz"), None), (None, None)]);
        assert_eq!(segments("k50*_ k50-abc*_"), [(None, None), (None, None)]);
        assert_eq!(segments("k0/1.2.3*_ k0/1.2-abc-KFHz_"), [(None, None), (Some("KFHz"), None)]);
        assert_eq!(segments("var(--k50-KFHz) --k50:1"), [(Some("KFHz"), None), (None, None)]);
        assert_eq!(segments("`kk_YYql kk-6i4r_7J6Q`"), [(None, Some("YYql")), (Some("6i4r"), Some("7J6Q"))]);
    }

    #[test]
    fn ignores_what_is_not_a_name() {
        for text in [
            "kr1AbC2",      // a relation marker: no `_`
            "--kvAbCd",     // a variable token: nothing to rename, so no segments
            "ok50_D9ur",    // inside a word
            "k50_D9urx",    // a value of 5
            "k50-abcde_x",  // a segment of 5
            "k50-ab-cd_x",  // two condition segments
            "k50-KFHz*_",   // a property tombstone with conditions
            "k0/_",         // an unfold with no codes
            "k0/1.2_",      // an unfold with no scope
            "k0/1.2*_D9ur", // an unfold with a value
            "k50*_D9ur",    // a property tombstone with a value
            "k_",           // no property
            "a-k50-KFHz",   // a single dash before the prefix
            "x--k50-KFHz",  // a custom property inside a longer word
            "k50-KFHz_D9ur-x",
        ] {
            assert!(names("k", text, false).iter().all(|n| n.condition.is_none() && n.value.is_none()), "{text}");
        }
    }

    #[test]
    fn codes_follow_use_then_first_sight_and_never_change() {
        let mut dense = DenseNames::default();
        // `CCCC` and `AAAA` are used as often: the one named first comes first.
        dense.extend([v("1", "CCCC", 1), v("1", "BBBB", 3), v("1", "AAAA", 1)]);
        assert_eq!(dense.rename_plain("k", "k1_BBBB k1_CCCC k1_AAAA"), "k1_0 k1_1 k1_2");
        let mut dense = DenseNames::default();
        dense.extend([v("1", "AAAA", 1), v("1", "BBBB", 3), v("1", "CCCC", 1)]);
        dense.extend([(Use::Condition("KFHz"), 2), v("1", "AAAA", 9)]);
        assert_eq!(dense.rename_plain("k", "k1_BBBB k1_AAAA k1_CCCC k1-KFHz_AAAA"), "k1_0 k1_1 k1_2 k1-0_1");
        // A later use, however frequent, takes the next code.
        dense.extend([v("1", "DDDD", 100)]);
        assert_eq!(dense.rename_plain("k", "k1_DDDD k1_BBBB"), "k1_3 k1_0");
        assert!(!dense.is_empty());
        assert!(DenseNames::default().is_empty());
    }

    #[test]
    fn renames_tombstones_unfolds_and_bridges_with_their_key() {
        let mut dense = DenseNames::default();
        dense.extend([c("KFHz"), v("50", "D9ur", 1)]);
        let text = ".k50-KFHz_D9ur{} k50-KFHz_ k0/1.2-abc-KFHz_ var(--k50-KFHz) k50_xxxx";
        assert_eq!(dense.rename_plain("k", text), ".k50-0_0{} k50-0_ k0/1.2-abc-0_ var(--k50-0) k50_xxxx");
    }

    #[test]
    fn a_custom_property_code_takes_three_characters_in_every_form() {
        let mut dense = DenseNames::default();
        // `vAbCd` starts with a definition's kind letter, and `50` is a known property's code.
        let uses = [(Use::Property("F1EjK"), 1), (Use::Property("Q2zzz"), 3), (Use::Property("vAbCd"), 9)];
        dense.extend(uses.into_iter().chain([(Use::Property("50"), 9), c("KFHz"), v("F1EjK", "D9ur", 1)]));
        let text = ".kF1EjK-KFHz_D9ur{--x:var(--kF1EjK-KFHz)} kF1EjK_ kF1EjK*_ kQ2zzz-abc_x --kvAbCd kvAbCd_x k50_x";
        assert_eq!(
            dense.rename_plain("k", text),
            ".k001-0_0{--x:var(--k001-0)} k001_ k001*_ k000-abc_x --kvAbCd kvAbCd_x k50_x"
        );
        // In a chunk, a marked bridged variable too.
        assert_eq!(
            dense.rename("k", r#"b("^~kF1EjK_D9ur", "^~--kF1EjK")"#, true, &own_family),
            r#"b("k001_0", "--k001")"#
        );
        let once = dense.rename_plain("k", text);
        assert_eq!(dense.rename_plain("k", &once), once);
        assert_eq!(property_code(0).as_deref(), Some("000"));
        assert_eq!(property_code(PROPERTY_CAPACITY - 1).as_deref(), Some("ZZZ"));
        assert_eq!(property_code(PROPERTY_CAPACITY), None);
        let mut only = DenseNames::default();
        only.extend([(Use::Property("F1EjK"), 1)]);
        assert!(!only.is_empty());
    }

    #[test]
    fn a_renamed_name_still_parses_and_is_left_alone() {
        let mut dense = DenseNames::default();
        dense.extend([c("KFHz"), v("50", "D9ur", 1)]);
        let once = dense.rename_plain("k", "k50-KFHz_D9ur");
        assert_eq!(segments(&once), [(Some("0"), Some("0"))]);
        assert_eq!(dense.rename_plain("k", &once), once);
    }

    #[test]
    fn codes_have_one_or_two_characters_until_they_run_out() {
        assert_eq!(code(0).as_deref(), Some("0"));
        assert_eq!(code(61).as_deref(), Some("Z"));
        assert_eq!(code(62).as_deref(), Some("00"));
        assert_eq!(code(CAPACITY - 1).as_deref(), Some("ZZ"));
        assert_eq!(code(CAPACITY), None);
        let hashes: Vec<String> = (0..CAPACITY + 1).map(|i| format!("{i:04}")).collect();
        let mut dense = DenseNames::default();
        dense.extend(hashes.iter().map(|hash| v("1", hash, 1)));
        // The one past capacity keeps its hash.
        assert_eq!(dense.rename_plain("k", &format!("k1_{}", hashes[CAPACITY])), format!("k1_{}", hashes[CAPACITY]));
    }

    #[test]
    fn in_a_chunk_only_marked_names_are_renamed_and_every_mark_goes() {
        let mut dense = DenseNames::default();
        dense.extend([c("KFHz"), v("50", "D9ur", 1)]);
        let chunk = r#"a("^~k50-KFHz_D9ur ^~krAbc12 ^~k50*_"), b(".k50-KFHz_D9ur{}"), c("^~--k50-KFHz", 1), d("^~x")"#;
        assert_eq!(
            dense.rename("k", chunk, true, &own_family),
            r#"a("k50-0_0 krAbc12 k50*_"), b(".k50-KFHz_D9ur{}"), c("--k50-0", 1), d("^~x")"#
        );
        let marks: Vec<_> = names("k", chunk, true).into_iter().map(|name| name.mark.is_some()).collect();
        assert_eq!(marks, [true, true, true, true]);
    }

    #[test]
    fn a_chunk_renamed_in_one_pass_is_its_edits_applied() {
        let mut dense = DenseNames::default();
        dense.extend([c("KFHz"), v("50", "D9ur", 1)]);
        let chunk = r#"a("^~k50-KFHz_D9ur ^~krAbc12 ^~k50*_"), b(".k50-KFHz_D9ur{}"), c("^~--k50-KFHz", 1), d("^~x")"#;
        let mut applied = String::new();
        let mut last = 0;
        for edit in dense.edits("k", chunk, true, &own_family) {
            applied.push_str(&chunk[last..edit.start]);
            applied.push_str(&edit.text);
            last = edit.end;
        }
        applied.push_str(&chunk[last..]);
        assert_eq!(dense.renamed("k", chunk, true, &own_family), Some(applied));
        // Nothing to rename: no mark before a name, or no code for its hashes.
        assert_eq!(dense.renamed("k", r#"b(".k50-KFHz_D9ur{}"), d("^~x")"#, true, &own_family), None);
        assert_eq!(dense.renamed("k", "k50_xxxx", false, &own_family), None);
        assert_eq!(dense.rename("k", "k50_xxxx", false, &own_family), "k50_xxxx");
    }

    #[test]
    fn finds_definitions_where_a_name_cannot_go_on() {
        let text = "--kvAbCd:1;var(--kpAbCd) kfAbCd kcAbCd;";
        let found: Vec<_> = definitions("k", text).iter().map(|&(a, b, kind)| (&text[a..b], kind)).collect();
        assert_eq!(found, [("--kvAbCd", 0), ("--kpAbCd", 1), ("kfAbCd", 2), ("kcAbCd", 3)]);
        assert_eq!(definitions("k", "kfAbCd")[0], (0, 6, 2));
        for text in [
            "kvAbCd",     // a variable token without its dashes
            "--kfAbCd2",  // a longer name
            "xkfAbCd",    // inside a word
            "--kvAb-d",   // not a hash
            "--kvAbC",    // too short
            "--kxAbCd",   // no such kind
            "--kvAbCd-x", // a bridged variable's start
            "k",          // the prefix and nothing after it
        ] {
            assert!(definitions("k", text).is_empty(), "{text}");
        }
    }

    #[test]
    fn relation_markers_and_theme_classes_are_definitions_and_view_transitions_are_not() {
        let sheet = ".k50_D9ur:where(.krAbCd[data-on] *){}.ktQrSt{--kvAbCd:1}.kwAbCd{}";
        let found: Vec<_> = definitions("k", sheet).iter().map(|&(a, b, kind)| (&sheet[a..b], kind)).collect();
        assert_eq!(found, [("krAbCd", 4), ("ktQrSt", 5), ("--kvAbCd", 0)]);
        let mut dense = DenseDefinitions::default();
        dense.extend("k", sheet, &Default::default());
        assert_eq!(apply(sheet, &dense.edits("k", sheet)), ".k50_D9ur:where(.kr0[data-on] *){}.kt0{--kv0:1}.kwAbCd{}");
        // In a chunk, where the compiler marked them.
        assert_eq!(marked_definitions("k", r#"x("^~krAbCd ^~ktQrSt ^~kwAbCd")"#), ["krAbCd", "ktQrSt"]);
    }

    #[test]
    fn definitions_named_elsewhere_keep_their_names() {
        let sheet = "@keyframes kfBBBB{}@keyframes kfAAAA{}.a{animation:kfAAAA,kfBBBB}.b{animation:kfAAAA}.c{--kvAbCd:1;--kvHeld:2;gap:var(--kvAbCd)}";
        let mut dense = DenseDefinitions::default();
        assert!(dense.is_empty() && dense.edits("k", sheet).is_empty());
        dense.extend("k", sheet, &["--kvHeld"].into_iter().collect());
        // The most used first, then the first named; each kind counts on its own.
        assert_eq!(
            apply(sheet, &dense.edits("k", sheet)),
            "@keyframes kf1{}@keyframes kf0{}.a{animation:kf0,kf1}.b{animation:kf0}.c{--kv0:1;--kvHeld:2;gap:var(--kv0)}"
        );
        // A name that has a code keeps it, even when something names it later.
        let mut later = dense.clone();
        later.extend("k", "kfCCCC kfAAAA", &["kfAAAA"].into_iter().collect());
        assert_eq!(apply("kfCCCC kfAAAA", &later.edits("k", "kfCCCC kfAAAA")), "kf2 kf0");
    }

    #[test]
    fn the_compiler_marks_the_definitions_it_writes_once() {
        let marked = mark_definitions("k", "var(--kvAbCd) kfAbCd ^~--kpAbCd kcAbC x");
        assert_eq!(marked, "var(^~--kvAbCd) ^~kfAbCd ^~--kpAbCd kcAbC x");
        assert_eq!(mark_definitions("k", &marked), marked);
        assert_eq!(marked_definitions("k", &marked), ["--kvAbCd", "kfAbCd", "--kpAbCd"]);
        // A mark before what is no definition, a class or a bridged variable, finds nothing.
        assert!(marked_definitions("k", "^~k50_D9ur ^~--kfAbCd ^~--k50 ^~xkfAbCd ^~").is_empty());
    }

    #[test]
    fn codes_go_to_the_most_used_and_never_to_a_kept_name() {
        let mut dense = DenseDefinitions::default();
        dense.keep(["--kvKept"]);
        let uses = [("--kvOnce", 1), ("kfAbCd", 1), ("--kvMost", 2), ("--kvKept", 9), ("kx", 9), ("--kxAbCd", 9)];
        dense.give("k", uses.into_iter().chain([("--kvMost", 1)]));
        let text = "--kvOnce --kvMost --kvKept kfAbCd --kvNone";
        assert_eq!(apply(text, &dense.edits("k", text)), "--kv1 --kv0 --kvKept kf0 --kvNone");
        // Written out, a definition without a code is kept from then on; one with a code stays.
        let mut written = dense.clone();
        assert_eq!(apply(text, &written.written("k", text)), "--kv1 --kv0 --kvKept kf0 --kvNone");
        written.keep(["--kvOnce"]);
        written.give("k", [("--kvNone", 5), ("--kvOnce", 5), ("--kvFree", 1)]);
        let text = "--kvNone --kvOnce --kvFree";
        assert_eq!(apply(text, &written.edits("k", text)), "--kvNone --kv1 --kv2");
    }

    #[test]
    fn definition_codes_run_out_like_class_codes() {
        let sheet: String = (0..CAPACITY + 1).map(|i| format!("kf{} ", base62(i as u64, 4))).collect();
        let mut dense = DenseDefinitions::default();
        dense.extend("k", &sheet, &Default::default());
        let renamed = apply(&sheet, &dense.edits("k", &sheet));
        assert!(renamed.starts_with("kf0 kf1 "));
        assert!(renamed.ends_with(&format!("kf{} ", base62(CAPACITY as u64, 4))));
    }

    #[test]
    fn other_prefixes() {
        let mut dense = DenseNames::default();
        dense.extend([v("50", "D9ur", 1)]);
        assert_eq!(dense.rename_plain("app", "app50_D9ur k50_D9ur"), "app50_0 k50_D9ur");
    }

    #[test]
    fn value_codes_are_one_space_per_family() {
        // Two properties of different families each start at `0`; a property of a family counts and
        // renames with the family, so a shorthand's code is its longhand's (an unfold copies it).
        fn family(code: &str) -> Family {
            match code {
                "0" | "1" | "2" | "3" | "4" => family_of_code("0"),
                other => family_of_code(other),
            }
        }
        let mut dense = DenseNames::default();
        dense.extend([v("0", "AAAA", 1), v("0", "BBBB", 1), v("50", "CCCC", 1), v("50", "AAAA", 5)]);
        let text = "k0_AAAA k1_BBBB k4_AAAA k50_CCCC k50_AAAA k5_AAAA";
        // `k1` and `k4` are padding's longhands: their codes come from padding's space. `k5` (margin)
        // was never counted in its own family, so its hash stays.
        assert_eq!(dense.rename("k", text, false, &family), "k0_0 k1_1 k4_0 k50_1 k50_0 k5_AAAA");
        assert!(!dense.is_empty());
        // A code and a hash of other lengths never share a family number with it.
        assert_ne!(family_of_code("0"), family_of_code("00"));
        assert_ne!(family_of_code("0"), family_of_code("00000"));
        assert_eq!(family_of_code("1"), 1 | 1 << 48);
    }
}
