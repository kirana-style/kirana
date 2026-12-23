//! Code actions (KRN-DX-007): quick fixes for the diagnostics that name their fix (a unit for a
//! unitless length, the name a misspelt one meant), "Show compiled CSS", "Explain precedence", and
//! "Convert Tailwind classes to `css()`" through the migration engine (`kirana-style migrate
//! tailwind`, D-058). A quick fix is read from the server's own diagnostic for the document's current
//! text, never from the `data` a client sends back, so a client that drops or rebuilds it gets the
//! same fixes as one that echoes it.

use std::collections::BTreeSet;
use std::path::Path;

use kirana_diagnostics::{Code, Diagnostic, Severity};
use kirana_migrate::environment::ProjectEnvironment;
use kirana_migrate::tailwind::{NO_GRAMMAR, Options, ProjectMap};
use kirana_project::SCRIPT_EXTENSIONS;
use serde::Deserialize as _;
use serde_json::{Value, json};

use crate::condition::Fix;
use crate::hover::{Focus, atoms_of, key_at, site_at};
use crate::text::{LineIndex, path_to_uri, string_at, uri_to_path};
use crate::{Server, document};

/// `[uri, offset?]` → `{ language: "css", content }`: the compiled CSS of one site, or of every site
/// in the document.
pub(crate) const SHOW_CSS: &str = "kirana.showCompiledCss";
/// `[uri, line, property]` → `{ content }`: the property's entries at that line, strongest first.
pub(crate) const EXPLAIN: &str = "kirana.explainPrecedence";
/// `[uri, offset]` → a workspace edit: the class string at the offset as `sx={css({…})}`.
pub(crate) const CONVERT: &str = "kirana.convertTailwind";
/// `[uri, offset]` → the locations of the elements the `css()` or `recipe()` at the offset reaches.
pub(crate) const SHOW_USES: &str = "kirana.showUses";

/// The breakpoint "vary at a breakpoint" writes: the preset's `md`.
const BREAKPOINT: &str = "@media (width >= 48rem)";

pub(crate) fn code_actions(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text) = document(server, params)?;
    let index = LineIndex::new(&text);
    let range: lsp_types::Range =
        serde_json::from_value(params.get("range").cloned().unwrap_or_default()).map_err(|error| error.to_string())?;
    let offset = index.offset(range.start);
    let uri = path_to_uri(&path);
    let mut out = Vec::new();
    let script = path.extension().is_some_and(|extension| SCRIPT_EXTENSIONS.iter().any(|known| extension == *known));
    // Diagnostics are published for open documents only, and an open document's own are those of
    // its current text; the project-wide ones name no fix.
    let own = if server.documents.contains_key(&path) { server.own_diagnostics(&path) } else { &[] };
    for diagnostic in params.pointer("/context/diagnostics").and_then(Value::as_array).into_iter().flatten() {
        for fix in quick_fixes(server, &path, &text, own, diagnostic, script) {
            // Two diagnostics on one style name the same misplaced keys; each fix is offered once.
            if !out.iter().any(|other: &Value| other["edit"] == fix["edit"]) {
                out.push(fix);
            }
        }
    }
    // Their result is a document only a client that shows command results opens.
    let shown = server.options.command_results;
    if let Some((span, _)) = site_at(server, &path, &text, offset).filter(|_| shown) {
        out.push(json!({
            "title": "Kirana: show compiled CSS",
            "kind": "source",
            "command": { "title": "Show compiled CSS", "command": SHOW_CSS, "arguments": [uri, span.0] },
        }));
        if let Some(Focus::Property(property)) = key_at(&text, offset) {
            let line = range.start.line + 1;
            out.push(json!({
                "title": format!("Kirana: explain precedence of {property}"),
                "kind": "source",
                "command": { "title": "Explain precedence", "command": EXPLAIN, "arguments": [uri, line, property] },
            }));
        }
    }
    if let Some(edit) = convert(server, &path, &text, offset) {
        out.push(json!({ "title": edit.0, "kind": "refactor.rewrite", "edit": edit.1 }));
    } else if server.project.config().utilities.is_none()
        && class_list(&text, offset).is_some_and(|list| reads_as_tailwind(&text[list.start..list.end]))
    {
        // A `disabled` action would say why too, but an editor leaves those out of the menu a person
        // opens; this one is in it, and its command answers with what to set up ([`notice`]).
        out.push(json!({
            "title": "Kirana: convert Tailwind classes to css() (needs the scales preset)",
            "kind": "refactor.rewrite",
            "command": { "title": "Convert Tailwind classes", "command": CONVERT, "arguments": [uri, offset] },
        }));
    }
    let edits = [extract(server, &path, &text, offset), inline(server, &path, &text, offset)];
    for (title, kind, changes) in edits.into_iter().flatten().chain(vary(server, &path, &text, offset, own)) {
        out.push(json!({ "title": title, "kind": kind, "edit": { "changes": { uri.as_str(): changes } } }));
    }
    Ok(Value::Array(out))
}

/// The fixes a diagnostic names: a unit for a unitless length, a misplaced condition moved into the
/// properties it sets ([`crate::condition`]), and for every diagnostic whose help
/// reads "did you mean `name`?" the misspelt word in its range written as that name, one fix per name
/// the help offers. The misspelt word is the one the message names that is near the name, as the
/// compiler judged it near (`kirana_shared::nearest`); it is replaced only where it is written once
/// in the range, since a wrong edit is worse than none.
fn quick_fixes(
    server: &Server,
    path: &Path,
    text: &str,
    own: &[Diagnostic],
    diagnostic: &Value,
    script: bool,
) -> Vec<Value> {
    let index = LineIndex::new(text);
    let uri = path_to_uri(path);
    let mut fixes: Vec<Fix> = Vec::new();
    for meant in meant(&index, own, diagnostic) {
        let (start, end) = (meant.span.start as usize, meant.span.end as usize);
        // The span is the server's own, for this text.
        let written = &text[start..end];
        // `width: 5` → `width: "5px"`.
        if meant.code == Code::UnitlessLength
            && let Some(colon) = written.find(':')
        {
            let after = &written[colon + 1..];
            let value = after.trim();
            let at = start + colon + 1 + (after.len() - after.trim_start().len());
            if value.parse::<f64>().is_ok() {
                let edit = (at, at + value.len(), format!("\"{value}px\""));
                fixes.push(Fix { title: format!("Write \"{value}px\""), edits: vec![edit] });
            }
        }
        if meant.code == Code::UnknownCondition {
            fixes.extend(crate::condition::fixes(server, path, text, (start, end)));
        }
        for name in meant.help.iter().flat_map(|help| suggestions(help)) {
            if let Some((at, length, replacement)) = misspelt(text, start, written, &meant.message, name, script) {
                let edit = (start + at, start + at + length, replacement);
                fixes.push(Fix { title: format!("Change to {name}"), edits: vec![edit] });
            }
        }
    }
    let preferred = fixes.len() == 1;
    fixes
        .into_iter()
        .map(|Fix { title, edits }| {
            let edits: Vec<Value> = edits.iter().map(|(from, to, text)| replace(&index, *from, *to, text)).collect();
            json!({
                "title": title,
                "kind": "quickfix",
                "diagnostics": [diagnostic],
                "isPreferred": preferred,
                "edit": { "changes": { uri.as_str(): edits } },
            })
        })
        .collect()
}

/// The server's diagnostics a client's diagnostic stands for: those of the document at its exact
/// range, with its code (`data.code` or `code`, as `KRN1201` or `unknown-property`) when it gives
/// one, and of them the ones with its message when any has it (a message none has, published for an
/// earlier text or rewritten by the client, narrows nothing). The client's `data.help` is not read:
/// the server's own help is for the text as it is now, while a client's may be from an earlier text
/// or written by hand, and an edit made from it could change the wrong word. A diagnostic the server
/// does not have for the current text (made up, or published before an edit moved it) stands for
/// none, and gets no fix.
fn meant<'d>(index: &LineIndex<'_>, own: &'d [Diagnostic], diagnostic: &Value) -> Vec<&'d Diagnostic> {
    let Some(range) = diagnostic.get("range").and_then(|range| lsp_types::Range::deserialize(range).ok()) else {
        return Vec::new();
    };
    let (start, end) = (index.offset(range.start), index.offset(range.end));
    let codes: Vec<&str> = [diagnostic.pointer("/data/code"), diagnostic.get("code")]
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let at: Vec<&Diagnostic> = own
        .iter()
        .filter(|own| (own.span.start as usize, own.span.end as usize) == (start, end))
        .filter(|own| codes.iter().all(|code| *code == own.code.code() || *code == own.code.name()))
        .collect();
    // The message as the compiler wrote it, without the help lines the server appends.
    let message = diagnostic.get("message").and_then(Value::as_str).unwrap_or_default();
    let message = message.split("\nhelp: ").next().unwrap_or_default();
    let same: Vec<&Diagnostic> = at.iter().copied().filter(|own| own.message == message).collect();
    if same.is_empty() { at } else { same }
}

/// The names a help line offers when it reads "did you mean `a`?" or "did you mean `a`, `b`?";
/// none for a help of any other shape.
fn suggestions(help: &str) -> Vec<&str> {
    let Some(list) = help.strip_prefix("did you mean ").and_then(|rest| rest.strip_suffix('?')) else {
        return Vec::new();
    };
    list.split(", ")
        .map(|name| name.strip_prefix('`')?.strip_suffix('`').filter(|name| !name.is_empty() && !name.contains('`')))
        .collect::<Option<Vec<&str>>>()
        .unwrap_or_default()
}

/// Where the word the message names, misspelt for `name`, is written in `written` (the range at
/// `start` of `text`): its offset in the range, its length and what replaces it. `None` unless it is
/// written in exactly one place.
fn misspelt(
    text: &str,
    start: usize,
    written: &str,
    message: &str,
    name: &str,
    script: bool,
) -> Option<(usize, usize, String)> {
    let mut found: BTreeSet<(usize, usize, &str)> = BTreeSet::new();
    for word in named(message).filter(|word| kirana_shared::nearest(word, [name]).is_some()) {
        found.extend(whole_words(text, start, written, word).into_iter().map(|at| (at, word.len(), word)));
    }
    let mut places = found.into_iter();
    let (at, length, word) = places.next()?;
    if places.next().is_some() {
        return None;
    }
    Some((at, length, written_as(text, start + at, word, name, script)?))
}

/// How `name` is written in place of `word` at `at`: as it is, but quoted where it replaces an
/// object's unquoted key with a name that is no identifier (`hover:` becomes `":hover":`). Outside a
/// script, where the quotes a key could take depend on the template around it, no fix is made.
fn written_as(text: &str, at: usize, word: &str, name: &str, script: bool) -> Option<String> {
    let identifier = |name: &str| {
        !name.starts_with(|c: char| c.is_ascii_digit())
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
    };
    // A word that is no identifier was written in a string already.
    if identifier(name) || !identifier(word) {
        return Some(name.to_owned());
    }
    let before = text[..at].chars().next_back();
    let after = text[at + word.len()..].chars().next();
    if before.is_some_and(|c| matches!(c, '"' | '\'' | '`')) && before == after {
        return Some(name.to_owned());
    }
    (script && text[at + word.len()..].trim_start().starts_with(':')).then(|| format!("\"{name}\""))
}

/// The words a diagnostic's message names: each run between spaces, without the quotes, brackets
/// and punctuation around it, and a dotted path's segments too (`color.brnd` names `brnd`).
fn named(message: &str) -> impl Iterator<Item = &str> {
    let mut words = BTreeSet::new();
    for piece in message.split_whitespace() {
        let piece = piece.trim_matches(|c: char| "`\"'(),;?".contains(c)).trim_end_matches([':', '.']);
        let piece = piece.trim_matches(|c: char| "`\"'(),;?".contains(c));
        words.insert(piece);
        if piece.contains('.') {
            words.extend(piece.split('.'));
        }
    }
    words.into_iter().filter(|word| !word.is_empty())
}

/// The offsets in `written` (the range at `start` of `text`) where `word` is written as a whole
/// name: no letter, digit, `_`, `$` or `-` touches it on either side, inside the range or out.
fn whole_words(text: &str, start: usize, written: &str, word: &str) -> Vec<usize> {
    let name = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '$' | '-'));
    written
        .match_indices(word)
        .map(|(at, _)| at)
        .filter(|at| {
            let before = text[..start + at].chars().next_back();
            let after = text[start + at + word.len()..].chars().next();
            !name(before) && !name(after)
        })
        .collect()
}

pub(crate) fn execute(server: &Server, params: &Value) -> Result<Value, String> {
    let command = params.get("command").and_then(Value::as_str).unwrap_or_default();
    let arguments = params.get("arguments").and_then(Value::as_array).cloned().unwrap_or_default();
    let uri: lsp_types::Uri = serde_json::from_value(arguments.first().cloned().unwrap_or_default())
        .map_err(|error| format!("{command}: {error}"))?;
    let path = uri_to_path(&uri).ok_or("not a file URI")?;
    let text = server.source(&path).ok_or_else(|| format!("cannot read {}", path.display()))?;
    match command {
        SHOW_CSS => {
            let only = arguments.get(1).and_then(Value::as_u64);
            Ok(json!({ "language": "css", "content": compiled_css(server, &path, &text, only) }))
        }
        EXPLAIN => {
            let line = arguments.get(1).and_then(Value::as_u64).ok_or("explain: missing line")? as usize;
            let property = arguments.get(2).and_then(Value::as_str).ok_or("explain: missing property")?;
            let trace = server.trace(&path, &text, line, property);
            let mut content = format!("# {property} at {}:{line}\n\n", server.project.display_name(&path));
            if trace.is_empty() {
                content.push_str("Nothing on this line sets it.\n");
            }
            for (position, entry) in trace.iter().enumerate() {
                let marker = if position == 0 { "wins" } else { "loses" };
                content.push_str(&format!(
                    "{}. `{}` at `{}` ({}, `{}`) — {marker}{}\n",
                    position + 1,
                    entry.value,
                    entry.context(),
                    entry.layer,
                    entry.class,
                    if entry.reason.is_empty() { String::new() } else { format!(": {}", entry.reason) }
                ));
            }
            Ok(json!({ "content": content }))
        }
        CONVERT => {
            let offset = arguments.get(1).and_then(Value::as_u64).ok_or("convert: missing offset")? as usize;
            Ok(convert(server, &path, &text, offset).map_or(Value::Null, |(_, edit)| edit))
        }
        SHOW_USES => {
            let offset = arguments.get(1).and_then(Value::as_u64).ok_or("uses: missing offset")? as usize;
            Ok(crate::outline::show_uses(server, &path, &text, offset))
        }
        _ => Err(format!("unknown command {command}")),
    }
}

/// What the person is told beside a command's result, when the result is nothing because the project
/// lacks what the command needs: the conversion of Tailwind classes without a utility grammar.
pub(crate) fn notice(server: &Server, params: &Value) -> Option<String> {
    let asked = params.get("command").and_then(Value::as_str) == Some(CONVERT);
    (asked && server.project.config().utilities.is_none())
        .then(|| format!("Kirana: converting Tailwind classes {NO_GRAMMAR}."))
}

/// The CSS of one site (`only` is its start), or of every site in the file, each under a comment
/// naming its line.
fn compiled_css(server: &Server, path: &Path, text: &str, only: Option<u64>) -> String {
    let sites = server.sites(path);
    let index = LineIndex::new(text);
    let spans: BTreeSet<(u32, u32)> = sites
        .iter()
        .map(|site| (site.span.start, site.span.end))
        .filter(|span| only.is_none_or(|start| u64::from(span.0) == start))
        .collect();
    let mut out = format!("/* {} — compiled by Kirana */\n", server.project.display_name(path));
    for span in spans {
        let line = index.position(span.0 as usize).line + 1;
        let label = text[span.0 as usize..span.1 as usize].lines().next().unwrap_or_default();
        let label: String = label.chars().take(60).collect();
        out.push_str(&format!("\n/* line {line}: {} */\n", label.replace("*/", "* /")));
        for atom in atoms_of(&sites, span) {
            out.push_str(&atom.rule);
            out.push('\n');
        }
    }
    out
}

/// A `className="…"` attribute: where it starts, its string's content and quote.
struct ClassList {
    attribute: usize,
    start: usize,
    end: usize,
    quote: u8,
}

fn class_list(text: &str, offset: usize) -> Option<ClassList> {
    let (start, end, quote) = string_at(text, offset)?;
    let before = text[..start - 1].trim_end().strip_suffix('=')?.trim_end();
    Some(ClassList { attribute: before.strip_suffix("className")?.len(), start, end, quote })
}

/// Tailwind's commonest utilities whose value is a name (`bg-white`, `items-center`) …
const NAMED: [&str; 11] =
    ["bg", "text", "font", "items", "justify", "rounded", "border", "shadow", "tracking", "leading", "max-w"];
/// … and those whose value is a number, an arbitrary value or a size's word (`mt-2`, `w-full`).
const MEASURED: [&str; 24] = [
    "p",
    "px",
    "py",
    "pt",
    "pr",
    "pb",
    "pl",
    "m",
    "mx",
    "my",
    "mt",
    "mr",
    "mb",
    "ml",
    "gap",
    "gap-x",
    "gap-y",
    "w",
    "h",
    "size",
    "inset",
    "z",
    "opacity",
    "grid-cols",
];

/// Whether a class list reads as Tailwind's, for a project whose configuration holds no grammar to
/// ask: one class of it has the shape of a common utility. A stylesheet's own names (`card`,
/// `card-header`, `btn btn--wide`) have none.
fn reads_as_tailwind(classes: &str) -> bool {
    classes.split_whitespace().any(|class| {
        let utility = class.rsplit(':').next().unwrap_or(class).trim_start_matches(['!', '-']);
        let value = |root: &&str| utility.strip_prefix(*root)?.strip_prefix('-').filter(|value| !value.is_empty());
        NAMED.iter().any(|root| value(root).is_some())
            || MEASURED.iter().filter_map(value).any(|value| {
                value.starts_with(|c: char| c.is_ascii_digit() || c == '[' || c == '(')
                    || ["auto", "full", "screen", "px"].contains(&value)
            })
    })
}

/// "Convert Tailwind classes to `css()`": a `className="…"` string at `offset` becomes
/// `sx={css({…})}`, lowered by the same engine as `kirana-style migrate tailwind`, with the imports the
/// object needs. Returns the action's title and workspace edit.
fn convert(server: &Server, path: &Path, text: &str, offset: usize) -> Option<(String, Value)> {
    let grammar = server.project.config().utilities.as_ref()?;
    let ClassList { attribute: attribute_start, start, end, quote } = class_list(text, offset)?;
    let classes = text[start..end].trim();
    if classes.is_empty() {
        return None;
    }
    // The classes in a file of their own next to the document, so relative imports resolve as
    // they would in it.
    let scratch = path.with_file_name("__kirana_convert__.tsx");
    let source =
        format!("export function K() {{\n  return <div className={}{classes}{} />\n}}\n", quote as char, quote as char);
    let empty = BTreeSet::new();
    let map = ProjectMap::default();
    let options = Options { grammar, custom_variants: &empty, custom_utilities: &empty, project: &map };
    let environment = ProjectEnvironment { project: &server.project, file: &scratch };
    let migration = kirana_migrate::tailwind::migrate(&scratch, &source, &options, &environment);
    // A class string that is only a relation anchor (`group`) compiles to no `css()`.
    let call = css_call(&migration.source)?;
    let index = LineIndex::new(text);
    let uri = path_to_uri(path);
    let mut edits = vec![json!({
        "range": index.range(attribute_start, end + 1),
        "newText": format!("sx={{{}}}", reindent(&call, &indentation(text, attribute_start))),
    })];
    let imports: Vec<&str> =
        migration.source.lines().filter(|line| line.starts_with("import ") && !imported(text, line)).collect();
    if !imports.is_empty() {
        edits.push(json!({ "range": index.range(0, 0), "newText": format!("{}\n", imports.join("\n")) }));
    }
    let notes = migration.notes.len();
    let title = if notes == 0 {
        "Kirana: convert Tailwind classes to css()".to_owned()
    } else {
        format!("Kirana: convert Tailwind classes to css() ({notes} left as comments)")
    };
    Some((title, json!({ "changes": { uri.as_str(): edits } })))
}

/// Whether the document already imports every name of `line` (`import { a, b } from "x"`) from the
/// same module.
fn imported(text: &str, line: &str) -> bool {
    let (names, module) = line.rsplit_once(" from ").unwrap_or((line, ""));
    let names: Vec<&str> = names
        .trim_start_matches("import")
        .trim()
        .trim_matches(|c| c == '{' || c == '}')
        .split(',')
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .collect();
    text.lines().any(|existing| {
        existing.starts_with("import ")
            && existing.ends_with(module)
            && names.iter().all(|name| {
                existing.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '$')).any(|word| word == *name)
            })
    })
}

/// The `css(…)` call the codemod wrote for the classes. It writes the call as a styles-object entry,
/// closed by `})` on a line of its own at the entry's indentation; report comments inside may hold
/// unbalanced brackets, so the closing line is found rather than counted.
fn css_call(source: &str) -> Option<String> {
    let start = source.find("css(")?;
    let end = source[start..].find("\n  })").map_or(source.len(), |at| start + at + 5);
    Some(source[start..end].to_owned())
}

fn indentation(text: &str, offset: usize) -> String {
    let line_start = text[..offset].rfind('\n').map_or(0, |index| index + 1);
    text[line_start..].chars().take_while(|c| *c == ' ' || *c == '\t').collect()
}

/// The migrated call's lines, re-indented under the attribute's line.
fn reindent(call: &str, indent: &str) -> String {
    let mut lines = call.lines();
    let mut out = lines.next().unwrap_or_default().to_owned();
    // The codemod indents the call's lines under a two-space entry; they keep their depth below it.
    for line in lines {
        out.push('\n');
        out.push_str(indent);
        out.push_str(line);
    }
    out
}

/// One code action's text edits: `(title, kind, edits)`.
type Edit = (String, &'static str, Vec<Value>);

pub(crate) fn replace(index: &LineIndex<'_>, start: usize, end: usize, text: &str) -> Value {
    json!({ "range": index.range(start, end), "newText": text })
}

/// "Extract to `css()`": an inline `css({…})` in an element's `sx` becomes a named handle above the
/// statement that holds the element.
fn extract(server: &Server, path: &Path, text: &str, offset: usize) -> Option<Edit> {
    if server.is_component(path) {
        return None;
    }
    let (element, _) = site_at(server, path, text, offset)?;
    if !crate::summary::is_binding(&text[element.0..element.1]) {
        return None;
    }
    // The innermost `css(…)` call in the element's `sx` around the cursor: written inline, it is
    // part of the element's site rather than a site of its own.
    let call = text[element.0..element.1]
        .match_indices("css(")
        .filter(|(at, _)| element.0 + at <= offset)
        .filter_map(|(at, _)| {
            let start = element.0 + at;
            crate::summary::closing(text, start + 4)
                .filter(|close| *close >= offset && *close < element.1)
                .map(|close| (start, close + 1))
        })
        .last()?;
    let element = (element.0 as u32, element.1 as u32);
    // The statement at the top level holding the element: the nearest line above that starts at
    // column 0 with a declaration.
    let mut statement = text[..element.0 as usize].rfind('\n').map_or(0, |index| index + 1);
    loop {
        let line = &text[statement..];
        if ["export ", "function ", "const ", "let ", "class "].iter().any(|start| line.starts_with(start)) {
            break;
        }
        if statement == 0 {
            return None;
        }
        statement = text[..statement - 1].rfind('\n').map_or(0, |index| index + 1);
    }
    let tag = text[..element.0 as usize]
        .rfind('<')
        .map(|open| &text[open + 1..])
        .map(|rest| rest.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_')).next().unwrap_or(""))
        .filter(|tag| !tag.is_empty())
        .unwrap_or("element");
    let mut stem: String = tag.chars().next().map(|first| first.to_ascii_lowercase()).into_iter().collect();
    stem.push_str(&tag[1..]);
    stem.push_str("Style");
    let taken = |name: &str| {
        text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '$')).any(|word| word == name)
    };
    // The first of `h2Style`, `h2Style2` … the file does not use; the numbers never run out.
    let name = (1..)
        .map(|n| if n == 1 { stem.clone() } else { format!("{stem}{n}") })
        .find(|name| !taken(name))
        .unwrap_or_default();
    let index = LineIndex::new(text);
    let declaration = format!("const {name} = {}\n\n", text[call.0..call.1].trim());
    Some((
        format!("Kirana: extract to css() as {name}"),
        "refactor.extract",
        vec![replace(&index, statement, statement, &declaration), replace(&index, call.0, call.1, &name)],
    ))
}

/// "Inline style handle": a handle declared in this file with one use, in an element's `sx`, is
/// written at the use and its declaration removed.
fn inline(server: &Server, path: &Path, text: &str, offset: usize) -> Option<Edit> {
    let (chain, start, end) = crate::text::chain_at(text, offset)?;
    if chain.contains('.') {
        return None;
    }
    let chain: &str = &chain;
    let (element, _) = site_at(server, path, text, offset)?;
    if !crate::summary::is_binding(&text[element.0..element.1]) {
        return None;
    }
    let definitions = crate::outline::definitions(server, path, text);
    let (call, ..) = definitions.iter().find(|(_, name, _)| name == chain)?;
    let uses = text
        .match_indices(chain)
        .filter(|(at, _)| {
            let before = text[..*at].chars().next_back();
            let after = text[at + chain.len()..].chars().next();
            let word = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$');
            !word(before) && !word(after)
        })
        .count();
    // The declaration and this one use; an exported handle may be used elsewhere.
    let line_start = text[..call.0].rfind('\n').map_or(0, |index| index + 1);
    if uses != 2 || text[line_start..call.0].trim_start().starts_with("export") {
        return None;
    }
    let mut line_end = text[call.1..].find('\n').map_or(text.len(), |index| call.1 + index + 1);
    if text[line_end..].starts_with('\n') {
        line_end += 1;
    }
    let index = LineIndex::new(text);
    Some((
        format!("Kirana: inline {chain}"),
        "refactor.inline",
        vec![replace(&index, start, end, text[call.0..call.1].trim()), replace(&index, line_start, line_end, "")],
    ))
}

/// "Vary at md" and "vary on :hover": a plain property value in a `css()` becomes a conditional
/// value with the same value under the condition, ready to change. Not offered on a declaration
/// with an error, which the rewrite would carry into both values. `own` is the document's own
/// diagnostics, for its current text.
fn vary(server: &Server, path: &Path, text: &str, offset: usize, own: &[Diagnostic]) -> Vec<Edit> {
    let Some((call, _)) = site_at(server, path, text, offset) else { return Vec::new() };
    if !text[call.0..call.1].starts_with("css(") {
        return Vec::new();
    }
    let Some(Focus::Property(property)) = key_at(text, offset) else { return Vec::new() };
    // `key_at` found a key followed by its colon.
    let colon = text[offset..call.1].find(':').map_or(offset, |at| offset + at);
    let value_start = colon + 1 + (text[colon + 1..].len() - text[colon + 1..].trim_start().len());
    if text[value_start..].starts_with('{') {
        return Vec::new();
    }
    let mut depth = 0usize;
    let mut value_end = value_start;
    for (at, byte) in text[value_start..call.1].bytes().enumerate() {
        match byte {
            b'(' | b'[' | b'{' => depth += 1,
            b')' | b']' if depth > 0 => depth -= 1,
            b',' | b'}' | b'\n' if depth == 0 => {
                value_end = value_start + at;
                break;
            }
            b'}' => depth -= 1,
            _ => {}
        }
    }
    // The site parsed, so the value after the key is never empty.
    let value = text[value_start..value_end].trim_end();
    let value_end = value_start + value.len();
    let failed = own.iter().any(|diagnostic| {
        diagnostic.severity == Severity::Error
            && (diagnostic.span.start as usize) <= value_end
            && offset <= diagnostic.span.end as usize
    });
    if failed {
        return Vec::new();
    }
    let index = LineIndex::new(text);
    let breakpoint = imported_breakpoint(server, path, text).unwrap_or_else(|| format!("\"{BREAKPOINT}\""));
    [("at md", breakpoint), ("on :hover", "\":hover\"".to_owned())]
        .into_iter()
        .map(|(label, key)| {
            (
                format!("Kirana: vary {property} {label}"),
                "refactor.rewrite",
                vec![replace(&index, value_start, value_end, &format!("{{ base: {value}, {key}: {value} }}"))],
            )
        })
        .collect()
}

/// The breakpoint as a computed key the document can write with what it imports: `[md]` for a name
/// bound to it, `[breakpoint.md]` for a group holding it under `md` (`@kirana-style/preset-scales`).
/// Read as the compiler reads the import, so a renamed or re-exported name counts.
fn imported_breakpoint(server: &Server, path: &Path, text: &str) -> Option<String> {
    let wanted = kirana_ir::parse_condition_key(BREAKPOINT).expect("the breakpoint is a condition");
    let is_breakpoint = |value: &kirana_ir::Value| match value {
        kirana_ir::Value::Conditions(conditions) => **conditions == wanted,
        kirana_ir::Value::Str(key) => kirana_ir::parse_condition_key(key).is_ok_and(|key| key == wanted),
        _ => false,
    };
    crate::hover::imports(text).into_iter().find_map(|(local, module, export)| {
        let value = server.project.import_value(path, module, export);
        if is_breakpoint(&value) {
            Some(format!("[{local}]"))
        } else {
            value.get("md").filter(|md| is_breakpoint(md)).map(|_| format!("[{local}.md]"))
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_help_offers_names_only_as_did_you_mean() {
        assert_eq!(suggestions("did you mean `color`?"), ["color"]);
        assert_eq!(suggestions("did you mean `flex`, `flux`?"), ["flex", "flux"]);
        // Another shape, a stray or a missing backtick, an empty name: nothing.
        assert!(suggestions("write `color` instead").is_empty());
        assert!(suggestions("did you mean `co`lor`?").is_empty());
        assert!(suggestions("did you mean `color`, nothing?").is_empty());
        assert!(suggestions("did you mean ``?").is_empty());
        assert!(suggestions("did you mean `color").is_empty());
    }

    #[test]
    fn a_message_names_a_dotted_path_s_segments() {
        let words: Vec<&str> = named("`names.colr` is not a CSS property").collect();
        assert!(words.contains(&"names.colr") && words.contains(&"colr") && words.contains(&"names"), "{words:?}");
    }
}
