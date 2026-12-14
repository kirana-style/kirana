//! A query and its negation: never matched together, and a negated width range ranked as the range
//! it leaves (spec 08, the precedence ladder).

use std::cmp::Ordering;

use kirana_ir::*;

fn one(key: &str) -> ConditionSet {
    ConditionSet::new(parse_condition_key(key).unwrap_or_else(|error| panic!("{error}")))
}

/// A query and the same query after `not` never match together, whichever comes first. Nothing else
/// about `not` is proved, though some of it is true (`not ((a) or (b))` against `(a)`).
#[test]
fn a_query_and_its_negation_are_exclusive() {
    let apart = |a: &str, b: &str| {
        let (a, b) = (one(a), one(b));
        mutually_exclusive(&a, &b, Declared::default()) && mutually_exclusive(&b, &a, Declared::default())
    };
    let meet = |a: &str, b: &str| !mutually_exclusive(&one(a), &one(b), Declared::default());
    // Media Queries 4's `not`, and the legacy `not` before a media type, which negates the whole
    // query: `not all and (…)` is `not (…)`, in any case, in either spelling of a range.
    assert!(apart("@media not (hover: hover)", "@media (hover: hover)"));
    assert!(apart("@media not all and (min-width: 600px)", "@media (min-width: 600px)"));
    assert!(apart("@media NOT ALL AND (width >= 600px)", "@media (600px <= width)"));
    assert!(apart("@media not all and (hover: hover)", "@media all and (hover: hover)"));
    assert!(apart("@media not screen and (color)", "@media screen and (color)"));
    assert!(apart("@media not print", "@media print"));
    assert!(apart("@media not all", "@media all"));
    // Parentheses around a whole condition change nothing.
    assert!(apart("@media not ((hover: hover) and (pointer: fine))", "@media (hover: hover) and (pointer: fine)"));
    assert!(apart("@media not (hover: hover)", "@media ((hover: hover))"));
    // A container query on one container, or on whichever answers both.
    assert!(apart("@container card not (min-width: 20rem)", "@container card (width >= 20rem)"));
    assert!(apart("@container not (orientation: portrait)", "@container (orientation: portrait)"));
    assert!(apart("@container not style(--compact:1)", "@container style(--compact:1)"));
    // A style query with a space after its colon names no container, in any spelling.
    assert!(apart("@container not style(--compact: 1)", "@container style(--compact: 1)"));
    assert!(apart("@container not style(--compact: 1)", "@container style(--compact:1)"));
    assert!(apart("@container card not style(--compact: 1)", "@container card style(--compact:1)"));
    // An `@supports` condition and its negation.
    assert!(apart("@supports not (display: grid)", "@supports (display: grid)"));
    assert!(apart("@supports not selector(:has(a))", "@supports selector(:has(a))"));
    assert!(apart("@supports not ((display: grid) and (gap: 1rem))", "@supports (display: grid) and (gap: 1rem)"));

    // A negation of something else: another value, another range, more or less than the query.
    assert!(meet("@media not (hover: hover)", "@media (hover: none)"));
    assert!(meet("@media not (min-width: 600px)", "@media (min-width: 700px)"));
    assert!(meet("@media not all and (width >= 600px) and (hover: hover)", "@media (width >= 600px)"));
    assert!(meet("@media not screen and (color)", "@media (color)"));
    // A list's `not` negates only its first query; nor is `not` doubled, or written as a function.
    assert!(meet("@media not (hover: hover), print", "@media (hover: hover), print"));
    assert!(meet("@media not (not (hover: hover))", "@media (hover: hover)"));
    assert!(meet("@media not((hover: hover))", "@media ((hover: hover))"));
    assert!(meet("@media not ((hover: hover) or (pointer: fine))", "@media (hover: hover)"));
    // `all and` is a media query's alone; containers named apart may be different containers.
    assert!(meet("@container not all and (width >= 20rem)", "@container (width >= 20rem)"));
    assert!(meet("@container card not (width >= 20rem)", "@container sidebar (width >= 20rem)"));
    assert!(meet("@container card not (width >= 20rem)", "@container (width >= 20rem)"));
    assert!(meet("@container card not style(--x: 1)", "@container sidebar style(--x: 1)"));
    assert!(meet("@container not style(--x: 1)", "@container card style(--x: 1)"));
    assert!(meet("@supports not (display: grid)", "@supports (display: flex)"));
    // Different at-rules are never compared.
    assert!(meet("@media not (hover: hover)", "@supports (hover: hover)"));
    assert!(meet("@supports not (display: grid)", "@container (display: grid)"));
}

/// A set holding a query and its negation matches nothing, as one holding two ranges no value
/// meets does (D-105).
#[test]
fn a_set_with_a_query_and_its_negation_is_unreachable() {
    let set =
        |keys: &[&str]| ConditionSet::new(keys.iter().flat_map(|key| parse_condition_key(key).unwrap()).collect());
    assert_eq!(
        unreachable_pair(&set(&["@media (hover: hover)", "@media not (hover: hover)"]), Declared::default()),
        Some(("@media (hover: hover)".to_owned(), "@media not (hover: hover)".to_owned()))
    );
    assert_eq!(
        unreachable_pair(&set(&["@media (hover: none)", "@media not (hover: hover)"]), Declared::default()),
        None
    );
    assert_eq!(
        unreachable_pair(&set(&["@container style(--x: 1)", "@container not style(--x:1)"]), Declared::default()),
        Some(("@container not style(--x: 1)".to_owned(), "@container style(--x: 1)".to_owned()))
    );
}

/// A negated width range ranks as the range it leaves: `not (width >= 600px)` is `(width < 600px)`, a
/// `max-width` query, below every `min-width` one. Nothing else negated changes rank.
#[test]
fn a_negated_width_range_ranks_as_the_range_it_leaves() {
    assert_eq!(query_rank("not all and (width >= 600px)"), -600_000);
    assert_eq!(query_rank("not all and (width >= 600px)"), query_rank("(width < 600px)"));
    assert_eq!(query_rank("not (width >= 40rem)"), -640_000);
    assert_eq!(query_rank("not (width < 600px)"), 600_000);
    assert_eq!(query_rank("not ((width <= 600px))"), 600_000);
    // Not one width range: as before.
    assert_eq!(query_rank("not (width = 600px)"), 2_000_000_000);
    assert_eq!(query_rank("not (height >= 600px)"), 2_000_000_000);
    assert_eq!(query_rank("not (hover: hover)"), 2_000_000_000);
    assert_eq!(query_rank("not screen and (width >= 600px)"), 600_000);
    assert_eq!(query_rank("not all and (width >= 600px) and (hover: hover)"), 600_000);
    // A min-width query now beats a negated one where both match, as it beats `(width < 600px)`.
    let below = one("@media not all and (min-width: 600px)");
    assert_eq!(compare_sets(&one("@media (min-width: 400px)"), &below), Ordering::Greater);
    assert_eq!(compare_sets(&below, &one("@media (max-width: 300px)")), Ordering::Less);
}
