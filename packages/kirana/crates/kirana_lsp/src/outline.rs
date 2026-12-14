//! A document's styles as structure (KRN-DX-014): its `css()` and `recipe()` handles, tokens and
//! relations in the outline; folding for style objects with their summary as the folded text;
//! highlights between a key and the elements that receive it; and the "used by" count.

use std::collections::BTreeSet;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use kirana_project::SiteAtom;
use kirana_shared::FxHashMap;
use serde_json::{Value, json};

use crate::hover::{atoms_of, site_at};
use crate::model;
use crate::summary::{is_binding, summarize};
use crate::text::{LineIndex, path_to_uri};
use crate::{Server, document, document_position};

/// The `css()` and `recipe()` sites of a document, with the name each is bound to.
pub(crate) fn definitions(server: &Server, path: &Path, text: &str) -> Vec<((usize, usize), String, bool)> {
    let mut seen = BTreeSet::new();
    server
        .sites(path)
        .iter()
        .map(|site| (site.span.start as usize, site.span.end as usize))
        .filter(|span| seen.insert(*span))
        .filter_map(|span| {
            let site = text.get(span.0..span.1)?;
            let recipe = site.starts_with("recipe(");
            (recipe || site.starts_with("css(")).then(|| {
                let name = model::binding_name(text, span.0)
                    .unwrap_or_else(|| if recipe { "recipe()" } else { "css()" }.to_owned());
                (span, name, recipe)
            })
        })
        .collect()
}

pub(crate) fn document_symbols(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text) = document(server, params)?;
    let index = LineIndex::new(&text);
    let sites = server.sites(&path);
    let mut out = Vec::new();
    for (span, name, recipe) in definitions(server, &path, &text) {
        let detail = summarize(&atoms_of(&sites, (span.0 as u32, span.1 as u32)), 48);
        let start = index.position(span.0);
        out.push(json!({
            "name": name,
            "detail": detail,
            // Class for a recipe (it has variants), variable for a style.
            "kind": if recipe { 5 } else { 13 },
            "range": index.range(span.0, span.1),
            "selectionRange": { "start": start, "end": start },
        }));
    }
    let file = server.project.display_name(&path);
    for token in server.project.tokens().into_iter().filter(|token| token.file == file) {
        out.push(json!({
            "name": token.identity,
            "detail": token.value,
            "kind": 14,
            "range": index.range(token.span.start as usize, token.span.end as usize),
            "selectionRange": index.range(token.span.start as usize, token.span.start as usize),
        }));
    }
    for relation in server.project.relations().into_iter().filter(|relation| relation.declared_in.contains(&file)) {
        for quote in ['"', '\'', '`'] {
            let needle = format!("relation({quote}{}{quote})", relation.name);
            if let Some(start) = text.find(&needle) {
                out.push(json!({
                    "name": relation.name,
                    "detail": "relation",
                    "kind": 24,
                    "range": index.range(start, start + needle.len()),
                    "selectionRange": index.range(start, start),
                }));
                break;
            }
        }
    }
    out.sort_by_key(|symbol| {
        (symbol["range"]["start"]["line"].as_u64(), symbol["range"]["start"]["character"].as_u64())
    });
    Ok(Value::Array(out))
}

pub(crate) fn folding_ranges(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text) = document(server, params)?;
    let index = LineIndex::new(&text);
    let sites = server.sites(&path);
    let mut out = Vec::new();
    for (span, _, _) in definitions(server, &path, &text) {
        let (start, end) = (index.position(span.0).line, index.position(span.1).line);
        if end <= start {
            continue;
        }
        // The closing `})` stays visible; the folded text is what the style sets.
        out.push(json!({
            "startLine": start,
            "endLine": end - 1,
            "kind": "region",
            "collapsedText": summarize(&atoms_of(&sites, (span.0 as u32, span.1 as u32)), 60),
        }));
    }
    Ok(Value::Array(out))
}

/// The ranges `kirana/styleRanges` returns for a client's style fold: each style object (from after
/// its `css(` to before its `)`), whether it spans lines, and its summary.
pub(crate) fn style_ranges(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text) = document(server, params)?;
    let index = LineIndex::new(&text);
    let sites = server.sites(&path);
    let mut out = Vec::new();
    for (span, name, _) in definitions(server, &path, &text) {
        let site = &text[span.0..span.1];
        // A definition is a call: `css(` … `)`.
        let (open, close) = (site.find('(').unwrap_or(0), site.rfind(')').unwrap_or(site.len()));
        out.push(json!({
            "name": name,
            "multiline": site[open..close].contains('\n'),
            "range": index.range(span.0 + open + 1, span.0 + close),
            "summary": summarize(&atoms_of(&sites, (span.0 as u32, span.1 as u32)), 72),
        }));
    }
    Ok(Value::Array(out))
}

pub fn highlights(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text, offset) = document_position(server, params)?;
    let index = LineIndex::new(&text);
    let Some((span, atoms)) = site_at(server, &path, &text, offset) else { return Ok(Value::Null) };
    let site = &text[span.0..span.1];
    let sites = server.sites(&path);
    let mut out = Vec::new();
    if site.starts_with("css(") || site.starts_with("recipe(") {
        // On a key: the key, and every element in this document that receives what it sets.
        let Some(crate::hover::Focus::Property(property)) = crate::hover::key_at(&text, offset) else {
            return Ok(Value::Null);
        };
        let classes: BTreeSet<&str> =
            atoms.iter().filter(|atom| crate::hover::covers(atom, &property)).map(|atom| atom.class.as_str()).collect();
        if let Some(key) = model::key_offset(site, &property) {
            out.push(json!({ "range": index.range(span.0 + key, span.0 + key), "kind": 3 }));
        }
        let mut seen = BTreeSet::new();
        for other in sites.iter() {
            let other_span = (other.span.start as usize, other.span.end as usize);
            let Some(other_text) = text.get(other_span.0..other_span.1) else { continue };
            if is_binding(other_text)
                && other.atoms.iter().any(|atom| classes.contains(atom.class.as_str()))
                && seen.insert(other_span)
            {
                out.push(json!({ "range": index.range(other_span.0, other_span.1), "kind": 2 }));
            }
        }
    } else {
        // On an element: the keys in this document that set what it receives.
        let classes: BTreeSet<&str> = atoms.iter().map(|atom| atom.class.as_str()).collect();
        for (definition, _, _) in definitions(server, &path, &text) {
            let definition_text = &text[definition.0..definition.1];
            for atom in atoms_of(&sites, (definition.0 as u32, definition.1 as u32)) {
                if classes.contains(atom.class.as_str())
                    && let Some(key) = model::key_offset(definition_text, &atom.property)
                {
                    let at = definition.0 + key;
                    let range = index.range(at, at + key_length(definition_text, key));
                    if !out.iter().any(|existing| existing["range"] == json!(range)) {
                        out.push(json!({ "range": range, "kind": 3 }));
                    }
                }
            }
        }
        out.push(json!({ "range": index.range(span.0, span.1), "kind": 2 }));
    }
    Ok(Value::Array(out))
}

/// The length of the key written at `at` (with its quotes).
fn key_length(text: &str, at: usize) -> usize {
    let rest = &text[at..];
    match rest.chars().next() {
        Some(quote @ ('"' | '\'')) => rest[1..].find(quote).map_or(1, |end| end + 2),
        _ => rest.find(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '$')).unwrap_or(rest.len()),
    }
}

/// The files a "used by" count reads, each read once. One serves every definition of a document, so
/// a code lens over twenty definitions reads a file once, not twenty times.
struct Files<'s> {
    server: &'s Server,
    loaded: FxHashMap<PathBuf, Option<String>>,
}

impl<'s> Files<'s> {
    fn new(server: &'s Server) -> Self {
        Files { server, loaded: FxHashMap::default() }
    }

    fn get(&mut self, file: &Path) -> Option<&str> {
        if !self.loaded.contains_key(file) {
            let loaded = self.server.source(file);
            self.loaded.insert(file.to_path_buf(), loaded);
        }
        self.loaded[file].as_deref()
    }
}

/// The elements across the project that receive anything a `css()` or `recipe()` site produces:
/// `(file, span)` of each, the definition itself excluded.
pub(crate) fn uses(server: &Server, path: &Path, span: (usize, usize)) -> Vec<(PathBuf, (usize, usize))> {
    let atoms = atoms_of(&server.sites(path), (span.0 as u32, span.1 as u32));
    let produced = model::produced(server, atoms.iter());
    Uses::new(server, &produced).of(path, span, &atoms)
}

/// The origins of some definitions' classes, read once for every definition asked about: a code
/// lens counts the uses of each definition in a document, and a common declaration's origins are in
/// most of a project's files.
pub(crate) struct Uses<'p> {
    server: &'p Server,
    files: Files<'p>,
    /// Each origin as its class and its site, indexes into `classes` and `sites`, in the order the
    /// origins list them.
    origins: Vec<(usize, usize)>,
    classes: FxHashMap<&'p str, usize>,
    sites: Vec<UseSite<'p>>,
    /// The element sites whose `sx` holds each word: an element uses a definition when its `sx`
    /// names it. The words are its expression's: an element recorded with its other attributes
    /// would otherwise be named by one of those (`data-card`).
    words: FxHashMap<String, Vec<usize>>,
    /// The definition each class, site and named element was last marked for, by the count of
    /// definitions asked about (`asked`): marks need no clearing between definitions.
    asked: u32,
    class_marks: Vec<u32>,
    seen: Vec<u32>,
    named: Vec<u32>,
}

/// A site an origin is at.
struct UseSite<'p> {
    file: &'p Path,
    span: (usize, usize),
    /// Whether its text is an element's `sx`; a definition, and a span its file's text no longer
    /// has, are not.
    element: bool,
}

impl<'p> Uses<'p> {
    pub fn new(server: &'p Server, produced: &'p model::Produced) -> Self {
        let mut files = Files::new(server);
        let mut classes: FxHashMap<&str, usize> = FxHashMap::default();
        // Paths compare by their bytes here: the session's are normalized, and `Path`'s comparison
        // and hash walk components, which thousands of origins would pay for.
        let mut slots: FxHashMap<(&OsStr, (usize, usize)), usize> = FxHashMap::default();
        let mut sites: Vec<UseSite<'p>> = Vec::new();
        let mut words: FxHashMap<String, Vec<usize>> = FxHashMap::default();
        let mut origins = Vec::with_capacity(produced.len());
        for (file, span, class) in produced {
            let next = classes.len();
            let class = *classes.entry(class.as_str()).or_insert(next);
            let site = *slots.entry((file.as_os_str(), *span)).or_insert_with(|| {
                let index = sites.len();
                let text =
                    files.get(file).and_then(|source| source.get(span.0..span.1)).filter(|text| is_binding(text));
                let expression = text.map(crate::summary::binding_expression);
                for word in expression.into_iter().flat_map(|text| text.split(|c: char| !is_word(c))) {
                    match words.get_mut(word) {
                        Some(sites) => sites.push(index),
                        None => {
                            words.insert(word.to_owned(), vec![index]);
                        }
                    }
                }
                sites.push(UseSite { file, span: *span, element: text.is_some() });
                index
            });
            origins.push((class, site));
        }
        let (class_count, site_count) = (classes.len(), sites.len());
        Uses {
            server,
            files,
            origins,
            classes,
            sites,
            words,
            asked: 0,
            class_marks: vec![0; class_count],
            seen: vec![0; site_count],
            named: vec![0; site_count],
        }
    }

    /// The elements that receive most of what the definition spanning `span` in `path` produces, as
    /// `(file, span)` in the order the origins list them; `atoms` are the definition's. An element
    /// of another file counts only when the definition's binding is exported and that file read
    /// `path`: equal declarations share a class and two files may bind theirs to one name, so the
    /// name and the classes alone would count the elements of a style that only looks the same.
    pub fn of(&mut self, path: &Path, span: (usize, usize), atoms: &[SiteAtom]) -> Vec<(PathBuf, (usize, usize))> {
        self.asked += 1;
        let asked = self.asked;
        let classes: BTreeSet<&str> = atoms.iter().map(|atom| atom.class.as_str()).collect();
        for &class in classes.iter().filter_map(|class| self.classes.get(class)) {
            self.class_marks[class] = asked;
        }
        // The name the definition is bound to (`title` for `styles.title`): an element uses it when
        // its `sx` names it. Every `font-weight: 600` in a project shares one class, so classes
        // alone would count elements that never mention the handle.
        let source = self.files.get(path);
        let name = source.and_then(|source| model::binding_name(source, span.0));
        // Whether the binding leaves its module (`styles` of `styles.title`): one a module keeps to
        // itself reaches no other file's element, whatever that file names its own.
        let exported = match (&name, source) {
            (Some(name), Some(source)) => model::exports(source, name.split('.').next().unwrap_or(name)),
            _ => true,
        };
        let name = name.as_deref().map(|name| name.rsplit('.').next().unwrap_or(name));
        if let Some(name) = name {
            for &site in self.words.get(name).into_iter().flatten() {
                self.named[site] = asked;
            }
        }
        let mut out: Vec<(PathBuf, (usize, usize))> = Vec::new();
        // Whether the definition reaches each file an element is in, asked once per file.
        let mut reached: FxHashMap<&OsStr, bool> = FxHashMap::default();
        for &(class, site) in &self.origins {
            let found = &self.sites[site];
            // An element is judged once: whether it counts depends on it alone, not on which of the
            // definition's classes found it.
            if self.class_marks[class] != asked
                || found.file.as_os_str() == path.as_os_str() && found.span == span
                || self.seen[site] == asked
            {
                continue;
            }
            self.seen[site] = asked;
            if !found.element || name.is_some() && self.named[site] != asked {
                continue;
            }
            let server = self.server;
            let reaches = || server.same_module(found.file, path) || exported && server.reads(found.file, path);
            if !*reached.entry(found.file.as_os_str()).or_insert_with(reaches) {
                continue;
            }
            // Equal declarations share a class: an element counts when it receives most of what the
            // definition produces, not one declaration it happens to share.
            let received = self
                .server
                .site_classes(found.file, found.span)
                .into_iter()
                .filter(|class| classes.contains(class.as_str()))
                .collect::<BTreeSet<String>>()
                .len();
            if received * 2 >= classes.len().max(1) {
                out.push((found.file.to_path_buf(), found.span));
            }
        }
        out
    }
}

/// Whether a character belongs to a name, as an element's `sx` is split into the names it holds.
fn is_word(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '$'
}

/// `kirana.showUses`: `[uri, offset]` → the locations of the elements a definition reaches.
pub(crate) fn show_uses(server: &Server, path: &Path, text: &str, offset: usize) -> Value {
    let Some((span, _)) = site_at(server, path, text, offset) else { return json!([]) };
    let locations: Vec<Value> = uses(server, path, span)
        .into_iter()
        .map(|(file, site)| {
            // `uses` read every file it returns.
            let source = server.source(&file).unwrap_or_default();
            let index = LineIndex::new(&source);
            json!({ "uri": path_to_uri(&file), "range": index.range(site.0, site.1) })
        })
        .collect();
    Value::Array(locations)
}
