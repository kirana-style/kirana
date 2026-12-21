//! JavaScript operator semantics over fully static values.

use std::sync::Arc;

use kirana_ir::{BinaryOp, Key, LogicalOp, UnaryOp, Value, number_to_css, number_to_js_string};

/// `ToString` for static primitives and CSS-bearing Kirana values; `None` for anything else.
pub fn to_string(value: &Value) -> Option<String> {
    Some(match value {
        Value::Undefined => "undefined".to_owned(),
        Value::Null => "null".to_owned(),
        Value::Bool(value) => value.to_string(),
        Value::Number(number) => number_to_js_string(*number),
        // A copy of the text: `to_string` on a shared string goes through the formatter.
        Value::Str(text) => String::from(&**text),
        Value::Token(token) => token.css.clone(),
        Value::Keyframes(frames) => frames.name.clone(),
        Value::PositionTry(fallback) => fallback.name.clone(),
        Value::CounterStyle(style) => style.name.clone(),
        _ => return None,
    })
}

/// The CSS text a CSS-bearing value writes where it stands alone, as a token's, a theme's, the last
/// of `fallback()` or a `@counter-style` descriptor's: a number in plain decimals
/// ([`number_to_css`]), as a style's bare number is, and anything else as [`to_string`] makes it. A
/// number that reaches CSS through a template literal or `+` is text by then, as JavaScript wrote it.
pub fn css_text(value: &Value) -> Option<String> {
    match value {
        Value::Number(number) => Some(number_to_css(*number)),
        _ => to_string(value),
    }
}

/// The value an object's entries hold under `key`, read as the compiled code reads it: a token key is its CSS
/// text there, as a token compared is, so `shared[ctx.highlight]` finds what `{ [ctx.highlight]: … }`
/// wrote. The last entry under a key wins, as in an object literal.
pub fn property<'v>(entries: &'v [(Key, Value)], key: &str) -> Option<&'v Value> {
    let holds = |own: &Key| {
        if let Key::Str(text) = own {
            return **text == *key;
        }
        matches!(own, Key::Token(token) if token.css == key)
    };
    entries.iter().rev().find(|(own, _)| holds(own)).map(|(_, value)| value)
}

/// `ToNumber` for a primitive: `undefined` and every non-primitive give `NaN`, and callers rule the
/// non-primitives out first.
fn to_number(value: &Value) -> f64 {
    match value {
        Value::Null => 0.0,
        Value::Bool(value) => f64::from(u8::from(*value)),
        Value::Number(number) => *number,
        Value::Str(text) => string_to_number(text),
        _ => f64::NAN,
    }
}

/// ECMAScript's `StringToNumber`: the text, trimmed of JavaScript's white space and line
/// terminators, read as a `StringNumericLiteral`, and `NaN` when it is not one. Rust's own parse
/// is not that: it reads `inf` and `nan` in any case and has no `0x`, `0o` or `0b` form, and
/// `str::trim` keeps a byte order mark and drops U+0085.
fn string_to_number(text: &str) -> f64 {
    let literal = text.trim_matches(js_white_space);
    if literal.is_empty() {
        return 0.0;
    }
    let radix = match literal.get(..2) {
        Some("0x" | "0X") => 16,
        Some("0o" | "0O") => 8,
        Some("0b" | "0B") => 2,
        _ => return decimal(literal),
    };
    non_decimal(&literal[2..], radix)
}

/// `StrWhiteSpaceChar`: `WhiteSpace` (tab, vertical tab, form feed, the byte order mark and every
/// `Space_Separator`) or `LineTerminator`.
fn js_white_space(c: char) -> bool {
    let white_space = matches!(c, '\t' | '\u{B}' | '\u{C}' | '\u{FEFF}' | ' ' | '\u{A0}' | '\u{1680}')
        || matches!(c, '\u{2000}'..='\u{200A}' | '\u{202F}' | '\u{205F}' | '\u{3000}');
    white_space || matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

/// `StrDecimalLiteral`: an optional sign, then `Infinity` spelled so, or ASCII digits with an
/// optional dot (a digit on one side of it at least) and exponent, and no separators. Once the text
/// has that shape, Rust's parse gives the correctly rounded value, as engines do.
fn decimal(literal: &str) -> f64 {
    let unsigned = literal.strip_prefix(['+', '-']).unwrap_or(literal);
    if unsigned == "Infinity" {
        return if literal.starts_with('-') { f64::NEG_INFINITY } else { f64::INFINITY };
    }
    let digits = |text: &str| text.bytes().take_while(u8::is_ascii_digit).count();
    let whole = digits(unsigned);
    let mut rest = &unsigned[whole..];
    let mut fraction = 0;
    if let Some(after) = rest.strip_prefix('.') {
        fraction = digits(after);
        rest = &after[fraction..];
    }
    if whole + fraction == 0 {
        return f64::NAN;
    }
    if let Some(exponent) = rest.strip_prefix(['e', 'E']) {
        let exponent = exponent.strip_prefix(['+', '-']).unwrap_or(exponent);
        rest = &exponent[digits(exponent)..];
        if rest.len() == exponent.len() {
            return f64::NAN;
        }
    }
    if rest.is_empty() { literal.parse().unwrap_or(f64::NAN) } else { f64::NAN }
}

/// `NonDecimalIntegerLiteral` without separators, its digits after the prefix: the integer they
/// write, rounded to the nearest double, ties to even. The leading 61 bits or more are kept exact
/// and the rest only as whether any is set, which is all the rounding needs; past the largest
/// double the scale makes it `Infinity`.
fn non_decimal(digits: &str, radix: u32) -> f64 {
    if digits.is_empty() {
        return f64::NAN;
    }
    let width = radix.trailing_zeros();
    let (mut kept, mut dropped, mut sticky) = (0u64, 0i32, false);
    for c in digits.chars() {
        let Some(digit) = c.to_digit(radix) else { return f64::NAN };
        if kept >> (64 - width) == 0 {
            kept = kept << width | u64::from(digit);
        } else {
            dropped += width as i32;
            sticky |= digit != 0;
        }
    }
    (kept | u64::from(sticky)) as f64 * 2f64.powi(dropped)
}

fn is_primitive(value: &Value) -> bool {
    matches!(value, Value::Undefined | Value::Null | Value::Bool(_) | Value::Number(_) | Value::Str(_))
}

/// A token compared as what the compiled code holds in its place: its CSS text, a string, so a
/// variable token never equals a keyword (`color === "none"`) and two tokens are equal when they
/// are one.
fn compared(value: &Value) -> Value {
    match value {
        Value::Token(token) => Value::str(&token.css),
        other => other.clone(),
    }
}

fn strict_equals(left: &Value, right: &Value) -> Option<bool> {
    let (left, right) = (&compared(left), &compared(right));
    if !is_primitive(left) || !is_primitive(right) {
        return None;
    }
    Some(match (left, right) {
        (Value::Number(a), Value::Number(b)) => a == b,
        _ => left == right,
    })
}

fn loose_equals(left: &Value, right: &Value) -> Option<bool> {
    let (left, right) = (&compared(left), &compared(right));
    if !is_primitive(left) || !is_primitive(right) {
        return None;
    }
    let nullish = |value: &Value| matches!(value, Value::Undefined | Value::Null);
    if nullish(left) || nullish(right) {
        return Some(nullish(left) && nullish(right));
    }
    if std::mem::discriminant(left) == std::mem::discriminant(right) {
        return strict_equals(left, right);
    }
    Some(to_number(left) == to_number(right))
}

/// A binary operator on static values; `None` when the result is not statically defined here.
pub fn binary(operator: BinaryOp, left: &Value, right: &Value) -> Option<Value> {
    Some(match operator {
        BinaryOp::Add => {
            let string_like = |value: &Value| {
                matches!(
                    value,
                    Value::Str(_)
                        | Value::Token(_)
                        | Value::Keyframes(_)
                        | Value::PositionTry(_)
                        | Value::CounterStyle(_)
                )
            };
            if string_like(left) || string_like(right) {
                Value::Str(Arc::from(format!("{}{}", to_string(left)?, to_string(right)?)))
            } else if is_primitive(left) && is_primitive(right) {
                Value::Number(to_number(left) + to_number(right))
            } else {
                return None;
            }
        }
        BinaryOp::Sub | BinaryOp::Mul | BinaryOp::Div | BinaryOp::Rem => {
            if !is_primitive(left) || !is_primitive(right) {
                return None;
            }
            let (a, b) = (to_number(left), to_number(right));
            Value::Number(match operator {
                BinaryOp::Sub => a - b,
                BinaryOp::Mul => a * b,
                BinaryOp::Div => a / b,
                _ => a % b,
            })
        }
        BinaryOp::StrictEq => Value::Bool(strict_equals(left, right)?),
        BinaryOp::StrictNotEq => Value::Bool(!strict_equals(left, right)?),
        BinaryOp::Eq => Value::Bool(loose_equals(left, right)?),
        BinaryOp::NotEq => Value::Bool(!loose_equals(left, right)?),
        // `in` on a static object or array: whether the key is one of its own.
        BinaryOp::In => {
            let key = to_string(left)?;
            Value::Bool(match right {
                Value::Object(entries) => property(entries, &key).is_some(),
                Value::Array(items) => key == "length" || array_index(&key).is_some_and(|index| index < items.len()),
                _ => return None,
            })
        }
        BinaryOp::Lt | BinaryOp::LtEq | BinaryOp::Gt | BinaryOp::GtEq => {
            if !is_primitive(left) || !is_primitive(right) {
                return None;
            }
            if let (Value::Str(a), Value::Str(b)) = (left, right) {
                // JavaScript orders strings by UTF-16 code units, not by code points as UTF-8
                // bytes do: U+FFFF comes after U+10000, whose first unit is a surrogate.
                let order = a.encode_utf16().cmp(b.encode_utf16());
                return Some(Value::Bool(match operator {
                    BinaryOp::Lt => order.is_lt(),
                    BinaryOp::LtEq => order.is_le(),
                    BinaryOp::Gt => order.is_gt(),
                    _ => order.is_ge(),
                }));
            }
            let (a, b) = (to_number(left), to_number(right));
            Value::Bool(match operator {
                BinaryOp::Lt => a < b,
                BinaryOp::LtEq => a <= b,
                BinaryOp::Gt => a > b,
                _ => a >= b,
            })
        }
    })
}

/// The array index a property key names: only the canonical text of one, so `"01"`, `"+0"` and
/// `" 1"` name no element, as in JavaScript, though Rust's parse reads each as a number.
pub(crate) fn array_index(key: &str) -> Option<usize> {
    key.parse::<usize>().ok().filter(|index| index.to_string() == key)
}

/// A unary operator on a static value.
pub fn unary(operator: UnaryOp, argument: &Value) -> Option<Value> {
    Some(match operator {
        UnaryOp::Not => Value::Bool(!argument.truthy()?),
        UnaryOp::Minus => Value::Number(-is_primitive(argument).then(|| to_number(argument))?),
        UnaryOp::Plus => Value::Number(is_primitive(argument).then(|| to_number(argument))?),
        UnaryOp::TypeOf => Value::str(match argument {
            Value::Undefined => "undefined",
            Value::Null | Value::Array(_) | Value::Object(_) => "object",
            Value::Bool(_) => "boolean",
            Value::Number(_) => "number",
            Value::Str(_) | Value::Token(_) => "string",
            Value::Function(_) => "function",
            _ => return None,
        }),
    })
}

/// A logical operator whose left side is static: which side's value results.
pub fn logical_pick_left(operator: LogicalOp, left: &Value) -> Option<bool> {
    Some(match operator {
        LogicalOp::And => !left.truthy()?,
        LogicalOp::Or => left.truthy()?,
        LogicalOp::Coalesce => !matches!(left, Value::Undefined | Value::Null),
    })
}
