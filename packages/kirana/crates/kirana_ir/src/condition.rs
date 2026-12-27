//! Conditions and their normal form ([08](../../../../spec/08-conditions-and-cascade.md#condition-kinds)).

use std::cell::RefCell;
use std::cmp::Ordering;
use std::fmt;
use std::sync::{Arc, OnceLock};

use kirana_css_data::media::{FeatureMiss, misspelt_feature};
use kirana_css_data::supports::{misspelt_declaration, misspelt_function};
use kirana_css_data::{is_pseudo_class, nearest_pseudo_class, pseudo_class_rank};
use kirana_shared::{FxHashMap, hash_parts};

/// How a relation reader is placed relative to the anchor.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum RelationKind {
    /// The reader is a descendant of the anchor (`field.within`).
    Within,
    /// The reader is a child of the anchor (`field.parent`), as Tailwind's `*:` reads it.
    Parent,
    /// The reader is a later sibling of the anchor (`field.after`).
    After,
    /// The reader is an earlier sibling of the anchor (`field.before`).
    Before,
}

impl RelationKind {
    /// Canonical text, part of a relation condition's: written here rather than derived from the
    /// variant's name, since class names hash it and a module that keeps a read writes it.
    pub fn canonical(self) -> &'static str {
        match self {
            RelationKind::Within => "Within",
            RelationKind::Parent => "Parent",
            RelationKind::After => "After",
            RelationKind::Before => "Before",
        }
    }
}

/// One condition under which a declaration applies.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Condition {
    /// `:hover`, `:nth-child(2n)`, `:has(> svg)`. The text includes the leading colon.
    Pseudo(String),
    /// `[data-state="open"]`, including brackets.
    Attribute(String),
    /// The query after `@media`.
    Media(String),
    /// `@container [name] query`.
    Container { name: Option<String>, query: String },
    /// The condition after `@supports`.
    Supports(String),
    /// A relation read: the anchor's marker class and the anchor's own state selectors.
    Relation { marker: String, kind: RelationKind, state: String },
    /// A `nearest()` read (D-136): the nearest anchor above the element, of the relation whose
    /// marker this is or of one whose marker is in `outside` (sorted, without repeats), is the
    /// relation's own and is in `state`. Each anchor publishes it in the custom property `property`,
    /// named from the rest, which an atom reads with a container style query.
    Nearest { marker: String, state: String, outside: Vec<String>, property: String },
}

/// The four condition classes of ladder step 3, weakest first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ConditionClass {
    AtRule,
    Relation,
    PseudoClass,
    Attribute,
}

/// Why a condition key was rejected.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConditionError {
    pub key: String,
    pub reason: String,
}

impl fmt::Display for ConditionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{:?}: {}", self.key, self.reason)
    }
}

/// Collapses runs of whitespace to one space and trims.
pub fn collapse_whitespace(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl Condition {
    /// The class used by ladder step 3. A `parent()` read ranks with the pseudo-classes: it compiles
    /// to the selector on the element's parent that `:where(… > *)` writes, and replaces it (D-104).
    pub fn class(&self) -> ConditionClass {
        match self {
            Condition::Pseudo(_) => ConditionClass::PseudoClass,
            Condition::Attribute(_) => ConditionClass::Attribute,
            Condition::Relation { kind: RelationKind::Parent, .. } => ConditionClass::PseudoClass,
            Condition::Relation { .. } | Condition::Nearest { .. } => ConditionClass::Relation,
            Condition::Media(_) | Condition::Container { .. } | Condition::Supports(_) => ConditionClass::AtRule,
        }
    }

    /// Canonical text: used for normal-form sorting, hashing and the final tie-break.
    pub fn canonical(&self) -> String {
        let mut canonical = String::new();
        self.push_canonical(&mut canonical);
        canonical
    }

    /// [`Condition::canonical`] written onto `out`, for a set's text built in one string.
    fn push_canonical(&self, out: &mut String) {
        // Pushed piece by piece: every class with a condition hashes this text, and the formatter
        // costs several times the copy.
        let pieces: [&str; 5] = match self {
            Condition::Pseudo(text) | Condition::Attribute(text) => [text, "", "", "", ""],
            Condition::Media(query) => ["@media ", query, "", "", ""],
            Condition::Container { name: Some(name), query } => ["@container ", name, " ", query, ""],
            Condition::Container { name: None, query } => ["@container ", query, "", "", ""],
            Condition::Supports(query) => ["@supports ", query, "", "", ""],
            Condition::Relation { marker, kind, state } => ["relation ", kind.canonical(), " .", marker, state],
            Condition::Nearest { marker, state, .. } => ["relation Nearest .", marker, state, "", ""],
        };
        out.reserve(pieces.iter().map(|piece| piece.len()).sum());
        pieces.iter().for_each(|piece| out.push_str(piece));
        if let Condition::Nearest { outside, .. } = self {
            for limit in outside {
                out.push_str(" outside .");
                out.push_str(limit);
            }
        }
    }

    /// Whether this condition belongs in the rule's selector (not an at-rule wrapper).
    pub fn is_selector(&self) -> bool {
        !matches!(self.class(), ConditionClass::AtRule)
    }
}

/// Parses a string condition key into one or more conditions. Compound selector keys such as
/// `"[aria-haspopup]:active"` split into one condition per simple selector (D-038).
pub fn parse_condition_key(key: &str) -> Result<Vec<Condition>, ConditionError> {
    let error = |reason: &str| ConditionError { key: key.to_owned(), reason: reason.to_owned() };
    let trimmed = key.trim();
    if crate::style_end_outside_string(trimmed) {
        return Err(error(crate::STYLE_END_REASON));
    }
    if let Some(query) = trimmed.strip_prefix("@media") {
        let query = query_form(query);
        return if query.is_empty() { Err(error("empty @media query")) } else { Ok(vec![Condition::Media(query)]) };
    }
    if let Some(rest) = trimmed.strip_prefix("@supports") {
        let query = collapse_whitespace(rest);
        return if query.is_empty() {
            Err(error("empty @supports condition"))
        } else {
            Ok(vec![Condition::Supports(query)])
        };
    }
    if let Some(rest) = trimmed.strip_prefix("@container") {
        if rest.trim().is_empty() {
            return Err(error("empty @container query"));
        }
        let (name, query) = container_parts(rest);
        return Ok(vec![Condition::Container { name, query }]);
    }
    if trimmed.starts_with('@') {
        return Err(error("only @media, @container and @supports conditions are supported"));
    }
    parse_simple_selectors(trimmed).map_err(|reason| ConditionError { key: key.to_owned(), reason })
}

/// The container name and the query, in [`query_form`]'s form, of the text a `@container` rule writes
/// after its at-keyword: the one reading of a `@container` key and of the `container()` helper's
/// query, so a name written at the start of either is the container's and the two never make one
/// condition text for two conditions. The first word names the container when
/// [`is_container_name`] says it does; otherwise the whole text is the query.
pub fn container_parts(text: &str) -> (Option<String>, String) {
    let text = collapse_whitespace(text);
    match text.split_once(' ') {
        Some((name, query)) if is_container_name(name) => (Some(name.to_owned()), query_form(query)),
        _ => (None, query_form(&text)),
    }
}

/// Whether the first word of a `@container` key names the container: `<container-name>?
/// <container-query>`, where a name is an identifier other than the keywords `none`, `and`, `not`
/// and `or`, in any case (CSS Conditional Rules 5). A word holding anything else opens the query: a
/// group (`(width > 40rem)`) or a function (`style(--x: 1)`, `scroll-state(stuck: top)`), whichever
/// functions the grammar comes to hold. An identifier written with an escape is read as the query's,
/// which writes the same text.
pub fn is_container_name(word: &str) -> bool {
    let name_character = |character: char| is_name_character(character) || !character.is_ascii();
    let after_dash = word.strip_prefix('-').unwrap_or(word);
    after_dash.starts_with(|first: char| !first.is_ascii_digit() && name_character(first))
        && word.chars().all(name_character)
        && !["none", "and", "not", "or"].iter().any(|keyword| word.eq_ignore_ascii_case(keyword))
}

/// A media or container query in one form, so that two spellings of one query are one condition and
/// the later replaces the earlier, as a merge does, instead of tying with it on the ladder:
/// whitespace collapsed; `(min-width: 40rem)` and `(max-width: 40rem)` in range syntax,
/// `(width >= 40rem)` and `(width <= 40rem)`, as `@kirana-style/preset-scales` spells its breakpoints
/// and the minified output writes every one; a range with its value first turned round
/// (`(40rem <= width)`); one space around a range's operator and after a feature's colon; feature
/// names in lower case. A prefixed feature (`-webkit-min-device-pixel-ratio`) has no range form and
/// keeps its own; a two-sided range only gets its spacing. A function's argument (`style(--x:1)`,
/// `scroll-state(stuck:top)`) and every group inside one is not a media or container feature: it only
/// gets its spacing ([`argument_form`]), since `style(min-width: 10px)` asks for the `min-width`
/// property, not a container's width.
pub fn query_form(query: &str) -> String {
    let query = collapse_whitespace(query);
    let mut out = String::with_capacity(query.len());
    // For each group open around the text read so far, whether it is a function's or inside one.
    let mut arguments: Vec<bool> = Vec::new();
    let mut rest = query.as_str();
    while let Some(at) = rest.find(['(', ')']) {
        out.push_str(&rest[..at]);
        let opens = rest.as_bytes()[at] == b'(';
        rest = &rest[at + 1..];
        if !opens {
            arguments.pop();
            out.push(')');
            continue;
        }
        let argument = arguments.last() == Some(&true) || out.ends_with(is_name_character);
        out.push('(');
        match rest.find(['(', ')']) {
            // A leaf: a group with no group inside it.
            Some(close) if rest.as_bytes()[close] == b')' => {
                let inside = &rest[..close];
                out.push_str(&if argument { argument_form(inside) } else { feature_form(inside) });
                out.push(')');
                rest = &rest[close + 1..];
            }
            _ => arguments.push(argument),
        }
    }
    out.push_str(rest);
    out
}

/// One group's inside, in a function's argument, in [`query_form`]'s form: a declaration or feature
/// written `name:value` with one space after its colon, as `style(--x: 1)` and `scroll-state(stuck:
/// top)` read the same either way; the name's case and anything else are kept as written, since a
/// custom property's name is case-sensitive and a range (`style(--x > 1)`) is left alone.
fn argument_form(argument: &str) -> String {
    match declaration_parts(argument) {
        Some((name, value)) => format!("{name}: {}", value.trim()),
        None => argument.trim().to_owned(),
    }
}

/// One `(feature)`'s inside in [`query_form`]'s form.
fn feature_form(feature: &str) -> String {
    let feature = feature.trim();
    if let Some((name, value)) = feature.split_once(':') {
        let name = name.trim().to_ascii_lowercase();
        let value = value.trim();
        if !is_feature_name(&name) {
            return feature.to_owned();
        }
        return match (name.strip_prefix("min-"), name.strip_prefix("max-")) {
            (Some(name), _) => format!("{name} >= {value}"),
            (_, Some(name)) => format!("{name} <= {value}"),
            _ => format!("{name}: {value}"),
        };
    }
    let parts = range_parts(feature);
    match parts.as_slice() {
        [left, operator, right] if is_feature_name(left) && !is_feature_name(right) => {
            format!("{} {operator} {right}", left.to_ascii_lowercase())
        }
        [left, operator, right] if is_feature_name(right) && !is_feature_name(left) => {
            let turned = match operator.as_str() {
                "<" => ">",
                "<=" => ">=",
                ">" => "<",
                ">=" => "<=",
                other => other,
            };
            format!("{} {turned} {left}", right.to_ascii_lowercase())
        }
        [_, _, _, _, _] => parts.join(" "),
        _ => feature.to_owned(),
    }
}

/// A range feature split into its operands and operators (`<`, `<=`, `>`, `>=`, `=`), each trimmed.
fn range_parts(feature: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut operand = String::new();
    let mut characters = feature.chars().peekable();
    while let Some(character) = characters.next() {
        if matches!(character, '<' | '>' | '=') {
            parts.push(operand.trim().to_owned());
            operand.clear();
            let mut operator = character.to_string();
            if character != '=' && characters.peek() == Some(&'=') {
                operator.push('=');
                characters.next();
            }
            parts.push(operator);
        } else {
            operand.push(character);
        }
    }
    parts.push(operand.trim().to_owned());
    parts
}

/// Whether `text` is a feature's name (`width`, `min-resolution`) rather than a value (`40rem`, `16/9`).
fn is_feature_name(text: &str) -> bool {
    let mut characters = text.chars();
    let first = match characters.next() {
        Some('-') => characters.next(),
        first => first,
    };
    first.is_some_and(|first| first.is_ascii_alphabetic())
        && text.chars().all(|character| character.is_ascii_alphanumeric() || character == '-')
}

/// The features of a `@media`, `@container` or `@supports` condition key the browser would not know,
/// each with the name or keyword it was most likely meant to be ([`misspelt_feature`], and for
/// `@supports` [`misspelt_declaration`] and [`misspelt_function`]): `(widht >= 40rem)`,
/// `(hover: hovr)`, `(dispaly: grid)`. A browser reads an unknown feature as false, so the query never
/// matches. The key is read as written, before [`query_form`] turns `min-widht` into a range of
/// `widht`. Only a group holding no other is a media or container feature; a function's arguments
/// (`style(--x: 1)`, `scroll-state(stuck: top)`, `selector(:has(a))`) are not looked at, and nor is
/// any other key.
pub fn misspelt_features(key: &str) -> Vec<FeatureMiss> {
    let key = key.trim();
    let (query, container) = match (key.strip_prefix("@media"), key.strip_prefix("@container")) {
        (Some(query), _) => (query, false),
        (_, Some(query)) => (query, true),
        _ => return key.strip_prefix("@supports").map(misspelt_supports).unwrap_or_default(),
    };
    let bytes = query.as_bytes();
    let mut misses = Vec::new();
    let mut at = 0;
    while let Some(offset) = query[at..].find('(') {
        let open = at + offset;
        let Some(close) = find_closing(bytes, open, b'(', b')') else { break };
        let inner = &query[open + 1..close];
        let function = query[..open].ends_with(|c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if !function && inner.contains('(') {
            at = open + 1;
            continue;
        }
        if !function && let Some((name, value)) = feature_parts(inner) {
            misses.extend(misspelt_feature(name, value, container));
        }
        at = close + 1;
    }
    misses
}

/// The features of a `@supports` condition the browser would not know, each with the name it was most
/// likely meant to be: a declaration's property or keyword (`(dispaly: grid)`, `(display: gird)`,
/// [`misspelt_declaration`]) and a function's name (`selctor(:has(a))`, [`misspelt_function`]). A
/// group written `name: value` is a declaration; any other group is a condition of its own (`(not
/// (a: b))`, `((a: b) or (c: d))`), read the same way, so `not`, `and` and `or` nest as written. A
/// function's arguments are never looked at, and what is not one of these is left alone.
fn misspelt_supports(condition: &str) -> Vec<FeatureMiss> {
    let bytes = condition.as_bytes();
    let mut misses = Vec::new();
    let mut at = 0;
    while let Some(offset) = condition[at..].find('(') {
        let open = at + offset;
        let Some(close) = find_closing(bytes, open, b'(', b')') else { break };
        let inner = &condition[open + 1..close];
        let name = condition[..open].rsplit(|c: char| !is_name_character(c)).next().unwrap_or_default();
        if !name.is_empty() {
            misses.extend(misspelt_function(name));
        } else if let Some((property, value)) = declaration_parts(inner) {
            misses.extend(misspelt_declaration(property, value));
        } else {
            misses.extend(misspelt_supports(inner));
        }
        at = close + 1;
    }
    misses
}

/// A character of a name: a property's, a function's or a keyword's.
fn is_name_character(character: char) -> bool {
    character.is_ascii_alphanumeric() || character == '-' || character == '_'
}

/// A supports declaration's property and value, `(display: grid)`: the group's text up to its first
/// colon is one name. `None` for a group that holds a condition, whose text before any colon is not
/// (`not (a: b)`, `selector(a:hover)`).
fn declaration_parts(group: &str) -> Option<(&str, &str)> {
    let (property, value) = group.split_once(':')?;
    let property = property.trim();
    (!property.is_empty() && property.chars().all(is_name_character)).then_some((property, value))
}

/// A feature's name, and its value when written `name: value`: `(hover)`, `(hover: none)`,
/// `(width >= 40rem)`, `(40rem <= width < 60rem)`. `None` for a range whose name cannot be told from
/// its values.
fn feature_parts(feature: &str) -> Option<(&str, Option<&str>)> {
    if let Some((name, value)) = feature.split_once(':') {
        return Some((name.trim(), Some(value.trim())));
    }
    let operands: Vec<&str> = feature.split(['<', '>', '=']).map(str::trim).filter(|part| !part.is_empty()).collect();
    let named: Vec<&str> = operands.iter().copied().filter(|operand| is_feature_name(operand)).collect();
    match (operands.len(), named.as_slice()) {
        (1..=3, [name]) => Some((name, None)),
        _ => None,
    }
}

/// The selector a condition key under a `select` target writes after `&` (`"&:hover"` → `":hover"`):
/// the state of the element carrying the style, said so (D-098). It means what the key
/// without `&` means; only the `select-state-on-parent` info, which asks whether the target's state
/// was meant, is not given. `&` joins the selector it is written before, so `"& :hover"` (a
/// descendant in nested CSS) is not one.
pub fn own_state(key: &str) -> Option<&str> {
    key.trim().strip_prefix('&').filter(|rest| rest.starts_with([':', '[']))
}

/// The fix for a condition key [`parse_condition_key`] rejects, when one can be named: the at-rule
/// (`@meda` → `@media`) or pseudo-class (`:hovr` → `:hover`) nearest to a misspelt one
/// ([`kirana_shared::nearest`]), a pseudo-class written without its colon (`hover`), or the selector
/// without the `&` that nested CSS writes before it (`&:hover`), which only a key under a `select`
/// target takes ([`target_condition_help`]), or `base` for a `default` key. A key refused for a
/// `</style` outside a string is told to quote it ([`crate::STYLE_END_HELP`]).
pub fn condition_help(key: &str) -> Option<String> {
    let trimmed = key.trim();
    if crate::style_end_outside_string(trimmed) {
        return Some(crate::STYLE_END_HELP.to_owned());
    }
    if let Some(rest) = trimmed.strip_prefix('&') {
        let rest = rest.trim();
        return parse_condition_key(rest).is_ok().then(|| {
            format!(
                "write `{rest}`: a condition key is the selector alone, without `&`, except under a `select` target"
            )
        });
    }
    // StyleX's (and Tailwind's `DEFAULT`) spelling of the unconditional value, which as a pseudo-class
    // would select a form's default control instead.
    if trimmed.eq_ignore_ascii_case("default") {
        return Some(
            "the unconditional value's key is `base`; `:default` is the pseudo-class for a form's default control"
                .to_owned(),
        );
    }
    meant_condition(trimmed).map(|meant| kirana_shared::did_you_mean(&meant))
}

/// [`condition_help`] for a key under a `select` target, where a key may begin with `&`
/// ([`own_state`]): the fix keeps it (`&:hovr` → `&:hover`), and a space after it is named
/// (`& :hover` → `&:hover`).
pub fn target_condition_help(key: &str) -> Option<String> {
    let Some(rest) = key.trim().strip_prefix('&') else { return condition_help(key) };
    let rest = rest.trim();
    if own_state(key).is_none() && parse_condition_key(rest).is_ok() {
        return Some(format!("write `&{rest}`, with no space after `&`"));
    }
    meant_condition(rest).map(|meant| kirana_shared::did_you_mean(&format!("&{meant}")))
}

/// The key a rejected condition key most likely meant: the nearest at-rule or pseudo-class, or the
/// pseudo-class written without its colon.
fn meant_condition(trimmed: &str) -> Option<String> {
    if trimmed.starts_with('@') {
        let word = trimmed.split([' ', '(']).next().unwrap_or_default();
        return kirana_shared::nearest(word, ["@media", "@container", "@supports"]).map(str::to_owned);
    }
    let word_end = |text: &str| text.find(|c: char| !(c.is_ascii_alphanumeric() || c == '-')).unwrap_or(text.len());
    if trimmed.starts_with(|c: char| c.is_ascii_alphabetic()) {
        let word = &trimmed[..word_end(trimmed)];
        let pseudo = format!(":{}", word.to_ascii_lowercase());
        let meant = if is_pseudo_class(&pseudo) { Some(pseudo.as_str()) } else { nearest_pseudo_class(&pseudo) };
        return meant.map(|meant| format!("{meant}{}", &trimmed[word.len()..]));
    }
    trimmed.match_indices(':').find_map(|(at, _)| {
        let rest = &trimmed[at + 1..];
        if rest.starts_with(':') || at > 0 && trimmed.as_bytes()[at - 1] == b':' {
            return None;
        }
        let name = format!(":{}", rest[..word_end(rest)].to_ascii_lowercase());
        if is_pseudo_class(&name) {
            return None;
        }
        nearest_pseudo_class(&name).map(str::to_owned)
    })
}

/// Splits a compound selector made only of pseudo-classes and attribute selectors. One holding
/// `</style` outside a string is refused ([`crate::style_end_outside_string`]).
pub fn parse_simple_selectors(text: &str) -> Result<Vec<Condition>, String> {
    let bytes = text.as_bytes();
    let mut conditions = Vec::new();
    let mut index = 0;
    if bytes.is_empty() {
        return Err("empty condition".to_owned());
    }
    if crate::style_end_outside_string(text) {
        return Err(crate::STYLE_END_REASON.to_owned());
    }
    while index < bytes.len() {
        match bytes[index] {
            b'[' => {
                let end = find_closing(bytes, index, b'[', b']').ok_or("unclosed attribute selector")?;
                let inner = collapse_whitespace(&text[index + 1..end]);
                if inner.is_empty() {
                    return Err("empty attribute selector".to_owned());
                }
                conditions.push(Condition::Attribute(format!("[{inner}]")));
                index = end + 1;
            }
            b':' => {
                if bytes.get(index + 1) == Some(&b':') {
                    return Err("pseudo-elements are style keys, not conditions".to_owned());
                }
                let name_end = bytes[index + 1..]
                    .iter()
                    .position(|byte| !(byte.is_ascii_alphanumeric() || *byte == b'-'))
                    .map_or(bytes.len(), |offset| index + 1 + offset);
                let name = &text[index..name_end];
                if name.len() == 1 {
                    return Err("missing pseudo-class name".to_owned());
                }
                if !is_pseudo_class(&name.to_ascii_lowercase()) {
                    return Err(format!("{name} is not a pseudo-class"));
                }
                if bytes.get(name_end) == Some(&b'(') {
                    let end = find_closing(bytes, name_end, b'(', b')').ok_or("unclosed parenthesis")?;
                    let argument = collapse_whitespace(&text[name_end + 1..end]);
                    conditions.push(Condition::Pseudo(format!("{}({argument})", name.to_ascii_lowercase())));
                    index = end + 1;
                } else {
                    conditions.push(Condition::Pseudo(name.to_ascii_lowercase()));
                    index = name_end;
                }
            }
            _ => return Err("expected a pseudo-class, an attribute selector or an at-rule".to_owned()),
        }
    }
    Ok(conditions)
}

/// `svg`, `[data-slot="icon"]`, `.ts-chart__grid`, `span:last-child`, `a:hover`: an optional element
/// name, then classes, attribute selectors and pseudo-classes — one compound selector, which the
/// target itself matches (D-061).
pub fn is_contextual_target(selector: &str) -> bool {
    let selector = selector.trim();
    let name_end = selector.find(['[', ':', '.']).unwrap_or(selector.len());
    let (name, rest) = selector.split_at(name_end);
    let name_ok = name.is_empty()
        || name.chars().next().is_some_and(|first| first.is_ascii_alphabetic())
            && name.chars().all(|character| character.is_ascii_alphanumeric() || character == '-');
    let rest_ok = without_classes(rest).is_some_and(|rest| {
        rest.is_empty()
            || parse_simple_selectors(&rest).is_ok_and(|conditions| {
                conditions.iter().all(|condition| matches!(condition, Condition::Attribute(_) | Condition::Pseudo(_)))
            })
    });
    name_ok && rest_ok && !selector.is_empty()
}

/// The compound selector with its top-level classes taken out, or `None` when one is not a plain
/// CSS identifier. A dot inside brackets or parentheses (`[href$=".pdf"]`, `:not(.a)`) belongs to the
/// attribute or the argument.
fn without_classes(compound: &str) -> Option<String> {
    let bytes = compound.as_bytes();
    let mut out = String::with_capacity(compound.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'.' => {
                let name = &compound[index + 1..];
                let length = name
                    .find(|character: char| {
                        !(character.is_ascii_alphanumeric() || character == '-' || character == '_')
                    })
                    .unwrap_or(name.len());
                if !is_identifier(&name[..length]) {
                    return None;
                }
                index += 1 + length;
            }
            open @ (b'[' | b'(') => {
                let close = if open == b'[' { b']' } else { b')' };
                // An unclosed one is copied whole, so `parse_simple_selectors` refuses it.
                let end = find_closing(bytes, index, open, close).map_or(bytes.len(), |end| end + 1);
                out.push_str(&compound[index..end]);
                index = end;
            }
            _ => {
                let end = bytes[index + 1..]
                    .iter()
                    .position(|byte| matches!(byte, b'.' | b'[' | b'('))
                    .map_or(bytes.len(), |offset| index + 1 + offset);
                out.push_str(&compound[index..end]);
                index = end;
            }
        }
    }
    Some(out)
}

/// `ts-chart__grid`, `_private`, `-x`: a CSS identifier written without escapes, which starts with
/// neither a digit nor `-` and a digit.
fn is_identifier(name: &str) -> bool {
    let after_dash = name.strip_prefix('-').unwrap_or(name);
    after_dash.chars().next().is_some_and(|first| !first.is_ascii_digit())
}

fn find_closing(bytes: &[u8], open_index: usize, open: u8, close: u8) -> Option<usize> {
    let mut depth = 0usize;
    let mut quote: Option<u8> = None;
    for (index, byte) in bytes.iter().enumerate().skip(open_index) {
        match quote {
            Some(q) if *byte == q => quote = None,
            Some(_) => {}
            None if *byte == b'"' || *byte == b'\'' => quote = Some(*byte),
            None if *byte == open => depth += 1,
            None if *byte == close => {
                depth -= 1;
                if depth == 0 {
                    return Some(index);
                }
            }
            None => {}
        }
    }
    None
}

/// A sorted, deduplicated set of conditions: the normal form (`{md: {":hover"}}` equals
/// `{":hover": {md}}`).
///
/// Shared: every entry written under a set holds it, and a copy only counts a reference. The empty
/// set, which most entries are under, holds nothing, so two threads copying it share nothing.
#[derive(Clone, PartialEq, Eq, Hash, Default)]
pub struct ConditionSet(Option<Arc<Conditions>>);

/// The conditions of a set that is not empty, with the hash of their canonical text: every class
/// written under the set names it, and two sets are told apart by it before they are read.
struct Conditions {
    hash: u64,
    /// Where the set stands on the ladder, once asked: every pair of a property's entries is ranked.
    key: OnceLock<SetKey>,
    list: Box<[Condition]>,
}

impl PartialEq for Conditions {
    fn eq(&self, other: &Self) -> bool {
        self.hash == other.hash && self.list == other.list
    }
}

impl Eq for Conditions {}

impl std::hash::Hash for Conditions {
    fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
        self.hash.hash(state);
    }
}

/// How many condition keys a thread keeps; past it the thread starts over.
const KEYS_KEPT: usize = 1 << 12;

thread_local! {
    static KEYS: RefCell<FxHashMap<Box<str>, ConditionSet>> = RefCell::default();
}

/// The set a string condition key stands for ([`parse_condition_key`]), remembered: a project writes
/// a few hundred keys, each in every component, and what one parses to is its text's alone.
pub fn condition_key_set(key: &str) -> Result<ConditionSet, ConditionError> {
    remembered_key(key, KEYS_KEPT)
}

fn remembered_key(key: &str, limit: usize) -> Result<ConditionSet, ConditionError> {
    if let Some(known) = KEYS.with_borrow(|keys| keys.get(key).cloned()) {
        return Ok(known);
    }
    let set = ConditionSet::new(parse_condition_key(key)?);
    KEYS.with_borrow_mut(|keys| {
        if keys.len() >= limit {
            keys.clear();
        }
        keys.insert(key.into(), set.clone());
    });
    Ok(set)
}

impl fmt::Debug for ConditionSet {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_tuple("ConditionSet").field(&self.conditions()).finish()
    }
}

impl ConditionSet {
    /// Builds the normal form.
    pub fn new(conditions: Vec<Condition>) -> Self {
        let mut written: Vec<(String, Condition)> =
            conditions.into_iter().map(|condition| (condition.canonical(), condition)).collect();
        written.sort_by(|a, b| a.0.cmp(&b.0));
        written.dedup_by(|a, b| a.1 == b.1);
        // Never an empty list, so that two empty sets are equal however they were made.
        let Some(((first, _), rest)) = written.split_first_mut() else { return Self(None) };
        // The set's canonical text.
        for (more, _) in rest {
            first.push_str(BETWEEN);
            first.push_str(more);
        }
        let hash = hash_parts(&[first]);
        let list = written.into_iter().map(|(_, condition)| condition).collect();
        Self(Some(Arc::new(Conditions { hash, key: OnceLock::new(), list })))
    }

    /// Adds conditions, keeping the normal form.
    #[must_use]
    pub fn with(&self, more: &[Condition]) -> Self {
        let mut all = Vec::with_capacity(self.len() + more.len());
        all.extend_from_slice(self.conditions());
        all.extend_from_slice(more);
        Self::new(all)
    }

    /// The conditions of both sets.
    #[must_use]
    pub fn and(&self, other: &Self) -> Self {
        match (&self.0, &other.0) {
            (_, None) => self.clone(),
            (None, _) => other.clone(),
            _ => self.with(other.conditions()),
        }
    }

    pub fn conditions(&self) -> &[Condition] {
        self.0.as_deref().map(|conditions| &*conditions.list).unwrap_or_default()
    }

    /// The hash of [`ConditionSet::canonical`] a class name carries; `None` for the empty set.
    pub(crate) fn hash(&self) -> Option<u64> {
        self.0.as_deref().map(|conditions| conditions.hash)
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_none()
    }

    pub fn len(&self) -> usize {
        self.conditions().len()
    }

    /// Canonical text of the whole set.
    pub fn canonical(&self) -> String {
        let mut canonical = String::new();
        for (index, condition) in self.conditions().iter().enumerate() {
            if index > 0 {
                canonical.push_str(BETWEEN);
            }
            condition.push_canonical(&mut canonical);
        }
        canonical
    }
}

/// What stands between two conditions in a set's canonical text.
const BETWEEN: &str = " & ";

/// The within-class strength of ladder step 4, as a comparable pair.
fn within_class_rank(condition: &Condition) -> (u8, i64) {
    match condition {
        Condition::Pseudo(text) => {
            let name = text.split('(').next().unwrap_or(text);
            (pseudo_class_rank(name), 0)
        }
        Condition::Attribute(_) | Condition::Relation { .. } | Condition::Nearest { .. } => (0, 0),
        Condition::Supports(_) => (0, 0),
        Condition::Media(query) => (1, query_rank(query)),
        Condition::Container { query, .. } => (2, query_rank(query)),
    }
}

/// Orders queries: non-width features above width queries; larger `min-width` wins; smaller
/// `max-width` wins. The result is scaled to 1/1000 px. A negated width range ranks as the range it
/// leaves: `not (width >= 40rem)` is `(width < 40rem)`, a `max-width` query.
pub fn query_rank(query: &str) -> i64 {
    const WIDTH_BAND: i64 = 1_000_000_000;
    if let Some(positive) = negated(query).map(|positive| bare(positive, true))
        && one_range(positive).is_some_and(|range| range.feature == "width" && range.operator != "=")
    {
        return -query_rank(positive);
    }
    let lower = without_arguments(&query.to_ascii_lowercase());
    let min = find_width(&lower, &["min-width:", "width>=", "width>"]);
    let max = find_width(&lower, &["max-width:", "width<=", "width<"]);
    match (min, max) {
        (Some(px), _) => (px * 1000.0) as i64,
        (None, Some(px)) => -(px * 1000.0) as i64,
        (None, None) => 2 * WIDTH_BAND,
    }
}

/// `query` without its functions' arguments: a width named inside a function is not the container's
/// or the viewport's, as `style(min-width: 10px)` asks for the `min-width` property whatever the
/// container's size.
fn without_arguments(query: &str) -> String {
    let mut out = String::with_capacity(query.len());
    // How many groups deep the text read is inside a function's argument.
    let mut depth = 0usize;
    let mut previous = ' ';
    for character in query.chars() {
        match character {
            '(' if depth > 0 || is_name_character(previous) => depth += 1,
            ')' if depth > 0 => depth -= 1,
            _ if depth > 0 => {}
            _ => out.push(character),
        }
        previous = character;
    }
    out
}

fn find_width(query: &str, needles: &[&str]) -> Option<f64> {
    let compact: String = query.chars().filter(|character| !character.is_whitespace()).collect();
    needles.iter().find_map(|needle| {
        let start = compact.find(needle)? + needle.len();
        let rest = &compact[start..];
        let rest = rest.strip_prefix('=').unwrap_or(rest);
        let number_end = rest.find(|character: char| !(character.is_ascii_digit() || character == '.'))?;
        let number: f64 = rest[..number_end].parse().ok()?;
        let unit = &rest[number_end..];
        Some(if unit.starts_with("rem") || unit.starts_with("em") { number * 16.0 } else { number })
    })
}

/// Ladder steps 2–4 for two condition sets (D-014). `Equal` means the sets tie up to the
/// deterministic tie-break.
pub fn compare_sets(a: &ConditionSet, b: &ConditionSet) -> Ordering {
    set_key(a).cmp(set_key(b))
}

/// A condition set's position in ladder steps 2–4, as a value that sorts.
///
/// Sorting atoms compares these many times over, so the comparison is built once per set rather
/// than once per comparison: [`ladder_key`](crate::ladder_key) keeps one per atom.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SetKey {
    /// Each condition's class and its rank within the class, strongest first.
    ranks: Vec<(ConditionClass, (u8, i64))>,
}

impl Ord for SetKey {
    /// Step 2, the number of conditions; step 3, their classes, strongest first; step 4, the ranks
    /// within each class. The classes are compared through before any rank is, and read off the
    /// ranks rather than kept in a list of their own.
    fn cmp(&self, other: &Self) -> Ordering {
        self.ranks
            .len()
            .cmp(&other.ranks.len())
            .then_with(|| self.ranks.iter().map(|rank| rank.0).cmp(other.ranks.iter().map(|rank| rank.0)))
            .then_with(|| self.ranks.cmp(&other.ranks))
    }
}

impl PartialOrd for SetKey {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// A set's key, worked out once for all who hold the set.
pub(crate) fn set_key(set: &ConditionSet) -> &SetKey {
    static EMPTY: SetKey = SetKey { ranks: Vec::new() };
    let Some(conditions) = &set.0 else { return &EMPTY };
    conditions.key.get_or_init(|| {
        let mut ranks: Vec<(ConditionClass, (u8, i64))> =
            conditions.list.iter().map(|condition| (condition.class(), within_class_rank(condition))).collect();
        ranks.sort_by(|x, y| y.cmp(x));
        SetKey { ranks }
    })
}

/// Whether two condition sets can never match the same element at the same time. Only provable
/// cases are recognised, on the element itself or on the same relation anchor: the same attribute
/// tested for two different values, a selector and its `:not()`, and two different positions
/// (`:first-child` / `:nth-child(2)`, `:last-child` / `:nth-last-child(2)`). `declared` adds what the
/// project says (`conditions.exclusive` and `conditions.exclusiveAcross`).
pub fn mutually_exclusive(a: &ConditionSet, b: &ConditionSet, declared: Declared<'_>) -> bool {
    a.conditions().iter().any(|x| b.conditions().iter().any(|y| exclusive(x, y, declared)))
}

/// [`mutually_exclusive`], of two conditions.
fn exclusive(x: &Condition, y: &Condition, declared: Declared<'_>) -> bool {
    match (x, y) {
        (
            Condition::Relation { marker: marker_a, kind: kind_a, state: state_a },
            Condition::Relation { marker: marker_b, kind: kind_b, state: state_b },
        ) if marker_a == marker_b && kind_a == kind_b => states_exclusive(state_a, state_b, declared),
        // Two `nearest()` reads with one `outside` set read one element, the nearest anchor, so two
        // states it never holds together never meet (D-136).
        (
            Condition::Nearest { marker: marker_a, state: state_a, outside: outside_a, .. },
            Condition::Nearest { marker: marker_b, state: state_b, outside: outside_b, .. },
        ) if marker_a == marker_b && outside_a == outside_b => states_exclusive(state_a, state_b, declared),
        _ => simple_exclusive(x, y, declared),
    }
}

/// Whether two states of one anchor, each a relation read's selectors, never hold together.
fn states_exclusive(state_a: &str, state_b: &str, declared: Declared<'_>) -> bool {
    let (a, b) =
        (parse_simple_selectors(state_a).unwrap_or_default(), parse_simple_selectors(state_b).unwrap_or_default());
    a.iter().any(|left| b.iter().any(|right| simple_exclusive(left, right, declared)))
}

/// Two conditions of one set that can never match together, so an entry under the set can never
/// apply (D-105): what [`mutually_exclusive`] proves of two sets, asked of each pair in one.
pub fn unreachable_pair(set: &ConditionSet, declared: Declared<'_>) -> Option<(String, String)> {
    let conditions = set.conditions();
    conditions.iter().enumerate().find_map(|(index, first)| {
        conditions[index + 1..]
            .iter()
            .find_map(|second| exclusive(first, second, declared).then(|| (first.canonical(), second.canonical())))
    })
}

/// What a project declares about conditions that never meet on one element, as condition text.
#[derive(Debug, Clone, Copy, Default)]
pub struct Declared<'a> {
    /// Groups no two of which match one element at the same time (`conditions.exclusive`).
    pub groups: &'a [Vec<String>],
    /// One vocabulary per library (`conditions.exclusiveAcross`): a component is built on one
    /// library, so two conditions that no vocabulary holds together never meet.
    pub across: &'a [Vec<String>],
    /// Attributes the project's own components write (`conditions.ownAttributes`): a key on
    /// one is the component's, not a vocabulary's, though a vocabulary names it too.
    pub own: &'a [String],
}

impl Declared<'_> {
    /// Whether the project declares `left` and `right` exclusive.
    fn exclusive(&self, left: &str, right: &str) -> bool {
        let own = |text: &str| attribute_name(text).is_some_and(|name| self.own.iter().any(|own| own == name));
        let named =
            |text: &str| !own(text) && self.across.iter().any(|vocabulary| vocabulary.iter().any(|key| key == text));
        self.groups.iter().any(|group| group.iter().any(|key| key == left) && group.iter().any(|key| key == right))
            || named(left)
                && named(right)
                && !self.across.iter().any(|vocabulary| {
                    vocabulary.iter().any(|key| key == left) && vocabulary.iter().any(|key| key == right)
                })
    }
}

/// Exclusivity of two simple conditions on one element.
fn simple_exclusive(x: &Condition, y: &Condition, declared: Declared<'_>) -> bool {
    fn text(condition: &Condition) -> Option<&str> {
        match condition {
            Condition::Attribute(text) | Condition::Pseudo(text) => Some(text),
            _ => None,
        }
    }
    let negates = |negation: &Condition, other: &Condition| match (negation, text(other)) {
        (Condition::Pseudo(pseudo), Some(other)) => {
            pseudo.strip_prefix(":not(").and_then(|rest| rest.strip_suffix(')')) == Some(other)
        }
        _ => false,
    };
    match (x, y) {
        (Condition::Attribute(left), Condition::Attribute(right)) if attributes_exclusive(left, right) => true,
        (Condition::Media(left), Condition::Media(right)) if ranges_exclusive(left, right) => true,
        (Condition::Media(left), Condition::Media(right)) if negation_pair(left, right, true) => true,
        (
            Condition::Container { name: left_name, query: left },
            Condition::Container { name: right_name, query: right },
        ) if left_name == right_name && negation_pair(left, right, false) => true,
        (Condition::Supports(left), Condition::Supports(right)) if negation_pair(left, right, false) => true,
        (Condition::Pseudo(left), Condition::Pseudo(right)) if matches!((position(left), position(right)), (Some(a), Some(b)) if a.0 == b.0 && a.1 != b.1) => {
            true
        }
        _ => {
            negates(x, y)
                || negates(y, x)
                || matches!((text(x), text(y)), (Some(left), Some(right)) if left != right
                    && declared.exclusive(left, right))
        }
    }
}

/// Whether two media queries are each one range of one feature, in one unit, that no value meets:
/// `(width < 400px)` and `(width >= 800px)`. A query in [`query_form`]'s form writes its feature
/// first; anything else (a media type, `and`, a two-sided range, a value in another unit or a
/// `calc()`) is never proved apart, since a different unit may be a different length.
fn ranges_exclusive(left: &str, right: &str) -> bool {
    match (one_range(left), one_range(right)) {
        (Some(left), Some(right)) if left.feature == right.feature && left.unit == right.unit => {
            below(&left, &right) || below(&right, &left)
        }
        _ => false,
    }
}

/// Whether one of two queries of one kind is `not` before the other, so they never match together:
/// `not (hover: hover)` and `(hover: hover)`, `not (display: grid)` and `(display: grid)`. A
/// leading `not` negates what follows it whole, as Media Queries 4's `not <media-in-parens>`, a
/// container query's and an `@supports` condition's do, and as the legacy `not screen and (color)`
/// does for its whole media query; when what follows is neither, the query is invalid and never
/// matches. Only the same text is proved, up to [`bare`]: `not ((a) or (b))` against `(a)`, two
/// negations, and a query list are not.
fn negation_pair(left: &str, right: &str, media: bool) -> bool {
    let negates = |negation: &str, other: &str| {
        negated(negation).is_some_and(|positive| bare(positive, media) == bare(other, media))
    };
    negates(left, right) || negates(right, left)
}

/// What a query that begins with `not` negates, or `None` for one that does not, or that is a list
/// (`not (a), (b)` negates only its first query).
fn negated(query: &str) -> Option<&str> {
    strip_keyword(query, "not ").filter(|rest| !rest.contains(','))
}

/// A query without what does not change its meaning: a media query's leading `all and`
/// (`not all and (width >= 40rem)` is the legacy spelling of `not (width >= 40rem)`), and
/// parentheses around a whole condition (`((a) and (b))` is `(a) and (b)`).
fn bare(query: &str, media: bool) -> &str {
    let mut query = if media { strip_keyword(query, "all and ").unwrap_or(query) } else { query };
    while query.starts_with('(') && find_closing(query.as_bytes(), 0, b'(', b')') == Some(query.len() - 1) {
        let inner = query[1..query.len() - 1].trim();
        if !inner.starts_with('(') {
            break;
        }
        query = inner;
    }
    query
}

/// `text` after `keyword`, which CSS reads in any case.
fn strip_keyword<'a>(text: &'a str, keyword: &str) -> Option<&'a str> {
    text.get(..keyword.len()).filter(|head| head.eq_ignore_ascii_case(keyword)).map(|_| &text[keyword.len()..])
}

/// One side of a range: `(width >= 40rem)` is `width`, at least 40, `rem`.
#[derive(Debug, PartialEq)]
struct Range<'a> {
    feature: &'a str,
    operator: &'a str,
    value: f64,
    unit: String,
}

fn one_range(query: &str) -> Option<Range<'_>> {
    let inner = query.strip_prefix('(')?.strip_suffix(')')?;
    let [feature, operator, value] = inner.splitn(3, ' ').collect::<Vec<_>>()[..] else { return None };
    if !matches!(operator, "<" | "<=" | ">" | ">=" | "=") || !is_feature_name(feature) {
        return None;
    }
    let number_end = value.find(|c: char| c.is_ascii_alphabetic() || c == '%').unwrap_or(value.len());
    let unit = &value[number_end..];
    if !unit.chars().all(|c| c.is_ascii_alphabetic() || c == '%') {
        return None;
    }
    Some(Range { feature, operator, value: value[..number_end].parse().ok()?, unit: unit.to_ascii_lowercase() })
}

/// Whether every value `upper` allows lies below every value `lower` allows.
fn below(upper: &Range<'_>, lower: &Range<'_>) -> bool {
    let at_most = match upper.operator {
        "<" => (upper.value, true),
        "<=" | "=" => (upper.value, false),
        _ => return false,
    };
    let at_least = match lower.operator {
        ">" => (lower.value, true),
        ">=" | "=" => (lower.value, false),
        _ => return false,
    };
    at_most.0 < at_least.0 || at_most.0 == at_least.0 && (at_most.1 || at_least.1)
}

/// A fixed child position: whether it counts from the end, and the 1-based index.
fn position(pseudo: &str) -> Option<(bool, u32)> {
    match pseudo {
        ":first-child" => Some((false, 1)),
        ":last-child" => Some((true, 1)),
        _ => {
            let (from_end, argument) = pseudo
                .strip_prefix(":nth-child(")
                .map(|rest| (false, rest))
                .or_else(|| pseudo.strip_prefix(":nth-last-child(").map(|rest| (true, rest)))?;
            Some((from_end, argument.strip_suffix(')')?.parse().ok()?))
        }
    }
}

fn attributes_exclusive(left: &str, right: &str) -> bool {
    match (attribute_name_value(left), attribute_name_value(right)) {
        (Some((name_a, value_a)), Some((name_b, value_b))) => name_a == name_b && value_a != value_b,
        _ => false,
    }
}

/// Whether `name` is an attribute name as `conditions.ownAttributes` and `own()` take one:
/// `data-side`, lower case, digits and hyphens.
pub fn is_attribute_name(name: &str) -> bool {
    name.starts_with(|first: char| first.is_ascii_lowercase())
        && name.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

/// The attribute an attribute selector tests: `data-side` for `[data-side="left"]` or `[data-side]`.
fn attribute_name(selector: &str) -> Option<&str> {
    let inner = selector.strip_prefix('[')?;
    let end = inner.find(['=', '~', '|', '^', '$', '*', ']']).unwrap_or(inner.len());
    Some(inner[..end].trim())
}

fn attribute_name_value(selector: &str) -> Option<(&str, &str)> {
    let inner = &selector[1..selector.len() - 1];
    let (name, value) = inner.split_once('=')?;
    if name.ends_with(['~', '|', '^', '$', '*']) {
        return None;
    }
    Some((name.trim(), value.trim().trim_matches(['"', '\''])))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Ladder step 3 is settled before step 4: a set whose second condition is of a stronger class
    /// wins although its first condition ranks lower within the class the two share.
    #[test]
    fn a_set_key_compares_every_class_before_any_rank() {
        let relation = Condition::Relation { marker: "km".into(), kind: RelationKind::Within, state: ":hover".into() };
        let stronger_class = ConditionSet::new(vec![Condition::Pseudo(":hover".into()), relation]);
        let stronger_rank = ConditionSet::new(vec![
            Condition::Pseudo(":disabled".into()),
            Condition::Media("(min-width: 40rem)".into()),
        ]);
        assert!(set_key(&stronger_class) > set_key(&stronger_rank));
        assert_eq!(compare_sets(&stronger_rank, &stronger_class), Ordering::Less);
        // Fewer conditions lose to more, whatever they are (step 2).
        assert!(set_key(&ConditionSet::new(vec![Condition::Attribute("[a]".into())])) < set_key(&stronger_rank));
    }

    /// A remembered key gives the set its text parses to, and the memory starts over once full.
    #[test]
    fn a_condition_key_is_remembered_up_to_a_limit() {
        for key in [":hover", "[data-open]", ":focus", ":hover"] {
            let set = remembered_key(key, 2).unwrap();
            assert_eq!(set, ConditionSet::new(parse_condition_key(key).unwrap()), "{key}");
            assert!(KEYS.with_borrow(|keys| (1..=2).contains(&keys.len()) && keys.get(key) == Some(&set)));
        }
        assert!(condition_key_set("nonsense").is_err());
        assert!(KEYS.with_borrow(|keys| !keys.contains_key("nonsense")));
    }

    #[test]
    fn two_sets_join_as_their_conditions_do() {
        let (none, hover, open) =
            (ConditionSet::default(), condition_key_set(":hover").unwrap(), condition_key_set("[data-open]").unwrap());
        assert_eq!(none.and(&hover), hover);
        assert_eq!(hover.and(&none), hover);
        assert_eq!(hover.and(&open), open.and(&hover));
        assert_eq!(hover.and(&open), hover.with(open.conditions()));
        assert_eq!(hover.and(&hover), hover);
        // The hash a class carries is the canonical text's.
        let both = hover.and(&open);
        assert_eq!(both.hash(), Some(hash_parts(&[&both.canonical()])));
        assert_eq!(none.hash(), None);
    }
}
