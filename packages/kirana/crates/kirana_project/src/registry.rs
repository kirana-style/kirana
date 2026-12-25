//! The atom registry: what each module contributes to the stylesheet (KRN-OUT-008), and the
//! project-wide checks over it.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::{Arc, OnceLock};

use kirana_diagnostics::{Code, Diagnostic, Span, apply_level};
use kirana_emit::{Body, EmitOptions, EmitOutput, emit_body, emit_with_body};
use kirana_evaluator::{Definitions, read_markers, read_relations};
use kirana_ir::canonical;
use kirana_ir::dense::{self, Edit, Use};
use kirana_ir::{
    Atom, Dep, EntryKey, Handle, Hash, LadderRank, Names, Op, Property, Recipe, Target, ladder_rank, same_rank,
};
use kirana_shared::{FxHashMap, FxHashSet};
use kirana_transform::TransformOutput;
use lightningcss::targets::{Browsers, Targets};

use crate::{Project, State};

/// One module's contribution.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ModuleRecord {
    /// `(site span, handle)` for every handle written into the module's output.
    pub handles: Vec<((u32, u32), Arc<Handle>)>,
    /// `(site span, recipe)` for every recipe written; its handles are in `handles` too.
    pub recipes: Vec<((u32, u32), Arc<Recipe>)>,
    /// Shared with the atom index, which holds every module's atoms.
    pub atoms: Vec<Arc<Atom>>,
    pub marker_deps: Vec<Dep>,
    pub anchors: Vec<String>,
    /// Relation markers read by atoms, each with the site of the first handle that reads it, where
    /// `relation-without-anchor` points.
    pub reads: Vec<(String, (u32, u32))>,
    /// `(shorthand, target)` for every unfold token in the module's handles (D-045).
    pub unfolds: Vec<(Property, Target)>,
    /// `(name, marker, optional)` relations declared here.
    pub relations: Vec<(String, String, bool)>,
    /// Every definition the module's code names where the compiler marked it (a dense build), as
    /// often as it names it: what dense codes are counted from before any chunk is renamed (D-084).
    pub definitions: Vec<String>,
}

impl ModuleRecord {
    pub(crate) fn new(names: &Names, output: &TransformOutput, definitions: &Definitions) -> Self {
        let mut record = ModuleRecord {
            handles: output.handles.clone(),
            recipes: output.recipes.clone(),
            marker_deps: output.marker_deps.clone(),
            anchors: output.anchors.clone(),
            relations: definitions.relations.clone(),
            definitions: output.code.as_deref().map_or_else(Vec::new, |code| {
                dense::marked_definitions(&names.prefix, code).into_iter().map(str::to_owned).collect()
            }),
            ..ModuleRecord::default()
        };
        let mut seen = kirana_shared::FxHashSet::default();
        // A handle written at several sites (a style written out in full, which the session answers
        // with one handle wherever it is written, or one binding read again) is recorded at its
        // first: its classes, unfolds and reads are the same at every other.
        let mut recorded = kirana_shared::FxHashSet::default();
        // The class string the code generator wrote for a handle, by the handle itself: the output
        // holds each one, so no two share an address.
        let written: FxHashMap<*const Handle, &str> =
            output.classes.iter().map(|(handle, classes)| (Arc::as_ptr(handle), classes.as_str())).collect();
        for (site, handle) in &output.handles {
            if !recorded.insert(Arc::as_ptr(handle)) {
                continue;
            }
            // A class of that string for each op, after the handle's markers. Building a name hashes
            // its conditions and its value, and the generator did so for every one of these.
            let mut classes = written.get(&Arc::as_ptr(handle)).map(|classes| {
                let markers: usize = handle.markers.iter().map(|marker| marker.len() + 1).sum();
                classes.get(markers..).unwrap_or_default().split(' ')
            });
            for op in &handle.ops {
                let class = classes.as_mut().and_then(Iterator::next);
                let Op::Set(key, value) = op else { continue };
                let class = class.map_or_else(|| Cow::Owned(names.class(op)), Cow::Borrowed);
                debug_assert!(*class == names.class(op));
                // A class seen already (handles of one module share their entries) is not kept again.
                if seen.insert(class.clone()) {
                    let class = class.into_owned();
                    record.atoms.push(Arc::new(Atom { class, key: key.clone(), value: value.clone() }));
                }
            }
            for op in &handle.ops {
                if let Op::Unfold { target, shorthand, .. } = op {
                    let unfold = (shorthand.clone(), target.clone());
                    if !record.unfolds.contains(&unfold) {
                        record.unfolds.push(unfold);
                    }
                }
            }
            for marker in read_relations(handle) {
                if !record.reads.iter().any(|(read, _)| *read == marker) {
                    // The entry that reads it, when this module wrote it; else the site of the
                    // handle, a style evaluated elsewhere.
                    let written = definitions.relation_reads.iter().find(|(read, _)| *read == marker);
                    let at = written.map_or(*site, |(_, span)| *span);
                    record.reads.push((marker, at));
                }
            }
        }
        record
    }

    /// Whether the module contributes nothing.
    pub fn is_empty(&self) -> bool {
        self.atoms.is_empty() && self.marker_deps.is_empty() && self.unfolds.is_empty()
    }

    /// What decides the stylesheet: atom classes, marker dependencies and unfolds.
    pub(crate) fn css_key(&self) -> (Vec<&str>, &[Dep], &[(Property, Target)]) {
        (self.atoms.iter().map(|atom| atom.class.as_str()).collect(), &self.marker_deps, &self.unfolds)
    }
}

/// What every module contributes to the stylesheet, kept as records change, so that writing it walks
/// the atoms once instead of every module's copy of them, in the order it writes them.
#[derive(Debug, Default)]
pub(crate) struct AtomIndex {
    /// Class → each module writing it, with its atom. The stylesheet takes the first module's, in
    /// path order: two atoms share a class only when `class-name-collision` reports them.
    atoms: FxHashMap<Arc<str>, Writers>,
    /// Every class in the stylesheet's order (D-036): ranked when it arrives, and again only when
    /// the atom written for it ranks otherwise, so writing the stylesheet sorts nothing. Grouped by
    /// rank, since most classes share one of a few: placing a class compares ranks among those few,
    /// then classes alone.
    ordered: BTreeMap<LadderRank, BTreeSet<Arc<str>>>,
    /// Shorthand → the classes of its atoms, so the shorthands a runtime merge unfolds (every one a
    /// shorthand of the property table) are found without walking every class. A class names its
    /// property, whichever module's atom is written.
    by_property: BTreeMap<Arc<str>, BTreeSet<Arc<str>>>,
    /// The marker dependencies of each module that has any, in path order.
    marker_deps: BTreeMap<ModuleKey, Vec<Dep>>,
    /// Shorthand → target → how many unfold tokens name it, across modules.
    unfolds: BTreeMap<Arc<str>, BTreeMap<Target, usize>>,
}

/// The modules writing one class, and the rank of the atom the stylesheet takes from them.
#[derive(Debug)]
struct Writers {
    rank: LadderRank,
    modules: BTreeMap<ModuleKey, Arc<Atom>>,
    /// The longhand rules a runtime unfold of the written atom reads, built when a stylesheet first
    /// needs them and dropped when the class's modules change.
    longhands: OnceLock<Vec<(LadderRank, Atom)>>,
}

impl Writers {
    /// The atom the stylesheet takes: the first module's.
    fn written(&self) -> &Arc<Atom> {
        self.modules.first_key_value().expect("a class has a module").1
    }
}

/// The longhand rules a runtime unfold of `atom` reads, with their ranks.
fn longhands(names: &Names, atom: &Atom) -> Vec<(LadderRank, Atom)> {
    let longhands = kirana_cascade::longhands_of(&atom.key.property.name).unwrap_or_default();
    longhands
        .into_iter()
        .map(|longhand| {
            let key = EntryKey { property: longhand, ..atom.key.clone() };
            let op = Op::Set(key.clone(), atom.value.clone());
            let sibling = Atom { class: names.class(&op), key, value: atom.value.clone() };
            (ladder_rank(&sibling), sibling)
        })
        .collect()
}

/// A module's path as the index orders it: its bytes, each separator as `\0`, which sorts as the
/// path's components do and compares as bytes, where a path compares component by component. A key
/// is shared by every atom of its module.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct ModuleKey(Arc<[u8]>);

impl ModuleKey {
    fn new(path: &Path) -> Self {
        let text = path.to_string_lossy();
        Self(text.bytes().map(|byte| if byte == b'/' || byte == b'\\' { 0 } else { byte }).collect())
    }
}

impl AtomIndex {
    /// Puts `record` in place of `previous` as what the module at `path` writes. A class both write
    /// stays where it is unless its atom now ranks otherwise, so recompiling a module ranks only
    /// what it changed.
    pub(crate) fn replace(&mut self, path: &Path, previous: Option<&ModuleRecord>, record: &ModuleRecord) {
        let module = ModuleKey::new(path);
        if let Some(previous) = previous {
            let kept: FxHashSet<&str> = record.atoms.iter().map(|atom| atom.class.as_str()).collect();
            for atom in previous.atoms.iter().filter(|atom| !kept.contains(atom.class.as_str())) {
                self.remove_atom(&module, &atom.class);
            }
            self.marker_deps.remove(&module);
            for (shorthand, target) in &previous.unfolds {
                let targets = self.unfolds.get_mut(&shorthand.name).expect("added with the record");
                let count = targets.get_mut(target).expect("added with the record");
                *count -= 1;
                if *count == 0 {
                    targets.remove(target);
                    if targets.is_empty() {
                        self.unfolds.remove(&shorthand.name);
                    }
                }
            }
        }
        for atom in &record.atoms {
            self.add_atom(&module, atom);
        }
        if !record.marker_deps.is_empty() {
            self.marker_deps.insert(module, record.marker_deps.clone());
        }
        for (shorthand, target) in &record.unfolds {
            *self.unfolds.entry(shorthand.name.clone()).or_default().entry(target.clone()).or_default() += 1;
        }
    }

    fn add_atom(&mut self, module: &ModuleKey, atom: &Arc<Atom>) {
        match self.atoms.get_mut(atom.class.as_str()) {
            Some(writers) => {
                let before = writers.written().clone();
                writers.modules.insert(module.clone(), atom.clone());
                self.rerank(&atom.class, &before);
            }
            None => {
                // One copy of the class, shared by the three places that hold it.
                let class: Arc<str> = Arc::from(atom.class.as_str());
                let rank = ladder_rank(atom);
                self.place(&rank, &class);
                let property = &atom.key.property.name;
                if kirana_css_data::is_shorthand(property) {
                    self.by_property.entry(property.clone()).or_default().insert(class.clone());
                }
                let modules = BTreeMap::from([(module.clone(), atom.clone())]);
                self.atoms.insert(class, Writers { rank, modules, longhands: OnceLock::new() });
            }
        }
    }

    fn remove_atom(&mut self, module: &ModuleKey, class: &str) {
        let writers = self.atoms.get_mut(class).expect("added with the record");
        let before = writers.written().clone();
        writers.modules.remove(module);
        if writers.modules.is_empty() {
            let (class, Writers { rank, .. }) = self.atoms.remove_entry(class).expect("found above");
            let property = &before.key.property.name;
            if kirana_css_data::is_shorthand(property) {
                let classes = self.by_property.get_mut(property).expect("added with the class");
                classes.remove(&class);
                if classes.is_empty() {
                    self.by_property.remove(property);
                }
            }
            self.unplace(&rank, &class);
        } else {
            self.rerank(class, &before);
        }
    }

    /// Moves `class` in the stylesheet's order when the atom written for it, once `before`, now
    /// ranks otherwise: only a collision gives one class two ranks.
    fn rerank(&mut self, class: &str, before: &Atom) {
        let writers = self.atoms.get_mut(class).expect("still written");
        writers.longhands.take();
        let after = writers.modules.first_key_value().expect("a class has a module").1;
        if same_rank(before, after) {
            return;
        }
        let rank = ladder_rank(after);
        let old = std::mem::replace(&mut writers.rank, rank.clone());
        let class = self.atoms.get_key_value(class).expect("still written").0.clone();
        self.unplace(&old, &class);
        self.place(&rank, &class);
    }

    /// Puts `class` among the classes of `rank`.
    fn place(&mut self, rank: &LadderRank, class: &Arc<str>) {
        match self.ordered.get_mut(rank) {
            Some(classes) => {
                classes.insert(class.clone());
            }
            None => {
                self.ordered.insert(rank.clone(), BTreeSet::from([class.clone()]));
            }
        }
    }

    /// Takes `class` from the classes of `rank`.
    fn unplace(&mut self, rank: &LadderRank, class: &Arc<str>) {
        let classes = self.ordered.get_mut(rank).expect("placed with the class");
        classes.remove(class);
        if classes.is_empty() {
            self.ordered.remove(rank);
        }
    }

    /// The marker dependencies of every module, each once, in path order.
    fn marker_deps(&self) -> Vec<Dep> {
        let mut deps = Vec::new();
        for dep in self.marker_deps.values().flatten() {
            if !deps.contains(dep) {
                deps.push(dep.clone());
            }
        }
        deps
    }

    /// Each class's written atom with its rank, in the stylesheet's order.
    fn written(&self) -> impl Iterator<Item = (&LadderRank, &Atom)> {
        self.ordered
            .iter()
            .flat_map(move |(rank, classes)| classes.iter().map(move |class| (rank, &**self.atoms[&**class].written())))
    }

    /// A runtime merge can unfold a shorthand atom into its longhands, reusing the atom's value
    /// segment. Those longhand rules exist only where some module can unfold that shorthand: these
    /// are they, in the stylesheet's order. A class a module writes itself keeps that module's atom,
    /// and a class two shorthands' longhands share keeps the one met first.
    fn siblings(&self, names: &Names) -> Vec<(&LadderRank, &Atom)> {
        let mut siblings: Vec<(&LadderRank, &Atom)> = self
            .unfolds
            .iter()
            .flat_map(|(shorthand, targets)| {
                let classes = self.by_property.get(shorthand).into_iter().flatten();
                classes
                    .map(|class| &self.atoms[&**class])
                    .filter(|writers| targets.contains_key(&writers.written().key.target))
            })
            .flat_map(|writers| writers.longhands.get_or_init(|| longhands(names, writers.written())))
            .map(|(rank, sibling)| (rank, sibling))
            .filter(|(_, sibling)| !self.atoms.contains_key(sibling.class.as_str()))
            .collect();
        // A stable sort keeps the first of a class ahead of the others, and `dedup` keeps that one.
        siblings.sort_by(|a, b| a.0.cmp(b.0).then_with(|| a.1.class.cmp(&b.1.class)));
        siblings.dedup_by(|later, earlier| later.1.class == earlier.1.class);
        siblings
    }

    /// Each longhand sibling's class ([`AtomIndex::siblings`]) with the class of the shorthand atom
    /// it unfolds, the first met as `siblings` keeps it: where a source map points a sibling's rule.
    pub(crate) fn sibling_shorthands(&self, names: &Names) -> FxHashMap<String, Arc<str>> {
        let mut out = FxHashMap::default();
        for (shorthand, targets) in &self.unfolds {
            for class in self.by_property.get(shorthand).into_iter().flatten() {
                let writers = &self.atoms[&**class];
                if !targets.contains_key(&writers.written().key.target) {
                    continue;
                }
                for (_, sibling) in writers.longhands.get_or_init(|| longhands(names, writers.written())) {
                    out.entry(sibling.class.clone()).or_insert_with(|| class.clone());
                }
            }
        }
        out
    }

    /// The stylesheet's atoms in its order, with their ranks: each class's written atom, and the
    /// longhand siblings merged in where they rank.
    fn ranked(&self, names: &Names) -> Vec<(&LadderRank, &Atom)> {
        let siblings = self.siblings(names);
        let mut out = Vec::with_capacity(self.atoms.len() + siblings.len());
        let mut rest = siblings.into_iter().peekable();
        for (rank, atom) in self.written() {
            while let Some(sibling) = rest.next_if(|(other, sibling)| (*other, &sibling.class) < (rank, &atom.class)) {
                out.push(sibling);
            }
            out.push((rank, atom));
        }
        out.extend(rest);
        out
    }
}

/// The last stylesheet and the last project diagnostics, with the revision they were computed at
/// ([`crate::State::revision`]). A bundler asks for both once per environment, and a production
/// build has two or more environments compiling the same modules.
#[derive(Debug, Default)]
pub(crate) struct Cached {
    /// `(revision, minify, named, output)`.
    stylesheet: Option<(u64, bool, Option<BTreeSet<String>>, EmitOutput)>,
    /// `(revision, minify, body)`: the rules, which the bundle's names do not change. A dense build
    /// asks for them to assign its codes, then the finished stylesheet heads them (`named`).
    body: Option<(u64, bool, Body)>,
    diagnostics: Option<(u64, Vec<Diagnostic>)>,
    /// The relations those diagnostics left to another configuration ([`RelationReads::left`]).
    left: Vec<String>,
}

/// What a check knows of the other configurations of its run, a workspace's packages with a
/// `kirana.config` each, which may read a relation this one exports (D-090).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum Elsewhere {
    /// There are none: the project was compiled whole.
    #[default]
    Nothing,
    /// What they read is not known yet: an exported relation with no reader here is not reported
    /// but named ([`RelationReads::left`]).
    Unknown,
    /// The relations they read, by marker.
    Reads(BTreeSet<String>),
}

/// The relations of a check that another configuration's check asks about ([`Elsewhere`]), each by
/// its marker, in order.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RelationReads {
    /// Those a module of this configuration reads.
    pub read: Vec<String>,
    /// Those exported and anchored with no reader here, left to the run that knows what the other
    /// configurations read ([`Elsewhere::Unknown`]).
    pub left: Vec<String>,
}

/// The relations an exported value lets another module read: the relation itself, or a read of it (a
/// condition, a style that reads it, or the bound `within`), at any depth of an object or array. A
/// module that exports `{ anchor, style: { lyra: ui.within(…) } }` lets others read the
/// relation as surely as one that exports the relation; an exported anchor alone does not, since no
/// other module could read it.
fn relation_markers(value: &kirana_ir::Value, out: &mut BTreeSet<String>) {
    use kirana_ir::{Method, Value};
    let handle = |handle: &kirana_ir::Handle, out: &mut BTreeSet<String>| {
        out.extend(read_relations(handle));
    };
    match value {
        Value::Relation(relation) => {
            out.insert(relation.marker.clone());
        }
        Value::Handle(found) => handle(found, out),
        Value::Recipe(recipe) => {
            let parts = recipe.base.iter().chain(
                recipe
                    .variants
                    .iter()
                    .flat_map(|(_, options)| options.iter().flat_map(|(_, handles)| handles))
                    .chain(recipe.compounds.iter().flat_map(|(_, handles)| handles)),
            );
            parts.for_each(|found| handle(found, out));
        }
        Value::Conditions(conditions) => {
            out.extend(conditions.iter().flat_map(read_markers).map(str::to_owned));
        }
        Value::Method(method) => {
            if let Method::RelationRead(relation, _) | Method::Nearest(relation) = &**method {
                out.insert(relation.marker.clone());
            }
        }
        Value::Array(items) => items.iter().for_each(|item| relation_markers(item, out)),
        Value::Object(entries) => entries.iter().for_each(|(_, item)| relation_markers(item, out)),
        _ => {}
    }
}

impl Project {
    /// The span of `relation("name")` in the file `file` names, or an empty span when it is not
    /// written that way.
    fn declaration(&self, file: &str, name: &str) -> Span {
        let path = self.path_of(file);
        let source = self.fs.read_to_string(&path).unwrap_or_else(|_| self.block_source(&path));
        ["\"", "'", "`"]
            .iter()
            .find_map(|quote| {
                let call = format!("relation({quote}{name}{quote})");
                source.find(&call).map(|start| Span::new(start as u32, (start + call.len()) as u32))
            })
            .unwrap_or_default()
    }

    /// The text of a component's script block (`Card.vue.setup.ts`), which is no file of its own:
    /// spans in it are the module's, which `component_diagnostics` places in the component. Empty for
    /// any other path.
    fn block_source(&self, path: &Path) -> String {
        let component = path.with_extension("").with_extension("");
        let text = self.fs.read_to_string(&component).unwrap_or_default();
        kirana_frontend::sfc::framework_of(&component)
            .map(|framework| kirana_frontend::sfc::scan(framework, &text))
            .and_then(|scanned| scanned.blocks.into_iter().find(|block| block.id(&component) == path))
            .map(|block| text[block.start..block.end].to_owned())
            .unwrap_or_default()
    }

    /// The stylesheet for every module in the build graph (KRN-OUT-001 – -003, -007, -008).
    pub fn stylesheet(&self, minify: bool) -> String {
        self.write_stylesheet(minify, None).css
    }

    /// The stylesheet of a finished bundle (D-086): a variable token that only code names, and no
    /// rule reads, is written when `named` (the token names the bundle's chunks and other
    /// stylesheets still hold) includes it or it is declared `runtime: true`. Returns the stylesheet
    /// and the tokens left out, as `(variable, identity)`.
    pub fn finished_stylesheet(&self, minify: bool, named: &[String]) -> (String, Vec<(String, String)>) {
        let output = self.write_stylesheet(minify, Some(named.iter().cloned().collect()));
        (output.css, output.pruned)
    }

    fn write_stylesheet(&self, minify: bool, named: Option<std::collections::BTreeSet<String>>) -> EmitOutput {
        let (revision, body, output) = {
            let state = self.state.read().expect("not poisoned");
            if let Some(output) = self.cached_stylesheet(&state, minify, &named) {
                return output;
            }
            // Written from the index as it stands, borrowed rather than copied out of it.
            let atoms = state.index.ranked(&self.names);
            let options = self.emit_options(minify, named.clone());
            let (body, fresh) = match &state.cached.body {
                Some((at, cached_minify, body)) if *at == state.revision && *cached_minify == minify => {
                    (body.clone(), false)
                }
                _ => (emit_body(&atoms, &options), true),
            };
            let output = emit_with_body(&atoms, &state.index.marker_deps(), &options, &body);
            (state.revision, fresh.then_some(body), output)
        };
        let mut state = self.state.write().expect("not poisoned");
        if let Some(body) = body {
            state.cached.body = Some((revision, minify, body));
        }
        state.cached.stylesheet = Some((revision, minify, named, output.clone()));
        output
    }

    /// The last stylesheet written, when it was written at this revision with these options.
    fn cached_stylesheet(
        &self,
        state: &State,
        minify: bool,
        named: &Option<std::collections::BTreeSet<String>>,
    ) -> Option<EmitOutput> {
        let (at, cached_minify, cached_named, output) = state.cached.stylesheet.as_ref()?;
        (*at == state.revision && *cached_minify == minify && cached_named == named).then(|| output.clone())
    }

    fn emit_options(&self, minify: bool, named: Option<std::collections::BTreeSet<String>>) -> EmitOptions {
        EmitOptions {
            layers_before: self.config.layers.before.clone(),
            layers_after: self.config.layers.after.clone(),
            tiers: self.config.layers.tiers,
            minify,
            prefix: self.names.prefix.clone(),
            lower_for: self.lowering_targets(),
            named,
        }
    }

    /// From now on, transforms mark every name they write (D-084), so that [`Project::dense_edits`]
    /// renames what the compiler wrote and nothing else. A host turns this on before a dense build.
    pub fn mark_dense(&self) {
        self.dense.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    /// The edits that give a chunk `text` dense names (D-084), renaming marked names and removing
    /// marks: every condition and value hash in the build has a code, assigned the first time it is
    /// seen and kept for the rest of the session, so text renamed earlier stays valid as later
    /// modules compile.
    pub fn dense_edits(&self, text: &str) -> Vec<Edit> {
        self.assign_dense();
        let state = &mut *self.state.write().expect("not poisoned");
        let mut edits = state.dense.edits(&self.names.prefix, text, true, &family_of_code);
        let definitions = state.dense_definitions.written(&self.names.prefix, text);
        if !definitions.is_empty() {
            edits.extend(definitions);
            edits.sort_by_key(|edit| edit.start);
        }
        edits
    }

    /// A chunk `text` with dense names, as [`Project::dense_edits`] applied, written in one pass for a
    /// build that writes no source map; `None` when it names no Kirana class.
    pub fn dense_chunk(&self, text: &str) -> Option<String> {
        self.assign_dense();
        let state = &mut *self.state.write().expect("not poisoned");
        let renamed = state.dense.renamed(&self.names.prefix, text, true, &family_of_code);
        let definitions = state.dense_definitions.written(&self.names.prefix, renamed.as_deref().unwrap_or(text));
        if definitions.is_empty() {
            return renamed;
        }
        Some(dense::apply(renamed.as_deref().unwrap_or(text), &definitions))
    }

    /// A stylesheet `text` with dense names (D-084): every name in it is the compiler's. A definition
    /// keeps its name until it has a code.
    pub fn dense_rename(&self, text: &str) -> String {
        self.assign_dense();
        let state = self.state.read().expect("not poisoned");
        let renamed = state.dense.rename(&self.names.prefix, text, false, &family_of_code);
        dense::apply(&renamed, &state.dense_definitions.edits(&self.names.prefix, &renamed))
    }

    /// A finished stylesheet `text` with dense names, its definitions included (D-084): one with no
    /// code yet (only the stylesheet holds it) gets one unless `named` (the definitions the bundle's
    /// chunks and other assets hold) names it. Those it still writes in full keep their names for
    /// the rest of the session, so a chunk rendered later names them as this stylesheet does.
    pub fn dense_stylesheet(&self, text: &str, named: &[String]) -> String {
        self.assign_dense();
        let state = &mut *self.state.write().expect("not poisoned");
        let named = named.iter().map(String::as_str).collect();
        state.dense_definitions.extend(&self.names.prefix, text, &named);
        let renamed = state.dense.rename(&self.names.prefix, text, false, &family_of_code);
        let edits = state.dense_definitions.written(&self.names.prefix, &renamed);
        dense::apply(&renamed, &edits)
    }

    /// `text`, another stylesheet of the bundle, with every definition that has a code renamed
    /// (D-084), or `None` when it names none: the code was given before the bundle's other files
    /// were seen, so they follow it.
    pub fn dense_definitions_in(&self, text: &str) -> Option<String> {
        let state = self.state.read().expect("not poisoned");
        let edits = state.dense_definitions.edits(&self.names.prefix, text);
        (!edits.is_empty()).then(|| dense::apply(text, &edits))
    }

    /// Codes for the hashes of every name the modules write and the stylesheet holds, counted once
    /// per site that writes them. The stylesheet's names come first, in the order it writes them, so
    /// codes used as often go out in that order (D-084); the modules follow by path, so a build
    /// gives the same codes however its modules compiled. A value hash is counted in its property's
    /// family (`kirana_cascade::value_family`).
    ///
    /// The stylesheet's names are counted from the atoms the writer wrote, in its order
    /// (`Body::written`), not read back out of the text: the rules are written once, kept for the
    /// finished stylesheet, and never parsed. A bridged variable inside a value (`var(--k50-KFHz)`)
    /// is the one name the atoms do not list, so a value that reads one is scanned for it.
    fn assign_dense(&self) {
        let mut state = self.state.write().expect("not poisoned");
        if !state.dense_stale {
            return;
        }
        let prefix = &self.names.prefix;
        // `(family, hash, count)`, the family `None` for a condition.
        let mut hashes: Vec<(Option<dense::Family>, [u8; 4], usize)> = Vec::new();
        // `(code, count)` for each custom property's code (D-084), counted as the hashes are.
        let mut properties: Vec<(String, usize)> = Vec::new();
        // How many times the hashes found next count: once each for the stylesheet's atoms, and for
        // a module's handle as many times as the module writes it.
        let count = std::cell::Cell::new(1);
        let mut found = |hash: Hash<'_>| match hash {
            Hash::Condition(text) => hashes.push((None, text, count.get())),
            Hash::Value(property, text) => {
                hashes.push((Some(kirana_cascade::value_family(property)), text, count.get()));
            }
        };
        let (written, runtime, sheet) = {
            let atoms = state.index.ranked(&self.names);
            let marker_deps = state.index.marker_deps();
            let options = self.emit_options(true, None);
            let body = match &state.cached.body {
                Some((at, true, body)) if *at == state.revision => body.clone(),
                _ => emit_body(&atoms, &options),
            };
            // The whole stylesheet, declarations too, for how often each definition is named: a
            // token many others read is used most where they are declared.
            let sheet = emit_with_body(&atoms, &marker_deps, &options, &body).css;
            let runtime = kirana_emit::runtime_tokens(&atoms, &marker_deps);
            for &index in &body.written {
                let (_, atom) = atoms[index];
                Names::hashes_of(&atom.key, &atom.value, &mut found);
                custom_property(&atom.key.property, 1, &mut properties);
                if atom.value.css.contains("--") {
                    for name in dense::names(prefix, &atom.value.css, false) {
                        if let Some((start, end)) = name.condition.filter(|(start, end)| end - start == 4) {
                            let mut text = [0u8; 4];
                            text.copy_from_slice(&atom.value.css.as_bytes()[start..end]);
                            found(Hash::Condition(text));
                        }
                        let (start, end) = name.property;
                        if end - start == 5 {
                            properties.push((atom.value.css[start..end].to_owned(), 1));
                        }
                    }
                }
            }
            ((state.revision, body), runtime, sheet)
        };
        // The modules' hashes, counted from their ops without writing a class for each. A handle
        // written at many sites is one handle: its hashes are counted once, as many times as it is
        // written.
        let mut records: Vec<_> = state.modules.iter().collect();
        records.sort_unstable_by(|a, b| a.0.cmp(b.0));
        for (_, record) in records {
            // By the handle's address, in the order the module first writes each.
            let mut sites: Vec<(&Arc<Handle>, usize)> = Vec::new();
            let mut at: FxHashMap<*const Handle, usize> = FxHashMap::default();
            for (_, handle) in &record.handles {
                match at.get(&Arc::as_ptr(handle)) {
                    Some(&index) => sites[index].1 += 1,
                    None => {
                        at.insert(Arc::as_ptr(handle), sites.len());
                        sites.push((handle, 1));
                    }
                }
            }
            for (handle, times) in sites {
                count.set(times);
                for op in &handle.ops {
                    Names::hashes(op, &mut found);
                    match op {
                        Op::Set(key, _) | Op::Remove(key) => custom_property(&key.property, times, &mut properties),
                        Op::RemoveProperty(_, property) => custom_property(property, times, &mut properties),
                        Op::Unfold { .. } => {}
                    }
                }
            }
        }
        let uses = hashes.iter().map(|(family, text, count)| {
            let hash = std::str::from_utf8(text).expect("base-62 is ASCII");
            let use_ = match family {
                None => Use::Condition(hash),
                Some(family) => Use::Value { family: *family, hash },
            };
            (use_, *count)
        });
        let properties = properties.iter().map(|(code, count)| (Use::Property(code), *count));
        state.dense.extend(uses.chain(properties));
        // Definitions too, before any chunk is renamed (D-084): those the stylesheet names, in the
        // order it writes them, then those the modules' code names, by path. A token code outside
        // the build reads keeps its name.
        let state = &mut *state;
        state.dense_definitions.keep(runtime.iter().map(String::as_str));
        let mut records: Vec<_> = state.modules.iter().collect();
        records.sort_unstable_by(|a, b| a.0.cmp(b.0));
        let read = dense::definitions(prefix, &sheet).into_iter().map(|(start, end, _)| &sheet[start..end]);
        let named = records.into_iter().flat_map(|(_, record)| record.definitions.iter().map(String::as_str));
        state.dense_definitions.give(prefix, read.chain(named).map(|name| (name, 1)));
        state.cached.body = Some((written.0, true, written.1));
        state.dense_stale = false;
    }

    fn lowering_targets(&self) -> Option<Targets> {
        if self.config.targets_at_floor() {
            return None;
        }
        let targets = self.config.targets.as_ref().expect("below the floor implies targets");
        let encode =
            |version: &Option<kirana_config::Version>| version.as_ref().and_then(kirana_config::encode_version);
        Some(Targets {
            browsers: Some(Browsers {
                chrome: encode(&targets.chrome),
                safari: encode(&targets.safari),
                firefox: encode(&targets.firefox),
                ..Browsers::default()
            }),
            ..Targets::default()
        })
    }

    /// Project-wide diagnostics: relation R1/R2, token namespace and class-name collisions,
    /// target lowering (KRN-CAS-005, KRN-TOK-010, D-037).
    pub fn diagnostics(&self) -> Vec<Diagnostic> {
        let revision = {
            let state = self.state.read().expect("not poisoned");
            if let Some((at, diagnostics)) = &state.cached.diagnostics
                && *at == state.revision
            {
                return diagnostics.clone();
            }
            state.revision
        };
        if *self.elsewhere.read().expect("not poisoned") == Elsewhere::Unknown {
            self.evaluate_relation_modules();
        }
        let (diagnostics, left) = self.check_project();
        let mut state = self.state.write().expect("not poisoned");
        state.cached.diagnostics = Some((revision, diagnostics.clone()));
        state.cached.left = left;
        diagnostics
    }

    /// Says what the other configurations checked in the same run read, before the project is
    /// compiled: a workspace's app reads the relations its package exports, which the package's own
    /// check cannot see (D-090).
    pub fn read_elsewhere(&self, elsewhere: Elsewhere) {
        *self.elsewhere.write().expect("not poisoned") = elsewhere;
        self.state.write().expect("not poisoned").cached.diagnostics = None;
    }

    /// The relations this configuration reads, and those its diagnostics left to another
    /// configuration ([`Project::read_elsewhere`]).
    pub fn relation_reads(&self) -> RelationReads {
        self.diagnostics();
        let state = self.state.read().expect("not poisoned");
        let read: BTreeSet<&str> =
            state.modules.values().flat_map(|record| record.reads.iter().map(|(marker, _)| marker.as_str())).collect();
        RelationReads { read: read.into_iter().map(str::to_owned).collect(), left: state.cached.left.clone() }
    }

    /// Evaluates the exports of each compiled module that declares a relation. Whether a relation is
    /// exported is otherwise known only where another module imported its module, and a module that
    /// only another configuration imports can declare a relation and anchor it too.
    fn evaluate_relation_modules(&self) {
        let declaring: Vec<std::path::PathBuf> = {
            let state = self.state.read().expect("not poisoned");
            state
                .modules
                .iter()
                .filter(|(_, record)| !record.relations.is_empty())
                .map(|(path, _)| path.as_path().to_path_buf())
                .collect()
        };
        for path in &declaring {
            let _ = crate::resolve::ModuleHost::new(self, Vec::new()).exports_of(path);
        }
    }

    fn check_project(&self) -> (Vec<Diagnostic>, Vec<String>) {
        let state = self.state.read().expect("not poisoned");
        let mut out = Vec::new();
        // In path order, each module named once: every table below borrows the name.
        let mut modules: Vec<(Vec<u8>, String, &ModuleRecord)> =
            state.modules.iter().map(|(path, record)| (path_order(path), self.display_name(path), record)).collect();
        modules.sort_unstable_by(|a, b| a.0.cmp(&b.0));
        let mut anchors = BTreeSet::new();
        let mut reads: BTreeMap<&str, (&str, Span)> = BTreeMap::new();
        let mut relation_names: BTreeMap<&str, &str> = BTreeMap::new();
        // Relations declared `{ optional: true }`: read where their anchor's component may not be
        // installed, which R1 leaves alone (D-112), and anchored where their readers may not be,
        // which R2 leaves alone.
        let mut optional_relations = BTreeSet::new();
        let mut classes: FxHashMap<&str, (&Atom, &str)> = FxHashMap::default();
        let mut segments: FxHashMap<&str, (&kirana_ir::EntryKey, &str)> = FxHashMap::default();
        // Definition names (`{prefix}v…`, `t…`, `f…`) are shorter than an atom's class, so they
        // are checked the same way: one name, one definition, or the build is not trustworthy.
        let mut names: FxHashMap<&str, (String, &str)> = FxHashMap::default();
        let mut checked = FxHashSet::default();
        for (_, file, record) in &modules {
            let file = file.as_str();
            anchors.extend(record.anchors.iter().map(String::as_str));
            for (marker, (start, end)) in &record.reads {
                reads.entry(marker).or_insert_with(|| (file, Span::new(*start, *end)));
            }
            for (name, marker, optional) in &record.relations {
                relation_names.insert(marker, name);
                if *optional {
                    optional_relations.insert(marker.as_str());
                }
            }
            for dep in record.marker_deps.iter().chain(record.atoms.iter().flat_map(|atom| &atom.value.deps)) {
                check_named(dep, file, &mut names, &mut checked, &mut out);
            }
            for atom in &record.atoms {
                if let Some((existing, first)) = classes.get(atom.class.as_str()) {
                    if existing.key != atom.key || existing.value.css != atom.value.css {
                        out.push(collision(file, &atom.class, first));
                    }
                } else {
                    classes.insert(&atom.class, (atom, file));
                }
                // The runtime merges by the key segment written in the class name.
                let segment = &atom.class
                    [self.names.prefix.len()..atom.class.rfind('_').expect("atom classes have a value segment")];
                match segments.get(segment) {
                    Some((key, first)) if **key != atom.key => out.push(collision(file, &atom.class, first)),
                    Some(_) => {}
                    None => {
                        segments.insert(segment, (&atom.key, file));
                    }
                }
            }
        }
        // One group name in two packages compiles to two sets of properties, but reads alike in
        // `export`, hovers and code: say so once, where the later package declares it. Only groups
        // in use count: declared by a compiled module, or carried by a binding one imported. A
        // preset's module declares every scale, and a project importing its `space` never reads its
        // `radius` beside its own.
        let in_use: BTreeSet<(&str, &str)> = state
            .groups
            .values()
            .flatten()
            .map(|(package, namespace)| (package.as_str(), namespace.as_str()))
            .collect();
        let mut packages: BTreeMap<&str, Vec<(&str, &str)>> = BTreeMap::new();
        for ((package, namespace), files) in &state.namespaces {
            if !in_use.contains(&(package.as_str(), namespace.as_str())) {
                continue;
            }
            let file = files.iter().next().expect("a namespace has a file");
            packages.entry(namespace).or_default().push((package, file));
        }
        for (namespace, declared) in &packages {
            let (first_package, first_file) = declared[0];
            for (_, file) in &declared[1..] {
                out.push(Diagnostic::new(
                    Code::TokenNamespaceShared,
                    *file,
                    Span::default(),
                    format!(
                        "token group {namespace:?} is also declared by {first_package:?} in {first_file}: the two \
                         stay apart, but read alike as `{namespace}.*`; `kirana-style export` tells them apart by \
                         `package`"
                    ),
                ));
            }
        }
        for ((_, namespace), files) in &state.namespaces {
            if files.len() > 1 {
                let mut files = files.iter();
                let first = files.next().expect("more than one");
                for other in files {
                    out.push(Diagnostic::new(
                        Code::TokenNamespaceCollision,
                        other,
                        Span::default(),
                        format!("token namespace {namespace:?} is also declared in {first}"),
                    ));
                }
            }
        }
        for (name, files) in state.relations.values() {
            let mut files = files.iter();
            let first = files.next().expect("a declared relation has a file");
            for other in files {
                out.push(
                    Diagnostic::new(
                        Code::RelationNameCollision,
                        other,
                        Span::default(),
                        format!("relation {name:?} is also declared in {first}, so both share one marker"),
                    )
                    .with_help("export the relation from one module and import it where it is read"),
                );
            }
        }
        for (marker, (file, site)) in &reads {
            // A relation declared in a module this build never compiled (its import only carried a
            // style) is anchored where that module renders, which this build cannot see: `kirana-style
            // check`, compiling every module, decides it (D-062).
            if let Some(name) = relation_names.get(marker)
                && !anchors.contains(marker)
                && !optional_relations.contains(marker)
            {
                out.push(
                    Diagnostic::new(
                        Code::RelationWithoutAnchor,
                        *file,
                        *site,
                        format!("relation {name:?} is read but its anchor is never applied"),
                    )
                    .with_help("apply `relation.anchor` to the element whose state is read"),
                );
            }
        }
        // An exported relation may be read by a module this build never reached; only a project
        // compiled whole can say that none does (D-090). A relation its module keeps to itself is
        // read there or nowhere, so every build reports it. One configuration of several checked
        // together is not whole either: another may read what this one exports.
        let walked = self.walked.load(std::sync::atomic::Ordering::Relaxed);
        let elsewhere = self.elsewhere.read().expect("not poisoned");
        let mut exported = BTreeSet::new();
        let mut left = Vec::new();
        if !walked || *elsewhere == Elsewhere::Unknown {
            for entry in state.exports.values() {
                for value in entry.exports.values.values() {
                    relation_markers(value, &mut exported);
                }
            }
        }
        for marker in &anchors {
            if reads.contains_key(marker) || optional_relations.contains(*marker) {
                continue;
            }
            if exported.contains(*marker) {
                if walked {
                    left.push((*marker).to_owned());
                }
                continue;
            }
            if !matches!(&*elsewhere, Elsewhere::Reads(read) if read.contains(*marker)) {
                // The declaring module may only have been evaluated, not compiled: its name is then
                // in the session's table of declarations.
                let name = relation_names
                    .get(marker)
                    .copied()
                    .or_else(|| state.relations.get(*marker).map(|(name, _)| name.as_str()))
                    .unwrap_or(marker);
                // Where it is declared, as every other diagnostic says where it is.
                let (file, span): (String, Span) = state
                    .relations
                    .get(*marker)
                    .and_then(|(_, files)| files.iter().next())
                    .map(|file| (file.clone(), self.declaration(file, name)))
                    .unwrap_or_default();
                out.push(Diagnostic::new(
                    Code::RelationUnused,
                    &file,
                    span,
                    format!("relation {name:?} is anchored but never read"),
                ));
            }
        }
        if self.lowering_targets().is_some() {
            out.push(Diagnostic::new(
                Code::TargetLowering,
                "",
                Span::default(),
                "the stylesheet is lowered for targets below the default floor",
            ));
        }
        let diagnostics = out
            .into_iter()
            .filter_map(|diagnostic| apply_level(diagnostic.clone(), self.config.level(diagnostic.code)))
            .collect();
        (diagnostics, left)
    }
}

impl Project {
    /// Test support: adds a module whose atoms reuse a real atom's class with another value, and
    /// its key segment with another key, and whose marker deps give one definition name to two
    /// different definitions, the second met twice, so every collision check fires.
    #[doc(hidden)]
    pub fn debug_force_collision(&self, path: &std::path::Path) {
        let mut state = self.state.write().expect("not poisoned");
        state.revision += 1;
        let atom = state
            .modules
            .get(&*crate::path::key(path))
            .and_then(|record| record.atoms.first().cloned())
            .expect("an atom");
        let mut different_value = (*atom).clone();
        different_value.value.css = "a different value".into();
        // Ranked otherwise too, so the index moves the class when this module writes it first.
        different_value.value.longhands = 7;
        let mut different_key = (*atom).clone();
        different_key.class = format!("{}_zzz", &atom.class[..atom.class.rfind('_').expect("value segment")]);
        different_key.key.property = kirana_ir::Property::longhand("--renamed");
        let theme = |ink: &str| {
            Dep::Theme(std::sync::Arc::new(kirana_ir::ThemeDef {
                class: "ktSame".to_owned(),
                declarations: vec![("--kvInk".to_owned(), kirana_ir::TokenValue::Plain(ink.to_owned()))],
                deps: Vec::new(),
            }))
        };
        let white = theme("white");
        let ghost = ModuleRecord {
            atoms: vec![Arc::new(different_value), Arc::new(different_key)],
            marker_deps: vec![theme("black"), white.clone(), white],
            ..ModuleRecord::default()
        };
        state.put_module(&self.names, &path.with_extension("ghost"), ghost);
    }
}

/// `path`'s bytes with each `/` as `\0`, to sort by: compared as bytes, they give the order `Path`
/// gives the session's paths (normalized, with `/` for every separator, `path::key`) without walking
/// them component by component. `\0` sorts before any byte a name holds, as the end of a component
/// sorts before a longer name in `Path`'s order. Unlike `ModuleKey`, a `\` stays: outside Windows it
/// is part of a name, and a key on Windows holds none.
fn path_order(path: &Path) -> Vec<u8> {
    path.as_os_str().as_encoded_bytes().iter().map(|&byte| if byte == b'/' { 0 } else { byte }).collect()
}

/// Reports a definition name that two different definitions produced, following nested deps. A
/// definition met again as the same `Arc` (`checked`), once its name was found to be its own, can
/// only be its own again, and is passed over without making its identity, which for a theme is its
/// whole declaration list: nearly every dependency of every atom is a definition met before. One
/// whose name another definition holds is checked, and reported, each time it is met.
fn check_named<'a>(
    dep: &'a Dep,
    file: &'a str,
    names: &mut FxHashMap<&'a str, (String, &'a str)>,
    checked: &mut FxHashSet<*const ()>,
    out: &mut Vec<Diagnostic>,
) {
    let address = match dep {
        Dep::Token(token) => Arc::as_ptr(token).cast::<()>(),
        Dep::Theme(theme) => Arc::as_ptr(theme).cast(),
        Dep::Keyframes(frames) => Arc::as_ptr(frames).cast(),
        Dep::PositionTry(fallback) => Arc::as_ptr(fallback).cast(),
        Dep::ViewTransition(transition) => Arc::as_ptr(transition).cast(),
        Dep::CounterStyle(style) => Arc::as_ptr(style).cast(),
    };
    if checked.contains(&address) {
        return;
    }
    let (name, identity, inner) = match dep {
        Dep::Token(token) => (&token.variable, format!("token {}", token.identity), &token.deps),
        Dep::Theme(theme) => (&theme.class, format!("theme {}", canonical::text(&theme.declarations)), &theme.deps),
        Dep::Keyframes(frames) => {
            (&frames.name, format!("keyframes {}", canonical::text(&frames.frames)), &frames.deps)
        }
        Dep::PositionTry(fallback) => {
            (&fallback.name, format!("position-try {}", canonical::text(&fallback.declarations)), &fallback.deps)
        }
        Dep::ViewTransition(transition) => {
            (&transition.class, format!("view transition {}", canonical::text(&transition.parts)), &transition.deps)
        }
        Dep::CounterStyle(style) => {
            (&style.name, format!("counter style {}", canonical::text(&style.descriptors)), &style.deps)
        }
    };
    match names.get(name.as_str()) {
        Some((first_identity, _)) if *first_identity == identity => {
            checked.insert(address);
            return;
        }
        Some((_, first)) => out.push(collision(file, name, first)),
        None => {
            names.insert(name, (identity, file));
            checked.insert(address);
        }
    }
    for dep in inner {
        check_named(dep, file, names, checked, out);
    }
}

/// Counts `property`'s code `times` when it is a custom property's, five characters: the dense
/// build gives it a code of three (D-084).
fn custom_property(property: &Property, times: usize, out: &mut Vec<(String, usize)>) {
    let code = property.code();
    if code.len() == 5 {
        out.push((code, times));
    }
}

/// The dense value-code family of a property code in a class name (D-084), from the cascade's
/// unfold table.
fn family_of_code(code: &str) -> dense::Family {
    kirana_cascade::value_family_of_code(code)
}

fn collision(file: &str, class: &str, first: &str) -> Diagnostic {
    Diagnostic::new(
        Code::ClassNameCollision,
        file,
        Span::default(),
        format!("class {class} names two different atoms (also in {first})"),
    )
    .with_help("report this: two atoms hashed to the same name; the build cannot be trusted")
}
