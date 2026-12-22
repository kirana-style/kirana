use std::cmp::Ordering;

use kirana_ir::*;

fn parse(key: &str) -> Vec<Condition> {
    parse_condition_key(key).unwrap_or_else(|error| panic!("{error}"))
}

fn fail(key: &str) -> String {
    parse_condition_key(key).unwrap_err().reason
}

fn one(key: &str) -> ConditionSet {
    ConditionSet::new(parse(key))
}

#[test]
fn parses_at_rules() {
    assert_eq!(parse("@media  (width >= 48rem) "), [Condition::Media("(width >= 48rem)".into())]);
    assert_eq!(parse("@supports (display: grid)"), [Condition::Supports("(display: grid)".into())]);
    assert_eq!(
        parse("@container card (min-width: 24rem)"),
        [Condition::Container { name: Some("card".into()), query: "(width >= 24rem)".into() }]
    );
    assert_eq!(
        parse("@container (min-width: 24rem)"),
        [Condition::Container { name: None, query: "(width >= 24rem)".into() }]
    );
    assert_eq!(
        parse("@container not (min-width: 24rem)"),
        [Condition::Container { name: None, query: "not (width >= 24rem)".into() }]
    );
    assert_eq!(parse("@container style"), [Condition::Container { name: None, query: "style".into() }]);
    assert_eq!(fail("@media"), "empty @media query");
    assert_eq!(fail("@supports "), "empty @supports condition");
    assert_eq!(fail("@container"), "empty @container query");
    assert!(fail("@layer x").contains("only @media"));
}

#[test]
fn one_query_spelt_two_ways_is_one_condition() {
    // A breakpoint as the preset spells it and as `min-width` is one condition, not two that tie.
    assert_eq!(parse("@media (min-width: 40rem)"), parse("@media (width >= 40rem)"));
    assert_eq!(parse("@media (min-width:40rem)"), [Condition::Media("(width >= 40rem)".into())]);
    assert_eq!(parse("@media (MAX-WIDTH: 48rem)"), [Condition::Media("(width <= 48rem)".into())]);
    assert_eq!(parse("@media (width>=40rem)"), [Condition::Media("(width >= 40rem)".into())]);
    assert_eq!(parse("@media screen and (hover:hover)"), [Condition::Media("screen and (hover: hover)".into())]);
    // A range with its value first is turned round, each operator with it.
    for (written, form) in [
        ("(40rem <= width)", "(width >= 40rem)"),
        ("(40rem < width)", "(width > 40rem)"),
        ("(40rem >= width)", "(width <= 40rem)"),
        ("(40rem > width)", "(width < 40rem)"),
        ("(16/9 = aspect-ratio)", "(aspect-ratio = 16/9)"),
    ] {
        assert_eq!(query_form(written), form, "{written}");
    }
    // What has no other spelling keeps its own.
    for kept in [
        "(-webkit-min-device-pixel-ratio: 2)",
        "(40rem < width < 60rem)",
        "(width < height)",
        "(1 < 2)",
        "(monochrome)",
        "(--flag: 1)",
        "(width",
    ] {
        assert_eq!(query_form(kept), kept, "{kept}");
    }
    assert_eq!(query_form("(40rem<width<60rem)"), "(40rem < width < 60rem)");
    assert_eq!(query_form("(-x: 1)"), "(-x: 1)");
    assert_eq!(query_form("(-: 1)"), "(-: 1)");
    assert_eq!(query_form("(: 1)"), "(: 1)");
    // A group with a group inside is no feature; the inner one is read as one.
    assert_eq!(query_form("(width >= calc(1rem + 2px))"), "(width >= calc(1rem + 2px))");
    assert_eq!(query_form("not ((min-width: 1px) or (hover:none))"), "not ((width >= 1px) or (hover: none))");
}

/// A container's name is an identifier before the query (CSS Conditional Rules 5): a first word that
/// opens a group or a function, or is a keyword the grammar reserves, is the query's.
#[test]
fn a_container_name_is_an_identifier() {
    let container = |name: Option<&str>, query: &str| Condition::Container {
        name: name.map(str::to_owned),
        query: query.to_owned(),
    };
    for (key, name, query) in [
        ("@container style(--x: 1)", None, "style(--x: 1)"),
        ("@container scroll-state(stuck: top)", None, "scroll-state(stuck: top)"),
        ("@container card style(--x: 1)", Some("card"), "style(--x: 1)"),
        ("@container not style(--x: 1)", None, "not style(--x: 1)"),
        ("@container NOT (width > 1px)", None, "NOT (width > 1px)"),
        ("@container (width > 1px) and style(--x: 1)", None, "(width > 1px) and style(--x: 1)"),
        ("@container -card (width > 1px)", Some("-card"), "(width > 1px)"),
        ("@container --card (width > 1px)", Some("--card"), "(width > 1px)"),
        ("@container _card2 (width > 1px)", Some("_card2"), "(width > 1px)"),
        ("@container carte-é (width > 1px)", Some("carte-é"), "(width > 1px)"),
        // Not an identifier, or a reserved keyword: invalid as a name, so read whole as the query.
        ("@container 2col (width > 1px)", None, "2col (width > 1px)"),
        ("@container -2col (width > 1px)", None, "-2col (width > 1px)"),
        ("@container - (width > 1px)", None, "- (width > 1px)"),
        ("@container c:d (width > 1px)", None, "c:d (width > 1px)"),
        ("@container none (width > 1px)", None, "none (width > 1px)"),
        ("@container And (width > 1px)", None, "And (width > 1px)"),
        ("@container or (width > 1px)", None, "or (width > 1px)"),
    ] {
        assert_eq!(parse(key), [container(name, query)], "{key}");
        // The text written is the text read, whichever part holds a word.
        assert_eq!(parse(key)[0].canonical(), collapse_whitespace(key), "{key}");
    }
}

/// The text after `@container` has one reading, a key's and the `container()` helper's query's alike:
/// a name at its start is the container's, and the rest is the query in its one form.
#[test]
fn a_container_text_has_one_reading() {
    let parts = |name: Option<&str>, query: &str| (name.map(str::to_owned), query.to_owned());
    assert_eq!(container_parts("  card   (min-width:1px) "), parts(Some("card"), "(width >= 1px)"));
    assert_eq!(container_parts("(min-width:1px)"), parts(None, "(width >= 1px)"));
    assert_eq!(container_parts("none (width > 1px)"), parts(None, "none (width > 1px)"));
    assert_eq!(container_parts("card"), parts(None, "card"));
    for name in ["card", "-card", "--card", "_card2", "carte-é"] {
        assert!(is_container_name(name), "{name}");
    }
    for word in ["", "none", "AND", "2col", "card x", "(width)", "style(--x:1)"] {
        assert!(!is_container_name(word), "{word}");
    }
}

/// A function's argument in a media or container query is no feature: its spacing is one form, and
/// nothing else about it changes, so `style(min-width: 10px)` stays a query on that property.
#[test]
fn a_function_argument_only_gets_its_spacing() {
    // Two spellings of one style query, named or not, are one condition.
    assert_eq!(parse("@container style(--x: 1)"), parse("@container style(--x:1)"));
    assert_eq!(parse("@container style( --x : 1 )"), parse("@container style(--x:1)"));
    assert_eq!(parse("@container card style(--x: 1)"), parse("@container card style(--x:1)"));
    assert_eq!(parse("@container scroll-state(stuck: top)"), parse("@container scroll-state(stuck:top)"));
    for (written, form) in [
        ("style(--x:1)", "style(--x: 1)"),
        ("style(min-width:10px)", "style(min-width: 10px)"),
        ("not style(MAX-WIDTH:10px)", "not style(MAX-WIDTH: 10px)"),
        ("style((--x:1) and (min-width:2px))", "style((--x: 1) and (min-width: 2px))"),
        ("style(not (--x:a:b))", "style(not (--x: a:b))"),
        ("(min-width:1px) and style(--x:1)", "(width >= 1px) and style(--x: 1)"),
        ("style( --x )", "style(--x)"),
        ("style(--x>1)", "style(--x>1)"),
        ("style(--x)) and (min-width:1px)", "style(--x)) and (width >= 1px)"),
    ] {
        assert_eq!(query_form(written), form, "{written}");
    }
    // A custom property's name is case-sensitive: `--X` and `--x` are two properties.
    assert_ne!(parse("@container style(--X: 1)"), parse("@container style(--x: 1)"));
}

/// A width named inside a function is no width query: it ranks as the other features do.
#[test]
fn a_function_argument_is_no_width_query() {
    for query in [
        "style(min-width: 10px)",
        "style(width >= 10px)",
        "style((--x: 1) and (max-width: 10px))",
        "scroll-state(stuck: top)",
    ] {
        assert_eq!(query_rank(query), 2_000_000_000, "{query}");
    }
    assert_eq!(query_rank("style(--x: 1) and (width >= 10px)"), 10_000);
    assert_eq!(query_rank("(MIN-WIDTH: 10px) and style(--x: 1)"), 10_000);
    let rank = |key: &str| compare_sets(&one(key), &one("@container (width >= 50px)"));
    assert_eq!(rank("@container style(min-width:10px)"), Ordering::Greater);
    assert_eq!(rank("@container style(min-width: 10px)"), Ordering::Greater);
}

#[test]
fn parses_compound_selectors() {
    assert_eq!(
        parse("[aria-haspopup]:active"),
        [Condition::Attribute("[aria-haspopup]".into()), Condition::Pseudo(":active".into())]
    );
    assert_eq!(parse(":HOVER"), [Condition::Pseudo(":hover".into())]);
    assert_eq!(parse(":has(>  svg)"), [Condition::Pseudo(":has(> svg)".into())]);
    assert_eq!(parse("[data-x=\"a]b\"]"), [Condition::Attribute("[data-x=\"a]b\"]".into())]);
    assert_eq!(parse(":not([data-a='(x'])"), [Condition::Pseudo(":not([data-a='(x'])".into())]);
    assert_eq!(parse(":nth-child(2n + 1)"), [Condition::Pseudo(":nth-child(2n + 1)".into())]);
    assert_eq!(parse(":is(:not(x))"), [Condition::Pseudo(":is(:not(x))".into())]);
    assert_eq!(fail(""), "empty condition");
    assert_eq!(fail("[x"), "unclosed attribute selector");
    assert_eq!(fail("[ ]"), "empty attribute selector");
    assert_eq!(fail("::after"), "pseudo-elements are style keys, not conditions");
    assert_eq!(fail(":"), "missing pseudo-class name");
    assert_eq!(fail(":(x)"), "missing pseudo-class name");
    assert_eq!(fail(":bogus"), ":bogus is not a pseudo-class");
    assert_eq!(fail(":has(x"), "unclosed parenthesis");
    assert!(fail("hover").contains("expected a pseudo-class"));
    let error = parse_condition_key("hover").unwrap_err();
    assert!(error.to_string().starts_with("\"hover\": "));
}

/// One compound selector the target itself matches: an element name, classes, attributes and
/// pseudo-classes (D-061); a library's class is the only hook its markup offers.
#[test]
fn contextual_targets_are_one_compound_selector() {
    for target in [
        "svg",
        "[data-slot=\"icon\"]",
        "span:last-child",
        ".ts-chart__grid",
        "svg.ts-chart",
        ".a.b:hover",
        "g.-x._y[data-z]",
        " .a:not(.b) ",
        "a[href$=\".pdf\"].c",
        "li:nth-child(2n).c",
    ] {
        assert!(is_contextual_target(target), "{target}");
    }
    for target in [
        "",
        ".",
        ".9a",
        ".-9a",
        ".-",
        "..a",
        ".a .b",
        ".a > b",
        ".a+b",
        ".a::before",
        "#id",
        ".a\\:b",
        "*.a",
        "9x.a",
        ".a[x",
        ".a:has(x",
        ".a:bogus",
    ] {
        assert!(!is_contextual_target(target), "{target}");
    }
}

#[test]
fn normal_form_sorts_and_deduplicates() {
    let a = ConditionSet::new(vec![Condition::Pseudo(":hover".into()), Condition::Media("(x)".into())]);
    let b = ConditionSet::new(vec![
        Condition::Media("(x)".into()),
        Condition::Pseudo(":hover".into()),
        Condition::Pseudo(":hover".into()),
    ]);
    assert_eq!(a, b);
    assert_eq!(a.len(), 2);
    assert!(!a.is_empty());
    assert_eq!(a.canonical(), ":hover & @media (x)");
    assert_eq!(ConditionSet::default().with(&[Condition::Supports("(a)".into())]).canonical(), "@supports (a)");
    assert!(Condition::Attribute("[a]".into()).is_selector());
    assert!(!Condition::Supports("(a)".into()).is_selector());
    let relation = Condition::Relation { marker: "krA".into(), kind: RelationKind::After, state: ":checked".into() };
    assert_eq!(relation.canonical(), "relation After .krA:checked");
    // Class names hash the kind's text, so it is spelt out rather than taken from the variant.
    let kinds = [RelationKind::Within, RelationKind::Parent, RelationKind::After, RelationKind::Before];
    assert_eq!(kinds.map(RelationKind::canonical), ["Within", "Parent", "After", "Before"]);
    assert_eq!(relation.class(), ConditionClass::Relation);
    assert_eq!(Condition::Container { name: Some("c".into()), query: "(x)".into() }.canonical(), "@container c (x)");
    assert_eq!(Condition::Container { name: None, query: "(x)".into() }.canonical(), "@container (x)");
    assert_eq!(collapse_whitespace("  a \n b "), "a b");
}

#[test]
fn ladder_orders_condition_sets() {
    let base = ConditionSet::default();
    let hover = one(":hover");
    let md = one("@media (width >= 48rem)");
    let lg = one("@media (min-width: 64rem)");
    let max_md = one("@media (max-width: 48rem)");
    let max_sm = one("@media (width < 40rem)");
    let dark = one("@media (prefers-color-scheme: dark)");
    let open = one("[data-state=\"open\"]");
    let within = ConditionSet::new(vec![Condition::Relation {
        marker: "krA".into(),
        kind: RelationKind::Within,
        state: String::new(),
    }]);
    let container = one("@container (min-width: 20rem)");
    let supports = one("@supports (display: grid)");
    let md_hover = hover.with(md.conditions());

    // step 2: count
    assert_eq!(compare_sets(&base, &hover), Ordering::Less);
    assert_eq!(compare_sets(&md_hover, &hover), Ordering::Greater);
    // step 3: attribute > pseudo-class > relation > at-rule
    assert_eq!(compare_sets(&hover, &md), Ordering::Greater);
    assert_eq!(compare_sets(&open, &hover), Ordering::Greater);
    assert_eq!(compare_sets(&within, &md), Ordering::Greater);
    assert_eq!(compare_sets(&hover, &within), Ordering::Greater);
    // step 4
    assert_eq!(compare_sets(&lg, &md), Ordering::Greater);
    assert_eq!(compare_sets(&max_sm, &max_md), Ordering::Greater);
    assert_eq!(compare_sets(&dark, &lg), Ordering::Greater);
    assert_eq!(compare_sets(&container, &md), Ordering::Greater);
    assert_eq!(compare_sets(&md, &supports), Ordering::Greater);
    assert_eq!(compare_sets(&one(":disabled"), &one(":hover")), Ordering::Greater);
    assert_eq!(compare_sets(&one(":has(> svg)"), &one(":first-child")), Ordering::Greater);
    // two-condition sets compare from the strongest condition down
    assert_eq!(compare_sets(&open.with(hover.conditions()), &open.with(md.conditions())), Ordering::Greater);
    // ties reach the deterministic break
    assert_eq!(compare_sets(&open, &one("[aria-expanded=\"true\"]")), Ordering::Equal);
}

#[test]
fn query_ranks() {
    assert_eq!(query_rank("(min-width: 40rem)"), 640_000);
    assert_eq!(query_rank("(width>=40em)"), 640_000);
    assert_eq!(query_rank("(width > 100px)"), 100_000);
    assert_eq!(query_rank("(max-width: 10px)"), -10_000);
    assert_eq!(query_rank("(width <= 10px)"), -10_000);
    assert_eq!(query_rank("(hover: hover)"), 2_000_000_000);
    assert_eq!(query_rank("(min-width: calc(1px))"), 2_000_000_000);
    assert_eq!(query_rank("(min-width: 1rem"), 16_000);
    assert_eq!(query_rank("(min-width:"), 2_000_000_000);
}

#[test]
fn exclusivity() {
    let open = one("[data-state=\"open\"]");
    let closed = one("[data-state='closed']");
    let expanded = one("[aria-expanded=\"true\"]");
    assert!(mutually_exclusive(&open, &closed, Declared::default()));
    assert!(!mutually_exclusive(&open, &open, Declared::default()));
    assert!(!mutually_exclusive(&open, &expanded, Declared::default()));
    assert!(!mutually_exclusive(&open, &one("[data-state]"), Declared::default()));
    assert!(!mutually_exclusive(&open, &one("[data-state^=\"o\"]"), Declared::default()));
    assert!(!mutually_exclusive(&open, &one(":hover"), Declared::default()));
    let relation = |state: &str| {
        ConditionSet::new(vec![Condition::Relation {
            marker: "krA".into(),
            kind: RelationKind::Within,
            state: state.into(),
        }])
    };
    assert!(mutually_exclusive(
        &relation("[data-size=\"sm\"]:hover"),
        &relation("[data-size=\"lg\"]"),
        Declared::default()
    ));
    assert!(!mutually_exclusive(&relation(":hover"), &relation(":focus"), Declared::default()));
    // A selector and its negation, on the element or on one anchor.
    let vertical = "[data-orientation=\"vertical\"]";
    assert!(mutually_exclusive(&one(vertical), &one(&format!(":not({vertical})")), Declared::default()));
    assert!(mutually_exclusive(&one(":not(:disabled)"), &one(":disabled"), Declared::default()));
    assert!(mutually_exclusive(&relation(&format!(":not({vertical})")), &relation(vertical), Declared::default()));
    assert!(!mutually_exclusive(&one(":not([data-a])"), &one("[data-b]"), Declared::default()));
    assert!(!mutually_exclusive(&one(":not(:hover)"), &one(":focus"), Declared::default()));
    // Two fixed positions counted from the same end.
    assert!(mutually_exclusive(&one(":last-child"), &one(":nth-last-child(2)"), Declared::default()));
    assert!(mutually_exclusive(&one(":first-child"), &one(":nth-child(3)"), Declared::default()));
    assert!(mutually_exclusive(&one(":nth-child(2)"), &one(":nth-child(3)"), Declared::default()));
    assert!(!mutually_exclusive(&one(":first-child"), &one(":last-child"), Declared::default()));
    assert!(!mutually_exclusive(&one(":first-child"), &one(":nth-child(1)"), Declared::default()));
    assert!(!mutually_exclusive(&one(":nth-child(2n)"), &one(":nth-child(3)"), Declared::default()));
    let raw = |condition: Condition| ConditionSet::new(vec![condition]);
    assert!(!mutually_exclusive(
        &raw(Condition::Pseudo(":nth-child(2".into())),
        &one(":first-child"),
        Declared::default()
    ));
    assert!(!mutually_exclusive(
        &one(":not(:hover)"),
        &raw(Condition::Media("(width > 1px)".into())),
        Declared::default()
    ));
    // Groups the project declares (`conditions.exclusive`), on the element or on one anchor.
    let declared = vec![vec!["[data-starting-style]".to_owned(), "[data-ending-style]".to_owned()]];
    assert!(mutually_exclusive(
        &one("[data-starting-style]"),
        &one("[data-ending-style]"),
        Declared { groups: &declared, across: &[], own: &[] }
    ));
    assert!(mutually_exclusive(
        &relation("[data-starting-style]"),
        &relation("[data-ending-style]"),
        Declared { groups: &declared, across: &[], own: &[] }
    ));
    assert!(!mutually_exclusive(
        &one("[data-starting-style]"),
        &one("[data-starting-style]"),
        Declared { groups: &declared, across: &[], own: &[] }
    ));
    assert!(!mutually_exclusive(
        &one("[data-starting-style]"),
        &one("[data-open]"),
        Declared { groups: &declared, across: &[], own: &[] }
    ));
    assert!(!mutually_exclusive(&one("[data-starting-style]"), &one("[data-ending-style]"), Declared::default()));
}

/// Two ranges of one media feature in one unit that no value meets never match together; anything
/// the comparison cannot prove stays possible.
#[test]
fn media_ranges_no_value_meets_are_exclusive() {
    let apart = |a: &str, b: &str| mutually_exclusive(&one(a), &one(b), Declared::default());
    assert!(apart("@media (width < 400px)", "@media (width >= 800px)"));
    assert!(apart("@media (min-width: 800px)", "@media (max-width: 400px)"));
    assert!(apart("@media (40rem > width)", "@media (width >= 40rem)"));
    assert!(apart("@media (width <= 40rem)", "@media (width > 40rem)"));
    assert!(apart("@media (width = 30rem)", "@media (width = 40rem)"));
    assert!(apart("@media (resolution >= 2dppx)", "@media (resolution < 1dppx)"));
    // Ranges that meet, at a point or along a stretch.
    assert!(!apart("@media (width <= 40rem)", "@media (width >= 40rem)"));
    assert!(!apart("@media (width < 800px)", "@media (width >= 400px)"));
    assert!(!apart("@media (width >= 400px)", "@media (width >= 800px)"));
    assert!(!apart("@media (width < 400px)", "@media (width < 800px)"));
    // Another feature or unit, or a query that is not one plain range.
    assert!(!apart("@media (width < 400px)", "@media (height >= 800px)"));
    assert!(!apart("@media (width < 30rem)", "@media (width >= 800px)"));
    assert!(!apart("@media (width < 400px)", "@media screen and (width >= 800px)"));
    assert!(!apart("@media (width < 400px), print", "@media (width >= 800px)"));
    assert!(!apart("@media (width < 400px)", "@media (800px <= width < 900px)"));
    assert!(!apart("@media (width < 400px)", "@media (width >= calc(800px))"));
    assert!(!apart("@media (width < 400px)", "@media (width >= 8e2px)"));
    assert!(!apart("@media (width < 400px)", "@media (width: 800px)"));
    assert!(!apart("@media (width < 400px)", "@media (aspect-ratio >= 16/9)"));
    assert!(!apart("@media (width < 400px)", "@media (hover)"));
    assert!(!apart("@media (width < 400px)", "@media (16 >= 9)"));
    assert!(!apart("@media (aspect-ratio < 16/9)", "@media (aspect-ratio > 2)"));
    // Container queries may be answered by different containers.
    assert!(!apart("@container (width < 400px)", "@container (width >= 800px)"));
}

/// Each miss of a condition key as `written>meant`, a keyword after its feature or property and a
/// function with its parentheses.
fn misses(key: &str) -> Vec<String> {
    use kirana_css_data::media::FeatureMiss;
    misspelt_features(key)
        .into_iter()
        .map(|miss| match miss {
            FeatureMiss::Name { written, meant } | FeatureMiss::Property { written, meant } => {
                format!("{written}>{meant}")
            }
            FeatureMiss::Value { feature, written, meant } => format!("{feature}:{written}>{meant}"),
            FeatureMiss::Function { written, meant } => format!("{written}()>{meant}()"),
        })
        .collect()
}

/// A misspelt feature or keyword of a media or container key, read as written; functions, other
/// keys and what cannot be told apart are left alone.
#[test]
fn finds_misspelt_media_features() {
    let names = misses;
    assert_eq!(names("@media (widht >= 40rem)"), ["widht>width"]);
    assert_eq!(names("@media (40rem <= widht < 60rem)"), ["widht>width"]);
    assert_eq!(names("@media(prefers-color-schem: dark)"), ["prefers-color-schem>prefers-color-scheme"]);
    assert_eq!(names("@media (hover: hovr)"), ["hover:hovr>hover"]);
    assert_eq!(names("@media screen and ((hovr) or (min-widht: 30rem))"), ["hovr>hover", "min-widht>min-width"]);
    assert_eq!(names("@container card (min-widht: 30rem)"), ["min-widht>min-width"]);
    assert_eq!(names("@container (orientation: portrat)"), ["orientation:portrat>portrait"]);
    for key in [
        "@media (width >= 40rem)",
        "@media (prefers-reduced-motion: no-preference) and (hover)",
        "@media (-webkit-min-device-pixel-ratio: 2)",
        "@media (--narrow)",
        "@media (resolution >= infinte)",
        "@media (1px < widht < 2px < 3px)",
        "@media ()",
        "@media (width: calc(1px + 2px))",
        "@media (hover: hovr",
        "@container style(--widht: 1)",
        "@container scroll-state(stuck: tpo)",
        "@container (inline-size > 30rem) and style(--x)",
        "@media (dispaly: grid)",
        ":hover",
    ] {
        assert_eq!(names(key), Vec::<String>::new(), "{key}");
    }
}

/// A misspelt property, keyword or function of a `@supports` key, read through `not`, `and`, `or`
/// and nested groups; a function's arguments, custom and prefixed properties, names nothing is near
/// and what is not a declaration are left alone.
#[test]
fn finds_misspelt_supports_features() {
    assert_eq!(misses("@supports (dispaly: grid)"), ["dispaly>display"]);
    assert_eq!(misses("  @supports (display:gird)"), ["display:gird>grid"]);
    assert_eq!(misses("@supports selctor(:has(a))"), ["selctor()>selector()"]);
    assert_eq!(misses("@supports not (dispaly: grid)"), ["dispaly>display"]);
    assert_eq!(
        misses("@supports (display: grid) and ((gap: 1px) or (not (backdrop-filtre: blur(1px))))"),
        ["backdrop-filtre>backdrop-filter"]
    );
    assert_eq!(
        misses("@supports (font-tec(color-COLRv1)) or font-fromat(woff2) or (display: flx)"),
        ["font-tec()>font-tech()", "font-fromat()>font-format()", "display:flx>flex"]
    );
    for key in [
        "@supports (display: grid)",
        "@supports (Display: Grid) and (not (display: inline-grid))",
        "@supports (backdrop-filter: blur(1px))",
        "@supports not (animation-timeline: scroll())",
        "@supports (color: color-mix(in lab, red, red))",
        "@supports (content: counter(line) / \"\")",
        "@supports (--accent: gird)",
        "@supports (-webkit-touch-callout: none)",
        "@supports (-webkit-dispaly: grid)",
        "@supports (brand-new-property: auto)",
        "@supports (display: var(--gird))",
        "@supports selector(:has(> img:hovr))",
        "@supports selector([data-x=\"(dispaly: grid)\"])",
        "@supports font-tech(color-colrv1) and font-format(woff2) and at-rule(@position-try)",
        "@supports brand-new(dispaly)",
        "@supports (display)",
        "@supports ()",
        "@supports (width >= 40rem)",
        "@supports (dispaly: grid",
        "@supports display: gird",
        "@supports",
    ] {
        assert_eq!(misses(key), Vec::<String>::new(), "{key}");
    }
}

/// A parent read ranks with the pseudo-classes (D-104); the other reads keep the relation class.
#[test]
fn a_parent_read_ranks_as_a_pseudo_class() {
    let read = |kind| Condition::Relation { marker: "kr".to_owned(), kind, state: String::new() };
    assert_eq!(read(RelationKind::Parent).class(), ConditionClass::PseudoClass);
    assert_eq!(read(RelationKind::Within).class(), ConditionClass::Relation);
}

/// Two conditions of one set that never meet make it unreachable (D-105).
#[test]
fn a_set_with_two_exclusive_conditions_is_unreachable() {
    let set =
        |keys: &[&str]| ConditionSet::new(keys.iter().flat_map(|key| parse_condition_key(key).unwrap()).collect());
    assert_eq!(
        unreachable_pair(&set(&["[data-side=\"top\"]", "[data-side=\"bottom\"]"]), Declared::default()),
        Some(("[data-side=\"bottom\"]".to_owned(), "[data-side=\"top\"]".to_owned()))
    );
    assert_eq!(unreachable_pair(&set(&["[data-open]", ":hover"]), Declared::default()), None);
    let across = [vec!["[data-starting-style]".to_owned()], vec!["[data-entering]".to_owned()]];
    assert!(
        unreachable_pair(
            &set(&["[data-starting-style]", "[data-entering]"]),
            Declared { groups: &[], across: &across, own: &[] }
        )
        .is_some()
    );
}

/// A sheet writes `data-side` itself, on Base UI and React Aria alike: with the attribute declared
/// the project's own, Base UI's vocabulary naming `[data-side="left"]` keeps nothing apart from
/// React Aria's `[data-entering]`.
#[test]
fn an_own_attribute_is_no_vocabulary_key() {
    let set =
        |keys: &[&str]| ConditionSet::new(keys.iter().flat_map(|key| parse_condition_key(key).unwrap()).collect());
    let across = [vec!["[data-side=\"left\"]".to_owned()], vec!["[data-entering]".to_owned()]];
    let sheet = set(&["[data-side=\"left\"]", "[data-entering]"]);
    let apart = |set: &ConditionSet, own: &[String]| {
        unreachable_pair(set, Declared { groups: &[], across: &across, own }).is_some()
    };
    let (own, other) = (["data-side".to_owned()], ["data-align".to_owned()]);
    assert!(apart(&sheet, &[]));
    assert!(!apart(&sheet, &own));
    // Another attribute's keys stay the vocabularies', and two values of the own one still never meet.
    assert!(apart(&sheet, &other));
    assert!(apart(&set(&["[data-side=\"left\"]", "[data-side=\"top\"]"]), &own));
    assert!(!apart(&set(&[":hover", "[data-entering]"]), &own));
}

const DEFAULT_HELP: &str =
    "the unconditional value's key is `base`; `:default` is the pseudo-class for a form's default control";

/// A rejected condition key names its fix when one can be named: the nearest at-rule or
/// pseudo-class, the colon a pseudo-class was written without, the selector without nested CSS's
/// `&`; a key with nothing near says nothing.
#[test]
fn a_rejected_condition_names_its_fix() {
    for (key, help) in [
        (":hovr", "did you mean `:hover`?"),
        ("[data-open]:hovr", "did you mean `:hover`?"),
        (":hover:focus-visble", "did you mean `:focus-visible`?"),
        ("@meda (width >= 40rem)", "did you mean `@media`?"),
        ("@contaner card (width > 1px)", "did you mean `@container`?"),
        ("hover", "did you mean `:hover`?"),
        ("hovr", "did you mean `:hover`?"),
        ("hover[data-open]", "did you mean `:hover[data-open]`?"),
        (
            "&:hover",
            "write `:hover`: a condition key is the selector alone, without `&`, except under a `select` target",
        ),
        (
            "& [data-open]",
            "write `[data-open]`: a condition key is the selector alone, without `&`, except under a `select` target",
        ),
        // StyleX's `default` and Tailwind's `DEFAULT` are the unconditional value, not `:default`.
        ("default", DEFAULT_HELP),
        ("DEFAULT", DEFAULT_HELP),
    ] {
        assert!(parse_condition_key(key).is_err(), "{key}");
        assert_eq!(condition_help(key).as_deref(), Some(help), "{key}");
    }
    for key in ["md", "&", "& > div", "@layer base", ":zzzzzz", "::befor", "*", "12px", ":hover"] {
        assert_eq!(condition_help(key), None, "{key}");
    }
}

/// Under a `select` target a key may begin with `&`, the element's own state said so (D-098): it
/// names the selector after it, which the evaluator parses as the key without `&`. A space after
/// `&` (a descendant in nested CSS) is not one, and the fix for a rejected key keeps the `&`.
#[test]
fn a_key_with_ampersand_under_a_target_is_the_elements_own_state() {
    for (key, rest) in [
        ("&:hover", ":hover"),
        (" &[data-open]:hover ", "[data-open]:hover"),
        ("&:has(> [data-slot=field-content])", ":has(> [data-slot=field-content])"),
    ] {
        assert_eq!(own_state(key), Some(rest), "{key}");
    }
    for key in [":hover", "& :hover", "&", "&&:hover", "&.open", "@media (x)"] {
        assert_eq!(own_state(key), None, "{key}");
    }
    for (key, help) in [
        ("&:hovr", "did you mean `&:hover`?"),
        ("&[data-open]:focus-visble", "did you mean `&:focus-visible`?"),
        ("& hovr", "did you mean `&:hover`?"),
        ("& :hover", "write `&:hover`, with no space after `&`"),
        ("default", DEFAULT_HELP),
        ("&  [data-open]", "write `&[data-open]`, with no space after `&`"),
        (":hovr", "did you mean `:hover`?"),
    ] {
        assert_eq!(target_condition_help(key).as_deref(), Some(help), "{key}");
    }
    for key in ["&", "&:zzzzzz", "&:hover", "& > div", "md"] {
        assert_eq!(target_condition_help(key), None, "{key}");
    }
}

/// A condition key holding `</style` outside a string would end the `<style>` element of a page that
/// inlines the stylesheet (KRN-OUT-011): it is refused, and told to quote it. In a string it is a
/// condition; the stylesheet writes it `<\/style`.
#[test]
fn a_style_end_tag_outside_a_string_is_no_condition() {
    for key in [
        "@media screen and </style>",
        "@supports (content: </STYLE>)",
        "@container </style> (width > 1px)",
        "[data-x=</style>]",
        ":is(</Style >)",
        "&[data-x=</style>]",
    ] {
        assert_eq!(fail(key), STYLE_END_REASON, "{key}");
        assert_eq!(condition_help(key).as_deref(), Some(STYLE_END_HELP), "{key}");
    }
    assert_eq!(parse_simple_selectors("[a]:not(</style>)"), Err(STYLE_END_REASON.to_owned()));
    assert!(!is_contextual_target("li[data-x=</style>]"));
    assert!(is_contextual_target("li[title=\"</style>\"]"));
    assert_eq!(parse("[title=\"</style>\"]"), [Condition::Attribute("[title=\"</style>\"]".into())]);
    assert_eq!(parse("@supports (content: '</style>')"), [Condition::Supports("(content: '</style>')".into())]);
}

fn nearest(marker: &str, state: &str, outside: &[&str]) -> Condition {
    Condition::Nearest {
        marker: marker.into(),
        state: state.into(),
        outside: outside.iter().map(|limit| (*limit).to_owned()).collect(),
        property: format!("--kv{marker}"),
    }
}

/// A `nearest()` read ranks as a relation read and is written with its limits (D-136).
#[test]
fn a_nearest_read_is_a_relation_read() {
    let read = nearest("krA", ":hover", &["krB", "krC"]);
    assert_eq!(read.class(), ConditionClass::Relation);
    assert!(read.is_selector());
    assert_eq!(read.canonical(), "relation Nearest .krA:hover outside .krB outside .krC");
    let within = Condition::Relation { marker: "krA".into(), kind: RelationKind::Within, state: ":focus".into() };
    // Ranked as `within()` is: nothing about precedence comes from the query that writes it.
    assert_eq!(compare_sets(&ConditionSet::new(vec![read]), &ConditionSet::new(vec![within])), Ordering::Equal);
}

/// Two `nearest()` reads of one relation with one `outside` set read one element, so two states it
/// never holds together never meet; with another relation or another `outside` set nothing is
/// proved, and a `within()` read is no `nearest()` one (D-136).
#[test]
fn nearest_reads_of_one_anchor_are_exclusive_by_their_states() {
    let one = |condition: Condition| ConditionSet::new(vec![condition]);
    let declared = Declared::default();
    let dark = nearest("krA", "[data-tone=\"dark\"]", &["krC"]);
    let light = nearest("krA", "[data-tone=\"light\"]", &["krC"]);
    assert!(mutually_exclusive(&one(dark.clone()), &one(light.clone()), declared));
    assert!(mutually_exclusive(
        &one(nearest("krA", ":hover", &[])),
        &one(nearest("krA", ":not(:hover)", &[])),
        declared
    ));
    assert!(!mutually_exclusive(&one(dark.clone()), &one(nearest("krA", "[data-tone=\"light\"]", &[])), declared));
    assert!(!mutually_exclusive(&one(dark.clone()), &one(nearest("krB", "[data-tone=\"light\"]", &["krC"])), declared));
    assert!(!mutually_exclusive(&one(dark.clone()), &one(nearest("krA", ":hover", &["krC"])), declared));
    let within =
        Condition::Relation { marker: "krA".into(), kind: RelationKind::Within, state: "[data-tone=\"light\"]".into() };
    assert!(!mutually_exclusive(&one(dark.clone()), &one(within), declared));
    let both = ConditionSet::new(vec![dark, light]);
    assert!(unreachable_pair(&both, declared).is_some());
}

/// The first `</style` at or after a byte, in any case: a `<` that opens something else is passed
/// over, whatever follows it.
#[test]
fn a_style_end_tag_is_found_past_other_angle_brackets() {
    assert_eq!(kirana_ir::find_style_end("(400px < width) and (a <= b)", 0), None);
    assert_eq!(kirana_ir::find_style_end("é < </styl </ <</STYLE>", 0), Some("é < </styl </ <".len()));
    assert_eq!(kirana_ir::find_style_end("</style></style>", 1), Some(8));
    assert_eq!(kirana_ir::find_style_end("</style", 7), None);
}

/// A set is shared, not copied, and the empty one holds nothing: it reads, prints and compares as
/// a list of conditions whichever way it was made.
#[test]
fn a_set_reads_as_its_conditions_however_it_was_made() {
    let empty = ConditionSet::new(Vec::new());
    assert_eq!(empty, ConditionSet::default());
    assert!(empty.is_empty() && empty.conditions().is_empty());
    assert_eq!(empty.len(), 0);
    assert_eq!(format!("{empty:?}"), "ConditionSet([])");
    let hover = ConditionSet::new(vec![Condition::Pseudo(":hover".into())]);
    assert_eq!(format!("{hover:?}"), r#"ConditionSet([Pseudo(":hover")])"#);
    assert_eq!(hover.clone(), hover);
    assert_eq!(empty.with(&[Condition::Pseudo(":hover".into())]), hover);
    assert_eq!(hover.with(&[]).len(), 1);
}
