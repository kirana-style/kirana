use std::sync::Arc;

use kirana_evaluator::ops::{binary, css_text, logical_pick_left, property, to_string, unary};
use kirana_ir::{BinaryOp, Descriptor, Expr, Key, LogicalOp, TokenRef, UnaryOp, Value};

fn num(value: f64) -> Value {
    Value::Number(value)
}

#[test]
fn strings_and_numbers() {
    assert_eq!(to_string(&Value::Handle(Arc::default())), None);
    assert_eq!(binary(BinaryOp::Add, &Value::str("a"), &Value::Array(Arc::default())), None);
    assert_eq!(binary(BinaryOp::Add, &Value::Array(Arc::default()), &Value::str("a")), None);
    assert_eq!(binary(BinaryOp::Add, &num(1.0), &Value::Bool(true)), Some(num(2.0)));
    assert_eq!(binary(BinaryOp::Add, &Value::Null, &Value::Undefined).map(|v| v.truthy()), Some(Some(false)));
    assert_eq!(binary(BinaryOp::Add, &num(1.0), &Value::Array(Arc::default())), None);
    assert_eq!(binary(BinaryOp::Sub, &Value::str(" 3 "), &Value::str("")), Some(num(3.0)));
    assert!(matches!(binary(BinaryOp::Mul, &Value::str("x"), &num(1.0)), Some(Value::Number(n)) if n.is_nan()));
    assert_eq!(binary(BinaryOp::Div, &num(1.0), &Value::Array(Arc::default())), None);
}

#[test]
fn equality_and_comparison() {
    let object = Value::Object(Arc::default());
    assert_eq!(binary(BinaryOp::StrictEq, &object, &object), None);
    assert_eq!(binary(BinaryOp::Eq, &object, &num(1.0)), None);
    assert_eq!(binary(BinaryOp::StrictNotEq, &object, &num(1.0)), None);
    assert_eq!(binary(BinaryOp::NotEq, &object, &num(1.0)), None);
    assert_eq!(binary(BinaryOp::Eq, &Value::Null, &Value::Undefined), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::Eq, &Value::Null, &num(0.0)), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::Eq, &Value::str("1"), &num(1.0)), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::NotEq, &Value::Bool(true), &Value::Bool(true)), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::Lt, &object, &num(1.0)), None);
    assert_eq!(binary(BinaryOp::LtEq, &Value::str("a"), &Value::str("b")), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::GtEq, &Value::Bool(true), &num(1.0)), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::Gt, &Value::Undefined, &num(1.0)), Some(Value::Bool(false)));
}

fn token(css: &str, identity: &str) -> Value {
    Value::Token(Arc::new(TokenRef { css: css.into(), variable: None, identity: identity.into(), deps: vec![] }))
}

/// A token compares as the CSS text the compiled code holds in its place.
#[test]
fn tokens_compare_as_their_text() {
    let ring = token("var(--kvA)", "colors.ring");
    let space = token("2rem", "space.8");
    assert_eq!(binary(BinaryOp::StrictEq, &ring, &Value::str("none")), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::StrictNotEq, &ring, &Value::str("none")), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::StrictEq, &ring, &ring), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::StrictEq, &ring, &space), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::Eq, &space, &Value::str("2rem")), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::Eq, &ring, &Value::Object(Arc::default())), None);
    assert_eq!(unary(UnaryOp::TypeOf, &ring), Some(Value::str("string")));
}

/// A number written as a value of its own is CSS, in plain decimals; anything else is its text.
#[test]
fn css_text_writes_numbers_in_full() {
    assert_eq!(css_text(&num(1e21)).as_deref(), Some("1000000000000000000000"));
    assert_eq!(css_text(&num(1e-7)).as_deref(), Some("0.0000001"));
    assert_eq!(css_text(&token("2rem", "space.8")).as_deref(), Some("2rem"));
    assert_eq!(css_text(&Value::str("1e+21")).as_deref(), Some("1e+21"));
    assert_eq!(css_text(&Value::Handle(Arc::default())), None);
}

/// `in` asks a static object or array for one of its own keys.
#[test]
fn in_reads_own_keys() {
    let object = Value::Object(Arc::new(vec![(Key::Str("base".into()), Value::Undefined)]));
    let array = Value::Array(Arc::new(vec![num(1.0)]));
    assert_eq!(binary(BinaryOp::In, &Value::str("base"), &object), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::In, &Value::str("mira"), &object), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::In, &num(0.0), &array), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::In, &num(1.0), &array), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::In, &Value::str("length"), &array), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::In, &Value::str("x"), &array), Some(Value::Bool(false)));
    assert_eq!(binary(BinaryOp::In, &Value::str("length"), &Value::str("text")), None);
    assert_eq!(binary(BinaryOp::In, &Value::Object(Arc::default()), &object), None);
}

/// A token key, written or read, is the CSS text the compiled code holds in its place: an entry
/// written under `[ctx.highlight]` is found by a read with the same token, and by `in`.
#[test]
fn a_token_key_is_read_by_its_text() {
    let highlight = token("var(--kvA)", "ctx.highlight");
    let Value::Token(written) = &highlight else { unreachable!() };
    let wide = Key::Conditions(Arc::new(vec![]));
    let entries = vec![
        (Key::Token(written.clone()), Value::str("green")),
        (Key::Str("plain".into()), Value::str("teal")),
        (wide, Value::str("blue")),
        (Key::Str("plain".into()), Value::str("navy")),
    ];
    assert_eq!(property(&entries, "var(--kvA)"), Some(&Value::str("green")));
    assert_eq!(property(&entries, "plain"), Some(&Value::str("navy")));
    assert_eq!(property(&entries, "ctx.highlight"), None);
    assert_eq!(property(&entries, ""), None);
    let object = Value::Object(Arc::new(entries));
    assert_eq!(binary(BinaryOp::In, &highlight, &object), Some(Value::Bool(true)));
    assert_eq!(binary(BinaryOp::In, &token("var(--kvB)", "ctx.other"), &object), Some(Value::Bool(false)));
}

#[test]
fn unary_operators() {
    assert_eq!(unary(UnaryOp::Plus, &Value::str("2")), Some(num(2.0)));
    assert_eq!(unary(UnaryOp::Minus, &Value::Array(Arc::default())), None);
    assert_eq!(unary(UnaryOp::Minus, &Value::Undefined).map(|v| v.truthy()), Some(Some(false)));
    assert_eq!(unary(UnaryOp::Plus, &Value::Object(Arc::default())), None);
    assert_eq!(unary(UnaryOp::Not, &Value::unknown("x")), None);
    for (value, name) in [
        (Value::Undefined, "undefined"),
        (Value::Null, "object"),
        (Value::Array(Arc::default()), "object"),
        (Value::Object(Arc::default()), "object"),
        (Value::Bool(true), "boolean"),
        (num(1.0), "number"),
        (Value::str(""), "string"),
        (
            Value::Function(Arc::new(Descriptor {
                captured: vec![],
                params: 0,
                defaults: vec![],
                body: Arc::new(Expr::Value(Value::Null)),
            })),
            "function",
        ),
    ] {
        assert_eq!(unary(UnaryOp::TypeOf, &value), Some(Value::str(name)));
    }
    assert_eq!(unary(UnaryOp::TypeOf, &Value::Handle(Arc::default())), None);
}

#[test]
fn logical_operators() {
    assert_eq!(logical_pick_left(LogicalOp::And, &num(0.0)), Some(true));
    assert_eq!(logical_pick_left(LogicalOp::Or, &num(0.0)), Some(false));
    assert_eq!(logical_pick_left(LogicalOp::Coalesce, &Value::Null), Some(false));
    assert_eq!(logical_pick_left(LogicalOp::Coalesce, &num(0.0)), Some(true));
    assert_eq!(logical_pick_left(LogicalOp::And, &Value::unknown("x")), None);
    assert_eq!(logical_pick_left(LogicalOp::Or, &Value::unknown("x")), None);
}
