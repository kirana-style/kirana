//! Byte-level minification of what the writer prints (KRN-OUT-001, D-044): whitespace, leading zeros,
//! quotes, media range syntax, and a `calc()` that holds only numbers of one unit, folded to the
//! number a browser simplifies it to. It never changes a colour, a value's meaning or a name, so class
//! names, which hash the unminified text, are unaffected.

use kirana_ir::{OpaqueKind, opaque};

/// What the text is, which decides the rules that apply.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Value,
    Selector,
    AtRule,
}

/// Minifies `text` of the given kind. Strings, comments, unquoted `url()`s and escaped characters
/// pass through unchanged.
pub fn compact(text: &str, kind: Kind) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut index = 0;
    // Where the last opaque part ended: its last character is no CSS, so a space after it stays.
    let mut after_part = None;
    while index < bytes.len() {
        if let Some(part) = opaque(text, index) {
            let written = &text[index..part.end];
            let value = part.kind == OpaqueKind::String && kind == Kind::Selector && out.ends_with('=');
            out.push_str(if value && bytes.get(part.end) == Some(&b']') { unquote(written) } else { written });
            index = part.end;
            after_part = Some(index);
            continue;
        }
        let last = out.as_bytes().last().copied();
        let next = bytes.get(index + 1).copied();
        match bytes[index] {
            b' ' if after_part != Some(index) && last.is_some_and(|last| tight_after(last, kind))
                || next.is_some_and(|next| tight_before(next, kind)) => {}
            b'0' if next == Some(b'.')
                && bytes.get(index + 2).is_some_and(u8::is_ascii_digit)
                && !last.is_some_and(|last| last.is_ascii_alphanumeric() || matches!(last, b'.' | b'_'))
                && kind != Kind::Selector => {}
            b'(' if kind == Kind::AtRule
                && let Some((feature, range)) = range(&text[index..]) =>
            {
                out.push_str(range);
                index += feature.len();
                continue;
            }
            // Everything up to the next byte read above.
            _ => {
                let end = bytes[index + 1..]
                    .iter()
                    .position(|byte| matches!(byte, b' ' | b'0' | b'(' | b'"' | b'\'' | b'/' | b'\\'))
                    .map_or(bytes.len(), |offset| index + 1 + offset);
                out.push_str(&text[index..end]);
                index = end;
                continue;
            }
        }
        index += 1;
    }
    out
}

/// Characters after which a space separates nothing. A space after `)` stays: it can separate two
/// component values (`var(--a) var(--b)`).
fn tight_after(character: u8, kind: Kind) -> bool {
    match kind {
        Kind::Value => matches!(character, b',' | b'/' | b'*' | b'('),
        Kind::Selector => matches!(character, b',' | b'>' | b'~' | b'+' | b'('),
        Kind::AtRule => matches!(character, b',' | b':' | b'(' | b'<' | b'>' | b'='),
    }
}

/// Characters before which a space separates nothing. A space before `(` stays: without it a name
/// would become a function (`@container card (…)`, `and (…)`).
fn tight_before(character: u8, kind: Kind) -> bool {
    match kind {
        Kind::Value => matches!(character, b',' | b'/' | b'*' | b')'),
        Kind::Selector => matches!(character, b',' | b'>' | b'~' | b'+' | b')'),
        Kind::AtRule => matches!(character, b',' | b':' | b')' | b'<' | b'>' | b'='),
    }
}

/// An attribute selector's quoted value (`[data-x="y"]`) without its quotes, when it is an identifier.
fn unquote(quoted: &str) -> &str {
    let inner = quoted.get(1..quoted.len() - 1).unwrap_or_default();
    let identifier = inner.starts_with(|first: char| first.is_ascii_alphabetic() || first == '_')
        && inner.chars().all(|character| character.is_ascii_alphanumeric() || character == '_' || character == '-');
    if identifier { inner } else { quoted }
}

/// The feature that opens `text`, `(min-width:` or `(max-width:`, and its range syntax, which the
/// default targets support.
fn range(text: &str) -> Option<(&'static str, &'static str)> {
    [("(min-width:", "(width>="), ("(max-width:", "(width<=")]
        .into_iter()
        .find(|(feature, _)| text.starts_with(feature))
}

/// `value` of `property` with each `calc()` at its top level that holds only numbers folded to one
/// dimension (D-044): `calc(.5rem*-1)` to `-0.5rem`, `calc(calc(4rem + 0rem) + 1rem)` to `5rem`.
/// A browser simplifies such a `calc()` to that number when it parses it (CSS Values 4, 10.10), so the
/// two differ only where a `calc()` is clamped to its property's range and a number outside it is
/// invalid. So the folded value must fit the property's grammar ([`kirana_css_data::grammar::check`]),
/// and a negative result is folded only for a property CSS defines as taking any length
/// ([`takes_negatives`]): MDN's grammars leave some ranges out (`row-gap` is `normal |
/// <length-percentage>`, where browsers refuse a negative), so their accepting a negative proves
/// nothing. `None` when nothing is folded.
///
/// Kept as written: a custom property's value, whose text is its value; a `calc()` inside another
/// function, whose argument ranges the grammar does not judge; one that holds anything but numbers
/// and dimensions of one unit (`%`, `var()`, a keyword, an exponent, two units); one whose result
/// has no unit; and one whose numbers or result a binary floating-point number cannot hold exactly
/// (`.1`, `1rem / 3`), where the browser's arithmetic could round differently from the literal.
pub fn fold_calc(property: &str, value: &str) -> Option<String> {
    if property.starts_with("--") || !value.contains("calc(") {
        return None;
    }
    let bytes = value.as_bytes();
    let mut out = String::with_capacity(value.len());
    let mut last = 0;
    let mut depth = 0usize;
    let mut quote = None;
    let mut negative = false;
    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        match quote {
            Some(open) => {
                if byte == b'\\' {
                    index += 1;
                } else if byte == open {
                    quote = None;
                }
            }
            None if byte == b'"' || byte == b'\'' => quote = Some(byte),
            None if depth == 0
                && value[index..].starts_with("calc(")
                && (index == 0 || matches!(bytes[index - 1], b' ' | b',' | b'/')) =>
            {
                if let Some(end) = closing(bytes, index + 4)
                    && let Some(folded) = evaluate(&value[index + 5..end]).and_then(|number| number.dimension())
                {
                    negative |= folded.starts_with('-');
                    out.push_str(&value[last..index]);
                    out.push_str(&folded);
                    last = end + 1;
                    index = end;
                } else {
                    depth += 1;
                    index += 4;
                }
            }
            None if byte == b'(' => depth += 1,
            None if byte == b')' => depth = depth.saturating_sub(1),
            None => {}
        }
        index += 1;
    }
    if last == 0 || negative && !takes_negatives(property) {
        return None;
    }
    out.push_str(&value[last..]);
    (kirana_css_data::grammar::check(property, &out) == kirana_css_data::grammar::Verdict::Accepted).then_some(out)
}

/// Whether CSS defines `property` as taking a length of either sign: the margins (CSS 2, 8.3), the
/// insets (CSS 2, 9.3.2) and `translate` (CSS Transforms 2), in every physical and logical spelling.
fn takes_negatives(property: &str) -> bool {
    ["margin", "inset"]
        .iter()
        .any(|family| property.strip_prefix(family).is_some_and(|rest| rest.is_empty() || rest.starts_with('-')))
        || matches!(property, "top" | "right" | "bottom" | "left" | "translate")
}

/// The index of the `)` that closes the `(` at `open`.
fn closing(bytes: &[u8], open: usize) -> Option<usize> {
    let mut depth = 0usize;
    for (at, &byte) in bytes.iter().enumerate().skip(open) {
        match byte {
            b'(' => depth += 1,
            b')' => {
                depth -= 1;
                if depth == 0 {
                    return Some(at);
                }
            }
            _ => {}
        }
    }
    None
}

/// A number as decimal digits, `mantissa / 10^scale`, exact, with its unit (`None` for a plain number).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Number {
    mantissa: i128,
    scale: u32,
    unit: Option<String>,
}

/// The most decimals a number may have, and the bound on its numerator over a power of two
/// ([`Number::exact`]): past what a value needs, and small enough that no step of the arithmetic
/// below can overflow an `i128`, the largest product being under 2^64 · 5^6 · 10^12.
const MAX_SCALE: u32 = 6;
const MAX_MANTISSA: i128 = 1 << 32;
/// The most digits a number may be written with.
const MAX_DIGITS: usize = 15;

impl Number {
    /// Whether a binary floating-point number holds this value exactly: its denominator, reduced, is
    /// a power of two, and its numerator is small.
    fn exact(&self) -> bool {
        let five = 5i128.pow(self.scale);
        self.mantissa % five == 0 && (self.mantissa / five).abs() < MAX_MANTISSA
    }

    /// The same value at `scale`, which is at least its own.
    fn at(&self, scale: u32) -> i128 {
        self.mantissa * 10i128.pow(scale - self.scale)
    }

    fn sum(self, other: Number, sign: i128) -> Option<Number> {
        if self.unit != other.unit {
            return None;
        }
        let scale = self.scale.max(other.scale);
        let mantissa = self.at(scale) + sign * other.at(scale);
        Some(Number { mantissa, scale, unit: self.unit }).filter(Number::exact)
    }

    fn product(self, other: Number) -> Option<Number> {
        let unit = match (self.unit, other.unit) {
            (Some(_), Some(_)) => return None,
            (unit, None) | (None, unit) => unit,
        };
        let scale = self.scale + other.scale;
        Some(Number { mantissa: self.mantissa * other.mantissa, scale, unit })
            .filter(|number| number.scale <= MAX_SCALE && number.exact())
    }

    /// `self / other` when the quotient ends within [`MAX_SCALE`] digits.
    fn quotient(self, other: Number) -> Option<Number> {
        if other.unit.is_some() || other.mantissa == 0 {
            return None;
        }
        // `self.mantissa · 10^(other.scale + k) / (other.mantissa · 10^self.scale)`, at scale `k`.
        let numerator = self.mantissa * 10i128.pow(other.scale);
        let denominator = other.mantissa * 10i128.pow(self.scale);
        (0..=MAX_SCALE)
            .find_map(|scale| {
                let scaled = numerator * 10i128.pow(scale);
                (scaled % denominator == 0).then(|| Number {
                    mantissa: scaled / denominator,
                    scale,
                    unit: self.unit.clone(),
                })
            })
            .filter(Number::exact)
    }

    /// The number as a dimension, `-0.5rem`, when it has a unit.
    fn dimension(self) -> Option<String> {
        let unit = self.unit.as_deref()?;
        let (mut mantissa, mut scale) = (self.mantissa, self.scale);
        while scale > 0 && mantissa % 10 == 0 {
            mantissa /= 10;
            scale -= 1;
        }
        let digits = mantissa.unsigned_abs().to_string();
        let sign = if mantissa < 0 { "-" } else { "" };
        let text = if scale == 0 {
            digits
        } else {
            let padded = format!("{digits:0>width$}", width = scale as usize + 1);
            let (whole, fraction) = padded.split_at(padded.len() - scale as usize);
            format!("{whole}.{fraction}")
        };
        Some(format!("{sign}{text}{unit}"))
    }
}

/// The value of a `calc()` body that holds only numbers, dimensions, `+ - * /`, parentheses and
/// nested `calc()`; `None` for anything else, or when a number it holds or computes on the way is
/// not [`Number::exact`], so that a browser's arithmetic in binary floating point is exact too.
fn evaluate(body: &str) -> Option<Number> {
    let mut parser = Parser { bytes: body.as_bytes(), at: 0 };
    let number = parser.sum()?;
    parser.space();
    (parser.at == parser.bytes.len()).then_some(number)
}

struct Parser<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Parser<'_> {
    fn space(&mut self) {
        while self.bytes.get(self.at) == Some(&b' ') {
            self.at += 1;
        }
    }

    /// Terms joined by `+` and `-`, which CSS writes with a space on each side: `1rem -1rem` is two
    /// values side by side, an invalid `calc()` that must stay invalid.
    fn sum(&mut self) -> Option<Number> {
        let mut number = self.product()?;
        loop {
            let before = self.at;
            self.space();
            let sign = match self.bytes.get(self.at) {
                Some(b'+') => 1,
                Some(b'-') => -1,
                _ => {
                    self.at = before;
                    return Some(number);
                }
            };
            if self.at == before || self.bytes.get(self.at + 1) != Some(&b' ') {
                return None;
            }
            self.at += 1;
            number = number.sum(self.product()?, sign)?;
        }
    }

    fn product(&mut self) -> Option<Number> {
        let mut number = self.factor()?;
        loop {
            let before = self.at;
            self.space();
            let operator = match self.bytes.get(self.at) {
                Some(&operator @ (b'*' | b'/')) => operator,
                _ => {
                    // The spaces are the sum's to read.
                    self.at = before;
                    return Some(number);
                }
            };
            self.at += 1;
            let other = self.factor()?;
            number = if operator == b'*' { number.product(other)? } else { number.quotient(other)? };
        }
    }

    fn factor(&mut self) -> Option<Number> {
        self.space();
        let rest = &self.bytes[self.at..];
        let open = if rest.starts_with(b"calc(") { 5 } else { usize::from(rest.first() == Some(&b'(')) };
        if open > 0 {
            self.at += open;
            let number = self.sum()?;
            self.space();
            (self.bytes.get(self.at) == Some(&b')')).then_some(())?;
            self.at += 1;
            return Some(number);
        }
        self.number()
    }

    /// `[+-]digits[.digits][unit]`: a unit of letters only, and no exponent.
    fn number(&mut self) -> Option<Number> {
        let start = self.at;
        if matches!(self.bytes.get(self.at), Some(b'+' | b'-')) {
            self.at += 1;
        }
        let digits = |parser: &mut Self| {
            let from = parser.at;
            while parser.bytes.get(parser.at).is_some_and(u8::is_ascii_digit) {
                parser.at += 1;
            }
            parser.at - from
        };
        let whole = digits(self);
        let mut fraction = 0;
        if self.bytes.get(self.at) == Some(&b'.') {
            self.at += 1;
            fraction = digits(self);
            (fraction > 0).then_some(())?;
        }
        (whole + fraction > 0 && whole + fraction <= MAX_DIGITS && fraction as u32 <= MAX_SCALE).then_some(())?;
        let mut mantissa: i128 = 0;
        for &byte in self.bytes[start..self.at].iter().filter(|byte| byte.is_ascii_digit()) {
            mantissa = mantissa * 10 + i128::from(byte - b'0');
        }
        if self.bytes[start] == b'-' {
            mantissa = -mantissa;
        }
        let unit_start = self.at;
        while self.bytes.get(self.at).is_some_and(u8::is_ascii_alphabetic) {
            self.at += 1;
        }
        let unit = &self.bytes[unit_start..self.at];
        // `1e3` is a number with an exponent, not the unit `e3`; `%` and the like are not letters.
        if unit.first() == Some(&b'e') && self.bytes.get(unit_start + 1).is_some_and(|byte| !byte.is_ascii_alphabetic())
            || self
                .bytes
                .get(self.at)
                .is_some_and(|byte| byte.is_ascii_alphanumeric() || *byte == b'%' || *byte == b'_')
        {
            return None;
        }
        let number = Number {
            mantissa,
            scale: fraction as u32,
            unit: (!unit.is_empty()).then(|| String::from_utf8_lossy(unit).into_owned()),
        };
        number.exact().then_some(number)
    }
}

#[cfg(test)]
mod tests {
    use super::fold_calc;

    fn folded(property: &str, value: &str) -> Option<String> {
        fold_calc(property, value)
    }

    #[test]
    fn folds_a_calc_of_numbers_of_one_unit() {
        assert_eq!(folded("translate", "calc(.5rem*-1) 0").as_deref(), Some("-0.5rem 0"));
        assert_eq!(folded("margin-inline", "calc(.25rem * -1)").as_deref(), Some("-0.25rem"));
        assert_eq!(folded("scroll-margin-block-start", "calc(calc(4rem + 0rem) + 1rem)").as_deref(), Some("5rem"));
        assert_eq!(folded("top", "calc(1rem - -1rem)").as_deref(), Some("2rem"));
        assert_eq!(folded("width", "calc(1rem / 4)").as_deref(), Some("0.25rem"));
        assert_eq!(folded("width", "calc(2 * (.5rem + 1.5rem))").as_deref(), Some("4rem"));
        assert_eq!(folded("width", "calc(+3px)").as_deref(), Some("3px"));
        assert_eq!(folded("margin-top", "calc(0rem * -1)").as_deref(), Some("0rem"));
        assert_eq!(folded("transition-duration", "calc(150ms*2)").as_deref(), Some("300ms"));
        // Each top-level `calc()` on its own: one that cannot fold stays.
        assert_eq!(folded("margin", "calc(1px*2) calc(var(--x)*2)").as_deref(), Some("2px calc(var(--x)*2)"));
        assert_eq!(folded("inset", "calc(100% - 1px),calc(1px*2)"), None);
    }

    #[test]
    fn folds_a_negative_only_where_css_takes_one() {
        // A `calc()` is clamped to the property's range; the bare negative would be invalid. `gap`'s
        // and `scroll-padding-top`'s grammars accept one, but browsers do not.
        for property in [
            "padding",
            "padding-inline-start",
            "gap",
            "width",
            "max-height",
            "flex-basis",
            "border-top-width",
            "border-radius",
            "font-size",
            "outline-width",
            "column-width",
            "perspective",
            "scroll-padding-top",
            "background-size",
            "letter-spacing",
            "margin-trim",
            "inset-area",
        ] {
            assert_eq!(folded(property, "calc(.5rem*-1)"), None, "{property}");
        }
        for property in ["padding", "gap", "width", "border-radius", "scroll-padding-top", "letter-spacing"] {
            assert!(folded(property, "calc(.5rem*2)").is_some(), "{property}");
        }
        for property in [
            "margin",
            "margin-top",
            "margin-inline-end",
            "inset",
            "inset-block-start",
            "top",
            "right",
            "bottom",
            "left",
            "translate",
        ] {
            assert_eq!(folded(property, "calc(.5rem*-1)").as_deref(), Some("-0.5rem"), "{property}");
        }
        // One negative result keeps every `calc()` of the value.
        assert_eq!(folded("gap", "calc(1px*2) calc(1px*-2)"), None);
        assert!(!super::takes_negatives("margins") && !super::takes_negatives("insetx"));
    }

    #[test]
    fn keeps_every_other_calc() {
        for (property, value) in [
            // A custom property's text is its value; another property the data cannot judge.
            ("--gap", "calc(1px*2)"),
            ("not-a-property", "calc(1px*2)"),
            // Inside another function, whose argument ranges the grammar does not judge.
            ("transform", "translateX(calc(1px*2))"),
            ("filter", "blur(calc(1px*-1))"),
            // Anything but numbers of one unit.
            ("width", "calc(100% - 1px)"),
            ("width", "calc(50%*2)"),
            ("width", "calc(1rem + 1px)"),
            ("width", "calc(1px*1px)"),
            ("width", "calc(1px/1px)"),
            ("width", "calc(var(--x)*2)"),
            ("width", "calc(infinity*1px)"),
            ("width", "calc(1e3px)"),
            ("width", "calc(1px2)"),
            ("width", "calc(1px_)"),
            ("width", "calc(.px)"),
            ("width", "calc(1.px)"),
            ("width", "calc(1px"),
            ("width", "calc((1px)"),
            ("width", "calc(1px) x"),
            // `+` and `-` need a space on each side.
            ("width", "calc(1rem -1rem)"),
            ("width", "calc(1rem- 1rem)"),
            // No unit to fold to.
            ("z-index", "calc(2*3)"),
            // What a binary floating-point number does not hold exactly, on the way or at the end.
            ("width", "calc(.1rem*3)"),
            ("width", "calc(1rem/3)"),
            ("width", "calc(1rem/5*5)"),
            ("width", "calc(1rem/0)"),
            ("width", "calc(4294967296px*1)"),
            ("width", "calc(65536px*65536)"),
            ("width", "calc(.0000001px)"),
            ("width", "calc(.5px*.0625*.0625)"),
            ("width", "calc(1px/.015625/.015625/.015625/.015625/.015625/.015625)"),
            ("width", "calc(1px/.2)"),
            ("width", "calc(9999999999999999px)"),
            // Parentheses that do not close, a term missing, a group that holds no number.
            ("width", "calc((1px 2px))"),
            ("width", "calc(1px + )"),
            ("width", "calc((var(--x)))"),
            // In a string, and not a `calc()` of its own.
            ("content", "\"calc(1px*2)\""),
            ("font-family", "'a\\'calc(1px*2)'"),
            ("width", "xcalc(1px*2)"),
            ("width", "1px"),
        ] {
            assert_eq!(folded(property, value), None, "{property}: {value}");
        }
    }
}
