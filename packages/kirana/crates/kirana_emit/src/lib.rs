//! The CSS writer (D-025, D-036): the whole stylesheet from live atoms and their dependencies, in
//! one deterministic order: the layer statement (KRN-OUT-003), then `kirana.tokens`,
//! `kirana.themes`, `kirana.contextual` and `kirana.atoms`. Every atom's conditions sit in
//! `:where()`, so source order is the precedence ladder. The writer minifies by itself, so values are
//! never re-serialized; Lightning CSS runs only for targets below the default floor.

pub mod minify;
pub mod source_map;

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt::Write as _;

use kirana_css_data::{PropertyRank, Sets, flow_key, sets};
use kirana_ir::{
    Atom, Condition, ConditionSet, CounterStyleDef, Dep, KeyframesDef, LadderRank, PositionTryDef, RelationKind,
    Target, ThemeDef, TokenDef, TokenValue, ViewTransitionDef, fallback_values, find_style_end, ladder_rank,
};
use kirana_shared::FxHashMap;
use lightningcss::stylesheet::{MinifyOptions, ParserOptions, PrinterOptions, StyleSheet};
use lightningcss::targets::Targets;

/// Options for one stylesheet.
#[derive(Debug, Clone, Default)]
pub struct EmitOptions {
    pub layers_before: Vec<String>,
    pub layers_after: Vec<String>,
    /// Each ladder tier of `kirana.atoms` in its own sub-layer (`layers.tiers`, D-114).
    pub tiers: bool,
    pub minify: bool,
    /// The class-name prefix (for mode markers).
    pub prefix: String,
    /// Targets below the default floor; `None` when no lowering is needed.
    pub lower_for: Option<Targets>,
    /// The variable tokens and keyframes a finished bundle still names (D-086, D-094). A token or a
    /// keyframes rule that only code names, and no rule reads, is written when it is in this set (or,
    /// for a token, declared `runtime: true`). `None` when no bundle is known (a dev server, `check`,
    /// a host that does not report one): every such definition is written.
    pub named: Option<std::collections::BTreeSet<String>>,
}

/// The written stylesheet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmitOutput {
    pub css: String,
    /// Whether Lightning CSS lowered syntax for the configured targets (`target-lowering`).
    pub lowered: bool,
    /// Variable tokens and keyframes left out because no rule reads them and the bundle does not name
    /// them, as `(name, identity)` in order (D-086, D-094); a keyframes rule's identity is
    /// `@keyframes {name}`. A host fails a later chunk that names one.
    pub pruned: Vec<(String, String)>,
    /// The atoms whose rules the stylesheet holds, as positions in the list [`emit_ranked`] (or
    /// [`emit`]) was given, in the order their classes are written: rule by rule, and within a rule
    /// in the order its selectors were merged. A dense build gives codes in this order (D-084).
    pub written: Vec<usize>,
}

struct Writer {
    out: String,
    minify: bool,
    depth: usize,
    /// The address of each atom whose selector was written, in order ([`EmitOutput::written`]).
    written: Vec<usize>,
}

impl Writer {
    fn open(&mut self, prelude: &str) {
        self.indent();
        if self.minify {
            let kind = if prelude.starts_with('@') { minify::Kind::AtRule } else { minify::Kind::Selector };
            self.out.push_str(&minify::compact(prelude, kind));
        } else {
            self.out.push_str(prelude);
        }
        self.out.push_str(if self.minify { "{" } else { " {\n" });
        self.depth += 1;
    }

    fn close(&mut self) {
        self.depth -= 1;
        self.indent();
        self.out.push_str(if self.minify { "}" } else { "}\n" });
    }

    /// Writes one declaration, or one per member of a `firstThatWorks` run: the fallbacks first and
    /// the preferred value last, because a browser keeps the last declaration it understands.
    fn declaration(&mut self, property: &str, value: &str) {
        let members: Vec<&str> = fallback_values(value).collect();
        for value in members.into_iter().rev() {
            self.indent();
            if self.minify {
                let folded = minify::fold_calc(property, value);
                let value = folded.as_deref().unwrap_or(value);
                let _ = write!(self.out, "{property}:{};", minify::compact(value, minify::Kind::Value));
            } else {
                let _ = writeln!(self.out, "{property}: {value};");
            }
        }
    }

    fn statement(&mut self, text: &str) {
        self.indent();
        self.out.push_str(text);
        self.out.push_str(if self.minify { ";" } else { ";\n" });
    }

    fn indent(&mut self) {
        if !self.minify {
            self.out.push_str(&"  ".repeat(self.depth));
        }
    }

    fn separator(&self) -> &'static str {
        if self.minify { "," } else { ", " }
    }

    /// Removes the trailing `;` before `}` in minified output.
    fn finish(mut self) -> String {
        if self.minify {
            self.out = self.out.replace(";}", "}");
        }
        self.out
    }
}

/// Collects every dependency, transitively, keyed for deterministic order.
#[derive(Default)]
struct Deps {
    tokens: BTreeMap<String, TokenDef>,
    themes: BTreeMap<String, ThemeDef>,
    keyframes: BTreeMap<String, KeyframesDef>,
    position_tries: BTreeMap<String, PositionTryDef>,
    counter_styles: BTreeMap<String, CounterStyleDef>,
    view_transitions: BTreeMap<String, ViewTransitionDef>,
}

impl Deps {
    fn add(&mut self, dep: &Dep) {
        match dep {
            Dep::Token(token) => {
                if !self.tokens.contains_key(&token.variable) {
                    self.tokens.insert(token.variable.clone(), (**token).clone());
                    token.deps.iter().for_each(|inner| self.add(inner));
                }
            }
            Dep::Theme(theme) => {
                if !self.themes.contains_key(&theme.class) {
                    self.themes.insert(theme.class.clone(), (**theme).clone());
                    theme.deps.iter().for_each(|inner| self.add(inner));
                }
            }
            Dep::Keyframes(frames) => {
                if !self.keyframes.contains_key(&frames.name) {
                    self.keyframes.insert(frames.name.clone(), (**frames).clone());
                    frames.deps.iter().for_each(|inner| self.add(inner));
                }
            }
            Dep::PositionTry(fallback) => {
                if !self.position_tries.contains_key(&fallback.name) {
                    self.position_tries.insert(fallback.name.clone(), (**fallback).clone());
                    fallback.deps.iter().for_each(|inner| self.add(inner));
                }
            }
            Dep::CounterStyle(style) => {
                if !self.counter_styles.contains_key(&style.name) {
                    self.counter_styles.insert(style.name.clone(), (**style).clone());
                    style.deps.iter().for_each(|inner| self.add(inner));
                }
            }
            Dep::ViewTransition(transition) => {
                if !self.view_transitions.contains_key(&transition.class) {
                    self.view_transitions.insert(transition.class.clone(), (**transition).clone());
                    transition.deps.iter().for_each(|inner| self.add(inner));
                }
            }
        }
    }
}

/// The selector of one atom.
///
/// Pseudo-classes and attributes go in one `:where()`, each relation in another, and every part is
/// zero-specificity so that source order alone decides the ladder. When there is a relation, the
/// compound rides along inside its `:where()` — `:where(.m *:hover)` matches exactly what
/// `:where(:hover):where(.m *)` matches, in eight fewer bytes per rule.
pub fn selector(atom: &Atom) -> String {
    let mut selector = String::new();
    push_selector(&mut selector, atom);
    selector
}

/// [`selector`] written onto `out`: a rule's selector list is built in one string.
fn push_selector(out: &mut String, atom: &Atom) {
    let conditions = atom.key.conditions.conditions();
    // PERF: room for the whole selector at once: written piece by piece, a string grows three or
    // four times, and a stylesheet has a selector per atom.
    out.reserve(
        2 + atom.class.len()
            + conditions
                .iter()
                .map(|condition| match condition {
                    Condition::Pseudo(text) | Condition::Attribute(text) => text.len() + 8,
                    Condition::Relation { marker, state, .. } => marker.len() + state.len() + 24,
                    _ => 0,
                })
                .sum::<usize>(),
    );
    let compound = |out: &mut String| {
        for condition in conditions {
            if let Condition::Pseudo(text) | Condition::Attribute(text) = condition {
                out.push_str(text);
            }
        }
    };
    out.push('.');
    out.push_str(&atom.class);
    // The compound joins the first relation, so it is written before the others.
    let mut relations = 0;
    for condition in conditions {
        let Condition::Relation { marker, kind, state } = condition else { continue };
        let (open, close) = match kind {
            RelationKind::Within => (":where(.", " *"),
            RelationKind::Parent => (":where(.", " > *"),
            RelationKind::After => (":where(.", " ~ *"),
            RelationKind::Before => (":where(:has(~ .", ")"),
        };
        out.push_str(open);
        out.push_str(marker);
        out.push_str(state);
        out.push_str(close);
        if relations == 0 {
            compound(out);
        }
        out.push(')');
        relations += 1;
    }
    let has_compound = || {
        conditions.iter().any(
            |condition| matches!(condition, Condition::Pseudo(text) | Condition::Attribute(text) if !text.is_empty()),
        )
    };
    if relations == 0 && has_compound() {
        out.push_str(":where(");
        let start = out.len();
        compound(out);
        // A compound that is one `:is()` is written as the `:where()` of its list: the same
        // elements, both forgiving, and no specificity either way.
        if let Some(list) = is_list(&out[start..]) {
            let list = list.to_owned();
            out.truncate(start);
            out.push_str(&list);
        }
        out.push(')');
    }
    match &atom.key.target {
        Target::Element => {}
        Target::PseudoElement(name) => out.push_str(name),
        Target::Contextual { child, selector, pseudo_element } => {
            out.push_str(if *child { " > :where(" } else { " :where(" });
            out.push_str(selector);
            out.push(')');
            out.push_str(pseudo_element.as_deref().unwrap_or(""));
        }
    }
}

/// The selector list inside `text` when the whole of `text` is one `:is(…)`: the parenthesis `:is(`
/// opens closes at its last character. A parenthesis in a string or escaped closes nothing.
fn is_list(text: &str) -> Option<&str> {
    let list = text.strip_prefix(":is(")?;
    let bytes = list.as_bytes();
    let mut depth = 1;
    let mut quote = None;
    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'\\' {
            index += 2;
            continue;
        }
        match quote {
            Some(open) if byte == open => quote = None,
            Some(_) => {}
            None if byte == b'"' || byte == b'\'' => quote = Some(byte),
            None if byte == b'(' => depth += 1,
            None if byte == b')' => {
                depth -= 1;
                if depth == 0 {
                    return (index == bytes.len() - 1).then(|| &list[..index]);
                }
            }
            None => {}
        }
        index += 1;
    }
    None
}

/// The at-rule preludes wrapping an atom, outermost first.
pub fn at_rules(atom: &Atom) -> Vec<String> {
    let conditions = atom.key.conditions.conditions();
    let mut preludes = Vec::new();
    for condition in conditions {
        if let Condition::Supports(query) = condition {
            preludes.push(format!("@supports {query}"));
        }
    }
    for condition in conditions {
        if let Condition::Media(query) = condition {
            preludes.push(format!("@media {query}"));
        }
    }
    for condition in conditions {
        if let Condition::Container { .. } = condition {
            preludes.push(condition.canonical());
        }
    }
    // Every `nearest()` read in one query on no named container, innermost: each element is a style
    // container, so the query reads the property the element's parent holds (D-136). A size query
    // stays in its own rule, as its container is another element.
    let queries: Vec<String> = conditions
        .iter()
        .filter_map(|condition| match condition {
            Condition::Nearest { property, .. } => Some(format!("style({property}: 1)")),
            _ => None,
        })
        .collect();
    if !queries.is_empty() {
        preludes.push(format!("@container {}", queries.join(" and ")));
    }
    preludes
}

/// The rules by which the anchors of every `nearest()` read `atoms` hold publish it (D-136): its
/// property is `0` on the relation's anchor and on each `outside` relation's, and `1` on the
/// relation's anchor in the read's state, or on any of its anchors for a read with no state. Every
/// `0` rule comes before every `1` rule, all of one specificity, so an element that is both the
/// relation's anchor and an `outside` one is the relation's. Each list is `(selector, properties)`,
/// in selector order; empty when no atom reads one.
type Published<'a> = (BTreeMap<String, Vec<&'a str>>, BTreeMap<String, Vec<&'a str>>);

fn published<'a>(atoms: &[(&LadderRank, &'a Atom)]) -> Published<'a> {
    let mut reads: BTreeMap<&'a str, (&'a str, &'a str, &'a [String])> = BTreeMap::new();
    for (_, atom) in atoms {
        for condition in atom.key.conditions.conditions() {
            if let Condition::Nearest { marker, state, outside, property } = condition {
                reads.insert(property, (marker, state, outside));
            }
        }
    }
    let (mut resets, mut sets): Published<'a> = Default::default();
    for (property, (marker, state, outside)) in reads {
        for limit in outside {
            resets.entry(format!(".{limit}")).or_default().push(property);
        }
        if state.is_empty() {
            sets.entry(format!(".{marker}")).or_default().push(property);
        } else {
            resets.entry(format!(".{marker}")).or_default().push(property);
            sets.entry(format!(".{marker}:where({state})")).or_default().push(property);
        }
    }
    (resets, sets)
}

/// Writes ladder-ordered atoms, one at-rule block at a time. `own` says the atoms style the element
/// that carries their class, which lets [`arrange`] reorder atoms that share a conflict key.
fn write_atoms(writer: &mut Writer, atoms: &[&Atom], own: bool) {
    let mut open: Vec<String> = Vec::new();
    let mut block: Vec<&Atom> = Vec::new();
    for atom in atoms {
        let wanted = at_rules(atom);
        if wanted != open {
            write_block(writer, &mut block, own);
        }
        let shared = open.iter().zip(&wanted).take_while(|(a, b)| a == b).count();
        while open.len() > shared {
            writer.close();
            open.pop();
        }
        for prelude in &wanted[shared..] {
            writer.open(prelude);
            open.push(prelude.clone());
        }
        block.push(atom);
    }
    write_block(writer, &mut block, own);
    for _ in open {
        writer.close();
    }
}

/// One atom's rule as the stylesheet writes it when nothing shares it, at-rules included: what the
/// atom costs before rules carrying the same declaration are merged (`kirana-style analyze`).
pub fn atom_rule(atom: &Atom, minify: bool) -> String {
    let mut writer = Writer { out: String::new(), minify, depth: 0, written: Vec::new() };
    write_atoms(&mut writer, &[atom], true);
    escape_style_end(writer.finish())
}

/// Where the last rule deciding each property sits, so that a merge can tell whether it would move a
/// rule past one that competes with it.
///
/// Two declarations of different properties never compete, so their rules may be reordered freely.
/// The exceptions are the ones that look like different properties and are not
/// ([`kirana_css_data::competes`]): a flow-relative longhand and the physical ones it can stand for,
/// a shorthand and its longhands, and a vendor-prefixed alias.
#[derive(Default)]
struct Decided<'a> {
    property: FxHashMap<&'a str, usize>,
    /// By flow group, and whether the property is the flow-relative member.
    group: FxHashMap<(Cow<'a, str>, bool), usize>,
    /// The last rule that competes with every property: a vendor-prefixed one, or a shorthand whose
    /// longhands are not in the property table.
    everything: Option<usize>,
    any: Option<usize>,
}

impl<'a> Decided<'a> {
    /// Records that rule `index` decides `atom`'s property, or every longhand of its shorthand.
    fn record(&mut self, atom: &'a Atom, index: usize) {
        let name = atom.key.property.name.as_ref();
        self.any = Some(index);
        self.property.insert(name, index);
        match covered(atom) {
            Some(covered) => covered.longhands().iter().for_each(|longhand| self.longhand(longhand, index)),
            None => self.everything = Some(index),
        }
    }

    fn longhand(&mut self, name: &'a str, index: usize) {
        if is_vendor(name) {
            self.everything = Some(index);
        }
        self.property.insert(name, index);
        self.group.insert(flow_key(name), index);
    }

    /// Whether `atom`'s declaration may join rule `index`: no rule after it decides the atom's
    /// property, one of its longhands, or a property that competes with one.
    fn free(&self, atom: &Atom, index: usize) -> bool {
        let after = |at: Option<&usize>| at.is_some_and(|at| *at > index);
        covered(atom).is_some_and(|covered| {
            !after(self.property.get(atom.key.property.name.as_ref()))
                && covered.longhands().iter().all(|longhand| self.free_since(longhand, index))
        })
    }

    fn free_since(&self, name: &str, index: usize) -> bool {
        let after = |at: Option<&usize>| at.is_some_and(|at| *at > index);
        if after(self.property.get(name)) || after(self.everything.as_ref()) {
            return false;
        }
        if is_vendor(name) {
            return !after(self.any.as_ref());
        }
        let (group, logical) = flow_key(name);
        !after(self.group.get(&(group.clone(), true))) && !(logical && after(self.group.get(&(group, false))))
    }
}

fn is_vendor(name: &str) -> bool {
    name.starts_with('-') && !name.starts_with("--")
}

/// The longhands an atom decides ([`sets`]); `None` for a shorthand whose longhands are not all
/// known, which competes with everything, and for a shorthand atom the property data does not know.
fn covered(atom: &Atom) -> Option<Covered<'_>> {
    let name = atom.key.property.name.as_ref();
    match sets(name) {
        Sets::Itself if atom.key.property.rank == PropertyRank::Shorthand => None,
        Sets::Itself => Some(Covered::Itself([name])),
        Sets::Longhands(longhands) => Some(Covered::Longhands(longhands)),
        Sets::Unknown => None,
    }
}

/// What [`covered`] names, held without a copy: every atom of the stylesheet asks.
enum Covered<'a> {
    Itself([&'a str; 1]),
    Longhands(&'static [&'static str]),
}

impl<'a> Covered<'a> {
    fn longhands(&self) -> &[&'a str] {
        match self {
            Covered::Itself(name) => name,
            Covered::Longhands(longhands) => longhands,
        }
    }
}

/// Orders the atoms inside each conflict key so that adjacent keys of one property can share a rule.
///
/// The ladder orders keys, not the atoms within one: an element carries one value per conflict key,
/// because merging keeps one, so atoms with the same key never compete and any order of them
/// renders the same. The writer merges two rules only when no rule between them decides a competing
/// property, so a declaration that ends one key's run and starts the next one's is written once.
/// Each boundary takes at most one such declaration, the longest, and a run whose first atom the
/// previous boundary chose keeps it first. The atoms between are written by value, so like
/// declarations sit side by side and compress better than in the order of their hashes: about 1 %
/// of the docs site's stylesheet in gzip and 2 % in brotli (D-087).
///
/// Atoms of the contextual layer are left in ladder order: two ancestors can each bring one with the
/// same key to a descendant, and there the order between them decides.
fn arrange(block: &mut [&Atom]) {
    let mut runs: Vec<std::ops::Range<usize>> = Vec::new();
    for (index, atom) in block.iter().enumerate() {
        match runs.last_mut() {
            Some(run) if block[run.start].key == atom.key => run.end = index + 1,
            _ => runs.push(index..index + 1),
        }
    }
    let mut first: Vec<Option<&str>> = vec![None; runs.len()];
    let mut last: Vec<Option<&str>> = vec![None; runs.len()];
    let mut decided = Decided::default();
    for (index, run) in runs.iter().enumerate() {
        let atoms = &block[run.clone()];
        let name = atoms[0].key.property.name.as_ref();
        let before =
            decided.property.get(name).copied().filter(|before| {
                &*block[runs[*before].start].key.property.name == name && decided.free(atoms[0], *before)
            });
        if let Some(before) = before {
            let left = &block[runs[before].clone()];
            // A run of one atom can end with the declaration it starts with; a longer one cannot.
            let taken = first[before].filter(|_| left.len() > 1);
            let shared = atoms
                .iter()
                .map(|atom| atom.value.css.as_ref())
                .filter(|css| Some(*css) != taken && left.iter().any(|atom| &*atom.value.css == *css))
                .max_by(|a, b| a.len().cmp(&b.len()).then_with(|| b.cmp(a)));
            if let Some(css) = shared {
                last[before] = Some(css);
                first[index] = Some(css);
            }
        }
        decided.record(atoms[0], index);
    }
    let mut arranged: Vec<&Atom> = Vec::with_capacity(block.len());
    for ((run, first), last) in runs.into_iter().zip(first).zip(last) {
        let mut atoms = block[run].to_vec();
        let place = |atom: &&Atom| {
            let css = Some(atom.value.css.as_ref());
            if css == first {
                0
            } else if css == last {
                2
            } else {
                1
            }
        };
        atoms.sort_by(|a, b| place(a).cmp(&place(b)).then_with(|| a.value.css.cmp(&b.value.css)));
        arranged.extend(atoms);
    }
    block.copy_from_slice(&arranged);
}

/// Writes one at-rule block, merging rules that carry the same declaration.
///
/// A selector list costs one comma where a second rule costs its whole body, and in a stylesheet of
/// atoms the same declaration recurs under many condition sets. Two atoms are merged only when no
/// rule between them decides a competing property ([`Decided`]): the merge moves a rule, and moving
/// it past a competing declaration would change which one wins.
fn write_block(writer: &mut Writer, block: &mut Vec<&Atom>, own: bool) {
    if own {
        arrange(block);
    }
    let mut rules: Vec<(String, &str, &str, Vec<usize>)> = Vec::new();
    let mut merge_into: FxHashMap<(&str, &str), usize> = FxHashMap::default();
    let mut decided = Decided::default();
    for atom in block.drain(..) {
        let property = atom.key.property.name.as_ref();
        let value = atom.value.css.as_ref();
        let address = std::ptr::from_ref(atom) as usize;
        match merge_into.get(&(property, value)) {
            Some(&index) if decided.free(atom, index) => {
                let (selectors, _, _, atoms) = &mut rules[index];
                selectors.push_str(", ");
                push_selector(selectors, atom);
                atoms.push(address);
            }
            _ => {
                let index = rules.len();
                let mut selectors = String::new();
                push_selector(&mut selectors, atom);
                rules.push((selectors, property, value, vec![address]));
                merge_into.insert((property, value), index);
                decided.record(atom, index);
            }
        }
    }
    for (selectors, property, value, atoms) in rules {
        writer.open(&selectors);
        writer.declaration(property, value);
        writer.close();
        writer.written.extend(atoms);
    }
}

/// Writes token declarations: a rule of every value as it stands without a mode (a pair's light
/// one), then the pairs' dark values under the dark scheme and each mode marker's values.
///
/// `by_value` writes each rule's declarations in the order of their values, the name breaking ties,
/// where they are otherwise in the order of their names, which hash them (and which a dense build
/// renames): like values side by side compress better. Only a rule whose names are all distinct may
/// be reordered, since for one name declared twice the last declaration wins.
///
/// A marker's rule reads what a theme or a style above it states for a token of `stated` first.
fn write_modes(
    writer: &mut Writer,
    selector_for: impl Fn(Option<&str>) -> String,
    declarations: &[(String, &TokenValue)],
    stated: &Stated,
    prefix: &str,
    by_value: bool,
) {
    let rule = |writer: &mut Writer, selector: &str, pairs| write_rule(writer, selector, pairs, by_value);
    let plain = declarations
        .iter()
        .map(|(name, value)| match value {
            TokenValue::Plain(text) => (name.as_str(), text.as_str()),
            TokenValue::Modes { light, .. } => (name.as_str(), light.as_str()),
        })
        .collect();
    rule(writer, &selector_for(None), plain);
    let modes: Vec<_> = declarations
        .iter()
        .filter_map(|(name, value)| match value {
            TokenValue::Modes { light, dark } => Some((name.as_str(), light.as_str(), dark.as_str())),
            TokenValue::Plain(_) => None,
        })
        .collect();
    if modes.is_empty() {
        return;
    }
    writer.open("@media (prefers-color-scheme: dark)");
    rule(writer, &selector_for(None), modes.iter().map(|&(name, _, dark)| (name, dark)).collect());
    writer.close();
    for mode in Mode::BOTH {
        let values: Vec<_> =
            modes.iter().map(|&(name, light, dark)| (name, stated.under(name, mode, mode.of(light, dark)))).collect();
        let pairs = values.iter().map(|(name, value)| (*name, value.as_ref())).collect();
        write_rule(writer, &selector_for(Some(&mode.marker(prefix))), pairs, by_value);
    }
}

/// A mode a marker class pins (`mode.light`, `mode.dark`).
#[derive(Clone, Copy)]
enum Mode {
    Light,
    Dark,
}

impl Mode {
    const BOTH: [Self; 2] = [Self::Light, Self::Dark];

    /// This mode's of two values.
    fn of<T>(self, light: T, dark: T) -> T {
        match self {
            Self::Light => light,
            Self::Dark => dark,
        }
    }

    fn marker(self, prefix: &str) -> String {
        format!("{prefix}m-{}", self.of("light", "dark"))
    }

    /// The custom property that hands a token's stated value for this mode down to the markers below:
    /// the token's name, `_` and a letter, which no other name of the compiler's is.
    fn handed(self, variable: &str) -> String {
        format!("{variable}_{}", self.of('l', 'd'))
    }
}

/// The written tokens that mode markers declare and that a written theme states or a style assigns as
/// a key (KRN-TOK-006). A marker inside such a box declares the token again on its own element, which
/// would give it back its default there. So the box states the value of each mode under a name of its
/// own as well ([`Mode::handed`]), which inherits past the marker, and the marker's rule reads it before the
/// default: `--kvAbCd: var(--kvAbCd_d, screen)`. What inherits comes from the nearest box, which no
/// selector can ask for.
#[derive(Default)]
struct Stated<'a>(std::collections::BTreeSet<&'a str>);

impl<'a> Stated<'a> {
    fn of(tokens: &'a BTreeMap<String, TokenDef>, boxes: impl Iterator<Item = &'a str>) -> Self {
        let per_mode = |name: &&str| tokens.get(*name).is_some_and(is_per_mode);
        Self(boxes.filter(per_mode).collect())
    }

    fn has(&self, variable: &str) -> bool {
        self.0.contains(variable)
    }

    /// What a marker's rule declares for a token whose value there is `value`.
    fn under<'v>(&self, variable: &str, mode: Mode, value: &'v str) -> Cow<'v, str> {
        if self.has(variable) {
            Cow::Owned(format!("var({}, {value})", mode.handed(variable)))
        } else {
            Cow::Borrowed(value)
        }
    }

    /// The declarations that hand `value`, stated for `variable`, to the markers below; none for a
    /// token no marker declares.
    fn handing(&self, variable: &str, value: &TokenValue) -> Vec<(String, TokenValue)> {
        if !self.has(variable) {
            return Vec::new();
        }
        let (light, dark) = match value {
            TokenValue::Plain(text) => (text, text),
            TokenValue::Modes { light, dark } => (light, dark),
        };
        Mode::BOTH.map(|mode| (mode.handed(variable), TokenValue::Plain(mode.of(light, dark).clone()))).into()
    }
}

/// Whether a token's value is a pair written per mode marker: its own, or one under a condition.
fn is_per_mode(token: &TokenDef) -> bool {
    let is_pair = |value: &TokenValue| matches!(value, TokenValue::Modes { .. });
    is_pair(&token.value) || token.when.iter().any(|when| is_pair(&when.value))
}

/// A value a written token takes while a condition holds on the root element (`when`, KRN-TOK-013).
struct WhenValue<'a> {
    /// With `text`, the rule the value is written in, and where that rule stands.
    order: u32,
    /// The condition's canonical text.
    text: String,
    conditions: &'a ConditionSet,
    variable: &'a str,
    value: &'a TokenValue,
    /// [`is_per_mode`] of its token.
    per_mode: bool,
}

impl WhenValue<'_> {
    fn same_rule(&self, other: &Self) -> bool {
        (self.order, &self.text) == (other.order, &other.text)
    }
}

/// Every `when` value of the written tokens, in the order their rules are written: the order their
/// `defineTokens` call wrote the conditions, then by the condition's text, then by variable.
fn when_values(tokens: &BTreeMap<String, TokenDef>) -> Vec<WhenValue<'_>> {
    let mut values: Vec<WhenValue> = tokens
        .values()
        .flat_map(|token| {
            let per_mode = is_per_mode(token);
            token.when.iter().map(move |when| WhenValue {
                order: when.order,
                text: when.conditions.canonical(),
                conditions: &when.conditions,
                variable: token.variable.as_str(),
                value: &when.value,
                per_mode,
            })
        })
        .collect();
    values.sort_unstable_by(|a, b| (a.order, &a.text, a.variable).cmp(&(b.order, &b.text, b.variable)));
    values
}

/// The root element while a `when` condition holds on it: the at-rules around its rules, outermost
/// first, and its selectors as one compound. The default is the root under no condition.
#[derive(Default)]
struct RootScope {
    preludes: Vec<String>,
    /// Empty when the condition is at-rules alone.
    compound: String,
}

impl RootScope {
    fn of(conditions: &ConditionSet) -> Self {
        let mut scope = Self::default();
        for condition in conditions.conditions() {
            match condition {
                Condition::Pseudo(text) | Condition::Attribute(text) => scope.compound.push_str(text),
                Condition::Supports(query) => scope.preludes.insert(0, format!("@supports {query}")),
                // The evaluator takes no other condition for the root.
                _ => scope.preludes.push(condition.canonical()),
            }
        }
        scope
    }

    /// The root itself, weighing what `:root` weighs.
    fn root(&self) -> String {
        if self.compound.is_empty() { ":root".to_owned() } else { format!(":root:where({})", self.compound) }
    }

    /// A mode marker on that root or below it, weighing what the marker weighs. A marker below the
    /// root declares the token again on its own element, so it states the condition's value too.
    fn marker(&self, marker: &str, separator: &str) -> String {
        let root = &self.compound;
        if root.is_empty() {
            format!(".{marker}")
        } else {
            format!(".{marker}:where(:root{root}{separator}:root{root} *)")
        }
    }

    /// `own` on that root or below it, under a mode marker when one is given, weighing what `own`
    /// weighs.
    fn within(&self, own: &str, marker: Option<&str>, separator: &str) -> String {
        let above = match marker {
            Some(marker) => format!(":where({})", self.marker(marker, separator)),
            None if self.compound.is_empty() => return own.to_owned(),
            None => format!(":where(:root{})", self.compound),
        };
        format!("{above} {own}{separator}{above}{own}")
    }
}

/// The values tokens take while a condition holds on the root element (`when`, KRN-TOK-013): one
/// rule for each condition, after the tokens' own on `:root`, in the order of [`when_values`]. Each
/// weighs what `:root` weighs, its condition in a `:where()`, so of two that hold together the later
/// wins, as an atom's would; and all of it is in `kirana.tokens`, so a theme on the root still wins
/// over any of them.
///
/// A mode marker inside the page declares a pair again on its own element, so under a condition it
/// states that condition's value: the pair's, or the single value a condition gives a token that is
/// a pair elsewhere.
fn write_when(writer: &mut Writer, values: &[WhenValue], stated: &Stated, prefix: &str) {
    let separator = writer.separator();
    for rule in values.chunk_by(WhenValue::same_rule) {
        let scope = RootScope::of(rule[0].conditions);
        let declarations: Vec<(String, &TokenValue)> =
            rule.iter().map(|value| (value.variable.to_owned(), value.value)).collect();
        let (handed, single): (Vec<_>, Vec<_>) = rule
            .iter()
            .filter_map(|value| match value.value {
                TokenValue::Plain(text) if value.per_mode => Some((value.variable, text.as_str())),
                _ => None,
            })
            .partition(|(variable, _)| stated.has(variable));
        scope.preludes.iter().for_each(|prelude| writer.open(prelude));
        write_modes(
            writer,
            |marker| marker.map_or_else(|| scope.root(), |marker| scope.marker(marker, separator)),
            &declarations,
            stated,
            prefix,
            true,
        );
        let markers = Mode::BOTH.map(|mode| (mode, scope.marker(&mode.marker(prefix), separator)));
        if !single.is_empty() {
            write_rule(writer, &markers.each_ref().map(|(_, marker)| marker.as_str()).join(separator), single, true);
        }
        if !handed.is_empty() {
            for (mode, marker) in &markers {
                let values: Vec<_> =
                    handed.iter().map(|&(variable, text)| (variable, stated.under(variable, *mode, text))).collect();
                let pairs = values.iter().map(|(variable, value)| (*variable, value.as_ref())).collect();
                write_rule(writer, marker, pairs, true);
            }
        }
        scope.preludes.iter().for_each(|_| writer.close());
    }
}

/// The tokens a theme or keyed atoms declare again on their own boxes (`group`), under `scope`: a
/// mode marker weighs nothing, and neither does the condition, so every such rule weighs what the
/// group's selectors weigh.
fn write_derived(
    writer: &mut Writer,
    scope: &RootScope,
    group: &KeyedGroup,
    declarations: &[(String, &TokenValue)],
    prefix: &str,
) {
    let separator = writer.separator();
    let preludes = scope.preludes.iter().chain(&group.preludes);
    preludes.clone().for_each(|prelude| writer.open(prelude));
    write_modes(
        writer,
        |marker| {
            let selectors: Vec<String> =
                group.selectors.iter().map(|own| scope.within(own, marker, separator)).collect();
            selectors.join(separator)
        },
        declarations,
        &Stated::default(),
        prefix,
        false,
    );
    preludes.for_each(|_| writer.close());
}

/// One rule of [`write_modes`], its declarations in the order of their values when `by_value` says
/// so. Not generic, unlike its caller, so every caller runs the same code.
fn write_rule(writer: &mut Writer, selector: &str, mut pairs: Vec<(&str, &str)>, by_value: bool) {
    if by_value {
        pairs.sort_unstable_by(|a, b| a.1.cmp(b.1).then_with(|| a.0.cmp(b.0)));
    }
    writer.open(selector);
    for (name, value) in pairs {
        writer.declaration(name, value);
    }
    writer.close();
}

/// A view-transition class (KRN-API-019): the class names itself as the element's
/// `view-transition-class`, and each part styles its pseudo-element for every element of the class.
/// The `*.class` argument matches any `view-transition-name` that carries the class.
fn write_view_transition(writer: &mut Writer, transition: &ViewTransitionDef) {
    let class = &transition.class;
    writer.open(&format!(".{class}"));
    writer.declaration("view-transition-class", class);
    writer.close();
    for (part, rules) in &transition.parts {
        let selector = format!("{}(*.{class})", part.pseudo_element());
        for (preludes, declarations) in rules {
            for prelude in preludes {
                writer.open(prelude);
            }
            writer.open(&selector);
            for (property, value) in declarations {
                writer.declaration(property, value);
            }
            writer.close();
            for _ in preludes {
                writer.close();
            }
        }
    }
}

/// Writes the stylesheet for a set of live atoms and marker dependencies (KRN-OUT-008: callers
/// pass only what the build graph references).
pub fn emit(atoms: &[Atom], marker_deps: &[Dep], options: &EmitOptions) -> EmitOutput {
    // Ladder order (D-036), the class breaking ties.
    let mut ranked: Vec<(LadderRank, &Atom)> = atoms.iter().map(|atom| (ladder_rank(atom), atom)).collect();
    ranked.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.class.cmp(&b.1.class)));
    ranked.dedup_by(|later, earlier| later.1.class == earlier.1.class);
    let mut output =
        emit_ranked(&ranked.iter().map(|(rank, atom)| (rank, *atom)).collect::<Vec<_>>(), marker_deps, options);
    // Positions in `atoms`, as given, rather than in the ladder order built here.
    let positions: FxHashMap<usize, usize> =
        atoms.iter().enumerate().map(|(index, atom)| (std::ptr::from_ref(atom) as usize, index)).collect();
    for written in &mut output.written {
        *written = positions[&(std::ptr::from_ref(ranked[*written].1) as usize)];
    }
    output
}

/// The rules of a stylesheet: the `kirana.contextual` and `kirana.atoms` layers, written from the
/// atoms alone. What precedes them (the layer statements, tokens, themes and the other definitions)
/// depends on what a finished bundle still names (`EmitOptions::named`); the rules do not, so a
/// registry writes them once per revision and heads them as often as it is asked.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Body {
    /// The two layers' text, minified or not as asked; empty when there are no atoms.
    pub css: String,
    /// [`EmitOutput::written`].
    pub written: Vec<usize>,
}

/// The rules of `atoms` (ladder-ordered, with their ranks), as [`emit_ranked`] writes them.
pub fn emit_body(atoms: &[(&LadderRank, &Atom)], options: &EmitOptions) -> Body {
    let mut writer = Writer { out: String::new(), minify: options.minify, depth: 0, written: Vec::new() };
    // Each layer keeps the ladder order the atoms came in.
    let (contextual, own): (Vec<_>, Vec<_>) =
        atoms.iter().copied().partition(|(_, atom)| atom.key.target.is_contextual());
    let contextual: Vec<&Atom> = contextual.into_iter().map(|(_, atom)| atom).collect();
    if !contextual.is_empty() {
        writer.open("@layer kirana.contextual");
        write_atoms(&mut writer, &contextual, false);
        writer.close();
    }
    if !own.is_empty() {
        writer.open("@layer kirana.atoms");
        if options.tiers {
            write_tiers(&mut writer, &own);
        } else {
            write_atoms(&mut writer, &own.into_iter().map(|(_, atom)| atom).collect::<Vec<_>>(), true);
        }
        writer.close();
    }
    // Each written atom's position in `atoms`, from the address the writer recorded.
    let positions: FxHashMap<usize, usize> =
        atoms.iter().enumerate().map(|(index, (_, atom))| (std::ptr::from_ref(*atom) as usize, index)).collect();
    let written = writer.written.iter().map(|address| positions[address]).collect();
    Body { css: writer.finish(), written }
}

/// [`emit`] for atoms already in ladder order, one per class, each with its [`ladder_rank`]: the
/// registry keeps its atoms that way as modules change, so writing a stylesheet sorts nothing.
pub(crate) fn emit_ranked(atoms: &[(&LadderRank, &Atom)], marker_deps: &[Dep], options: &EmitOptions) -> EmitOutput {
    emit_with_body(atoms, marker_deps, options, &emit_body(atoms, options))
}

/// The variable tokens declared `runtime: true` among what `atoms` and `marker_deps` reach (D-086):
/// code the compiler never sees reads them by name, so a dense build keeps their names (D-084).
pub fn runtime_tokens(atoms: &[(&LadderRank, &Atom)], marker_deps: &[Dep]) -> Vec<String> {
    let mut deps = Deps::default();
    for dep in atoms.iter().flat_map(|(_, atom)| &atom.value.deps).chain(marker_deps) {
        deps.add(dep);
    }
    deps.tokens.into_values().filter(|token| token.runtime).map(|token| token.variable).collect()
}

/// [`emit_ranked`] with the rules already written ([`emit_body`] of the same atoms and options):
/// only what precedes them is written here.
pub fn emit_with_body(
    atoms: &[(&LadderRank, &Atom)],
    marker_deps: &[Dep],
    options: &EmitOptions,
    body: &Body,
) -> EmitOutput {
    let mut deps = Deps::default();
    for (_, atom) in atoms {
        atom.value.deps.iter().for_each(|dep| deps.add(dep));
    }
    // What rules read is written. A token only code names (a token object, a runtime value) is
    // written when the bundle still names it or it is declared `runtime: true` (D-086); so is a
    // keyframes rule, which a library's exported animations would otherwise ship unused (D-094).
    let mut left_out = Vec::new();
    for dep in marker_deps {
        match (dep, &options.named) {
            (Dep::Token(token), Some(named))
                if !token.runtime && !named.contains(&token.variable) && !deps.tokens.contains_key(&token.variable) =>
            {
                left_out.push((token.variable.clone(), token.identity.clone()));
            }
            (Dep::Keyframes(frames), Some(named))
                if !named.contains(&frames.name) && !deps.keyframes.contains_key(&frames.name) =>
            {
                left_out.push((frames.name.clone(), format!("@keyframes {}", frames.name)));
            }
            _ => deps.add(dep),
        }
    }
    // A kept definition can read one left out (an alias, a transition's keyframes): then it is
    // written after all.
    let mut pruned: Vec<(String, String)> = left_out
        .into_iter()
        .filter(|(name, _)| !deps.tokens.contains_key(name) && !deps.keyframes.contains_key(name))
        .collect();
    pruned.sort();
    pruned.dedup();

    let mut writer = Writer { out: String::new(), minify: options.minify, depth: 0, written: Vec::new() };
    let separator = writer.separator();
    let order: Vec<&str> = options
        .layers_before
        .iter()
        .map(String::as_str)
        .chain(["kirana"])
        .chain(options.layers_after.iter().map(String::as_str))
        .collect();
    writer.statement(&format!("@layer {}", order.join(separator)));
    writer.statement(&format!(
        "@layer {}",
        ["kirana.tokens", "kirana.themes", "kirana.contextual", "kirana.atoms"].join(separator)
    ));

    // Registered custom properties (KRN-TOK-011). `@property` is not layered; its initial value
    // replaces the `:root` declaration.
    for token in deps.tokens.values() {
        let (Some(registration), TokenValue::Plain(initial)) = (&token.registration, &token.value) else { continue };
        // The universal syntax, inherited, with no initial value is what every unregistered custom
        // property already is, so the rule would register nothing. The token stays off `:root` all
        // the same, so it still starts unset.
        if registration.syntax == "*" && registration.inherits && initial.is_empty() {
            continue;
        }
        writer.open(&format!("@property {}", token.variable));
        writer.declaration("syntax", &format!("\"{}\"", registration.syntax));
        writer.declaration("inherits", if registration.inherits { "true" } else { "false" });
        // A token of the universal syntax may start unset: no initial value at all.
        if !initial.is_empty() {
            writer.declaration("initial-value", initial);
        }
        writer.close();
    }

    // The custom properties `nearest()` reads, published by the anchors: the compiler's own, as a
    // token's are, so they sit beside them.
    let (resets, sets) = published(atoms);
    let when = when_values(&deps.tokens);
    let stated = Stated::of(
        &deps.tokens,
        deps.themes
            .values()
            .flat_map(|theme| theme.declarations.iter().map(|(name, _)| name.as_str()))
            // Only a custom property can be a token, and few atoms set one.
            .chain(atoms.iter().map(|(_, atom)| atom.key.property.name.as_ref()).filter(|name| name.starts_with("--"))),
    );
    let declarations: Vec<(String, &TokenValue)> = deps
        .tokens
        .values()
        .filter(|token| token.registration.is_none())
        .map(|token| (token.variable.clone(), &token.value))
        .collect();
    if !declarations.is_empty()
        || !deps.keyframes.is_empty()
        || !deps.position_tries.is_empty()
        || !deps.counter_styles.is_empty()
        || !deps.view_transitions.is_empty()
        || !resets.is_empty()
        || !sets.is_empty()
    {
        writer.open("@layer kirana.tokens");
        // One declaration per token, each name once (`deps.tokens` is keyed by it), so they can go
        // in the order of their values.
        if !declarations.is_empty() {
            write_modes(
                &mut writer,
                |marker| marker.map_or_else(|| ":root".to_owned(), |marker| format!(".{marker}")),
                &declarations,
                &stated,
                &options.prefix,
                true,
            );
        }
        write_when(&mut writer, &when, &stated, &options.prefix);
        for frames in deps.keyframes.values() {
            writer.open(&format!("@keyframes {}", frames.name));
            for (frame, declarations) in &frames.frames {
                writer.open(frame);
                for (property, value) in declarations {
                    writer.declaration(property, value);
                }
                writer.close();
            }
            writer.close();
        }
        for fallback in deps.position_tries.values() {
            writer.open(&format!("@position-try {}", fallback.name));
            for (property, value) in &fallback.declarations {
                writer.declaration(property, value);
            }
            writer.close();
        }
        for style in deps.counter_styles.values() {
            writer.open(&format!("@counter-style {}", style.name));
            for (descriptor, value) in &style.descriptors {
                writer.declaration(descriptor, value);
            }
            writer.close();
        }
        for transition in deps.view_transitions.values() {
            write_view_transition(&mut writer, transition);
        }
        for (rules, value) in [(&resets, "0"), (&sets, "1")] {
            for (selector, properties) in rules {
                write_rule(
                    &mut writer,
                    selector,
                    properties.iter().map(|property| (*property, value)).collect(),
                    false,
                );
            }
        }
        writer.close();
    }

    // A token assigned as a key leaves its readers mixed from the root's value too: each
    // such atom declares them again on its own box, under its own conditions.
    // Atoms under the same at-rules that declare the same readers share one rule, a selector list in
    // ladder order, where the first of them stands (see `keyed_groups`).
    let readers = Readers::of(&deps.tokens);
    let mut derived = keyed_groups(atoms.iter().filter_map(|(_, atom)| {
        let name = atom.key.property.name.as_ref();
        let derived = readers.derived(&deps.tokens, &[name]);
        (!derived.is_empty()).then_some((*atom, derived))
    }));
    let keyed = !derived.is_empty();
    derived.extend(deps.themes.values().filter_map(|theme| {
        let overridden: Vec<&str> = theme.declarations.iter().map(|(name, _)| name.as_str()).collect();
        let declarations = readers.derived(&deps.tokens, &overridden);
        (!declarations.is_empty()).then(|| KeyedGroup {
            preludes: Vec::new(),
            declarations,
            selectors: vec![format!(".{}", theme.class)],
        })
    }));

    if !deps.themes.is_empty() || keyed || !stated.0.is_empty() {
        writer.open("@layer kirana.themes");
        // A custom property holding `var()` is resolved where it is declared, so a token
        // built from one a theme overrides, or a style assigns as a key, is declared again on that
        // box, as it was declared, to mix from the new value. These come first, and their mode
        // markers weigh nothing, so a value a theme on the same element states is kept; and they sit
        // below `kirana.atoms`, so is a token the element assigns as a key.
        let page = RootScope::default();
        // A token declared again has its declared value here, whatever a box further out states for it,
        // so nothing of that box's is handed on to the markers below.
        let unset = TokenValue::Plain("initial".to_owned());
        for group in &derived {
            let mut declarations = group.declarations.clone();
            for (name, _) in &group.declarations {
                declarations.extend(stated.handing(name, &unset).into_iter().map(|(handed, _)| (handed, &unset)));
            }
            write_derived(&mut writer, &page, group, &declarations, &options.prefix);
        }
        // Declared again, a token would lose the value a condition on the root gives it (`when`),
        // which sits a layer down: each group states that value too, under the condition, after
        // every value as declared and in the conditions' own order.
        for rule in when.chunk_by(WhenValue::same_rule) {
            let scope = RootScope::of(rule[0].conditions);
            for group in &derived {
                let declarations: Vec<(String, &TokenValue)> = rule
                    .iter()
                    .filter(|value| {
                        group.declarations.binary_search_by(|(name, _)| name.as_str().cmp(value.variable)).is_ok()
                    })
                    .map(|value| (value.variable.to_owned(), value.value))
                    .collect();
                if !declarations.is_empty() {
                    write_derived(&mut writer, &scope, group, &declarations, &options.prefix);
                }
            }
        }
        for theme in deps.themes.values() {
            let handed: Vec<(String, TokenValue)> =
                theme.declarations.iter().flat_map(|(name, value)| stated.handing(name, value)).collect();
            let declarations: Vec<(String, &TokenValue)> =
                theme.declarations.iter().chain(&handed).map(|(name, value)| (name.clone(), value)).collect();
            let class = theme.class.clone();
            write_modes(
                &mut writer,
                |marker| match marker {
                    None => format!(".{class}"),
                    Some(marker) => format!(".{marker} .{class}{}.{marker}.{class}", separator),
                },
                &declarations,
                &Stated::default(),
                &options.prefix,
                false,
            );
        }
        // What a style assigns as a key is handed on from here, after every theme's and in the
        // atoms' own order, as `kirana.atoms` has the assignment itself.
        let assigned = if stated.0.is_empty() { &[][..] } else { atoms };
        let (contextual, own): (Vec<_>, Vec<_>) = assigned
            .iter()
            .filter(|(_, atom)| stated.has(atom.key.property.name.as_ref()))
            .partition(|(_, atom)| atom.key.target.is_contextual());
        for (_, atom) in contextual.into_iter().chain(own) {
            let preludes = at_rules(atom);
            preludes.iter().for_each(|prelude| writer.open(prelude));
            let value = TokenValue::Plain(atom.value.css.to_string());
            let handed = stated.handing(&atom.key.property.name, &value);
            writer.open(&selector(atom));
            for (name, _) in &handed {
                writer.declaration(name, &atom.value.css);
            }
            writer.close();
            preludes.iter().for_each(|_| writer.close());
        }
        writer.close();
    }

    // The rules, written once for every head they get.
    let mut css = writer.finish();
    css.push_str(&body.css);
    let written = body.written.clone();
    let output = match &options.lower_for {
        None => EmitOutput { css, lowered: false, pruned: Vec::new(), written: Vec::new() },
        Some(targets) => lower(css, *targets, options.minify),
    };
    // Last, after lowering: Lightning CSS prints a string's `\/` back as `/`.
    EmitOutput { css: escape_style_end(output.css), pruned, written, ..output }
}

/// `css` with every `</style`, in any case, written `<\/style` (KRN-OUT-011), so a page that inlines
/// the stylesheet in a `<style>` element keeps all of it: the HTML parser ends the element at the
/// first `</style`. Inside a string or a `url()`, the only places the compiler lets it through, `\/`
/// is an escaped `/` and the text is the same. A stylesheet holding none is returned as it is, after
/// one search for `</`.
pub fn escape_style_end(css: String) -> String {
    let Some(first) = find_style_end(&css, 0) else { return css };
    let mut out = String::with_capacity(css.len() + 8);
    let mut copied = 0;
    let mut next = Some(first);
    while let Some(start) = next {
        out.push_str(&css[copied..=start]);
        out.push('\\');
        copied = start + 1;
        next = find_style_end(&css, start + 2);
    }
    out.push_str(&css[copied..]);
    out
}

/// Token declarations, each a variable and its value.
type Declarations<'a> = Vec<(String, &'a TokenValue)>;

/// One derived rule of keyed atoms: the at-rules around it, what it declares, and its selectors.
struct KeyedGroup<'a> {
    preludes: Vec<String>,
    declarations: Declarations<'a>,
    selectors: Vec<String>,
}

/// The atoms whose keyed tokens are read by other tokens, as one [`KeyedGroup`] per rule: atoms under
/// the same at-rules that declare the same readers share one, which stands where the first of them
/// did, its selectors in the order the atoms came in.
///
/// This moves an atom's derived rules up to its group's first, past other derived rules, and no
/// value changes for it. Each derived declaration, keyed or a theme's, states the token's declared
/// value (`Readers::derived`), so for one custom property every derived rule writes the same text in
/// each of `write_modes`' places: the plain rule, the dark scheme, the light marker and the dark
/// marker; a mode pair is in all four in every rule that declares it, a plain value in the first
/// only. Which of those places applies to an element depends on its scheme and the markers around
/// it, not on the rule, so whichever of the matching derived rules wins, by specificity and then
/// order, gives the same value. The derived rules stay before every theme's stated values, which
/// follow in their place, and below `kirana.atoms`, a later layer.
///
/// The same holds for a condition's rules (`write_derived` under a `when` scope): within one
/// condition, every group writes one text for a custom property, and each such rule weighs what its
/// group's plain rule weighs and follows all of them.
fn keyed_groups<'a>(keyed: impl Iterator<Item = (&'a Atom, Declarations<'a>)>) -> Vec<KeyedGroup<'a>> {
    let mut groups: Vec<KeyedGroup<'a>> = Vec::new();
    let mut index: FxHashMap<(Vec<String>, Declarations<'a>), usize> = FxHashMap::default();
    for (atom, declarations) in keyed {
        let key = (at_rules(atom), declarations);
        match index.get(&key) {
            Some(&at) => groups[at].selectors.push(selector(atom)),
            None => {
                index.insert(key.clone(), groups.len());
                let (preludes, declarations) = key;
                groups.push(KeyedGroup { preludes, declarations, selectors: vec![selector(atom)] });
            }
        }
    }
    groups
}

/// Which written tokens read each written token, directly.
struct Readers<'a>(FxHashMap<&'a str, Vec<&'a str>>);

impl<'a> Readers<'a> {
    fn of(tokens: &'a BTreeMap<String, TokenDef>) -> Self {
        let mut readers: FxHashMap<&str, Vec<&str>> = FxHashMap::default();
        for token in tokens.values() {
            for dep in &token.deps {
                if let Dep::Token(read) = dep {
                    readers.entry(read.variable.as_str()).or_default().push(token.variable.as_str());
                }
            }
        }
        Self(readers)
    }

    /// Every written token that reads one of `overridden`, through any number of steps, with its
    /// declared value, in variable order; none of `overridden` itself, whose value is stated.
    fn derived(&self, tokens: &'a BTreeMap<String, TokenDef>, overridden: &[&'a str]) -> Vec<(String, &'a TokenValue)> {
        let mut found: std::collections::BTreeSet<&str> = std::collections::BTreeSet::new();
        let mut pending: Vec<&str> = overridden.to_vec();
        while let Some(name) = pending.pop() {
            for &reader in self.0.get(name).into_iter().flatten() {
                if !overridden.contains(&reader) && found.insert(reader) {
                    pending.push(reader);
                }
            }
        }
        found.into_iter().map(|name| (name.to_owned(), &tokens[name].value)).collect()
    }
}

/// Ladder-ordered atoms of `kirana.atoms`, one sub-layer per tier (D-114): the order statement names
/// every tier first, so layer order, not a rule's place, ranks one tier above another. Rules merge
/// within a tier only. The contextual layer stays whole: two ancestors can each bring an atom of one
/// key to a descendant, and there the order between them decides.
fn write_tiers(writer: &mut Writer, atoms: &[(&LadderRank, &Atom)]) {
    let mut tiers: Vec<Vec<&Atom>> = Vec::new();
    let mut last: Option<&LadderRank> = None;
    for &(rank, atom) in atoms {
        match last {
            Some(previous) if previous.same_tier(rank) => tiers.last_mut().expect("a tier is open").push(atom),
            _ => tiers.push(vec![atom]),
        }
        last = Some(rank);
    }
    let names: Vec<String> = (0..tiers.len()).map(|index| format!("t{index}")).collect();
    let separator = writer.separator();
    writer.statement(&format!("@layer {}", names.join(separator)));
    for (name, tier) in names.iter().zip(&tiers) {
        writer.open(&format!("@layer {name}"));
        write_atoms(writer, tier, true);
        writer.close();
    }
}

/// Rewrites the stylesheet for browsers below the default floor.
///
/// Lightning CSS is given text this writer produced, so it should always parse; if any step of it
/// fails, the stylesheet is served as written rather than taking the build down with it. The
/// `lowered` flag then says what happened.
pub fn lower(css: String, targets: Targets, minify: bool) -> EmitOutput {
    let printed = StyleSheet::parse(&css, ParserOptions::default()).ok().and_then(|mut sheet| {
        sheet
            .minify(MinifyOptions { targets, ..MinifyOptions::default() })
            .ok()
            .and_then(|()| sheet.to_css(PrinterOptions { minify, targets, ..PrinterOptions::default() }).ok())
    });
    match printed {
        Some(printed) => EmitOutput { css: printed.code, lowered: true, pruned: Vec::new(), written: Vec::new() },
        None => EmitOutput { css, lowered: false, pruned: Vec::new(), written: Vec::new() },
    }
}
