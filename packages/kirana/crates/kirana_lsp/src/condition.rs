//! The quick fix for a condition written as a style's key (`unknown-condition`): its declarations
//! move into the values of the properties they set, `color: "red", ":hover": { color: "blue" }`
//! becoming `color: { base: "red", ":hover": "blue" }`. The edit is read from the text, and made only
//! where every piece moves as it is written: a wrong edit is worse than none.

use std::path::Path;

use kirana_ir::Value as IrValue;

use crate::Server;
use crate::hover::{import_of, member};
use crate::object::{Entry, Object, Pair, key_name, object_at};
use crate::text::{enclosing, members};

/// A fix: its title, and what it writes over which bytes.
pub(crate) struct Fix {
    pub title: String,
    pub edits: Vec<(usize, usize, String)>,
}

/// The fix for the misplaced condition a diagnostic at `span` is about. Its key is written at the
/// span, in the nearest object around it with an entry there: a string before the key may hold a
/// brace of its own, which opens no object or one without the key, so the search goes outwards. A
/// condition spread into a style is reported on the whole style, which has no key of it to move.
pub(crate) fn fix(server: &Server, path: &Path, text: &str, span: (usize, usize)) -> Option<Fix> {
    let mut before = span.0;
    loop {
        let (open, _) = enclosing(text, before)?;
        let fix = object_at(text, open).and_then(|object| {
            (0..object.entries.len()).find_map(|at| {
                let pair = object.entries[at].pair.filter(|(key, _)| key.0 < span.1 && span.0 < key.1)?;
                moved(server, path, text, &object, at, pair)
            })
        });
        if fix.is_some() {
            return fix;
        }
        before = open;
    }
}

/// The edits that move the entry `at` of the style `object` into its properties; `None` when it is
/// no condition holding a plain style, or when moving it could change what another entry means.
fn moved(server: &Server, path: &Path, text: &str, object: &Object, at: usize, pair: Pair) -> Option<Fix> {
    let (key, value) = pair;
    let key = &text[key.0..key.1];
    let condition = condition_of(server, path, text, key)?;
    let inner = object_at(text, value.0).filter(|inner| inner.close + 1 == value.1 && !inner.commented)?;
    let declared = declarations(server, text, &inner)?;
    // A spread or a key the text does not name may set any of the properties, and its value would be
    // replaced rather than kept.
    let read = |entry: &Entry| {
        let key = key_of(text, entry);
        let named = !key.starts_with("...") && value_of(server, path, text, key).is_some();
        named || is_read(key) || key.starts_with("[select.")
    };
    if !object.entries.iter().all(read) {
        return None;
    }
    let same = |entry: &&Entry| {
        entry.pair.is_some_and(|(other, _)| {
            condition_of(server, path, text, &text[other.0..other.1]).as_ref() == Some(&condition)
        })
    };
    if object.entries.iter().filter(same).count() > 1 {
        return None;
    }
    let mut edits = Vec::new();
    let mut added = Vec::new();
    for (property, written, value) in declared {
        let mut outer = object.entries.iter().filter(|entry| names(server, path, text, entry, &property));
        let Some(entry) = outer.next() else {
            added.push(format!("{written}: {{ {key}: {value} }}"));
            continue;
        };
        // Written twice, the last one wins; written as a shorthand (`{ color }`), it has no value here.
        let ((_, base), None) = (entry.pair?, outer.next()) else { return None };
        match object_at(text, base.0) {
            Some(values) => {
                // `{ … } as const` is no object to add to, and a spread may hold the condition.
                let plain = values.close + 1 == base.1 && values.entries.iter().all(|entry| entry.pair.is_some());
                if !plain || values.entries.iter().any(|entry| same(&entry)) {
                    return None;
                }
                edits.push(append(text, base.0, &values, &format!("{key}: {value}")));
            }
            // `null` removes the property under every condition; as `base` it removes one entry.
            None if &text[base.0..base.1] == "null" => return None,
            None => {
                edits.push((base.0, base.1, format!("{{ base: {}, {key}: {value} }}", &text[base.0..base.1])));
            }
        }
    }
    edits.push(replaced(text, object.entries[at].span, &added));
    let shown = key_name(key).unwrap_or(key);
    Some(Fix { title: format!("Move {shown} into its properties"), edits })
}

/// The declarations of a condition's style, each as `(property in kebab case, its key as written, its
/// value as written)`; `None` unless every entry is a property, written once.
fn declarations<'t>(server: &Server, text: &'t str, object: &Object) -> Option<Vec<(String, &'t str, &'t str)>> {
    let mut out: Vec<(String, &str, &str)> = Vec::new();
    for entry in &object.entries {
        let (key, value) = entry.pair?;
        let written = &text[key.0..key.1];
        let name = key_name(written)?;
        let property = if name.starts_with("--") { name.to_owned() } else { kirana_shared::kebab_case(name) };
        let known = property.starts_with("--")
            || server.project.with_extra_properties(|| kirana_css_data::is_known_property(&property));
        if !known || out.iter().any(|(other, ..)| *other == property) {
            return None;
        }
        out.push((property, written, &text[value.0..value.1]));
    }
    (!out.is_empty()).then_some(out)
}

/// An entry's key as written; the whole entry when it has no value apart from it.
fn key_of<'t>(text: &'t str, entry: &Entry) -> &'t str {
    let key = entry.pair.map_or(entry.span, |(key, _)| key);
    &text[key.0..key.1]
}

/// Whether an entry is written for `property` (kebab case), as `color: …` or the shorthand `color`.
fn names(server: &Server, path: &Path, text: &str, entry: &Entry, property: &str) -> bool {
    value_of(server, path, text, key_of(text, entry)).is_some_and(
        |key| matches!(key, IrValue::Str(name) if *name == *property || kirana_shared::kebab_case(&name) == property),
    )
}

/// Whether a key is a relation's read (`[card.within(":hover")]`).
fn is_read(key: &str) -> bool {
    [".within(", ".parent(", ".after(", ".before(", ".nearest("].iter().any(|read| key.contains(read))
}

/// What identifies the condition a style's key is, however it is written; `None` for a key that is
/// none. A relation's read is known by its own text.
fn condition_of(server: &Server, path: &Path, text: &str, key: &str) -> Option<String> {
    if is_read(key) {
        return Some(key.to_owned());
    }
    match value_of(server, path, text, key) {
        Some(IrValue::Conditions(conditions)) => Some(format!("{conditions:?}")),
        Some(IrValue::Str(written)) => {
            let condition = written.starts_with([':', '[', '@']) && !written.starts_with("::");
            let parsed = kirana_ir::parse_condition_key(&written).ok().filter(|_| condition);
            parsed.map(|parsed| format!("{parsed:?}"))
        }
        _ => None,
    }
}

/// What a key is: its own name, or for a computed one a string, or a name an import binds or this
/// file binds to a string; `None` for any other expression.
fn value_of(server: &Server, path: &Path, text: &str, key: &str) -> Option<IrValue> {
    let computed = key.strip_prefix('[').and_then(|key| key.strip_suffix(']')).map(str::trim);
    let Some(inner) = computed.filter(|inner| !inner.starts_with(['"', '\''])) else {
        return key_name(computed.unwrap_or(key)).map(IrValue::str);
    };
    let chain = members(inner, 0);
    // A call or an expression is not read from its text.
    if chain.last().is_none_or(|(_, end)| *end != inner.len()) {
        return None;
    }
    let names: Vec<&str> = chain.iter().map(|(name, _)| *name).collect();
    if let Some((module, export)) = import_of(text, names[0]) {
        return member(&server.project.import_value(path, module, export), &names[1..]).cloned();
    }
    let bound = text.split_once(&format!("const {inner} = "))?.1;
    let quote = bound.chars().next().filter(|quote| matches!(quote, '"' | '\''))?;
    bound[1..].split(quote).next().map(IrValue::str)
}

/// `entry` added after the last one of `object`, on a line of its own where the last one has one.
fn append(text: &str, open: usize, object: &Object, entry: &str) -> (usize, usize, String) {
    let Some(last) = object.entries.last() else { return (open, object.close + 1, format!("{{ {entry} }}")) };
    (last.span.1, last.span.1, format!(",{}{entry}", separator(text, last.span.0)))
}

/// What stands between the entry at `start` and the one before it: a new line and its indentation
/// when it starts its line, else a space.
fn separator(text: &str, start: usize) -> String {
    let before = &text[..start];
    let indent = &before[before.trim_end_matches([' ', '\t']).len()..];
    if before[..before.len() - indent.len()].ends_with('\n') { format!("\n{indent}") } else { " ".to_owned() }
}

/// The misplaced entry at `span` replaced by the properties only it set, or taken out with one comma
/// and the space before it when it leaves none.
fn replaced(text: &str, span: (usize, usize), added: &[String]) -> (usize, usize, String) {
    if !added.is_empty() {
        return (span.0, span.1, added.join(&format!(",{}", separator(text, span.0))));
    }
    let before = text[..span.0].trim_end();
    let after = &text[span.1..];
    match after.trim_start().strip_prefix(',') {
        Some(rest) => (before.len(), text.len() - rest.len(), String::new()),
        None => (before.strip_suffix(',').map_or(before.len(), str::len), span.1, String::new()),
    }
}
