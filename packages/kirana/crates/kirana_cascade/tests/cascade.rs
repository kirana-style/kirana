use kirana_cascade::*;
use kirana_ir::{AtomValue, ConditionSet, EntryKey, Handle, Op, Property, Target, normalize_text};

fn expand(name: &str, value: &str) -> Vec<String> {
    let expanded = declare(name, RawValue::Str(value)).unwrap();
    expanded.declarations.iter().map(|(property, css)| format!("{}={css}", property.name)).collect()
}

#[test]
fn longhands_keep_author_text() {
    assert_eq!(expand("color", " oklch(0.852  0.199 91.936) "), ["color=oklch(0.852 0.199 91.936)"]);
    assert_eq!(expand("marginInlineStart", "calc(0.25rem * -1)"), ["margin-inline-start=calc(0.25rem * -1)"]);
    assert_eq!(
        expand("fontFamily", "\"Inter  Variable\", sans-serif"),
        ["font-family=\"Inter  Variable\", sans-serif"]
    );
    assert_eq!(expand("textWrap", "pretty"), ["text-wrap=pretty"]);
    assert_eq!(expand("WebkitLineClamp", "2"), ["-webkit-line-clamp=2"]);
    assert_eq!(expand("--my-gap", "  1rem "), ["--my-gap=1rem"]);
}

#[test]
fn shorthands_expand() {
    // One component: a shorthand atom (D-045). Several components: the typed longhands.
    assert_eq!(expand("padding", "0"), ["padding=0"]);
    assert_eq!(expand("paddingInline", "1rem"), ["padding-inline=1rem"]);
    assert_eq!(
        expand("padding", "1px 2px"),
        ["padding-top=1px", "padding-right=2px", "padding-bottom=1px", "padding-left=2px"]
    );
    assert_eq!(expand("flex", "1"), ["flex-grow=1", "flex-shrink=1", "flex-basis=0%"]);
    assert_eq!(expand("border", "1px solid red").len(), 12);
    assert!(expand("textDecoration", "underline").contains(&"text-decoration-thickness=initial".to_owned()));
}

#[test]
fn unsplittable_shorthands_warn() {
    let expanded = declare("padding", RawValue::Str("var(--x)")).unwrap();
    assert_eq!(expanded.declarations, [(Property::shorthand("padding"), "var(--x)".into())]);
    assert_eq!(expanded.warnings, [DeclarationWarning::Unsplittable { property: "padding".into() }]);
}

#[test]
fn longhand_names() {
    let names = |name: &str| longhands_of(name).unwrap().into_iter().map(|p| p.name.to_string()).collect::<Vec<_>>();
    assert_eq!(names("padding"), ["padding-bottom", "padding-left", "padding-right", "padding-top"]);
    assert_eq!(names("overscrollBehavior"), ["overscroll-behavior-x", "overscroll-behavior-y"]);
    assert_eq!(names("border").len(), 12);
    assert_eq!(names("color"), ["color"]);
    assert_eq!(names("--x"), ["--x"]);
    assert_eq!(longhands_of("colour"), Err(DeclarationError::UnknownProperty { name: "colour".into() }));
}

#[test]
fn known_longhands_are_longhands_of() {
    // The table holds every shorthand; any other name is worked out as `longhands_of` does.
    let names = kirana_css_data::shorthands().iter().copied().chain(["color", "margin-top", "--x", "colour"]);
    for name in names {
        assert_eq!(known_longhands(name).map(|longhands| longhands.into_owned()), longhands_of(name).ok(), "{name}");
    }
}

#[test]
fn a_longhand_parses_as_its_own_property() {
    // `declare_with` skips Lightning CSS's parse for a longhand because the parse would only give
    // back the id the name already gives: so for every longhand a shorthand splits into.
    use lightningcss::properties::{Property as Parsed, PropertyId};
    use lightningcss::stylesheet::ParserOptions;
    let longhands = kirana_css_data::shorthands().iter().flat_map(|name| longhands_of(name).unwrap());
    let mut checked = 0;
    for longhand in longhands.chain([Property::longhand("--x")]) {
        let id = PropertyId::from(longhand.name.as_ref());
        if id.longhands().is_some() || kirana_css_data::family_longhands(&longhand.name).is_some() {
            continue;
        }
        for value in ["inherit", "var(--x)"] {
            let parsed = Parsed::parse_string(id.clone(), value, ParserOptions::default()).unwrap();
            assert_eq!(parsed.property_id(), id, "{} with {value}", longhand.name);
        }
        checked += 1;
    }
    assert!(checked > 100, "{checked} longhands");
}

#[test]
fn single_component_shorthands_are_atoms() {
    let tokens = |variable: &str| match variable {
        "--one" => Some(vec!["1px".to_owned()]),
        "--modes" => Some(vec!["1px".to_owned(), "2px".to_owned()]),
        "--pair" => Some(vec!["1px 2px".to_owned()]),
        "--ink" => Some(vec!["red".to_owned()]),
        _ => None,
    };
    let names = |value: &str| {
        let expanded = declare_with("padding", RawValue::Str(value), &tokens).unwrap();
        (expanded.declarations.len(), expanded.warnings.len(), expanded.longhands())
    };
    assert_eq!(names("var(--one)"), (1, 0, 4));
    assert_eq!(names("var(--modes)"), (1, 0, 4));
    assert_eq!(names("var(--one, 3px)"), (1, 0, 4));
    assert_eq!(names("var(--pair)"), (1, 1, 4));
    assert_eq!(names("var(--library)"), (1, 1, 4));
    assert_eq!(names("min(var(--library), 10px)"), (1, 0, 4));
    assert_eq!(names("var(--a) var(--b)"), (1, 1, 4));
    assert_eq!(names("var(--a)x(var(--b))"), (1, 0, 4));
    assert_eq!(names("var(--a)px"), (1, 0, 4));
    assert_eq!(names("var(--a, var(--b))"), (1, 1, 4));
    assert!(is_single_component("calc(1px + 2px)"));
    assert!(!is_single_component("1px/2px"));
    assert!(!is_single_component("a, b"));
    let color = declare_with("color", RawValue::Str("var(--ink)"), &tokens).unwrap();
    assert_eq!(color.longhands(), 1);
}

#[test]
fn an_unset_token_is_judged_by_its_fallback() {
    // D-059's unset tokens hold what an element gives them; `fallback()` chains them (KRN-API-022).
    let tokens = |variable: &str| match variable {
        "--unset" | "--other" => Some(vec![String::new()]),
        "--ink" => Some(vec!["red".to_owned()]),
        _ => None,
    };
    let declared = |value: &str| declare_with("padding-top", RawValue::Str(value), &tokens);
    for value in
        ["var(--unset,)", "var(--unset, 1rem)", "var(--unset, var(--other, 1rem))", "var(--unset, var(--library))"]
    {
        assert!(declared(value).is_ok(), "{value}");
    }
    let reason = |value: &str| match declared(value) {
        Err(DeclarationError::InvalidValue { reason, .. }) => reason,
        other => panic!("{value}: {other:?}"),
    };
    assert!(reason("var(--unset, var(--other, red))").starts_with("`red`, what its unset tokens fall back to,"));
    assert!(reason("var(--unset, var(--ink))").starts_with("the token's value `red`"));
}

#[test]
fn numbers() {
    assert_eq!(declare("opacity", RawValue::Number(0.5)).unwrap().declarations[0].1, "0.5".into());
    assert_eq!(declare("width", RawValue::Number(0.0)).unwrap().declarations[0].1, "0".into());
    assert_eq!(declare("--n", RawValue::Number(2.0)).unwrap().declarations[0].1, "2".into());
    assert_eq!(
        declare("width", RawValue::Number(5.0)),
        Err(DeclarationError::UnitlessLength { property: "width".into(), number: "5".into() })
    );
}

/// A zero length is written `0`, as the number `0` is, where the property reads a bare `0` as that
/// length (D-138), so the two spellings are one atom; anywhere a bare `0` could mean something else
/// the value keeps its text.
#[test]
fn a_zero_length_is_written_0_where_0_is_that_length() {
    let number = |name: &str| expand_number(name, 0.0);
    assert_eq!(expand("padding", "0px"), number("padding"));
    assert_eq!(expand("padding", "0px"), ["padding=0"]);
    assert_eq!(expand("paddingInline", " 0rem "), ["padding-inline=0"]);
    assert_eq!(expand("width", "0em"), number("width"));
    assert_eq!(expand("flexBasis", "0.0px"), ["flex-basis=0"]);
    assert_eq!(expand("top", "0PX"), ["top=0"]);
    // A shorthand split by its typed parser was already written `0`.
    assert_eq!(expand("margin", "0px auto"), expand("margin", "0 auto"));
    for (name, value) in [
        // A bare 0 is a number here: a factor, a grow, a tab count.
        ("lineHeight", "0px"),
        ("tabSize", "0px"),
        ("strokeWidth", "0px"),
        // Not a length, or not one component.
        ("top", "0%"),
        ("transitionDuration", "0s"),
        ("rotate", "0deg"),
        ("gridAutoColumns", "0fr"),
        ("width", "calc(0px + 1px)"),
        ("width", "max(0px, 1rem)"),
        ("translate", "0px 0px"),
        ("--gap", "0px"),
    ] {
        assert_eq!(expand(name, value), [format!("{}={value}", kirana_shared::kebab_case(name))], "{name}: {value}");
    }
    // `flex: 0px` is a basis, which the typed parser writes `0`; `flex: 0` is a grow.
    assert_eq!(expand("flex", "0px"), ["flex-grow=1", "flex-shrink=1", "flex-basis=0"]);
    assert_eq!(number("flex"), ["flex-grow=0", "flex-shrink=1", "flex-basis=0%"]);
    // A `var()` fallback keeps its text.
    assert_eq!(expand("width", "var(--w, 0px)"), ["width=var(--w, 0px)"]);
}

fn expand_number(name: &str, value: f64) -> Vec<String> {
    let expanded = declare(name, RawValue::Number(value)).unwrap();
    expanded.declarations.iter().map(|(property, css)| format!("{}={css}", property.name)).collect()
}

#[test]
fn rejections() {
    assert_eq!(
        declare("colour", RawValue::Str("red")),
        Err(DeclarationError::UnknownProperty { name: "colour".into() })
    );
    let invalid = |value: &str| match declare("color", RawValue::Str(value)) {
        Err(DeclarationError::InvalidValue { reason, .. }) => reason,
        other => panic!("{other:?}"),
    };
    assert_eq!(invalid("  "), "the value is empty");
    assert_eq!(invalid("rgb(1 2 3"), "unclosed bracket");
    assert_eq!(invalid("red)"), "unbalanced ')'");
    assert_eq!(invalid("a]"), "unbalanced ']'");
    assert_eq!(invalid("a}"), "unbalanced '}'");
    assert_eq!(invalid("[a}"), "unbalanced '}'");
    assert_eq!(invalid("red; color: blue"), "a value cannot contain ';'");
    assert_eq!(invalid("rgb(1 2 3); color: blue"), "a value cannot contain ';'");
    assert!(invalid("red !important").contains("!important"));
    // Brackets inside strings do not count.
    assert_eq!(expand("content", "\")(\""), ["content=\")(\""]);
    assert_eq!(expand("gridTemplateAreas", "'a b' 'c d'"), ["grid-template-areas='a b' 'c d'"]);
}

/// A `</style` outside a string would end the `<style>` element of a page that inlines the
/// stylesheet, and the escape the stylesheet writes in a string would change its tokens there
/// (KRN-OUT-011): the value is refused, a custom property's too, and so is a custom property's name.
/// In a string or a `url()` it is kept as written; the stylesheet escapes it.
#[test]
fn a_style_end_tag_outside_a_string_is_refused() {
    let reason = |name: &str, value: &str| match declare(name, RawValue::Str(value)) {
        Err(DeclarationError::InvalidValue { property, reason, nearest: None }) => format!("{property}: {reason}"),
        other => panic!("{other:?}"),
    };
    let refused = "`</style` outside a quoted string would end the `<style>` element of a page that inlines the \
                   stylesheet; write it inside a quoted string, where the stylesheet holds it as `<\\/style`";
    assert_eq!(reason("width", "calc(1px + </style>)"), format!("width: {refused}"));
    assert_eq!(reason("content", "a </STYLE >"), format!("content: {refused}"));
    assert_eq!(reason("--note", "</Style>"), format!("--note: {refused}"));
    assert_eq!(reason("--note", "\"a\" </style"), format!("--note: {refused}"));
    assert_eq!(
        reason("--note</STYLE>", "1"),
        "--note</STYLE>: a custom property's name holds letters, digits, `-` and `_`; write a `\\` before any other \
         character"
    );
    // Quoted, or in a `url()`, it is a value; other end tags and comment openers are anything's.
    assert_eq!(expand("content", "\"</style><script>x</script>\""), ["content=\"</style><script>x</script>\""]);
    assert_eq!(expand("backgroundImage", "url(\"x</Style>.png\")"), ["background-image=url(\"x</Style>.png\")"]);
    assert_eq!(expand("backgroundImage", "url(x</style>.png)"), ["background-image=url(x</style>.png)"]);
    assert_eq!(expand("--note", "'</style>'"), ["--note='</style>'"]);
    assert_eq!(expand("--note", "\"<!-- x -->\""), ["--note=\"<!-- x -->\""]);
    assert_eq!(expand("--note", "</b> <!--"), ["--note=</b> <!--"]);
}

#[test]
fn a_word_a_property_never_takes_is_written_with_a_warning() {
    let warnings = |name: &str, text: &str| declare(name, RawValue::Str(text)).unwrap().warnings.clone();
    assert_eq!(expand("position", "abs"), ["position=abs"]);
    assert!(matches!(
        &warnings("position", "abs")[..],
        [DeclarationWarning::UnknownWord { property, written, takes }]
            if property == "position" && written == "abs" && takes.keywords.contains(&"absolute")
    ));
    // Near a keyword, the warning names it instead.
    assert!(matches!(&warnings("position", "absolue")[..], [DeclarationWarning::NearMiss { keyword: "absolute", .. }]));
    for (name, text) in [("animationName", "abs"), ("appearance", "base-select"), ("position", "var(--abs)")] {
        assert_eq!(warnings(name, text), [], "{name}: {text}");
    }
}

#[test]
fn a_listed_property_is_a_longhand_whose_value_no_grammar_judges() {
    let listed: std::sync::Arc<[String]> = vec!["box-shadow-offset".to_owned(), "wrap-after".to_owned()].into();
    let unknown = |name: &str| DeclarationError::UnknownProperty { name: name.into() };
    // Asked before, during and after the project's compile, on one thread: nothing one answer
    // learnt is handed to another.
    assert_eq!(declare("boxShadowOffset", RawValue::Str("2px 4px")), Err(unknown("boxShadowOffset")));
    assert_eq!(write_plan("wrapAfter").err(), Some(unknown("wrapAfter")));
    kirana_css_data::with_extra_properties(Some(&listed), || {
        // Camel or kebab case, as any property is written.
        assert_eq!(expand("boxShadowOffset", " 2px   4px "), ["box-shadow-offset=2px 4px"]);
        assert_eq!(expand("wrap-after", "avoid"), ["wrap-after=avoid"]);
        // No grammar judges its value, so any word stands, with no near-miss warning.
        assert!(declare("wrapAfter", RawValue::Str("avoud")).unwrap().warnings.is_empty());
        // The structural check still applies, and so does the rule on bare numbers.
        assert!(matches!(
            declare("wrapAfter", RawValue::Str("avoid; color: red")),
            Err(DeclarationError::InvalidValue { reason, .. }) if reason == "a value cannot contain ';'"
        ));
        assert_eq!(
            declare("wrapAfter", RawValue::Number(2.0)),
            Err(DeclarationError::UnitlessLength { property: "wrap-after".into(), number: "2".into() })
        );
        // A longhand that no shorthand covers or overlaps.
        assert_eq!(longhands_of("wrapAfter").unwrap(), [Property::longhand("wrap-after")]);
        let plan = write_plan("wrapAfter").unwrap();
        assert!(plan.covered.is_empty() && plan.overlapping.is_empty());
        // An unlisted unknown property is still unknown.
        assert_eq!(declare("wrapAfte", RawValue::Str("avoid")), Err(unknown("wrapAfte")));
    });
    assert_eq!(declare("boxShadowOffset", RawValue::Str("2px 4px")), Err(unknown("boxShadowOffset")));
    assert_eq!(write_plan("wrapAfter").err(), Some(unknown("wrapAfter")));
}

#[test]
fn semicolons_inside_brackets_belong_to_the_value() {
    // `if()` separates its branches with `;`; only a semicolon outside every bracket ends a declaration.
    assert_eq!(expand("lineHeight", "if(style(--x: 1): 2; else: 3)"), ["line-height=if(style(--x: 1): 2; else: 3)"]);
    assert_eq!(
        expand("color", "if(media(width >= 40rem): red; else: blue)"),
        ["color=if(media(width >= 40rem): red; else: blue)"]
    );
}

#[test]
fn normalization_is_idempotent() {
    for text in ["  a   b ", "'x  y'  z", "\"a\"  'b  c'"] {
        let once = normalize_text(text);
        assert_eq!(normalize_text(&once), once);
    }
    assert_eq!(normalize_text("'x  y'  z"), "'x  y' z");
    assert_eq!(normalize_text("red /* don't */"), "red");
    assert_eq!(normalize_text("calc(1px/* a */+\n 2px)"), "calc(1px + 2px)");
}

/// An escaped quote is a character of its string, a comment none of the value, and the address of an
/// unquoted `url()` no CSS: each of these is a value a browser reads.
#[test]
fn quoted_text_is_kept_as_written() {
    assert_eq!(expand("content", r#""say \"hi   now""#), [r#"content="say \"hi   now""#]);
    assert_eq!(expand("content", r"'it\'s'"), [r"content='it\'s'"]);
    assert_eq!(expand("content", r#""a\\"  "b""#), [r#"content="a\\" "b""#]);
    assert_eq!(expand("content", "\"!important; }\""), ["content=\"!important; }\""]);
    assert_eq!(expand("fontFamily", r#""O\"Font",   serif"#), [r#"font-family="O\"Font", serif"#]);
    assert_eq!(expand("--note", r#""a \"b   c"   d"#), [r#"--note="a \"b   c" d"#]);
    assert_eq!(expand("width", "calc(1px /* don't */ + 2px)"), ["width=calc(1px + 2px)"]);
    assert_eq!(
        expand("backgroundImage", "url(data:image/svg+xml;utf8,[a/*b)"),
        ["background-image=url(data:image/svg+xml;utf8,[a/*b)"]
    );
    assert_eq!(
        expand("gridTemplateAreas", "\n  \"a   a\"\n  \"b   c\"\n"),
        ["grid-template-areas=\"a   a\" \"b   c\""]
    );
}

/// A custom property takes any value CSS lets it hold, a block included, and nothing that would end
/// its declaration or its rule.
#[test]
fn a_custom_property_holds_its_whole_value() {
    for value in ["{ a: b; c: d !important }", "!x", "[1, {a: (1)}]", "if(print: a; else: b)", "\";}!\"", r"\;\}\!", ""]
    {
        assert_eq!(expand("--a", value), [format!("--a={value}")]);
    }
    let reason = |name: &str, value: &str| match declare(name, RawValue::Str(value)) {
        Err(DeclarationError::InvalidValue { reason, nearest: None, .. }) => reason,
        other => panic!("{name}: {value}: {other:?}"),
    };
    for (value, refused) in [
        ("x; } b { color: blue", "a value cannot contain ';'"),
        ("x;", "a value cannot contain ';'"),
        ("x }", "unbalanced '}'"),
        ("(x]", "unbalanced ']'"),
        ("{ x", "unclosed bracket"),
    ] {
        assert_eq!(reason("--a", value), refused, "{value}");
    }
    // Any other property refuses `!important`, inside brackets and with a space in it too.
    let refused = "`!important` is not supported; the precedence ladder decides order";
    for value in ["var(--a)!important", "calc(var(--a) ! IMPORTANT)"] {
        assert_eq!(reason("width", value), refused, "{value}");
    }
    // A custom property holds one only in a block, where it is not the property's own.
    for value in ["red !important", "[a] ! Important", "red !/* a */important"] {
        assert_eq!(reason("--a", value), refused, "{value}");
    }
    assert_eq!(expand("width", "var(--a, !x \"!important\")"), ["width=var(--a, !x \"!important\")"]);

    for name in ["--a", "--A_1-", "--é", r"--a\:b"] {
        assert!(declare(name, RawValue::Number(1.0)).is_ok(), "{name}");
    }
    for name in ["--a: x; } b { --c", "--a b", "--a}", "--a\\", "--a\\\n"] {
        assert!(reason(name, "1").starts_with("a custom property's name holds letters"), "{name}");
    }
}

/// Text left open would take in the rules after its own, so it is refused in a custom property too.
#[test]
fn text_left_open_is_refused() {
    let reason = |name: &str, value: &str| match declare(name, RawValue::Str(value)) {
        Err(DeclarationError::InvalidValue { property, reason, nearest: None }) => format!("{property}: {reason}"),
        other => panic!("{other:?}"),
    };
    let string = "unterminated string; close it on its own line; inside it, write its own quote as `\\\"` or `\\'` and a \
                  line break as `\\a `";
    assert_eq!(reason("content", "\"abc"), format!("content: {string}"));
    assert_eq!(reason("content", "\"a\nb\""), format!("content: {string}"));
    assert_eq!(reason("--note", "\"abc"), format!("--note: {string}"));
    assert_eq!(
        reason("backgroundImage", "url(it's.png)"),
        "background-image: unterminated `url()`; close it, and quote an address that holds a quote"
    );
    assert_eq!(reason("--note", "a\\"), "--note: a backslash escapes nothing; write `\\\\` for the character itself");
}

#[test]
fn colors() {
    assert!(is_color("oklch(0.5 0.1 20)"));
    assert!(is_color("light-dark(white, black)"));
    assert!(!is_color("darken"));
}

fn entry(target: Target, property: &str) -> Op {
    Op::Set(
        EntryKey::new(target, Property::longhand(property), ConditionSet::default()),
        AtomValue { css: "0".into(), deps: vec![], longhands: 1 },
    )
}

fn atom(shorthand: &str, longhands: u8) -> Op {
    Op::Set(
        EntryKey::new(Target::Element, Property::shorthand(shorthand), ConditionSet::default()),
        AtomValue { css: "0".into(), deps: vec![], longhands },
    )
}

fn mixed(logical: &str, physical: &str, winner: &str, equal: bool) -> MixedAxes {
    MixedAxes { logical: logical.into(), physical: physical.into(), winner: winner.into(), equal }
}

#[test]
fn mixed_logical_and_physical() {
    let mut handle = Handle::default();
    handle.apply(entry(Target::Element, "padding-inline-start"));
    handle.apply(entry(Target::Element, "padding-left"));
    handle.apply(entry(Target::PseudoElement("::after".into()), "margin-left"));
    handle.apply(entry(Target::Element, "margin-inline-start"));
    handle.apply(entry(Target::Element, "color"));
    // The same pair on another target is reported once.
    handle.apply(entry(Target::PseudoElement("::before".into()), "padding-inline-start"));
    handle.apply(entry(Target::PseudoElement("::before".into()), "padding-left"));
    assert_eq!(mixed_logical_physical(&handle), [mixed("padding-inline-start", "padding-left", "padding-left", true)]);

    // A later, narrower logical write wins as written: not reported.
    let mut narrower = Handle::default();
    narrower.apply(atom("padding", 4));
    narrower.apply(entry(Target::Element, "padding-inline-end"));
    assert_eq!(mixed_logical_physical(&narrower), []);

    // A later, broader physical write loses to the earlier logical longhand: reported.
    let mut broader = Handle::default();
    broader.apply(entry(Target::Element, "padding-inline-end"));
    broader.apply(atom("padding", 4));
    assert_eq!(
        mixed_logical_physical(&broader),
        [mixed("padding-inline-end", "padding-right", "padding-inline-end", false)]
    );

    // A later, broader logical write loses to the earlier physical longhand: reported.
    let mut logical_later = Handle::default();
    logical_later.apply(entry(Target::Element, "padding-top"));
    logical_later.apply(atom("padding-block", 2));
    assert_eq!(
        mixed_logical_physical(&logical_later),
        [mixed("padding-block-start", "padding-top", "padding-top", false)]
    );
}

/// What one style object's whole removals of `names` leave of `earlier`, and where the joint removal
/// goes among them.
fn jointly_removed(earlier: &Handle, names: &[&str]) -> (Option<usize>, Vec<String>) {
    let plans: Vec<_> = names.iter().map(|name| write_plan(name).unwrap()).collect();
    let refs: Vec<&WritePlan> = plans.iter().map(|plan| &**plan).collect();
    let joint = joint_removal(&refs, &Target::Element);
    let mut merged = earlier.clone();
    for plan in &plans {
        merged.merge(&removal(plan, &Target::Element, &ConditionSet::default(), true));
    }
    if let Some((_, handle)) = &joint {
        merged.merge(handle);
    }
    (joint.map(|(first, _)| first), merged.entries().map(|(key, _)| key.property.name.to_string()).collect())
}

#[test]
fn removals_that_hold_a_whole_box_together_remove_its_other_half() {
    // Both axes removed take the physical box, its shorthand and its sides with it.
    let mut padded = Handle::default();
    padded.apply(atom("padding", 4));
    padded.apply(entry(Target::Element, "padding-top"));
    padded.apply(entry(Target::Element, "color"));
    assert_eq!(jointly_removed(&padded, &["color", "paddingBlock", "paddingInline"]), (Some(1), vec![]));
    assert_eq!(
        jointly_removed(&padded, &["paddingInlineStart", "paddingInlineEnd", "paddingBlockStart", "paddingBlockEnd"]),
        (Some(0), vec!["color".to_owned()])
    );
    // Sizes are a box of two sides.
    let mut sized = Handle::default();
    sized.apply(entry(Target::Element, "width"));
    sized.apply(entry(Target::Element, "height"));
    assert_eq!(jointly_removed(&sized, &["inlineSize", "blockSize"]), (Some(0), vec![]));
    // The converse: physical sides removed one by one take the logical ones.
    let mut logical = Handle::default();
    logical.apply(atom("padding-inline", 2));
    logical.apply(atom("padding-block", 2));
    assert_eq!(
        jointly_removed(&logical, &["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]),
        (Some(0), vec![])
    );

    // One axis alone keeps to what it names, and a removal that holds a box by itself needs nothing
    // more.
    let kept = ["padding", "padding-top", "color"].map(str::to_owned).to_vec();
    assert_eq!(jointly_removed(&padded, &["paddingBlock"]), (None, kept.clone()));
    assert_eq!(jointly_removed(&padded, &["padding"]).0, None);
    assert_eq!(jointly_removed(&padded, &["padding", "paddingBlock", "paddingInline"]).0, None);
    assert_eq!(jointly_removed(&padded, &[]), (None, kept));
}

proptest::proptest! {
    #[test]
    fn normalize_never_panics_and_is_idempotent(text in "\\PC{0,40}") {
        let once = normalize_text(&text);
        proptest::prop_assert_eq!(normalize_text(&once), once.as_ref());
    }
}

/// Declarations across the box shorthand families: shorthands, logical shorthands and longhands.
const FAMILY: [&str; 24] = [
    "border",
    "borderTop",
    "borderInlineStart",
    "borderWidth",
    "borderColor",
    "borderTopWidth",
    "borderInlineWidth",
    "borderInlineStartWidth",
    "padding",
    "paddingTop",
    "paddingInline",
    "paddingLeft",
    "paddingInlineStart",
    "paddingBlock",
    "margin",
    "marginBlockEnd",
    "inset",
    "insetInline",
    "right",
    "borderRadius",
    "borderTopLeftRadius",
    "gap",
    "rowGap",
    "overflow",
];
/// Opaque single-component values: the families' members accept different values (`auto` is no
/// padding, `0` no colour), and what this models is how writes merge, not which values are valid.
const FAMILY_VALUES: [&str; 4] = ["first-value", "second-value", "third-value", "var(--v)"];

/// One author write in the property test: `(property, value or null, under :hover, null at the top)`.
type Write = (usize, Option<usize>, bool, bool);

/// A side shorthand (`borderTop`) splits typed values into unrelated longhand values, which the
/// intent model below does not describe; it takes the one value that stays a shorthand atom.
fn value_for(name: usize, value: usize) -> &'static str {
    if ["border", "borderTop", "borderInlineStart"].contains(&FAMILY[name]) { "var(--v)" } else { FAMILY_VALUES[value] }
}

/// The handle the compiler builds for one write, as the evaluator does (D-045).
fn compile(handle: &mut Handle, (name, value, hover, top): Write) {
    let conditions = if hover {
        ConditionSet::new(kirana_ir::parse_condition_key(":hover").unwrap())
    } else {
        ConditionSet::default()
    };
    let plan = write_plan(FAMILY[name]).unwrap();
    match value.map(|value| value_for(name, value)) {
        Some(value) => {
            let expanded = declare(FAMILY[name], RawValue::Str(value)).unwrap();
            let longhands = expanded.longhands();
            let atom = expanded
                .declarations
                .first()
                .filter(|(property, _)| property.rank == kirana_css_data::PropertyRank::Shorthand)
                .map(|(property, _)| property.name.clone());
            prepare_set(handle, &plan, &Target::Element, &conditions, atom.as_deref(), longhands);
            for (property, css) in &expanded.declarations {
                let key = EntryKey::new(Target::Element, property.clone(), conditions.clone());
                handle.apply(Op::Set(key, AtomValue { css: css.clone(), deps: vec![], longhands }));
            }
        }
        None => handle.merge(&removal(&plan, &Target::Element, &conditions, top && !hover)),
    }
}

/// What the stylesheet makes of a handle for one longhand under one condition set: among the
/// longhand's own entries and the shorthand atoms that cover it, the one ladder step 5 ranks first —
/// the narrowest, with a longhand before a shorthand at equal breadth.
fn resolve(handle: &Handle, longhand: &str, hover: bool) -> Option<String> {
    handle
        .entries()
        .filter(|(key, _)| !key.conditions.is_empty() == hover)
        .filter(|(key, _)| {
            &*key.property.name == longhand
                || key.property.rank == kirana_css_data::PropertyRank::Shorthand
                    && longhands_of(&key.property.name).unwrap().iter().any(|member| &*member.name == longhand)
        })
        .min_by_key(|(key, value)| (value.longhands, key.property.rank == kirana_css_data::PropertyRank::Shorthand))
        .map(|(_, value)| value.css.to_string())
}

proptest::proptest! {
    /// KRN-TEST-003 (3): merging the compiled handles — shorthand atoms, tombstones and unfolds — gives
    /// every longhand the value the author's intent gives it, where a shorthand assigns its value to
    /// each longhand it names and `null` removes them (at one condition set, or at all of them at the
    /// top, with the logical sides of a whole box it names). Each write is merged as its own
    /// handle, as separate styles are.
    #[test]
    fn shorthand_atoms_merge_like_expanded_longhands(
        sequence in proptest::collection::vec(
            (0..FAMILY.len(), proptest::option::of(0..FAMILY_VALUES.len()), proptest::bool::ANY, proptest::bool::ANY),
            0..14,
        )
    ) {
        let mut merged = Handle::default();
        let mut intent: Vec<(String, bool, String)> = Vec::new();
        for write in sequence {
            let mut handle = Handle::default();
            compile(&mut handle, write);
            merged.merge(&handle);
            let (name, value, hover, top) = write;
            let mut longhands: Vec<String> = longhands_of(FAMILY[name]).unwrap().into_iter().map(|p| p.name.to_string()).collect();
            if value.is_none() && top && !hover {
                let names: Vec<&str> = longhands.iter().map(String::as_str).collect();
                let logical: Vec<String> = kirana_css_data::logical_box(&names).into_iter().map(str::to_owned).collect();
                longhands.extend(logical);
            }
            for longhand in longhands.iter().map(|name| Property::longhand(name.clone())) {
                match value {
                    Some(value) => {
                        intent.retain(|(existing, at, _)| !(**existing == *longhand.name && *at == hover));
                        intent.push((longhand.name.to_string(), hover, value_for(name, value).to_owned()));
                    }
                    None => intent.retain(|(existing, at, _)| !(**existing == *longhand.name && (*at == hover || top && !hover))),
                }
            }
        }
        let every: Vec<String> = FAMILY.iter().flat_map(|name| longhands_of(name).unwrap()).map(|p| p.name.to_string()).collect();
        for longhand in every {
            for hover in [false, true] {
                let expected = intent.iter().find(|(name, at, _)| *name == longhand && *at == hover).map(|(_, _, value)| value.clone());
                proptest::prop_assert_eq!(resolve(&merged, &longhand, hover), expected, "{} hover={}", longhand, hover);
            }
        }
    }
}

#[test]
fn box_families_match_the_typed_longhands() {
    // The property table's families (from mdn-data) and Lightning CSS's longhands must agree, or a
    // family atom would replace the wrong keys (D-045).
    let mut families = 0;
    for shorthand in kirana_css_data::shorthands() {
        if let Some(members) = kirana_css_data::family_longhands(shorthand) {
            families += 1;
            let mut table: Vec<&str> = members.to_vec();
            let mut typed: Vec<String> =
                longhands_of(shorthand).unwrap().into_iter().map(|p| p.name.to_string()).collect();
            table.sort_unstable();
            typed.sort_unstable();
            assert_eq!(table, typed, "{shorthand}");
        }
    }
    assert_eq!(families, 31);
    assert_eq!(breadth("padding"), 4);
    assert_eq!(breadth("borderTop"), 5);
    assert_eq!(breadth("borderInlineStart"), 3);
    assert_eq!(breadth("border"), 12);
    assert_eq!(breadth("color"), 1);
}

#[test]
fn write_plans_are_kept_up_to_a_bound() {
    // Custom properties typed in an editor, one plan each: past the bound the cache starts over,
    // and every plan is still built right.
    for index in 0..=PLANS_KEPT {
        let plan = write_plan(&format!("--typed-{index}")).unwrap();
        assert_eq!(plan.longhands.len(), 1);
    }
    assert_eq!(write_plan("padding").unwrap().longhands.len(), 4);
}

#[test]
fn value_families_follow_the_unfold_table() {
    // A runtime unfold copies a value segment from a shorthand atom to its longhands (D-045), so
    // every property an unfold can reach from another shares its dense value-code family (D-084).
    use kirana_cascade::{value_family, value_family_of_code};
    use kirana_ir::Property;
    for name in kirana_css_data::shorthands() {
        let Ok(longhands) = longhands_of(name) else { continue };
        let shorthand = Property::shorthand(*name);
        for longhand in &longhands {
            assert_eq!(value_family(&shorthand), value_family(longhand), "{name} and {}", longhand.name);
        }
    }
    // The family is numbered from its lowest member's code: `padding` (code `0`) and its sides.
    use kirana_ir::dense::family_of_code;
    assert_eq!(value_family(&Property::longhand("padding-left")), family_of_code("0"));
    assert_eq!(value_family(&Property::shorthand("padding")), family_of_code("0"));
    // Properties no shorthand reaches are families of their own; a custom property too.
    assert_ne!(value_family(&Property::longhand("color")), value_family(&Property::longhand("display")));
    let custom = Property::longhand("--gap");
    assert_eq!(value_family(&custom), family_of_code(&custom.code()));
    // From a class name's property code: a known index, or a custom property's hash as it stands.
    assert_eq!(value_family_of_code("2"), family_of_code("0"));
    assert_eq!(value_family_of_code(&custom.code()), family_of_code(&custom.code()));
    // A dense value code is never a property code: no leading zero in a compact index.
    assert_eq!(value_family_of_code("00"), family_of_code("00"));
}
