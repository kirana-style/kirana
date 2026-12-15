//! A document's styles as structure (KRN-DX-014): its `css()` and `recipe()` handles, tokens and
//! relations in the outline; folding for style objects with their summary as the folded text;
//! highlights between a key and the elements that receive it; and the "used by" count.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;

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
    loaded: FxHashMap<PathBuf, Option<Rc<str>>>,
}

impl<'s> Files<'s> {
    fn new(server: &'s Server) -> Self {
        Files { server, loaded: FxHashMap::default() }
    }

    fn get(&mut self, file: &Path) -> Option<Rc<str>> {
        if !self.loaded.contains_key(file) {
            let loaded = self.server.source(file).map(Rc::from);
            self.loaded.insert(file.to_path_buf(), loaded);
        }
        self.loaded[file].clone()
    }
}

/// The elements across the project that use a `css()` or `recipe()` site: `(file, span)` of each,
/// the definition itself excluded.
pub(crate) fn uses(server: &Server, path: &Path, span: (usize, usize)) -> Vec<(PathBuf, (usize, usize))> {
    let atoms = atoms_of(&server.sites(path), (span.0 as u32, span.1 as u32));
    Uses::new(server).of(path, span, &atoms)
}

/// The "used by" counts of some definitions, every file they read, and every file's elements and
/// definitions, read once: a code lens counts the uses of each definition in a document, and an
/// exported one reaches every file that imports it.
pub(crate) struct Uses<'p> {
    server: &'p Server,
    files: Files<'p>,
    /// Each file's elements, in the order of their spans.
    elements: FxHashMap<PathBuf, Rc<[Element]>>,
    /// Each file's named definitions.
    named: FxHashMap<PathBuf, Rc<[Named]>>,
}

/// An element: an `sx` the compiler recorded as a site, or one it recorded none for, with the
/// member chains its expression names.
struct Element {
    span: (usize, usize),
    chains: Vec<String>,
    site: bool,
}

/// A definition's span and the name it is bound to (`styles.row`); `partial` when that name is
/// only the key of an object bound to no name (`row` of `make({ row: css(…) })`).
#[derive(Clone)]
struct Named {
    span: (usize, usize),
    name: String,
    partial: bool,
}

impl<'p> Uses<'p> {
    pub fn new(server: &'p Server) -> Self {
        Uses { server, files: Files::new(server), elements: FxHashMap::default(), named: FxHashMap::default() }
    }

    /// The elements that use the definition spanning `span` in `path`, as `(file, span)` by file and
    /// then span; `atoms` are the definition's.
    ///
    /// A named definition is used where an `sx` names it: in its own module, and, when its binding is
    /// exported, in a file whose compile read its file. Equal declarations share a class and two files
    /// may bind theirs to one name, so neither the classes nor the name alone say which style an
    /// element was given; the name and where it can be read from do. The element counts whatever a
    /// later style in its `sx` replaces, and on a component, which applies its `sx` on an element of
    /// its own: the compiler records no site there, so the attribute is read from the text.
    pub fn of(&mut self, path: &Path, span: (usize, usize), atoms: &[SiteAtom]) -> Vec<(PathBuf, (usize, usize))> {
        let Some(named) = self.named(path).iter().find(|named| named.span == span).cloned() else {
            return self.unnamed(path, span, atoms);
        };
        let head = named.name.split('.').next().unwrap_or(&named.name);
        let exported = self.files.get(path).is_some_and(|source| model::exports(&source, head));
        let classes: BTreeSet<&str> = atoms.iter().map(|atom| atom.class.as_str()).collect();
        let mut out = Vec::new();
        for file in self.server.reached(path, exported) {
            let here = self.server.same_module(&file, path);
            let source = self.files.get(&file).unwrap_or_default();
            let elements = self.elements(&file);
            let rivals = self.named(&file);
            let rivals: Vec<&Named> = rivals.iter().filter(|other| !(here && other.span == span)).collect();
            for element in elements.iter() {
                let uses = element.chains.iter().any(|chain| {
                    let fit = match chain.strip_suffix(named.name.as_str()).and_then(|head| head.strip_suffix('.')) {
                        // Through a namespace import in another file: `ui.card` for `import * as ui`.
                        Some(namespace) if !here && imports_namespace(&source, namespace) => 1,
                        _ => fit(chain, &named),
                    };
                    fit > 0 && self.wins(&file, element, chain, (fit, here), &classes, &rivals)
                });
                if uses {
                    out.push((file.clone(), element.span));
                }
            }
        }
        out
    }

    /// Whether `chain` in `element` is the counted definition's and not one of `rivals`, the other
    /// definitions in the element's `file`: one it names more closely wins (`other.row` is not
    /// `styles.row`), and so does the file's own of one name over an imported one, which it hides.
    /// Two bindings of one name in one file (one shadowing the other) are told apart by their
    /// classes: the element is the one it receives more of.
    fn wins(
        &self,
        file: &Path,
        element: &Element,
        chain: &str,
        (fit, here): (u8, bool),
        classes: &BTreeSet<&str>,
        rivals: &[&Named],
    ) -> bool {
        let sites = self.server.sites(file);
        let received = |of: &BTreeSet<&str>| {
            atoms_of(&sites, (element.span.0 as u32, element.span.1 as u32))
                .iter()
                .map(|atom| atom.class.as_str())
                .filter(|class| of.contains(class))
                .collect::<BTreeSet<&str>>()
                .len()
        };
        rivals.iter().all(|other| {
            let other_fit = crate::outline::fit(chain, other);
            if other_fit != fit || other_fit == 0 {
                return other_fit < fit;
            }
            if !here {
                return false;
            }
            if !element.site {
                return true;
            }
            let theirs = atoms_of(&sites, (other.span.0 as u32, other.span.1 as u32));
            let theirs: BTreeSet<&str> = theirs.iter().map(|atom| atom.class.as_str()).collect();
            received(classes) >= received(&theirs)
        })
    }

    /// An unnamed definition (`sx={css(…)}`, `export default css(…)`): the elements its module, or a
    /// file that read it, applies most of it on, and the component whose `sx` it is written in.
    fn unnamed(&mut self, path: &Path, span: (usize, usize), atoms: &[SiteAtom]) -> Vec<(PathBuf, (usize, usize))> {
        let classes: BTreeSet<&str> = atoms.iter().map(|atom| atom.class.as_str()).collect();
        let mut seen = BTreeSet::new();
        let mut out: Vec<(PathBuf, (usize, usize))> = self
            .elements(path)
            .iter()
            .filter(|element| !element.site && element.span.0 <= span.0 && span.1 <= element.span.1)
            .map(|element| (path.to_path_buf(), element.span))
            .collect();
        for (file, found, _) in self.server.origins(&classes) {
            if file == path && found == span || !seen.insert((file.clone(), found)) {
                continue;
            }
            let element = self.files.get(&file).and_then(|source| source.get(found.0..found.1).map(is_binding));
            if element != Some(true) || !(self.server.same_module(&file, path) || self.server.reads(&file, path)) {
                continue;
            }
            // Equal declarations share a class: an element counts when it receives most of what the
            // definition produces, not one declaration it happens to share.
            let sites = self.server.sites(&file);
            let received = atoms_of(&sites, (found.0 as u32, found.1 as u32))
                .iter()
                .map(|atom| atom.class.as_str())
                .filter(|class| classes.contains(class))
                .collect::<BTreeSet<&str>>()
                .len();
            if received * 2 >= classes.len().max(1) {
                out.push((file, found));
            }
        }
        out
    }

    /// A file's elements: the `sx` sites the compiler recorded, and the `sx={…}` attributes it
    /// recorded none for.
    fn elements(&mut self, file: &Path) -> Rc<[Element]> {
        if let Some(elements) = self.elements.get(file) {
            return elements.clone();
        }
        let sites = self.server.sites(file);
        let source = self.files.get(file).unwrap_or_default();
        let mut elements: Vec<Element> = Vec::new();
        let mut seen = BTreeSet::new();
        for site in sites.iter() {
            let span = (site.span.start as usize, site.span.end as usize);
            let Some(text) = source.get(span.0..span.1).filter(|text| is_binding(text)) else { continue };
            if seen.insert(span) {
                elements.push(Element { span, chains: chains(expression(text)), site: true });
            }
        }
        let recorded = elements.len();
        for (attribute, expression) in sx_attributes(&source) {
            let overlaps = |element: &Element| element.span.0 < attribute.1 && attribute.0 < element.span.1;
            if !elements[..recorded].iter().any(overlaps) {
                let chains = chains(&source[expression.0..expression.1]);
                elements.push(Element { span: attribute, chains, site: false });
            }
        }
        elements.sort_by_key(|element| element.span);
        let elements: Rc<[Element]> = elements.into();
        self.elements.insert(file.to_path_buf(), elements.clone());
        elements
    }

    /// A file's definitions that are bound to a name.
    fn named(&mut self, file: &Path) -> Rc<[Named]> {
        if let Some(named) = self.named.get(file) {
            return named.clone();
        }
        let source = self.files.get(file).unwrap_or_default();
        let named: Rc<[Named]> = definitions(self.server, file, &source)
            .into_iter()
            .filter_map(|(span, _, _)| {
                let name = model::binding_name(&source, span.0)?;
                let partial = !name.contains('.') && source[..span.0].trim_end().ends_with(':');
                Some(Named { span, name, partial })
            })
            .collect();
        self.named.insert(file.to_path_buf(), named.clone());
        named
    }
}

/// The expression an element's site holds: Angular's `[sx]="…"` and `bind-sx="…"` keep it in quotes.
fn expression(site: &str) -> &str {
    let expression = crate::summary::binding_expression(site);
    match expression.split_once('=') {
        Some(("[sx]" | "bind-sx", value)) => value.trim_matches(['"', '\'']),
        _ => expression,
    }
}

/// How closely `chain` (`styles.row`) names `named`: 2 when it is its name, 1 when the name is
/// partial and the chain ends with it, 0 when the chain names something else.
fn fit(chain: &str, named: &Named) -> u8 {
    if chain == named.name {
        2
    } else if named.partial && chain.strip_suffix(named.name.as_str()).is_some_and(|head| head.ends_with('.')) {
        1
    } else {
        0
    }
}

/// Whether `source` imports a module as `namespace` (`import * as ui from …`).
fn imports_namespace(source: &str, namespace: &str) -> bool {
    source.match_indices("* as ").any(|(at, prefix)| {
        source[at + prefix.len()..].strip_prefix(namespace).is_some_and(|rest| !rest.starts_with(is_word))
    })
}

/// The member chains an `sx` expression names, `?.` read as `.`: `styles.row` and `dock` in
/// `dock ? styles.row : null`. Strings, numbers and an object's keys name nothing, and a member of
/// a call or an index (`.row` of `pick().row`) keeps its leading dot.
fn chains(expression: &str) -> Vec<String> {
    let bytes = expression.as_bytes();
    let mut out = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let byte = bytes[at];
        if matches!(byte, b'"' | b'\'' | b'`') {
            at = expression[at + 1..].find(byte as char).map_or(bytes.len(), |end| at + end + 2);
            continue;
        }
        if !is_word(byte as char) {
            at += 1;
            continue;
        }
        let word_end =
            |from: usize| from + expression[from..].find(|c: char| !is_word(c)).unwrap_or(bytes.len() - from);
        if byte.is_ascii_digit() {
            at = word_end(at);
            continue;
        }
        let prior = expression[..at].trim_end();
        let mut chain = String::from(if prior.ends_with('.') && !prior.ends_with("...") { "." } else { "" });
        loop {
            let end = word_end(at);
            chain.push_str(&expression[at..end]);
            at = end;
            let dot =
                if expression[at..].starts_with("?.") { 2 } else { usize::from(expression[at..].starts_with('.')) };
            if dot == 0 || !bytes.get(at + dot).is_some_and(|&next| is_word(next as char) && !next.is_ascii_digit()) {
                break;
            }
            chain.push('.');
            at += dot;
        }
        let key = prior.ends_with(['{', ',']) && expression[at..].trim_start().starts_with(':');
        if !key {
            out.push(chain);
        }
    }
    out
}

/// The `sx={…}` attributes of the JSX tags in `text`: each attribute's span and its expression's.
/// The compiler records no site for an `sx` given to a component, which applies it on an element of
/// its own, nor for one it merges at runtime: the text says where the author wrote them.
fn sx_attributes(text: &str) -> Vec<((usize, usize), (usize, usize))> {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    for (open, _) in text.match_indices('<') {
        let start = open + 1;
        if !bytes.get(start).is_some_and(|&first| first.is_ascii_alphabetic() || first == b'_' || first == b'$') {
            continue;
        }
        let name = |from: usize| {
            from + text[from..]
                .find(|c: char| !(is_word(c) || matches!(c, '.' | '-' | ':')))
                .unwrap_or(text.len() - from)
        };
        let mut at = name(start);
        loop {
            let spaced = text[at..].len() - text[at..].trim_start().len();
            at += spaced;
            if bytes.get(at) == Some(&b'{') {
                // A spread: `{...props}`.
                match skip_braces(text, at) {
                    Some(end) => at = end,
                    None => break,
                }
                continue;
            }
            let attribute = at;
            at = name(at);
            if at == attribute || spaced == 0 {
                break;
            }
            let after = text[at..].trim_start();
            let Some(value) = after.strip_prefix('=') else { continue };
            let value_at = text.len() - value.trim_start().len();
            let end = match bytes.get(value_at) {
                Some(&quote @ (b'"' | b'\'')) => text[value_at + 1..].find(quote as char).map(|end| value_at + end + 2),
                Some(b'{') => skip_braces(text, value_at),
                _ => None,
            };
            let Some(end) = end else { break };
            if &text[attribute..at] == "sx" && bytes[value_at] == b'{' {
                out.push(((attribute, end), (value_at + 1, end - 1)));
            }
            at = end;
        }
    }
    out
}

/// The end of the braces opening at `open`, past strings, template literals and comments; `None`
/// when they never close. A quote that does not close on its line is text (`{on && <p>Don't</p>}`).
fn skip_braces(text: &str, open: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut depth = 0usize;
    let mut at = open;
    while at < bytes.len() {
        match bytes[at] {
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(at + 1);
                }
            }
            quote @ (b'"' | b'\'') => {
                let line = text[at + 1..].find('\n').map_or(text.len(), |end| at + 1 + end);
                if let Some(end) = text[at + 1..line].find(quote as char) {
                    at += end + 1;
                }
            }
            b'`' => {
                at += 1;
                while bytes.get(at).is_some_and(|&byte| byte != b'`') {
                    if bytes[at..].starts_with(b"${") {
                        at = skip_braces(text, at + 1)? - 1;
                    }
                    at += 1;
                }
            }
            b'/' if text[at..].starts_with("//") => at += text[at..].find('\n').unwrap_or(text.len() - at),
            b'/' if text[at..].starts_with("/*") => at += text[at..].find("*/")? + 1,
            _ => {}
        }
        at += 1;
    }
    None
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
