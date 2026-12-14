//! The places a source map points from, read out of what the writer prints: minified or not,
//! lowered by Lightning CSS or not.

use kirana_emit::source_map::{PlaceKind, class_in, places};
use kirana_emit::{EmitOptions, emit};
use kirana_ir::*;
use lightningcss::targets::{Browsers, Targets};

fn atom(target: Target, property: &str, conditions: &str, css: &str) -> Atom {
    let conditions = if conditions.is_empty() { Vec::new() } else { parse_condition_key(conditions).unwrap() };
    let op = Op::Set(
        EntryKey::new(target, Property::longhand(property), ConditionSet::new(conditions)),
        AtomValue { css: css.into(), deps: Vec::new(), longhands: 1 },
    );
    let Op::Set(key, value) = op.clone() else { unreachable!() };
    Atom { class: Names::default().class(&op), key, value }
}

fn atoms() -> Vec<Atom> {
    vec![
        atom(Target::Element, "color", "", "light-dark(white, black)"),
        atom(Target::Element, "color", ":hover", "red"),
        // Two atoms of one declaration share a rule: each has a selector of its own.
        atom(Target::Element, "display", "@media (width >= 48rem)", "block"),
        atom(Target::Element, "display", "[data-open]", "block"),
        atom(Target::PseudoElement("::after".into()), "content", "", "'}'"),
        atom(Target::Contextual { child: true, selector: "svg".into(), pseudo_element: None }, "width", "", "1rem"),
    ]
}

/// Each atom's class, found at the start of a selector, and the selector's offset holding its text.
fn found(css: &str, atoms: &[Atom]) -> Vec<(String, usize)> {
    let known = |class: &str| atoms.iter().any(|atom| atom.class == class);
    let mut found = Vec::new();
    for place in places(css) {
        if let PlaceKind::Selector { text, .. } = place.kind {
            assert!(css[place.offset..].starts_with(text), "{text} at {}", place.offset);
            if let Some(class) = class_in(text, known) {
                found.push((class.to_owned(), place.offset));
            }
        }
    }
    found
}

#[test]
fn every_atom_starts_a_selector_however_the_stylesheet_is_written() {
    let atoms = atoms();
    let safari =
        Targets { browsers: Some(Browsers { safari: Some(15 << 16), ..Browsers::default() }), ..Targets::default() };
    for minify in [false, true] {
        for lower_for in [None, Some(safari)] {
            let output = emit(&atoms, &[], &EmitOptions { minify, lower_for, ..EmitOptions::default() });
            assert_eq!(output.lowered, lower_for.is_some());
            let found = found(&output.css, &atoms);
            let mut classes: Vec<&str> = found.iter().map(|(class, _)| class.as_str()).collect();
            classes.sort_unstable();
            classes.dedup();
            let mut expected: Vec<&str> = atoms.iter().map(|atom| atom.class.as_str()).collect();
            expected.sort_unstable();
            assert_eq!(classes, expected, "minify {minify}, lowered {}:\n{}", lower_for.is_some(), output.css);
            // The selector an atom starts holds the atom's class where the writer put it.
            for (class, offset) in &found {
                assert!(output.css[*offset..].starts_with(&format!(".{class}")), "{class} at {offset}");
            }
        }
    }
}

#[test]
fn an_empty_stylesheet_has_no_atom_place() {
    let output = emit(&[], &[], &EmitOptions::default());
    assert!(found(&output.css, &[]).is_empty());
    assert!(places(&output.css).iter().all(|place| matches!(place.kind, PlaceKind::AtRule(_))));
}
