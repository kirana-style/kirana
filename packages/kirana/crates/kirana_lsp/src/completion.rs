//! Completion (KRN-DX-005), where TypeScript cannot help: condition keys in ladder order,
//! `select.*` targets, a property's keyword values, the imported tokens a property takes with their
//! values, and utility strings from the configured grammar. Property names, and a token's keys once
//! its group is typed, are TypeScript's, through `@kirana-style/core`'s types (D-007).

use std::path::Path;
use std::sync::Arc;

use kirana_config::{ExportSource, Grammar, Rule, Variant};
use kirana_css_data::grammar::{Verdict, check};
use kirana_ir::{Api, Key, TokenRef, TokenValue, Value as IrValue};
use kirana_project::{SCRIPT_EXTENSIONS, split_light_dark};
use serde_json::{Value, json};

use crate::hover::imports;
use crate::navigation::inert_in;
use crate::object::member_text;
use crate::text::{LineIndex, Slot, enclosing, enclosing_call, is_word, slot_of, string_at};
use crate::{Server, document_position};

/// LSP completion item kinds used here.
const KEYWORD: u32 = 14;
const PROPERTY: u32 = 10;
const VALUE: u32 = 12;
const COLOR: u32 = 16;
const METHOD: u32 = 2;

/// The CSS-wide keywords every property accepts.
const WIDE: &[&str] = &["inherit", "initial", "unset", "revert", "revert-layer"];

pub(crate) fn complete(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let index = LineIndex::new(&text);
    if text[..offset].trim_end_matches(|c: char| c.is_ascii_alphabetic()).ends_with("select.") {
        let start =
            offset - text[..offset].len() + text[..offset].trim_end_matches(|c: char| c.is_ascii_alphabetic()).len();
        let range = index.range(start, offset);
        return Ok(json!([
            item(
                "descendant",
                METHOD,
                "select.descendant(target): every matching descendant",
                &range,
                "descendant(\"$1\")"
            ),
            item("child", METHOD, "select.child(target): direct children only", &range, "child(\"$1\")"),
        ]));
    }
    // In a component an attribute's quotes hold code (`:sx="css({ gap: })"`), so it is asked first.
    let string = string_at(&text, offset);
    let script = path.extension().is_some_and(|extension| SCRIPT_EXTENSIONS.iter().any(|known| extension == *known));
    let found = if script && string.is_some() { Value::Null } else { tokens(server, &path, &text, offset, script) };
    let Some((start, _, _)) = string.filter(|_| found.is_null()) else { return Ok(found) };
    let range = index.range(start, offset);
    let typed = &text[start..offset];
    if is_utility_string(&text, start - 1) {
        return Ok(match &server.project.config().utilities {
            Some(grammar) => utilities(server, &path, grammar, typed, &index, offset),
            None => Value::Null,
        });
    }
    // The trigger characters fire in every string: only a style's are completed.
    if !in_style(server, &path, &text, start - 1) {
        return Ok(Value::Null);
    }
    Ok(match slot_of(&text, start - 1) {
        Slot::Key { nested } => conditions(nested, &range),
        Slot::Value { property } => values(&property, &range),
        Slot::Other => Value::Null,
    })
}

fn item(label: &str, kind: u32, detail: &str, range: &lsp_types::Range, insert: &str) -> Value {
    json!({
        "label": label,
        "kind": kind,
        "detail": detail,
        "insertTextFormat": if insert.contains('$') { 2 } else { 1 },
        "textEdit": { "range": range, "newText": insert },
    })
}

/// An item whose detail is the CSS it stands for (a token's value, a utility's declarations): the
/// detail is on its row as well, where an editor draws label details, so a list reads without
/// stepping through it. An editor that draws none shows the detail for the focused item, as before.
fn valued(label: &str, kind: u32, detail: &str, range: &lsp_types::Range, insert: &str) -> Value {
    let mut entry = item(label, kind, detail, range, insert);
    entry["labelDetails"] = json!({ "description": detail });
    entry
}

/// Whether the string opened at `quote` is an `sx` utility string (`sx="…"`, `sx={"…"}`, or a string
/// in an `sx` array).
fn is_utility_string(text: &str, quote: usize) -> bool {
    let before = text[..quote].trim_end();
    before.ends_with("sx=") || before.ends_with("sx={") || {
        // Inside `sx={[…]}`: the nearest unclosed `[` follows `sx={`.
        let mut depth = 0usize;
        let mut found = false;
        for (index, byte) in before.bytes().enumerate().rev() {
            let opening = matches!(byte, b'[' | b'(' | b'{');
            if matches!(byte, b']' | b')' | b'}') {
                depth += 1;
            } else if opening && depth > 0 {
                depth -= 1;
            } else if byte == b'[' {
                found = before[..index].trim_end().ends_with("sx={");
                break;
            } else if opening || byte == b'>' || byte == b';' {
                break;
            }
        }
        found
    }
}

/// Whether the string opened at `quote` is in a style: in the arguments of a call that takes style
/// objects (`css()`, `recipe()`, `keyframes()`, `positionTry()`, `viewTransition()`), through the
/// objects and arrays between, and not inside another call (`css({ width: t("a", "…") })`). The
/// call is read from the text, which mid-edit often does not compile; one the compiler recorded as
/// a site under another name (`import { css as style }`) counts too.
fn in_style(server: &Server, path: &Path, text: &str, quote: usize) -> bool {
    let Some((callee, start)) = enclosing_call(text, quote) else { return false };
    let name = callee.rsplit('.').next().unwrap_or(callee);
    matches!(
        Api::from_export(name),
        Some(Api::Css | Api::Recipe | Api::Keyframes | Api::PositionTry | Api::ViewTransition)
    ) || server.sites(path).iter().any(|site| site.span.start as usize == start)
}

/// The keys a string can be where it is: inside a property's value, `base` and the condition keys,
/// ordered as the precedence ladder ranks them (D-014): pseudo-classes by strength, attributes, then
/// at-rules. Anywhere else a condition does not compile (`unknown-condition`): there a string key is
/// a pseudo-element, and a property's name is TypeScript's to complete.
fn conditions(nested: bool, range: &lsp_types::Range) -> Value {
    let mut items: Vec<(u8, Value)> = Vec::new();
    for name in kirana_css_data::pseudo_selectors() {
        let element = name.starts_with("::");
        if element == nested {
            continue;
        }
        let rank = if element { 0 } else { 10 + kirana_css_data::pseudo_class_rank(name) };
        let detail = if element { "pseudo-element: a style object for it" } else { "pseudo-class condition" };
        let mut entry = item(name, if element { PROPERTY } else { KEYWORD }, detail, range, name);
        entry["sortText"] = json!(format!("{:03}{name}", 255 - rank));
        items.push((rank, entry));
    }
    if !nested {
        return Value::Array(items.into_iter().map(|(_, entry)| entry).collect());
    }
    for (label, insert, detail) in [
        ("[data-…]", "[data-${1:state}=\"${2:open}\"]", "attribute condition"),
        ("[aria-…]", "[aria-${1:expanded}=\"${2:true}\"]", "attribute condition"),
        ("@media", "@media (${1:width >= 48rem})", "media query (an at-rule: below every selector condition)"),
        ("@container", "@container (${1:width >= 24rem})", "container query"),
        ("@supports", "@supports (${1:display: grid})", "feature query"),
    ] {
        let mut entry = item(label, KEYWORD, detail, range, insert);
        entry["sortText"] = json!(format!("5{label}"));
        items.push((5, entry));
    }
    let mut base = item("base", KEYWORD, "the value when no condition matches", range, "base");
    base["sortText"] = json!("0base");
    items.push((0, base));
    Value::Array(items.into_iter().map(|(_, entry)| entry).collect())
}

/// Keyword values for a property, plus the CSS-wide keywords (and `transparent`/`currentcolor` for
/// a colour property).
fn values(property: &str, range: &lsp_types::Range) -> Value {
    let mut items: Vec<Value> = kirana_css_data::keywords(property)
        .iter()
        .map(|keyword| item(keyword, VALUE, property, range, keyword))
        .collect();
    if property.contains("color") || property == "fill" || property == "stroke" {
        for keyword in ["transparent", "currentcolor"] {
            items.push(item(keyword, COLOR, property, range, keyword));
        }
    }
    for keyword in WIDE {
        let mut entry = item(keyword, VALUE, "CSS-wide keyword", range, keyword);
        entry["sortText"] = json!(format!("z{keyword}"));
        items.push(entry);
    }
    Value::Array(items)
}

/// The tokens a property's value can be, where nothing or the start of a name is typed: those of the
/// groups the document imports, as it would write them (`spacing[4]`), each with its value. After a
/// group's name (`spacing.`) TypeScript lists the keys, so nothing is offered there twice.
fn tokens(server: &Server, path: &Path, text: &str, offset: usize, script: bool) -> Value {
    let typed = text[..offset].bytes().rev().take_while(|byte| is_word(*byte)).count();
    let start = offset - typed;
    // Before the rest of a name, a member or a call, an item would be written into what is there.
    let followed =
        text[offset..].starts_with(|c: char| matches!(c, '.' | '[' | '(' | '_' | '$') || c.is_alphanumeric());
    let property = match slot_of(text, start) {
        Slot::Value { property } if !followed && !text[start..].starts_with(|c: char| c.is_ascii_digit()) => property,
        _ => return Value::Null,
    };
    // A key that is no property (a recipe's variant, chosen by name) holds no CSS value, and a value
    // outside a style is TypeScript's alone.
    let choices = enclosing(text, start).and_then(|(_, key)| key).is_some_and(|key| key == "defaultVariants");
    let known = server.project.with_extra_properties(|| kirana_css_data::is_known_property(&property));
    if choices || !(known || property.starts_with("--")) || !in_style(server, path, text, start) {
        return Value::Null;
    }
    // A line comment holds its end too.
    let inside = |from: usize, to: usize| from < start && start < to + usize::from(text[from..].starts_with("//"));
    if inert_in(path, text).into_iter().any(|(from, to)| inside(from, to)) {
        return Value::Null;
    }
    let quote = if script { '"' } else { '\'' };
    let mut found = Vec::new();
    for (local, module, export) in imports(text) {
        members(&server.project.import_value(path, module, export), local.to_owned(), quote, &mut found);
    }
    let range = LineIndex::new(text).range(start, offset);
    let session = server.tokens();
    // A word the grammar does not know could be anything, except where only a colour can be.
    let colour_only =
        check(&property, "#000") == Verdict::Accepted && matches!(check(&property, "1px"), Verdict::Rejected { .. });
    let mut items: Vec<Value> = Vec::new();
    for (name, token) in found {
        // The token as declared: a variable's own text is only its `var()`.
        let declared = session.named(&token.identity).find(|info| info.variable || info.value == token.css);
        let side = |own: Option<&String>, dark: bool| {
            plain(server, own.or(declared.map(|info| &info.value)).unwrap_or(&token.css), dark)
        };
        let light = side(declared.and_then(|info| info.light.as_ref()), false);
        let dark = side(declared.and_then(|info| info.dark.as_ref()), true);
        let fits = match check(&property, &light) {
            Verdict::Accepted => true,
            Verdict::Unchecked => !colour_only,
            Verdict::Rejected { .. } => false,
        };
        if !fits {
            continue;
        }
        let detail = if light == dark { light.clone() } else { format!("{light} / {dark}") };
        let colour = crate::diagram::hex(&light);
        let mut entry = valued(&name, if colour.is_some() { COLOR } else { VALUE }, &detail, &range, &name);
        // `$` in a name is no snippet's.
        entry["insertTextFormat"] = json!(1);
        entry["sortText"] = json!(format!("0{:05}", items.len()));
        // Editors draw a swatch for a colour written in hex, whatever the token's own notation.
        if let Some(colour) = colour {
            entry["documentation"] = json!(colour);
        }
        items.push(entry);
    }
    if items.is_empty() { Value::Null } else { Value::Array(items) }
}

/// A token's value with the tokens it reads written out, in one colour mode: `calc(0.75rem * 0.6)` for
/// `calc(var(--k…) * 0.6)`, whose custom property says nothing to a person.
fn plain(server: &Server, css: &str, dark: bool) -> String {
    let mut out = String::new();
    let mut rest = css;
    while let Some(at) = rest.find("var(--") {
        let name = &rest[at + 4..];
        let end = name.find([',', ')']).unwrap_or(name.len());
        let Some(token) = server.project.token_definition(&name[..end]).filter(|_| name[end..].starts_with(')')) else {
            out.push_str(&rest[..at + 6]);
            rest = &rest[at + 6..];
            continue;
        };
        let value = match &token.value {
            TokenValue::Plain(value) => match split_light_dark(value) {
                Some((light, night)) => plain(server, if dark { &night } else { &light }, dark),
                None => plain(server, value, dark),
            },
            TokenValue::Modes { light, dark: night } => plain(server, if dark { night } else { light }, dark),
        };
        out.push_str(&rest[..at]);
        out.push_str(&value);
        rest = &name[end + 1..];
    }
    out + rest
}

/// The tokens `value` holds, each with the chain that reads it from `chain`.
fn members(value: &IrValue, chain: String, quote: char, out: &mut Vec<(String, Arc<TokenRef>)>) {
    match value {
        IrValue::Token(token) => out.push((chain, token.clone())),
        IrValue::Object(entries) => {
            for (key, inner) in entries.iter() {
                if let Key::Str(name) = key {
                    members(inner, format!("{chain}{}", member_text(name, quote)), quote, out);
                }
            }
        }
        _ => {}
    }
}

/// `breakpoint.md from @kirana-style/preset-scales`.
fn exported(source: &ExportSource) -> String {
    format!("{} from {}", source.reference(), source.module)
}

/// Utility completions for the word being typed: variants, then roots; a root's scale keys once the
/// word names the root (`bg-` → `bg-red-500`, …).
fn utilities(
    server: &Server,
    path: &Path,
    grammar: &Grammar,
    typed: &str,
    index: &LineIndex<'_>,
    offset: usize,
) -> Value {
    let word = typed.rsplit(char::is_whitespace).next().unwrap_or("");
    // Variants already typed (`md:hover:`) stay; only the utility after them is completed.
    let utility = word.rsplit(':').next().unwrap_or(word);
    let range = index.range(offset - utility.len(), offset);
    let mut items = Vec::new();
    if utility.is_empty() || !utility.contains('-') {
        for (name, variant) in &grammar.variants {
            let label = format!("{name}:");
            let detail = match variant {
                Variant::Key(condition) => condition.clone(),
                Variant::Export(source) => exported(source),
            };
            let mut entry = valued(&label, KEYWORD, &detail, &range, &label);
            entry["command"] = json!({ "title": "suggest", "command": "editor.action.triggerSuggest" });
            items.push(entry);
        }
    }
    for (name, source) in &grammar.handles {
        items.push(item(name, PROPERTY, &format!("the handle {}", exported(source)), &range, name));
    }
    for (root, rules) in &grammar.utilities {
        for rule in rules {
            match rule {
                Rule::Static(rule) => {
                    let detail = declarations(rule.declarations.iter());
                    items.push(valued(root, PROPERTY, &detail, &range, root));
                }
                Rule::Keyword(rule) => {
                    for (key, value) in &rule.values {
                        let label = format!("{root}-{key}");
                        let detail = format!("{}: {value}", rule.properties.join(", "));
                        items.push(valued(&label, PROPERTY, &detail, &range, &label));
                    }
                }
                Rule::Scale(rule) => {
                    let named = utility.strip_prefix(root.as_str()).is_some_and(|rest| rest.starts_with('-'));
                    let Some(scale) = rule.scale.as_ref().filter(|_| named) else {
                        let detail = format!("{}: <scale>", rule.properties.join(", "));
                        items.push(valued(&format!("{root}-"), PROPERTY, &detail, &range, &format!("{root}-")));
                        continue;
                    };
                    for (key, value) in scale_keys(server, path, grammar, scale) {
                        let label = format!("{root}-{key}");
                        let kind = if crate::colors::parse(&value).is_some() { COLOR } else { VALUE };
                        let mut entry =
                            valued(&label, kind, &format!("{}: {value}", rule.properties.join(", ")), &range, &label);
                        if kind == COLOR {
                            entry["documentation"] = json!(value);
                        }
                        items.push(entry);
                    }
                }
            }
        }
    }
    json!({ "isIncomplete": true, "items": items })
}

fn declarations<'d>(entries: impl Iterator<Item = (&'d String, &'d String)>) -> String {
    entries.map(|(property, value)| format!("{property}: {value}")).collect::<Vec<_>>().join("; ")
}

/// The keys of a scale and their CSS values, flattened (`red.500` → `red-500`).
fn scale_keys(server: &Server, path: &Path, grammar: &Grammar, scale: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for source in grammar.scales.get(scale).into_iter().flatten() {
        let value = server.project.import_value(path, &source.module, &source.export);
        flatten(&value, "", &mut out);
        if !out.is_empty() {
            break;
        }
    }
    out
}

fn flatten(value: &IrValue, prefix: &str, out: &mut Vec<(String, String)>) {
    match value {
        IrValue::Object(entries) => {
            for (key, inner) in entries.iter() {
                let Key::Str(name) = key else { continue };
                let name = if prefix.is_empty() { name.to_string() } else { format!("{prefix}-{name}") };
                flatten(inner, &name, out);
            }
        }
        IrValue::Token(token) => out.push((prefix.to_owned(), token.css.clone())),
        IrValue::Str(text) => out.push((prefix.to_owned(), text.to_string())),
        IrValue::Number(number) => out.push((prefix.to_owned(), kirana_ir::number_to_css(*number))),
        _ => {}
    }
}
