use std::sync::Arc;

use kirana_ir::*;

fn handle_with(property: &str, css: &str) -> Handle {
    let mut handle = Handle::default();
    handle.apply(Op::Set(
        EntryKey::new(Target::Element, Property::longhand(property), ConditionSet::default()),
        AtomValue { css: css.into(), deps: vec![], longhands: 1 },
    ));
    handle
}

#[test]
fn api_names_round_trip() {
    for api in [
        Api::Css,
        Api::Cx,
        Api::Props,
        Api::Recipe,
        Api::Relation,
        Api::Select,
        Api::Keyframes,
        Api::DefineTokens,
        Api::DefineTheme,
        Api::Mode,
        Api::Media,
        Api::Container,
        Api::Supports,
    ] {
        assert_eq!(Api::from_export(api.export()), Some(api));
    }
    assert_eq!(Api::from_export("styled"), None);
}

#[test]
fn value_helpers() {
    assert!(Value::str("a").is_static());
    assert!(!Value::unknown("x").is_static());
    let dynamic = Value::Dynamic(Arc::new(Dynamic::Open((0, 1))));
    assert!(!dynamic.is_static());
    assert!(!Value::Array(Arc::new(vec![Value::Null, dynamic.clone()])).is_static());
    assert!(Value::Array(Arc::new(vec![Value::Null])).is_static());
    let object = Value::Object(Arc::new(vec![
        (Key::Str("a".into()), Value::Number(1.0)),
        (Key::Str("a".into()), Value::Number(2.0)),
        (Key::Conditions(Arc::new(vec![])), Value::Null),
    ]));
    assert!(object.is_static());
    assert!(!Value::Object(Arc::new(vec![(Key::Str("a".into()), dynamic.clone())])).is_static());
    assert_eq!(object.get("a"), Some(&Value::Number(2.0)));
    let style = Dynamic::Style(vec![
        StylePart::Static(Arc::new(Handle::default())),
        StylePart::Conditional { test: (0, 1), consequent: Handle::default(), alternate: Handle::default() },
        StylePart::Runtime((2, 3)),
        StylePart::Spread((6, 7)),
        StylePart::Bridge { handle: Handle::default(), variable: "--k1".into(), value: (4, 5) },
    ]);
    assert_eq!(style.clone(), style);
    let conditional =
        Dynamic::Conditional { span: (0, 9), test: (0, 1), consequent: Value::Null, alternate: Value::Null };
    assert_ne!(conditional, style);
    assert_ne!(Dynamic::Spread((0, 1)), Dynamic::Open((0, 1)));
    assert_eq!(object.get("b"), None);
    assert_eq!(Value::Null.get("a"), None);
    // The string keys, in order; a computed key and any value but an object give none.
    assert_eq!(object.keys(), ["a", "a"]);
    assert!(Value::Null.keys().is_empty());

    assert_eq!(Value::Undefined.truthy(), Some(false));
    assert_eq!(Value::Null.truthy(), Some(false));
    assert_eq!(Value::Bool(true).truthy(), Some(true));
    assert_eq!(Value::Number(0.0).truthy(), Some(false));
    assert_eq!(Value::Number(f64::NAN).truthy(), Some(false));
    assert_eq!(Value::Number(2.0).truthy(), Some(true));
    assert_eq!(Value::str("").truthy(), Some(false));
    assert_eq!(Value::Api(Api::Css).truthy(), Some(true));
    assert_eq!(dynamic.truthy(), None);
    assert_eq!(Value::unknown("x").truthy(), None);
}

/// `String(x)` as Node 26 prints it, for the double whose bits are given: each layout of
/// `Number::toString` (an integer, a point inside the digits, leading zeros, an exponent of either
/// sign with one digit or more) and the edges between them.
const JAVASCRIPT: &[(u64, &str)] = &[
    (0x0000000000000000, "0"),
    (0x8000000000000000, "0"),
    (0x3ff0000000000000, "1"),
    (0xbff0000000000000, "-1"),
    (0x401c000000000000, "7"),
    (0x4059000000000000, "100"),
    (0x3fb999999999999a, "0.1"),
    (0x3fd0000000000000, "0.25"),
    (0xc00c000000000000, "-3.5"),
    (0x3fd3333333333334, "0.30000000000000004"),
    (0x3fd5555555555555, "0.3333333333333333"),
    (0x3fe5555555555555, "0.6666666666666666"),
    (0x40c81cd6e631f8a1, "12345.6789"),
    (0x4011666666666666, "4.35"),
    (0x433fffffffffffff, "9007199254740991"),
    (0x4340000000000000, "9007199254740992"),
    (0x4340000000000001, "9007199254740994"),
    (0x441ac53a7e04bcda, "123456789012345680000"),
    (0x4415af1d78b58c40, "100000000000000000000"),
    (0x444b1ae4d6e2ef4f, "999999999999999900000"),
    (0x444b1ae4d6e2ef50, "1e+21"),
    (0xc44b1ae4d6e2ef50, "-1e+21"),
    (0x4454542ba12a337c, "1.5e+21"),
    (0x4450bb448ec2f608, "1.2345678901234568e+21"),
    (0x4480f0cf064dd592, "1e+22"),
    (0x54b249ad2594c37d, "1e+100"),
    (0x7e37e43c8800759c, "1e+300"),
    (0x7fefffffffffffff, "1.7976931348623157e+308"),
    (0x3eb0c6f7a0b5ed8d, "0.000001"),
    (0x3eb4b6231abfd271, "0.0000012345"),
    (0xbeb0c6f7a0b5ed8d, "-0.000001"),
    (0x3e7ad7f29abcaf48, "1e-7"),
    (0xbe7ad7f29abcaf48, "-1e-7"),
    (0x3e8421f5f40d8376, "1.5e-7"),
    (0x3e8091b5aeffdb8e, "1.2345e-7"),
    (0x3eb0c2ac1dbbe3d8, "9.99e-7"),
    (0x3c36b082c2148b8e, "1.23e-18"),
    (0x0000000000000001, "5e-324"),
    (0x0010000000000000, "2.2250738585072014e-308"),
    (0x7ff8000000000000, "NaN"),
    (0x7ff0000000000000, "Infinity"),
    (0xfff0000000000000, "-Infinity"),
];

#[test]
fn numbers_become_text_as_javascript_writes_them() {
    for &(bits, expected) in JAVASCRIPT {
        let number = f64::from_bits(bits);
        assert_eq!(number_to_js_string(number), expected, "{number:?}");
    }
}

#[test]
fn css_numbers_are_plain_decimals() {
    assert_eq!(number_to_css(f64::NAN), "NaN");
    assert_eq!(number_to_css(f64::INFINITY), "Infinity");
    assert_eq!(number_to_css(f64::NEG_INFINITY), "-Infinity");
    assert_eq!(number_to_css(-0.0), "0");
    assert_eq!(number_to_css(1.0), "1");
    assert_eq!(number_to_css(0.25), "0.25");
    assert_eq!(number_to_css(-3.5), "-3.5");
    // An exponent is never written: `<integer>` takes none, and an author's `1e21` means the integer.
    assert_eq!(number_to_css(1e21), "1000000000000000000000");
    assert_eq!(number_to_css(-1.5e21), "-1500000000000000000000");
    assert_eq!(number_to_css(1e-7), "0.0000001");
}

#[test]
fn recipes_resolve_in_merge_order() {
    let recipe = Recipe {
        slots: None,
        base: vec![handle_with("color", "black")],
        variants: vec![
            (
                "tone".into(),
                vec![
                    ("red".into(), vec![handle_with("color", "red")]),
                    ("blue".into(), vec![handle_with("color", "blue")]),
                ],
            ),
            (
                "size".into(),
                vec![
                    ("sm".into(), vec![handle_with("height", "1rem")]),
                    ("md".into(), vec![handle_with("height", "2rem")]),
                ],
            ),
            ("flag".into(), vec![("true".into(), vec![handle_with("opacity", "0.5")])]),
        ],
        compounds: vec![(
            vec![("tone".into(), "red".into()), ("size".into(), "sm".into())],
            vec![handle_with("color", "pink")],
        )],
        defaults: vec![("tone".into(), "blue".into()), ("size".into(), "md".into())],
    };
    assert_eq!(recipe.slot_count(), 1);
    let css = |options: &[(&str, &str)]| {
        let options: Vec<(String, String)> = options.iter().map(|(a, b)| ((*a).into(), (*b).into())).collect();
        recipe.resolve(&options).map(|handles| {
            handles[0].entries().map(|(key, value)| format!("{}:{}", key.property.name, value.css)).collect::<Vec<_>>()
        })
    };
    assert_eq!(css(&[]).unwrap(), ["color:blue", "height:2rem"]);
    assert_eq!(css(&[("tone", "red"), ("size", "sm")]).unwrap(), ["height:1rem", "color:pink"]);
    assert_eq!(css(&[("flag", "true")]).unwrap(), ["color:blue", "height:2rem", "opacity:0.5"]);
    assert_eq!(css(&[("shape", "x")]).unwrap_err(), "the recipe has no variant \"shape\"");
    assert_eq!(css(&[("tone", "green")]).unwrap_err(), "variant \"tone\" has no option \"green\"");
    let slotted = Recipe { slots: Some(vec!["root".into(), "label".into()]), ..Recipe::default() };
    assert_eq!(slotted.slot_count(), 2);
}

#[test]
fn methods_keys_and_expressions_compare() {
    let relation = Arc::new(RelationValue { name: "field".into(), marker: "krA".into() });
    assert_eq!(
        Method::RelationRead(relation.clone(), RelationKind::Within),
        Method::RelationRead(relation, RelationKind::Within)
    );
    assert_ne!(Method::Select { child: true }, Method::Select { child: false });
    let descriptor = Descriptor {
        captured: vec![],
        params: 1,
        defaults: vec![(0, Expr::Value(Value::str("1")))],
        body: Arc::new(Expr::Template { quasis: vec!["".into(), "px".into()], expressions: vec![Expr::Param(0)] }),
    };
    assert_eq!(descriptor.clone(), descriptor);
    let token = Key::Token(Arc::new(TokenRef {
        css: "var(--kvA)".into(),
        variable: Some("--kvA".into()),
        identity: "ctx.gap".into(),
        deps: vec![],
    }));
    assert_eq!(token.clone(), token);
    assert_ne!(Key::Select(Arc::new(Target::Element)), Key::Str("a".into()));
    let expr = Expr::Object(vec![
        (ExprKey::Static("a".into()), Expr::Value(Value::Null)),
        (ExprKey::Computed(Expr::Param(0)), Expr::Array(vec![])),
        (ExprKey::Spread, Expr::Member { object: Box::new(Expr::Param(0)), property: Box::new(Expr::Param(1)) }),
    ]);
    assert_eq!(expr.clone(), expr);
}

#[test]
fn unresolved_imports_are_found_inside_values() {
    let missing = Value::unresolved("pkg", "src/a.ts");
    assert_eq!(missing.unresolved_import(), Some("\"pkg\" from src/a.ts"));
    let nested =
        Value::Object(Arc::new(vec![(Key::Str("list".into()), Value::Array(Arc::new(vec![Value::Null, missing])))]));
    assert_eq!(nested.unresolved_import(), Some("\"pkg\" from src/a.ts"));
    assert_eq!(Value::unknown("global").unresolved_import(), None);
    assert_eq!(Value::str("x").unresolved_import(), None);
}

/// `</style`, in any case, ends the `<style>` element of a page that inlines the stylesheet
/// (KRN-OUT-011); inside a string or an unquoted `url()` its escape keeps the text, elsewhere not.
#[test]
fn a_style_end_tag_is_found_and_told_inside_a_string_from_outside() {
    assert_eq!(find_style_end("a</b></STYLE", 0), Some(5));
    assert_eq!(find_style_end("</style</Style", 1), Some(7));
    assert_eq!(find_style_end("</styl", 0), None);
    assert_eq!(find_style_end("", 0), None);
    let outside = [
        "</style>",
        "a </STYLE >",
        "\"a\" </style",
        "calc(1px + </Style>)",
        "x(</style>)",
        "myurl(</style>)",
        "src-url(</style>)",
        "a1url(</style>)",
        "a_url(</style>)",
        "Xurl(</style>)",
        "url(\"a\") </style>",
        "url( 'a' </style>)",
        "\\</style>",
        "url(a) \\\"</style>",
    ];
    for text in outside {
        assert!(style_end_outside_string(text), "{text}");
    }
    let inside = [
        "\"</style>\"",
        "'</STYLE>'",
        "\"a\\\"</style>\"",
        "url(</style>)",
        "URL(a</Style >.png)",
        "url(a\\)</style>)",
        "image(url(</style>))",
        "</b> <!-- -->",
        "\"a\" b",
        "",
    ];
    for text in inside {
        assert!(!style_end_outside_string(text), "{text}");
    }
}
