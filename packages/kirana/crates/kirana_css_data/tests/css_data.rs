use kirana_css_data::generated::{
    FAMILY_2_END, FAMILY_4_END, NUMERIC, OBSOLETE, PROPERTIES, PROPERTY_INDEX, PSEUDO_CLASSES, PSEUDO_ELEMENTS,
    SHORTHANDS,
};
use kirana_css_data::*;

#[test]
fn generated_lists_are_sorted_and_unique() {
    for list in [NUMERIC, SHORTHANDS, OBSOLETE, PSEUDO_CLASSES, PSEUDO_ELEMENTS] {
        assert!(list.windows(2).all(|pair| pair[0] < pair[1]), "unsorted or duplicate list");
    }
    assert!(PROPERTY_INDEX.windows(2).all(|pair| pair[0].0 < pair[1].0), "unsorted property index");
    assert_eq!(PROPERTY_INDEX.len(), PROPERTIES.len());
    assert!(PROPERTY_INDEX.iter().all(|(name, index)| PROPERTIES[usize::from(*index)] == *name));
}

/// A property a browser has released before MDN names it is known (D-137). The released ones end the
/// table, so no property MDN documents changes its code, and each has its specification's grammar:
/// its keywords, its shorthands, and a verdict on a value.
#[test]
fn released_properties_end_the_table_with_their_grammar() {
    let released = released_properties();
    assert!(!released.is_empty());
    assert!(released.windows(2).all(|pair| pair[0] < pair[1]), "unsorted or duplicate list");
    let first = PROPERTIES.len() - released.len();
    assert_eq!(&PROPERTIES[first..], released);
    // What MDN documents stays where it was: the last of its properties is right before them.
    assert_eq!(property_index("zoom"), Some(first - 1));
    assert!(property_index("row-rule-color").is_some_and(|index| index >= first));
    assert!(is_known_property("row-rule-color"));
    assert!(!is_known_property("row-rule-colour"));
    assert_eq!(nearest_property("rowRuleColour").as_deref(), Some("rowRuleColor"));

    assert!(is_shorthand("row-rule"));
    assert_eq!(sets("row-rule"), Sets::Unknown);
    assert_eq!(sets("rule-color"), Sets::Unknown);
    assert_eq!(sets("row-rule-color"), Sets::Itself);
    assert!(!is_logical("rule-inset-start"));
    // A bare number is a length without its unit there, and a repeat count in a list of widths.
    assert!(!accepts_number("fit-tolerance"));
    assert!(accepts_number("row-rule-width"));

    assert_eq!(keywords("row-rule-break"), ["intersection", "none", "normal"]);
    assert!(keywords("column-rule-inset-cap-start").contains(&"overlap-join"));
    use grammar::{Verdict, check};
    assert_eq!(check("row-rule-break", "intersection"), Verdict::Accepted);
    assert!(matches!(check("row-rule-break", "solid"), Verdict::Rejected { .. }));
    assert_eq!(check("row-rule-color", "red"), Verdict::Accepted);
    assert_eq!(check("row-rule-color", "repeat(2, red, blue)"), Verdict::Accepted);
    assert_eq!(check("row-rule", "1px solid red"), Verdict::Accepted);
    assert_eq!(check("rule-width", "thin"), Verdict::Accepted);
    assert_eq!(check("column-rule-inset", "1px / overlap-join"), Verdict::Accepted);
    assert_eq!(check("fit-tolerance", "20%"), Verdict::Accepted);
    assert!(matches!(check("fit-tolerance", "red"), Verdict::Rejected { .. }));
    assert_eq!(check("view-transition-group", "nearest"), Verdict::Accepted);
}

#[test]
fn box_families_lead_the_property_table() {
    assert_eq!(
        family_longhands("padding"),
        Some(&["padding-bottom", "padding-left", "padding-right", "padding-top"][..])
    );
    assert_eq!(property_index("padding"), Some(0));
    assert_eq!(family_longhands("gap"), Some(&["row-gap", "column-gap"][..]));
    assert_eq!(property_index("gap"), Some(FAMILY_4_END));
    assert_eq!(family_longhands("scroll-padding-block"), Some(&PROPERTIES[FAMILY_2_END - 2..FAMILY_2_END]));
    assert_eq!(family_longhands("padding-top"), None);
    assert_eq!(family_longhands("column-gap"), None);
    assert_eq!(family_longhands("border"), None);
    assert_eq!(family_longhands("unknown"), None);
}

#[test]
fn properties() {
    assert!(is_known_property("text-wrap"));
    assert!(is_known_property("-webkit-line-clamp"));
    assert!(!is_known_property("colour"));
    // Since mdn-data 2.38: SVG's own, beside `color-interpolation-filters`.
    assert!(is_known_property("color-interpolation"));
    assert_eq!(
        property_index("color-interpolation").map(|index| PROPERTIES[index + 1]),
        Some("color-interpolation-filters")
    );
    assert!(is_known_property("-webkit-box-orient"));
    assert_eq!(property_index("-webkit-box-orient"), None);
    assert_eq!(property_index("align-content").map(|index| PROPERTIES[index]), Some("align-content"));
    assert!(accepts_number("line-height"));
    assert!(accepts_number("z-index"));
    assert!(!accepts_number("width"));
    assert!(is_shorthand("padding"));
    assert!(!is_shorthand("padding-top"));
}

#[test]
fn a_listed_property_is_known_while_its_project_compiles() {
    let listed: std::sync::Arc<[String]> = vec!["box-shadow-offset".to_owned(), "wrap-after".to_owned()].into();
    assert!(!is_known_property("box-shadow-offset"));
    with_extra_properties(Some(&listed), || {
        assert!(is_known_property("box-shadow-offset") && is_known_property("wrap-after"));
        assert!(is_extra_property("wrap-after") && !is_extra_property("color"));
        assert!(is_known_property("color") && !is_known_property("colour"));
        // A listed property has no code in the table: its class names hash its name, as a vendor's do.
        assert_eq!(property_index("box-shadow-offset"), None);
        // A misspelt listed property is named as one.
        assert_eq!(nearest_property("boxShadowOffsett").as_deref(), Some("boxShadowOffset"));
        assert_eq!(nearest_property("wrap-afte").as_deref(), Some("wrap-after"));
        // A nested scope (another project's module) knows only its own list, and the outer one returns.
        with_extra_properties(None, || assert!(!is_known_property("wrap-after")));
        assert!(is_known_property("wrap-after"));
    });
    assert!(!is_known_property("box-shadow-offset") && !is_extra_property("box-shadow-offset"));
    // The list is put back when the body unwinds.
    let unwound = std::panic::catch_unwind(|| with_extra_properties(Some(&listed), || panic!("unwinds")));
    assert!(unwound.is_err() && !is_known_property("wrap-after"));
}

#[test]
fn selectors() {
    assert!(is_pseudo_class(":hover"));
    assert!(is_pseudo_class(":nth-child"));
    assert!(is_pseudo_class(":-webkit-autofill"));
    assert!(!is_pseudo_class(":bogus"));
    assert!(is_pseudo_element("::after"));
    assert!(is_pseudo_element("::-webkit-scrollbar"));
    assert!(!is_pseudo_element("::bogus"));
    assert!(!is_pseudo_element("after"));
}

#[test]
fn pseudo_class_ranks_follow_the_ladder_table() {
    let order = [
        ":nth-child",
        ":has",
        ":link",
        ":visited",
        ":target",
        ":hover",
        ":focus-within",
        ":focus",
        ":focus-visible",
        ":active",
        ":enabled",
        ":checked",
        ":indeterminate",
        ":placeholder-shown",
        ":autofill",
        ":required",
        ":invalid",
        ":disabled",
    ];
    for pair in order.windows(2) {
        assert!(pseudo_class_rank(pair[0]) < pseudo_class_rank(pair[1]), "{pair:?}");
    }
    for structural in [
        ":first-child",
        ":last-child",
        ":only-child",
        ":nth-last-child",
        ":nth-of-type",
        ":nth-last-of-type",
        ":first-of-type",
        ":last-of-type",
        ":only-of-type",
        ":empty",
    ] {
        assert_eq!(pseudo_class_rank(structural), 0);
    }
    assert_eq!(pseudo_class_rank(":open"), pseudo_class_rank(":is"));
}

#[test]
fn logical_and_physical() {
    assert!(is_logical("padding-inline-start"));
    assert!(is_logical("inline-size"));
    assert!(is_logical("border-start-end-radius"));
    assert!(is_logical("border-end-start-radius"));
    assert!(!is_logical("display"));
    assert!(!is_logical("padding-left"));
    // By the letter both words have, as a search for each word would.
    for name in kirana_css_data::properties() {
        let bare = name.trim_start_matches('-');
        let axis = (bare.contains("inline") || bare.contains("block")) && !bare.starts_with("display");
        assert_eq!(
            is_logical(name),
            axis || bare.ends_with("-start-radius") || bare.ends_with("-end-radius"),
            "{name}"
        );
    }
    assert!(PropertyRank::Shorthand < PropertyRank::Logical);
    assert!(PropertyRank::Logical < PropertyRank::Physical);
    let logical = [
        "margin-inline-start",
        "margin-inline-end",
        "margin-block-start",
        "margin-block-end",
        "padding-inline-start",
        "padding-inline-end",
        "padding-block-start",
        "padding-block-end",
        "inset-inline-start",
        "inset-inline-end",
        "inset-block-start",
        "inset-block-end",
        "inline-size",
        "block-size",
        "min-inline-size",
        "min-block-size",
        "max-inline-size",
        "max-block-size",
        "border-inline-start-width",
        "border-inline-end-width",
        "border-block-start-width",
        "border-block-end-width",
        "border-inline-start-color",
        "border-inline-end-color",
        "border-block-start-color",
        "border-block-end-color",
        "border-inline-start-style",
        "border-inline-end-style",
        "border-block-start-style",
        "border-block-end-style",
        "border-start-start-radius",
        "border-start-end-radius",
        "border-end-start-radius",
        "border-end-end-radius",
    ];
    for name in logical {
        let physical = physical_counterpart(name).unwrap();
        assert!(is_known_property(physical) && is_logical(name) && !is_logical(physical), "{name}");
    }
    assert_eq!(physical_counterpart("color"), None);
}

#[test]
fn colour_keywords_are_named_and_system_colours_in_any_case() {
    assert!(kirana_css_data::is_colour_keyword("red"));
    assert!(kirana_css_data::is_colour_keyword("CanvasText"));
    assert!(kirana_css_data::is_colour_keyword("ButtonHighlight"));
    assert!(!kirana_css_data::is_colour_keyword("sm"));
    // What a misspelt colour may have meant: lowercase beside the grammar's spelling, without the
    // deprecated system colours.
    let names = colour_names();
    assert!(names.contains(&("green".to_owned(), "green")));
    assert!(names.contains(&("canvastext".to_owned(), "CanvasText")));
    assert!(names.contains(&("currentcolor".to_owned(), "currentColor")));
    assert!(!names.iter().any(|(name, _)| name == "buttonhighlight"));
}

/// An obsolete property with one exact replacement names it; one without, or a current property,
/// names none.
#[test]
fn obsolete_properties_and_their_replacements() {
    assert_eq!(obsolete("grid-gap"), Some(Replacement { property: "gap", value: None }));
    assert_eq!(obsolete("grid-row-gap").map(|found| found.property), Some("row-gap"));
    assert_eq!(obsolete("grid-column-gap").map(|found| found.property), Some("column-gap"));
    assert_eq!(obsolete("page-break-inside").map(|found| found.property), Some("break-inside"));
    for (property, replacement) in [("page-break-before", "break-before"), ("page-break-after", "break-after")] {
        let found = obsolete(property).unwrap();
        assert_eq!((found.property, found.value), (replacement, Some("`always` is `page` there")));
    }
    for property in ["clip", "font-stretch", "scroll-snap-coordinate", "ime-mode", "gap", "box-flex", "word-wrap"] {
        assert_eq!(obsolete(property), None, "{property}");
    }
    // Every replacement is a current property.
    for property in OBSOLETE {
        if let Some(found) = obsolete(property) {
            assert!(property_index(found.property).is_some() && obsolete(found.property).is_none());
        }
    }
}

#[test]
fn keywords_follow_the_grammar() {
    use kirana_css_data::{keywords, pseudo_selectors};
    assert!(keywords("display").contains(&"grid"));
    assert!(keywords("align-items").contains(&"center"));
    // SVG's keywords as the grammar writes them, in camel case, each spelling once.
    assert!(keywords("text-rendering").contains(&"optimizeLegibility"));
    assert!(keywords("pointer-events").contains(&"visiblePainted"));
    let interpolation = keywords("color-interpolation");
    assert!(interpolation.contains(&"sRGB") && interpolation.contains(&"linearRGB"));
    assert!(!interpolation.contains(&"srgb") && interpolation.contains(&"srgb-linear"));
    assert!(keywords("color").is_empty());
    assert!(keywords("not-a-property").is_empty());
    assert!(pseudo_selectors().any(|name| name == ":hover"));
    assert!(pseudo_selectors().any(|name| name == "::before"));
}

/// A flow-relative longhand competes with every physical one it can stand for in some writing mode.
#[test]
fn flow_relative_longhands_compete_in_every_writing_mode() {
    for (logical, physical) in [
        ("margin-inline-start", "margin-left"),
        ("margin-inline-start", "margin-right"),
        ("margin-inline-start", "margin-top"),
        ("padding-block-end", "padding-left"),
        ("inset-inline-end", "top"),
        ("inline-size", "height"),
        ("min-block-size", "min-width"),
        ("contain-intrinsic-inline-size", "contain-intrinsic-height"),
        ("border-inline-start-width", "border-bottom-width"),
        ("border-start-end-radius", "border-bottom-left-radius"),
        ("corner-start-start-shape", "corner-top-right-shape"),
        ("scroll-margin-block-start", "scroll-margin-left"),
        ("overflow-inline", "overflow-y"),
        ("overscroll-behavior-block", "overscroll-behavior-x"),
    ] {
        assert!(competes(logical, physical) && competes(physical, logical), "{logical} and {physical}");
    }
    for (a, b) in [
        ("margin-left", "margin-top"),
        ("width", "height"),
        ("border-inline-start-width", "border-left-color"),
        ("border-left-width", "border-top-width"),
        ("animation-range-start", "animation-range-end"),
        ("grid-column-start", "grid-row-start"),
        ("--kvSpace", "top"),
    ] {
        assert!(!competes(a, b), "{a} and {b}");
    }
    assert!(competes("color", "color"));
    assert_eq!(flow_group("left"), ("inset".to_owned(), false));
    assert!(competes("-webkit-margin-start", "margin-right") && competes("top", "-webkit-margin-start"));
    // Every flow-relative property in the data shares its group with a physical one.
    let orphans: Vec<&str> = PROPERTIES
        .iter()
        .copied()
        .filter(|name| !name.starts_with('-') && flow_group(name).1)
        .filter(|name| {
            let group = flow_group(name).0;
            !PROPERTIES.iter().any(|other| flow_group(other) == (group.clone(), false))
        })
        .collect();
    assert_eq!(orphans, Vec::<&str>::new());
}

/// What a declaration sets: a box family's longhands, a listed shorthand's or alias's, or, for any
/// other shorthand, anything.
#[test]
fn what_a_declaration_sets() {
    assert_eq!(sets("padding"), Sets::Longhands(family_longhands("padding").unwrap()));
    assert_eq!(sets("text-wrap"), Sets::Longhands(&["text-wrap-mode", "text-wrap-style"]));
    assert_eq!(sets("word-wrap"), Sets::Longhands(&["overflow-wrap"]));
    assert_eq!(sets("border"), Sets::Unknown);
    assert_eq!(sets("padding-top"), Sets::Itself);
    assert_eq!(sets("--kvSpace"), Sets::Itself);
    for name in PROPERTIES {
        if let Sets::Longhands(longhands) = sets(name) {
            for longhand in longhands {
                assert!(is_known_property(longhand) && sets(longhand) == Sets::Itself, "{name}: {longhand}");
            }
        }
    }
}

/// A misspelt property, pseudo-class or pseudo-element finds the one meant, written as the name was:
/// camel case, kebab case, or a vendor prefix capitalised as camel case reads it back.
#[test]
fn nearest_names() {
    assert_eq!(nearest_property("justifyContnet").as_deref(), Some("justifyContent"));
    assert_eq!(nearest_property("colr").as_deref(), Some("color"));
    assert_eq!(nearest_property("justify-contnet").as_deref(), Some("justify-content"));
    assert_eq!(nearest_property("mozBindin").as_deref(), Some("MozBinding"));
    assert_eq!(nearest_property("msaccelerator").as_deref(), Some("msAccelerator"));
    assert_eq!(nearest_property("zzzzzzzz"), None);
    assert_eq!(nearest_pseudo_class(":hovr"), Some(":hover"));
    assert_eq!(nearest_pseudo_element("::befor"), Some("::before"));
}
