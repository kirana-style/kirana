//! What the compiler folded away (D-118). A top-level constant whose every read is inside an edit
//! that writes none of it back, or inside another such constant, goes when building it does nothing
//! else; then an import read only there goes too, when the module it names does nothing when
//! it loads, so a bundler neither keeps the code a style was written from nor resolves and loads a
//! token module only to drop it. An import of a module that declares a token `runtime: true` keeps
//! only its loading.

use kirana_evaluator::Evaluator;
use oxc_ast::ast::{Statement, VariableDeclarationKind};
use oxc_semantic::SymbolId;
use oxc_span::{GetSpan, Span};

use crate::{Edit, Piece};

/// The package Kirana's API comes from: its import is removed by the rewriter.
const CORE: &str = "@kirana-style/core";

/// An edit removing each top-level constant and each import whose bindings the compiler folded away.
/// `edits` are the rewriter's, sorted as `finish_edits` sorts them.
pub(crate) fn folded(evaluator: &Evaluator<'_, '_, '_>, edits: &[Edit]) -> Vec<Edit> {
    let removed = folded_constants(evaluator, edits);
    let mut folded: Vec<Edit> =
        removed.iter().map(|span| Edit { start: span.start, end: span.end, ..Edit::default() }).collect();
    folded.extend(folded_imports(evaluator, edits, &removed));
    folded
}

/// The start of each read of `symbols`.
fn reads(evaluator: &Evaluator<'_, '_, '_>, symbols: impl IntoIterator<Item = SymbolId>) -> Vec<u32> {
    let parsed = evaluator.parsed();
    let scoping = parsed.semantic.scoping();
    let nodes = parsed.semantic.nodes();
    symbols
        .into_iter()
        .flat_map(|symbol| scoping.get_resolved_reference_ids(symbol))
        .map(|reference| nodes.kind(scoping.get_reference(*reference).node_id()).span().start)
        .collect()
}

/// Whether there are reads and none of them is left in the output.
fn all_folded(reads: &[u32], edits: &[Edit], removed: &[Span]) -> bool {
    !reads.is_empty()
        && reads.iter().all(|&at| !kept(edits, at) || removed.iter().any(|span| span.start <= at && at < span.end))
}

/// The top-level `const` declarations nothing reads any longer: not exported, holding nothing the
/// compiler wrote that adds to the build ([`Edit::adds_to_build`]), every binding read, every read
/// folded away or inside another declaration that goes, and
/// every initializer only building its value ([`Evaluator::builds_only`]). Repeated until no more go,
/// as a constant read only by another one goes with it. A component's script block keeps every one,
/// as it keeps its imports: its template reads bindings the compiler never sees.
fn folded_constants(evaluator: &Evaluator<'_, '_, '_>, edits: &[Edit]) -> Vec<Span> {
    if kirana_frontend::sfc::is_block_id(evaluator.context().path) {
        return Vec::new();
    }
    let mut removed: Vec<Span> = Vec::new();
    loop {
        let before = removed.len();
        for statement in &evaluator.parsed().program.body {
            let Statement::VariableDeclaration(declaration) = statement else { continue };
            if declaration.kind != VariableDeclarationKind::Const
                || declaration.declare
                || removed.contains(&declaration.span)
                // One holding a style the compiler wrote stays: it is a class string a bundler drops
                // by itself, and its handle is what puts the style in the build. So does one naming
                // a definition (a variable token, keyframes), which the module's record lists for the
                // build from that code, and one calling the runtime. A literal the compiler folded a
                // `select` target, a condition, a relation or fixed tokens to adds nothing, and goes
                // with the code that read it.
                || edits.iter().any(|edit| {
                    declaration.span.start <= edit.start && edit.end <= declaration.span.end && edit.adds_to_build()
                })
            {
                continue;
            }
            let symbols = declaration
                .declarations
                .iter()
                .flat_map(|declarator| declarator.id.get_binding_identifiers())
                .filter_map(|identifier| identifier.symbol_id.get());
            if all_folded(&reads(evaluator, symbols), edits, &removed)
                && declaration
                    .declarations
                    .iter()
                    .all(|declarator| declarator.init.as_ref().is_some_and(|init| evaluator.builds_only(init)))
            {
                removed.push(declaration.span);
            }
        }
        if removed.len() == before {
            return removed;
        }
    }
}

/// An edit for each import whose bindings the compiler folded away, or read only in the constants
/// `removed`: it removes the import when the module it names can be left unimported, and keeps only
/// its loading (`import "./tokens"`) when that module or one it loads declares a token
/// `runtime: true` (D-086). The build writes such a token only when the bundler compiles its module,
/// and a TypeScript transform drops an import none of whose bindings is read. Any other import
/// stays as it is. A component's script block keeps every import: its template reads bindings the
/// compiler never sees.
fn folded_imports(evaluator: &Evaluator<'_, '_, '_>, edits: &[Edit], removed: &[Span]) -> Vec<Edit> {
    let mut imports = Vec::new();
    if kirana_frontend::sfc::is_block_id(evaluator.context().path) {
        return imports;
    }
    for statement in &evaluator.parsed().program.body {
        let Statement::ImportDeclaration(import) = statement else { continue };
        // A side-effect import (`import "./reset.css"`) is there for loading the module.
        let Some(specifiers) = import.specifiers.as_ref().filter(|specifiers| !specifiers.is_empty()) else { continue };
        let Some(source) = import.source.value.as_str().filter(|source| *source != CORE) else { continue };
        if import.import_kind.is_type() {
            continue;
        }
        let symbols = specifiers.iter().filter_map(|specifier| specifier.local().symbol_id.get());
        if !all_folded(&reads(evaluator, symbols), edits, removed) {
            continue;
        }
        if evaluator.import_droppable(source) {
            imports.push(Edit { start: import.span.start, end: import.span.end, ..Edit::default() });
        } else if evaluator.import_loads_runtime(source) {
            imports.push(Edit {
                start: import.span.start,
                end: import.source.span.start,
                pieces: vec![Piece::Text("import ".into())],
                ..Edit::default()
            });
        }
    }
    imports
}

/// Whether the source at `at` is still in the output: outside every edit, or inside a range the
/// edit around it copies from the source and that no edit within the range replaces.
fn kept(edits: &[Edit], at: u32) -> bool {
    // The outermost: edits are sorted by start, then by end descending.
    let Some(edit) = edits.iter().find(|edit| edit.start <= at && at < edit.end) else { return true };
    edit.pieces.iter().any(|piece| match piece {
        Piece::Source(start, end) if *start <= at && at < *end => {
            let inside: Vec<Edit> = edits
                .iter()
                .filter(|other| {
                    other.start >= *start && other.end <= *end && (other.start, other.end) != (*start, *end)
                })
                .cloned()
                .collect();
            kept(&inside, at)
        }
        _ => false,
    })
}
