//! CSS knowledge the engine needs without parsing values (tier 1).
//!
//! The lists in [`generated`] come from MDN's `mdn-data` (CC0-1.0) through
//! `scripts/gen-css-data.ts`, with the properties a browser has released before that data names them
//! (D-137: their grammar from `@webref/css`, MIT, and that they are released from
//! `@mdn/browser-compat-data`, CC0-1.0); the rankings below are Kirana's own
//! ([08-conditions-and-cascade](../../../../spec/08-conditions-and-cascade.md#the-precedence-ladder)).

// Written by scripts/gen-css-data.ts; CI regenerates it and diffs, so rustfmt must leave it as written.
#[rustfmt::skip]
pub mod generated;
pub mod grammar;
pub mod media;
pub mod supports;

use std::borrow::Cow;
use std::cell::RefCell;
use std::sync::{Arc, OnceLock};

use rustc_hash::{FxHashMap, FxHashSet};

use generated::{
    COLOUR_KEYWORDS, FAMILY_2_END, FAMILY_4_END, KEYWORDS, NUMERIC, OBSOLETE, PROPERTIES, PROPERTY_INDEX,
    PSEUDO_CLASSES, PSEUDO_ELEMENTS, RELEASED, SHORTHANDS,
};

/// Every shorthand property in the data, sorted.
pub fn shorthands() -> &'static [&'static str] {
    SHORTHANDS
}

/// Every known property, in the order of the table: a property's position is its code (D-037).
pub fn properties() -> &'static [&'static str] {
    PROPERTIES
}

/// The properties a browser has released that MDN's data does not name yet (D-137), sorted. They end
/// the table, so a property MDN names keeps its code when one is released.
pub fn released_properties() -> &'static [&'static str] {
    RELEASED
}

/// The position of a property in [`PROPERTIES`]: its code in class names (D-037). Every class name
/// and every atom the stylesheet writes asks it, so the table is read once into a map rather than
/// searched each time.
pub fn property_index(kebab: &str) -> Option<usize> {
    static INDEX: OnceLock<FxHashMap<&'static str, u16>> = OnceLock::new();
    INDEX.get_or_init(|| PROPERTY_INDEX.iter().copied().collect()).get(kebab).map(|index| usize::from(*index))
}

/// The longhands of a box shorthand family (`padding`, `gap`, `border-inline-width`, …): the
/// properties a single component sets to itself (D-045). The table places them right after the
/// shorthand, which is what lets the private runtime find them from the code alone.
pub fn family_longhands(kebab: &str) -> Option<&'static [&'static str]> {
    let index = property_index(kebab)?;
    let size = if index < FAMILY_4_END {
        index.is_multiple_of(5).then_some(4)
    } else if index < FAMILY_2_END {
        (index - FAMILY_4_END).is_multiple_of(3).then_some(2)
    } else {
        None
    }?;
    Some(&PROPERTIES[index + 1..=index + size])
}

/// What a declaration of a property sets, for telling which declarations can decide the same thing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sets {
    /// The property itself: a longhand, or a custom property.
    Itself,
    /// These longhands and nothing else: a shorthand, or a legacy alias.
    Longhands(&'static [&'static str]),
    /// A shorthand whose longhands are not all known, which may set any property.
    Unknown,
}

/// What a declaration of `kebab` sets.
///
/// A box family's longhands come from the property table ([`family_longhands`]). The others listed
/// here are the shorthands and aliases whose longhands are complete per their specifications: MDN's
/// lists leave out the properties a shorthand only resets (`border` resets `border-image`, `font`
/// resets `font-kerning`), and call `white-space` a longhand though CSS Text 4 made it a shorthand.
/// Every other shorthand is [`Sets::Unknown`].
pub fn sets(kebab: &str) -> Sets {
    if let Some(longhands) = family_longhands(kebab) {
        return Sets::Longhands(longhands);
    }
    let listed: &'static [&'static str] = match kebab {
        "animation-range" => &["animation-range-start", "animation-range-end"],
        "columns" => &["column-width", "column-count", "column-height"],
        "contain-intrinsic-size" => &["contain-intrinsic-width", "contain-intrinsic-height"],
        "corner-shape" => &[
            "corner-top-left-shape",
            "corner-top-right-shape",
            "corner-bottom-left-shape",
            "corner-bottom-right-shape",
        ],
        "interest-delay" => &["interest-delay-start", "interest-delay-end"],
        "text-wrap" => &["text-wrap-mode", "text-wrap-style"],
        "white-space" => &["white-space-collapse", "text-wrap-mode"],
        "grid-gap" => &["row-gap", "column-gap"],
        "grid-row-gap" => &["row-gap"],
        "grid-column-gap" => &["column-gap"],
        "word-wrap" => &["overflow-wrap"],
        "page-break-after" => &["break-after"],
        "page-break-before" => &["break-before"],
        "page-break-inside" => &["break-inside"],
        _ if is_shorthand(kebab) => return Sets::Unknown,
        _ => return Sets::Itself,
    };
    Sets::Longhands(listed)
}

/// Whether the property is known: documented by MDN or released by a browser ([`released_properties`]),
/// vendor-prefixed (`-webkit-box-orient` is still required for `-webkit-line-clamp` and is not in
/// `mdn-data`), or one the project's configuration lists in `extraProperties`
/// ([`with_extra_properties`], D-135).
pub fn is_known_property(kebab: &str) -> bool {
    property_index(kebab).is_some() || is_vendor_property(kebab) || is_extra_property(kebab)
}

/// Whether the property is vendor-prefixed, which makes it known without the table.
fn is_vendor_property(kebab: &str) -> bool {
    ["-webkit-", "-moz-", "-ms-"].iter().any(|prefix| kebab.starts_with(prefix))
}

thread_local! {
    /// The properties the configuration of the project compiling on this thread lists (D-135).
    static EXTRA: RefCell<Option<Arc<[String]>>> = const { RefCell::new(None) };
}

/// Runs `body` with `extra` (kebab case, as `extraProperties` lists them) known as properties on this
/// thread, then restores what was known before, so a project's list never reaches another's
/// compile. A thread compiles one module at a time, and every module a compile evaluates is
/// evaluated on its thread, so the project sets the list around each module it evaluates.
pub fn with_extra_properties<R>(extra: Option<&Arc<[String]>>, body: impl FnOnce() -> R) -> R {
    /// Puts the previous list back, also when `body` unwinds.
    struct Restore(Option<Arc<[String]>>);
    impl Drop for Restore {
        fn drop(&mut self) {
            EXTRA.with(|names| *names.borrow_mut() = self.0.take());
        }
    }
    let _restore = Restore(EXTRA.with(|names| names.replace(extra.cloned())));
    body()
}

/// Whether the configuration of the project compiling on this thread lists the property
/// ([`with_extra_properties`]). Whatever reads a listed property's answer must not keep it past the
/// compile, since another project's list may not name it.
pub fn is_extra_property(kebab: &str) -> bool {
    EXTRA.with(|names| names.borrow().as_ref().is_some_and(|names| names.iter().any(|name| name == kebab)))
}

/// Whether the property's grammar accepts a bare number (`opacity: 0.5`, `zIndex: 10`).
pub fn accepts_number(kebab: &str) -> bool {
    NUMERIC.binary_search(&kebab).is_ok()
}

/// Whether MDN documents the property as a shorthand.
pub fn is_shorthand(kebab: &str) -> bool {
    static SET: OnceLock<FxHashSet<&'static str>> = OnceLock::new();
    SET.get_or_init(|| SHORTHANDS.iter().copied().collect()).contains(kebab)
}

fn is_vendor(name: &str, colons: &str) -> bool {
    ["-webkit-", "-moz-", "-ms-"]
        .iter()
        .any(|prefix| name.strip_prefix(colons).is_some_and(|rest| rest.starts_with(prefix)))
}

/// The keyword values a property's grammar names (`display` → `block`, `flex`, `grid`, …), for
/// editor completion and the keyword a misspelt one was meant to be ([`grammar::near_miss`]).
/// Colours and the CSS-wide keywords are not included.
pub fn keywords(kebab: &str) -> &'static [&'static str] {
    KEYWORDS.binary_search_by(|(name, _)| name.cmp(&kebab)).map_or(&[], |found| KEYWORDS[found].1)
}

/// What an obsolete property is written as today.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Replacement {
    /// The property that replaces it, kebab case.
    pub property: &'static str,
    /// What changes in the value, when something does.
    pub value: Option<&'static str>,
}

/// The one property that replaces an obsolete one (kebab case) and means the same, when MDN marks
/// it obsolete and there is one: `grid-gap` is `gap`, `page-break-before` is `break-before`. An
/// obsolete property without an exact replacement is `None`: `clip` (`clip-path` reads its shape
/// differently, and the visually-hidden pattern still writes both), `font-stretch` (browsers do not
/// take its new name, `font-width`, yet), the old scroll-snap properties and `ime-mode`.
pub fn obsolete(kebab: &str) -> Option<Replacement> {
    let replacement = |property, value| Some(Replacement { property, value });
    if OBSOLETE.binary_search(&kebab).is_err() {
        return None;
    }
    match kebab {
        "grid-gap" => replacement("gap", None),
        "grid-row-gap" => replacement("row-gap", None),
        "grid-column-gap" => replacement("column-gap", None),
        "page-break-before" => replacement("break-before", Some("`always` is `page` there")),
        "page-break-after" => replacement("break-after", Some("`always` is `page` there")),
        "page-break-inside" => replacement("break-inside", None),
        _ => None,
    }
}

/// A property name as CSS writes one: lowercase words of letters and digits joined by single dashes,
/// starting with a letter. What `extraProperties` may list (D-135), so neither a custom property nor a
/// vendor-prefixed one.
pub fn is_property_name(name: &str) -> bool {
    name.starts_with(|first: char| first.is_ascii_lowercase())
        && name
            .split('-')
            .all(|word| !word.is_empty() && word.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit()))
}

/// The known property nearest to a misspelt one ([`kirana_shared::nearest`]), written as the name
/// is: camel case (`justifyContent`) for a camel-case name, kebab case (`justify-content`) for one
/// written with dashes. What an `unknown-property` diagnostic's help names and the language
/// server's quick fix writes. The properties the configuration lists ([`with_extra_properties`]) are
/// names it may give.
pub fn nearest_property(name: &str) -> Option<String> {
    let kebab = kirana_shared::kebab_case(name);
    let nearest = EXTRA.with(|extra| {
        let extra = extra.borrow();
        let listed = extra.iter().flat_map(|names| names.iter().map(String::as_str));
        kirana_shared::nearest(&kebab, PROPERTIES.iter().copied().chain(listed)).map(str::to_owned)
    })?;
    if name.contains('-') {
        return Some(nearest);
    }
    // A vendor prefix other than `ms` is capitalised in camel case, as `kebab_case` reads it back.
    let camel = kirana_shared::camel_case(&nearest);
    Some(match nearest.strip_prefix('-') {
        Some(prefixed) if !prefixed.starts_with("ms-") => camel[..1].to_ascii_uppercase() + &camel[1..],
        _ => camel,
    })
}

/// The pseudo-class nearest to a misspelt one, both with their colon (`:hovr` → `:hover`).
pub fn nearest_pseudo_class(name: &str) -> Option<&'static str> {
    kirana_shared::nearest(name, PSEUDO_CLASSES.iter().copied())
}

/// The pseudo-element nearest to a misspelt one, both with their two colons (`::befor` → `::before`).
pub fn nearest_pseudo_element(name: &str) -> Option<&'static str> {
    kirana_shared::nearest(name, PSEUDO_ELEMENTS.iter().copied())
}

/// Every pseudo-class (with its colon) and pseudo-element (with both), for editor completion.
pub fn pseudo_selectors() -> impl Iterator<Item = &'static str> {
    PSEUDO_CLASSES.iter().chain(PSEUDO_ELEMENTS).copied()
}

/// Whether `:name` (without arguments) is a pseudo-class. Vendor-prefixed names are accepted.
pub fn is_pseudo_class(name: &str) -> bool {
    PSEUDO_CLASSES.binary_search(&name).is_ok() || is_vendor(name, ":")
}

/// Whether `::name` (without arguments) is a pseudo-element. Vendor-prefixed names are accepted.
pub fn is_pseudo_element(name: &str) -> bool {
    PSEUDO_ELEMENTS.binary_search(&name).is_ok() || is_vendor(name, "::")
}

/// The pseudo-class order of ladder step 4, low to high. Pseudo-classes not in the table share
/// the functional group's rank; the deterministic tie-break orders them.
pub fn pseudo_class_rank(name: &str) -> u8 {
    match name {
        ":first-child" | ":last-child" | ":only-child" | ":nth-child" | ":nth-last-child" | ":nth-of-type"
        | ":nth-last-of-type" | ":first-of-type" | ":last-of-type" | ":only-of-type" | ":empty" => 0,
        ":link" => 2,
        ":visited" => 3,
        ":target" => 4,
        ":hover" => 5,
        ":focus-within" => 6,
        ":focus" => 7,
        ":focus-visible" => 8,
        ":active" => 9,
        ":enabled" => 10,
        ":checked" => 11,
        ":indeterminate" => 12,
        ":placeholder-shown" => 13,
        ":autofill" => 14,
        ":required" => 15,
        ":invalid" => 16,
        ":disabled" => 17,
        _ => 1,
    }
}

/// Which box-model axis family a longhand belongs to (ladder step 5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum PropertyRank {
    /// A shorthand atom: one declaration that covers its longhands (D-045).
    Shorthand,
    /// A flow-relative longhand (`padding-inline-start`, `inline-size`).
    Logical,
    /// A physical longhand or any other property.
    Physical,
}

/// Whether a longhand is flow-relative.
pub fn is_logical(kebab: &str) -> bool {
    let bare = kebab.trim_start_matches('-');
    names_axis(bare.as_bytes()) && !bare.starts_with("display")
        || bare.ends_with("-start-radius")
        || bare.ends_with("-end-radius")
}

/// Whether a name holds `inline` or `block`: looked for by the letter both have, since every property
/// is asked, a few characters each, which a text search takes longer to set out on than to read.
fn names_axis(name: &[u8]) -> bool {
    name.iter().enumerate().any(|(at, byte)| {
        *byte == b'l'
            && (name[..at].ends_with(b"in") && name[at..].starts_with(b"line")
                || name[..at].ends_with(b"b") && name[at..].starts_with(b"lock"))
    })
}

/// Each logical longhand and the physical one it is in horizontal-tb, left-to-right writing.
const COUNTERPARTS: &[(&str, &str)] = &[
    ("margin-inline-start", "margin-left"),
    ("margin-inline-end", "margin-right"),
    ("margin-block-start", "margin-top"),
    ("margin-block-end", "margin-bottom"),
    ("padding-inline-start", "padding-left"),
    ("padding-inline-end", "padding-right"),
    ("padding-block-start", "padding-top"),
    ("padding-block-end", "padding-bottom"),
    ("inset-inline-start", "left"),
    ("inset-inline-end", "right"),
    ("inset-block-start", "top"),
    ("inset-block-end", "bottom"),
    ("inline-size", "width"),
    ("block-size", "height"),
    ("min-inline-size", "min-width"),
    ("min-block-size", "min-height"),
    ("max-inline-size", "max-width"),
    ("max-block-size", "max-height"),
    ("border-inline-start-width", "border-left-width"),
    ("border-inline-end-width", "border-right-width"),
    ("border-block-start-width", "border-top-width"),
    ("border-block-end-width", "border-bottom-width"),
    ("border-inline-start-color", "border-left-color"),
    ("border-inline-end-color", "border-right-color"),
    ("border-block-start-color", "border-top-color"),
    ("border-block-end-color", "border-bottom-color"),
    ("border-inline-start-style", "border-left-style"),
    ("border-inline-end-style", "border-right-style"),
    ("border-block-start-style", "border-top-style"),
    ("border-block-end-style", "border-bottom-style"),
    ("border-start-start-radius", "border-top-left-radius"),
    ("border-start-end-radius", "border-top-right-radius"),
    ("border-end-start-radius", "border-bottom-left-radius"),
    ("border-end-end-radius", "border-bottom-right-radius"),
];

/// The physical longhand a logical one conflicts with in horizontal-tb, left-to-right writing.
pub fn physical_counterpart(kebab: &str) -> Option<&'static str> {
    // By name: every entry of every style asks, and most are no logical longhand.
    static PHYSICAL: OnceLock<FxHashMap<&'static str, &'static str>> = OnceLock::new();
    PHYSICAL.get_or_init(|| COUNTERPARTS.iter().copied().collect()).get(kebab).copied()
}

/// The logical longhands of every box whose physical sides `longhands` all hold: the four sides of
/// a box are its four logical sides in any writing mode, so `padding`'s are `padding-inline-start`
/// … `padding-block-end`. A box partly held adds nothing, since which logical side a
/// physical one is depends on the writing mode; no shorthand holds a whole box's logical sides.
pub fn logical_box(longhands: &[&str]) -> Vec<&'static str> {
    other_half(longhands, |(_, physical)| physical, |(logical, _)| logical)
}

/// The physical longhands of every box whose logical sides `longhands` all hold, the converse of
/// [`logical_box`]: `padding-block` and `padding-inline` together are `padding`'s four sides.
pub fn physical_box(longhands: &[&str]) -> Vec<&'static str> {
    other_half(longhands, |(logical, _)| logical, |(_, physical)| physical)
}

type Pair = (&'static str, &'static str);

/// The `other` half of every pair whose box `longhands` hold whole by the `held` half.
fn other_half(
    longhands: &[&str],
    held: fn(&Pair) -> &'static str,
    other: fn(&Pair) -> &'static str,
) -> Vec<&'static str> {
    // Each pair's box, as the pairs that share its group, worked out once: every whole removal asks.
    static BOXES: OnceLock<Vec<Vec<&'static Pair>>> = OnceLock::new();
    let boxes = BOXES.get_or_init(|| {
        COUNTERPARTS
            .iter()
            .map(|(_, physical)| {
                let group = flow_key(physical).0;
                COUNTERPARTS.iter().filter(|(_, other)| flow_key(other).0 == group).collect()
            })
            .collect()
    });
    COUNTERPARTS
        .iter()
        .zip(boxes)
        .filter(|(_, sides)| sides.iter().all(|side| longhands.contains(&held(side))))
        .map(|(pair, _)| other(pair))
        .collect()
}

/// The group of longhands that can set the same thing on some element as `kebab`, whatever its
/// writing mode, and whether `kebab` is the flow-relative member: `margin-inline-start` and all four
/// physical margins share `margin`, `inline-size` and `height` share `size`.
///
/// Two longhands compete when they are the same property, or share a group and one of them is
/// flow-relative: `margin-inline-start` is `margin-right` in right-to-left text and `margin-top` in
/// vertical writing, while `margin-left` never sets the top margin. A group may hold properties that
/// never meet, which only costs the stylesheet writer a merge.
pub fn flow_group(kebab: &str) -> (String, bool) {
    let (group, logical) = flow_key(kebab);
    (group.into_owned(), logical)
}

/// [`flow_group`] without a copy: a known property's group is worked out the first time it is asked
/// and kept beside its name (the stylesheet writer asks it for every longhand of every atom, and a
/// project names a small part of the properties there are), a custom property is its own group, and
/// only an unknown name is worked out each time.
pub fn flow_key(kebab: &str) -> (Cow<'_, str>, bool) {
    static GROUPS: OnceLock<FxHashMap<&'static str, OnceLock<(String, bool)>>> = OnceLock::new();
    if kebab.starts_with("--") {
        return (Cow::Borrowed(kebab), false);
    }
    let groups = GROUPS.get_or_init(|| PROPERTIES.iter().map(|name| (*name, OnceLock::new())).collect());
    match groups.get(kebab) {
        Some(known) => {
            let (group, logical) = known.get_or_init(|| group_of(kebab));
            (Cow::Borrowed(group.as_str()), *logical)
        }
        None => {
            let (group, logical) = group_of(kebab);
            (Cow::Owned(group), logical)
        }
    }
}

fn group_of(kebab: &str) -> (String, bool) {
    let tokens: Vec<&str> = kebab.split('-').collect();
    let mut kept: Vec<&str> = Vec::with_capacity(tokens.len());
    let (mut logical, mut sided) = (false, false);
    let mut index = 0;
    while index < tokens.len() {
        let token = tokens[index];
        let next = tokens.get(index + 1).copied();
        let pair = matches!(next, Some("start" | "end"));
        match token {
            "inline" | "block" => {
                logical = true;
                index += usize::from(pair);
            }
            "start" | "end" if pair => {
                logical = true;
                index += 1;
            }
            "top" | "bottom" if matches!(next, Some("left" | "right")) => {
                sided = true;
                index += 1;
            }
            "top" | "right" | "bottom" | "left" | "x" | "y" => sided = true,
            _ => kept.push(token),
        }
        index += 1;
    }
    if let Some(last) = kept.last_mut().filter(|last| matches!(**last, "width" | "height") && !sided && !logical) {
        *last = "size";
    }
    let group = if kept.iter().all(|token| token.is_empty()) { "inset".to_owned() } else { kept.join("-") };
    (group, logical)
}

/// Whether a declaration of `a` and one of `b` can decide the same thing on one element ([`flow_group`]).
/// A vendor-prefixed property competes with everything: `-webkit-margin-start` is an alias of
/// `margin-inline-start` that its name does not spell.
pub fn competes(a: &str, b: &str) -> bool {
    let vendor = |name: &str| name.starts_with('-') && !name.starts_with("--");
    if a == b || vendor(a) || vendor(b) {
        return true;
    }
    let ((first, first_logical), (second, second_logical)) = (flow_key(a), flow_key(b));
    first == second && (first_logical || second_logical)
}

/// The colour keywords a misspelt word may have been meant to be ([`grammar::near_miss`]), each
/// lowercase and as the grammar spells it (`canvastext`, `CanvasText`): the named colours, the system
/// colours, `currentColor` and `transparent`. The deprecated system colours are not offered.
pub fn colour_names() -> &'static [(String, &'static str)] {
    static NAMES: OnceLock<Vec<(String, &'static str)>> = OnceLock::new();
    NAMES.get_or_init(|| {
        let listed = ["named-color", "system-color"].into_iter().flat_map(|name| {
            let found = generated::SYNTAXES.binary_search_by(|(key, _)| (*key).cmp(name)).expect("mdn-data names it");
            generated::SYNTAXES[found].1.split('|').map(str::trim)
        });
        listed.chain(["currentColor", "transparent"]).map(|name| (name.to_ascii_lowercase(), name)).collect()
    })
}

/// Whether a value is a colour keyword: a named colour or a system colour (`CanvasText`), in any case.
pub fn is_colour_keyword(value: &str) -> bool {
    COLOUR_KEYWORDS.binary_search(&value.to_ascii_lowercase().as_str()).is_ok()
}
