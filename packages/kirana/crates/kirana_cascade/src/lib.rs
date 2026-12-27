//! Property and value semantics (tier 2): longhand expansion (KRN-CAS-001), value validation
//! and normalization (KRN-CAS-009), and the per-handle checks that need property knowledge.
//!
//! Lightning CSS (MPL-2.0, used unmodified as a dependency; D-025) supplies the typed parsers
//! that split shorthands. Kirana keeps the author's own text for longhands so colours are never
//! rewritten; only values produced by splitting a shorthand use Lightning CSS's serialization.

use std::borrow::Cow;
use std::sync::{Arc, OnceLock};

use kirana_css_data::grammar::Takes;
use kirana_css_data::{accepts_number, is_known_property, physical_counterpart};
use kirana_ir::{
    ConditionSet, EntryKey, Handle, Op, Property, STYLE_END_HELP, STYLE_END_REASON, Target, find_style_end,
    number_to_css, style_end_outside_string,
};
use kirana_shared::kebab_case;
use lightningcss::properties::{Property as LProperty, PropertyId};
use lightningcss::stylesheet::{ParserOptions, PrinterOptions};
use lightningcss::traits::Parse;
use lightningcss::values::color::CssColor;

/// A JavaScript primitive written as a property value.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum RawValue<'a> {
    Str(&'a str),
    Number(f64),
}

/// Why a declaration was rejected.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeclarationError {
    /// `unknown-property`; the evaluator names the nearest property in its help.
    UnknownProperty { name: String },
    /// `invalid-value`, with the keyword a rejected word was most likely meant to be
    /// ([`kirana_css_data::grammar::near_miss`]).
    InvalidValue { property: String, reason: String, nearest: Option<&'static str> },
    /// `unitless-length`: a number on a property whose grammar has no `<number>`.
    UnitlessLength { property: String, number: String },
}

/// A warning attached to an accepted declaration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeclarationWarning {
    /// `unsplittable-shorthand`.
    Unsplittable { property: String },
    /// `unknown-keyword`: a word the CSS data does not know, an edit or two from a keyword of the
    /// property's grammar that would make the value fit. It may be CSS newer than the data, so the
    /// declaration is still written.
    NearMiss { property: String, written: String, keyword: &'static str },
    /// `unknown-keyword` for a word near no keyword, the whole value of a property that takes no
    /// name of the author's own, with what the property takes. Still written, for the same reason.
    UnknownWord { property: String, written: String, takes: Takes },
}

/// The longhands a declaration expands to.
#[derive(Debug, Clone, PartialEq)]
pub struct Expanded {
    pub declarations: Vec<(Property, Arc<str>)>,
    pub warnings: Vec<DeclarationWarning>,
}

impl Expanded {
    /// How many longhands the authored declaration sets (ladder step 5).
    pub fn longhands(&self) -> u8 {
        let count = self
            .declarations
            .iter()
            .map(|(property, _)| {
                if property.rank == kirana_css_data::PropertyRank::Shorthand {
                    usize::from(breadth(&property.name))
                } else {
                    1
                }
            })
            .sum::<usize>();
        u8::try_from(count).unwrap_or(u8::MAX)
    }
}

/// The longhands a property name stands for, for `prop: null` and bridged values. Custom
/// properties and longhands stand for themselves; a shorthand stands for every longhand it
/// expands to.
pub fn longhands_of(name: &str) -> Result<Vec<Property>, DeclarationError> {
    let property = kebab_case(name);
    if property.starts_with("--") {
        return Ok(vec![Property::longhand(property)]);
    }
    if !is_known_property(&property) {
        return Err(DeclarationError::UnknownProperty { name: name.to_owned() });
    }
    // A box family's longhands come from the property table, which the private runtime also reads
    // (D-045); Lightning CSS does not split every family (`overscroll-behavior`).
    if let Some(members) = kirana_css_data::family_longhands(&property) {
        return Ok(members.iter().map(|member| Property::longhand(*member)).collect());
    }
    let mut out = Vec::new();
    collect_longhands(&PropertyId::from(property.as_str()), &mut out);
    Ok(out)
}

/// Every shorthand's longhands, worked out once. The tables below both read it, so a shorthand is
/// split once however many of them ask.
fn longhand_table() -> &'static kirana_shared::FxHashMap<&'static str, Vec<Property>> {
    static TABLE: OnceLock<kirana_shared::FxHashMap<&'static str, Vec<Property>>> = OnceLock::new();
    TABLE.get_or_init(|| {
        kirana_css_data::shorthands()
            .iter()
            .filter_map(|name| longhands_of(name).ok().map(|longhands| (*name, longhands)))
            .collect()
    })
}

/// [`longhands_of`] for the checks every handle runs, which ask it for each shorthand they meet: a
/// shorthand's longhands come from [`longhand_table`], any other name goes through [`longhands_of`].
pub fn known_longhands(name: &str) -> Option<Cow<'static, [Property]>> {
    match longhand_table().get(name) {
        Some(longhands) => Some(Cow::Borrowed(longhands.as_slice())),
        None => longhands_of(name).ok().map(Cow::Owned),
    }
}

fn collect_longhands(id: &PropertyId<'_>, out: &mut Vec<Property>) {
    match id.longhands() {
        Some(longhands) => longhands.iter().for_each(|longhand| collect_longhands(longhand, out)),
        None => out.push(Property::longhand(id.name())),
    }
}

/// The custom property `text` reads when it is one `var(...)` expression and nothing else.
fn single_var(text: &str) -> Option<&str> {
    var_parts(text).map(|(variable, _)| variable)
}

/// The custom property one `var(...)` expression reads, and what it falls back to after the first
/// comma (empty for `var(--k,)`).
fn var_parts(text: &str) -> Option<(&str, Option<&str>)> {
    let inner = text.strip_prefix("var(")?.strip_suffix(')')?;
    let mut depth = 0i32;
    for character in inner.chars() {
        match character {
            '(' => depth += 1,
            ')' if depth == 0 => return None,
            ')' => depth -= 1,
            _ => {}
        }
    }
    let (variable, rest) =
        inner.split_once(',').map_or((inner, None), |(variable, rest)| (variable, Some(rest.trim())));
    Some((variable.trim(), rest))
}

/// Whether a declared value is one component (no top-level spaces, commas or slashes).
pub fn is_single_component(value: &str) -> bool {
    let mut depth = 0i32;
    for character in value.trim().chars() {
        match character {
            '(' => depth += 1,
            ')' => depth -= 1,
            ' ' | ',' | '/' if depth == 0 => return false,
            _ => {}
        }
    }
    true
}

/// An expansion, shared: one remembered is handed out as it is rather than copied.
pub type Declared = Result<Arc<Expanded>, DeclarationError>;

/// Validates, normalizes and expands one declaration written as `camelCaseName: value`.
pub fn declare(name: &str, raw: RawValue<'_>) -> Declared {
    declare_with(name, raw, &|_| None)
}

/// [`declare`] with knowledge of project variables: `variable_value` returns the declared values of
/// a custom property the project defines, so a shorthand written as one such `var()` stays one atom
/// when every value is a single component, and a token's values are checked against the grammar.
///
/// A string that reads no variable expands the same wherever it is written, so each thread
/// remembers the ones it has expanded: an application writes the same declarations many times
/// over (`display: "flex"` in most of its styles), and expanding one parses, checks and normalizes
/// its value. A value with a `var()` is expanded each time, since the project's variables can change.
pub fn declare_with(name: &str, raw: RawValue<'_>, variable_value: &dyn Fn(&str) -> Option<Vec<String>>) -> Declared {
    let expand = || expand(name, raw, variable_value).map(Arc::new);
    match raw {
        RawValue::Str(text) if !(text.contains('(') && text.contains("var(")) => {
            remembered(name, text, EXPANSIONS_KEPT, expand)
        }
        _ => expand(),
    }
}

/// How many expansions a thread keeps; past it the thread starts over.
const EXPANSIONS_KEPT: usize = 1 << 14;

thread_local! {
    static EXPANSIONS: std::cell::RefCell<Expansions> = std::cell::RefCell::default();
}

/// One property's expansions, by value.
type ByValue = kirana_shared::FxHashMap<Box<str>, Declared>;

/// Expansions by property name, then value, so a lookup borrows both strings.
#[derive(Default)]
struct Expansions {
    by_name: kirana_shared::FxHashMap<Box<str>, ByValue>,
    len: usize,
}

fn remembered(name: &str, text: &str, limit: usize, expand: impl FnOnce() -> Declared) -> Declared {
    let known = EXPANSIONS
        .with(|expansions| expansions.borrow().by_name.get(name).and_then(|values| values.get(text)).cloned());
    if let Some(expanded) = known {
        return expanded;
    }
    let expanded = expand();
    // An unknown property is one a project's list could name.
    if matches!(expanded, Err(DeclarationError::UnknownProperty { .. })) || is_listed(name) {
        return expanded;
    }
    EXPANSIONS.with(|expansions| {
        let mut expansions = expansions.borrow_mut();
        if expansions.len >= limit {
            *expansions = Expansions::default();
        }
        expansions.by_name.entry(name.into()).or_default().insert(text.into(), expanded.clone());
        expansions.len += 1;
    });
    expanded
}

fn expand(
    name: &str,
    raw: RawValue<'_>,
    variable_value: &dyn Fn(&str) -> Option<Vec<String>>,
) -> Result<Expanded, DeclarationError> {
    let property = kebab_case(name);
    if property.starts_with("--") {
        let text = match raw {
            RawValue::Str(text) => normalize_text(text),
            RawValue::Number(number) => number_to_css(number),
        };
        // A custom property takes almost any tokens, but not an end tag its stylesheet's page
        // would read (KRN-OUT-011), in its value or its name.
        if style_end_outside_string(&text) {
            return Err(DeclarationError::InvalidValue { property, reason: style_end_reason(), nearest: None });
        }
        if find_style_end(&property, 0).is_some() {
            let reason = "a custom property's name cannot hold `</style`, which would end the `<style>` element of \
                          a page that inlines the stylesheet"
                .to_owned();
            return Err(DeclarationError::InvalidValue { property, reason, nearest: None });
        }
        return Ok(single(Property::longhand(property), text));
    }
    if !is_known_property(&property) {
        return Err(DeclarationError::UnknownProperty { name: name.to_owned() });
    }
    let text = match raw {
        RawValue::Number(number) if number == 0.0 || accepts_number(&property) => number_to_css(number),
        RawValue::Number(number) => {
            return Err(DeclarationError::UnitlessLength { property, number: number_to_css(number) });
        }
        RawValue::Str(text) => normalize_text(text),
    };
    if text.is_empty() {
        return Err(DeclarationError::InvalidValue {
            property,
            reason: "the value is empty".to_owned(),
            nearest: None,
        });
    }
    if let Some(reason) = structural_problem(&text) {
        return Err(DeclarationError::InvalidValue { property, reason, nearest: None });
    }
    if let Some((reason, nearest)) = grammar_problem(&property, &text, variable_value) {
        return Err(DeclarationError::InvalidValue { property, reason, nearest });
    }
    // A zero length the property reads as `0` is written as a number `0` is, so `"0px"` and `0` are
    // one atom (D-138).
    let text = if kirana_css_data::grammar::zero_length(&property, &text) { "0".to_owned() } else { text };
    let warnings = keyword_warning(&property, &text);
    let id = PropertyId::from(property.as_str());
    let family = kirana_css_data::family_longhands(&property).is_some();
    // A longhand stands as written, unparsed: the grammar has checked its value, and a parse keeps
    // the property's own id, which its name already gives.
    if id.longhands().is_none() && !family {
        return Ok(warned(single(Property::longhand(property.clone()), text.clone()), warnings));
    }
    let parsed = LProperty::parse_string(id, &text, ParserOptions::default())
        .expect("structurally valid values always parse, falling back to unparsed tokens");
    // One component sets every longhand of a box shorthand to itself, so the declaration stays one
    // shorthand atom (D-045). A bare `var()` could hold several components, so it qualifies only
    // when the project declares it with single-component values; a `var()` nested in a function
    // argument is always one component.
    let replicable = is_single_component(&text)
        && single_var(&text).is_none_or(|variable| {
            variable_value(variable).is_some_and(|values| values.iter().all(|value| is_single_component(value)))
        });
    if family && replicable {
        return Ok(warned(single(Property::shorthand(property.clone()), text.clone()), warnings));
    }
    if matches!(parsed, LProperty::Unparsed(_)) || parsed.property_id().longhands().is_none() {
        let expanded = Expanded {
            declarations: vec![(Property::shorthand(property.clone()), text.clone().into())],
            warnings: vec![DeclarationWarning::Unsplittable { property: property.clone() }],
        };
        return Ok(warned(expanded, warnings));
    }
    let mut declarations = Vec::new();
    expand_into(&parsed, &mut declarations);
    Ok(Expanded { declarations, warnings })
}

/// `unknown-keyword` for a value the grammar check leaves unjudged ([`Verdict::Unchecked`]): its one
/// unknown word is a near miss of a keyword ([`kirana_css_data::grammar::near_miss`]), or is the whole
/// value of a property that takes no such word ([`kirana_css_data::grammar::unknown_word`]). The check
/// is remembered, so asking it again costs a lookup; only an unjudged value is looked at further.
///
/// [`Verdict::Unchecked`]: kirana_css_data::grammar::Verdict::Unchecked
fn keyword_warning(property: &str, text: &str) -> Vec<DeclarationWarning> {
    use kirana_css_data::grammar::{Verdict, check, near_miss, unknown_word};
    if check(property, text) != Verdict::Unchecked {
        return Vec::new();
    }
    if let Some(miss) = near_miss(property, text) {
        return vec![DeclarationWarning::NearMiss {
            property: property.to_owned(),
            written: miss.written,
            keyword: miss.keyword,
        }];
    }
    unknown_word(property, text)
        .map(|takes| DeclarationWarning::UnknownWord { property: property.to_owned(), written: text.to_owned(), takes })
        .into_iter()
        .collect()
}

/// `expanded` with `warnings` after its own.
fn warned(mut expanded: Expanded, warnings: Vec<DeclarationWarning>) -> Expanded {
    expanded.warnings.extend(warnings);
    expanded
}

fn single(property: Property, text: String) -> Expanded {
    Expanded { declarations: vec![(property, text.into())], warnings: Vec::new() }
}

fn expand_into(property: &LProperty<'_>, out: &mut Vec<(Property, Arc<str>)>) {
    let id = property.property_id();
    match id.longhands() {
        Some(longhands) => {
            for longhand in longhands {
                match property.longhand(&longhand) {
                    Some(value) => expand_into(&value, out),
                    // A component the typed value does not carry (for example
                    // `text-decoration-thickness` in `text-decoration: underline`) is reset, as the
                    // shorthand itself would reset it.
                    None => out.push((Property::longhand(longhand.name()), "initial".into())),
                }
            }
        }
        None => out.push((
            Property::longhand(id.name()),
            property.value_to_css_string(PrinterOptions::default()).expect("typed values print").into(),
        )),
    }
}

/// Why a value does not fit its property's grammar (KRN-CAS-010), or `None` when it fits or cannot be
/// judged. A value that is one project token is judged by each value the token declares, so a
/// colour token on `padding` is caught. A token an element may leave unset (D-059: no value) holds
/// anything an element gives it, so it is judged by what its reference falls back to, the end of a
/// `fallback()` chain (KRN-API-022), and not at all when it falls back to nothing.
///
/// A value written as one word the grammar rejects also gives the keyword it was most likely meant
/// to be, when one is near it (`display: tables`, `table`).
fn grammar_problem(
    property: &str,
    text: &str,
    variable_value: &dyn Fn(&str) -> Option<Vec<String>>,
) -> Option<(String, Option<&'static str>)> {
    use kirana_css_data::grammar::{Verdict, check, near_miss};
    let mut text = text;
    let mut fallen = false;
    let token = loop {
        let Some((variable, rest)) = var_parts(text) else { break None };
        match variable_value(variable) {
            Some(values) if values.iter().all(String::is_empty) => {
                (text, fallen) = (rest.filter(|rest| !rest.is_empty())?, true);
            }
            values => break values,
        }
    };
    let values = token.clone().unwrap_or_else(|| vec![text.to_owned()]);
    values.iter().find_map(|value| match check(property, value) {
        Verdict::Rejected { expected } => Some(match (&token, fallen) {
            (Some(_), _) => (format!("the token's value `{value}` is not one it takes ({expected})"), None),
            (None, true) => {
                (format!("`{value}`, what its unset tokens fall back to, is not a value it takes ({expected})"), None)
            }
            (None, false) => (
                format!("`{value}` is not a value it takes ({expected})"),
                near_miss(property, value).map(|miss| miss.keyword),
            ),
        }),
        Verdict::Accepted | Verdict::Unchecked => None,
    })
}

/// Collapses whitespace outside quoted strings and trims.
pub fn normalize_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut quote: Option<char> = None;
    let mut pending_space = false;
    for character in text.trim().chars() {
        match quote {
            Some(q) => {
                out.push(character);
                if character == q {
                    quote = None;
                }
            }
            None if character.is_whitespace() => pending_space = true,
            None => {
                if pending_space {
                    out.push(' ');
                    pending_space = false;
                }
                if character == '"' || character == '\'' {
                    quote = Some(character);
                }
                out.push(character);
            }
        }
    }
    out
}

/// Why a value is refused for holding `</style` outside a string, with how to write it: an
/// invalid value carries no help of its own.
fn style_end_reason() -> String {
    format!("{STYLE_END_REASON}; {STYLE_END_HELP}")
}

/// Problems no CSS value can have: unbalanced brackets, a declaration separator outside brackets,
/// `!important`, and an end tag that would end the `<style>` element of a page that inlines the
/// stylesheet (KRN-OUT-011).
fn structural_problem(text: &str) -> Option<String> {
    let mut stack = Vec::new();
    let mut quote: Option<char> = None;
    for character in text.chars() {
        if let Some(q) = quote {
            if character == q {
                quote = None;
            }
            continue;
        }
        match character {
            '"' | '\'' => quote = Some(character),
            '(' | '[' | '{' => stack.push(character),
            ')' | ']' | '}' => {
                let open = match character {
                    ')' => '(',
                    ']' => '[',
                    _ => '{',
                };
                if stack.pop() != Some(open) {
                    return Some(format!("unbalanced {character:?}"));
                }
            }
            // Inside brackets a semicolon belongs to the value: `if()` separates its branches with one.
            ';' if stack.is_empty() => return Some("a value cannot contain ';'".to_owned()),
            _ => {}
        }
    }
    if quote.is_some() {
        return Some("unterminated string".to_owned());
    }
    if !stack.is_empty() {
        return Some("unclosed bracket".to_owned());
    }
    if text.to_ascii_lowercase().contains("!important") {
        return Some("`!important` is not supported; the precedence ladder decides order".to_owned());
    }
    if style_end_outside_string(text) {
        return Some(style_end_reason());
    }
    None
}

/// Whether a value is a colour (so a `{ light, dark }` token can use `light-dark()`).
pub fn is_color(text: &str) -> bool {
    CssColor::parse_string(text).is_ok()
}

/// Logical/physical pairs set on one element whose outcome the author could misread
/// (`mixed-logical-physical`, rule 7 of longhand expansion in doc 08). Ladder step 5 decides the
/// pair: the declaration that set fewer longhands wins, and physical wins at equal count. A pair is
/// reported when the counts are equal (the result then depends on the axis family, not on intent),
/// or when the winner was written before the loser, so a later write silently loses
/// (`padding: 0` after `paddingInlineStart`). A later, narrower write (`padding` then
/// `paddingInlineEnd`, Tailwind's `p-2 pe-8`) wins as written and is not reported.
pub fn mixed_logical_physical(handle: &Handle) -> Vec<MixedAxes> {
    // Every pair starts from a logical longhand, which most handles do not set: they are told
    // apart by rank, without looking a name up or copying one.
    let logical = |name: &str| physical_counterpart(name).is_some();
    let any_logical = handle.entries().any(|(key, _)| match key.property.rank {
        kirana_css_data::PropertyRank::Shorthand => known_longhands(&key.property.name)
            .is_some_and(|longhands| longhands.iter().any(|longhand| logical(&longhand.name))),
        kirana_css_data::PropertyRank::Logical => logical(&key.property.name),
        kirana_css_data::PropertyRank::Physical => false,
    });
    if !any_logical {
        return Vec::new();
    }
    // A shorthand atom takes part through its longhands.
    let mut covered: Vec<(&kirana_ir::Target, &kirana_ir::ConditionSet, Arc<str>, usize, u8)> =
        Vec::with_capacity(handle.ops.len());
    for (order, (key, value)) in handle.entries().enumerate() {
        let mut cover = |name: &Arc<str>| {
            covered.push((&key.target, &key.conditions, name.clone(), order, value.longhands));
        };
        match key.property.rank {
            kirana_css_data::PropertyRank::Shorthand => {
                known_longhands(&key.property.name).iter().flat_map(|all| all.iter()).for_each(|one| cover(&one.name));
            }
            _ => cover(&key.property.name),
        }
    }
    let mut pairs = Vec::new();
    for (target, conditions, name, order, longhands) in &covered {
        let Some(physical) = physical_counterpart(name) else { continue };
        for (_, _, _, other_order, other_longhands) in
            covered.iter().filter(|(other_target, other_conditions, other, ..)| {
                other_target == target && other_conditions == conditions && &**other == physical
            })
        {
            let physical_wins = other_longhands <= longhands;
            let (winner_order, loser_order) = if physical_wins { (other_order, order) } else { (order, other_order) };
            let equal = other_longhands == longhands;
            if !equal && winner_order > loser_order {
                continue;
            }
            let pair = MixedAxes {
                logical: name.to_string(),
                physical: physical.to_owned(),
                winner: if physical_wins { physical.to_owned() } else { name.to_string() },
                equal,
            };
            if !pairs.contains(&pair) {
                pairs.push(pair);
            }
        }
    }
    pairs
}

/// Each inline-axis logical inset (kebab-case longhand) beside a `translate` or `transform` with a
/// non-zero inline component on the same target, as `(inset, translate property)`.
/// `translate` and `transform` have no logical form: with `dir="rtl"` the inset moves to the other
/// side and the translate keeps pulling the same way. A target with a translate under a direction
/// condition (`:dir(…)`, `[dir…]`) has said what it does in each direction, and is left alone.
pub fn inset_beside_translate(handle: &Handle) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    let entries: Vec<_> = handle.entries().collect();
    for (key, _) in &entries {
        // A shorthand is reported once, as written (`inset-inline`).
        let inline = |name: &str| matches!(name, "inset-inline-start" | "inset-inline-end");
        let covers = match key.property.rank {
            kirana_css_data::PropertyRank::Shorthand => known_longhands(&key.property.name)
                .is_some_and(|longhands| longhands.iter().any(|longhand| inline(&longhand.name))),
            _ => inline(&key.property.name),
        };
        if covers {
            let inset = key.property.name.to_string();
            let same_target = entries.iter().filter(|(other, _)| other.target == key.target);
            let translates: Vec<_> =
                same_target.filter(|(other, _)| matches!(&*other.property.name, "translate" | "transform")).collect();
            if translates.iter().any(|(other, _)| other.conditions.conditions().iter().any(is_direction)) {
                continue;
            }
            for (other, value) in translates {
                let pair = (inset.clone(), other.property.name.to_string());
                if moves_inline(&other.property.name, &value.css) && !pairs.contains(&pair) {
                    pairs.push(pair);
                }
            }
        }
    }
    pairs
}

/// Whether a condition depends on the writing direction.
fn is_direction(condition: &kirana_ir::Condition) -> bool {
    match condition {
        kirana_ir::Condition::Pseudo(text) => text.starts_with(":dir("),
        kirana_ir::Condition::Attribute(text) => text.starts_with("[dir"),
        _ => false,
    }
}

/// Whether a `translate` value, or a `transform`'s translate function, moves along the inline (x)
/// axis by an amount known at build time. One read from a custom property is left alone: it is set
/// at runtime, often from a pointer, whose movement is physical too.
fn moves_inline(property: &str, css: &str) -> bool {
    let zero = |text: &str| {
        let number = text.trim().trim_end_matches(|c: char| c.is_ascii_alphabetic() || c == '%');
        text.trim() == "none" || text.contains("var(") || number.parse::<f64>().is_ok_and(|value| value == 0.0)
    };
    if property == "translate" {
        return css.split_whitespace().next().is_some_and(|first| !zero(first));
    }
    let lower = css.to_ascii_lowercase();
    ["translatex(", "translate(", "translate3d("].iter().any(|function| {
        lower.match_indices(function).any(|(at, _)| {
            let rest = &lower[at + function.len()..];
            let first = rest.split([',', ')']).next().unwrap_or_default();
            !zero(first)
        })
    })
}

/// One reported logical/physical pair: the two longhand names, the one that wins, and whether both
/// set the same number of longhands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MixedAxes {
    pub logical: String,
    pub physical: String,
    pub winner: String,
    pub equal: bool,
}

/// Every shorthand the engine can split, with its longhands; computed once.
fn shorthand_table() -> &'static [(Property, Vec<Property>)] {
    static TABLE: OnceLock<Vec<(Property, Vec<Property>)>> = OnceLock::new();
    TABLE.get_or_init(|| {
        let longhands = longhand_table();
        kirana_css_data::shorthands()
            .iter()
            .filter_map(|name| {
                longhands
                    .get(name)
                    .filter(|longhands| longhands.len() > 1)
                    .map(|longhands| (Property::shorthand(*name), longhands.clone()))
            })
            .collect()
    })
}

/// The shorthands that set each longhand, by their place in [`shorthand_table`]; computed once. A plan
/// reads the few its longhands are in rather than every shorthand's.
fn holders() -> &'static kirana_shared::FxHashMap<Arc<str>, Vec<u16>> {
    static HOLDERS: OnceLock<kirana_shared::FxHashMap<Arc<str>, Vec<u16>>> = OnceLock::new();
    HOLDERS.get_or_init(|| {
        let mut holders = kirana_shared::FxHashMap::<Arc<str>, Vec<u16>>::default();
        for (at, (_, members)) in shorthand_table().iter().enumerate() {
            for member in members {
                holders.entry(member.name.clone()).or_default().push(at as u16);
            }
        }
        holders
    })
}

/// Every shorthand's [`breadth`], computed once. The table is static, so these never change.
fn breadths() -> &'static kirana_shared::FxHashMap<Arc<str>, u8> {
    static BREADTHS: OnceLock<kirana_shared::FxHashMap<Arc<str>, u8>> = OnceLock::new();
    BREADTHS.get_or_init(|| {
        shorthand_table()
            .iter()
            .map(|(shorthand, _)| (shorthand.name.clone(), compute_breadth(&shorthand.name)))
            .collect()
    })
}

/// What writing one property does to shorthand atoms at the same target and conditions (D-045).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WritePlan {
    /// The longhands the property stands for: itself for a longhand.
    pub longhands: Vec<Property>,
    /// Shorthands whose longhands are all among `longhands`, the property itself included: a write
    /// replaces them entirely.
    pub covered: Vec<Property>,
    /// Shorthands that share only some longhands with the property, narrowest first: `(shorthand, the
    /// longhands it keeps, its breadth)`. A removal unfolds all of them; a set only the ones no broader than what
    /// it writes, because a broader shorthand atom already loses to it at ladder step 5.
    pub overlapping: Vec<(Property, Vec<Property>, u8)>,
}

/// How many write plans a thread keeps (`write_plan`).
pub const PLANS_KEPT: usize = 1 << 12;

thread_local! {
    static PLANS: std::cell::RefCell<kirana_shared::FxHashMap<Box<str>, Arc<WritePlan>>> = Default::default();
}

/// The plan for writing `name` (camelCase or kebab-case).
///
/// Memoised: the plan depends on nothing but the name and the static shorthand table, and building
/// one walks every shorthand. A declaration asks for it on every transform of every module, so the
/// cache hands out a shared plan rather than a copy of its lists. Each thread keeps its own, as it
/// keeps its expansions, so no lock is taken per declaration.
pub fn write_plan(name: &str) -> Result<Arc<WritePlan>, DeclarationError> {
    if let Some(plan) = PLANS.with(|plans| plans.borrow().get(name).cloned()) {
        return Ok(plan);
    }
    let plan = Arc::new(build_plan(name)?);
    if is_listed(name) {
        return Ok(plan);
    }
    PLANS.with(|plans| {
        let mut plans = plans.borrow_mut();
        // Every known property fits; custom properties do not, since an editor compiles each name as
        // it is typed (`--w`, `--wi` …): past the bound the cache starts over.
        if plans.len() >= PLANS_KEPT {
            plans.clear();
        }
        plans.insert(name.into(), plan.clone());
    });
    Ok(plan)
}

fn build_plan(name: &str) -> Result<WritePlan, DeclarationError> {
    Ok(plan_of(longhands_of(name)?))
}

/// Whether `name` is a property the configuration of the project compiling on this thread lists
/// (D-135). What is worked out for one is not kept for the thread: another project's list may not
/// name it.
fn is_listed(name: &str) -> bool {
    kirana_css_data::is_extra_property(&kebab_case(name))
}

/// The plan for writing `longhands`: the shorthands they cover whole, and those they share some
/// longhands with.
fn plan_of(longhands: Vec<Property>) -> WritePlan {
    let mut covered = Vec::new();
    let mut overlapping = Vec::new();
    // Each shorthand's place once for every longhand it shares, in the table's order.
    let holders = holders();
    let mut shared: Vec<u16> =
        longhands.iter().filter_map(|longhand| holders.get(&longhand.name)).flatten().copied().collect();
    shared.sort_unstable();
    for shared in shared.chunk_by(|a, b| a == b) {
        let (shorthand, members) = &shorthand_table()[usize::from(shared[0])];
        if shared.len() == members.len() {
            covered.push(shorthand.clone());
        } else {
            let keep = members.iter().filter(|member| !longhands.contains(member)).cloned().collect();
            overlapping.push((shorthand.clone(), keep, breadth(&shorthand.name)));
        }
    }
    // Narrowest first. Two overlapping atoms that coexist were written narrow-after-broad (a broad
    // write removes or unfolds a narrower atom), so the narrower atom's longhands must be in place
    // before the broader one unfolds and finds them already owned.
    overlapping.sort_by_key(|(_, _, breadth)| *breadth);
    WritePlan { longhands, covered, overlapping }
}

/// Ops that come before setting a property at `conditions`: unfold every shorthand atom no broader
/// than it that shares some of its longhands, remove every shorthand it covers, and — when the
/// property is written as a shorthand atom — remove its longhands (D-045). The same ops travel as
/// class-string tokens so the private runtime merges exactly as the compiler does.
/// `atom` names the shorthand atom about to be set, if the write is one; `breadth` is what the
/// write ranks as at ladder step 5 (the atom's breadth, or 1 per longhand written).
pub fn prepare_set(
    handle: &mut Handle,
    plan: &WritePlan,
    target: &Target,
    conditions: &ConditionSet,
    atom: Option<&str>,
    breadth: u8,
) {
    let remove = |property: &Property| Op::Remove(EntryKey::new(target.clone(), property.clone(), conditions.clone()));
    for (shorthand, keep, other) in &plan.overlapping {
        if *other <= breadth {
            handle.apply(unfold(target, shorthand, keep, Some(conditions)));
        }
    }
    // The atom's own key is replaced by the set itself; a tombstone for it would only cost bytes.
    for shorthand in plan.covered.iter().filter(|shorthand| Some(&*shorthand.name) != atom) {
        handle.apply(remove(shorthand));
    }
    // A family atom removes its longhands by itself: its code locates them (D-045).
    if atom.is_some_and(|name| kirana_css_data::family_longhands(name).is_none()) {
        plan.longhands.iter().for_each(|longhand| handle.apply(remove(longhand)));
    }
}

/// `prop: null` (every condition set when `every`) or `{ [condition]: null }`.
pub fn removal(plan: &WritePlan, target: &Target, conditions: &ConditionSet, every: bool) -> Handle {
    let mut handle = Handle::default();
    // A whole property removed removes the box it covers in logical sides too: `"*": null` on
    // `padding` drops an earlier `paddingInline`, which would otherwise outrank a later `padding`.
    // A removal under conditions keeps to the property it names.
    let names: Vec<&str> = plan.longhands.iter().map(|property| &*property.name).collect();
    let other = if every { kirana_css_data::logical_box(&names) } else { Vec::new() };
    let other = (!other.is_empty()).then(|| plan_of(other.into_iter().map(Property::longhand).collect()));
    for plan in std::iter::once(plan).chain(other.as_ref()) {
        remove_plan(&mut handle, plan, target, (!every).then_some(conditions));
    }
    handle
}

/// What the whole removals of one style object (`prop: null`, `"*": null`), in their order, remove
/// together beyond what each removes by itself, and the position of the first one it belongs with.
/// No single property holds a box's four logical sides, but `paddingBlock` and `paddingInline`
/// removed side by side do, so the box's physical sides and shorthand go too: in any writing mode
/// they are the same four sides, and an earlier `padding` would otherwise outlive an override that
/// clears both axes. Physical sides removed one by one take the logical ones likewise.
/// One axis alone still keeps to what it names.
pub fn joint_removal(removals: &[&WritePlan], target: &Target) -> Option<(usize, Handle)> {
    let names: Vec<Vec<&str>> =
        removals.iter().map(|plan| plan.longhands.iter().map(|property| &*property.name).collect()).collect();
    let held = names.concat();
    // What each removes by itself: its longhands and, through `removal`, its own logical box.
    let alone: Vec<&str> =
        names.iter().flat_map(|names| kirana_css_data::logical_box(names)).chain(held.iter().copied()).collect();
    let mut extra = kirana_css_data::physical_box(&held);
    extra.extend(kirana_css_data::logical_box(&held));
    extra.retain(|side| !alone.contains(side));
    let groups: Vec<_> = extra.iter().map(|side| kirana_css_data::flow_key(side).0).collect();
    let first = removals.iter().position(|plan| {
        plan.longhands.iter().any(|property| groups.contains(&kirana_css_data::flow_key(&property.name).0))
    })?;
    let mut handle = Handle::default();
    remove_plan(&mut handle, &plan_of(extra.into_iter().map(Property::longhand).collect()), target, None);
    Some((first, handle))
}

/// Removes what `plan` writes: under `conditions`, or every entry when there are none.
fn remove_plan(handle: &mut Handle, plan: &WritePlan, target: &Target, conditions: Option<&ConditionSet>) {
    for (shorthand, keep, _) in &plan.overlapping {
        handle.apply(unfold(target, shorthand, keep, conditions));
    }
    for property in plan.covered.iter().chain(&plan.longhands) {
        handle.apply(match conditions {
            None => Op::RemoveProperty(target.clone(), property.clone()),
            Some(conditions) => Op::Remove(EntryKey::new(target.clone(), property.clone(), conditions.clone())),
        });
    }
}

fn unfold(target: &Target, shorthand: &Property, keep: &[Property], conditions: Option<&ConditionSet>) -> Op {
    Op::Unfold {
        target: target.clone(),
        shorthand: shorthand.clone(),
        keep: keep.to_vec(),
        conditions: conditions.cloned(),
    }
}

/// What a shorthand atom ranks as at ladder step 5 (D-045): its number of longhands — except for a
/// *secondary* shorthand, one outside the box families that shares only some longhands with a
/// family (`border-top` with `border-width`), which ranks one above the largest such family. The
/// common family write (`borderWidth`) then needs no unfold token, a secondary write unfolds the
/// families instead, and a broader shorthand (`border`) still ranks below the secondary one.
pub fn breadth(name: &str) -> u8 {
    if let Some(breadth) = breadths().get(name) {
        return *breadth;
    }
    compute_breadth(name)
}

fn compute_breadth(name: &str) -> u8 {
    let longhands = longhands_of(name).unwrap_or_default();
    let kebab = kirana_shared::kebab_case(name);
    let overlapped = if kirana_css_data::family_longhands(&kebab).is_some() {
        0
    } else {
        shorthand_table()
            .iter()
            .filter(|(family, members)| {
                kirana_css_data::family_longhands(&family.name).is_some() && {
                    let shared = members.iter().filter(|member| longhands.contains(member)).count();
                    shared > 0 && shared < members.len() && shared < longhands.len()
                }
            })
            .map(|(_, members)| members.len() + 1)
            .max()
            .unwrap_or(0)
    };
    u8::try_from(longhands.len().max(overlapped)).unwrap_or(u8::MAX)
}

/// The family a property's dense value codes are shared in (D-084 as amended): the properties a
/// runtime unfold can carry a value segment between. An unfold moves a shorthand atom's value
/// segment onto its longhands (D-045), so a shorthand, its longhands and every shorthand that
/// reaches one of them share one space; a property no shorthand reaches is a family of its own. The
/// family is numbered from the code of its lowest member, as class names spell it
/// (`kirana_ir::dense::family_of_code`).
///
/// Computed once from the same table the unfolds come from ([`shorthand_table`]).
fn value_families() -> &'static [kirana_ir::dense::Family] {
    static FAMILIES: OnceLock<Vec<kirana_ir::dense::Family>> = OnceLock::new();
    FAMILIES.get_or_init(|| {
        let properties = kirana_css_data::properties();
        let mut root: Vec<usize> = (0..properties.len()).collect();
        fn find(root: &mut [usize], mut at: usize) -> usize {
            while root[at] != at {
                root[at] = root[root[at]];
                at = root[at];
            }
            at
        }
        // Every shorthand of the table and every longhand it splits into is a property of the table.
        let index = |property: &Property| {
            kirana_css_data::property_index(&property.name).expect("the unfold table names known properties")
        };
        for (shorthand, members) in shorthand_table() {
            let shorthand = index(shorthand);
            for member in members {
                let member = index(member);
                let (a, b) = (find(&mut root, shorthand), find(&mut root, member));
                // The lowest index names the family, so the name does not depend on the walk.
                root[a.max(b)] = a.min(b);
            }
        }
        (0..properties.len())
            .map(|index| {
                let family = find(&mut root, index);
                kirana_ir::dense::family_of_code(&kirana_shared::base62_compact(family as u64))
            })
            .collect()
    })
}

/// The dense value-code family of `property` (D-084): its family's number for a known property, the
/// number of its own code for a custom one, which no shorthand reaches.
pub fn value_family(property: &Property) -> kirana_ir::dense::Family {
    match kirana_css_data::property_index(&property.name) {
        Some(index) if !property.name.starts_with("--") => value_families()[index],
        _ => kirana_ir::dense::family_of_code(&property.code()),
    }
}

/// [`value_family`] from a property code as a class name spells it: a known property's index in
/// base 62, or the five-character hash of a custom property. Compact codes carry no leading zero,
/// so a code of a dense value (`00`) never reads as one here.
pub fn value_family_of_code(code: &str) -> kirana_ir::dense::Family {
    // A compact code: no leading zero but `0` itself. Every name a chunk holds asks this, so no text
    // is built to compare.
    let compact = code.len() == 1 || !code.starts_with('0');
    let known = kirana_shared::parse_base62(code)
        .map(|index| index as usize)
        .filter(|index| compact && *index < kirana_css_data::properties().len());
    match known {
        Some(index) => value_families()[index],
        None => kirana_ir::dense::family_of_code(code),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The plan read from the index of holders is the one walking every shorthand gives.
    #[test]
    fn a_plan_finds_every_shorthand_that_shares_a_longhand() {
        for name in kirana_css_data::shorthands().iter().copied().chain(["color", "margin-left", "--own"]) {
            let plan = write_plan(name).unwrap();
            let shared = |members: &[Property]| members.iter().filter(|member| plan.longhands.contains(member)).count();
            let covered: Vec<_> = shorthand_table()
                .iter()
                .filter(|(_, members)| shared(members) == members.len())
                .map(|(shorthand, _)| shorthand.clone())
                .collect();
            assert_eq!(plan.covered, covered, "{name}");
            let mut overlapping: Vec<_> = shorthand_table()
                .iter()
                .filter(|(_, members)| (1..members.len()).contains(&shared(members)))
                .map(|(shorthand, _)| shorthand.name.clone())
                .collect();
            overlapping.sort_by_key(|shorthand| breadth(shorthand));
            let found: Vec<_> = plan.overlapping.iter().map(|(shorthand, ..)| shorthand.name.clone()).collect();
            assert_eq!(found, overlapping, "{name}");
        }
    }

    #[test]
    fn remembers_expansions_and_starts_over_past_its_limit() {
        // A thread of its own, so the other tests' expansions are not counted.
        std::thread::spawn(|| {
            let none = |_: &str| None;
            let fresh = |name: &str, text: &str| expand(name, RawValue::Str(text), &none).map(Arc::new);
            let len = || EXPANSIONS.with(|expansions| expansions.borrow().len);
            let padding = || fresh("padding", "1px 2px");
            let first = remembered("padding", "1px 2px", 2, padding);
            assert_eq!(first, padding());
            // The same pair again is answered from the table, which keeps one entry for it and hands
            // out the expansion it holds rather than a copy.
            let again = remembered("padding", "1px 2px", 2, padding);
            assert!(Arc::ptr_eq(first.as_ref().unwrap(), again.as_ref().unwrap()));
            assert_eq!(len(), 1);
            // A rejection is remembered as well.
            assert_eq!(remembered("color", "nope(", 2, || fresh("color", "nope(")), fresh("color", "nope("));
            assert_eq!(len(), 2);
            // What a project's list decides is not kept: an unknown property, and a listed one (D-135).
            let unknown = remembered("wrapAfter", "avoid", 2, || fresh("wrapAfter", "avoid"));
            assert_eq!(unknown.unwrap_err(), DeclarationError::UnknownProperty { name: "wrapAfter".to_owned() });
            let listed: Arc<[String]> = vec!["wrap-after".to_owned()].into();
            let known = kirana_css_data::with_extra_properties(Some(&listed), || {
                remembered("wrapAfter", "avoid", 2, || fresh("wrapAfter", "avoid"))
            });
            assert_eq!(known.unwrap().declarations, [(Property::longhand("wrap-after"), "avoid".into())]);
            assert_eq!(len(), 2);
            // A third distinct pair finds the table full: it is emptied, then holds the new one.
            assert_eq!(remembered("display", "flex", 2, || fresh("display", "flex")), fresh("display", "flex"));
            EXPANSIONS.with(|expansions| {
                let expansions = expansions.borrow();
                assert_eq!(expansions.len, 1);
                assert!(!expansions.by_name.contains_key("padding"));
            });
        })
        .join()
        .unwrap();
    }
}
