//! Hover (KRN-DX-002): on a style, its card; on one property, condition or a property's value, the
//! CSS it compiles to and, for a property, its entries in ladder order with why the first wins, its
//! `rem` values in pixels, the tokens it reads with their values and its MDN page; on a token, its
//! value in both modes, in pixels and as a swatch, and where it is defined.

use std::path::Path;
use std::sync::Arc;

use kirana_ir::{TokenRef, Value as IrValue};
use kirana_project::{Site, SiteAtom, TokenInfo};
use kirana_shared::FxHashMap;
use serde_json::{Value, json};

use crate::text::{LineIndex, chain_at};
use crate::{Server, document_position};

pub fn hover(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let index = LineIndex::new(&text);
    if let Some((chain, start, end)) = chain_at(&text, offset) {
        let tokens = tokens_for(server, &path, &chain, &text);
        if !tokens.is_empty() {
            let value =
                tokens.iter().map(|token| token_markdown(server, token)).collect::<Vec<_>>().join("\n\n---\n\n");
            return Ok(markdown(value, Some(index.range(start, end))));
        }
    }
    let Some((span, atoms)) = site_at(server, &path, &text, offset) else { return Ok(Value::Null) };
    let site_text = &text[span.0..span.1];
    let focused = focus_at(&text, offset).map(|focus| {
        let shown: Vec<&SiteAtom> = match &focus {
            Focus::Property(property) => atoms.iter().filter(|atom| covers(atom, property)).collect(),
            Focus::Condition(condition) => {
                atoms.iter().filter(|atom| atom.conditions.iter().any(|written| written == condition)).collect()
            }
        };
        (focus, shown)
    });
    // A key no rule answers to (a recipe's `variants`, a variant's name, one of its options) is
    // answered with the style's card, as the style itself is.
    let Some((focus, shown)) = focused.filter(|(_, shown)| !shown.is_empty()) else {
        let card = crate::card::card(server, &path, &text, span, &atoms);
        return Ok(markdown(card, Some(index.range(span.0, span.1))));
    };
    let mut out = String::new();
    let kind = site_kind(site_text);
    out.push_str(&format!("**Kirana** · {kind} · {}\n\n", count(shown.len(), "declaration")));
    // A shorthand's longhands it sets to its defaults are named on one line, not a rule each.
    let mut defaults: Vec<String> = Vec::new();
    let mut quiet: Vec<&SiteAtom> = Vec::new();
    let mut groups: Vec<Vec<&SiteAtom>> = Vec::new();
    for atom in &shown {
        match groups.iter_mut().find(|group| group[0].conditions == atom.conditions && group[0].target == atom.target) {
            Some(group) => group.push(atom),
            None => groups.push(vec![atom]),
        }
    }
    for group in &groups {
        let pairs: Vec<(&str, &str)> = group.iter().map(|atom| (atom.property.as_str(), atom.value.as_str())).collect();
        for folded in crate::shorthand::fold(&pairs) {
            let left: Vec<String> = folded
                .unwritten
                .iter()
                .map(|member| format!("`{}: {}`", group[*member].property, group[*member].value))
                .collect();
            defaults.push(format!(
                "`{}: {}` leaves {} at the shorthand's defaults: {}.",
                folded.property,
                folded.value,
                count(left.len(), "longhand"),
                listed(&left)
            ));
            quiet.extend(folded.unwritten.iter().map(|member| group[*member]));
        }
    }
    let written: Vec<&SiteAtom> =
        shown.iter().copied().filter(|atom| !quiet.iter().any(|left| std::ptr::eq(*left, *atom))).collect();
    crate::card::rules(&mut out, server, &path, span, &written);
    for line in &defaults {
        out.push_str(&format!("\n{line}\n"));
    }
    let line = index.position(offset).line as usize + 1;
    if let Focus::Property(property) = &focus {
        let trace = server.trace(&path, &text, line, property);
        if trace.len() > 1 {
            out.push_str("\n**Precedence**, strongest first:\n\n");
            for entry in &trace {
                let why = if entry.reason.is_empty() { String::new() } else { format!(" — {}", entry.reason) };
                out.push_str(&format!("- `{}` at `{}`{why}\n", entry.value, entry.context()));
            }
        }
    }
    // Each `rem` value once, in pixels at the client's root font size.
    let root = server.options.root_font_size;
    let mut lengths: Vec<String> = Vec::new();
    for atom in &shown {
        if let Some(pixels) = crate::model::pixels(&atom.value, root) {
            let length = format!("`{}` is {pixels}", atom.value.trim());
            if !lengths.contains(&length) {
                lengths.push(length);
            }
        }
    }
    if !lengths.is_empty() {
        out.push_str(&format!("\n{}.\n", listed(&lengths)));
    }
    // Each token once, in the order the rules read it: a value under several conditions reads one
    // token in each of their rules.
    let mut tokens: Vec<&str> = Vec::new();
    for token in shown.iter().flat_map(|atom| atom.tokens.iter()) {
        if !tokens.contains(&token.as_str()) {
            tokens.push(token);
        }
    }
    if !tokens.is_empty() {
        let session = server.tokens();
        let read: Vec<String> = tokens
            .iter()
            .map(|identity| {
                // Every token an atom reads is one the session evaluated; its first, as the card reads it.
                let values = session.named(identity).next().map(|token| format!(" ({})", token_values(token, root)));
                format!("`{identity}`{}", values.unwrap_or_default())
            })
            .collect();
        out.push_str(&format!("\nReads {}.\n", listed(&read)));
    }
    if let Focus::Property(property) = &focus
        && kirana_css_data::is_known_property(property)
    {
        out.push_str(&format!("\n[MDN: {property}](https://developer.mozilla.org/docs/Web/CSS/{property})"));
        // The command traces a CSS property; a custom property would read as one of its flags.
        if !server.is_component(&path) {
            out.push_str(&format!(
                " · `kirana-style trace {}:{line} {property}` explains it from the command line.",
                server.project.display_name(&path)
            ));
        }
    }
    Ok(markdown(out, Some(index.range(span.0, span.1))))
}

/// The most lengths or tokens a property hover lists before it counts the rest, as the rules are cut
/// (D-125).
const LISTED: usize = 32;

/// `a, b and 3 more`: the first [`LISTED`] items, then how many more there are.
fn listed(items: &[String]) -> String {
    let mut out = items.iter().take(LISTED).cloned().collect::<Vec<_>>().join(", ");
    if items.len() > LISTED {
        out.push_str(&format!(" and {} more", items.len() - LISTED));
    }
    out
}

/// A token's value as a hover shows it: `` `1rem`, 16px ``, or its light and dark values.
fn token_values(token: &TokenInfo, root: f64) -> String {
    let one = |value: &str| match crate::model::pixels(value, root) {
        Some(pixels) => format!("`{value}`, {pixels}"),
        None => format!("`{value}`"),
    };
    match (&token.light, &token.dark) {
        (Some(light), Some(dark)) if light != dark => format!("{} / {}", one(light), one(dark)),
        (Some(light), _) => one(light),
        _ => one(&token.value),
    }
}

/// A `command:` link a client runs when the hover is trusted.
pub(crate) fn command_link(command: &str, arguments: &Value) -> String {
    let mut encoded = String::new();
    for byte in arguments.to_string().bytes() {
        if byte.is_ascii_alphanumeric() || b"-._~".contains(&byte) {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    format!("command:{command}?{encoded}")
}

fn markdown(value: String, range: Option<lsp_types::Range>) -> Value {
    json!({ "contents": { "kind": "markdown", "value": value }, "range": range })
}

fn count(n: usize, word: &str) -> String {
    format!("{n} {word}{}", if n == 1 { "" } else { "s" })
}

/// What kind of site a span is, from its text.
pub(crate) fn site_kind(text: &str) -> &'static str {
    if text.starts_with("css(") {
        "`css()`"
    } else if text.starts_with("recipe(") {
        "`recipe()`"
    } else if text.starts_with("sx=\"") || text.starts_with("sx='") || text.starts_with("sx={\"") {
        "utility string"
    } else {
        "`sx`"
    }
}

/// The innermost site around `offset`, with the atoms of every part sharing its span, in merge
/// order.
/// Only spans that fit `text`: a file changed on disk without a notification keeps the spans of its
/// last compile until the next one.
pub(crate) fn site_at(
    server: &Server,
    path: &Path,
    text: &str,
    offset: usize,
) -> Option<((usize, usize), Vec<SiteAtom>)> {
    let sites = server.sites(path);
    let innermost = sites
        .iter()
        .filter(|site| (site.span.start as usize) <= offset && offset <= site.span.end as usize)
        .filter(|site| text.get(site.span.start as usize..site.span.end as usize).is_some())
        .min_by_key(|site| site.span.end - site.span.start)?;
    let span = (innermost.span.start, innermost.span.end);
    Some(((span.0 as usize, span.1 as usize), atoms_of(&sites, span)))
}

/// The atoms of every part with this span, in order.
pub(crate) fn atoms_of(sites: &[Site], span: (u32, u32)) -> Vec<SiteAtom> {
    sites
        .iter()
        .filter(|site| (site.span.start, site.span.end) == span)
        .flat_map(|site| site.atoms.iter().cloned())
        .collect()
}

/// Whether an atom sets `property` (kebab-case), itself or as one of a shorthand atom's longhands.
pub(crate) fn covers(atom: &SiteAtom, property: &str) -> bool {
    atom.property == property
        || kirana_cascade::longhands_of(&atom.property)
            .is_ok_and(|longhands| longhands.len() > 1 && longhands.iter().any(|longhand| &*longhand.name == property))
        || kirana_cascade::longhands_of(property).is_ok_and(|longhands| {
            longhands.len() > 1 && longhands.iter().any(|longhand| *longhand.name == *atom.property)
        })
}

/// A rule as a person reads it: the selector's class kept, at-rules on their own lines.
pub(crate) fn pretty_rule(atom: &SiteAtom) -> String {
    let mut depth = 0;
    let mut out = String::new();
    let mut rest = atom.rule.as_str();
    while let Some(at) = rest.strip_prefix('@') {
        let open = at.find(" { ").unwrap_or(at.len());
        out.push_str(&format!("{}@{} {{\n", "  ".repeat(depth), &at[..open]));
        depth += 1;
        rest = at.get(open + 3..).unwrap_or("");
    }
    let rule = rest.trim_end_matches(" }").trim_end_matches('}').trim_end();
    let (selector, declaration) = rule.split_once(" { ").unwrap_or((rule, ""));
    out.push_str(&format!("{}{selector} {{ {} }}", "  ".repeat(depth), declaration.trim_end_matches(" }").trim()));
    for level in (0..depth).rev() {
        out.push_str(&format!("\n{}}}", "  ".repeat(level)));
    }
    out
}

/// The tokens a member chain names in the document at `path`: `color.brand` names the token
/// `color.brand`. A name an import binds is what the module exports, read as the compiler reads it,
/// so the chain names its token through a re-export, under another name (`import { color as
/// palette }`), or from a group whose namespace is not its export's name; an imported object that
/// is no token group (`breakpoint.md`) names none, whatever its members. A name no import binds is
/// read as written, and a local object (`styles.card`) is no token group either.
pub(crate) fn tokens_for(server: &Server, path: &Path, chain: &str, text: &str) -> Vec<TokenInfo> {
    tokens_read(server, path, chain, text).0
}

/// [`tokens_for`], with the token as the document's import reads it where the chain comes from
/// one: two tokens of one identity are told apart by it.
pub(crate) fn tokens_read(
    server: &Server,
    path: &Path,
    chain: &str,
    text: &str,
) -> (Vec<TokenInfo>, Option<Arc<TokenRef>>) {
    let Some((root, members)) = chain.split_once('.') else { return (Vec::new(), None) };
    let tokens = server.tokens();
    let named = |identity: &str| -> Vec<TokenInfo> { tokens.named(identity).cloned().collect() };
    let Some((module, export)) = import_of(text, root) else {
        // A group this file declares is read by its name here, which its namespace may not be.
        let namespace = crate::navigation::groups(text).find(|(local, _)| *local == root).map(|(_, name)| name);
        return (named(&format!("{}.{members}", namespace.unwrap_or(root))), None);
    };
    let mut segments: Vec<&str> = members.split('.').collect();
    // `import * as tokens` names an export with its first member.
    let export = if export == "*" { segments.remove(0) } else { export };
    let group = server.project.import_value(path, module, export);
    match member(&group, &segments) {
        Some(IrValue::Token(token)) => (named(&token.identity), Some(token.clone())),
        _ => (Vec::new(), None),
    }
}

/// The value at a path of members. A key may hold a dot itself (`space[1.5]` is the chain
/// `space.1.5`), so each step takes the longest run of segments that is a key.
pub(crate) fn member<'v>(value: &'v IrValue, segments: &[&str]) -> Option<&'v IrValue> {
    if segments.is_empty() {
        return Some(value);
    }
    (1..=segments.len()).rev().find_map(|taken| member(value.get(&segments[..taken].join("."))?, &segments[taken..]))
}

/// The session's tokens as `Project::tokens` lists them, by package then identity, with where each
/// identity is listed: a document's colours look a token up for every member chain they hold.
pub(crate) struct Tokens {
    list: Vec<TokenInfo>,
    by_identity: FxHashMap<String, Vec<usize>>,
}

impl Tokens {
    pub fn new(list: Vec<TokenInfo>) -> Tokens {
        let mut by_identity: FxHashMap<String, Vec<usize>> = FxHashMap::default();
        for (index, token) in list.iter().enumerate() {
            by_identity.entry(token.identity.clone()).or_default().push(index);
        }
        Tokens { list, by_identity }
    }

    /// The tokens with this identity, in list order.
    pub fn named(&self, identity: &str) -> impl Iterator<Item = &TokenInfo> {
        self.by_identity.get(identity).into_iter().flatten().map(|index| &self.list[*index])
    }
}

/// The module and the export an `import` statement in `text` binds to `name`: `color` for `palette`
/// in `import { color as palette }`, `name` itself in `import { name }`, `*` in `import * as name`;
/// `None` when no import binds it.
pub(crate) fn import_of<'t>(text: &'t str, name: &str) -> Option<(&'t str, &'t str)> {
    imports(text).into_iter().find(|(local, ..)| *local == name).map(|(_, module, export)| (module, export))
}

/// The names the `import` statements in `text` bind, in order, each as `(local, module, export)`:
/// `palette` from `color` in `import { color as palette }`, `*` for `import * as name`.
pub(crate) fn imports(text: &str) -> Vec<(&str, &str, &str)> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find("import ") {
        let statement = &rest[at..];
        // The bindings come before the module's quoted name.
        let end = statement.find(['"', '\'', '`']).unwrap_or(statement.len());
        let module =
            statement[end..].get(1..).and_then(|after| after.split(['"', '\'', '`']).next()).unwrap_or_default();
        let words: Vec<&str> = statement[..end]
            .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '$' || c == '*'))
            .filter(|word| !word.is_empty())
            .collect();
        // The first word is `import`; the keywords bind nothing, nor does `name` in `name as other`.
        for (index, word) in words.iter().enumerate().skip(1) {
            if matches!(*word, "as" | "from" | "type" | "*") || words.get(index + 1) == Some(&"as") {
                continue;
            }
            let export = match index.checked_sub(2).map(|before| &words[before..index]) {
                Some([original, "as"]) => original,
                _ => word,
            };
            out.push((*word, module, *export));
        }
        rest = &rest[at + 7..];
    }
    out
}

fn token_markdown(server: &Server, token: &TokenInfo) -> String {
    // Its entry in `defineTokens`, as a link a client opens.
    let place = crate::navigation::token_place(server, token).map_or_else(
        || token.file.clone(),
        |(uri, line)| format!("[{}:{}]({uri}#L{})", token.file, line + 1, line + 1),
    );
    let mut out = format!("**Kirana** · token `{}` · {place}\n\n", token.identity);
    let root = server.options.root_font_size;
    let (light, dark) = match (&token.light, &token.dark) {
        (Some(light), Some(dark)) => (light.as_str(), Some(dark.as_str())),
        _ => (token.value.as_str(), None),
    };
    if server.options.images
        && let Some(swatch) = crate::diagram::hex(light)
    {
        let dark = dark.and_then(crate::diagram::hex);
        out.push_str(&format!(
            "{} ",
            crate::diagram::image(&crate::diagram::swatch(&swatch, dark.as_deref(), server.options.theme))
        ));
    }
    let pixels =
        |value: &str| crate::model::pixels(value, root).map(|pixels| format!(" · {pixels}")).unwrap_or_default();
    match dark {
        Some(dark) => out.push_str(&format!(
            "| light | dark |\n| --- | --- |\n| `{light}`{} | `{dark}`{} |\n",
            pixels(light),
            pixels(dark)
        )),
        None => out.push_str(&format!("`{light}`{}\n", pixels(light))),
    }
    out.push_str(if token.variable {
        "\nA custom property: themes and `{ [token]: value }` can assign it."
    } else {
        "\nInlined into every rule that reads it."
    });
    out
}

/// What the cursor is on inside a style object.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Focus {
    /// A property key, kebab-case.
    Property(String),
    /// A condition key as written (`:hover`).
    Condition(String),
}

/// What the cursor is on: a key ([`key_at`]), or a string holding a property's value, which is
/// answered as its property is.
pub(crate) fn focus_at(text: &str, offset: usize) -> Option<Focus> {
    key_at(text, offset).or_else(|| {
        let (start, _, _) = crate::text::string_at(text, offset)?;
        match crate::text::slot_of(text, start - 1) {
            crate::text::Slot::Value { property } => Some(Focus::Property(property)),
            _ => None,
        }
    })
}

/// The key under the cursor: an identifier or string followed by `:`.
pub(crate) fn key_at(text: &str, offset: usize) -> Option<Focus> {
    let bytes = text.as_bytes();
    let quoted = crate::text::string_at(text, offset);
    let (start, end) = match quoted {
        Some((start, end, _)) => (start, end),
        None => {
            let is_word = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$';
            let mut start = offset.min(bytes.len());
            while start > 0 && is_word(bytes[start - 1]) {
                start -= 1;
            }
            let mut end = offset.min(bytes.len());
            while end < bytes.len() && is_word(bytes[end]) {
                end += 1;
            }
            (start, end)
        }
    };
    if start >= end {
        return None;
    }
    let after = text[end..].trim_start_matches(['"', '\'', '`', ']']).trim_start();
    if !after.starts_with(':') {
        return None;
    }
    let key = &text[start..end];
    if key.starts_with([':', '@', '[']) {
        Some(Focus::Condition(key.to_owned()))
    } else if let Some(own) = kirana_ir::own_state(key) {
        // A key under a target written with `&` compiles as the key without it.
        Some(Focus::Condition(own.to_owned()))
    } else if key == "base" || key.starts_with("::") {
        None
    } else {
        Some(Focus::Property(kirana_shared::kebab_case(key)))
    }
}
