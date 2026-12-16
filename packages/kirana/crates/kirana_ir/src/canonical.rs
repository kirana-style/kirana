//! The text a definition is known by: what its name is hashed from (theme, keyframes,
//! position-try fallback, counter style, view transition), what the registry compares two
//! definitions of one name by, and the order a namespace object lists its members in.
//!
//! The compiler writes it here, and never takes it from Rust's `Debug`: that text is the
//! toolchain's, and a release that escapes one more character, or renames a variant, would rename
//! every definition that holds it in every build. The shape is the one names have always been hashed
//! from, so each keeps its name: a list is `[a, b]`, a pair `(a, b)`, a string `"…"` with the escapes
//! its implementation lists, and a variant its name.

use std::fmt::Write;

use crate::defs::{TokenValue, TransitionPart};

/// A value written into a definition's canonical text.
pub trait Canonical {
    /// Appends the value's text to `out`.
    fn write_canonical(&self, out: &mut String);
}

/// The canonical text of `value`.
pub fn text<T: Canonical + ?Sized>(value: &T) -> String {
    let mut out = String::new();
    value.write_canonical(&mut out);
    out
}

impl Canonical for str {
    /// In double quotes. A quote, a backslash, a line feed, a carriage return, a tab and NUL are
    /// written `\"`, `\\`, `\n`, `\r`, `\t` and `\0`; every other control character (U+0001 to
    /// U+001F, U+007F to U+009F) as `\u{…}`, its code point in lower-case hex without leading zeros;
    /// every other character as itself.
    fn write_canonical(&self, out: &mut String) {
        // PERF: what needs no escape is copied as one run, found byte by byte: a theme's name is
        // hashed from every value it sets. Every character escaped is ASCII or starts with the byte
        // 0xC2, which the characters up to U+00BF start with as well.
        let mut copied = 0;
        out.push('"');
        for (at, byte) in self.bytes().enumerate() {
            if !matches!(byte, b'"' | b'\\' | 0..=0x1f | 0x7f | 0xc2) {
                continue;
            }
            let character = self[at..].chars().next().expect("a character starts at this byte");
            out.push_str(&self[copied..at]);
            copied = at + character.len_utf8();
            match character {
                '"' => out.push_str("\\\""),
                '\\' => out.push_str("\\\\"),
                '\n' => out.push_str("\\n"),
                '\r' => out.push_str("\\r"),
                '\t' => out.push_str("\\t"),
                '\0' => out.push_str("\\0"),
                '\u{1}'..='\u{1f}' | '\u{7f}'..='\u{9f}' => {
                    // Writing to a `String` cannot fail.
                    let _ = write!(out, "\\u{{{:x}}}", u32::from(character));
                }
                _ => out.push(character),
            }
        }
        out.push_str(&self[copied..]);
        out.push('"');
    }
}

impl Canonical for String {
    fn write_canonical(&self, out: &mut String) {
        self.as_str().write_canonical(out);
    }
}

impl<T: Canonical> Canonical for [T] {
    /// `[a, b]`; `[]` when empty.
    fn write_canonical(&self, out: &mut String) {
        out.push('[');
        let mut separator = "";
        for item in self {
            out.push_str(separator);
            item.write_canonical(out);
            separator = ", ";
        }
        out.push(']');
    }
}

impl<T: Canonical> Canonical for Vec<T> {
    fn write_canonical(&self, out: &mut String) {
        self.as_slice().write_canonical(out);
    }
}

impl<A: Canonical, B: Canonical> Canonical for (A, B) {
    /// `(a, b)`.
    fn write_canonical(&self, out: &mut String) {
        out.push('(');
        self.0.write_canonical(out);
        out.push_str(", ");
        self.1.write_canonical(out);
        out.push(')');
    }
}

impl Canonical for TokenValue {
    /// `Plain("…")`, or `Modes { light: "…", dark: "…" }`.
    fn write_canonical(&self, out: &mut String) {
        match self {
            TokenValue::Plain(css) => {
                out.push_str("Plain(");
                css.write_canonical(out);
                out.push(')');
            }
            TokenValue::Modes { light, dark } => {
                out.push_str("Modes { light: ");
                light.write_canonical(out);
                out.push_str(", dark: ");
                dark.write_canonical(out);
                out.push_str(" }");
            }
        }
    }
}

impl Canonical for TransitionPart {
    /// `Group`, `ImagePair`, `Old` or `New`.
    fn write_canonical(&self, out: &mut String) {
        out.push_str(match self {
            TransitionPart::Group => "Group",
            TransitionPart::ImagePair => "ImagePair",
            TransitionPart::Old => "Old",
            TransitionPart::New => "New",
        });
    }
}
