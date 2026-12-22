//! A shorthand read back from the longhands it compiled to. `background: red` compiles to nine
//! longhands, eight of them set to what the shorthand gives a component it does not write
//! (`background-image: none` …): a summary shows the shorthand as Lightning CSS writes it, which
//! leaves those out (`background: red`), and a hover names them on one line instead of a rule each.

use std::sync::OnceLock;

use kirana_cascade::{RawValue, declare, longhands_of};
use kirana_shared::FxHashMap;
use lightningcss::rules::CssRule;
use lightningcss::stylesheet::{MinifyOptions, ParserOptions, PrinterOptions, StyleSheet};

/// One shorthand found among a group of longhands set under the same conditions.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Folded {
    /// The shorthand, kebab-case.
    pub property: String,
    /// Its value as Lightning CSS writes it: only the components the longhands set apart from the
    /// shorthand's defaults.
    pub value: String,
    /// The longhands it stands for, as indices into the group, in the group's order.
    pub members: Vec<usize>,
    /// Of those, the ones its value does not write: set to the shorthand's default for them.
    pub unwritten: Vec<usize>,
}

/// Each longhand's shorthands, each with all its longhands.
type Table = FxHashMap<String, Vec<(String, Vec<String>)>>;

/// The shorthands each longhand belongs to, the widest first: `border-top-color` is in `border`,
/// `border-top` and `border-color`.
fn shorthands_of() -> &'static Table {
    static TABLE: OnceLock<Table> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut table = Table::default();
        for shorthand in kirana_css_data::shorthands() {
            let names: Vec<String> =
                longhands_of(shorthand).into_iter().flatten().map(|longhand| longhand.name.to_string()).collect();
            if names.len() < 2 {
                continue;
            }
            for name in &names {
                table.entry(name.clone()).or_default().push(((*shorthand).to_owned(), names.clone()));
            }
        }
        for shorthands in table.values_mut() {
            shorthands.sort_by(|a, b| b.1.len().cmp(&a.1.len()).then_with(|| a.0.cmp(&b.0)));
        }
        table
    })
}

/// The shorthands a group of `(longhand, value)` pairs set under the same conditions reads as, where
/// the shorthand leaves at least one of them unwritten. A shorthand is folded only when every one
/// of its longhands is in the group once, and Lightning CSS writes them as that one shorthand; a
/// longhand belongs to one fold at most, the widest.
pub(crate) fn fold(group: &[(&str, &str)]) -> Vec<Folded> {
    let table = shorthands_of();
    let mut used = vec![false; group.len()];
    let mut out = Vec::new();
    for (index, (property, _)) in group.iter().enumerate() {
        for (shorthand, longhands) in table.get(*property).into_iter().flatten() {
            if used[index] {
                break;
            }
            let members: Option<Vec<usize>> = longhands
                .iter()
                .map(|longhand| {
                    let mut at = group.iter().enumerate().filter(|(_, (name, _))| name == longhand);
                    match (at.next(), at.next()) {
                        (Some((member, _)), None) if !used[member] => Some(member),
                        _ => None,
                    }
                })
                .collect();
            let Some(mut members) = members else { continue };
            members.sort_unstable();
            let Some(value) = compose(shorthand, members.iter().map(|member| group[*member])) else { continue };
            let unwritten: Vec<usize> =
                members.iter().copied().filter(|member| !writes(&value, group[*member].0, group[*member].1)).collect();
            if unwritten.is_empty() {
                continue;
            }
            for member in &members {
                used[*member] = true;
            }
            out.push(Folded { property: shorthand.clone(), value, members, unwritten });
        }
    }
    out
}

/// The value of `shorthand` Lightning CSS writes for the longhands, when it writes them as that one
/// shorthand.
fn compose<'g>(shorthand: &str, longhands: impl Iterator<Item = (&'g str, &'g str)>) -> Option<String> {
    let declarations: Vec<String> = longhands.map(|(property, value)| format!("{property}: {value}")).collect();
    let css = format!("a {{ {} }}", declarations.join("; "));
    StyleSheet::parse(&css, ParserOptions::default()).ok().and_then(|mut sheet| {
        // Unminified, the longhands stay apart, and are no shorthand.
        sheet.minify(MinifyOptions::default()).ok();
        match sheet.rules.0.as_slice() {
            [CssRule::Style(rule)]
                if rule.declarations.declarations.len() == 1
                    && rule.declarations.declarations[0].property_id().name() == shorthand =>
            {
                rule.declarations.declarations[0].value_to_css_string(PrinterOptions::default()).ok()
            }
            _ => None,
        }
    })
}

/// Whether the shorthand's value writes `longhand` as `value`: one of its runs of words, read as the
/// longhand, is that value (`1rem` in `bold 1rem / 1.5 serif` is the `font-size`).
fn writes(shorthand: &str, longhand: &str, value: &str) -> bool {
    let words = words(shorthand);
    (0..words.len()).any(|start| {
        (start + 1..=words.len()).any(|end| {
            let run = words[start..end].join(" ");
            declare(longhand, RawValue::Str(&run))
                .is_ok_and(|expanded| matches!(expanded.declarations.as_slice(), [(_, written)] if &**written == value))
        })
    })
}

/// A value's words at the top level: `url("a b.png") center / cover` is `url("a b.png")`,
/// `center`, `/` and `cover`.
fn words(value: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    let mut start = None;
    for (at, character) in value.char_indices() {
        match (quote, character) {
            (Some(open), _) if character == open => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') => quote = Some(character),
            (None, '(') => depth += 1,
            (None, ')') => depth = depth.saturating_sub(1),
            (None, ' ') if depth == 0 => {
                if let Some(from) = start.take() {
                    out.push(&value[from..at]);
                }
                continue;
            }
            _ => {}
        }
        start.get_or_insert(at);
    }
    out.extend(start.map(|from| &value[from..]));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_keep_functions_and_strings_whole() {
        assert_eq!(words("url(\"a b.png\") center / cover"), ["url(\"a b.png\")", "center", "/", "cover"]);
        assert_eq!(words("'a b'  c"), ["'a b'", "c"]);
        assert!(words("").is_empty());
    }
}
