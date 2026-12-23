//! Rename for tokens (KRN-DX-006): the last key of a token, in `defineTokens`, in every use of it
//! and in every theme that sets it. A rename is whole or refused: the project is compiled again with
//! the edits, and one that would compile to anything else is not offered.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use kirana_frontend::sfc::COMPONENT_EXTENSIONS;
use kirana_ir::TokenRef;
use kirana_project::{SCRIPT_EXTENSIONS, TokenInfo, collect_sources};
use kirana_shared::FxHashMap;
use serde_json::{Value, json};

use crate::actions::replace;
use crate::hover::tokens_read;
use crate::navigation::{Reader, generated, naming_files};
use crate::object::{key_name, key_text, member_text, object_at};
use crate::text::{LineIndex, chain_at, inert_ranges, is_word, members, path_to_uri};
use crate::{Server, document_position};

/// One edit of a file: the bytes it replaces and what it writes.
type Edit = (usize, usize, String);

/// The tokens of one identity, the one an import reads, and where the key naming them is written.
type Named = (Vec<TokenInfo>, Option<std::sync::Arc<TokenRef>>, (usize, usize));

/// A token that can be renamed.
struct Target {
    token: TokenInfo,
    origin: Option<std::sync::Arc<TokenRef>>,
    /// The other tokens of its identity, which other files declare.
    others: Vec<PathBuf>,
    declared: PathBuf,
    /// Its key where it is declared, as written.
    key: (usize, usize),
    name: String,
    /// The key under the cursor, without its quotes, in the document asked about.
    at: (usize, usize),
}

/// The range of the key under the cursor and its name; nothing when the cursor is on no token's key,
/// so another server may answer, and an error with the reason when it is on one that cannot be
/// renamed.
pub(crate) fn prepare(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let Some(target) = target(server, &path, &text, offset)? else { return Ok(Value::Null) };
    let range = LineIndex::new(&text).range(target.at.0, target.at.1);
    Ok(json!({ "range": range, "placeholder": target.name }))
}

pub(crate) fn rename(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let new = params.get("newName").and_then(Value::as_str).unwrap_or_default().trim();
    let target = target(server, &path, &text, offset)?.ok_or("Kirana: there is no token's key here to rename")?;
    let identity = &target.token.identity;
    let refuse = |why: String| Err(format!("Kirana: `{identity}` cannot be renamed: {why}"));
    let numeric = new.starts_with(|c: char| c.is_ascii_digit()) && new.parse::<f64>().is_ok();
    let unusable = |c: char| c.is_control() || "\"'`\\[]".contains(c) || (c == '.' && !numeric);
    if new.is_empty() || new == "__proto__" || new.contains(unusable) {
        return refuse(format!("`{new}` is no key a token can have"));
    }
    let renamed = format!("{}{new}", &identity[..identity.len() - target.name.len()]);
    let taken = server.project.tokens().into_iter().any(|token| {
        token.file == target.token.file
            && token.identity.strip_prefix(&renamed).is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
    });
    if taken {
        return refuse(format!("its group already has the key `{new}`"));
    }
    let mut edits: BTreeMap<PathBuf, Vec<Edit>> = BTreeMap::new();
    let mut texts: BTreeMap<PathBuf, String> = BTreeMap::new();
    let mut files = naming_files(server, &path, &target.declared);
    // The packages beside this one may import it, though this session compiles none of their files.
    if let Some(workspace) = workspace(&server.root) {
        collect_sources(&workspace, &mut files, SCRIPT_EXTENSIONS);
        collect_sources(&workspace, &mut files, COMPONENT_EXTENSIONS);
        files.sort();
        files.dedup();
    }
    for file in files {
        let source = server.source(&file).unwrap_or_default();
        let declaring = file == target.declared;
        // With another token of this name in the project, a file's compile says which it reads.
        let own = declaring || server.reads(&file, &target.declared);
        let another = target.others.iter().any(|other| file == *other || server.reads(&file, other));
        if another && !own {
            continue;
        }
        let place = |at: usize| {
            format!("{}:{}", server.project.display_name(&file), LineIndex::new(&source).position(at).line + 1)
        };
        let mut reader = Reader::new(server, &file, &source, &target.token, target.origin.as_deref(), declaring);
        let read = reader.read();
        let themes = theme_keys(&mut reader);
        let uses = read.uses.iter().map(|used| used.start);
        let found = uses.chain(read.unclear.iter().copied()).chain(themes.iter().map(|key| key.0)).min();
        if let Some(at) = found {
            if !editable(server, &file) {
                return refuse(format!("{} uses it and is not a source file of this project", place(at)));
            }
            if another || !(own || target.others.is_empty()) {
                return refuse(format!(
                    "another file declares a token of this name, and {} may read either",
                    place(at)
                ));
            }
        }
        if let Some(at) = read.unclear.first() {
            return refuse(format!("{} reads its group in a way that does not say which token it names", place(*at)));
        }
        let component = COMPONENT_EXTENSIONS.iter().any(|known| file.extension().is_some_and(|it| it == *known));
        let mut written: Vec<Edit> = themes
            .into_iter()
            .chain(declaring.then_some(target.key))
            .map(|(from, to)| (from, to, key_text(new, quote_of(&source[from..to], component))))
            .collect();
        written.extend(read.uses.iter().map(|used| {
            let quote = quote_of(&source[used.member..used.end], component);
            (used.member, used.end, member_text(new, quote))
        }));
        if !written.is_empty() {
            written.sort();
            texts.insert(file.clone(), applied(&source, &written));
            edits.insert(file, written);
        }
    }
    if let Some(file) = differs(server, &target, &renamed, &texts) {
        return refuse(format!("{file} would not compile to the same styles: it reads the key in another way"));
    }
    let changes: serde_json::Map<String, Value> = edits
        .into_iter()
        .map(|(file, edits)| {
            let source = server.source(&file).unwrap_or_default();
            let index = LineIndex::new(&source);
            let edits = edits.iter().map(|(from, to, text)| replace(&index, *from, *to, text)).collect();
            (path_to_uri(&file).as_str().to_owned(), Value::Array(edits))
        })
        .collect();
    Ok(json!({ "changes": changes }))
}

/// The token whose last key is under the cursor, in a use or where it is declared; `None` when there
/// is none, an error when there is one that no rename could be whole for.
fn target(server: &Server, path: &Path, text: &str, offset: usize) -> Result<Option<Target>, String> {
    let Some((found, origin, at)) = token_at(server, path, text, offset) else { return Ok(None) };
    let identity = found[0].identity.clone();
    let refuse = |why: String| Err(format!("Kirana: `{identity}` cannot be renamed: {why}"));
    let place = |token: &TokenInfo| server.project.path_of(&token.file);
    // Of tokens that share an identity, the one this document declares or its compile read.
    let meant: Vec<&TokenInfo> = match found.as_slice() {
        [only] => vec![only],
        many => many.iter().filter(|token| place(token) == path || server.reads(path, &place(token))).collect(),
    };
    let token = match meant.as_slice() {
        [token] => (*token).clone(),
        // Whichever it is, it is declared outside the project.
        _ if !found.iter().any(|token| editable(server, &place(token))) => found[0].clone(),
        _ => {
            let count = found.len();
            return refuse(format!("{count} tokens have this name, and this file does not say which it reads"));
        }
    };
    let declared = place(&token);
    if !editable(server, &declared) {
        return refuse(format!("it is declared in {}, which is not a source file of this project", token.file));
    }
    let source = server.source(&declared).unwrap_or_default();
    let start = token.span.start as usize;
    let key = declared_key(&source, start);
    let name = key.and_then(|key| key_name(&source[key.0..key.1])).unwrap_or_default().to_owned();
    // The entry may be written for another group too, by an object both are made from.
    let shared = server
        .project
        .tokens()
        .iter()
        .any(|other| other.file == token.file && other.span == token.span && other.identity != identity);
    let own = !name.is_empty() && identity.strip_suffix(&name).is_some_and(|group| group.ends_with('.'));
    let Some(key) = key.filter(|_| own && !shared) else {
        return refuse(format!("its key is not written in the `defineTokens` of {}", token.file));
    };
    if let Some(config) = configured(server, &identity) {
        return refuse(format!("{config} names it in a string"));
    }
    let others = found.iter().map(&place).filter(|other| *other != declared).collect();
    Ok(Some(Target { token, origin, others, declared, key, name, at }))
}

/// Whether a rename may edit a file: a source under the project's root that a person writes.
fn editable(server: &Server, file: &Path) -> bool {
    server.indexes(file) && !generated(file)
}

/// The workspace the project at `root` is a package of: the nearest folder above it that lists
/// packages.
fn workspace(root: &Path) -> Option<PathBuf> {
    let lists = |folder: &&Path| {
        folder.join("pnpm-workspace.yaml").exists()
            || std::fs::read_to_string(folder.join("package.json")).is_ok_and(|text| text.contains("\"workspaces\""))
    };
    root.ancestors().skip(1).find(lists).map(Path::to_path_buf)
}

/// The tokens the key at the cursor names, as the document's import reads them, and that key's range.
fn token_at(server: &Server, path: &Path, text: &str, offset: usize) -> Option<Named> {
    // A key's name, without the dot, the brackets and the quotes around it.
    let bare = |from: usize, to: usize| {
        let around = |c: char| matches!(c, '.' | '[' | ']' | '"' | '\'');
        let written = &text[from..to];
        let start = from + written.len() - written.trim_start_matches(around).len();
        (start, from + written.trim_end_matches(around).len())
    };
    let display = server.project.display_name(path);
    let entries = server.project.tokens();
    // On the key of an entry in `defineTokens`.
    let entry = entries.iter().filter(|token| token.file == display).find_map(|token| {
        let key = declared_key(text, token.span.start as usize).filter(|key| key.0 <= offset && offset <= key.1)?;
        Some((token, key))
    });
    if let Some((token, key)) = entry {
        let named = entries.iter().filter(|other| other.identity == token.identity).cloned().collect();
        return Some((named, None, bare(key.0, key.1)));
    }
    let (chain, start, _) = chain_at(text, offset)?;
    let (tokens, origin) = tokens_read(server, path, &chain, text);
    let first = tokens.first()?;
    let written = members(text, start);
    let member = written[written.len() - 2].1;
    let end = written[written.len() - 1].1;
    // Of the chain, the last key is the token's own; the names before it are the group's. Without an
    // import, a chain names a token only where the token is declared.
    let declaring = origin.is_some() || tokens.iter().any(|token| token.file == display);
    let mut reader = Reader::new(server, path, text, first, origin.as_deref(), true);
    let read = offset > member && declaring && reader.read().uses.iter().any(|used| used.start == start);
    read.then(|| (tokens.clone(), origin.clone(), bare(member, end)))
}

/// The key of the entry written at `start`, its quotes included; `None` when no key is written there
/// (the tokens come from an object declared elsewhere).
fn declared_key(text: &str, start: usize) -> Option<(usize, usize)> {
    let entry = text.get(start..).unwrap_or_default();
    let length = match entry.chars().next() {
        Some(quote @ ('"' | '\'')) => entry[1..].find(quote).map_or(0, |close| close + 2),
        _ => entry.bytes().take_while(|byte| is_word(*byte) || *byte == b'.').count(),
    };
    entry[length..].trim_start().starts_with(':').then_some((start, start + length))
}

/// The project's configuration file that names the token in a string, which no rename rewrites.
fn configured(server: &Server, identity: &str) -> Option<String> {
    let files = std::fs::read_dir(&server.root).into_iter().flatten().flatten();
    let mut names = files.map(|file| file.file_name().to_string_lossy().into_owned());
    names.find_map(|name| {
        let named = name.starts_with("kirana.config.");
        let text = named.then(|| server.source(&server.root.join(&name)).unwrap_or_default())?;
        let named = inert_ranges(&text).into_iter().map(|(from, to)| &text[from..to]).any(|written| {
            !written.starts_with('/')
                && written.match_indices(identity).any(|(at, _)| {
                    let part = |c: char| c == '.' || c == '-' || (c.is_ascii() && is_word(c as u8));
                    !written[..at].ends_with(part) && !written[at + identity.len()..].starts_with(part)
                })
        });
        named.then_some(name)
    })
}

/// The keys that set the token in the themes a file makes: `md` in `defineTheme(size, { md: … })`,
/// each as written.
fn theme_keys(reader: &mut Reader<'_>) -> Vec<(usize, usize)> {
    let text = reader.text;
    let calls = text.match_indices("defineTheme").map(|(at, name)| at + name.len());
    calls
        .filter(|at| !reader.is_inert(*at))
        .collect::<Vec<_>>()
        .into_iter()
        .filter_map(|at| {
            let argument = text[at..].trim_start().strip_prefix('(')?.trim_start();
            let group = members(text, text.len() - argument.len());
            let names: Vec<&str> = group.iter().map(|(name, _)| *name).collect();
            let after = text[group.last()?.1..].trim_start().strip_prefix(',')?.trim_start();
            let mut rest = reader.rest(&names)?;
            let mut open = text.len() - after.len();
            // Down the groups the theme writes, to the token's own key.
            loop {
                let (key, value, left) = object_at(text, open)?.entries.iter().rev().find_map(|entry| {
                    let (key, value) = entry.pair?;
                    let left = rest.strip_prefix(key_name(&text[key.0..key.1])?)?;
                    (left.is_empty() || left.starts_with('.')).then(|| (key, value, left.to_owned()))
                })?;
                if left.is_empty() {
                    return Some(key);
                }
                (rest, open) = (left[1..].to_owned(), value.0);
            }
        })
        .collect()
}

/// The quotes a name replacing `written` takes: its own, else double ones in a script and single ones
/// in a component, whose attributes are written in double ones.
fn quote_of(written: &str, component: bool) -> char {
    let own = written.chars().find(|c| matches!(c, '"' | '\''));
    own.unwrap_or(if component { '\'' } else { '"' })
}

/// `text` with `edits` made, which are in order and apart.
fn applied(text: &str, edits: &[Edit]) -> String {
    let mut out = String::with_capacity(text.len());
    let mut from = 0;
    for (start, end, new) in edits {
        out.push_str(&text[from..*start]);
        out.push_str(new);
        from = *end;
    }
    out + &text[from..]
}

/// The first file that compiles to something else with `texts` in place of the project's: a use the
/// text did not show (a key read off a copy of the group, a utility's scale) is a declaration lost, a
/// diagnostic more or a token of another value. Only the files that read the token's compile again.
fn differs(server: &Server, target: &Target, renamed: &str, texts: &BTreeMap<PathBuf, String>) -> Option<String> {
    let mut files = server.reached(&target.declared, true);
    files.extend(texts.keys().cloned());
    files.sort();
    files.dedup();
    let facts = |texts: &BTreeMap<PathBuf, String>, identity: &str| {
        let project = server.overlaid(texts);
        let tree = project.compile_tree(&files);
        let mut facts: FxHashMap<String, Vec<String>> = FxHashMap::default();
        let blocks = tree.components.iter().flat_map(|(_, modules, _)| modules).map(|module| module.id.clone());
        let angular = tree.angular.iter().map(|(_, module, _)| module.id.clone());
        for module in files.iter().cloned().chain(blocks).chain(angular) {
            let atoms = project.sites(&module).into_iter().flat_map(|site| site.atoms);
            facts.entry(project.display_name(&module)).or_default().extend(atoms.map(|atom| {
                // An assigned token's property is its custom property, which the rename names anew.
                let property = if atom.property.starts_with("--") { "--" } else { &atom.property };
                format!("{property} {:?} {} {}", atom.conditions, atom.target, unnamed(&atom.value))
            }));
        }
        for diagnostic in &tree.diagnostics {
            facts.entry(diagnostic.file.clone()).or_default().push(diagnostic.code.code().to_owned());
        }
        for token in project.tokens() {
            let own = token.file == target.token.file && token.identity == identity;
            let name = if own { renamed } else { &token.identity };
            facts.entry(token.file.clone()).or_default().push(format!("{name} {}", unnamed(&token.value)));
        }
        facts.values_mut().for_each(|facts| facts.sort());
        facts
    };
    let before = facts(&BTreeMap::new(), &target.token.identity);
    let after = facts(texts, renamed);
    let mut changed: Vec<&String> =
        before.iter().filter(|(file, facts)| after.get(*file) != Some(facts)).map(|(file, _)| file).collect();
    changed.sort();
    changed.first().map(|file| (*file).clone())
}

/// A value without the names of the custom properties it reads, which a renamed token's follow.
fn unnamed(value: &str) -> String {
    let mut parts = value.split("var(--");
    let first = parts.next().unwrap_or_default().to_owned();
    parts.fold(first, |out, part| out + "var(" + part.trim_start_matches(|c: char| c.is_ascii() && is_word(c as u8)))
}
