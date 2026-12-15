//! The stylesheet's source map (KRN-OUT-012): each rule of a stylesheet this session wrote, mapped
//! to the property key that wrote it, so a browser's Styles pane shows the file and line behind an
//! atomic class.
//!
//! The places are read out of the stylesheet's final text (`kirana_emit::source_map::places`), so a
//! lowered or minified stylesheet maps as exactly as one written plainly. Each place is resolved from
//! where each entry's key was written (`WrittenEntry::site`, recorded only once a host asks,
//! `Project::record_written`), then from what the session keeps for the language server: where every
//! class is produced (`OriginIndex`, the `css()`, `sx` or recipe site), and where every token is
//! declared (the catalogue). A build that asks for no map records and pays nothing.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use kirana_emit::source_map::{Lines, Original, PlaceKind, SourceMap, class_in, places};
use kirana_ir::Op;
use kirana_shared::FxHashMap;

use crate::{Project, State};

/// What a stylesheet's source map is written for.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MapOptions {
    /// The stylesheet's name, for the map's `file`; left out when `None`.
    pub file: Option<String>,
    /// The directory the map names its sources from: the one the map is served from, so a browser
    /// finds them, and no absolute path is written (KRN-OUT-006).
    pub sources_from: PathBuf,
}

/// Where a place was written: a module, and a byte offset in the text it was compiled from.
type Site = (PathBuf, u32);

/// The sites a place may map to, best first.
type Sites = std::rc::Rc<[Site]>;

/// A module's text as a map names it: the file holding it, that file's text, where the module starts
/// in it, and how long the module is (a component's script block is part of its component).
struct Source {
    file: PathBuf,
    text: String,
    start: usize,
    len: usize,
    lines: Lines,
}

impl Project {
    /// A source map (version 3) of `css`, a stylesheet this session wrote ([`Project::stylesheet`],
    /// [`Project::finished_stylesheet`]), as JSON.
    ///
    /// Each selector of an atom's rule, and each declaration it holds, maps to the first key that
    /// writes the atom's class, by module path, then by place in the module (KRN-OUT-012); for an
    /// entry that recorded no key (none was written in the module that compiled it, or the session
    /// does not record them), to the first site that produces it, in the same order. A token's
    /// `:root` or mode declaration, and its `@property` rule, map to its entry in `defineTokens`. Every
    /// other rule (layer statements, themes, keyframes and the other definitions, whose declaring call
    /// the session does not keep) starts an unmapped segment, so it never reads as the rule before it.
    /// The sources are named from `options.sources_from` and carry their text, as a transformed
    /// module's map does.
    pub fn source_map(&self, css: &str, options: &MapOptions) -> String {
        self.map_of(css, None, options)
    }

    /// A source map of `css`, a dense stylesheet (D-084, [`Project::dense_stylesheet`]), as
    /// [`Project::source_map`] gives one: `written` is the same stylesheet before its names were made
    /// dense, which names each rule's atom as the session knows it. Renaming changes no rule's shape,
    /// so the two texts hold the same places in the same order: each is read in `written` and mapped
    /// from where `css` holds it. Two texts that differ in shape (`written` is not `css`'s) map by
    /// `css`'s own names.
    pub fn dense_source_map(&self, css: &str, written: &str, options: &MapOptions) -> String {
        self.map_of(css, Some(written), options)
    }

    fn map_of(&self, css: &str, written: Option<&str>, options: &MapOptions) -> String {
        let held = places(css);
        let read = written.map(places).filter(|read| read.len() == held.len());
        let segments = {
            let mut state = self.state.write().expect("not poisoned");
            if !state.origins.built {
                let State { origins, modules, .. } = &mut *state;
                origins.build(&self.names, modules.iter());
            }
            let sites = self.map_sites(&state, read.as_deref().unwrap_or(&held));
            // Each site at the place `css` holds, in the same order.
            sites.into_iter().zip(&held).map(|((_, site), place)| (place.offset, site)).collect::<Vec<_>>()
        };
        // The modules read so far, each once, and the place each segment maps to: the first of its
        // sites that a file holds. A site past its module's own text (a template binding appended to a
        // component's block) is in no file, and the next site is tried.
        let mut sources: BTreeMap<PathBuf, Option<Source>> = BTreeMap::new();
        let chosen: Vec<(usize, Option<(PathBuf, usize)>)> = segments
            .into_iter()
            .map(|(offset, sites)| {
                let site = sites.and_then(|sites| {
                    sites.iter().find_map(|(module, at)| {
                        let source =
                            sources.entry(module.clone()).or_insert_with(|| self.source_of(module)).as_ref()?;
                        let at = *at as usize;
                        (at <= source.len).then(|| (module.clone(), source.start + at))
                    })
                });
                (offset, site)
            })
            .collect();
        let from = crate::absolute(&options.sources_from);
        let name = |file: &Path| {
            crate::path::relative(&from, file).as_deref().unwrap_or(file).to_string_lossy().replace('\\', "/")
        };
        // The files the map names, sorted, each once: two blocks of one component are one source.
        let mut files: BTreeMap<String, &Source> = BTreeMap::new();
        let mut named: BTreeMap<&PathBuf, String> = BTreeMap::new();
        for (_, site) in &chosen {
            if let Some((module, _)) = site
                && !named.contains_key(module)
            {
                let source = sources[module].as_ref().expect("chosen from a source");
                let file = name(&source.file);
                files.entry(file.clone()).or_insert(source);
                named.insert(module, file);
            }
        }
        let index: FxHashMap<&str, u32> =
            files.keys().enumerate().map(|(at, file)| (file.as_str(), at as u32)).collect();
        let mut map = SourceMap {
            sources: files.keys().cloned().collect(),
            contents: Some(files.values().map(|source| source.text.clone()).collect()),
            mappings: Vec::with_capacity(chosen.len()),
        };
        for (offset, site) in &chosen {
            let original = site.as_ref().map(|(module, at)| {
                let file = &named[module];
                let source = files[file];
                let (line, column) = source.lines.position(&source.text, *at);
                Original { source: index[file.as_str()], line, column }
            });
            // One unmapped segment ends a mapped run; more would say nothing.
            if original.is_some() || map.mappings.last().is_some_and(|(_, last)| last.is_some()) {
                map.mappings.push((*offset, original));
            }
        }
        map.to_json(css, options.file.as_deref())
    }

    /// Each place of the stylesheet with the site that produced it, in the order of the text.
    fn map_sites(&self, state: &State, places: &[kirana_emit::source_map::Place<'_>]) -> Vec<(usize, Option<Sites>)> {
        let origins = &state.origins;
        let mut rank = vec![0u32; origins.modules.len()];
        for (at, module) in origins.order.iter().enumerate() {
            rank[*module as usize] = at as u32;
        }
        let known = |class: &str| origins.by_class.get(class).is_some_and(|entries| !entries.is_empty());
        // A longhand a runtime merge unfolds from a shorthand atom is written where some module can
        // unfold it, and produced by no site of its own: it maps where the shorthand does.
        let siblings = state.index.sibling_shorthands(&self.names);
        let atom = |class: &str| known(class) || siblings.contains_key(class);
        let keys = self.written_keys(state);
        // A class's sites: the keys that write it, by module path, then by place in the module; then,
        // for an entry that recorded no key, the sites that produce it, in the same order. A site
        // that only applies a style never comes before a key that writes it.
        let class_sites = |class: &str| -> Sites {
            let class = if known(class) { class } else { &siblings[class] };
            let mut written: Vec<&(Arc<Path>, u32)> = keys.get(class).into_iter().flatten().collect();
            written.sort_unstable();
            written.dedup();
            let mut sites: Vec<(u32, u32, u32)> = origins.by_class[class]
                .iter()
                .map(|(module, span)| (rank[*module as usize], span.0, *module))
                .collect();
            sites.sort_unstable();
            let produced =
                sites.into_iter().map(|(_, at, module)| (origins.modules[module as usize].as_path().to_path_buf(), at));
            written.into_iter().map(|(module, at)| (module.to_path_buf(), *at)).chain(produced).collect()
        };
        let token_site = |variable: &str| -> Option<Sites> {
            let token = state.tokens.get(variable)?;
            // The first file defining it, in name order, that lists the token's entry.
            let mut files: Vec<&String> = state.defined_by.get(variable).into_iter().flatten().collect();
            files.sort_unstable();
            files.into_iter().find_map(|file| {
                let entries = state.catalogue.get(file).map_or(&[][..], |(_, entries)| entries.as_slice());
                let entry = entries.iter().find(|entry| entry.identity == token.identity);
                entry.map(|entry| Sites::from([(self.path_of(file), entry.span.0)]))
            })
        };
        let markers = [format!(".{}m-light", self.names.prefix), format!(".{}m-dark", self.names.prefix)];
        // What the declarations of the block being read map to: its rule's first atom, or for a
        // token's rule (`:root`, a mode marker's), each declaration's own token.
        let mut rule: Option<Sites> = None;
        let mut tokens = false;
        places
            .iter()
            .map(|place| {
                let site = match place.kind {
                    PlaceKind::Selector { text, first } => {
                        let site = class_in(text, atom).map(class_sites);
                        if first {
                            rule.clone_from(&site);
                            tokens = text == ":root" || markers.iter().any(|marker| marker == text);
                        } else {
                            rule = rule.take().or_else(|| site.clone());
                            tokens = false;
                        }
                        site
                    }
                    PlaceKind::Declaration(name) => rule.clone().or_else(|| tokens.then(|| token_site(name)).flatten()),
                    PlaceKind::AtRule(text) => {
                        rule = text.strip_prefix("@property ").and_then(|variable| token_site(variable.trim()));
                        tokens = false;
                        rule.clone()
                    }
                };
                (place.offset, site)
            })
            .collect()
    }

    /// Where the keys of every entry the session compiled were written, by the class of the entry's
    /// atom: each entry's own record (`WrittenEntry::site`), kept only while the session records
    /// how entries were written (`Project::record_written`).
    fn written_keys(&self, state: &State) -> FxHashMap<String, Vec<(Arc<Path>, u32)>> {
        let mut keys: FxHashMap<String, Vec<(Arc<Path>, u32)>> = FxHashMap::default();
        for record in state.modules.values() {
            for (_, handle) in &record.handles {
                for op in &handle.ops {
                    let Op::Set(key, _) = op else { continue };
                    if let Some(site) = key.written.0.as_ref().and_then(|written| written.site.clone()) {
                        keys.entry(self.names.class(op)).or_default().push(site);
                    }
                }
            }
        }
        keys
    }

    /// The text a module was compiled from, as a map names it: its own file, or for a component's
    /// script block (`Card.vue.setup.ts`, no file of its own) the component, from the block's start.
    /// `None` for a module no file holds.
    fn source_of(&self, module: &Path) -> Option<Source> {
        let source = |file: PathBuf, text: String, start: usize, len: usize| {
            let lines = Lines::new(&text);
            Some(Source { file, text, start, len, lines })
        };
        if let Ok(text) = self.fs.read_to_string(module) {
            let len = text.len();
            return source(module.to_path_buf(), text, 0, len);
        }
        let component = module.with_extension("").with_extension("");
        let framework = kirana_frontend::sfc::framework_of(&component)?;
        let text = self.fs.read_to_string(&component).ok()?;
        let block = kirana_frontend::sfc::scan(framework, &text)
            .blocks
            .into_iter()
            .find(|block| block.id(&component) == module)?;
        source(component, text, block.start, block.end - block.start)
    }
}
