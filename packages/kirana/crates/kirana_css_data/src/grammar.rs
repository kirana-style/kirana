//! Value grammars (KRN-CAS-010): whether a value fits a property's syntax as MDN writes it, built
//! never to reject valid CSS, including CSS newer than the data (P11). A word, function or unit the
//! data does not name, a substitution (`var()`, `env()`, `attr()`) or a bracketed block is
//! [`Verdict::Unchecked`]; a function is matched by its name alone, and a type the data does not
//! define matches any one component. What is left is the value's top level, where the common
//! mistakes are: `padding: red`, `display: center`, `width: -4px`.

use kirana_shared::FxHashMap;
use std::cell::RefCell;
use std::sync::OnceLock;

use crate::generated::{KNOWN_FUNCTIONS, KNOWN_WORDS, NEWER_KEYWORDS, PROPERTY_SYNTAX, SYNTAXES};

/// The outcome of checking a value against a property's grammar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// The value fits.
    Accepted,
    /// The value cannot be judged from the data, and is accepted.
    Unchecked,
    /// The value does not fit; the property's syntax, as MDN writes it.
    Rejected { expected: &'static str },
}

/// Checks `value` against the grammar of `property` (kebab case).
///
/// A verdict depends on the two strings alone, so each thread remembers the ones it has reached:
/// an application repeats its values (the zyzz corpus's 300 components write 1,839 declarations
/// with 114 distinct pairs), and matching a value against a long grammar such as `<color>` costs
/// about thirty times a lookup. A token is resolved before it gets here, so a changed token value is
/// a different string and is judged afresh.
pub fn check(property: &str, value: &str) -> Verdict {
    remembered(property, value, REMEMBERED)
}

/// How many verdicts a thread keeps; past it the thread starts over, so a long editor session holds a
/// few megabytes at most.
const REMEMBERED: usize = 1 << 15;

thread_local! {
    static VERDICTS: RefCell<Verdicts> = RefCell::new(Verdicts::default());
}

/// Verdicts by property, then value, so a lookup borrows both strings.
#[derive(Default)]
struct Verdicts {
    by_property: FxHashMap<Box<str>, FxHashMap<Box<str>, Verdict>>,
    len: usize,
}

fn remembered(property: &str, value: &str, limit: usize) -> Verdict {
    let known = VERDICTS
        .with(|verdicts| verdicts.borrow().by_property.get(property).and_then(|values| values.get(value)).copied());
    if let Some(verdict) = known {
        return verdict;
    }
    let verdict = judge(property, value);
    VERDICTS.with(|verdicts| {
        let mut verdicts = verdicts.borrow_mut();
        if verdicts.len >= limit {
            *verdicts = Verdicts::default();
        }
        verdicts.by_property.entry(property.into()).or_default().insert(value.into(), verdict);
        verdicts.len += 1;
    });
    verdict
}

fn judge(property: &str, value: &str) -> Verdict {
    let Some(grammar) = Grammar::property(property) else { return Verdict::Unchecked };
    let Some(tokens) = tokenize(value) else { return Verdict::Unchecked };
    if let [Token::Ident(word)] = tokens.as_slice()
        && is_wide(word)
    {
        return Verdict::Accepted;
    }
    if !tokens.iter().all(judgeable) {
        return Verdict::Unchecked;
    }
    if fits(grammar, &tokens) { Verdict::Accepted } else { Verdict::Rejected { expected: grammar.text() } }
}

/// Whether a word is a CSS-wide keyword, which every property takes.
fn is_wide(word: &str) -> bool {
    ["inherit", "initial", "unset", "revert", "revert-layer"].iter().any(|wide| word.eq_ignore_ascii_case(wide))
}

/// Whether the tokens are a whole value of the grammar.
fn fits(grammar: Grammar, tokens: &[Token<'_>]) -> bool {
    Matcher { depth: 0, range: None }.ends(grammar.tree(), tokens, 0).contains(&tokens.len())
}

/// A word of a value within an edit or two of a keyword of the property's grammar, and that
/// keyword: `flx` and `flex` for `display: flx`, `centre` and `center` for
/// `justify-content: safe centre`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NearMiss {
    /// The word as written.
    pub written: String,
    /// The keyword nearest to it, which makes the value fit.
    pub keyword: &'static str,
}

/// The keyword a value that does not fit its property was most likely meant to hold, when the data
/// can tell soundly; `None` whenever it cannot.
///
/// Two values qualify. One holds a single word the data does not know, which leaves the grammar
/// check [`Verdict::Unchecked`]: every other component is one the data judges, the word is neither a
/// custom property nor vendor-prefixed (`-webkit-box`), and the grammar refuses a word in its place,
/// so a grammar that takes a name of the author's own there (`<custom-ident>`, a type the data does
/// not define) never qualifies, and nor does a value with a substitution (`var()`), a function the
/// data does not know or a bracketed block. The other is one known word the grammar rejects
/// (`display: center`). Either way the word is replaced by the nearest keyword the property's grammar
/// names ([`crate::keywords`], through [`kirana_shared::nearest`]), or, for a word the data does not
/// know, the nearest colour keyword ([`crate::colour_names`]: `gren`, `green`), and the value
/// qualifies only when that replacement makes it fit, so a colour is offered only where the grammar
/// takes one.
pub fn near_miss(property: &str, value: &str) -> Option<NearMiss> {
    let grammar = Grammar::property(property)?;
    let tokens = tokenize(value)?;
    let unknown: Vec<usize> = (0..tokens.len()).filter(|at| !judgeable(&tokens[*at])).collect();
    let at = match unknown[..] {
        [at] => at,
        [] if tokens.len() == 1 => 0,
        _ => return None,
    };
    let written = match tokens[at] {
        Token::Ident(word)
            if !word.starts_with('-')
                && !is_wide(word)
                && !is_newer_keyword(property, word)
                && !fits(grammar, &tokens) =>
        {
            word
        }
        _ => return None,
    };
    let lower = written.to_ascii_lowercase();
    let mut replaced = tokens.clone();
    // Each candidate as it is compared (lowercase for a colour) and as the help spells it. A colour is
    // offered for a word the data does not know only: a known word the grammar rejects (`color:
    // bold`) is `invalid-value` already, and `gold` would be a guess.
    let keywords = crate::keywords(property).iter().map(|keyword| (*keyword, *keyword));
    let colours = crate::colour_names()
        .iter()
        .filter(|_| !unknown.is_empty())
        .map(|(lowercase, spelled)| (lowercase.as_str(), *spelled));
    let near: Vec<(&'static str, &'static str)> = keywords
        .chain(colours)
        .filter(|(compared, keyword)| {
            kirana_shared::nearest(&lower, [*compared]).is_some() && {
                replaced[at] = Token::Ident(keyword);
                fits(grammar, &replaced)
            }
        })
        .collect();
    let compared = kirana_shared::nearest(&lower, near.iter().map(|(compared, _)| *compared))?;
    let keyword = near.iter().find(|(candidate, _)| *candidate == compared).map(|(_, keyword)| *keyword);
    Some(NearMiss { written: written.to_owned(), keyword: keyword.expect("the nearest is one of the candidates") })
}

/// What a property takes, for the help of a word it does not ([`unknown_word`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Takes {
    /// The keywords that are a whole value on their own (`absolute` for `position`, and not `safe`
    /// for `justify-content`), in the data's order. Colours are not among them, as in
    /// [`crate::keywords`].
    pub keywords: Vec<&'static str>,
    /// Whether a colour is a whole value.
    pub colour: bool,
    /// The property's syntax, as MDN writes it.
    pub syntax: &'static str,
}

/// What `property` takes, when `value` is one word the data does not know and the grammar takes no
/// name of the author's own in its place: `abs` for `position`, however far the word is from every
/// keyword (KRN-CAS-011, D-139). `None` for every other value.
///
/// The word is written in letters, digits and hyphens alone and starts with a letter, so a vendor
/// value (`-webkit-box`), a custom property's name and a template's placeholder (`__SIZE__`) are left
/// alone. A `<custom-ident>`, or a type the data does not define, matches the word, so a grammar with
/// one there never qualifies; nor does a keyword a specification or a browser has for the property
/// that its grammar here lacks (`base-select` for `appearance`), a vendor-prefixed property, which the
/// data only sketches, or a property with no grammar.
pub fn unknown_word(property: &str, value: &str) -> Option<Takes> {
    if !is_plain_word(value) || property.starts_with('-') || check(property, value) != Verdict::Unchecked {
        return None;
    }
    let grammar = Grammar::property(property)?;
    let takes = |word: &str| fits(grammar, &[Token::Ident(word)]);
    (!takes(value) && !is_newer_keyword(property, value)).then(|| Takes {
        keywords: crate::keywords(property).iter().copied().filter(|keyword| takes(keyword)).collect(),
        colour: takes("red"),
        syntax: grammar.text(),
    })
}

/// Whether the property's specification or the browser data names a keyword its grammar here does not.
fn is_newer_keyword(property: &str, word: &str) -> bool {
    NEWER_KEYWORDS
        .binary_search_by(|(name, _)| (*name).cmp(property))
        .is_ok_and(|found| known(NEWER_KEYWORDS[found].1, word))
}

/// Whether a value is one word of ASCII letters, digits and hyphens that starts with a letter.
fn is_plain_word(value: &str) -> bool {
    value.starts_with(|first: char| first.is_ascii_alphabetic())
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

/// Whether `value` is a zero length that `property` reads exactly as it reads a bare `0`, so the
/// value can be written `0` and the two spellings are one atom (KRN-CAS-009, D-138).
///
/// The value is one zero in a length unit (`0px`, `0rem`, `0.0em`) that the grammar accepts. A bare
/// `0` is a `<length>` only where it can be nothing else: CSS Values 4 reads it as a `<number>`
/// wherever the grammar also takes one, so `line-height: 0` is a factor and `flex: 0` a grow, where
/// `0px` is a length in both. So the property must take no bare number ([`crate::accepts_number`]),
/// and its grammar, followed through every type and property it names, must name no `<number>`,
/// `<integer>` or `<dimension>` and nothing the data does not define, which could be one. Every
/// other value, a percentage, a time, an angle, a function, a custom property, a property with no
/// grammar, keeps its text.
pub fn zero_length(property: &str, value: &str) -> bool {
    is_zero_length(value)
        && !crate::accepts_number(property)
        && Grammar::property(property).is_some_and(|grammar| bare_zero_is_length(grammar.tree(), &mut vec![grammar]))
        && check(property, value) == Verdict::Accepted
}

/// Whether a value is written as one zero in a length unit. Looks at the first byte before anything
/// else, so a value that is not a zero costs one comparison.
fn is_zero_length(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.first() != Some(&b'0') {
        return false;
    }
    let mut at = bytes.iter().position(|byte| *byte != b'0').unwrap_or(bytes.len());
    if bytes.get(at) == Some(&b'.') {
        let zeros = bytes[at + 1..].iter().take_while(|byte| **byte == b'0').count();
        if zeros == 0 {
            return false;
        }
        at += 1 + zeros;
    }
    let unit = &value[at..];
    !unit.is_empty() && unit.bytes().all(|byte| byte.is_ascii_alphabetic()) && unit_type(unit) == Some("length")
}

/// The types [`Matcher::typed`] decides itself, none of which reads a bare `0` but `<length>`.
const SETTLED_TYPES: &[&str] = &[
    "length",
    "angle",
    "time",
    "frequency",
    "resolution",
    "flex",
    "percentage",
    "string",
    "hex-color",
    "url",
    "ident",
    "custom-ident",
    "dashed-ident",
    "custom-property-name",
];

/// Whether a bare `0` the grammar takes can only be a `<length>`: no `<number>`, `<integer>` or
/// `<dimension>` anywhere it reaches, and no type or property the data leaves undefined, which the
/// matcher lets match any component. A function (`fit-content(…)`, or the grammar of a type named for
/// one, `<anchor-size()>`) holds its arguments, which a value of one component is never among, so they
/// are not followed. `seen` holds the grammars already followed, so a grammar that refers to itself
/// ends.
fn bare_zero_is_length(node: &Node, seen: &mut Vec<Grammar>) -> bool {
    fn follow(grammar: Option<Grammar>, seen: &mut Vec<Grammar>) -> bool {
        let Some(grammar) = grammar else { return false };
        if seen.contains(&grammar) {
            return true;
        }
        seen.push(grammar);
        bare_zero_is_length(grammar.tree(), seen)
    }
    match node {
        Node::Keyword(_) | Node::Literal(_) | Node::Function(_) => true,
        Node::Type { name, grammar, .. } => match name.as_str() {
            "number" | "integer" | "dimension" => false,
            _ if SETTLED_TYPES.contains(&name.as_str()) => true,
            _ => follow(*grammar, seen),
        },
        Node::Property(grammar) => follow(*grammar, seen),
        Node::Seq(items) | Node::All(items) | Node::Any(items) | Node::One(items) => {
            items.iter().all(|item| bare_zero_is_length(item, seen))
        }
        Node::Repeat { node, .. } => bare_zero_is_length(node, seen),
    }
}

/// A grammar of the data, by its place in the table that holds it: a property's, or a type's
/// (`<length-percentage>`). One that names another holds its place, found when it is parsed, so
/// matching a value follows references without looking a name up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Grammar {
    Property(u16),
    Type(u16),
}

/// The grammars of one table, each parsed once for the process, when a value first reaches it.
type Trees = OnceLock<Box<[OnceLock<Node>]>>;

impl Grammar {
    fn property(name: &str) -> Option<Self> {
        Self::find(PROPERTY_SYNTAX, name).map(Self::Property)
    }

    fn of_type(name: &str) -> Option<Self> {
        Self::find(SYNTAXES, name).map(Self::Type)
    }

    fn find(table: &[(&str, &str)], name: &str) -> Option<u16> {
        table.binary_search_by(|(key, _)| (*key).cmp(name)).ok().map(|at| at as u16)
    }

    fn text(self) -> &'static str {
        match self {
            Self::Property(at) => PROPERTY_SYNTAX[usize::from(at)].1,
            Self::Type(at) => SYNTAXES[usize::from(at)].1,
        }
    }

    fn tree(self) -> &'static Node {
        static PROPERTIES: Trees = OnceLock::new();
        static TYPES: Trees = OnceLock::new();
        let (trees, table, at) = match self {
            Self::Property(at) => (&PROPERTIES, PROPERTY_SYNTAX, at),
            Self::Type(at) => (&TYPES, SYNTAXES, at),
        };
        trees.get_or_init(|| table.iter().map(|_| OnceLock::new()).collect())[usize::from(at)]
            .get_or_init(|| Parser::new(self.text()).one())
    }
}

/// One component of a value, at its top level.
#[derive(Debug, Clone, PartialEq)]
enum Token<'a> {
    Ident(&'a str),
    Number {
        value: f64,
        integer: bool,
    },
    Percentage(f64),
    Dimension {
        value: f64,
        unit: &'a str,
    },
    Hash,
    String,
    /// A function, by name; its arguments are not kept.
    Function(&'a str),
    Comma,
    Slash,
    /// A bracketed or parenthesised block, or a character no grammar here matches.
    Other,
}

const SUBSTITUTIONS: &[&str] = &["var", "env", "attr"];

/// Whether the data knows enough about a component for a rejection to be right.
fn judgeable(token: &Token<'_>) -> bool {
    match token {
        Token::Ident(word) => word.starts_with("--") || known(KNOWN_WORDS, word),
        Token::Function(name) => {
            !SUBSTITUTIONS.iter().any(|s| name.eq_ignore_ascii_case(s)) && known(KNOWN_FUNCTIONS, name)
        }
        Token::Dimension { unit, .. } => unit_type(unit).is_some(),
        Token::Other => false,
        _ => true,
    }
}

fn known(table: &[&str], word: &str) -> bool {
    table.binary_search(&word.to_ascii_lowercase().as_str()).is_ok()
}

/// Splits a value into its top-level components; `None` when it cannot be read.
fn tokenize(text: &str) -> Option<Vec<Token<'_>>> {
    let bytes = text.as_bytes();
    let mut tokens = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let byte = bytes[at];
        if byte.is_ascii_whitespace() {
            at += 1;
            continue;
        }
        match byte {
            b',' => {
                tokens.push(Token::Comma);
                at += 1;
            }
            b'/' => {
                tokens.push(Token::Slash);
                at += 1;
            }
            b'"' | b'\'' => {
                at = string_end(bytes, at)?;
                tokens.push(Token::String);
            }
            b'#' => {
                at = name_end(bytes, at + 1);
                tokens.push(Token::Hash);
            }
            b'(' | b'[' | b'{' => {
                at = block_end(bytes, at)?;
                tokens.push(Token::Other);
            }
            _ if starts_number(bytes, at) => {
                let end = number_end(bytes, at);
                let value: f64 = text[at..end].parse().expect("number_end reads a float");
                let integer = !text[at..end].contains(['.', 'e', 'E']);
                at = end;
                if bytes.get(at) == Some(&b'%') {
                    at += 1;
                    tokens.push(Token::Percentage(value));
                } else if bytes.get(at).is_some_and(|b| b.is_ascii_alphabetic()) {
                    let unit_end = name_end(bytes, at);
                    tokens.push(Token::Dimension { value, unit: &text[at..unit_end] });
                    at = unit_end;
                } else {
                    tokens.push(Token::Number { value, integer });
                }
            }
            _ if starts_name(bytes, at) => {
                let end = name_end(bytes, at);
                if bytes.get(end) == Some(&b'(') {
                    tokens.push(Token::Function(&text[at..end]));
                    at = block_end(bytes, end)?;
                } else {
                    tokens.push(Token::Ident(&text[at..end]));
                    at = end;
                }
            }
            _ => {
                tokens.push(Token::Other);
                at += 1;
            }
        }
    }
    Some(tokens)
}

fn is_name_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_' || byte >= 0x80
}

fn starts_name(bytes: &[u8], at: usize) -> bool {
    let first = |i: usize| bytes.get(i).is_some_and(|&b| b.is_ascii_alphabetic() || b == b'_' || b >= 0x80);
    first(at) || bytes[at] == b'-' && (first(at + 1) || bytes.get(at + 1) == Some(&b'-'))
}

fn name_end(bytes: &[u8], mut at: usize) -> usize {
    while bytes.get(at).is_some_and(|&b| is_name_byte(b)) {
        at += 1;
    }
    at
}

fn starts_number(bytes: &[u8], at: usize) -> bool {
    let digit = |i: usize| bytes.get(i).is_some_and(u8::is_ascii_digit);
    let unsigned = |i: usize| digit(i) || bytes.get(i) == Some(&b'.') && digit(i + 1);
    unsigned(at) || matches!(bytes[at], b'+' | b'-') && unsigned(at + 1)
}

fn number_end(bytes: &[u8], mut at: usize) -> usize {
    let digits = |mut i: usize| {
        while bytes.get(i).is_some_and(u8::is_ascii_digit) {
            i += 1;
        }
        i
    };
    if matches!(bytes[at], b'+' | b'-') {
        at += 1;
    }
    at = digits(at);
    if bytes.get(at) == Some(&b'.') && bytes.get(at + 1).is_some_and(u8::is_ascii_digit) {
        at = digits(at + 1);
    }
    let exponent = match bytes.get(at + 1) {
        Some(b'+' | b'-') => at + 2,
        _ => at + 1,
    };
    if matches!(bytes.get(at), Some(b'e' | b'E')) && bytes.get(exponent).is_some_and(u8::is_ascii_digit) {
        at = digits(exponent);
    }
    at
}

fn string_end(bytes: &[u8], at: usize) -> Option<usize> {
    let quote = bytes[at];
    let mut i = at + 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => i += 2,
            byte if byte == quote => return Some(i + 1),
            _ => i += 1,
        }
    }
    None
}

/// The position after the block opening at `at`, past nested blocks and strings.
fn block_end(bytes: &[u8], at: usize) -> Option<usize> {
    let mut depth = 0usize;
    let mut i = at;
    while i < bytes.len() {
        match bytes[i] {
            b'"' | b'\'' => {
                i = string_end(bytes, i)?;
                continue;
            }
            b'(' | b'[' | b'{' => depth += 1,
            b')' | b']' | b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// The type a unit belongs to.
fn unit_type(unit: &str) -> Option<&'static str> {
    const LENGTHS: &[&str] = &[
        "cap", "ch", "cm", "cqb", "cqh", "cqi", "cqmax", "cqmin", "cqw", "dvb", "dvh", "dvi", "dvmax", "dvmin", "dvw",
        "em", "ex", "ic", "in", "lh", "lvb", "lvh", "lvi", "lvmax", "lvmin", "lvw", "mm", "pc", "pt", "px", "q",
        "rcap", "rch", "rem", "rex", "ric", "rlh", "svb", "svh", "svi", "svmax", "svmin", "svw", "vb", "vh", "vi",
        "vmax", "vmin", "vw",
    ];
    let unit = unit.to_ascii_lowercase();
    Some(match unit.as_str() {
        _ if LENGTHS.binary_search(&unit.as_str()).is_ok() => "length",
        "deg" | "grad" | "rad" | "turn" => "angle",
        "s" | "ms" => "time",
        "hz" | "khz" => "frequency",
        "dpi" | "dpcm" | "dppx" | "x" => "resolution",
        "fr" => "flex",
        _ => return None,
    })
}

/// A parsed grammar.
#[derive(Debug, Clone, PartialEq)]
enum Node {
    Keyword(String),
    /// A literal character: `,`, `/` or another delimiter.
    Literal(char),
    /// `<name>` or `<name [min,max]>`.
    Type {
        name: String,
        range: Option<(f64, f64)>,
        /// The type's own grammar; `None` for one the data does not define.
        grammar: Option<Grammar>,
    },
    /// `<'property'>`, by its grammar; `None` for one the data does not define.
    Property(Option<Grammar>),
    /// `name( … )`, matched by name.
    Function(String),
    Seq(Vec<Node>),
    /// `a && b`: each once, in any order.
    All(Vec<Node>),
    /// `a || b`: one or more, each at most once, in any order.
    Any(Vec<Node>),
    /// `a | b`.
    One(Vec<Node>),
    Repeat {
        node: Box<Node>,
        min: usize,
        max: usize,
        comma: bool,
    },
}

/// The grammar's own tokens.
#[derive(Debug, Clone, PartialEq)]
enum Syn {
    Word(String),
    Function(String),
    Type(String),
    Open,
    Close,
    Bar,
    Bars,
    Ands,
    Multiplier(usize, usize, bool),
    Literal(char),
}

struct Parser {
    tokens: Vec<Syn>,
    at: usize,
}

impl Parser {
    fn new(syntax: &str) -> Self {
        Self { tokens: lex(syntax), at: 0 }
    }

    fn peek(&self) -> Option<&Syn> {
        self.tokens.get(self.at)
    }

    /// `a | b | …`, the loosest.
    fn one(&mut self) -> Node {
        let mut options = vec![self.any()];
        while self.peek() == Some(&Syn::Bar) {
            self.at += 1;
            options.push(self.any());
        }
        single(options, Node::One)
    }

    fn any(&mut self) -> Node {
        let mut options = vec![self.all()];
        while self.peek() == Some(&Syn::Bars) {
            self.at += 1;
            options.push(self.all());
        }
        single(options, Node::Any)
    }

    fn all(&mut self) -> Node {
        let mut options = vec![self.seq()];
        while self.peek() == Some(&Syn::Ands) {
            self.at += 1;
            options.push(self.seq());
        }
        single(options, Node::All)
    }

    fn seq(&mut self) -> Node {
        let mut items = Vec::new();
        while let Some(item) = self.term() {
            items.push(item);
        }
        single(items, Node::Seq)
    }

    fn term(&mut self) -> Option<Node> {
        let mut node = match self.peek()?.clone() {
            Syn::Open => {
                self.at += 1;
                let inner = self.one();
                if self.peek() == Some(&Syn::Close) {
                    self.at += 1;
                }
                inner
            }
            Syn::Word(word) => {
                self.at += 1;
                Node::Keyword(word)
            }
            Syn::Function(name) => {
                self.at += 1;
                Node::Function(name)
            }
            Syn::Type(inner) => {
                self.at += 1;
                type_node(&inner)
            }
            Syn::Literal(character) => {
                self.at += 1;
                Node::Literal(character)
            }
            Syn::Close | Syn::Bar | Syn::Bars | Syn::Ands | Syn::Multiplier(..) => return None,
        };
        while let Some(Syn::Multiplier(min, max, comma)) = self.peek().cloned() {
            self.at += 1;
            node = Node::Repeat { node: Box::new(node), min, max, comma };
        }
        Some(node)
    }
}

fn single(mut items: Vec<Node>, wrap: fn(Vec<Node>) -> Node) -> Node {
    if items.len() == 1 { items.remove(0) } else { wrap(items) }
}

/// `<name>`, `<name [0,∞]>` or `<'property'>`, from the text between the angle brackets.
fn type_node(inner: &str) -> Node {
    let inner = inner.trim();
    if let Some(property) = inner.strip_prefix('\'').and_then(|rest| rest.strip_suffix('\'')) {
        return Node::Property(Grammar::property(property));
    }
    let (name, range) = match inner.split_once('[') {
        Some((name, range)) => {
            (name.trim(), range.trim_end_matches(']').split_once(',').map(|(min, max)| (bound(min), bound(max))))
        }
        None => (inner, None),
    };
    Node::Type { name: name.to_owned(), range, grammar: Grammar::of_type(name) }
}

/// A range bound: a number, `∞` or `-∞`, with any unit ignored.
fn bound(text: &str) -> f64 {
    let text = text.trim();
    match text {
        "∞" | "+∞" => f64::INFINITY,
        "-∞" => f64::NEG_INFINITY,
        _ => {
            let end =
                text.find(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-' || c == '+')).unwrap_or(text.len());
            text[..end].parse().unwrap_or(f64::NEG_INFINITY)
        }
    }
}

/// The grammar's tokens. A function's arguments are skipped: only its name is kept.
fn lex(syntax: &str) -> Vec<Syn> {
    let chars: Vec<char> = syntax.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            _ if c.is_whitespace() => i += 1,
            '[' => {
                out.push(Syn::Open);
                i += 1;
            }
            ']' => {
                out.push(Syn::Close);
                i += 1;
            }
            '|' if chars.get(i + 1) == Some(&'|') => {
                out.push(Syn::Bars);
                i += 2;
            }
            '|' => {
                out.push(Syn::Bar);
                i += 1;
            }
            '&' if chars.get(i + 1) == Some(&'&') => {
                out.push(Syn::Ands);
                i += 2;
            }
            // A type's text never holds another `>`: `<length [0,∞]>`, `<'width'>`, `<rgb()>`.
            '<' => {
                let end = chars[i + 1..].iter().position(|&c| c == '>').map_or(chars.len(), |p| i + 1 + p);
                out.push(Syn::Type(chars[i + 1..end].iter().collect()));
                i = end + 1;
            }
            '\'' => {
                let end = chars[i + 1..].iter().position(|&q| q == '\'').map_or(chars.len(), |p| i + 1 + p);
                let literal: String = chars[i + 1..end].iter().collect();
                out.push(match literal.chars().next() {
                    Some(first) if literal.chars().count() == 1 => Syn::Literal(first),
                    _ => Syn::Word(literal),
                });
                i = end + 1;
            }
            '?' => {
                out.push(Syn::Multiplier(0, 1, false));
                i += 1;
            }
            '*' => {
                out.push(Syn::Multiplier(0, usize::MAX, false));
                i += 1;
            }
            '+' => {
                out.push(Syn::Multiplier(1, usize::MAX, false));
                i += 1;
            }
            '!' => i += 1,
            '#' => {
                i += 1;
                let (min, max) = if chars.get(i) == Some(&'{') {
                    let (range, next) = braces(&chars, i);
                    i = next;
                    range
                } else {
                    (1, usize::MAX)
                };
                out.push(Syn::Multiplier(min, max, true));
            }
            '{' => {
                let ((min, max), next) = braces(&chars, i);
                i = next;
                out.push(Syn::Multiplier(min, max, false));
            }
            _ if c.is_alphabetic() || c == '-' && chars.get(i + 1).is_some_and(|n| n.is_alphabetic() || *n == '-') => {
                let start = i;
                while i < chars.len() && (chars[i].is_alphanumeric() || chars[i] == '-' || chars[i] == '_') {
                    i += 1;
                }
                let word: String = chars[start..i].iter().collect();
                if chars.get(i) == Some(&'(') {
                    let mut depth = 0;
                    while i < chars.len() {
                        match chars[i] {
                            '(' => depth += 1,
                            ')' => {
                                depth -= 1;
                                if depth == 0 {
                                    i += 1;
                                    break;
                                }
                            }
                            _ => {}
                        }
                        i += 1;
                    }
                    out.push(Syn::Function(word));
                } else {
                    out.push(Syn::Word(word));
                }
            }
            _ => {
                out.push(Syn::Literal(c));
                i += 1;
            }
        }
    }
    out
}

/// `{a}`, `{a,}` or `{a,b}` starting at `i`: the bounds and the position after the brace.
fn braces(chars: &[char], i: usize) -> ((usize, usize), usize) {
    let end = chars[i..].iter().position(|&c| c == '}').map_or(chars.len(), |p| i + p);
    let inner: String = chars[i + 1..end].iter().collect();
    let number = |text: &str| text.trim().parse().unwrap_or(0);
    let range = match inner.split_once(',') {
        Some((min, max)) if max.trim().is_empty() => (number(min), usize::MAX),
        Some((min, max)) => (number(min), number(max)),
        None => (number(&inner), number(&inner)),
    };
    (range, end + 1)
}

const MATH: &[&str] = &[
    "abs", "acos", "asin", "atan", "atan2", "calc", "clamp", "cos", "exp", "hypot", "log", "max", "min", "mod", "pow",
    "rem", "round", "sign", "sin", "sqrt", "tan",
];
const NUMERIC: &[&str] =
    &["length", "percentage", "number", "integer", "angle", "time", "frequency", "resolution", "flex", "dimension"];

/// Grammars nest; past this depth a type matches any one component.
const MAX_DEPTH: usize = 24;

struct Matcher {
    depth: usize,
    /// The range of the reference being expanded (`<length-percentage [0,∞]>`), for the base types
    /// inside it that state none of their own.
    range: Option<(f64, f64)>,
}

impl Matcher {
    /// Every position the node can end at, starting at `at`.
    fn ends(&self, node: &Node, tokens: &[Token<'_>], at: usize) -> Vec<usize> {
        let mut out = match node {
            Node::Keyword(word) => {
                one_if(matches!(tokens.get(at), Some(Token::Ident(found)) if found.eq_ignore_ascii_case(word)), at)
            }
            Node::Literal(character) => {
                one_if(matches!((character, tokens.get(at)), (',', Some(Token::Comma)) | ('/', Some(Token::Slash))), at)
            }
            Node::Function(name) => {
                one_if(matches!(tokens.get(at), Some(Token::Function(found)) if found.eq_ignore_ascii_case(name)), at)
            }
            Node::Type { name, range, grammar } => self.typed(name, *grammar, *range, tokens, at),
            Node::Property(grammar) => match grammar {
                Some(grammar) => self.deeper(grammar.tree(), None, tokens, at),
                None => one_if(at < tokens.len(), at),
            },
            Node::Seq(items) => self.sequence(items, tokens, at),
            Node::One(options) => options.iter().flat_map(|option| self.ends(option, tokens, at)).collect(),
            Node::All(items) => self.unordered(items, tokens, at, true),
            Node::Any(items) => self.unordered(items, tokens, at, false),
            Node::Repeat { node, min, max, comma } => self.repeat(node, *min, *max, *comma, tokens, at),
        };
        out.sort_unstable();
        out.dedup();
        out
    }

    /// A sequence, with the commas CSS leaves out (CSS Values 4, 2.6): a `,` is omitted when nothing
    /// before it in the sequence matched, since its start or the last comma, or when nothing after it
    /// does. So `background`'s `<bg-layer>#? , <final-bg-layer>` takes a single layer. A
    /// comma written where it could be left out still matches, so no valid value is refused.
    fn sequence(&self, items: &[Node], tokens: &[Token<'_>], at: usize) -> Vec<usize> {
        // Each path: where it stands, whether a component matched since the last comma, and whether
        // a comma was left out after one, so that nothing after it may match.
        let mut paths = vec![(at, false, false)];
        for item in items {
            let mut next = Vec::new();
            for &(start, matched, closed) in &paths {
                if *item == Node::Literal(',') {
                    if !closed && tokens.get(start) == Some(&Token::Comma) {
                        next.push((start + 1, false, false));
                    }
                    next.push((start, matched, closed || matched));
                    continue;
                }
                for end in self.ends(item, tokens, start) {
                    if !closed || end == start {
                        next.push((end, matched || end > start, closed));
                    }
                }
            }
            next.sort_unstable();
            next.dedup();
            paths = next;
        }
        paths.into_iter().map(|(end, ..)| end).collect()
    }

    fn deeper(&self, node: &Node, range: Option<(f64, f64)>, tokens: &[Token<'_>], at: usize) -> Vec<usize> {
        if self.depth >= MAX_DEPTH {
            return one_if(at < tokens.len(), at);
        }
        Matcher { depth: self.depth + 1, range }.ends(node, tokens, at)
    }

    fn typed(
        &self,
        name: &str,
        grammar: Option<Grammar>,
        range: Option<(f64, f64)>,
        tokens: &[Token<'_>],
        at: usize,
    ) -> Vec<usize> {
        let Some(token) = tokens.get(at) else { return Vec::new() };
        let range = range.or(self.range);
        let in_range = |value: f64| range.is_none_or(|(min, max)| value >= min && value <= max);
        if let Token::Function(function) = token
            && NUMERIC.contains(&name)
            && MATH.iter().any(|math| function.eq_ignore_ascii_case(math))
        {
            return vec![at + 1];
        }
        let base = match (name, token) {
            ("length", Token::Number { value, .. }) => Some(*value == 0.0),
            ("length" | "angle" | "time" | "frequency" | "resolution" | "flex", Token::Dimension { value, unit }) => {
                Some(unit_type(unit) == Some(name) && in_range(*value))
            }
            ("dimension", Token::Dimension { value, .. }) | ("percentage", Token::Percentage(value)) => {
                Some(in_range(*value))
            }
            ("number", Token::Number { value, .. }) => Some(in_range(*value)),
            ("integer", Token::Number { value, integer }) => Some(*integer && in_range(*value)),
            ("string", Token::String) | ("hex-color", Token::Hash) => Some(true),
            ("url", Token::Function(function)) => Some(function.eq_ignore_ascii_case("url")),
            // A `<dashed-ident>` is a `<custom-ident>` too (CSS Values 4).
            ("ident" | "custom-ident", Token::Ident(_)) => Some(true),
            ("dashed-ident" | "custom-property-name", Token::Ident(word)) => Some(word.starts_with("--")),
            (
                "length"
                | "angle"
                | "time"
                | "frequency"
                | "resolution"
                | "flex"
                | "dimension"
                | "percentage"
                | "number"
                | "integer"
                | "string"
                | "hex-color"
                | "url"
                | "ident"
                | "custom-ident"
                | "dashed-ident"
                | "custom-property-name",
                _,
            ) => Some(false),
            _ => None,
        };
        match base {
            Some(matched) => one_if(matched, at),
            None => match grammar {
                Some(grammar) => self.deeper(grammar.tree(), range, tokens, at),
                None => vec![at + 1],
            },
        }
    }

    /// `&&` (every item, once each) and `||` (at least one, at most once each), in any order.
    fn unordered(&self, items: &[Node], tokens: &[Token<'_>], at: usize, every: bool) -> Vec<usize> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        let mut frontier = vec![(at, vec![false; items.len()])];
        while let Some((position, used)) = frontier.pop() {
            if !seen.insert((position, used.clone())) {
                continue;
            }
            let count = used.iter().filter(|u| **u).count();
            if count > 0 && (!every || count == items.len()) {
                out.push(position);
            }
            for (index, item) in items.iter().enumerate() {
                if used[index] {
                    continue;
                }
                // An optional item that matches nothing still counts as used.
                for end in self.ends(item, tokens, position) {
                    let mut next = used.clone();
                    next[index] = true;
                    frontier.push((end, next));
                }
            }
        }
        out
    }

    fn repeat(&self, node: &Node, min: usize, max: usize, comma: bool, tokens: &[Token<'_>], at: usize) -> Vec<usize> {
        let mut out = Vec::new();
        let mut current = vec![at];
        let mut count = 0;
        if min == 0 {
            out.push(at);
        }
        while !current.is_empty() && count < max && count <= tokens.len() {
            let mut next = Vec::new();
            for &start in &current {
                let from = if comma && count > 0 {
                    match tokens.get(start) {
                        Some(Token::Comma) => start + 1,
                        _ => continue,
                    }
                } else {
                    start
                };
                next.extend(self.ends(node, tokens, from).into_iter().filter(|&end| end > start));
            }
            next.sort_unstable();
            next.dedup();
            count += 1;
            if count >= min {
                out.extend(&next);
            }
            current = next;
        }
        out
    }
}

fn one_if(matched: bool, at: usize) -> Vec<usize> {
    if matched { vec![at + 1] } else { Vec::new() }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn verdict(property: &str, value: &str) -> Verdict {
        check(property, value)
    }

    #[test]
    fn remembers_a_verdict_as_it_was_judged() {
        for (property, value) in [("color", "#fff"), ("padding", "red"), ("padding", "var(--gap)")] {
            let first = check(property, value);
            assert_eq!(check(property, value), first, "{property}: {value}");
            assert_eq!(judge(property, value), first, "{property}: {value}");
        }
        // The same value on another property is its own entry.
        assert_eq!(check("color", "12px"), judge("color", "12px"));
        assert_eq!(check("width", "12px"), Verdict::Accepted);
    }

    #[test]
    fn starts_over_past_its_limit() {
        // A thread of its own, so the other tests' verdicts are not counted.
        std::thread::spawn(|| {
            assert_eq!(remembered("padding", "1px", 2), Verdict::Accepted);
            assert_eq!(remembered("padding", "red", 2), judge("padding", "red"));
            assert_eq!(VERDICTS.with(|verdicts| verdicts.borrow().len), 2);
            // A third distinct pair finds the table full: it is emptied, then holds the new one.
            assert_eq!(remembered("display", "flex", 2), Verdict::Accepted);
            VERDICTS.with(|verdicts| {
                let verdicts = verdicts.borrow();
                assert_eq!(verdicts.len, 1);
                assert!(!verdicts.by_property.contains_key("padding"));
            });
            // A forgotten pair is judged again, to the same verdict.
            assert_eq!(remembered("padding", "red", 2), judge("padding", "red"));
        })
        .join()
        .unwrap();
    }

    #[test]
    fn accepts_what_the_grammars_allow() {
        for (property, value) in [
            ("padding", "1rem"),
            ("padding", "1px 2px 3px 4px"),
            ("padding", "0"),
            ("padding", "calc(1rem + 2px)"),
            ("margin", "-4px auto"),
            ("display", "inline flex"),
            ("display", "flex"),
            ("display", "grid"),
            ("color", "red"),
            ("color", "#06c"),
            ("color", "currentColor"),
            ("color", "light-dark(black, white)"),
            ("color", "oklch(54.6% 0.245 262.881)"),
            ("background-color", "transparent"),
            ("align-self", "anchor-center"),
            ("align-self", "safe center"),
            ("width", "calc-size(auto, size)"),
            ("width", "anchor-size(width)"),
            ("width", "fit-content"),
            ("opacity", "0.5"),
            ("opacity", "50%"),
            ("z-index", "10"),
            ("font-weight", "600"),
            ("line-height", "1.5"),
            ("transition-duration", "150ms"),
            ("transition-property", "translate, background-color"),
            ("border", "1px solid gainsboro"),
            ("border-radius", "8px / 4px"),
            ("translate", "0 1px"),
            ("rotate", "45deg"),
            ("font-family", "serif"),
            ("grid-template-columns", "1fr 2fr"),
            ("aspect-ratio", "16 / 9"),
            ("content", "''"),
            ("background-image", "url(a.png)"),
            ("transform", "translateX(1px) rotate(2deg)"),
            ("box-shadow", "0 0 0 2px red, inset 0 1px 0 black"),
            ("position-anchor", "--anchor"),
            ("transition-timing-function", "cubic-bezier(0.4, 0, 0.2, 1)"),
            ("padding", "inherit"),
            ("display", "revert-layer"),
            // One layer: the comma before `<final-bg-layer>` is left out with the layers it follows.
            ("background", "red"),
            ("background", "radial-gradient(red, blue)"),
            ("background", "radial-gradient(120% 90% at 20% 10%, #7c3aed, #1e1b4b 55%, #020617)"),
            ("background", "linear-gradient(135deg, red, blue 45%)"),
            ("background", "conic-gradient(from 0deg at 50% 50%, red, blue)"),
            ("background", "red radial-gradient(circle at 50% 50%, red, blue)"),
            ("background", "url(a.png) center / cover no-repeat"),
            ("background", "url(a.png) no-repeat, linear-gradient(red, blue), white"),
            // Since mdn-data 2.38.
            ("color-interpolation", "linearRGB"),
            ("color-interpolation", "in oklch longer hue"),
            ("margin-trim", "block"),
            ("margin-trim", "block-end block-start"),
        ] {
            assert_eq!(verdict(property, value), Verdict::Accepted, "{property}: {value}");
        }
    }

    #[test]
    fn rejects_known_words_in_the_wrong_place() {
        for (property, value) in [
            ("padding", "red"),
            ("padding", "-4px"),
            ("padding", "1px 2px 3px 4px 5px"),
            ("display", "center"),
            ("color", "12px"),
            ("width", "-4px"),
            ("opacity", "solid"),
            ("z-index", "1.5"),
            ("transition-duration", "150px"),
            ("font-weight", "12px"),
            ("align-self", "space-between"),
            ("border-style", "1px"),
            ("padding", "1rem,"),
            ("width", "\"text\""),
            ("background", "solid"),
            ("background", "red, url(a.png)"),
            // `margin-trim`'s grammar before mdn-data 2.38.
            ("margin-trim", "all"),
            ("margin-trim", "block block-start"),
        ] {
            // A rejection names the property's own syntax.
            let expected = Grammar::property(property).unwrap().text();
            assert_eq!(verdict(property, value), Verdict::Rejected { expected }, "{property}: {value}");
        }
        assert_eq!(
            verdict("padding", "red"),
            Verdict::Rejected { expected: Grammar::property("padding").unwrap().text() }
        );
    }

    #[test]
    fn leaves_what_it_cannot_judge() {
        for (property, value) in [
            // A word or a function no grammar names: newer CSS, or the author's own.
            ("animation-name", "spin"),
            ("font-family", "Inter, system-ui"),
            ("width", "brand-new-function(1px)"),
            ("display", "brand-new-keyword"),
            // A word only a grammar older than the data named (`margin-trim` before mdn-data 2.38).
            ("margin-trim", "in-flow"),
            // Substitutions and units outside the data.
            ("padding", "var(--gap)"),
            ("padding", "env(safe-area-inset-top)"),
            ("width", "4zz"),
            // A bracketed block, a character no grammar here reads, and an unreadable value.
            ("grid-template-columns", "[full] 1fr [end]"),
            ("padding", "1px !important"),
            ("padding", "'unterminated"),
            ("padding", "fn(1px"),
            ("padding", "(1px"),
            // A property without a grammar.
            ("not-a-property", "red"),
        ] {
            assert_eq!(verdict(property, value), Verdict::Unchecked, "{property}: {value}");
        }
    }

    #[test]
    fn reads_numbers_strings_and_hashes() {
        assert_eq!(
            tokenize("+1.5e3 -.5% 2E-2px 'a\\'b' #fff a/b"),
            Some(vec![
                Token::Number { value: 1500.0, integer: false },
                Token::Percentage(-0.5),
                Token::Dimension { value: 0.02, unit: "px" },
                Token::String,
                Token::Hash,
                Token::Ident("a"),
                Token::Slash,
                Token::Ident("b"),
            ])
        );
        assert_eq!(tokenize("1e"), Some(vec![Token::Dimension { value: 1.0, unit: "e" }]));
        assert_eq!(tokenize("1."), Some(vec![Token::Number { value: 1.0, integer: true }, Token::Other]));
        assert_eq!(tokenize("--x -a -"), Some(vec![Token::Ident("--x"), Token::Ident("-a"), Token::Other]));
        assert_eq!(tokenize("f(\"(\") é"), Some(vec![Token::Function("f"), Token::Ident("é")]));
        assert_eq!(tokenize("f(\"unterminated)"), None);
        // Nested blocks close at their own depth.
        assert_eq!(tokenize("f(g(1)) [a [b]]"), Some(vec![Token::Function("f"), Token::Other]));
    }

    #[test]
    fn parses_value_definition_syntax() {
        let word = |w: &str| Node::Keyword(w.to_owned());
        assert_eq!(Parser::new("a | b c").one(), Node::One(vec![word("a"), Node::Seq(vec![word("b"), word("c")])]));
        assert_eq!(Parser::new("a || b && c").one(), Node::Any(vec![word("a"), Node::All(vec![word("b"), word("c")])]));
        assert_eq!(
            Parser::new("[ a ]#{1,2} b{2} c{1,} d? e* f+").one(),
            Node::Seq(vec![
                Node::Repeat { node: Box::new(word("a")), min: 1, max: 2, comma: true },
                Node::Repeat { node: Box::new(word("b")), min: 2, max: 2, comma: false },
                Node::Repeat { node: Box::new(word("c")), min: 1, max: usize::MAX, comma: false },
                Node::Repeat { node: Box::new(word("d")), min: 0, max: 1, comma: false },
                Node::Repeat { node: Box::new(word("e")), min: 0, max: usize::MAX, comma: false },
                Node::Repeat { node: Box::new(word("f")), min: 1, max: usize::MAX, comma: false },
            ])
        );
        assert_eq!(
            Parser::new("<length [0,∞]> <'width'> <x [-∞,+∞]> <y [1px,abc]> f( a ( b ) ) 'x' 'yz' a#  [ b ]!").one(),
            Node::Seq(vec![
                Node::Type { name: "length".into(), range: Some((0.0, f64::INFINITY)), grammar: None },
                Node::Property(Grammar::property("width")),
                Node::Type { name: "x".into(), range: Some((f64::NEG_INFINITY, f64::INFINITY)), grammar: None },
                Node::Type { name: "y".into(), range: Some((1.0, f64::NEG_INFINITY)), grammar: None },
                Node::Function("f".into()),
                Node::Literal('x'),
                word("yz"),
                Node::Repeat { node: Box::new(word("a")), min: 1, max: usize::MAX, comma: true },
                word("b"),
            ])
        );
        // A stray closing bracket or combinator ends the sequence where it stands.
        assert_eq!(Parser::new("] a").one(), Node::Seq(Vec::new()));
        assert_eq!(Parser::new("[ a").one(), word("a"));
        assert_eq!(Parser::new("{2").one(), Node::Seq(Vec::new()));
        assert_eq!(Parser::new("a 'unterminated").one(), Node::Seq(vec![word("a"), word("unterminated")]));
        assert_eq!(Parser::new("-moz-x | --y").one(), Node::One(vec![word("-moz-x"), word("--y")]));
    }

    #[test]
    fn matches_combinators() {
        let tokens = tokenize("a b").unwrap();
        let matcher = Matcher { depth: 0, range: None };
        let ends = |syntax: &str| matcher.ends(&Parser::new(syntax).one(), &tokens, 0);
        assert_eq!(ends("a && b"), vec![2]);
        assert_eq!(ends("b && a"), vec![2]);
        assert_eq!(ends("[a]? && [b]?"), vec![0, 1, 2]);
        assert_eq!(ends("a || b"), vec![1, 2]);
        assert_eq!(ends("c || d"), Vec::<usize>::new());
        assert_eq!(ends("[a | b]{2}"), vec![2]);
        assert_eq!(ends("[a | b]{3}"), Vec::<usize>::new());
        assert_eq!(ends("a#"), vec![1]);
        let listed = tokenize("a, a").unwrap();
        assert_eq!(matcher.ends(&Parser::new("a#").one(), &listed, 0), vec![1, 3]);
        assert_eq!(matcher.ends(&Parser::new("a ','").one(), &listed, 0), vec![1, 2]);
        assert_eq!(matcher.ends(&Parser::new("a '~'").one(), &listed, 0), Vec::<usize>::new());
        // A comma is left out when nothing before it in the sequence matched, or nothing after it.
        assert_eq!(matcher.ends(&Parser::new("',' a").one(), &tokens, 0), vec![1]);
        assert_eq!(matcher.ends(&Parser::new("a ',' c?").one(), &tokens, 0), vec![1]);
        assert_eq!(matcher.ends(&Parser::new("a ',' a").one(), &listed, 0), vec![3]);
        // Between two components that both match, it must be written.
        assert_eq!(matcher.ends(&Parser::new("a ',' b").one(), &tokens, 0), Vec::<usize>::new());
        // An undefined type matches any one component; at the end of the value, none.
        assert_eq!(matcher.ends(&Parser::new("<undefined-type>").one(), &tokens, 0), vec![1]);
        assert_eq!(matcher.ends(&Parser::new("<length>").one(), &tokens, 2), Vec::<usize>::new());
        assert_eq!(matcher.ends(&Parser::new("<'not-a-property'>").one(), &tokens, 0), vec![1]);
        // Past the depth limit a reference matches any one component.
        let deep = Matcher { depth: MAX_DEPTH, range: None };
        assert_eq!(deep.ends(&Parser::new("<'padding'>").one(), &tokens, 0), vec![1]);
    }

    #[test]
    fn matches_base_types() {
        let matcher = Matcher { depth: 0, range: None };
        let fits = |syntax: &str, value: &str| {
            let tokens = tokenize(value).unwrap();
            matcher.ends(&Parser::new(syntax).one(), &tokens, 0).contains(&tokens.len())
        };
        assert!(fits("<angle>", "1turn") && fits("<time>", "1s") && fits("<frequency>", "1khz"));
        assert!(fits("<resolution>", "2x") && fits("<flex>", "1fr") && fits("<dimension>", "3zz"));
        assert!(fits("<integer [1,∞]>", "2") && !fits("<integer [1,∞]>", "0") && !fits("<integer>", "1.5"));
        assert!(fits("<string>", "'a'") && fits("<url>", "url(a)") && !fits("<url>", "src(a)"));
        assert!(fits("<custom-ident>", "a") && fits("<custom-ident>", "--a"));
        assert!(fits("<dashed-ident>", "--a") && !fits("<dashed-ident>", "a"));
        assert!(fits("<hex-color>", "#fff") && !fits("<hex-color>", "a"));
        assert!(fits("<length>", "max(1px, 2px)") && !fits("<string>", "calc(1px)"));
        assert!(!fits("<length>", "1deg") && !fits("<number>", "a"));
    }

    /// A word the data does not know, an edit or two from a keyword that makes the value fit, is a
    /// near miss with that keyword; so is a known word the grammar rejects, when a keyword near it
    /// fits. Nothing else is: no valid value, nothing the grammar takes a name of the author's own
    /// for, no substitution, unknown function, vendor value, multi-word guess or far word.
    #[test]
    fn finds_the_keyword_a_misspelt_word_meant() {
        let near = |property: &str, value: &str| near_miss(property, value).map(|miss| (miss.written, miss.keyword));
        for (property, value, written, keyword) in [
            ("display", "flx", "flx", "flex"),
            ("display", "inline-blok", "inline-blok", "inline-block"),
            ("display", "Grd", "Grd", "grid"),
            ("justify-content", "centre", "centre", "center"),
            ("justify-content", "safe centre", "centre", "center"),
            ("align-items", "strech", "strech", "stretch"),
            ("position", "absolue", "absolue", "absolute"),
            ("flex-direction", "colum", "colum", "column"),
            // A known word the grammar rejects, near a keyword that fits.
            ("display", "tables", "tables", "table"),
            // A word the data does not know, near a colour, where the grammar takes a colour.
            ("color", "gren", "gren", "green"),
            ("border-color", "balck", "balck", "black"),
            ("border", "1px solid balck", "balck", "black"),
            ("background", "whte", "whte", "white"),
            ("outline-color", "currentColr", "currentColr", "currentColor"),
            ("color", "CanvasTxt", "CanvasTxt", "CanvasText"),
        ] {
            assert_eq!(near(property, value), Some((written.to_owned(), keyword)), "{property}: {value}");
        }
        for (property, value) in [
            // Valid, or CSS-wide.
            ("display", "flex"),
            ("display", "inherit"),
            ("display", "unset"),
            // A name of the author's own, where the grammar takes one.
            ("animation-name", "fdae"),
            ("font-family", "Intr"),
            ("grid-area", "haeder"),
            ("view-transition-name", "crd"),
            ("list-style-type", "dics"),
            // A keyword the property's specification has and its grammar here lacks.
            ("position-area", "self-x-end"),
            ("justify-content", "flow-end"),
            // Substitutions, unknown functions, blocks, custom properties and vendor values.
            ("display", "var(--flx)"),
            ("display", "flx(1)"),
            ("width", "[flx]"),
            ("display", "--flx"),
            ("display", "-webkit-bx"),
            // Two unknown words, a word too far from every keyword, a short word, no grammar.
            ("justify-content", "sfae centre"),
            ("display", "flexbox-ish"),
            ("display", "fx"),
            ("display", "center"),
            ("--x", "flx"),
            ("not-a-property", "flx"),
            ("display", "'flx"),
            // A number in a keyword's place is not a word.
            ("display", "12"),
            // A colour is offered only where the grammar takes one, and never for a known word the
            // grammar rejects (`bold` is a keyword, one edit from `gold`).
            ("display", "gren"),
            ("padding", "balck"),
            ("color", "bold"),
            // A word a grammar takes as the author's own stays theirs, near a colour or not.
            ("font-family", "Rd"),
            ("animation-name", "gren"),
            ("transition-property", "colr"),
        ] {
            assert_eq!(near(property, value), None, "{property}: {value}");
        }
    }

    /// One unknown word is reported only where the grammar can take no word it does not name.
    #[test]
    fn finds_a_word_the_property_never_takes() {
        let takes = |property: &str, value: &str| {
            unknown_word(property, value).map(|takes| (takes.keywords.join(" "), takes.colour))
        };
        for (property, value, keywords, colour) in [
            ("position", "abs", "absolute fixed relative static sticky", false),
            ("position", "Abs", "absolute fixed relative static sticky", false),
            ("overflow", "scrollable", "auto clip hidden scroll visible", false),
            ("flex-wrap", "yes", "balance nowrap wrap wrap-reverse", false),
            // Colours are told apart from the keywords.
            ("color", "brand", "", true),
            ("accent-color", "brand", "auto", true),
            // No keyword at all: the syntax says it.
            ("padding-top", "tiny", "", false),
        ] {
            assert_eq!(takes(property, value), Some((keywords.to_owned(), colour)), "{property}: {value}");
        }
        assert!(takes("justify-content", "middling").is_some_and(|(keywords, _)| {
            keywords.contains("center") && !keywords.split(' ').any(|word| word == "safe")
        }));
        assert_eq!(unknown_word("padding-top", "tiny").unwrap().syntax, "<length-percentage [0,∞]>");
        for (property, value) in [
            // Valid, CSS-wide, or a known word: judged already.
            ("position", "absolute"),
            ("position", "revert-layer"),
            ("position", "center"),
            // A keyword a specification or a browser has that MDN's grammar lacks, near one or not.
            ("appearance", "base-select"),
            ("display", "Grid-Lanes"),
            ("text-justify", "distribute"),
            ("writing-mode", "lr-tb"),
            // A name of the author's own, or a type the data leaves undefined.
            ("animation-name", "abs"),
            ("animation", "abs"),
            ("font-family", "Inter"),
            ("grid-area", "sidebar"),
            ("grid-row-start", "sidebar"),
            ("view-transition-name", "card"),
            ("view-transition-class", "card"),
            ("list-style-type", "stars"),
            ("list-style", "stars"),
            ("transition-property", "opactiy"),
            ("will-change", "opactiy"),
            ("container-name", "card"),
            ("counter-reset", "chapter"),
            ("page", "cover"),
            ("link-parameters", "abs"),
            // Not one plain word.
            ("position", "-webkit-abs"),
            ("position", "--abs"),
            ("position", "__POSITION__"),
            ("position", "\u{e9}t\u{e9}"),
            ("position", "abs abs"),
            ("position", "abs()"),
            ("position", "var(--abs)"),
            ("position", "'abs'"),
            ("position", "12"),
            ("position", ""),
            // A vendor-prefixed or custom property, and one with no grammar.
            ("-webkit-line-clamp", "abs"),
            ("--x", "abs"),
            ("not-a-property", "abs"),
        ] {
            assert_eq!(takes(property, value), None, "{property}: {value}");
        }
    }

    #[test]
    fn writes_a_zero_length_as_0_only_where_0_is_that_length() {
        for (property, value) in [
            ("padding", "0px"),
            ("padding-top", "0rem"),
            ("width", "0em"),
            ("top", "0.0px"),
            ("margin-top", "00px"),
            ("inset", "0vh"),
            ("gap", "0PX"),
            ("flex-basis", "0px"),
            ("border-width", "0px"),
            ("letter-spacing", "0px"),
            ("font-size", "0px"),
            // A type the grammar names twice is followed once.
            ("translate", "0px"),
        ] {
            assert!(zero_length(property, value), "{property}: {value}");
        }
        for (property, value) in [
            // A bare 0 is a number where the grammar takes one: a factor, a grow, a count.
            ("line-height", "0px"),
            ("flex", "0px"),
            ("tab-size", "0px"),
            ("stroke-width", "0px"),
            ("border-image-width", "0px"),
            ("columns", "0px"),
            // Not a length.
            ("width", "0%"),
            ("transition-duration", "0s"),
            ("rotate", "0deg"),
            ("grid-auto-columns", "0fr"),
            ("image-resolution", "0x"),
            ("width", "0zz"),
            // Already a bare 0, a function, a substitution, or more than one component.
            ("width", "0"),
            ("width", "calc(0px)"),
            ("width", "var(--x, 0px)"),
            ("margin", "0px auto"),
            ("margin", "0px 0px"),
            // Not a zero, or not written as one this reads.
            ("width", "1px"),
            ("width", "05px"),
            ("width", "0.5px"),
            ("width", "0.px"),
            ("width", "-0px"),
            ("width", ".0px"),
            ("width", "0e0px"),
            ("width", ""),
            // A property with no grammar here, a custom property, and a grammar naming a type the
            // data leaves undefined, which matches anything.
            ("not-a-property", "0px"),
            ("-webkit-not-a-property", "0px"),
            ("--x", "0px"),
            ("link-parameters", "0px"),
        ] {
            assert!(!zero_length(property, value), "{property}: {value}");
        }
    }

    #[test]
    fn a_bare_zero_is_a_length_only_in_a_grammar_with_no_number() {
        let length = |syntax: &str| bare_zero_is_length(&Parser::new(syntax).one(), &mut Vec::new());
        assert!(length("auto | <length-percentage> | fit-content(<number>)"));
        assert!(length("[ <length> <'padding-top'>? ]# / none"));
        assert!(length("<length> && <anchor-size()> || x"));
        for syntax in
            ["<number> | <length>", "<length> <integer>?", "<dimension>", "<undefined-type>", "<'not-a-property'>"]
        {
            assert!(!length(syntax), "{syntax}");
        }
    }
}
