//! A number the evaluator turns into text is what JavaScript makes of it at run time, exponent and
//! all: a template literal, `+` with a string and a key read it so.

use std::sync::Arc;

use kirana_evaluator::ops::{binary, to_string};
use kirana_ir::{BinaryOp, Key, Value};

#[test]
fn a_number_becomes_text_as_javascript_writes_it() {
    for (number, expected) in [
        (1e21, "1e+21"),
        (1.5e21, "1.5e+21"),
        (-1e21, "-1e+21"),
        (1e-7, "1e-7"),
        (1.5e-7, "1.5e-7"),
        (999999999999999900000.0, "999999999999999900000"),
        (0.000001, "0.000001"),
        (-0.0, "0"),
    ] {
        assert_eq!(to_string(&Value::Number(number)).as_deref(), Some(expected), "{number:?}");
    }
}

#[test]
fn concatenation_writes_the_exponent() {
    assert_eq!(binary(BinaryOp::Add, &Value::str("f"), &Value::Number(1e21)), Some(Value::str("f1e+21")));
    assert_eq!(binary(BinaryOp::Add, &Value::Number(1e-7), &Value::str("px")), Some(Value::str("1e-7px")));
}

#[test]
fn a_key_is_the_text_javascript_writes() {
    let object = Value::Object(Arc::new(vec![(Key::Str(Arc::from("1e-7")), Value::Null)]));
    assert_eq!(binary(BinaryOp::In, &Value::Number(1e-7), &object), Some(Value::Bool(true)));
}
