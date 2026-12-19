//! The restricted evaluator (KRN-CMP-003, D-022): folds style values from a closed subset of
//! JavaScript without executing user code, classifies them as static, finite dynamic or open
//! dynamic (KRN-DYN-001), and builds the Style IR for every Kirana API call.

mod api;
mod eval;
mod forwarding;
mod helpers;
pub mod ops;
mod pure;
mod style;
mod utility;

use std::path::Path;
use std::sync::Arc;

use kirana_config::Config;
use kirana_ir::{
    CounterStyleDef, Dep, Handle, KeyframesDef, Names, PositionTryDef, TokenDef, Value, ViewTransitionDef,
};

pub use eval::Evaluator;
pub use style::{Parts, read_markers, read_relations, relation_reads};

/// Which binding an import names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ImportName {
    Named(String),
    Default,
    Namespace,
}

/// What the evaluator needs from the project: other modules' exports and definitions.
pub trait Host {
    /// The portable value of an import (no spans from the other module).
    fn import(&self, from: &Path, specifier: &str, name: &ImportName) -> Value;
    /// A definition (variable token, keyframes, position-try, view transition or counter style)
    /// declared anywhere in the project, by emitted name.
    fn lookup_dep(&self, name: &str) -> Option<Dep>;
    /// Whether `specifier` resolves into an installed package the application does not compile, rather
    /// than project source or a library listed in `libraries`: a component from one does not read `sx`.
    fn is_external(&self, from: &Path, specifier: &str) -> bool;
    /// The installed package a project module's exported component spreads its props into without
    /// reading `sx`, when it does.
    fn sx_forwarded(&self, from: &Path, specifier: &str, name: &str) -> Option<String>;
    /// The handle a project module's exported component gives the element it applies its own `sx`
    /// to, before that `sx` (`sx={[styles.root, sx]}`), when the build knows it.
    fn sx_root(&self, from: &Path, specifier: &str, name: &str) -> Option<Handle>;
    /// What a `css()` or `recipe()` call compiled earlier in the session from the same source kept,
    /// keyed by that source and the names it was compiled with: the evaluator decides whether it
    /// still answers.
    fn cached_style(&self, key: &str) -> Option<Value>;
    /// Counts a call answered from what `cached_style` returned.
    fn answered_style(&self);
    /// Keeps what a `css()` or `recipe()` call compiled, for later calls of the same source.
    fn keep_style(&self, key: String, value: &Value);
    /// Whether the module `specifier` names from `from` can go unloaded once nothing reads it at
    /// runtime (D-118): loading it and what it loads does nothing but declare values
    /// (`Evaluator::top_level_loads`), and each compiles with no diagnostic, so it counts as compiled
    /// for the stylesheet and the project's checks without the bundler loading it.
    fn droppable(&self, from: &Path, specifier: &str) -> bool;
    /// Whether loading the module `specifier` names from `from` declares a token `runtime: true`
    /// (D-086), there or in a module it loads: the build writes such a token only when the bundler
    /// compiles its module.
    fn loads_runtime(&self, from: &Path, specifier: &str) -> bool;
    /// Why the module `specifier` names from `from` has no export `name`, when two of its `export *`
    /// sources bring it with different values (ECMAScript leaves such a name out).
    fn ambiguous(&self, from: &Path, specifier: &str, name: &str) -> Option<Ambiguous>;
}

/// A name two `export *` sources of a module bring with different values ([`Host::ambiguous`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ambiguous {
    /// The module the import names, as diagnostics name a file.
    pub module: String,
    /// The two modules that export the name as their own, as diagnostics name a file.
    pub sources: [String; 2],
    /// Each of them as a specifier from `module` (`./a`), for `export { name } from` there.
    pub specifiers: [String; 2],
}

/// Where and how a module is compiled.
#[derive(Debug, Clone, Copy)]
pub struct Context<'c> {
    pub path: &'c Path,
    /// The file name used in diagnostics (relative to the project root).
    pub file: &'c str,
    /// The owning package name; part of token, relation and keyframes identity (KRN-TOK-010).
    pub package: &'c str,
    pub names: &'c Names,
    pub config: &'c Config,
    /// Whether every entry records how it was written (`Written`). Only
    /// `kirana-style export --definitions` reads the record, so a build does not pay for it: a
    /// record per declaration, cloned into each of its entry keys.
    pub written: bool,
}

/// Definitions a module contributes to the project.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Definitions {
    pub tokens: Vec<Arc<TokenDef>>,
    pub keyframes: Vec<Arc<KeyframesDef>>,
    pub position_tries: Vec<Arc<PositionTryDef>>,
    pub view_transitions: Vec<Arc<ViewTransitionDef>>,
    pub counter_styles: Vec<Arc<CounterStyleDef>>,
    /// Token namespaces declared here, with the `defineTokens` call span.
    pub namespaces: Vec<(String, (u32, u32))>,
    /// Relations declared here: `(name, marker, optional)`, `optional` when declared
    /// `relation(name, { optional: true })`.
    pub relations: Vec<(String, String, bool)>,
    /// Every token declared here, inlined or not, for tooling (hover, swatches, `prefer-token`).
    pub catalogue: Vec<TokenEntry>,
    /// Each relation marker a style object here reads, with the span of the property entry whose
    /// condition reads it first: where `relation-without-anchor` points.
    pub relation_reads: Vec<(String, (u32, u32))>,
}

/// One token as written: its identity, value, whether it is a custom property, and the span of
/// its entry in `defineTokens`.
#[derive(Debug, Clone, PartialEq)]
pub struct TokenEntry {
    pub identity: String,
    pub value: kirana_ir::TokenValue,
    pub variable: bool,
    pub span: (u32, u32),
}

/// Converts a value from one module into one another module may hold: spans are meaningless
/// outside their module, so every dynamic part becomes unknown.
pub fn portable(value: &Value) -> Value {
    match value {
        Value::Dynamic(_) => Value::unknown("not static in its module"),
        Value::Array(items) => Value::Array(Arc::new(items.iter().map(portable).collect())),
        Value::Object(entries) => {
            Value::Object(Arc::new(entries.iter().map(|(key, value)| (key.clone(), portable(value))).collect()))
        }
        other => other.clone(),
    }
}
