//! A string becomes a number as JavaScript's `StringToNumber` makes it, and strings compare as
//! JavaScript compares them. Every expected value in these tables is the one Node 24 printed for
//! the same expression.

use kirana_evaluator::ops::{binary, unary};
use kirana_ir::{BinaryOp, UnaryOp, Value};

/// `+text` folded, against what JavaScript gives for it.
fn assert_converts(text: &str, expected: f64) {
    let Some(Value::Number(folded)) = unary(UnaryOp::Plus, &Value::str(text)) else {
        panic!("+{text:?} does not fold to a number");
    };
    // Bit for bit, so `-0` is told from `0`; every `NaN` is one.
    let same = folded.to_bits() == expected.to_bits() || (folded.is_nan() && expected.is_nan());
    assert!(same, "+{text:?} folds to {folded:?}, JavaScript gives {expected:?}");
}

#[test]
fn a_string_becomes_the_number_javascript_reads() {
    let table: &[(&str, f64)] = &[
        ("", 0.0),
        (" ", 0.0),
        ("\u{9}\u{A}\u{B}\u{C}\u{D} 42 \u{D}\u{A}", 42.0),
        ("\u{FEFF}", 0.0),
        ("3\u{FEFF}", 3.0),
        ("\u{FEFF}3\u{FEFF}", 3.0),
        (" 3", 3.0),
        ("\u{A0}3", 3.0),
        ("\u{1680}3", 3.0),
        ("\u{2000}3", 3.0),
        ("\u{2001}3", 3.0),
        ("\u{2002}3", 3.0),
        ("\u{2003}3", 3.0),
        ("\u{2004}3", 3.0),
        ("\u{2005}3", 3.0),
        ("\u{2006}3", 3.0),
        ("\u{2007}3", 3.0),
        ("\u{2008}3", 3.0),
        ("\u{2009}3", 3.0),
        ("\u{200A}3", 3.0),
        ("\u{202F}3", 3.0),
        ("\u{205F}3", 3.0),
        ("\u{3000}3", 3.0),
        ("\u{9}3", 3.0),
        ("\u{B}3", 3.0),
        ("\u{C}3", 3.0),
        ("\u{FEFF}3", 3.0),
        ("\u{A}3", 3.0),
        ("\u{D}3", 3.0),
        ("\u{2028}3", 3.0),
        ("\u{2029}3", 3.0),
        ("\u{85}3", f64::NAN),
        ("\u{180E}3", f64::NAN),
        ("\u{200B}3", f64::NAN),
        ("\u{1C}3", f64::NAN),
        ("\u{1F}3", f64::NAN),
        ("\u{2060}3", f64::NAN),
        ("Infinity", f64::INFINITY),
        ("+Infinity", f64::INFINITY),
        ("-Infinity", f64::NEG_INFINITY),
        (" -Infinity\u{A}", f64::NEG_INFINITY),
        ("infinity", f64::NAN),
        ("INFINITY", f64::NAN),
        ("inf", f64::NAN),
        ("-inf", f64::NAN),
        ("+inf", f64::NAN),
        ("Inf", f64::NAN),
        ("NaN", f64::NAN),
        ("nan", f64::NAN),
        ("Infinityx", f64::NAN),
        ("- Infinity", f64::NAN),
        ("Infinity1", f64::NAN),
        ("0", 0.0),
        ("-0", -0.0),
        ("+0", 0.0),
        ("00", 0.0),
        ("007", 7.0),
        ("010", 10.0),
        ("1.", 1.0),
        (".5", 0.5),
        ("-.5", -0.5),
        ("+.5e1", 5.0),
        ("1e3", 1000.0),
        ("1E3", 1000.0),
        ("1e+3", 1000.0),
        ("1e-3", 0.001),
        ("1.5e-3", 0.0015),
        ("-1.e2", -100.0),
        (".", f64::NAN),
        ("+", f64::NAN),
        ("-", f64::NAN),
        ("e3", f64::NAN),
        ("1e", f64::NAN),
        ("1e+", f64::NAN),
        ("1.2.3", f64::NAN),
        ("1_000", f64::NAN),
        ("1n", f64::NAN),
        ("- 1", f64::NAN),
        ("+-1", f64::NAN),
        ("--1", f64::NAN),
        ("1 2", f64::NAN),
        ("0.1", 0.1),
        ("123456789012345678901234567890", 1.2345678901234568e+29),
        ("1e400", f64::INFINITY),
        ("-1e400", f64::NEG_INFINITY),
        ("1e-400", 0.0),
        ("-1e-400", -0.0),
        ("4.9e-324", 5e-324),
        ("2.4703282292062328e-324", 5e-324),
        ("2.4703282292062327e-324", 0.0),
        ("0.30000000000000004", 0.30000000000000004),
        ("9007199254740993", 9007199254740992.0),
        ("\u{FF11}", f64::NAN),
        ("\u{663}", f64::NAN),
        ("1\u{A0}", 1.0),
        ("12px", f64::NAN),
        ("1,5", f64::NAN),
        ("0x10", 16.0),
        ("0X10", 16.0),
        ("0xff", 255.0),
        ("0xFF", 255.0),
        ("0xaBc", 2748.0),
        ("0x", f64::NAN),
        ("0x_1", f64::NAN),
        ("0x1_0", f64::NAN),
        ("-0x10", f64::NAN),
        ("+0x10", f64::NAN),
        (" 0x10 ", 16.0),
        ("0x10.5", f64::NAN),
        ("0xg", f64::NAN),
        ("0x10n", f64::NAN),
        ("0b101", 5.0),
        ("0B11", 3.0),
        ("0b2", f64::NAN),
        ("0b", f64::NAN),
        ("-0b1", f64::NAN),
        ("0o17", 15.0),
        ("0O17", 15.0),
        ("0o8", f64::NAN),
        ("0o", f64::NAN),
        ("+0o1", f64::NAN),
        ("00x10", f64::NAN),
        ("0x 1", f64::NAN),
        ("0x0000000000000000000000000001", 1.0),
        ("0x1fffffffffffff", 9007199254740991.0),
        ("0x20000000000001", 9007199254740992.0),
        ("0x20000000000003", 9007199254740996.0),
        ("0x10000000000000800", 18446744073709552000.0),
        ("0x10000000000000801", 18446744073709556000.0),
        ("0x10000000000000000000000000001", 5.192296858534828e+33),
        ("0b111111111111111111111111111111111111111111111111111111", 18014398509481984.0),
        ("0b100000000000000000000000000000000000000000000000000001000000000000000000001", 1.8889465931478585e+22),
        ("0o777777777777777777777777777777", 1.2379400392853803e+27),
    ];
    for &(text, expected) in table {
        assert_converts(text, expected);
    }
}

/// Integers longer than a double holds, in hex: rounded once, and past the largest double, `Infinity`.
#[test]
fn a_long_hex_integer_rounds_once() {
    for (text, expected) in [
        (format!("0x1{}", "0".repeat(255)), 1.1235582092889474e+307),
        (format!("0x1{}", "0".repeat(256)), f64::INFINITY),
        (format!("0x{}", "f".repeat(256)), f64::INFINITY),
        (format!("0x{}", "F".repeat(300)), f64::INFINITY),
    ] {
        assert_converts(&text, expected);
    }
}

/// Two strings are ordered by their UTF-16 code units.
#[test]
fn strings_order_by_code_units() {
    let table: &[(&str, &str, bool, bool, bool, bool)] = &[
        ("\u{FFFF}", "\u{10000}", false, false, true, true),
        ("\u{10000}", "\u{FFFF}", true, true, false, false),
        ("\u{E000}", "\u{1F600}", false, false, true, true),
        ("\u{1F600}", "\u{E000}", true, true, false, false),
        ("a", "b", true, true, false, false),
        ("b", "a", false, false, true, true),
        ("a", "a", false, true, false, true),
        ("", "a", true, true, false, false),
        ("ab", "a", false, false, true, true),
        ("Z", "a", true, true, false, false),
        ("\u{E9}", "\u{10000}", true, true, false, false),
    ];
    for &(left, right, lt, lt_eq, gt, gt_eq) in table {
        let (left_value, right_value) = (Value::str(left), Value::str(right));
        for (operator, expected) in
            [(BinaryOp::Lt, lt), (BinaryOp::LtEq, lt_eq), (BinaryOp::Gt, gt), (BinaryOp::GtEq, gt_eq)]
        {
            assert_eq!(
                binary(operator, &left_value, &right_value),
                Some(Value::Bool(expected)),
                "{left:?} {operator:?} {right:?}"
            );
        }
    }
}

/// A string beside a number is converted the same way for `==`, `<` and `>`.
#[test]
fn comparisons_convert_the_string() {
    let equal: &[(&str, f64, bool)] = &[
        ("0x10", 16.0, true),
        ("\u{FEFF}3", 3.0, true),
        ("inf", f64::INFINITY, false),
        ("Infinity", f64::INFINITY, true),
        ("", 0.0, true),
        (" \u{A}", 0.0, true),
        ("0b11", 3.0, true),
        ("-0x10", -16.0, false),
    ];
    for &(text, number, expected) in equal {
        let (text_value, number_value) = (Value::str(text), Value::Number(number));
        assert_eq!(
            binary(BinaryOp::Eq, &text_value, &number_value),
            Some(Value::Bool(expected)),
            "{text:?} == {number}"
        );
        assert_eq!(
            binary(BinaryOp::NotEq, &number_value, &text_value),
            Some(Value::Bool(!expected)),
            "{number} != {text:?}"
        );
    }
    let ordered: &[(&str, f64, bool, bool)] = &[
        ("0x10", 15.0, false, true),
        ("inf", 1e+308, false, false),
        ("\u{FEFF}3", 2.0, false, true),
        ("0o10", 9.0, true, false),
    ];
    for &(text, number, lt, gt) in ordered {
        let (text_value, number_value) = (Value::str(text), Value::Number(number));
        assert_eq!(binary(BinaryOp::Lt, &text_value, &number_value), Some(Value::Bool(lt)), "{text:?} < {number}");
        assert_eq!(binary(BinaryOp::Gt, &text_value, &number_value), Some(Value::Bool(gt)), "{text:?} > {number}");
    }
}

/// `key in [10, 20]`: only an index's canonical text names an element.
#[test]
fn only_a_canonical_index_is_in_an_array() {
    let array = Value::Array(std::sync::Arc::new(vec![Value::Number(10.0), Value::Number(20.0)]));
    let table: &[(&str, bool)] = &[
        ("0", true),
        ("1", true),
        ("2", false),
        ("01", false),
        ("+0", false),
        ("-0", false),
        ("1.0", false),
        (" 1", false),
        ("1e0", false),
        ("0x1", false),
        ("length", true),
        ("00", false),
    ];
    for &(key, expected) in table {
        assert_eq!(binary(BinaryOp::In, &Value::str(key), &array), Some(Value::Bool(expected)), "{key:?} in [10, 20]");
    }
}
