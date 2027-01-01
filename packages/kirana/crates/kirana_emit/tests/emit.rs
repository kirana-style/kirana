use std::sync::Arc;

use kirana_emit::*;
use kirana_ir::*;
use lightningcss::targets::{Browsers, Targets};

fn atom(target: Target, property: &str, conditions: Vec<Condition>, css: &str, deps: Vec<Dep>) -> Atom {
    let names = Names::default();
    let op = Op::Set(
        EntryKey::new(target, Property::longhand(property), ConditionSet::new(conditions)),
        AtomValue { css: css.into(), deps, longhands: 1 },
    );
    let Op::Set(key, value) = op.clone() else { unreachable!() };
    Atom { class: names.class(&op), key, value }
}

fn cond(key: &str) -> Vec<Condition> {
    parse_condition_key(key).unwrap()
}

fn sample() -> (Vec<Atom>, Vec<Dep>) {
    let ring = Arc::new(TokenDef {
        variable: "--kvRing".into(),
        value: TokenValue::Plain("oklch(0.7 0 0)".into()),
        identity: "theme.ring".into(),
        deps: vec![],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let blend = Arc::new(TokenDef {
        variable: "--kvBlend".into(),
        value: TokenValue::Modes { light: "darken".into(), dark: "lighten".into() },
        identity: "surface.blend".into(),
        deps: vec![Dep::Token(ring.clone())],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let spin = Arc::new(KeyframesDef {
        name: "kfSpin".into(),
        frames: vec![("to".into(), vec![("transform".into(), "rotate(360deg)".into())])],
        deps: vec![],
    });
    let theme = Arc::new(ThemeDef {
        class: "ktBrand".into(),
        declarations: vec![
            ("--kvRing".into(), TokenValue::Plain("orange".into())),
            ("--kvBlend".into(), TokenValue::Modes { light: "multiply".into(), dark: "screen".into() }),
        ],
        deps: vec![Dep::Token(ring.clone())],
    });
    let plain_theme = Arc::new(ThemeDef {
        class: "ktPlain".into(),
        declarations: vec![("--kvRing".into(), TokenValue::Plain("red".into()))],
        deps: vec![],
    });
    let within =
        Condition::Relation { marker: "krField".into(), kind: RelationKind::Within, state: "[data-disabled]".into() };
    let after = Condition::Relation { marker: "krPeer".into(), kind: RelationKind::After, state: ":checked".into() };
    let before = Condition::Relation { marker: "krPeer".into(), kind: RelationKind::Before, state: String::new() };
    let atoms = vec![
        atom(Target::Element, "color", cond(":hover"), "var(--kvRing)", vec![Dep::Token(ring.clone())]),
        atom(Target::Element, "color", vec![], "black", vec![]),
        atom(Target::Element, "mix-blend-mode", vec![], "var(--kvBlend)", vec![Dep::Token(blend.clone())]),
        atom(
            Target::Element,
            "animation-name",
            vec![],
            "kfSpin",
            vec![Dep::Keyframes(spin.clone()), Dep::Keyframes(spin)],
        ),
        atom(Target::Element, "display", cond("@media (width >= 48rem)"), "block", vec![]),
        atom(Target::Element, "padding-top", cond("@media (width >= 48rem)"), "1rem", vec![]),
        atom(
            Target::Element,
            "padding-top",
            [
                cond("@supports (display: grid)"),
                cond("@media (width >= 64rem)"),
                cond("@container card (min-width: 20rem)"),
            ]
            .concat(),
            "2rem",
            vec![],
        ),
        atom(Target::Element, "opacity", vec![within], "0.5", vec![]),
        atom(Target::Element, "display", [vec![after], cond("[data-x]:focus")].concat(), "block", vec![]),
        atom(Target::Element, "display", vec![before], "none", vec![]),
        atom(Target::PseudoElement("::after".into()), "content", cond("[data-swipe=\"up\"]"), "''", vec![]),
        atom(
            Target::Contextual { child: false, selector: "svg".into(), pseudo_element: None },
            "width",
            vec![],
            "1rem",
            vec![],
        ),
        atom(
            Target::Contextual {
                child: true,
                selector: "[data-slot=\"icon\"]".into(),
                pseudo_element: Some("::before".into()),
            },
            "width",
            cond(":hover"),
            "2rem",
            vec![],
        ),
    ];
    let mut duplicated = atoms.clone();
    duplicated.push(atoms[1].clone());
    (duplicated, vec![Dep::Theme(theme), Dep::Theme(plain_theme.clone()), Dep::Theme(plain_theme)])
}

#[test]
fn pretty_stylesheet() {
    let (atoms, markers) = sample();
    let output = emit(
        &atoms,
        &markers,
        &EmitOptions {
            layers_before: vec!["reset".into(), "base".into()],
            prefix: "k".into(),
            ..EmitOptions::default()
        },
    );
    assert!(!output.lowered);
    insta::assert_snapshot!("pretty", output.css);
}

#[test]
fn minified_stylesheet() {
    let (atoms, markers) = sample();
    let output = emit(
        &atoms,
        &markers,
        &EmitOptions {
            layers_after: vec!["overrides".into()],
            minify: true,
            prefix: "k".into(),
            ..EmitOptions::default()
        },
    );
    insta::assert_snapshot!("minified", output.css);
}

#[test]
fn empty_stylesheet_has_only_the_layer_plan() {
    let output = emit(&[], &[], &EmitOptions { minify: true, ..EmitOptions::default() });
    assert_eq!(output.css, "@layer kirana;@layer kirana.tokens,kirana.themes,kirana.contextual,kirana.atoms;");
}

#[test]
fn only_keyframes_or_only_tokens() {
    let spin = Arc::new(KeyframesDef { name: "kfA".into(), frames: vec![], deps: vec![] });
    let with_frames = vec![atom(Target::Element, "animation-name", vec![], "kfA", vec![Dep::Keyframes(spin)])];
    let css = emit(&with_frames, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.contains("@layer kirana.tokens{@keyframes kfA{}}"), "{css}");
    let token = Arc::new(TokenDef {
        variable: "--kvA".into(),
        value: TokenValue::Plain("1".into()),
        identity: "a".into(),
        deps: vec![],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let with_token = vec![atom(Target::Element, "opacity", vec![], "var(--kvA)", vec![Dep::Token(token)])];
    let css = emit(&with_token, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.contains("@layer kirana.tokens{:root{--kvA:1}}"), "{css}");
}

#[test]
fn registered_tokens_are_properties_not_root_declarations() {
    let token = Arc::new(TokenDef {
        variable: "--kvA".into(),
        value: TokenValue::Plain("0px".into()),
        identity: "a".into(),
        deps: vec![],
        registration: Some(Registration { syntax: "<length-percentage>".into(), inherits: false }),
        runtime: false,
        when: Vec::new(),
    });
    let atoms = vec![atom(Target::Element, "width", vec![], "var(--kvA)", vec![Dep::Token(token)])];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.contains(r#"@property --kvA{syntax:"<length-percentage>";inherits:false;initial-value:0px}"#), "{css}");
    assert!(!css.contains("kirana.tokens{"), "{css}");
}

/// The universal syntax, inherited, with no initial value is an unregistered custom property: it
/// gets no rule, and no `:root` declaration either, so it still starts unset. Changing any one of
/// the three registers something.
#[test]
fn a_registration_that_changes_nothing_is_left_out() {
    let token = |variable: &str, syntax: &str, inherits: bool, initial: &str| {
        Dep::Token(Arc::new(TokenDef {
            variable: variable.into(),
            value: TokenValue::Plain(initial.into()),
            identity: variable.into(),
            deps: vec![],
            registration: Some(Registration { syntax: syntax.into(), inherits }),
            runtime: false,
            when: Vec::new(),
        }))
    };
    let deps = vec![
        token("--kvA", "*", true, ""),
        token("--kvB", "*", false, ""),
        token("--kvC", "*", true, "0px"),
        token("--kvD", "<length>", true, "0px"),
    ];
    let atoms = vec![atom(Target::Element, "margin", vec![], "var(--kvA,) var(--kvB,) var(--kvC) var(--kvD)", deps)];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(!css.contains("@property --kvA"), "{css}");
    assert!(!css.contains("--kvA:"), "{css}");
    assert!(css.contains(r#"@property --kvB{syntax:"*";inherits:false}"#), "{css}");
    assert!(css.contains(r#"@property --kvC{syntax:"*";inherits:true;initial-value:0px}"#), "{css}");
    assert!(css.contains(r#"@property --kvD{syntax:"<length>";inherits:true;initial-value:0px}"#), "{css}");
    assert!(!css.contains("kirana.tokens{"), "{css}");
}

#[test]
fn last_atom_inside_an_at_rule_and_nested_keyframe_deps() {
    let token = Arc::new(TokenDef {
        variable: "--kvA".into(),
        value: TokenValue::Plain("1".into()),
        identity: "a".into(),
        deps: vec![],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let frames = Arc::new(KeyframesDef {
        name: "kfA".into(),
        frames: vec![("50%".into(), vec![("opacity".into(), "var(--kvA)".into())])],
        deps: vec![Dep::Token(token)],
    });
    let atoms = vec![atom(Target::Element, "animation-name", cond("@media (x)"), "kfA", vec![Dep::Keyframes(frames)])];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.ends_with("@layer kirana.atoms{@media (x){.k3O-Lugw_TVCD{animation-name:kfA}}}"), "{css}");
    assert!(css.contains(":root{--kvA:1}"), "{css}");
}

/// Text Lightning CSS cannot parse comes back as it went in, rather than ending the build.
#[test]
fn lowering_that_fails_leaves_the_stylesheet_alone() {
    let targets =
        Targets { browsers: Some(Browsers { safari: Some(15 << 16), ..Browsers::default() }), ..Targets::default() };
    let output = lower("!!!".to_owned(), targets, true);
    assert_eq!(output, EmitOutput { css: "!!!".to_owned(), lowered: false, pruned: vec![], written: vec![] });
}

#[test]
fn lowering_runs_only_when_asked() {
    let atoms = vec![atom(Target::Element, "color", vec![], "light-dark(white, black)", vec![])];
    let targets =
        Targets { browsers: Some(Browsers { safari: Some(15 << 16), ..Browsers::default() }), ..Targets::default() };
    let output = emit(&atoms, &[], &EmitOptions { minify: true, lower_for: Some(targets), ..EmitOptions::default() });
    assert!(output.lowered);
    assert!(!output.css.contains("light-dark("), "{}", output.css);
}

#[test]
fn selectors_and_at_rules() {
    let (atoms, _) = sample();
    let contextual =
        atoms.iter().find(|atom| matches!(&atom.key.target, Target::Contextual { child: true, .. })).unwrap();
    assert!(selector(contextual).ends_with(":where(:hover) > :where([data-slot=\"icon\"])::before"));
    // The compound rides the first relation of the set only.
    let within = Condition::Relation { marker: "krA".into(), kind: RelationKind::Within, state: String::new() };
    let parent = Condition::Relation { marker: "krB".into(), kind: RelationKind::Parent, state: ":hover".into() };
    let both = atom(Target::Element, "color", vec![Condition::Pseudo(":focus".into()), within, parent], "red", vec![]);
    assert!(selector(&both).ends_with(":where(.krB:hover > *:focus):where(.krA *)"), "{}", selector(&both));
    assert_eq!(
        at_rules(&atoms[6]),
        ["@supports (display: grid)", "@media (width >= 64rem)", "@container card (width >= 20rem)"]
    );
}

#[test]
fn the_minified_stylesheet_folds_a_calc_of_numbers_and_the_readable_one_keeps_it() {
    let atoms = vec![
        atom(Target::Element, "margin-inline-start", vec![], "calc(0.5rem * -1)", vec![]),
        atom(Target::Element, "padding-top", vec![], "calc(0.5rem * -1)", vec![]),
        atom(Target::Element, "inset-block-start", vec![], "calc(calc(4rem + 0rem) + 1rem)", vec![]),
    ];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.contains("{margin-inline-start:-.5rem}"), "{css}");
    // A negative padding would be invalid where the `calc()` is clamped to zero.
    assert!(css.contains("{padding-top:calc(.5rem*-1)}"), "{css}");
    assert!(css.contains("{inset-block-start:5rem}"), "{css}");
    let readable = emit(&atoms, &[], &EmitOptions::default()).css;
    assert!(readable.contains("margin-inline-start: calc(0.5rem * -1);"), "{readable}");
}

#[test]
fn minification_keeps_meaning() {
    use kirana_emit::minify::{Kind, compact};
    assert_eq!(compact("oklch(0.5 0.2 30 / 0.5)", Kind::Value), "oklch(.5 .2 30/.5)");
    assert_eq!(compact("calc(1rem * -0.25)", Kind::Value), "calc(1rem*-.25)");
    assert_eq!(compact("calc(100% - 1rem)", Kind::Value), "calc(100% - 1rem)");
    assert_eq!(
        compact("color-mix(in oklab, var(--a) 30%, transparent)", Kind::Value),
        "color-mix(in oklab,var(--a) 30%,transparent)"
    );
    assert_eq!(compact("var(--a) var(--b)", Kind::Value), "var(--a) var(--b)");
    assert_eq!(compact("10.5px 1.05 a0.5", Kind::Value), "10.5px 1.05 a0.5");
    assert_eq!(compact("\"Inter  Variable\", sans-serif", Kind::Value), "\"Inter  Variable\",sans-serif");
    assert_eq!(compact("url(a , b.png) , x", Kind::Value), "url(a , b.png),x");
    assert_eq!(
        compact(".k:where([data-state=\"open\"][data-x=\"1a\"][aria-label=\"a b\"]) > :where(svg)", Kind::Selector),
        ".k:where([data-state=open][data-x=\"1a\"][aria-label=\"a b\"])>:where(svg)"
    );
    assert_eq!(compact(".k:where(.krA:hover *)", Kind::Selector), ".k:where(.krA:hover *)");
    assert_eq!(
        compact(".k:where(:has(~ .krA)):where(:nth-child(2n + 1))", Kind::Selector),
        ".k:where(:has(~.krA)):where(:nth-child(2n+1))"
    );
    assert_eq!(compact(".k:where([title=\"0.5\"])", Kind::Selector), ".k:where([title=\"0.5\"])");
    assert_eq!(
        compact("@media (min-width: 40rem) and (max-width: 63.999rem)", Kind::AtRule),
        "@media (width>=40rem) and (width<=63.999rem)"
    );
    assert_eq!(compact("@container card (width >= 28rem)", Kind::AtRule), "@container card (width>=28rem)");
    assert_eq!(compact("@media (prefers-color-scheme: dark)", Kind::AtRule), "@media (prefers-color-scheme:dark)");
    assert_eq!(compact("'unterminated", Kind::Value), "'unterminated");
    assert_eq!(compact("url(open", Kind::Value), "url(open");
}

/// What a string, an unquoted `url()` and an escape hold is not CSS, so no rule applies to it.
#[test]
fn minification_keeps_quoted_text() {
    use kirana_emit::minify::{Kind, compact};
    assert_eq!(compact(r#""a \"b , c\" 0.5" , 0.5px"#, Kind::Value), r#""a \"b , c\" 0.5",.5px"#);
    assert_eq!(compact(r"'it\'s , 0.5' , a", Kind::Value), r"'it\'s , 0.5',a");
    assert_eq!(
        compact(r#".k:where([title="a \" > \" b"] > [title="a"])"#, Kind::Selector),
        r#".k:where([title="a \" > \" b"]>[title=a])"#
    );
    assert_eq!(compact(r".a\, .b , .c", Kind::Selector), r".a\, .b,.c");
    assert_eq!(
        compact("@supports (content: \"(min-width: 3px) , 0.5\") and (width: 0.5px)", Kind::AtRule),
        "@supports (content:\"(min-width: 3px) , 0.5\") and (width:.5px)"
    );
    assert_eq!(compact("é , é", Kind::Value), "é,é");
    assert_eq!(compact("=\"", Kind::Selector), "=\"");
}

/// A declaration written once, for every rule that carries it.
#[test]
fn rules_that_repeat_a_declaration_share_it() {
    let repeated = vec![
        atom(Target::Element, "display", vec![], "block", vec![]),
        atom(Target::Element, "display", cond(":hover"), "block", vec![]),
        atom(Target::Element, "display", cond(":focus"), "block", vec![]),
    ];
    let css = emit(&repeated, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(
        css.contains(".k5P_u3uh,.k5P-KFHz_u3uh:where(:hover),.k5P-Ikox_u3uh:where(:focus){display:block}"),
        "{css}"
    );
}

/// The atoms of one conflict key never meet on an element, so they are written by value, which puts
/// like declarations side by side (D-087).
#[test]
fn the_atoms_of_one_key_are_written_by_value() {
    let values = ["red", "blue", "green", "rebeccapurple"];
    let atoms: Vec<Atom> = values.iter().map(|value| atom(Target::Element, "color", vec![], value, vec![])).collect();
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    let written: Vec<usize> = ["color:blue", "color:green", "color:rebeccapurple", "color:red"]
        .iter()
        .map(|declaration| css.find(declaration).unwrap_or_else(|| panic!("{declaration} in {css}")))
        .collect();
    assert!(written.is_sorted(), "{css}");
}

/// A rule only moves past declarations that cannot compete with it.
#[test]
fn a_competing_declaration_blocks_the_merge() {
    // `display:block`, then `display:flex`, then `display:block` again: merging the first and the
    // last would move `display:flex` after both, and the wrong one would win.
    let competing = vec![
        atom(Target::Element, "display", vec![], "block", vec![]),
        atom(Target::Element, "display", cond(":hover"), "flex", vec![]),
        atom(Target::Element, "display", cond(":focus"), "block", vec![]),
    ];
    let css = emit(&competing, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert_eq!(css.matches("display:block").count(), 2, "{css}");

    // A logical longhand competes with its physical counterpart, though the names differ.
    let axes = vec![
        atom(Target::Element, "margin-inline-start", vec![], "0px", vec![]),
        atom(Target::Element, "margin-left", cond(":hover"), "1px", vec![]),
        atom(Target::Element, "margin-inline-start", cond(":focus"), "0px", vec![]),
    ];
    let css = emit(&axes, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert_eq!(css.matches("margin-inline-start:0px").count(), 2, "{css}");

    // A shorthand covers longhands this pass does not enumerate, so nothing crosses it.
    let names = Names::default();
    let shorthand = Op::Set(
        EntryKey::new(Target::Element, Property::shorthand("border"), ConditionSet::new(cond(":hover"))),
        AtomValue { css: "1px solid red".into(), deps: vec![], longhands: 12 },
    );
    let Op::Set(key, value) = shorthand.clone() else { unreachable!() };
    let across = vec![
        atom(Target::Element, "border-top-width", vec![], "2px", vec![]),
        Atom { class: names.class(&shorthand), key, value },
        atom(Target::Element, "border-top-width", cond(":hover"), "2px", vec![]),
    ];
    let css = emit(&across, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert_eq!(css.matches("border-top-width:2px").count(), 2, "{css}");
}

/// A `firstThatWorks` run is one atom written as one declaration per member, the preferred last.
#[test]
fn fallback_runs_write_the_preferred_value_last() {
    let run = format!("100dvh{FALLBACK_SEPARATOR}100vh");
    let atoms = vec![atom(Target::Element, "min-height", vec![], &run, vec![])];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.ends_with("{min-height:100vh;min-height:100dvh}}"), "{css}");
    assert_eq!(fallback_values(&run).collect::<Vec<_>>(), ["100dvh", "100vh"]);
    assert_eq!(atom_rule(&atoms[0], false).matches("min-height").count(), 2);
}

/// Lowering for old targets keeps both members: each is a value some browser needs.
#[test]
fn lowering_keeps_fallback_runs() {
    let run = format!("100dvh{FALLBACK_SEPARATOR}100vh");
    let atoms = vec![atom(Target::Element, "min-height", vec![], &run, vec![])];
    let targets =
        Targets { browsers: Some(Browsers { safari: Some(15 << 16), ..Browsers::default() }), ..Targets::default() };
    let output = emit(&atoms, &[], &EmitOptions { minify: true, lower_for: Some(targets), ..EmitOptions::default() });
    assert!(output.css.contains("min-height:100vh;min-height:100dvh"), "{}", output.css);
}

#[test]
fn position_try_and_view_transition_definitions() {
    let token = Arc::new(TokenDef {
        variable: "--kvGap".into(),
        value: TokenValue::Plain("4px".into()),
        identity: "space.gap".into(),
        deps: vec![],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let below = Arc::new(PositionTryDef {
        name: "--kpBelo".into(),
        declarations: vec![("position-area".into(), "bottom".into()), ("margin-top".into(), "var(--kvGap)".into())],
        deps: vec![Dep::Token(token)],
    });
    let fade = Arc::new(KeyframesDef { name: "kfFade".into(), frames: vec![], deps: vec![] });
    let slide = Arc::new(ViewTransitionDef {
        class: "kwSlid".into(),
        parts: vec![
            (TransitionPart::Old, vec![(vec![], vec![("animation-name".into(), "kfFade".into())])]),
            (
                TransitionPart::New,
                vec![(
                    vec!["@supports (x: y)".into(), "@media (prefers-reduced-motion: reduce)".into()],
                    vec![("animation-duration".into(), "0s".into())],
                )],
            ),
        ],
        deps: vec![Dep::Keyframes(fade)],
    });
    let atoms = vec![atom(
        Target::Element,
        "position-try-fallbacks",
        vec![],
        "--kpBelo",
        vec![Dep::PositionTry(below.clone())],
    )];
    let markers = [Dep::ViewTransition(slide.clone()), Dep::ViewTransition(slide), Dep::PositionTry(below)];
    let css = emit(&atoms, &markers, &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(
        css.contains(
            "@layer kirana.tokens{:root{--kvGap:4px}@keyframes kfFade{}@position-try --kpBelo{position-area:bottom;margin-top:var(--kvGap)}"
        ),
        "{css}"
    );
    assert!(
        css.contains(
            ".kwSlid{view-transition-class:kwSlid}::view-transition-old(*.kwSlid){animation-name:kfFade}@supports (x:y){@media (prefers-reduced-motion:reduce){::view-transition-new(*.kwSlid){animation-duration:0s}}}}"
        ),
        "{css}"
    );
    let only_transition = Arc::new(ViewTransitionDef { class: "kwNone".into(), parts: vec![], deps: vec![] });
    let css =
        emit(&[], &[Dep::ViewTransition(only_transition)], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.ends_with("@layer kirana.tokens{.kwNone{view-transition-class:kwNone}}"), "{css}");
    let only_fallback = Arc::new(PositionTryDef { name: "--kpNone".into(), declarations: vec![], deps: vec![] });
    let css =
        emit(&[], &[Dep::PositionTry(only_fallback)], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    assert!(css.ends_with("@layer kirana.tokens{@position-try --kpNone{}}"), "{css}");
}

#[test]
fn transition_parts_name_their_pseudo_elements() {
    let keys: Vec<_> = TransitionPart::ALL.iter().map(|part| (part.key(), part.pseudo_element())).collect();
    assert_eq!(
        keys,
        [
            ("group", "::view-transition-group"),
            ("imagePair", "::view-transition-image-pair"),
            ("old", "::view-transition-old"),
            ("new", "::view-transition-new"),
        ]
    );
}

/// D-086: a token only code names is written when the bundle names it or it is a runtime token;
/// one a rule reads always is, and so is one a kept token reads.
#[test]
fn a_token_only_code_names_needs_the_bundle_to_name_it() {
    let token = |name: &str, value: &str, runtime: bool, deps: Vec<Dep>| {
        Arc::new(TokenDef {
            variable: name.into(),
            value: TokenValue::Plain(value.into()),
            identity: name.into(),
            deps,
            registration: None,
            runtime,
            when: Vec::new(),
        })
    };
    let read = token("--kvRead", "1px", false, vec![]);
    let base = token("--kvBase", "2px", false, vec![]);
    let alias = token("--kvAlias", "var(--kvBase)", false, vec![Dep::Token(base.clone())]);
    let named = token("--kvNamed", "3px", false, vec![]);
    let gone = token("--kvGone", "4px", false, vec![]);
    let runtime = token("--kvRun", "5px", true, vec![]);
    let atoms = vec![atom(Target::Element, "gap", vec![], "var(--kvRead)", vec![Dep::Token(read.clone())])];
    let marker = [&read, &base, &alias, &named, &gone, &runtime].map(|token| Dep::Token((*token).clone()));
    let write = |named: Option<&[&str]>| {
        emit(
            &atoms,
            &marker,
            &EmitOptions {
                minify: true,
                named: named.map(|names| names.iter().map(|name| (*name).to_owned()).collect()),
                ..EmitOptions::default()
            },
        )
    };

    // No bundle known: every token is written.
    let all = write(None);
    for name in ["--kvRead", "--kvBase", "--kvAlias", "--kvNamed", "--kvGone", "--kvRun"] {
        assert!(all.css.contains(&format!("{name}:")), "{name} in {}", all.css);
    }
    assert!(all.pruned.is_empty());

    // The bundle names the alias and one token: the alias brings the token it reads.
    let finished = write(Some(&["--kvAlias", "--kvNamed"]));
    for name in ["--kvRead", "--kvAlias", "--kvBase", "--kvNamed", "--kvRun"] {
        assert!(finished.css.contains(&format!("{name}:")), "{name} in {}", finished.css);
    }
    assert!(!finished.css.contains("--kvGone"), "{}", finished.css);
    assert_eq!(finished.pruned, [("--kvGone".to_owned(), "--kvGone".to_owned())]);

    // Named by nothing: only what rules read, and the runtime token.
    let bare = write(Some(&[]));
    assert!(bare.css.contains("--kvRead:") && bare.css.contains("--kvRun:"), "{}", bare.css);
    let left: Vec<&str> = bare.pruned.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(left, ["--kvAlias", "--kvBase", "--kvGone", "--kvNamed"]);
}

/// D-094: keyframes only code names (a library's exported animations) are written when the bundle
/// names them; ones a rule reads always are, and so are ones a kept view transition reads.
#[test]
fn keyframes_only_code_names_need_the_bundle_to_name_them() {
    let frames = |name: &str| {
        Arc::new(KeyframesDef {
            name: name.into(),
            frames: vec![("to".into(), vec![("opacity".into(), "0".into())])],
            deps: vec![],
        })
    };
    let read = frames("kfRead");
    let named = frames("kfNamed");
    let gone = frames("kfGone");
    let carried = frames("kfCarry");
    let transition = Arc::new(ViewTransitionDef {
        class: "kwSlide".into(),
        parts: vec![],
        deps: vec![Dep::Keyframes(carried.clone())],
    });
    let atoms = vec![atom(Target::Element, "animation-name", vec![], "kfRead", vec![Dep::Keyframes(read.clone())])];
    // The keyframes the transition carries come first, as left out, then the transition keeps them.
    let marker = [
        Dep::Keyframes(read.clone()),
        Dep::Keyframes(carried.clone()),
        Dep::Keyframes(named.clone()),
        Dep::Keyframes(gone.clone()),
        Dep::ViewTransition(transition),
    ];
    let write = |names: Option<&[&str]>| {
        emit(
            &atoms,
            &marker,
            &EmitOptions {
                minify: true,
                named: names.map(|names| names.iter().map(|name| (*name).to_owned()).collect()),
                ..EmitOptions::default()
            },
        )
    };

    // No bundle known: every keyframes rule is written.
    let all = write(None);
    for name in ["kfRead", "kfCarry", "kfNamed", "kfGone"] {
        assert!(all.css.contains(&format!("@keyframes {name}")), "{name} in {}", all.css);
    }
    assert!(all.pruned.is_empty());

    // The bundle names one: the rule's, the transition's and the named one stay.
    let finished = write(Some(&["kfNamed"]));
    for name in ["kfRead", "kfCarry", "kfNamed"] {
        assert!(finished.css.contains(&format!("@keyframes {name}")), "{name} in {}", finished.css);
    }
    assert!(!finished.css.contains("kfGone"), "{}", finished.css);
    assert_eq!(finished.pruned, [("kfGone".to_owned(), "@keyframes kfGone".to_owned())]);
}

#[test]
fn a_theme_or_a_keyed_token_declares_its_readers_again() {
    // `--kvMix` reads `--kvBase`, `--kvEdge` reads `--kvMix`; `--kvLone` reads no token.
    let token = |variable: &str, value: TokenValue, deps: Vec<Dep>| {
        Arc::new(TokenDef {
            variable: variable.into(),
            value,
            identity: variable.into(),
            deps,
            registration: None,
            runtime: false,
            when: Vec::new(),
        })
    };
    let base = token("--kvBase", TokenValue::Plain("black".into()), vec![]);
    let mix = token(
        "--kvMix",
        TokenValue::Plain("color-mix(in oklab, var(--kvBase) 80%, transparent)".into()),
        vec![Dep::Token(base.clone())],
    );
    let edge = token(
        "--kvEdge",
        TokenValue::Modes { light: "0 0 0 1px var(--kvMix)".into(), dark: "0 0 0 2px var(--kvMix)".into() },
        vec![Dep::Token(mix.clone())],
    );
    // Reads a keyframes rule, not a token: no reader edge.
    let spin = Arc::new(KeyframesDef { name: "kfLone".into(), frames: vec![], deps: vec![] });
    let lone = token("--kvLone", TokenValue::Plain("kfLone 1s".into()), vec![Dep::Keyframes(spin)]);
    let theme = |class: &str, declarations: Vec<(&str, &str)>| {
        Dep::Theme(Arc::new(ThemeDef {
            class: class.into(),
            declarations: declarations
                .into_iter()
                .map(|(name, value)| (name.to_owned(), TokenValue::Plain(value.to_owned())))
                .collect(),
            deps: vec![],
        }))
    };
    let atoms = vec![
        atom(Target::Element, "box-shadow", vec![], "var(--kvEdge)", vec![Dep::Token(edge)]),
        atom(Target::Element, "animation", vec![], "var(--kvLone)", vec![Dep::Token(lone)]),
        atom(Target::Element, "--kvBase", cond("@media (width >= 40rem)"), "red", vec![]),
        atom(Target::Element, "--kvLone", vec![], "none", vec![]),
    ];
    let markers = vec![
        theme("ktA", vec![("--kvBase", "blue")]),
        // States the reader as well: that value is kept, and only what reads it is derived.
        theme("ktB", vec![("--kvBase", "blue"), ("--kvMix", "red")]),
        theme("ktC", vec![("--kvLone", "3px")]),
    ];
    let css = emit(&atoms, &markers, &EmitOptions { minify: true, prefix: "k".into(), ..EmitOptions::default() }).css;
    let themes =
        &css[css.find("@layer kirana.themes{").expect("a themes layer")..css.find("@layer kirana.atoms").unwrap()];
    let mix_again = "--kvMix:color-mix(in oklab,var(--kvBase) 80%,transparent)";
    // The keyed atom's readers, on its own box under its own media query, first.
    assert!(themes.starts_with("@layer kirana.themes{@media (width>=40rem){.k"), "{themes}");
    assert!(themes.contains(&format!("--kvEdge:0 0 0 1px var(--kvMix);{mix_again}}}")), "{themes}");
    assert!(themes.contains(":where(.km-dark) .k"), "the keyed rule's markers weigh nothing: {themes}");
    // Two steps from the theme, the pair per mode.
    assert!(themes.contains(&format!(".ktA{{--kvEdge:0 0 0 1px var(--kvMix);{mix_again}}}")), "{themes}");
    assert!(themes.contains(":where(.km-dark) .ktA,:where(.km-dark).ktA{--kvEdge:0 0 0 2px var(--kvMix)}"), "{themes}");
    // A stated reader is not derived, and every stated value comes after every derived one.
    assert!(themes.contains(".ktB{--kvEdge:0 0 0 1px var(--kvMix)}"), "{themes}");
    let last_derived = themes.rfind(&mix_again).unwrap();
    assert!(themes.find(".ktB{--kvBase:blue;--kvMix:red}").unwrap() > last_derived, "{themes}");
    // A token nothing reads, themed or keyed, adds nothing.
    assert!(!themes.contains(".ktC{--kvEdge"), "{themes}");
    assert_eq!(themes.matches("--kvLone").count(), 1, "{themes}");
}

/// A token declared again, by a theme or a keyed atom, keeps the values `when` gives it: each is
/// stated again under its condition, after every value as declared and before any a theme states.
#[test]
fn a_token_declared_again_keeps_its_values_under_a_condition() {
    let when =
        |order: u32, key: &str, value: TokenValue| TokenWhen { order, conditions: ConditionSet::new(cond(key)), value };
    let token = |variable: &str, value: &str, deps: Vec<Dep>, when: Vec<TokenWhen>| {
        Arc::new(TokenDef {
            variable: variable.into(),
            value: TokenValue::Plain(value.into()),
            identity: variable.into(),
            deps,
            registration: None,
            runtime: false,
            when,
        })
    };
    let plain = |text: &str| TokenValue::Plain(text.into());
    let sans = token("--kvSans", "Geist", vec![], vec![]);
    let serif = token("--kvSerif", "Georgia", vec![], vec![]);
    // Reads `sans`, and `serif` under the first condition; a pair under the second, a single value
    // under the third, written after it.
    let head = token(
        "--kvHead",
        "var(--kvSans)",
        vec![Dep::Token(sans.clone()), Dep::Token(serif.clone())],
        vec![
            when(0, "[data-head]", plain("var(--kvSerif)")),
            when(1, "@media (width >= 40rem)", TokenValue::Modes { light: "1px".into(), dark: "2px".into() }),
            when(2, ":lang(ar)", plain("3px")),
        ],
    );
    // Reads no token: never declared again, whatever its conditions.
    let lone = token("--kvLone", "0", vec![], vec![when(0, "[data-head]", plain("1"))]);
    let theme = |class: &str, name: &str, value: &str| {
        Dep::Theme(Arc::new(ThemeDef {
            class: class.into(),
            declarations: vec![(name.to_owned(), plain(value))],
            deps: vec![],
        }))
    };
    let atoms = vec![
        atom(Target::Element, "font-family", vec![], "var(--kvHead)", vec![Dep::Token(head)]),
        atom(Target::Element, "order", vec![], "var(--kvLone)", vec![Dep::Token(lone)]),
        atom(Target::Element, "--kvSerif", cond("@media print"), "Lora", vec![]),
    ];
    let markers = vec![theme("ktA", "--kvSans", "Inter"), theme("ktB", "--kvHead", "Lora")];
    let css = emit(&atoms, &markers, &EmitOptions { minify: true, prefix: "k".into(), ..EmitOptions::default() }).css;
    let (tokens, rest) = css.split_at(css.find("@layer kirana.themes{").expect("a themes layer"));
    let themes = &rest[..rest.find("@layer kirana.atoms").unwrap()];

    // In `kirana.tokens`, a marker states a condition's value on the root or anywhere below it: the
    // pair's, and the single value of a token that is a pair elsewhere. Both after what a theme
    // around the marker hands on, since `ktB` states the token.
    assert!(tokens.contains(":root:where([data-head]){--kvLone:1;--kvHead:var(--kvSerif)}"), "{tokens}");
    assert!(tokens.contains("@media (width>=40rem){:root{--kvHead:1px}"), "{tokens}");
    assert!(tokens.contains(".km-dark{--kvHead:var(--kvHead_d,2px)}}"), "{tokens}");
    assert!(
        tokens.contains(":root:where(:lang(ar)){--kvHead:3px}.km-light:where(:root:lang(ar),:root:lang(ar) *){--kvHead:var(--kvHead_l,3px)}.km-dark:where(:root:lang(ar),:root:lang(ar) *){--kvHead:var(--kvHead_d,3px)}"),
        "{tokens}"
    );
    // A token that is never a pair has no marker to answer.
    assert!(
        tokens.contains(".km-dark:where(:root[data-head],:root[data-head] *){--kvHead:var(--kvHead_d,var(--kvSerif))}"),
        "{tokens}"
    );

    // In `kirana.themes`: as declared, by the keyed atom and by the theme, then each condition in
    // its order for both, then what the themes state.
    let order = [
        "@media print{.k",
        ".ktA{--kvHead:var(--kvSans);--kvHead_l:initial;--kvHead_d:initial}",
        "@media print{:where(:root[data-head]) .k",
        ":where(:root[data-head]) .ktA,:where(:root[data-head]).ktA{--kvHead:var(--kvSerif)}",
        "@media (width>=40rem){@media print{.k",
        "@media (width>=40rem){.ktA{--kvHead:1px}@media (prefers-color-scheme:dark){.ktA{--kvHead:2px}}:where(.km-light) .ktA,:where(.km-light).ktA{--kvHead:1px}:where(.km-dark) .ktA,:where(.km-dark).ktA{--kvHead:2px}}",
        "@media print{:where(:root:lang(ar)) .k",
        ":where(:root:lang(ar)) .ktA,:where(:root:lang(ar)).ktA{--kvHead:3px}",
        ".ktA{--kvSans:Inter}",
        ".ktB{--kvHead:Lora;--kvHead_l:Lora;--kvHead_d:Lora}",
    ];
    let mut from = 0;
    for part in order {
        let at = themes[from..].find(part).unwrap_or_else(|| panic!("`{part}` after {from} in {themes}"));
        from += at + part.len();
    }
    // A token that reads none is not declared again, and neither is one the theme states.
    assert!(!themes.contains("--kvLone"), "{themes}");
    assert!(!themes.contains(".ktB{--kvHead:var"), "{themes}");
    assert!(!themes.contains(").ktB{"), "{themes}");
}

/// A compound that is exactly one `:is()` is written as the `:where()` of its list, which matches the
/// same elements with the same zero specificity; anything else keeps the `:is()`.
#[test]
fn a_compound_of_one_is_list_drops_the_is() {
    let compound = |text: &str| {
        let written = selector(&atom(Target::Element, "color", vec![Condition::Pseudo(text.into())], "red", vec![]));
        written[written.find(":where(").expect("a compound")..].to_owned()
    };
    // Unwrapped: the parenthesis `:is(` opens closes at the end.
    assert_eq!(compound(":is([aria-expanded=true] *)"), ":where([aria-expanded=true] *)");
    assert_eq!(compound(":is([data-a],[data-b=\"\"])"), ":where([data-a],[data-b=\"\"])");
    assert_eq!(compound(":is(:has(> [data-x]), :not(:has(*)))"), ":where(:has(> [data-x]), :not(:has(*)))");
    // A parenthesis in a string, of either quote, or escaped, closes nothing.
    assert_eq!(compound(":is([title=\")\"] *)"), ":where([title=\")\"] *)");
    assert_eq!(compound(":is([title='(\"'] *)"), ":where([title='(\"'] *)");
    assert_eq!(compound(":is(.a\\)b)"), ":where(.a\\)b)");
    // Kept: the `:is()` closes before the end, never closes, or is not first.
    assert_eq!(compound(":is(a):hover"), ":where(:is(a):hover)");
    assert_eq!(compound(":is(a):is(b)"), ":where(:is(a):is(b))");
    assert_eq!(compound(":is(a"), ":where(:is(a)");
    assert_eq!(compound(":is(a\\"), ":where(:is(a\\)");
    assert_eq!(compound(":hover:is(a)"), ":where(:hover:is(a))");
    // A compound that rides a relation is left as it is.
    let within = Condition::Relation { marker: "krA".into(), kind: RelationKind::Within, state: String::new() };
    let related = atom(Target::Element, "color", vec![Condition::Pseudo(":is(a *)".into()), within], "red", vec![]);
    assert!(selector(&related).ends_with(":where(.krA *:is(a *))"), "{}", selector(&related));
}

fn plain_token(variable: &str, value: TokenValue, deps: Vec<Dep>) -> Arc<TokenDef> {
    Arc::new(TokenDef {
        variable: variable.into(),
        value,
        identity: variable.into(),
        deps,
        registration: None,
        runtime: false,
        when: Vec::new(),
    })
}

/// `:root` writes its declarations in the order of their values, each rule of a mode pair in the
/// order of its own values, the name breaking ties: like values side by side compress better.
#[test]
fn root_declarations_go_in_the_order_of_their_values() {
    let tokens = [
        plain_token("--kvA", TokenValue::Plain("2px".into()), vec![]),
        plain_token("--kvB", TokenValue::Modes { light: "white".into(), dark: "black".into() }, vec![]),
        plain_token("--kvC", TokenValue::Plain("1px".into()), vec![]),
        plain_token("--kvD", TokenValue::Modes { light: "gray".into(), dark: "silver".into() }, vec![]),
        plain_token("--kvE", TokenValue::Plain("1px".into()), vec![]),
    ];
    let atoms: Vec<Atom> = tokens
        .iter()
        .enumerate()
        .map(|(index, token)| {
            let property = ["width", "color", "height", "background-color", "margin-top"][index];
            atom(
                Target::Element,
                property,
                vec![],
                &format!("var({})", token.variable),
                vec![Dep::Token(token.clone())],
            )
        })
        .collect();
    let css = emit(&atoms, &[], &EmitOptions { minify: true, prefix: "k".into(), ..EmitOptions::default() }).css;
    assert!(css.contains(":root{--kvC:1px;--kvE:1px;--kvA:2px;--kvD:gray;--kvB:white}"), "{css}");
    assert!(css.contains("@media (prefers-color-scheme:dark){:root{--kvB:black;--kvD:silver}}"), "{css}");
    assert!(css.contains(".km-light{--kvD:gray;--kvB:white}"), "{css}");
    assert!(css.contains(".km-dark{--kvB:black;--kvD:silver}"), "{css}");
}

/// Atoms under the same at-rules that assign tokens with the same readers share one derived rule,
/// a selector list in ladder order where the first stood; others keep their own.
#[test]
fn keyed_atoms_with_the_same_readers_share_a_derived_rule() {
    let base = plain_token("--kvBase", TokenValue::Plain("black".into()), vec![]);
    let edge = plain_token(
        "--kvEdge",
        TokenValue::Modes { light: "0 0 0 1px var(--kvBase)".into(), dark: "0 0 0 2px var(--kvBase)".into() },
        vec![Dep::Token(base.clone())],
    );
    let other = plain_token("--kvOther", TokenValue::Plain("red".into()), vec![]);
    let tint = plain_token("--kvTint", TokenValue::Plain("var(--kvOther)".into()), vec![Dep::Token(other.clone())]);
    let atoms = vec![
        atom(Target::Element, "box-shadow", vec![], "var(--kvEdge)", vec![Dep::Token(edge)]),
        atom(Target::Element, "color", vec![], "var(--kvTint)", vec![Dep::Token(tint)]),
        atom(Target::Element, "--kvBase", cond("[data-size=large]"), "blue", vec![]),
        atom(Target::Element, "--kvBase", cond("[data-size=small]"), "green", vec![]),
        atom(Target::Element, "--kvOther", cond("[data-size=small]"), "pink", vec![]),
        atom(Target::Element, "--kvBase", cond(":hover"), "navy", vec![]),
        atom(Target::Element, "--kvBase", cond("@media (width >= 40rem)"), "teal", vec![]),
    ];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, prefix: "k".into(), ..EmitOptions::default() }).css;
    let themes =
        &css[css.find("@layer kirana.themes{").expect("a themes layer")..css.find("@layer kirana.atoms").unwrap()];
    let selectors: Vec<String> = atoms[2..].iter().map(selector).collect();
    let [large, small, other_small, hover, wide] = &selectors[..] else { unreachable!() };
    // The three `--kvBase` atoms with no at-rule, in one list each time `--kvEdge` is declared.
    // In ladder order, the class breaking ties, as `emit` orders atoms.
    let mut ladder = [&atoms[2], &atoms[3], &atoms[5]];
    ladder.sort_by(|a, b| ladder_rank(a).cmp(&ladder_rank(b)).then_with(|| a.class.cmp(&b.class)));
    let ladder: Vec<String> = ladder.into_iter().map(selector).collect();
    assert!([large, small, hover].iter().all(|own| ladder.contains(own)));
    let list = ladder.join(",");
    assert!(themes.contains(&format!("}}{list}{{--kvEdge:0 0 0 1px var(--kvBase)}}")), "{themes}");
    assert!(themes.contains(&format!("{{{list}{{--kvEdge:0 0 0 2px var(--kvBase)}}}}")), "{themes}");
    let marked: Vec<String> =
        ladder.iter().map(|selector| format!(":where(.km-dark) {selector},:where(.km-dark){selector}")).collect();
    assert!(themes.contains(&format!("{}{{--kvEdge:0 0 0 2px var(--kvBase)}}", marked.join(","))), "{themes}");
    // Two groups, each with its plain rule and its light marker.
    assert_eq!(themes.matches("--kvEdge:0 0 0 1px").count(), 4, "{themes}");
    // Other readers, or other at-rules, keep a rule of their own.
    assert!(themes.contains(&format!("{other_small}{{--kvTint:var(--kvOther)}}")), "{themes}");
    assert!(themes.contains(&format!("@media (width>=40rem){{{wide}{{--kvEdge:0 0 0 1px var(--kvBase)}}")), "{themes}");
    // Written the same however often.
    assert_eq!(css, emit(&atoms, &[], &EmitOptions { minify: true, prefix: "k".into(), ..EmitOptions::default() }).css);
}

/// What a page that inlines the stylesheet would read as the end of its `<style>` element.
fn ends_style(css: &str) -> bool {
    css.to_ascii_lowercase().contains("</style")
}

/// A page that inlines the stylesheet ends its `<style>` element at the first `</style`, in any case
/// (KRN-OUT-011). Inside a string or a `url()`, where the compiler lets one through, it is written
/// `<\/style`, the same text to CSS, wherever in the stylesheet it stands, after minifying and after
/// lowering, which prints a string's `\/` back as `/`.
#[test]
fn a_style_end_tag_is_written_escaped_wherever_it_stands() {
    let note = Arc::new(TokenDef {
        variable: "--kvNote".into(),
        value: TokenValue::Modes { light: "\"</style>\"".into(), dark: "\"</STYLE>\"".into() },
        identity: "copy.note".into(),
        deps: vec![],
        registration: None,
        runtime: false,
        when: Vec::new(),
    });
    let mark = Arc::new(TokenDef {
        variable: "--kvMark".into(),
        value: TokenValue::Plain("\"</Style >\"".into()),
        identity: "copy.mark".into(),
        deps: vec![],
        registration: Some(Registration { syntax: "*".into(), inherits: false }),
        runtime: false,
        when: Vec::new(),
    });
    let frames = Arc::new(KeyframesDef {
        name: "kfTell".into(),
        frames: vec![("to".into(), vec![("content".into(), "\"</style>k\"".into())])],
        deps: vec![],
    });
    let bullet = Arc::new(CounterStyleDef {
        name: "kcBull".into(),
        descriptors: vec![("system".into(), "cyclic".into()), ("symbols".into(), "\"</style>\"".into())],
        deps: vec![],
    });
    let theme = Arc::new(ThemeDef {
        class: "ktNote".into(),
        declarations: vec![("--kvNote".into(), TokenValue::Plain("\"</style>t\"".into()))],
        deps: vec![],
    });
    let atoms = vec![
        atom(Target::Element, "content", vec![], "\"</style><script>alert(1)</script>\"", vec![]),
        atom(Target::Element, "background-image", vec![], "url(\"x</style>.png\")", vec![]),
        atom(Target::Element, "list-style-image", vec![], "url(y</STYLE>.png)", vec![]),
        atom(Target::Element, "quotes", vec![], "\"</b>\" \"<!-- x -->\"", vec![]),
        atom(Target::Element, "color", cond("[title=\"</style>\"]"), "red", vec![]),
        atom(Target::Element, "color", cond("@supports (content: \"</sTyLe>\")"), "blue", vec![]),
        atom(Target::Element, "animation-name", vec![], "kfTell", vec![Dep::Keyframes(frames)]),
        atom(Target::Element, "list-style-type", vec![], "kcBull", vec![Dep::CounterStyle(bullet)]),
        atom(
            Target::Element,
            "--kvLine",
            vec![],
            "var(--kvNote) var(--kvMark)",
            vec![Dep::Token(note), Dep::Token(mark)],
        ),
    ];
    let targets =
        Targets { browsers: Some(Browsers { safari: Some(15 << 16), ..Browsers::default() }), ..Targets::default() };
    for minify in [false, true] {
        for lower_for in [None, Some(targets)] {
            let options = EmitOptions { minify, lower_for, prefix: "k".into(), ..EmitOptions::default() };
            let css = emit(&atoms, &[Dep::Theme(theme.clone())], &options).css;
            assert!(!ends_style(&css), "{css}");
            for written in ["<\\/style><script>", "x<\\/style>.png", "y<\\/STYLE>.png", "<\\/style>k", "<\\/style>t"] {
                assert!(css.contains(written), "{written} in {css}");
            }
            assert!(css.contains("<\\/STYLE>") && css.contains("<\\/Style >") && css.contains("<\\/sTyLe>"), "{css}");
            assert_eq!(css.matches("<\\/").count(), 15, "{css}");
            // Any other end tag, and a comment opener, are left as written.
            assert!(css.contains("\"</b>\"") && css.contains("\"<!-- x -->\""), "{css}");
            assert!(css.contains("</script>"), "{css}");
        }
    }
    // Each atom's own rule, which `kirana-style analyze` measures, is the text the stylesheet holds.
    assert_eq!(
        atom_rule(&atoms[0], true),
        format!(".{}{{content:\"<\\/style><script>alert(1)</script>\"}}", atoms[0].class)
    );
    assert!(!ends_style(&atom_rule(&atoms[4], false)));
}

#[test]
fn escaping_style_end_tags_rewrites_only_them() {
    let plain = "a{content:\"</b>\"}x{y:\"</styl\"}".to_owned();
    let address = plain.as_ptr();
    let kept = escape_style_end(plain);
    assert_eq!(kept.as_ptr(), address, "a stylesheet with no `</style` is not copied");
    assert_eq!(kept, "a{content:\"</b>\"}x{y:\"</styl\"}");
    assert_eq!(escape_style_end(String::new()), "");
    assert_eq!(escape_style_end("</".to_owned()), "</");
    assert_eq!(escape_style_end("</style".to_owned()), "<\\/style");
    assert_eq!(
        escape_style_end("\"</STYLE></style>\" '</b></Style >' url(</sTyle)x</style".to_owned()),
        "\"<\\/STYLE><\\/style>\" '</b><\\/Style >' url(<\\/sTyle)x<\\/style"
    );
    // Written twice, it is written once: an escaped tag is no tag.
    assert_eq!(escape_style_end(escape_style_end("\"</style>\"".to_owned())), "\"<\\/style>\"");
}

fn nearest(marker: &str, state: &str, outside: &[&str], property: &str) -> Condition {
    Condition::Nearest {
        marker: marker.into(),
        state: state.into(),
        outside: outside.iter().map(|limit| (*limit).to_owned()).collect(),
        property: property.into(),
    }
}

/// A `nearest()` read is a style query on no named container, every read of a set in one, inside
/// the set's other at-rules; the selector keeps the set's own state (D-136).
#[test]
fn a_nearest_read_is_written_as_a_style_query() {
    let dark = nearest("krTone", "[data-tone=\"dark\"]", &[], "--kvDark");
    let card = nearest("krCard", "", &["krContent"], "--kvCard");
    let mut conditions = cond("@container panel (width >= 20rem)");
    conditions.extend([dark.clone(), card, Condition::Pseudo(":hover".into())]);
    let read = atom(Target::Element, "color", conditions, "red", vec![]);
    assert_eq!(
        at_rules(&read),
        ["@container panel (width >= 20rem)", "@container style(--kvCard: 1) and style(--kvDark: 1)"]
    );
    assert_eq!(selector(&read), format!(".{}:where(:hover)", read.class));
    let plain = atom(Target::Element, "color", vec![dark], "red", vec![]);
    assert_eq!(atom_rule(&plain, true), format!("@container style(--kvDark:1){{.{}{{color:red}}}}", plain.class));
}

/// The anchors publish each read in `kirana.tokens`: every `0` before every `1`, so an element that
/// anchors both the relation and one outside it is the relation's; a read with no state is `1` on
/// any anchor of its relation. A stylesheet with no such read writes none of it (D-136).
#[test]
fn the_anchors_publish_each_nearest_read() {
    let atoms = vec![
        atom(Target::Element, "color", vec![nearest("krTone", ":hover", &[], "--kvA")], "red", vec![]),
        atom(Target::Element, "width", vec![nearest("krTone", "[data-on]", &["krSlot"], "--kvB")], "1px", vec![]),
        atom(Target::Element, "height", vec![nearest("krCard", "", &["krSlot", "krTone"], "--kvC")], "1px", vec![]),
        // The same read twice is published once.
        atom(Target::Element, "margin", vec![nearest("krTone", ":hover", &[], "--kvA")], "0", vec![]),
    ];
    let css = emit(&atoms, &[], &EmitOptions { minify: true, ..EmitOptions::default() }).css;
    let tokens = css.split("@layer kirana.tokens{").nth(1).unwrap().split("}@layer").next().unwrap();
    assert_eq!(
        tokens,
        ".krSlot{--kvB:0;--kvC:0}.krTone{--kvA:0;--kvB:0;--kvC:0}.krCard{--kvC:1}.krTone:where(:hover){--kvA:1}.krTone:where([data-on]){--kvB:1}"
    );
    let plain = emit(&[atom(Target::Element, "color", cond(":hover"), "red", vec![])], &[], &EmitOptions::default());
    assert!(!plain.css.contains("kirana.tokens {"), "{}", plain.css);
}
