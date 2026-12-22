//! Navigation (KRN-DX-006): from a token to its definition and its uses, from a relation read to
//! where its anchor is applied, from an element's `sx` or a template's style name to the handles it
//! applies, and workspace symbols for tokens and relations.
//!
//! Tokens and relations are found through the compiler (where they are declared, which files anchor
//! and read a relation); uses inside a file are found by their written names.

use std::path::{Path, PathBuf};

use kirana_ir::{TokenRef, Value as IrValue};
use kirana_project::{RelationInfo, SCRIPT_EXTENSIONS, TokenInfo, collect_sources};
use kirana_shared::FxHashMap;
use serde_json::{Value, json};

use crate::hover::{Focus, covers, import_of, key_at, member, site_at, tokens_for, tokens_read};
use crate::summary::is_binding;
use crate::text::{LineIndex, chain_at, inert_ranges, is_word, members, path_to_uri};
use crate::{Server, document_position, model};

pub fn definition(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    if let Some((chain, _, _)) = chain_at(&text, offset) {
        let tokens = tokens_for(server, &path, &chain, &text);
        if !tokens.is_empty() {
            return Ok(Value::Array(tokens.iter().filter_map(|token| token_location(server, token)).collect()));
        }
        let (local, member) = chain.split_once('.').unwrap_or((chain.as_ref(), ""));
        if let Some(relation) = relation_named(server, &path, &text, local) {
            // A read jumps to the anchors; the relation itself (or `.anchor`) to its declaration.
            if matches!(member, "within" | "parent" | "after" | "before" | "nearest") {
                let anchors = occurrences(server, &relation.anchored_in, &[".anchor"], Some(local));
                if !anchors.is_empty() {
                    return Ok(Value::Array(anchors));
                }
            }
            return Ok(Value::Array(declaration(server, &relation).into_iter().collect()));
        }
    }
    Ok(applied(server, &path, &text, offset))
}

/// On an element's `sx`, or a style name in a template, where the handles it applies are defined,
/// as the card links them, or the one handle whose name is under the cursor; on a key inside it,
/// where that key's value comes from. A `css()` or
/// `recipe()` definition is its own source: it answers nothing.
fn applied(server: &Server, path: &Path, text: &str, offset: usize) -> Value {
    let Some((span, atoms)) = site_at(server, path, text, offset) else { return Value::Null };
    if !is_binding(&text[span.0..span.1]) {
        return Value::Null;
    }
    let resolved = model::resolve(server, path, text, span, &atoms);
    let sources: Vec<&model::Source> = match key_at(text, offset) {
        Some(Focus::Property(property)) => atoms
            .iter()
            .zip(&resolved.entries)
            .filter(|(atom, _)| covers(atom, &property))
            .filter_map(|(_, entry)| entry.source.as_ref())
            .collect(),
        _ => {
            let sources = resolved.sources();
            // On a handle's name (`box` in `sx={[box, wide]}`), that handle alone.
            let named = chain_at(text, offset).map_or_else(Vec::new, |(chain, _, _)| {
                sources.iter().copied().filter(|source| source.label == chain).collect()
            });
            if named.is_empty() { sources } else { named }
        }
    };
    let mut places: Vec<(&str, u32, u32)> = Vec::new();
    for source in sources {
        let place = (source.uri.as_str(), source.line, source.character);
        if !places.contains(&place) {
            places.push(place);
        }
    }
    if places.is_empty() {
        return Value::Null;
    }
    let locations = places.into_iter().map(|(uri, line, character)| {
        let at = json!({ "line": line, "character": character });
        json!({ "uri": uri, "range": { "start": at, "end": at } })
    });
    Value::Array(locations.collect())
}

pub fn references(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let Some((chain, _, _)) = chain_at(&text, offset) else { return Ok(Value::Null) };
    // The token as this document's import reads it, where the chain comes from one: with it, a file
    // the session never compiled is told from one that names another token of this identity.
    let (tokens, origin) = tokens_read(server, &path, &chain, &text);
    if let Some(first) = tokens.first() {
        // Of tokens that share an identity, the one this document's compile read; from a document no
        // compile read, the one with the value its import reads.
        let valued = |token: &&TokenInfo| {
            origin
                .as_deref()
                .is_some_and(|origin| !token.variable && origin.variable.is_none() && token.value == origin.css)
        };
        let token = tokens
            .iter()
            .find(|token| server.reads(&path, &server.project.path_of(&token.file)))
            .or_else(|| tokens.iter().find(valued))
            .unwrap_or(first);
        let mut out = Vec::new();
        if params.pointer("/context/includeDeclaration") == Some(&Value::Bool(true)) {
            out.extend(token_location(server, token));
        }
        // The files whose compile read the token's, which reaches a package outside the root; every
        // source under the root, since a use outside a style in a file with no style is read by no
        // compile; and the open documents, one of which may not be on the disk yet. Nothing generated.
        let declared = server.project.path_of(&token.file);
        let mut files = server.reached(&declared, true);
        collect_sources(&server.root, &mut files, SCRIPT_EXTENSIONS);
        collect_sources(&server.root, &mut files, kirana_frontend::sfc::COMPONENT_EXTENSIONS);
        files.extend(server.documents.keys().cloned());
        files.push(path.clone());
        files.sort();
        files.dedup();
        // Two packages may declare a token under one identity. A file whose compile read the other's
        // file, and not this one's, names the other.
        let others: Vec<PathBuf> =
            tokens.iter().map(|other| server.project.path_of(&other.file)).filter(|other| other != &declared).collect();
        let names_another = |file: &PathBuf| {
            file != &declared
                && !server.reads(file, &declared)
                && others.iter().any(|other| file == other || server.reads(file, other))
        };
        for file in files.iter().filter(|file| !generated(file) && !names_another(file)) {
            if let Some(source) = server.source(file) {
                out.extend(token_uses(server, file, &source, token, origin.as_deref(), file == &declared));
            }
        }
        return Ok(Value::Array(out));
    }
    let local = chain.split('.').next().unwrap_or(&chain);
    let Some(relation) = relation_named(server, &path, &text, local) else { return Ok(Value::Null) };
    let mut files: Vec<String> = relation.declared_in.clone();
    files.extend(relation.anchored_in.iter().cloned());
    files.extend(relation.read_in.iter().cloned());
    files.sort();
    files.dedup();
    let needles: Vec<String> =
        ["anchor", "within(", "parent(", "after(", "before(", "nearest("].iter().map(|m| format!(".{m}")).collect();
    let needles: Vec<&str> = needles.iter().map(String::as_str).collect();
    Ok(Value::Array(occurrences(server, &files, &needles, Some(local))))
}

pub fn symbols(server: &Server, params: &Value) -> Result<Value, String> {
    let query = params.get("query").and_then(Value::as_str).unwrap_or("").to_lowercase();
    let mut out = Vec::new();
    for token in server.project.tokens() {
        if token.identity.to_lowercase().contains(&query)
            && let Some(location) = token_location(server, &token)
        {
            out.push(json!({ "name": token.identity, "kind": 14, "location": location, "containerName": "token" }));
        }
    }
    for relation in server.project.relations() {
        if relation.name.to_lowercase().contains(&query)
            && let Some(location) = declaration(server, &relation)
        {
            out.push(json!({ "name": relation.name, "kind": 24, "location": location, "containerName": "relation" }));
        }
    }
    Ok(Value::Array(out))
}

fn location(path: &Path, text: &str, start: usize, end: usize) -> Value {
    let index = LineIndex::new(text);
    json!({ "uri": path_to_uri(path), "range": index.range(start, end) })
}

fn token_location(server: &Server, token: &TokenInfo) -> Option<Value> {
    let path = server.project.path_of(&token.file);
    let text = server.source(&path)?;
    Some(location(&path, &text, token.span.start as usize, token.span.end as usize))
}

/// Where a token's entry in `defineTokens` is: its file's URI and its 0-based line.
pub(crate) fn token_place(server: &Server, token: &TokenInfo) -> Option<(String, u32)> {
    let path = server.project.path_of(&token.file);
    let text = server.source(&path)?;
    let line = LineIndex::new(&text).position(token.span.start as usize).line;
    Some((path_to_uri(&path).as_str().to_owned(), line))
}

/// The relation a local name refers to: declared in this file (`const x = relation("name")`),
/// else imported under that name from the file declaring it.
fn relation_named(server: &Server, path: &Path, text: &str, local: &str) -> Option<RelationInfo> {
    let relations = server.project.relations();
    let file = server.project.display_name(path);
    if let Some(name) = declared_name(text, local) {
        return relations.into_iter().find(|relation| relation.name == name && relation.declared_in.contains(&file));
    }
    relations.into_iter().find(|relation| {
        relation.declared_in.iter().any(|declared| {
            server
                .source(&server.project.path_of(declared))
                .is_some_and(|source| declared_name(&source, local).is_some_and(|name| name == relation.name))
        })
    })
}

/// The relation name in `<local> = relation("name")`.
fn declared_name(text: &str, local: &str) -> Option<String> {
    let mut from = 0;
    while let Some(found) = text[from..].find(local) {
        let start = from + found;
        from = start + local.len();
        let boundary = start == 0 || !is_word(text.as_bytes()[start - 1]);
        let call =
            text[from..].trim_start().strip_prefix('=').and_then(|rest| rest.trim_start().strip_prefix("relation("));
        let argument = call.map(str::trim_start).filter(|_| boundary).unwrap_or_default();
        if let Some(quote) = argument.chars().next().filter(|quote| matches!(quote, '"' | '\'' | '`')) {
            return argument[1..].split(quote).next().map(str::to_owned);
        }
    }
    None
}

fn declaration(server: &Server, relation: &RelationInfo) -> Option<Value> {
    for file in &relation.declared_in {
        let path = server.project.path_of(file);
        let text = server.source(&path).unwrap_or_default();
        for quote in ['"', '\'', '`'] {
            let needle = format!("relation({quote}{}{quote})", relation.name);
            if let Some(start) = text.find(&needle) {
                return Some(location(&path, &text, start, start + needle.len()));
            }
        }
    }
    None
}

/// Uses of `<local><member>` in the given project files; without a match under that name in a file,
/// any `<identifier><member>` whose identifier is bound to the same relation there.
fn occurrences(server: &Server, files: &[String], members: &[&str], local: Option<&str>) -> Vec<Value> {
    let paths: Vec<PathBuf> = files.iter().map(|file| server.project.path_of(file)).collect();
    let needles: Vec<String> = members.iter().map(|member| format!("{}{member}", local.unwrap_or_default())).collect();
    let needles: Vec<&str> = needles.iter().map(String::as_str).collect();
    let documents: Vec<(PathBuf, String)> =
        paths.iter().filter_map(|path| server.source(path).map(|text| (path.clone(), text))).collect();
    search(&documents, &needles)
}

/// Whether a file is written by a tool rather than a person: a generated module (`*.gen.ts`, under
/// `src/generated/`), a build (`dist/`) or an installed package.
fn generated(path: &Path) -> bool {
    let written = path.to_string_lossy().replace('\\', "/");
    let name = written.rsplit('/').next().unwrap_or_default();
    name.contains(".gen.")
        || ["/src/generated/", "/dist/", "/node_modules/"].iter().any(|folder| written.contains(folder))
}

/// The uses of `token` in one file, each over its chain as written: `space.4`, `space[4]` and
/// `space["4"]` are the same use. A chain is a use when its name is bound by an import to a group
/// whose member is the token, read as the compiler reads it, so a re-export or a rename (`import {
/// space as spacing }`) counts and a local of the same name does not; in the token's own file, when
/// it is written as the token's identity. Comments and strings are no use.
fn token_uses(
    server: &Server,
    path: &Path,
    text: &str,
    token: &TokenInfo,
    origin: Option<&TokenRef>,
    declaring: bool,
) -> Vec<Value> {
    let bytes = text.as_bytes();
    let script = path.extension().is_some_and(|extension| SCRIPT_EXTENSIONS.iter().any(|known| extension == *known));
    let inert = if script { inert_ranges(text) } else { Vec::new() };
    let index = LineIndex::new(text);
    // What each name the file reads a chain from is bound to, looked up once.
    let mut groups: FxHashMap<&str, Option<IrValue>> = FxHashMap::default();
    let mut out = Vec::new();
    for start in 0..bytes.len() {
        if start > 0 && (is_word(bytes[start - 1]) || bytes[start - 1] == b'.') {
            continue;
        }
        let members = members(text, start);
        let before = inert.partition_point(|(from, _)| *from <= start);
        if members.len() < 2 || (before > 0 && start < inert[before - 1].1) {
            continue;
        }
        let group = groups.entry(members[0].0).or_insert_with(|| {
            import_of(text, members[0].0).map(|(module, export)| server.project.import_value(path, module, export))
        });
        let names: Vec<&str> = members.iter().map(|(member, _)| *member).collect();
        let found = (2..=members.len()).find(|&taken| match group {
            Some(group) => matches!(
                member(group, &names[1..taken]),
                Some(IrValue::Token(found))
                    if found.identity == token.identity && origin.is_none_or(|origin| **found == *origin)
            ),
            None => declaring && names[..taken].join(".") == token.identity,
        });
        if let Some(taken) = found {
            out.push(json!({ "uri": path_to_uri(path), "range": index.range(start, members[taken - 1].1) }));
        }
    }
    out
}

/// Whole-name occurrences of any needle.
fn search(files: &[(PathBuf, String)], needles: &[&str]) -> Vec<Value> {
    let mut out = Vec::new();
    for (path, text) in files {
        for needle in needles {
            let mut from = 0;
            while let Some(found) = text[from..].find(needle) {
                let start = from + found;
                let end = start + needle.len();
                from = end;
                let before = start == 0 || !is_word(text.as_bytes()[start - 1]);
                let last = needle.as_bytes()[needle.len() - 1];
                let after = !is_word(last) || end >= text.len() || !is_word(text.as_bytes()[end]);
                if before && after {
                    out.push(location(path, text, start, end));
                }
            }
        }
    }
    out
}
