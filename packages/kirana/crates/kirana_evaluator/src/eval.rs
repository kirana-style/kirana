//! Expression evaluation over the Oxc AST.

use std::cell::{Cell, RefCell};
use std::sync::Arc;

use kirana_diagnostics::{Code, Diagnostic, Span};
use kirana_frontend::Parsed;
use kirana_ir::{
    Api, BinaryOp, Builtin, Descriptor, Dynamic, Expr, ExprKey, Key, LogicalOp, Method, Slot, UnaryOp, Value, Written,
    WrittenEntry, WrittenValue, number_to_js_string,
};
use kirana_shared::FxHashMap;
use oxc_ast::AstKind;
use oxc_ast::ast::{
    Argument, ArrayExpressionElement, ArrayPatternElement, ArrowFunctionBody, ArrowFunctionExpression, BindingPattern,
    ChainElement, Expression, FormalParameters, Function, FunctionBody, IdentifierReference, ModuleExportName,
    ObjectExpression, ObjectPropertyKind, PropertyKey, ReturnStatement, Statement, StringLiteral, TemplateElement,
};
use oxc_ast_visit::Visit;
use oxc_semantic::SymbolId;
use oxc_span::GetSpan;
use oxc_syntax::identifier::is_identifier_name;
use oxc_syntax::operator::{BinaryOperator, LogicalOperator, UnaryOperator};
use oxc_syntax::scope::ScopeFlags;

use crate::{Context, Definitions, Host, ImportName, ops};

const MAX_DEPTH: u32 = 64;

/// How deep the expressions of the functions being applied may nest, a call's in the body that makes
/// it: far past what a helper needs, and well inside the stack of a worker thread.
const MAX_APPLIED: u32 = 256;

/// Whether an expression is written out in full but for the bindings it reads: strings, numbers,
/// `null`, and objects of them, under plain keys or computed ones written out the same way. A
/// binding (`dark`), or a member of one read with written-out keys (`color.red[500]`, `space[4]`),
/// adds the binding to `roots`, whose values the style cache compares. No call, spread,
/// operator or template expression: what those evaluate to depends on more than the bindings.
fn written_out<'e, 'a>(expression: &'e Expression<'a>, roots: &mut Vec<&'e IdentifierReference<'a>>) -> bool {
    match expression {
        Expression::StringLiteral(_) | Expression::NumericLiteral(_) | Expression::NullLiteral(_) => true,
        Expression::TemplateLiteral(template) => template.expressions.is_empty(),
        Expression::UnaryExpression(unary) => {
            unary.operator == UnaryOperator::UnaryNegation && matches!(unary.argument, Expression::NumericLiteral(_))
        }
        Expression::Identifier(identifier) => {
            roots.push(identifier);
            true
        }
        Expression::StaticMemberExpression(member) => bound_read(&member.object, roots),
        Expression::ComputedMemberExpression(member) => {
            bound_read(&member.object, roots) && written_out(&member.expression, roots)
        }
        Expression::ObjectExpression(object) => object.properties.iter().all(|property| match property {
            ObjectPropertyKind::ObjectProperty(property) => {
                let key = match &property.key {
                    PropertyKey::StaticIdentifier(_)
                    | PropertyKey::StaticStringLiteral(_)
                    | PropertyKey::StaticNumericLiteral(_)
                    | PropertyKey::StringLiteral(_)
                    | PropertyKey::NumericLiteral(_) => true,
                    key => key.as_expression().is_some_and(|key| written_out(key, roots)),
                };
                key && written_out(&property.value, roots)
            }
            ObjectPropertyKind::MethodProperty(_) | ObjectPropertyKind::SpreadProperty(_) => false,
        }),
        _ => false,
    }
}

/// Whether the object of a member read is a binding, or a member of one, read with written-out keys.
fn bound_read<'e, 'a>(object: &'e Expression<'a>, roots: &mut Vec<&'e IdentifierReference<'a>>) -> bool {
    matches!(
        object,
        Expression::Identifier(_) | Expression::StaticMemberExpression(_) | Expression::ComputedMemberExpression(_)
    ) && written_out(object, roots)
}

/// Whether a binding holds the value a cached style was compiled with: the same allocation (a
/// module's export is one value for as long as its exports stay cached, so a preset's token group
/// is compared without walking it), or equal contents (a binding of the module itself is
/// evaluated again by each transform).
fn same(bound: &Value, kept: &Value) -> bool {
    matches!((bound, kept), (Value::Object(a), Value::Object(b)) if Arc::ptr_eq(a, b)) || bound == kept
}

/// Why a string is not evaluated: oxc keeps a lone surrogate (`"\uD800"`) as written, and no CSS
/// value, key or module specifier Kirana reads can carry one.
const LONE_SURROGATE: &str = "a string with a lone surrogate";

/// Why an import is not evaluated: `import type` and `import { type … }` name a type, which erases
/// at runtime and holds no value, so following it would only make import cycles.
const TYPE_ONLY: &str = "a type-only import";

/// A template's text between expressions, as cooked: none when it holds a lone surrogate. Only a
/// tagged template leaves `cooked` unset, and Kirana evaluates none.
fn quasi_text<'s>(quasi: &TemplateElement<'s>) -> Option<&'s str> {
    quasi.value.cooked.and_then(|cooked| cooked.as_str())
}

/// The reason prefixes of an object with a key, or a spread, decided at runtime ([`RuntimePart`]).
pub(crate) const DYNAMIC_KEY: &str = "dynamic key@";
pub(crate) const DYNAMIC_SPREAD: &str = "dynamic spread@";

/// An object's key or spread decided at runtime, as its value's reason carries it: what it is,
/// where it is written and in which module, so a style that uses the object reports it there. A
/// spread of an imported object is anchored at the spread, and names the module it comes from.
#[derive(Debug, Clone, Copy)]
pub(crate) struct RuntimePart<'r> {
    pub kind: &'static str,
    pub span: (u32, u32),
    pub file: &'r str,
    pub origin: Option<&'r str>,
    /// Why what is spread is known only at runtime, when the compiler can say, as a help line.
    pub why: Option<&'r str>,
}

impl<'r> RuntimePart<'r> {
    /// `{kind}{start}:{end}@{file}`, then a line with the origin and one with why, each empty when
    /// there is none.
    pub fn reason(&self) -> Arc<str> {
        let (origin, why) = (self.origin.unwrap_or_default(), self.why.unwrap_or_default());
        Arc::from(format!("{}{}:{}@{}\n{origin}\n{why}", self.kind, self.span.0, self.span.1, self.file))
    }

    /// The part a reason describes, when it is one.
    pub fn read(reason: &'r str) -> Option<Self> {
        let (kind, at) = [DYNAMIC_KEY, DYNAMIC_SPREAD]
            .into_iter()
            .find_map(|kind| reason.strip_prefix(kind).map(|at| (kind, at)))?;
        let (at, notes) = at.split_once('\n').unwrap_or_default();
        let (origin, why) = notes.split_once('\n').unwrap_or_default();
        let given = |note: &'r str| (!note.is_empty()).then_some(note);
        let (place, file) = at.split_once('@').unwrap_or_default();
        let (start, end) = place.split_once(':').unwrap_or_default();
        Some(Self {
            kind,
            span: (start.parse().unwrap_or_default(), end.parse().unwrap_or_default()),
            file,
            origin: given(origin),
            why: given(why),
        })
    }
}

/// A byte span as the IR stores it.
pub(crate) fn sp(span: oxc_span::Span) -> (u32, u32) {
    (span.start, span.end)
}

/// The first line of the reason of a function the compiler cannot fold. Two more say where it
/// stopped, and in which module ([`function_stop`]).
const FUNCTION: &str = "function";

/// The same for a function the compiler can see only ever builds a plain object, every `return` an
/// object literal; where it stopped follows on the line. A call of it is not a handle.
const OBJECT_FUNCTION: &str = "a function that builds an object: ";

/// The reason of a binding read while its own value is being evaluated.
const CYCLE: &str = "cycle";

/// The first line of the reason of a value another module knows only at runtime. For a call of a
/// project function, three more name the callee, where folding it stopped and in which module.
const NOT_STATIC: &str = "not static in its module";

/// Where folding a function stopped and the module that is in, from its value's reason.
fn function_stop(reason: &str) -> Option<(&str, &str)> {
    let (first, rest) = reason.split_once('\n')?;
    match first.strip_prefix(OBJECT_FUNCTION) {
        Some(at) => Some((at, rest)),
        None => (first == FUNCTION).then(|| rest.split_once('\n')).flatten(),
    }
}

/// The function of the project `value` is, or the reason of one the compiler cannot run.
pub(crate) fn function_of(value: &Value) -> Option<Result<&Descriptor, &str>> {
    match value {
        Value::Function(descriptor) => Some(Ok(descriptor)),
        Value::Unknown(reason) if &**reason == FUNCTION || function_stop(reason).is_some() => Some(Err(reason)),
        _ => None,
    }
}

/// A call of a project function the compiler could not fold: its callee as written here, and where
/// folding it stopped. Made for every such call, so it only becomes text for a report.
struct Unfolded {
    callee: (u32, u32),
    stop: Stop,
}

enum Stop {
    /// In the function: its value's reason.
    Function(Arc<str>),
    /// In a function it is given: that one's reason.
    Given(Arc<str>),
    /// At an argument known only at runtime.
    Argument,
    /// Applying it to static arguments.
    Applied(String),
}

/// The part of a function's body that did not lower: its source, or where a function it calls
/// stopped, with that one's module when it is another.
struct Refused {
    at: String,
    file: Option<String>,
}

/// A function as it is written.
struct FunctionSource<'e, 'a> {
    params: &'e FormalParameters<'a>,
    /// The one expression it returns.
    body: Option<&'e Expression<'a>>,
    /// Whether it only ever builds an object.
    objects: bool,
}

impl<'e, 'a> FunctionSource<'e, 'a> {
    fn arrow(arrow: &'e ArrowFunctionExpression<'a>) -> Option<Self> {
        let (body, objects) = match &arrow.body {
            ArrowFunctionBody::FunctionBody(body) => (single_return(body), returns_objects(body)),
            body => (Some(body.to_expression()), object_expression(body.to_expression()).is_some()),
        };
        (!arrow.r#async).then_some(Self { params: &arrow.params, body, objects })
    }

    fn function(function: &'e Function<'a>) -> Option<Self> {
        let body = function.body.as_deref();
        (!function.r#async && !function.generator).then_some(Self {
            params: &function.params,
            body: body.and_then(single_return),
            objects: body.is_some_and(returns_objects),
        })
    }

    /// The function an expression is, when it is written there.
    fn expression(expression: &'e Expression<'a>) -> Option<Self> {
        match expression {
            Expression::ArrowFunctionExpression(arrow) => Self::arrow(arrow),
            Expression::FunctionExpression(function) => Self::function(function),
            _ => None,
        }
    }
}

/// A call that can only build a plain object at runtime: the callee as written, and for a helper
/// of the project's own, where the compiler stopped folding it.
#[derive(Clone)]
pub(crate) struct PlainObject {
    pub builder: Arc<str>,
    pub stopped_at: Option<Arc<str>>,
}

/// A report made once per key in a module: its index among the diagnostics and every place it came up.
type Repeated = FxHashMap<(Code, String), (usize, Vec<(u32, u32)>)>;

/// Key address → (the key, kept alive so the address stays its own; its span).
type KeySpans = FxHashMap<usize, (Arc<str>, (u32, u32))>;

/// An object written here, the index of an entry whose key is read through a binding, and its span.
type ComputedKey = (Arc<Vec<(Key, Value)>>, usize, (u32, u32));

/// A member read that found no key on a whole object, not a token group: where it is written, the
/// object (an object, an array read past its end, a relation or `mode`) and the key. An entry whose
/// value it is, written as the value itself, is `undefined`, and what reads the entry reports
/// `missing-key` from this.
#[derive(Clone)]
pub(crate) struct Missed {
    pub span: (u32, u32),
    pub object: Value,
    pub key: Box<str>,
}

/// The members a relation has, as [`Evaluator::member`] reads them.
const RELATION_MEMBERS: [&str; 7] = ["anchor", "name", "within", "parent", "after", "before", "nearest"];

/// The modes `mode` has.
const MODES: [&str; 3] = ["system", "light", "dark"];

impl Missed {
    /// Why the read is `undefined`, said of what the object is, and the nearest key or member it
    /// has, as a help line.
    pub(crate) fn reason(&self) -> (String, Option<String>) {
        let key = &*self.key;
        let nearest = |members: &[&'static str]| {
            kirana_shared::nearest(key, members.iter().copied()).map(kirana_shared::did_you_mean)
        };
        match &self.object {
            Value::Array(items) => (format!("the array has {} items", items.len()), None),
            Value::Relation(relation) => {
                (format!("the relation {:?} has no member {key:?}", relation.name), nearest(&RELATION_MEMBERS))
            }
            Value::Api(Api::Mode) => (format!("`mode` has no mode {key:?}"), nearest(&MODES)),
            object => (format!("the object has no key {key:?}"), crate::api::nearest_key(object, key)),
        }
    }
}

/// String address → (the string, kept alive as in [`KeySpans`]; the template's parts).
type Templates = FxHashMap<usize, (Arc<str>, Vec<WrittenValue>)>;

/// Evaluates expressions of one parsed module.
pub struct Evaluator<'p, 'a, 'c> {
    pub(crate) parsed: &'p Parsed<'a>,
    pub(crate) ctx: Context<'c>,
    pub(crate) host: &'c dyn Host,
    /// The emitted-name markers `deps_in` looks for, with the kind each names, built once: it reads
    /// every atom value.
    pub(crate) markers: [(String, char); 5],
    symbols: RefCell<FxHashMap<SymbolId, Option<Value>>>,
    /// The attributes the `css()` call being compiled claims through `own()` handles.
    pub(crate) claimed: RefCell<Vec<String>>,
    /// Whether each evaluated binding's value is static: an imported token object can hold a whole
    /// palette, which every read would otherwise walk again.
    statics: RefCell<FxHashMap<SymbolId, bool>>,
    calls: RefCell<FxHashMap<(u32, u32), Value>>,
    /// Calls that can only return a plain object at runtime (`Object.fromEntries()`, a helper whose
    /// every `return` is an object literal), by span. Such a value is a runtime value like any
    /// other, except where a style handle is expected: no merge can apply an object, so it is
    /// reported there.
    pub(crate) plain_objects: RefCell<FxHashMap<(u32, u32), PlainObject>>,
    /// The calls of project functions that did not fold, by span ([`Unfolded`]).
    unfolded: RefCell<FxHashMap<(u32, u32), Unfolded>>,
    /// The part of a pure function's body that last failed on static values (`.split` on a string):
    /// where a call that cannot be folded stopped, for its report.
    stopped: RefCell<Option<Arc<str>>>,
    /// The innermost part of the function being lowered that did not lower ([`Refused`]).
    refused: RefCell<Option<Refused>>,
    /// The reason of every function of this module with more than a `return`, most of what a module
    /// of components declares.
    statements: std::cell::OnceCell<Arc<str>>,
    /// Bindings of an object whose key, or a spread in it, is decided at runtime, by the span of each
    /// read, with the reason it is not a style. A read is a runtime value like any other, except
    /// where a style is expected: there it is reported at the key or the spread, not merged at
    /// runtime as a handle, which would apply nothing.
    pub(crate) runtime_objects: RefCell<FxHashMap<(u32, u32), Arc<str>>>,
    /// The span of each read of a binding inside the value that defines it, with the binding's name.
    own_reads: RefCell<FxHashMap<(u32, u32), Arc<str>>>,
    diagnostics: RefCell<Vec<Diagnostic>>,
    /// Reports made, a repeat that only counts (`report_repeated`) included: a style that reported
    /// anything is never answered from the session.
    reports: Cell<usize>,
    /// Texts found naming a definition by its emitted name (`var(--kv…)`, a keyframes name):
    /// compiled through one, a style depends on what that definition declares now, so it is never
    /// answered from the session either.
    pub(crate) named: Cell<usize>,
    /// A report made once per key in the module: the diagnostic's index and the places of
    /// every occurrence.
    repeated: RefCell<Repeated>,
    pub(crate) definitions: RefCell<Definitions>,
    depth: Cell<u32>,
    /// How deep [`apply`] runs, all the calls it is in counted.
    applied: Cell<u32>,
    /// Where each style-object key of this module was written, by the address of its `Arc<str>`.
    /// A key keeps its `Arc` however its object travels (`const styles = {…}`, `css(styles.a)`), so
    /// a diagnostic can point at the property instead of the whole `css()` argument. The entry holds
    /// a clone, so an address is never reused while the table lives.
    key_spans: RefCell<KeySpans>,
    /// Where the keys read through a binding (`[md]: …`) were written: the object that holds each,
    /// kept so its entries never move, the entry's index and the span. Only a diagnostic about such
    /// a key looks here.
    computed: RefCell<Vec<ComputedKey>>,
    /// The read an entry's value is, written as the value itself, when it found no key ([`Missed`]),
    /// by its key's address in `key_spans`. Apart from the spans, which every entry has: few miss.
    misses: RefCell<FxHashMap<usize, Missed>>,
    /// The template literals of this module that read a token, by the address of the string they
    /// evaluate to, so an entry can say which tokens its value reads although the value is text.
    /// A string built in another module reads as its text.
    templates: RefCell<Templates>,
    /// The style-object keys from the top of the object being built down to the current value.
    path: RefCell<Vec<Key>>,
    /// The `css()` argument, or the `recipe()` call, whose style object is being built.
    pub(crate) argument: Cell<(u32, u32)>,
    /// This module's path, shared by every entry that records where its key was written.
    module: std::cell::OnceCell<Arc<std::path::Path>>,
    /// How deep the evaluation runs [`Evaluator::quietly`]: for a value no style reads.
    quiet: Cell<u32>,
    /// The `unresolved-import` and `import-cycle` reports the quiet evaluation has held back.
    held: RefCell<Vec<Held>>,
    /// The reports held back while a binding or a call was evaluated quietly, by what it is
    /// memoized as: a style that reads it later makes them.
    pending: RefCell<FxHashMap<Memo, Vec<Held>>>,
    /// The member read that last found no key on a whole object ([`Missed`]): an object literal
    /// clears it before each entry's value and reads it after.
    missed: RefCell<Option<Missed>>,
}

/// A report a quiet evaluation holds back: `unresolved-import` or `import-cycle`, with the name
/// read, the import or the chain, and where; `ambiguous-export`, with its message and help.
#[derive(Clone)]
struct Held {
    code: Code,
    name: String,
    detail: String,
    span: (u32, u32),
}

/// What an evaluation is memoized as.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Memo {
    Symbol(SymbolId),
    Call((u32, u32)),
}

/// What reading a binding, or a member of one, gives.
enum Read<'e, 'a> {
    /// The value read: static, or the runtime value the expression is.
    Value(Value),
    /// A read inside a binding that is not static as a whole, not static so far itself.
    Partial(Partial<'e, 'a>),
}

/// A read of a binding whose value is not static as a whole (an object with one member known only
/// at runtime), or of a member of one, before it is known whether the value it reaches is static. A
/// member whose own value is static reads as that value, whatever its siblings hold: the binding is
/// held to the same test as a static one (`const`, or never assigned), and an object's keys are all
/// known once it evaluates to one. Anything else the read reaches is the runtime value of the read
/// itself: a dynamic member is written where its object is declared, so its parts' spans are only
/// meaningful there, and the binding is reported as it would be read whole.
struct Partial<'e, 'a> {
    /// The binding read.
    root: &'e IdentifierReference<'a>,
    /// The binding's value, which a runtime read depends on and reports.
    whole: Value,
    /// The value the read has reached so far, only ever looked into.
    reached: Value,
    /// The read so far, without parentheses or TypeScript's wrappers around it: what a runtime read
    /// copies into the output.
    span: (u32, u32),
}

impl<'e, 'a> Partial<'e, 'a> {
    /// The read one member further, at `span`: the member's value when it is static.
    fn reach(self, reached: Value, span: (u32, u32)) -> Read<'e, 'a> {
        if reached.is_static() {
            return Read::Value(reached);
        }
        Read::Partial(Partial { reached, span, ..self })
    }
}

/// Takes a key off the path when the value under it is done; `None` when no path is kept.
pub(crate) struct PathKey<'e>(Option<&'e RefCell<Vec<Key>>>);

impl Drop for PathKey<'_> {
    fn drop(&mut self) {
        if let Some(path) = self.0 {
            path.borrow_mut().pop();
        }
    }
}

impl<'p, 'a, 'c> Evaluator<'p, 'a, 'c> {
    pub fn new(parsed: &'p Parsed<'a>, ctx: Context<'c>, host: &'c dyn Host) -> Self {
        Self {
            parsed,
            ctx,
            host,
            markers: {
                let prefix = &ctx.names.prefix;
                [
                    (format!("--{prefix}v"), 'v'),
                    (format!("{prefix}f"), 'f'),
                    (format!("--{prefix}p"), 'p'),
                    (format!("{prefix}w"), 'w'),
                    (format!("{prefix}c"), 'c'),
                ]
            },
            symbols: RefCell::default(),
            claimed: RefCell::default(),
            statics: RefCell::default(),
            calls: RefCell::default(),
            plain_objects: RefCell::default(),
            unfolded: RefCell::default(),
            stopped: RefCell::default(),
            refused: RefCell::default(),
            statements: std::cell::OnceCell::new(),
            runtime_objects: RefCell::default(),
            own_reads: RefCell::default(),
            diagnostics: RefCell::default(),
            reports: Cell::new(0),
            named: Cell::new(0),
            repeated: RefCell::default(),
            definitions: RefCell::default(),
            depth: Cell::new(0),
            applied: Cell::new(0),
            key_spans: RefCell::default(),
            computed: RefCell::default(),
            misses: RefCell::default(),
            templates: RefCell::default(),
            path: RefCell::default(),
            argument: Cell::default(),
            module: std::cell::OnceCell::new(),
            quiet: Cell::new(0),
            held: RefCell::default(),
            pending: RefCell::default(),
            missed: RefCell::default(),
        }
    }

    /// Evaluates for the transform's own questions (is this name an API, a relation?), not for a
    /// style. A value no style reads compiles as a runtime value, which is right for it, so an
    /// unresolved import or an import cycle it depends on is not reported.
    pub fn quietly<T>(&self, evaluate: impl FnOnce() -> T) -> T {
        let start = self.held.borrow().len();
        self.quiet.set(self.quiet.get() + 1);
        let value = evaluate();
        self.quiet.set(self.quiet.get() - 1);
        // Kept only with what they were held for (`pending`).
        self.held.borrow_mut().truncate(start);
        value
    }

    /// The value of a `css()` or `recipe()` call whose arguments are written out in full, from the
    /// session when the same source compiled before: such a style compiles the same wherever it
    /// is written. Arguments may read bindings (`color.red[500]`): the cache
    /// keeps the values they held and compiles again when one differs. Each binding is read here
    /// either way, so an import still makes its module a dependency of this one. A call that
    /// reports anything, or names a token or rule by its emitted name in its source or in a value
    /// it reads (a variable token's `var(--kv…)`), is compiled each time, so its diagnostics keep
    /// their place and it reads what the definition declares now, and so is every call while entries
    /// record where they were written (`Context::written`).
    pub(crate) fn literal_style(
        &self,
        api: Api,
        call: &oxc_ast::ast::CallExpression<'a>,
        compile: &dyn Fn() -> Value,
    ) -> Value {
        let (Some(first), Some(last)) = (call.arguments.first(), call.arguments.last()) else { return compile() };
        let source = &self.parsed.source[first.span().start as usize..last.span().end as usize];
        let mut roots = Vec::new();
        let written = call
            .arguments
            .iter()
            .all(|argument| argument.as_expression().is_some_and(|argument| written_out(argument, &mut roots)));
        // A session that records where entries were written compiles each call where it is: an
        // answer kept from elsewhere would name the other call's keys.
        if !written || self.ctx.written || !self.deps_in(source).is_empty() {
            return compile();
        }
        let mut names: Vec<&str> = Vec::new();
        let mut bound: Vec<Value> = Vec::new();
        for root in roots {
            if names.contains(&root.name.as_str()) {
                continue;
            }
            // A binding's static check is made once per module, not again over a preset's whole token
            // group. One that is not static as a whole is compiled where it is written, whose reads
            // report what they depend on: a static member of it depends on nothing.
            let Read::Value(value) = self.binding(root) else { return compile() };
            names.push(root.name.as_str());
            bound.push(value);
        }
        let mut key = String::with_capacity(self.ctx.names.prefix.len() + source.len() + 3);
        key.push_str(&self.ctx.names.prefix);
        key.push(if self.ctx.names.mark { '1' } else { '0' });
        key.push(if api == Api::Recipe { 'r' } else { 'c' });
        key.push('\0');
        key.push_str(source);
        // Kept as the compiled value when the arguments read no binding, else as an array of it and
        // the bindings' values in the order the source reads them: the source, which is the key,
        // decides which.
        if let Some(kept) = self.host.cached_style(&key) {
            let answer = match &kept {
                Value::Array(entry) if entry[1..].iter().zip(&bound).all(|(kept, bound)| same(bound, kept)) => {
                    Some(entry[0].clone())
                }
                Value::Array(_) => None,
                _ => Some(kept),
            };
            if let Some(answer) = answer {
                self.host.answered_style();
                return answer;
            }
        }
        let (reported, held, named) = (self.reports.get(), self.held.borrow().len(), self.named.get());
        let value = compile();
        if self.reports.get() == reported && self.held.borrow().len() == held && self.named.get() == named {
            let entry = if bound.is_empty() {
                value.clone()
            } else {
                bound.insert(0, value.clone());
                Value::Array(Arc::new(bound))
            };
            self.host.keep_style(key, &entry);
        }
        value
    }

    /// Memoizes what evaluating `memo` held back since `start`, a length of `held`.
    fn keep_held(&self, memo: Memo, start: usize) {
        let held = self.held.borrow();
        if held.len() > start {
            self.pending.borrow_mut().insert(memo, held[start..].to_vec());
        }
    }

    /// A memoized binding or call is read again: what its quiet evaluation held back is held again
    /// by a quiet one, and reported by a loud one.
    fn replay_held(&self, memo: Memo) {
        let Some(held) = self.pending.borrow().get(&memo).cloned() else { return };
        for report in held {
            match report.code {
                Code::ImportCycle => self.report_cycle(&report.name, &report.detail, report.span),
                Code::AmbiguousExport => self.report_ambiguity(&report.name, &report.detail, report.span),
                _ => self.report_unresolved(&report.name, &report.detail, report.span),
            }
        }
    }

    /// Holds a report back in a quiet evaluation; `true` when it did.
    fn hold(&self, code: Code, name: &str, detail: &str, span: (u32, u32)) -> bool {
        let quiet = self.quiet.get() > 0;
        if quiet {
            self.held.borrow_mut().push(Held { code, name: name.to_string(), detail: detail.to_string(), span });
        }
        quiet
    }

    pub fn parsed(&self) -> &'p Parsed<'a> {
        self.parsed
    }

    /// How many diagnostics the evaluation has reported so far.
    pub fn reported(&self) -> usize {
        self.diagnostics.borrow().len()
    }

    pub fn context(&self) -> Context<'c> {
        self.ctx
    }

    /// Reports a diagnostic once per `key` in the module, at its first place: every later
    /// place only raises the count `message` is written with.
    pub(crate) fn report_repeated(
        &self,
        code: Code,
        span: (u32, u32),
        key: String,
        message: impl Fn(usize) -> String,
        help: Option<&str>,
    ) {
        self.reports.set(self.reports.get() + 1);
        let mut repeated = self.repeated.borrow_mut();
        let (index, places) =
            repeated.entry((code, key)).or_insert_with(|| (self.diagnostics.borrow().len(), Vec::new()));
        if places.contains(&span) {
            return;
        }
        places.push(span);
        if places.len() == 1 {
            drop(repeated);
            return self.report(code, span, message(1), help);
        }
        self.diagnostics.borrow_mut()[*index].message = message(places.len());
    }

    /// Reports a diagnostic once per code, span and message.
    pub fn report(&self, code: Code, span: (u32, u32), message: impl Into<String>, help: Option<&str>) {
        self.report_helps(code, span, message, help.as_slice());
    }

    /// [`Evaluator::report`] for an entry's own code, tagged when `exact`: when `span` is the entry
    /// and not the code around it.
    pub(crate) fn report_entry(&self, code: Code, span: (u32, u32), exact: bool, message: String, help: &str) {
        let diagnostic = Diagnostic::new(code, self.ctx.file, Span::new(span.0, span.1), message).with_help(help);
        self.push_diagnostic(if exact { diagnostic.tagged() } else { diagnostic });
    }

    /// [`Evaluator::report`] with a help line for each of `help`.
    pub(crate) fn report_helps(&self, code: Code, span: (u32, u32), message: impl Into<String>, help: &[&str]) {
        let mut diagnostic = Diagnostic::new(code, self.ctx.file, Span::new(span.0, span.1), message);
        for help in help {
            diagnostic = diagnostic.with_help(*help);
        }
        self.push_diagnostic(diagnostic);
    }

    fn push_diagnostic(&self, diagnostic: Diagnostic) {
        self.reports.set(self.reports.get() + 1);
        let mut diagnostics = self.diagnostics.borrow_mut();
        if !diagnostics.iter().any(|existing| {
            existing.code == diagnostic.code
                && existing.span == diagnostic.span
                && existing.message == diagnostic.message
        }) {
            diagnostics.push(diagnostic);
        }
    }

    /// Records where a freshly created key was written, and the read that missed when the entry's
    /// value is one ([`Missed`]). Keys shared through a binding (`[hover]`) are not recorded: one
    /// `Arc` would stand for several places.
    pub(crate) fn record_key(&self, key: &Arc<str>, span: (u32, u32), missed: Option<Missed>) {
        let address = Arc::as_ptr(key).cast::<u8>() as usize;
        self.key_spans.borrow_mut().insert(address, (key.clone(), span));
        if let Some(missed) = missed {
            self.misses.borrow_mut().insert(address, missed);
        }
    }

    /// The span of the property `key` was written in, or `fallback` when it was not recorded here.
    pub(crate) fn entry_span(&self, key: &Key, fallback: (u32, u32)) -> (u32, u32) {
        self.recorded_span(key).unwrap_or(fallback)
    }

    /// The span of the property `key` was written in, when it was recorded here ([`Evaluator::record_key`]).
    pub(crate) fn recorded_span(&self, key: &Key) -> Option<(u32, u32)> {
        let Key::Str(name) = key else { return None };
        self.key_spans.borrow().get(&(Arc::as_ptr(name).cast::<u8>() as usize)).map(|(_, span)| *span)
    }

    /// The span of an entry whose key was read through a binding, by the place of `key` in its object:
    /// the key itself is shared. `None` when the entry was not written in this object here, as one
    /// spread from another object is not.
    pub(crate) fn computed_span(&self, key: &Key) -> Option<(u32, u32)> {
        self.computed
            .borrow()
            .iter()
            .find_map(|(object, index, span)| std::ptr::eq(&object[*index].0, key).then_some(*span))
    }

    /// The read that missed as the value of the entry `key` names, when it was written in this
    /// module as that value.
    pub(crate) fn missed(&self, key: &Arc<str>) -> Option<Missed> {
        self.misses.borrow().get(&(Arc::as_ptr(key).cast::<u8>() as usize)).cloned()
    }

    /// The miss [`Evaluator::member`] noted while `value` was evaluated, when `value` is that read
    /// itself, seen through parentheses and TypeScript's wrappers: not a read behind `??`, a
    /// conditional, a call or an optional chain, and not a read inside the key of another.
    fn missed_read(&self, value: &Expression<'a>) -> Option<Missed> {
        let missed = self.missed.take()?;
        let read = value.get_inner_expression();
        (matches!(read, Expression::StaticMemberExpression(_) | Expression::ComputedMemberExpression(_))
            && sp(read.span()) == missed.span)
            .then_some(missed)
    }

    /// Puts `key` on the path of the style object being built until the guard is dropped. The path
    /// is only read by [`Evaluator::written`], so a compile that records nothing keeps none.
    pub(crate) fn enter(&self, key: &Key) -> PathKey<'_> {
        if !self.ctx.written {
            return PathKey(None);
        }
        self.path.borrow_mut().push(key.clone());
        PathKey(Some(&self.path))
    }

    /// Starts a style object of its own (a `css()` argument met while building another), with an
    /// empty path, and gives back the path it replaced.
    pub(crate) fn fresh_path(&self) -> Vec<Key> {
        std::mem::take(&mut *self.path.borrow_mut())
    }

    pub(crate) fn restore_path(&self, path: Vec<Key>) {
        *self.path.borrow_mut() = path;
    }

    /// How the entry at the current path was written, with `value` as the source spells it.
    pub(crate) fn written(&self, value: Option<&Value>) -> Written {
        if !self.ctx.written {
            return Written::default();
        }
        let value = value.and_then(|value| self.written_value(value));
        let path = self.path.borrow().clone();
        let site = self.key_site(&path);
        Written(Some(Arc::new(WrittenEntry { path, value, site })))
    }

    /// Where the nearest key of `path` this module's source wrote is: the module, shared by its
    /// entries, and the key's offset. A key read through a binding (`[hover]`) or written in another
    /// module has no place here, and the key above it is taken.
    fn key_site(&self, path: &[Key]) -> Option<(Arc<std::path::Path>, u32)> {
        let spans = self.key_spans.borrow();
        let at = path.iter().rev().find_map(|key| match key {
            Key::Str(name) => spans.get(&(Arc::as_ptr(name).cast::<u8>() as usize)).map(|(_, span)| span.0),
            _ => None,
        })?;
        Some((self.module.get_or_init(|| Arc::from(self.ctx.path)).clone(), at))
    }

    fn written_value(&self, value: &Value) -> Option<WrittenValue> {
        Some(match value {
            Value::Number(number) => WrittenValue::Number(*number),
            Value::Str(text) => self
                .templates
                .borrow()
                .get(&(Arc::as_ptr(text).cast::<u8>() as usize))
                .map_or_else(|| WrittenValue::Str(text.clone()), |(_, parts)| WrittenValue::Template(parts.clone())),
            Value::Token(token) => WrittenValue::Token(token.clone()),
            Value::Fallbacks(members) => {
                WrittenValue::Fallbacks(members.iter().filter_map(|member| self.written_value(member)).collect())
            }
            _ => return None,
        })
    }

    /// Diagnostics and definitions collected so far.
    pub fn finish(self) -> (Vec<Diagnostic>, Definitions) {
        (self.diagnostics.into_inner(), self.definitions.into_inner())
    }

    pub fn eval(&self, expression: &Expression<'a>) -> Value {
        self.settle(self.read(expression))
    }

    /// Evaluates `expression`, holding a read inside a binding that is not static as a whole open
    /// for a member read around it ([`Partial`]).
    fn read<'e>(&self, expression: &'e Expression<'a>) -> Read<'e, 'a> {
        let span = sp(expression.span());
        if self.depth.get() >= MAX_DEPTH {
            return Read::Value(Value::Dynamic(Arc::new(Dynamic::Open(span))));
        }
        self.depth.set(self.depth.get() + 1);
        let read = self.read_inner(expression, span);
        self.depth.set(self.depth.get() - 1);
        read
    }

    /// A read as the value it is: a partial one is the runtime value of the read.
    fn settle(&self, read: Read<'_, 'a>) -> Value {
        match read {
            Read::Value(value) => value,
            Read::Partial(partial) => self.runtime_read(partial),
        }
    }

    fn read_inner<'e>(&self, expression: &'e Expression<'a>, span: (u32, u32)) -> Read<'e, 'a> {
        match expression {
            Expression::Identifier(identifier) => self.binding(identifier),
            Expression::ParenthesizedExpression(inner) => self.read(&inner.expression),
            Expression::TSAsExpression(inner) => self.read(&inner.expression),
            Expression::TSSatisfiesExpression(inner) => self.read(&inner.expression),
            Expression::TSNonNullExpression(inner) => self.read(&inner.expression),
            Expression::TSTypeAssertion(inner) => self.read(&inner.expression),
            Expression::TSInstantiationExpression(inner) => self.read(&inner.expression),
            Expression::StaticMemberExpression(member) => {
                let key = member.property.name.as_str();
                match self.read(&member.object) {
                    Read::Value(object) => Read::Value(self.member_of(&member.object, &object, key, span)),
                    Read::Partial(partial) => {
                        let reached = self.member_of(&member.object, &partial.reached, key, span);
                        partial.reach(reached, span)
                    }
                }
            }
            Expression::ComputedMemberExpression(member) => {
                let object = self.read(&member.object);
                let property = self.eval(&member.expression);
                match object {
                    Read::Value(object) => Read::Value(self.computed_member(&member.object, &object, &property, span)),
                    Read::Partial(partial) => {
                        let reached = self.computed_member(&member.object, &partial.reached, &property, span);
                        partial.reach(reached, span)
                    }
                }
            }
            other => Read::Value(self.eval_inner(other, span)),
        }
    }

    /// `object[property]`, `object` the value of `expression`.
    fn computed_member(
        &self,
        expression: &Expression<'a>,
        object: &Value,
        property: &Value,
        span: (u32, u32),
    ) -> Value {
        if let Some(found) = keyed(object, property) {
            return found;
        }
        match ops::to_string(property) {
            Some(key) if !matches!(object, Value::Token(_)) => self.member_of(expression, object, &key, span),
            _ => Value::Dynamic(Arc::new(Dynamic::Open(span))),
        }
    }

    fn eval_inner(&self, expression: &Expression<'a>, span: (u32, u32)) -> Value {
        let open = || Value::Dynamic(Arc::new(Dynamic::Open(span)));
        match expression {
            Expression::BooleanLiteral(literal) => Value::Bool(literal.value),
            Expression::NullLiteral(_) => Value::Null,
            Expression::NumericLiteral(literal) => Value::Number(literal.value),
            Expression::StringLiteral(literal) => {
                literal.value.as_str().map_or_else(|| Value::unknown(LONE_SURROGATE), Value::str)
            }
            Expression::TemplateLiteral(template) => {
                let mut text = String::new();
                // The text since the last token, and the parts so far, for an entry to name the
                // tokens the template reads.
                let mut since = String::new();
                let mut parts = Vec::new();
                for (index, quasi) in template.quasis.iter().enumerate() {
                    let Some(quasi) = quasi_text(quasi) else { return Value::unknown(LONE_SURROGATE) };
                    text.push_str(quasi);
                    since.push_str(quasi);
                    if let Some(inner) = template.expressions.get(index) {
                        let inner = self.eval(inner);
                        let Some(part) = ops::to_string(&inner) else { return open() };
                        text.push_str(&part);
                        match self.written_value(&inner) {
                            Some(token @ WrittenValue::Token(_)) => {
                                parts.push(WrittenValue::Str(Arc::from(std::mem::take(&mut since))));
                                parts.push(token);
                            }
                            Some(WrittenValue::Template(inner)) => {
                                parts.push(WrittenValue::Str(Arc::from(std::mem::take(&mut since))));
                                parts.extend(inner);
                            }
                            _ => since.push_str(&part),
                        }
                    }
                }
                let text: Arc<str> = Arc::from(text);
                if !parts.is_empty() {
                    parts.push(WrittenValue::Str(Arc::from(since)));
                    self.templates
                        .borrow_mut()
                        .insert(Arc::as_ptr(&text).cast::<u8>() as usize, (text.clone(), joined(parts)));
                }
                Value::Str(text)
            }
            Expression::ArrayExpression(array) => {
                let mut items = Vec::new();
                for element in &array.elements {
                    match element {
                        ArrayExpressionElement::SpreadElement(spread) => match self.eval(&spread.argument) {
                            Value::Array(inner) => items.extend(inner.iter().cloned()),
                            _ => return open(),
                        },
                        ArrayExpressionElement::Elision(_) => items.push(Value::Undefined),
                        other => items.push(self.eval(other.to_expression())),
                    }
                }
                Value::Array(Arc::new(items))
            }
            Expression::ObjectExpression(object) => {
                let mut entries: Vec<(Key, Value)> = Vec::with_capacity(object.properties.len());
                let mut computed: Vec<(usize, (u32, u32))> = Vec::new();
                self.key_spans.borrow_mut().reserve(object.properties.len());
                for property in &object.properties {
                    match property {
                        ObjectPropertyKind::SpreadProperty(spread) => match self.eval(&spread.argument) {
                            Value::Object(inner) => entries.extend(inner.iter().cloned()),
                            Value::Null | Value::Undefined => {}
                            other => {
                                let at = sp(spread.span);
                                return Value::Unknown(match self.runtime_reason(&other) {
                                    // Spreading a binding of such an object: its own key or spread is the
                                    // problem, reported there, or at this spread when it was imported.
                                    Some(reason) => match RuntimePart::read(&reason) {
                                        Some(part) if part.file != self.ctx.file => RuntimePart {
                                            span: at,
                                            file: self.ctx.file,
                                            origin: Some(part.origin.unwrap_or(part.file)),
                                            ..part
                                        }
                                        .reason(),
                                        _ => reason,
                                    },
                                    None => {
                                        let why = self.why_runtime(&spread.argument);
                                        self.runtime_part(DYNAMIC_SPREAD, at, why.as_deref())
                                    }
                                });
                            }
                        },
                        ObjectPropertyKind::MethodProperty(_) => {
                            return Value::unknown("object with methods or accessors");
                        }
                        ObjectPropertyKind::ObjectProperty(property) => {
                            let key = match &property.key {
                                PropertyKey::StaticIdentifier(name) => Key::Str(Arc::from(name.name.as_str())),
                                PropertyKey::StaticStringLiteral(literal) => match literal.value.as_str() {
                                    Some(name) => Key::Str(Arc::from(name)),
                                    None => return Value::unknown(LONE_SURROGATE),
                                },
                                PropertyKey::StaticNumericLiteral(literal) => {
                                    Key::Str(Arc::from(number_to_js_string(literal.value)))
                                }
                                key if key.is_computed() => match self.eval(key.to_expression()) {
                                    // A key whose own problem was reported, as a refused `select` target is,
                                    // is not a `dynamic-key` as well.
                                    Value::Unknown(reason) if &*reason == crate::helpers::REPORTED => {
                                        return Value::unknown(crate::helpers::REPORTED);
                                    }
                                    value => match to_key(&value) {
                                        Some(key) => key,
                                        None => {
                                            return Value::Unknown(self.runtime_part(
                                                DYNAMIC_KEY,
                                                sp(key.span()),
                                                None,
                                            ));
                                        }
                                    },
                                },
                                _ => return Value::unknown("unsupported key"),
                            };
                            self.missed.take();
                            let value = self.eval(&property.value);
                            match &key {
                                Key::Str(name) if !property.key.is_computed() || literal_key(&property.key) => {
                                    let missed = match value {
                                        Value::Undefined => self.missed_read(&property.value),
                                        _ => None,
                                    };
                                    self.record_key(name, property_span(property, &value), missed);
                                }
                                Key::Str(_) | Key::Conditions(_) => {
                                    computed.push((entries.len(), property_span(property, &value)));
                                }
                                Key::Select(_) | Key::Token(_) => {}
                            }
                            entries.push((key, value));
                        }
                    }
                }
                let entries = Arc::new(entries);
                self.computed
                    .borrow_mut()
                    .extend(computed.into_iter().map(|(index, span)| (entries.clone(), index, span)));
                Value::Object(entries)
            }
            Expression::UnaryExpression(unary) => {
                let operator = match unary.operator {
                    UnaryOperator::LogicalNot => UnaryOp::Not,
                    UnaryOperator::UnaryNegation => UnaryOp::Minus,
                    UnaryOperator::UnaryPlus => UnaryOp::Plus,
                    UnaryOperator::Typeof => UnaryOp::TypeOf,
                    _ => return open(),
                };
                ops::unary(operator, &self.eval(&unary.argument)).unwrap_or_else(open)
            }
            Expression::BinaryExpression(binary) => {
                let Some(operator) = binary_op(binary.operator) else { return open() };
                let (left, right) = (self.eval(&binary.left), self.eval(&binary.right));
                if !left.is_static() || !right.is_static() {
                    return open();
                }
                ops::binary(operator, &left, &right).unwrap_or_else(open)
            }
            Expression::LogicalExpression(logical) => {
                let operator = match logical.operator {
                    LogicalOperator::And => LogicalOp::And,
                    LogicalOperator::Or => LogicalOp::Or,
                    LogicalOperator::Coalesce => LogicalOp::Coalesce,
                };
                let left = self.eval(&logical.left);
                if left.is_static() {
                    return match ops::logical_pick_left(operator, &left) {
                        Some(true) => left,
                        _ => self.eval(&logical.right),
                    };
                }
                if operator == LogicalOp::And {
                    return Value::Dynamic(Arc::new(Dynamic::Conditional {
                        span,
                        test: sp(logical.left.span()),
                        consequent: self.eval(&logical.right),
                        alternate: Value::Bool(false),
                    }));
                }
                // The right side may be the value at runtime: what it depends on is read too, and
                // reported.
                self.eval(&logical.right);
                open()
            }
            Expression::ConditionalExpression(conditional) => {
                let test = self.eval(&conditional.test);
                match test.truthy() {
                    Some(true) => self.eval(&conditional.consequent),
                    Some(false) => self.eval(&conditional.alternate),
                    None => Value::Dynamic(Arc::new(Dynamic::Conditional {
                        span,
                        test: sp(conditional.test.span()),
                        consequent: self.eval(&conditional.consequent),
                        alternate: self.eval(&conditional.alternate),
                    })),
                }
            }
            Expression::ChainExpression(chain) => match &chain.expression {
                ChainElement::CallExpression(call) => self.call(call),
                ChainElement::TSNonNullExpression(inner) => self.eval(&inner.expression),
                element => self.eval_member_element(element, span),
            },
            Expression::CallExpression(call) => self.call(call),
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) => {
                self.lower_function(FunctionSource::expression(expression))
            }
            _ => open(),
        }
    }

    fn eval_member_element(&self, element: &ChainElement<'a>, span: (u32, u32)) -> Value {
        match element.as_member_expression() {
            Some(oxc_ast::ast::MemberExpression::StaticMemberExpression(member)) => {
                let key = member.property.name.as_str();
                match self.read(&member.object) {
                    Read::Value(Value::Undefined | Value::Null) => Value::Undefined,
                    Read::Value(object) => self.member_of(&member.object, &object, key, span),
                    Read::Partial(partial) => {
                        let reached = self.member_of(&member.object, &partial.reached, key, span);
                        self.settle(partial.reach(reached, span))
                    }
                }
            }
            _ => Value::Dynamic(Arc::new(Dynamic::Open(span))),
        }
    }

    /// Evaluates a call expression (memoized per span).
    pub fn eval_call(&self, call: &oxc_ast::ast::CallExpression<'a>) -> Value {
        self.call(call)
    }

    pub fn eval_identifier(&self, identifier: &IdentifierReference<'a>) -> Value {
        self.identifier(identifier)
    }

    /// The binding an identifier refers to; `None` for a global.
    fn symbol_of(&self, identifier: &IdentifierReference<'a>) -> Option<SymbolId> {
        let scoping = self.parsed.semantic.scoping();
        identifier.reference_id.get().and_then(|reference| scoping.get_reference(reference).symbol_id())
    }

    /// The import source of the binding an identifier refers to, when it is an import.
    pub fn import_source(&self, identifier: &IdentifierReference<'a>) -> Option<&'a str> {
        let scoping = self.parsed.semantic.scoping();
        let symbol = self.symbol_of(identifier)?;
        match self.parsed.semantic.nodes().parent_kind(scoping.symbol_declaration(symbol)) {
            AstKind::ImportDeclaration(import) => import.source.value.as_str(),
            _ => None,
        }
    }

    /// The module an identifier is imported from and the name it is imported as (`default` for a
    /// default import), or nothing for a local binding.
    pub fn import_of(&self, identifier: &IdentifierReference<'a>) -> Option<(&'a str, String)> {
        let scoping = self.parsed.semantic.scoping();
        let declaration = scoping.symbol_declaration(self.symbol_of(identifier)?);
        let AstKind::ImportDeclaration(import) = self.parsed.semantic.nodes().parent_kind(declaration) else {
            return None;
        };
        let name = match self.parsed.semantic.nodes().kind(declaration) {
            AstKind::ImportSpecifier(specifier) => export_name(&specifier.imported),
            _ => "default".to_owned(),
        };
        import.source.value.as_str().map(|source| (source, name))
    }

    /// For an element named by a component imported from project source: the component's name and
    /// the installed package it hands `sx` to without reading it.
    pub fn sx_forwarded_by(&self, identifier: &IdentifierReference<'a>) -> Option<(String, String)> {
        let scoping = self.parsed.semantic.scoping();
        let symbol = self.symbol_of(identifier)?;
        let declaration = scoping.symbol_declaration(symbol);
        let AstKind::ImportDeclaration(import) = self.parsed.semantic.nodes().parent_kind(declaration) else {
            return None;
        };
        let name = match self.parsed.semantic.nodes().kind(declaration) {
            AstKind::ImportSpecifier(specifier) => export_name(&specifier.imported),
            _ => "default".to_owned(),
        };
        let package = import
            .source
            .value
            .as_str()
            .and_then(|specifier| self.host.sx_forwarded(self.ctx.path, specifier, &name))?;
        Some((identifier.name.to_string(), package))
    }

    /// For an element named by a component imported from project source: the component's name and
    /// the handle its own styles give the element it applies `sx` to.
    pub fn sx_root_of(&self, identifier: &IdentifierReference<'a>) -> Option<(String, kirana_ir::Handle)> {
        let (specifier, name) = self.import_of(identifier)?;
        let root = self.host.sx_root(self.ctx.path, specifier, &name)?;
        Some((identifier.name.to_string(), root))
    }

    /// The import source of a module-scope binding, by name.
    pub(crate) fn import_source_of_name(&self, name: &str) -> Option<&'a str> {
        let scoping = self.parsed.semantic.scoping();
        let symbol = scoping.get_root_binding(name.into())?;
        match self.parsed.semantic.nodes().parent_kind(scoping.symbol_declaration(symbol)) {
            AstKind::ImportDeclaration(import) => import.source.value.as_str(),
            _ => None,
        }
    }

    /// Whether an import specifier resolves to an installed package.
    pub fn is_external(&self, specifier: &str) -> bool {
        self.host.is_external(self.ctx.path, specifier)
    }

    /// The handle of `mode.system`, `mode.light` or `mode.dark`.
    pub fn eval_mode(&self, name: &str) -> Value {
        self.mode(name).unwrap_or(Value::Undefined)
    }

    fn identifier(&self, identifier: &IdentifierReference<'a>) -> Value {
        self.settle(self.binding(identifier))
    }

    /// The value of the binding `identifier` reads when it is static, else the read held open for a
    /// member read around it ([`Partial`]).
    fn binding<'e>(&self, identifier: &'e IdentifierReference<'a>) -> Read<'e, 'a> {
        let (value, is_static) = match self.symbol_of(identifier) {
            None => {
                let value = match identifier.name.as_str() {
                    "undefined" => Value::Undefined,
                    "NaN" => Value::Number(f64::NAN),
                    "Infinity" => Value::Number(f64::INFINITY),
                    _ => Value::unknown("global"),
                };
                let is_static = value.is_static();
                (value, is_static)
            }
            Some(symbol) => {
                let value = self.symbol_value(symbol);
                let is_static = self.symbol_is_static(symbol, &value);
                (value, is_static)
            }
        };
        // A binding whose value was refused where it was made (`const m = media("…")`) reads as that
        // value, so a use of it is not a second error: a `dynamic-key`, or a runtime value.
        if is_static || matches!(&value, Value::Unknown(reason) if &**reason == crate::helpers::REPORTED) {
            return Read::Value(value);
        }
        Read::Partial(Partial { root: identifier, whole: value.clone(), reached: value, span: sp(identifier.span) })
    }

    /// A read inside a binding that is not static as a whole, of a value that is not static itself:
    /// the runtime value of the read, with what the binding depends on reported.
    fn runtime_read(&self, partial: Partial<'_, 'a>) -> Value {
        let Partial { root, whole, span, .. } = partial;
        let name = root.name.as_str();
        let at = sp(root.span);
        if let Some(import) = whole.unresolved_import() {
            self.report_unresolved(name, import, at);
        }
        if let Some(chain) = whole.import_cycle() {
            self.report_cycle(name, chain, at);
        }
        if matches!(&whole, Value::Unknown(reason) if &**reason == CYCLE) {
            self.own_reads.borrow_mut().insert(span, Arc::from(name));
        }
        if span == at {
            // A binding of a plain object (`const s = Object.fromEntries(…)`) is one as well.
            if let Value::Dynamic(dynamic) = &whole
                && let Dynamic::Open(bound) = &**dynamic
            {
                let builder = self.plain_objects.borrow().get(bound).cloned();
                if let Some(builder) = builder {
                    self.plain_objects.borrow_mut().insert(span, builder);
                }
            }
            // So is a binding of an object with a key or spread decided at runtime, or of such a binding.
            if let Some(reason) = self.runtime_reason(&whole) {
                self.runtime_objects.borrow_mut().insert(span, reason);
            }
        }
        Value::Dynamic(Arc::new(Dynamic::Open(span)))
    }

    /// The binding `value`, itself or as an entry, reads in the call that defines it: `font.sans` inside
    /// `font`'s own `defineTokens`.
    pub(crate) fn read_in_own_call(&self, value: &Value) -> Option<Arc<str>> {
        match value {
            Value::Dynamic(dynamic) => match &**dynamic {
                Dynamic::Open(span) => self.own_reads.borrow().get(span).cloned(),
                _ => None,
            },
            Value::Object(entries) => entries.iter().find_map(|(_, value)| self.read_in_own_call(value)),
            _ => None,
        }
    }

    /// The reason of an object literal with a key or a spread decided at runtime, written here.
    fn runtime_part(&self, kind: &'static str, span: (u32, u32), why: Option<&str>) -> Arc<str> {
        RuntimePart { kind, span, file: self.ctx.file, origin: None, why }.reason()
    }

    /// Why an object spread into a style is known only at runtime, when a call of a project function
    /// that did not fold makes it so, or one member of a binding does: a help line naming the
    /// member and where folding stopped.
    fn why_runtime(&self, spread: &Expression<'a>) -> Option<String> {
        let mut value = match self.quietly(|| self.read(spread)) {
            Read::Value(value) => value,
            Read::Partial(partial) => partial.reached,
        };
        let mut path = String::new();
        while let Value::Object(entries) = &value
            && let Some((key, member)) = entries.iter().find(|(_, member)| !member.is_static())
        {
            path.push_str(&match key.as_str() {
                Some(name) if is_identifier_name(name) => format!(".{name}"),
                Some(name) => format!("[{name:?}]"),
                None => "[…]".to_owned(),
            });
            value = member.clone();
        }
        let stopped = match &value {
            Value::Dynamic(dynamic) => match &**dynamic {
                Dynamic::Open(span) => self.unfolded.borrow().get(span).map(|call| {
                    let (at, file) = self.stop(&call.stop);
                    (self.excerpt(call.callee), self.located(&at, &file))
                }),
                _ => None,
            },
            Value::Unknown(reason) => match reason.splitn(4, '\n').collect::<Vec<_>>()[..] {
                [NOT_STATIC, callee, at, file] => Some((callee.to_owned(), self.located(at, file))),
                _ => None,
            },
            _ => None,
        }
        .map(|(callee, at)| format!("the compiler stops folding `{callee}()` at {at}"));
        if path.is_empty() {
            return stopped;
        }
        let member = format!("`{}{path}` is known only at runtime", self.excerpt(sp(spread.span())));
        Some(stopped.map_or_else(|| member.clone(), |stopped| format!("{member}: {stopped}")))
    }

    /// Where folding a call stopped, and in which module.
    fn stop(&self, stop: &Stop) -> (String, String) {
        let here = |at: &str| (at.to_owned(), self.ctx.file.to_owned());
        let function = |reason: &str| {
            let (at, file) = function_stop(reason).unwrap_or_default();
            (at.to_owned(), file.to_owned())
        };
        match stop {
            Stop::Function(reason) => function(reason),
            Stop::Given(reason) => {
                let (at, file) = function(reason);
                (format!("a function it is given ({at})"), file)
            }
            Stop::Argument => here("an argument known only at runtime"),
            Stop::Applied(at) => here(at),
        }
    }

    /// `at`, with the module it is in when that is not this one.
    fn located(&self, at: &str, file: &str) -> String {
        if file == self.ctx.file { at.to_owned() } else { format!("{at}, in {file}") }
    }

    /// The source at `span` on one line, cut where it is long.
    fn excerpt(&self, span: (u32, u32)) -> String {
        const LONGEST: usize = 48;
        let source = &self.parsed.source[span.0 as usize..span.1 as usize];
        let line = source.lines().next().unwrap_or_default();
        let shown: String = line.chars().take(LONGEST).collect();
        if shown.len() == source.len() { shown } else { format!("{}…", shown.trim_end()) }
    }

    /// Converts a value of this module into one another module may hold: spans are meaningless
    /// outside their module, so every dynamic part becomes unknown, a call of a project function that
    /// did not fold with where it stopped.
    pub fn portable(&self, value: &Value) -> Value {
        match value {
            Value::Dynamic(dynamic) => {
                if let Dynamic::Open(span) = &**dynamic
                    && let Some(call) = self.unfolded.borrow().get(span)
                {
                    let (at, file) = self.stop(&call.stop);
                    return Value::unknown(format!("{NOT_STATIC}\n{}\n{at}\n{file}", self.excerpt(call.callee)));
                }
                Value::unknown(NOT_STATIC)
            }
            Value::Array(items) => Value::Array(Arc::new(items.iter().map(|item| self.portable(item)).collect())),
            Value::Object(entries) => Value::Object(Arc::new(
                entries.iter().map(|(key, value)| (key.clone(), self.portable(value))).collect(),
            )),
            other => other.clone(),
        }
    }

    /// Why a value is such an object, or a read of a binding of one.
    pub(crate) fn runtime_reason(&self, value: &Value) -> Option<Arc<str>> {
        match value {
            Value::Unknown(reason) if RuntimePart::read(reason).is_some() => Some(reason.clone()),
            Value::Dynamic(dynamic) => match &**dynamic {
                Dynamic::Open(open) => self.runtime_objects.borrow().get(open).cloned(),
                _ => None,
            },
            _ => None,
        }
    }

    /// Reports an unresolved import once per module: every value that depends on it compiles as a
    /// runtime value, which is rarely what the author meant.
    fn report_unresolved(&self, name: &str, import: &str, span: (u32, u32)) {
        if self.hold(Code::UnresolvedImport, name, import, span) {
            return;
        }
        let reported = self
            .diagnostics
            .borrow()
            .iter()
            .any(|existing| existing.code == Code::UnresolvedImport && existing.message.contains(import));
        if !reported {
            self.report(
                Code::UnresolvedImport,
                span,
                format!("`{name}` depends on {import}, which cannot be resolved, so it compiles as a runtime value"),
                Some("install the project's dependencies, or check the specifier and the tsconfig paths"),
            );
        }
    }

    /// Reports a value cut short by an import cycle once per module and cycle: the module that
    /// closes it reads the other half before it is evaluated, so the value compiles as a runtime
    /// value whatever it holds.
    fn report_cycle(&self, name: &str, chain: &str, span: (u32, u32)) {
        if self.hold(Code::ImportCycle, name, chain, span) {
            return;
        }
        let reported = self
            .diagnostics
            .borrow()
            .iter()
            .any(|existing| existing.code == Code::ImportCycle && existing.message.contains(chain));
        if !reported {
            self.report(
                Code::ImportCycle,
                span,
                format!("`{name}` reads a value through an import cycle, {chain}, so it compiles as a runtime value"),
                Some("move what both modules need into a module of its own, which neither of them imports back"),
            );
        }
    }

    /// Reports a name read from the module `specifier` names that is `undefined` because two of its
    /// `export *` sources bring it with different values: ECMAScript leaves such a name out, but the
    /// author wrote it meaning one of them, and the entry that reads it is dropped. Whether the name
    /// is ambiguous, so reported or held back.
    fn report_ambiguous(&self, specifier: &str, name: &str, span: (u32, u32)) -> bool {
        let Some(ambiguous) = self.host.ambiguous(self.ctx.path, specifier, name) else { return false };
        let ([first, second], [one, other]) = (&ambiguous.sources, &ambiguous.specifiers);
        let message = format!(
            "`{name}` is undefined: {} re-exports it with `export *` from both {first} and {second}, which export \
             different values, so it exports neither",
            ambiguous.module
        );
        let help = format!(
            "re-export the one meant by name in {}: `export {{ {name} }} from \"{one}\"` or `from \"{other}\"`",
            ambiguous.module
        );
        self.report_ambiguity(&message, &help, span);
        true
    }

    /// Reports an `ambiguous-export`, or holds it back in a quiet evaluation.
    fn report_ambiguity(&self, message: &str, help: &str, span: (u32, u32)) {
        if !self.hold(Code::AmbiguousExport, message, help, span) {
            self.report(Code::AmbiguousExport, span, message, Some(help));
        }
    }

    /// The value a module-scope or local binding holds, or unknown.
    pub(crate) fn symbol_value(&self, symbol: SymbolId) -> Value {
        let slot = self.symbols.borrow().get(&symbol).cloned();
        if let Some(slot) = slot {
            self.replay_held(Memo::Symbol(symbol));
            return slot.unwrap_or_else(|| Value::unknown(CYCLE));
        }
        self.symbols.borrow_mut().insert(symbol, None);
        let start = self.held.borrow().len();
        let value = self.compute_symbol(symbol);
        self.keep_held(Memo::Symbol(symbol), start);
        self.symbols.borrow_mut().insert(symbol, Some(value.clone()));
        value
    }

    /// `value.is_static()` for the value of `symbol`, remembered once the value is final (a binding
    /// read while it is evaluated is a placeholder).
    fn symbol_is_static(&self, symbol: SymbolId, value: &Value) -> bool {
        if let Some(known) = self.statics.borrow().get(&symbol) {
            return *known;
        }
        let is_static = value.is_static();
        if matches!(self.symbols.borrow().get(&symbol), Some(Some(_))) {
            self.statics.borrow_mut().insert(symbol, is_static);
        }
        is_static
    }

    fn compute_symbol(&self, symbol: SymbolId) -> Value {
        let semantic = &self.parsed.semantic;
        let scoping = semantic.scoping();
        let declaration = scoping.symbol_declaration(symbol);
        match semantic.nodes().kind(declaration) {
            AstKind::VariableDeclarator(declarator) => {
                if scoping.symbol_is_mutated(symbol) {
                    return Value::unknown("reassigned");
                }
                let value = match declarator.init.as_ref().map(|init| self.read(init)) {
                    None => Value::Undefined,
                    Some(Read::Value(value)) => value,
                    // A pattern that takes a static member of a binding that is not static as a whole
                    // holds that member, as a member read of it is (`const { title } = styles`).
                    Some(Read::Partial(partial)) => {
                        let member = self.destructure(&declarator.id, partial.reached.clone(), symbol);
                        if let Some(member) = member.filter(Value::is_static) {
                            return member;
                        }
                        self.runtime_read(partial)
                    }
                };
                self.destructure(&declarator.id, value, symbol).unwrap_or_else(|| Value::unknown("pattern"))
            }
            AstKind::ImportSpecifier(specifier) if specifier.import_kind.is_type() => Value::unknown(TYPE_ONLY),
            AstKind::ImportSpecifier(specifier) => {
                self.import(declaration, ImportName::Named(export_name(&specifier.imported)))
            }
            AstKind::ImportDefaultSpecifier(_) => self.import(declaration, ImportName::Default),
            AstKind::ImportNamespaceSpecifier(_) => self.import(declaration, ImportName::Namespace),
            AstKind::Function(function) => self.lower_declared_function(function),
            AstKind::TSEnumDeclaration(declaration) => self.enumeration(declaration),
            _ => Value::unknown("not a constant"),
        }
    }

    /// A TypeScript `enum` whose members have literal (or omitted numeric) initializers.
    fn enumeration(&self, declaration: &oxc_ast::ast::TSEnumDeclaration<'a>) -> Value {
        let mut entries = Vec::new();
        let mut next = 0.0;
        for member in &declaration.body.members {
            // A member named with a lone surrogate counts for the numbering but cannot be read.
            let name = match &member.id {
                oxc_ast::ast::TSEnumMemberName::Identifier(identifier) => Some(identifier.name.as_str()),
                oxc_ast::ast::TSEnumMemberName::String(literal)
                | oxc_ast::ast::TSEnumMemberName::ComputedString(literal) => literal.value.as_str(),
                oxc_ast::ast::TSEnumMemberName::ComputedTemplateString(_) => return Value::unknown("enum"),
            };
            let value = match &member.initializer {
                None => Value::Number(next),
                Some(initializer) => match self.eval(initializer) {
                    value @ (Value::Str(_) | Value::Number(_)) => value,
                    _ => return Value::unknown("enum"),
                },
            };
            if let Value::Number(number) = value {
                next = number + 1.0;
            }
            if let Some(name) = name {
                entries.push((Key::Str(Arc::from(name)), value));
            }
        }
        Value::Object(Arc::new(entries))
    }

    fn destructure(&self, pattern: &BindingPattern<'a>, value: Value, symbol: SymbolId) -> Option<Value> {
        match pattern {
            BindingPattern::BindingIdentifier(identifier) => {
                (identifier.symbol_id.get() == Some(symbol)).then_some(value)
            }
            BindingPattern::AssignmentPattern(assignment) => {
                let value = if value == Value::Undefined { self.eval(&assignment.right) } else { value };
                self.destructure(&assignment.left, value, symbol)
            }
            BindingPattern::ObjectPattern(object) => object.properties.iter().find_map(|property| {
                let inner = match (&property.key, &value) {
                    (PropertyKey::StaticIdentifier(name), Value::Object(_)) => {
                        value.get(name.name.as_str()).cloned().unwrap_or(Value::Undefined)
                    }
                    _ => Value::unknown("pattern"),
                };
                self.destructure(&property.value, inner, symbol)
            }),
            BindingPattern::ArrayPattern(array) => array.elements.iter().enumerate().find_map(|(index, element)| {
                let inner = match &value {
                    Value::Array(items) => items.get(index).cloned().unwrap_or(Value::Undefined),
                    _ => Value::unknown("pattern"),
                };
                element.as_binding_pattern().and_then(|element| self.destructure(element, inner, symbol))
            }),
        }
    }

    fn import(&self, declaration: oxc_semantic::NodeId, name: ImportName) -> Value {
        // A specifier's parent is always its import declaration.
        let parent = self.parsed.semantic.nodes().parent_kind(declaration);
        if parent.as_import_declaration().is_some_and(|import| import.import_kind.is_type()) {
            return Value::unknown(TYPE_ONLY);
        }
        let Some(source) = parent.as_import_declaration().map_or(Some(""), |import| import.source.value.as_str())
        else {
            return Value::unknown(LONE_SURROGATE);
        };
        if source == "@kirana-style/core" {
            return match name {
                ImportName::Named(name) => {
                    Api::from_export(&name).map_or_else(|| Value::unknown("not a Kirana API"), Value::Api)
                }
                ImportName::Namespace => Value::Object(Arc::new(
                    ALL_APIS.iter().map(|api| (Key::Str(Arc::from(api.export())), Value::Api(*api))).collect(),
                )),
                ImportName::Default => Value::unknown("@kirana-style/core has no default export"),
            };
        }
        let value = self.host.import(self.ctx.path, source, &name);
        if let ImportName::Named(name) = &name
            && value == Value::Undefined
        {
            self.report_ambiguous(source, name, sp(self.parsed.semantic.nodes().kind(declaration).span()));
        }
        value
    }

    /// [`Evaluator::member`] of `object`, the value of `expression`. A namespace import has no member
    /// for a name two `export *` sources of its module bring with different values: reported, as
    /// that and not as a key the namespace lacks.
    fn member_of(&self, expression: &Expression<'a>, object: &Value, key: &str, span: (u32, u32)) -> Value {
        let value = self.member(object, key, span);
        if matches!(value, Value::Undefined)
            && let Some(specifier) = self.namespace_import(expression)
            && self.report_ambiguous(specifier, key, span)
        {
            self.missed.take();
        }
        value
    }

    /// The specifier of the module `expression` names, when it is a namespace import's binding
    /// (`import * as ns`). `@kirana-style/core`'s is the evaluator's own: no module holds it.
    fn namespace_import(&self, expression: &Expression<'a>) -> Option<&'a str> {
        let Expression::Identifier(identifier) = expression.without_parentheses() else { return None };
        let semantic = &self.parsed.semantic;
        let namespace = self.symbol_of(identifier).is_some_and(|symbol| {
            matches!(
                semantic.nodes().kind(semantic.scoping().symbol_declaration(symbol)),
                AstKind::ImportNamespaceSpecifier(_)
            )
        });
        if !namespace {
            return None;
        }
        self.import_source(identifier).filter(|source| *source != "@kirana-style/core")
    }

    fn member(&self, object: &Value, key: &str, span: (u32, u32)) -> Value {
        match object {
            Value::Object(entries) => match ops::property(entries, key) {
                Some(value) => value.clone(),
                None if token_group(entries) => {
                    let help = crate::api::nearest_key(object, key);
                    self.report(
                        Code::UnknownToken,
                        span,
                        format!("the token group has no token {key:?}"),
                        help.as_deref(),
                    );
                    Value::Undefined
                }
                // Noted, not reported: a lookup may lack the key on purpose. A style that skips an
                // entry because this read was its value reports it (`missing-key`).
                None => self.miss(object, key, span),
            },
            Value::Array(items) => match key {
                "length" => Value::Number(items.len() as f64),
                // Only an index's canonical text names an element: `list["01"]` is no element.
                _ => match ops::array_index(key) {
                    Some(index) => items.get(index).cloned().unwrap_or_else(|| self.miss(object, key, span)),
                    None => Value::Undefined,
                },
            },
            Value::Str(text) if key == "length" => Value::Number(text.encode_utf16().count() as f64),
            Value::Relation(relation) => match key {
                "anchor" => Value::Handle(Arc::new(kirana_ir::Handle {
                    markers: vec![relation.marker.clone()],
                    ..kirana_ir::Handle::default()
                })),
                "name" => Value::str(&relation.name),
                "within" => {
                    Value::Method(Arc::new(Method::RelationRead(relation.clone(), kirana_ir::RelationKind::Within)))
                }
                "parent" => {
                    Value::Method(Arc::new(Method::RelationRead(relation.clone(), kirana_ir::RelationKind::Parent)))
                }
                "after" => {
                    Value::Method(Arc::new(Method::RelationRead(relation.clone(), kirana_ir::RelationKind::After)))
                }
                "before" => {
                    Value::Method(Arc::new(Method::RelationRead(relation.clone(), kirana_ir::RelationKind::Before)))
                }
                "nearest" => Value::Method(Arc::new(Method::Nearest(relation.clone()))),
                _ => self.miss(object, key, span),
            },
            Value::Api(Api::Select) => match key {
                "descendant" => Value::Method(Arc::new(Method::Select { child: false })),
                "child" => Value::Method(Arc::new(Method::Select { child: true })),
                _ => Value::Undefined,
            },
            Value::Api(Api::Mode) => self.mode(key).unwrap_or_else(|| self.miss(object, key, span)),
            _ => Value::Dynamic(Arc::new(Dynamic::Open(span))),
        }
    }

    /// `undefined`, for a read of `key` that found nothing on `object`, noted as [`Missed`].
    fn miss(&self, object: &Value, key: &str, span: (u32, u32)) -> Value {
        self.missed.replace(Some(Missed { span, object: object.clone(), key: key.into() }));
        Value::Undefined
    }

    fn call(&self, call: &oxc_ast::ast::CallExpression<'a>) -> Value {
        let span = sp(call.span);
        let memoized = self.calls.borrow().get(&span).cloned();
        if let Some(value) = memoized {
            self.replay_held(Memo::Call(span));
            return value;
        }
        let start = self.held.borrow().len();
        // A function known not to fold is read as a runtime value; what it is says where it stopped.
        let (callee, reached) = match self.read(&call.callee) {
            Read::Value(value) => (value, None),
            Read::Partial(partial) => {
                let reached = partial.reached.clone();
                (self.runtime_read(partial), Some(reached))
            }
        };
        let value = match &callee {
            Value::Api(api) => self.api_call(*api, call),
            Value::Method(method) => self.method_call(method, call),
            Value::Recipe(recipe) => self.recipe_call(recipe, call),
            Value::Function(descriptor) => {
                let mut runtime = None;
                let mut arguments = Vec::with_capacity(call.arguments.len());
                for argument in &call.arguments {
                    match argument.as_expression().map(|argument| self.eval(argument)) {
                        Some(value) if value.is_static() => arguments.push(value),
                        Some(Value::Unknown(reason)) if function_stop(&reason).is_some() => {
                            runtime = Some(Stop::Given(reason));
                            break;
                        }
                        _ => {
                            runtime = Some(Stop::Argument);
                            break;
                        }
                    }
                }
                self.stopped.take();
                let applied = if runtime.is_some() { None } else { apply(descriptor, &arguments, self, span) };
                applied.unwrap_or_else(|| {
                    let stop = runtime.unwrap_or_else(|| Stop::Applied(self.stopped_at(descriptor, &arguments, span)));
                    // A helper whose result is an object literal builds a plain object.
                    self.stopped_call(call, stop, matches!(*descriptor.body, Expr::Object(_)))
                })
            }
            _ if let Some(builtin) = self.global_function(&call.callee) => self.global_call(builtin, call),
            _ => {
                if let Some(name) = self.plain_object_builder(&call.callee) {
                    self.plain_objects
                        .borrow_mut()
                        .insert(span, PlainObject { builder: Arc::from(name), stopped_at: None });
                }
                match reached.as_ref().unwrap_or(&callee) {
                    Value::Unknown(reason) if function_stop(reason).is_some() => {
                        // Only a function called by its name is known here never to give a handle.
                        let object = reason.starts_with(OBJECT_FUNCTION)
                            && matches!(call.callee.without_parentheses(), Expression::Identifier(_));
                        self.stopped_call(call, Stop::Function(reason.clone()), object)
                    }
                    _ => Value::Dynamic(Arc::new(Dynamic::Open(span))),
                }
            }
        };
        self.keep_held(Memo::Call(span), start);
        self.calls.borrow_mut().insert(span, value.clone());
        value
    }

    /// What a function given to a compiled call ([`function_of`]) returns for `given`, or where running
    /// it stops.
    pub(crate) fn applied_to(
        &self,
        function: Result<&Descriptor, &str>,
        given: &Value,
        span: (u32, u32),
    ) -> Result<Value, String> {
        let descriptor = function.map_err(|reason| {
            // One that is `async` or a generator has no place it stops at.
            function_stop(reason).map_or_else(|| "its signature".to_owned(), |(at, file)| self.located(at, file))
        })?;
        // One that does not read what it is given may leave the parameter out.
        let arguments = &std::slice::from_ref(given)[..descriptor.params.min(1)];
        self.stopped.take();
        apply(descriptor, arguments, self, span).ok_or_else(|| self.stopped_at(descriptor, arguments, span))
    }

    /// The value of `call`, of a project function that did not fold: a runtime value, recorded with
    /// where folding stopped, and as a plain object when the function only ever builds one.
    fn stopped_call(&self, call: &oxc_ast::ast::CallExpression<'a>, stop: Stop, object: bool) -> Value {
        let (span, callee) = (sp(call.span), sp(call.callee.span()));
        if object {
            let builder = format!("{}()", &self.parsed.source[callee.0 as usize..callee.1 as usize]);
            let (at, file) = self.stop(&stop);
            let stopped_at = Some(Arc::from(self.located(&at, &file)));
            self.plain_objects.borrow_mut().insert(span, PlainObject { builder: Arc::from(builder), stopped_at });
        }
        self.unfolded.borrow_mut().insert(span, Unfolded { callee, stop });
        Value::Dynamic(Arc::new(Dynamic::Open(span)))
    }

    /// Where a helper stopped folding at a call with static arguments: an argument too many, a
    /// default, or the first property of the object it returns whose value does not fold, with the
    /// member it could not read there.
    fn stopped_at(&self, descriptor: &Descriptor, arguments: &[Value], span: (u32, u32)) -> String {
        if arguments.len() > descriptor.params {
            return "an argument it has no parameter for".to_owned();
        }
        // Each part on its own, with the same defaults: a default that does not fold stops them all.
        let stops = |body: &Expr| {
            self.stopped.take();
            let part = Descriptor { body: Arc::new(body.clone()), ..descriptor.clone() };
            apply(&part, arguments, self, span).is_none().then(|| self.stopped.take())
        };
        let at = |what: String, part: Option<Arc<str>>| match part {
            Some(part) => format!("{part} in {what}"),
            None => what,
        };
        let whole = self.stopped.take();
        if let Some(member) = stops(&Expr::Value(Value::Undefined)) {
            return at("a parameter's default".to_owned(), member);
        }
        let properties = match &*descriptor.body {
            Expr::Object(properties) => properties.as_slice(),
            _ => &[],
        };
        for (key, value) in properties {
            if let ExprKey::Static(name) = key
                && let Some(member) = stops(value)
            {
                return at(format!("the value of `{name}`"), member);
            }
        }
        at("its result".to_owned(), whole)
    }

    /// The name of a global that only ever builds a plain object (`Object.fromEntries`,
    /// `Object.assign`, `Object.create`, `JSON.parse`, `structuredClone`), when `callee` is one and no
    /// binding of the module shadows it.
    fn plain_object_builder(&self, callee: &Expression<'a>) -> Option<&'static str> {
        match callee.without_parentheses() {
            Expression::StaticMemberExpression(member) => {
                let Expression::Identifier(object) = &member.object else { return None };
                if self.symbol_of(object).is_some() {
                    return None;
                }
                match (object.name.as_str(), member.property.name.as_str()) {
                    ("Object", "fromEntries") => Some("Object.fromEntries()"),
                    ("Object", "assign") => Some("Object.assign()"),
                    ("Object", "create") => Some("Object.create()"),
                    ("JSON", "parse") => Some("JSON.parse()"),
                    _ => None,
                }
            }
            Expression::Identifier(identifier)
                if identifier.name == "structuredClone" && self.symbol_of(identifier).is_none() =>
            {
                Some("structuredClone()")
            }
            _ => None,
        }
    }

    /// The global function `callee` names when the evaluator runs it on values known at build time
    /// (`String`, `Number`), and no binding of the module, declared or imported, shadows it.
    pub(crate) fn global_function(&self, callee: &Expression<'a>) -> Option<Builtin> {
        let Expression::Identifier(identifier) = callee.without_parentheses() else { return None };
        if self.symbol_of(identifier).is_some() {
            return None;
        }
        match identifier.name.as_str() {
            "String" => Some(Builtin::String),
            "Number" => Some(Builtin::Number),
            _ => None,
        }
    }

    /// A call of a global function, run when every argument is known at build time and each one
    /// after the first, which the function ignores, also only builds its value, so that dropping the
    /// call drops nothing it does. A spread argument, or one known only at runtime, leaves the call a
    /// runtime value.
    fn global_call(&self, builtin: Builtin, call: &oxc_ast::ast::CallExpression<'a>) -> Value {
        let open = || Value::Dynamic(Arc::new(Dynamic::Open(sp(call.span))));
        let mut values = Vec::with_capacity(call.arguments.len());
        for (index, argument) in call.arguments.iter().enumerate() {
            let Some(argument) = argument.as_expression() else { return open() };
            if index > 0 && !self.builds_only(argument) {
                return open();
            }
            let value = self.eval(argument);
            if !value.is_static() {
                return open();
            }
            values.push(value);
        }
        let Some(value) = run_builtin(builtin, &values) else { return open() };
        // `String(token)` is written as the token, as `${token}` is.
        if let (Some(Value::Token(token)), Value::Str(text)) = (values.first(), &value) {
            self.templates.borrow_mut().insert(
                Arc::as_ptr(text).cast::<u8>() as usize,
                (text.clone(), vec![WrittenValue::Token(token.clone())]),
            );
        }
        value
    }

    /// Evaluates call arguments; a spread of a static array is flattened.
    pub(crate) fn arguments(&self, call: &oxc_ast::ast::CallExpression<'a>) -> Vec<(Value, (u32, u32))> {
        let mut values = Vec::new();
        for argument in &call.arguments {
            let span = sp(argument.span());
            match argument {
                Argument::SpreadElement(spread) => match self.eval(&spread.argument) {
                    Value::Array(items) => values.extend(items.iter().map(|item| (item.clone(), span))),
                    _ => values.push((Value::Dynamic(Arc::new(Dynamic::Spread(sp(spread.argument.span())))), span)),
                },
                argument => values.push((self.eval(argument.to_expression()), span)),
            }
        }
        values
    }

    fn lower_declared_function(&self, function: &Function<'a>) -> Value {
        self.lower_function(FunctionSource::function(function))
    }

    /// A function as a descriptor the evaluator can apply. One it cannot lower is unknown, and its
    /// reason says where lowering stopped: a call of it is reported with that where a style needs its
    /// value, and where a handle is expected when it only ever builds an object, rather than
    /// merged at runtime.
    fn lower_function(&self, written: Option<FunctionSource<'_, 'a>>) -> Value {
        let Some(written) = written else { return Value::unknown(FUNCTION) };
        self.refused.take();
        let stopped = match self.descriptor(&written, &[]) {
            Ok(descriptor) => return Value::Function(Arc::new(descriptor)),
            Err(stopped) => stopped,
        };
        let statements = "its body, which is more than a single `return`";
        if written.body.is_none() && !written.objects {
            let reason = || Arc::from(format!("{FUNCTION}\n{statements}\n{}", self.ctx.file));
            return Value::Unknown(self.statements.get_or_init(reason).clone());
        }
        let refused = self.refused.take();
        let place = match (stopped, written.body) {
            (Some(place), _) => place.to_owned(),
            (None, Some(body)) => self.unlowered(body, &scope(written.params, &[]).unwrap_or_default()),
            (None, None) => statements.to_owned(),
        };
        let (at, file) = match refused {
            Some(Refused { at, file: Some(file) }) => (at, file),
            Some(Refused { at, file: None }) => (format!("`{at}` in {place}"), self.ctx.file.to_owned()),
            None => (place, self.ctx.file.to_owned()),
        };
        Value::unknown(if written.objects {
            format!("{OBJECT_FUNCTION}{at}\n{file}")
        } else {
            format!("{FUNCTION}\n{at}\n{file}")
        })
    }

    /// `written` as a descriptor, its scope the scope of the function it is written in (`outer`,
    /// empty in a module) and then its own parameters. What could not be lowered instead: a part of
    /// its signature, or its body (`None`).
    fn descriptor(
        &self,
        written: &FunctionSource<'_, 'a>,
        outer: &[Option<SymbolId>],
    ) -> Result<Descriptor, Option<&'static str>> {
        let Some(body) = written.body else { return Err(None) };
        let Some(scope) = scope(written.params, outer) else {
            return Err(Some("a parameter that is a pattern, not a name"));
        };
        if written.params.rest.is_some() {
            return Err(Some("its rest parameter"));
        }
        // A default reads the function's scope as far as it is filled: the parameters before it. A
        // later one is not lowered, as a function written in a default would read it once it is set.
        let mut defaults = Vec::new();
        for (index, param) in written.params.items.iter().enumerate() {
            if let Some(initializer) = &param.initializer {
                let filled = &scope[..outer.len() + index];
                defaults.push((index, self.lower(initializer, filled).ok_or(Some("a parameter's default"))?));
            }
        }
        let body = Arc::new(self.lower(body, &scope).ok_or(None)?);
        Ok(Descriptor { captured: Vec::new(), params: scope.len() - outer.len(), defaults, body })
    }

    /// The first property of an object literal whose value does not lower, for a report.
    fn unlowered(&self, body: &Expression<'a>, params: &[Option<SymbolId>]) -> String {
        for property in object_expression(body).into_iter().flat_map(|object| &object.properties) {
            if let ObjectPropertyKind::ObjectProperty(property) = property
                && let Some(name) = property.key.static_name()
                && self.lower(&property.value, params).is_none()
            {
                return format!("the value of `{}`", name.display());
            }
        }
        "its result".to_owned()
    }

    /// Lowers an expression of a function's body, `params` being the function's scope. The innermost
    /// part that does not lower is kept, for the reason of the function's value.
    fn lower(&self, expression: &Expression<'a>, params: &[Option<SymbolId>]) -> Option<Expr> {
        let lowered = self.lower_inner(expression, params);
        if lowered.is_none() && self.refused.borrow().is_none() {
            let refused = self.refusal(expression);
            self.refused.replace(Some(refused));
        }
        lowered
    }

    /// Why `expression` itself did not lower: its source, or, for a function of the project that does
    /// not fold, where that one stopped.
    fn refusal(&self, expression: &Expression<'a>) -> Refused {
        if let Expression::Identifier(identifier) = expression
            && let Some(Value::Unknown(reason)) = self.symbol_of(identifier).map(|symbol| self.symbol_value(symbol))
            && let Some((at, file)) = function_stop(&reason)
            && at.starts_with('`')
        {
            return Refused { at: at.to_owned(), file: Some(file.to_owned()) };
        }
        Refused { at: self.excerpt(sp(expression.span())), file: None }
    }

    fn lower_inner(&self, expression: &Expression<'a>, params: &[Option<SymbolId>]) -> Option<Expr> {
        let lower = |inner: &Expression<'a>| self.lower(inner, params).map(Box::new);
        Some(match expression {
            Expression::Identifier(identifier) => {
                match self
                    .symbol_of(identifier)
                    .and_then(|symbol| params.iter().position(|param| *param == Some(symbol)))
                {
                    Some(index) => Expr::Param(index),
                    None => Expr::Value(Some(self.identifier(identifier)).filter(Value::is_static)?),
                }
            }
            Expression::TemplateLiteral(template) => Expr::Template {
                quasis: template.quasis.iter().map(|quasi| quasi_text(quasi).map(Arc::from)).collect::<Option<_>>()?,
                expressions: template
                    .expressions
                    .iter()
                    .map(|inner| self.lower(inner, params))
                    .collect::<Option<_>>()?,
            },
            Expression::StaticMemberExpression(member) => match lower(&member.object) {
                Some(object) => {
                    Expr::Member { object, property: Box::new(Expr::Value(Value::str(member.property.name.as_str()))) }
                }
                None => {
                    self.refused.take();
                    self.bound_member(expression, params)?
                }
            },
            Expression::ComputedMemberExpression(member) => match lower(&member.object) {
                Some(object) => Expr::Member { object, property: lower(&member.expression)? },
                None => {
                    self.refused.take();
                    self.bound_member(expression, params)?
                }
            },
            Expression::BinaryExpression(binary) => Expr::Binary {
                operator: binary_op(binary.operator)?,
                left: lower(&binary.left)?,
                right: lower(&binary.right)?,
            },
            Expression::LogicalExpression(logical) => Expr::Logical {
                operator: match logical.operator {
                    LogicalOperator::And => LogicalOp::And,
                    LogicalOperator::Or => LogicalOp::Or,
                    LogicalOperator::Coalesce => LogicalOp::Coalesce,
                },
                left: lower(&logical.left)?,
                right: lower(&logical.right)?,
            },
            Expression::ConditionalExpression(conditional) => Expr::Conditional {
                test: lower(&conditional.test)?,
                consequent: lower(&conditional.consequent)?,
                alternate: lower(&conditional.alternate)?,
            },
            Expression::UnaryExpression(unary) => Expr::Unary {
                operator: match unary.operator {
                    UnaryOperator::LogicalNot => UnaryOp::Not,
                    UnaryOperator::UnaryNegation => UnaryOp::Minus,
                    UnaryOperator::UnaryPlus => UnaryOp::Plus,
                    UnaryOperator::Typeof => UnaryOp::TypeOf,
                    _ => return None,
                },
                argument: lower(&unary.argument)?,
            },
            Expression::ParenthesizedExpression(inner) => self.lower(&inner.expression, params)?,
            // What only TypeScript reads is read through, as `read` does for a value.
            Expression::TSAsExpression(inner) => self.lower(&inner.expression, params)?,
            Expression::TSSatisfiesExpression(inner) => self.lower(&inner.expression, params)?,
            Expression::TSNonNullExpression(inner) => self.lower(&inner.expression, params)?,
            Expression::TSTypeAssertion(inner) => self.lower(&inner.expression, params)?,
            Expression::ArrayExpression(array) => Expr::Array(
                array
                    .elements
                    .iter()
                    .map(|element| match element {
                        ArrayExpressionElement::SpreadElement(_) | ArrayExpressionElement::Elision(_) => None,
                        element => self.lower(element.to_expression(), params),
                    })
                    .collect::<Option<_>>()?,
            ),
            Expression::ObjectExpression(object) => Expr::Object(
                object
                    .properties
                    .iter()
                    .map(|property| match property {
                        ObjectPropertyKind::SpreadProperty(spread) => {
                            Some((ExprKey::Spread, self.lower(&spread.argument, params)?))
                        }
                        ObjectPropertyKind::MethodProperty(_) => None,
                        ObjectPropertyKind::ObjectProperty(property) => {
                            let key = match &property.key {
                                PropertyKey::StaticIdentifier(name) => {
                                    let name: Arc<str> = Arc::from(name.name.as_str());
                                    self.record_key(&name, sp(property.span), None);
                                    ExprKey::Static(name)
                                }
                                PropertyKey::StaticStringLiteral(literal) => {
                                    let name: Arc<str> = Arc::from(literal.value.as_str()?);
                                    self.record_key(&name, sp(property.span), None);
                                    ExprKey::Static(name)
                                }
                                key if key.is_computed() => ExprKey::Computed(self.lower(key.to_expression(), params)?),
                                _ => return None,
                            };
                            Some((key, self.lower(&property.value, params)?))
                        }
                    })
                    .collect::<Option<_>>()?,
            ),
            Expression::CallExpression(call) => self.lower_call(call, params)?,
            // A function written here reads this one's scope, which its value takes with it.
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) => {
                Expr::Function(Arc::new(self.descriptor(&FunctionSource::expression(expression)?, params).ok()?))
            }
            other => Expr::Value(Some(self.eval(other)).filter(Value::is_static)?),
        })
    }

    /// A member read in a function's body whose object does not lower, as the value it reads: a
    /// member of a binding that is not static as a whole is static when its own value is. Only a
    /// read of bindings with keys written out, none of them a parameter.
    fn bound_member(&self, expression: &Expression<'a>, params: &[Option<SymbolId>]) -> Option<Expr> {
        let mut roots = Vec::new();
        if !written_out(expression, &mut roots)
            || roots.iter().any(|root| self.symbol_of(root).is_some_and(|symbol| params.contains(&Some(symbol))))
        {
            return None;
        }
        Some(Expr::Value(Some(self.eval(expression)).filter(Value::is_static)?))
    }

    /// A call in a function's body: `Object.entries(…)` and its kin, `array.map(callback)`, or a
    /// call of another function.
    fn lower_call(&self, call: &oxc_ast::ast::CallExpression<'a>, params: &[Option<SymbolId>]) -> Option<Expr> {
        let arguments: Vec<&Expression<'a>> = call
            .arguments
            .iter()
            .map(|argument| match argument {
                Argument::SpreadElement(_) => None,
                argument => Some(argument.to_expression()),
            })
            .collect::<Option<_>>()?;
        let lowered = |arguments: Vec<&Expression<'a>>| {
            arguments.into_iter().map(|argument| self.lower(argument, params)).collect::<Option<Vec<_>>>()
        };
        // Every argument of a global function is lowered, so none acts, and run, so none is unknown:
        // the ones after the first, which the function ignores, as well.
        if let Some(builtin) = self.global_function(&call.callee) {
            return Some(Expr::Builtin { builtin, arguments: lowered(arguments)? });
        }
        if let Expression::StaticMemberExpression(member) = call.callee.without_parentheses()
            && let [argument] = arguments.as_slice()
        {
            if let Some(builtin) = self.builtin(&member.object, member.property.name.as_str()) {
                return Some(Expr::Builtin { builtin, arguments: vec![self.lower(argument, params)?] });
            }
            if member.property.name == "map" {
                return self.lower_map(&member.object, argument, params);
            }
        }
        Some(Expr::Call { callee: Box::new(self.lower(&call.callee, params)?), arguments: lowered(arguments)? })
    }

    /// `Object.<name>` as a builtin, when `object` is the global `Object` no binding shadows.
    fn builtin(&self, object: &Expression<'a>, name: &str) -> Option<Builtin> {
        let Expression::Identifier(object) = object else { return None };
        if object.name != "Object" || self.symbol_of(object).is_some() {
            return None;
        }
        Some(match name {
            "entries" => Builtin::ObjectEntries,
            "keys" => Builtin::ObjectKeys,
            "values" => Builtin::ObjectValues,
            "fromEntries" => Builtin::ObjectFromEntries,
            _ => return None,
        })
    }

    /// `array.map(callback)`, the callback an arrow or function expression whose parameters are the
    /// item (a name, or an array pattern of names) and the index. Its parameters are appended to the
    /// enclosing function's, so its body reads both.
    fn lower_map(
        &self,
        array: &Expression<'a>,
        callback: &Expression<'a>,
        params: &[Option<SymbolId>],
    ) -> Option<Expr> {
        let FunctionSource { params: formal, body, .. } = FunctionSource::expression(callback.without_parentheses())?;
        let body = body?;
        if formal.rest.is_some()
            || formal.items.len() > 2
            || formal.items.iter().any(|param| param.initializer.is_some())
        {
            return None;
        }
        let mut scope = params.to_vec();
        let mut slots = Vec::new();
        for (position, param) in formal.items.iter().enumerate() {
            match (&param.pattern, position) {
                (BindingPattern::BindingIdentifier(identifier), 0) => {
                    scope.push(identifier.symbol_id.get());
                    slots.push(Slot::Item);
                }
                (BindingPattern::BindingIdentifier(identifier), _) => {
                    scope.push(identifier.symbol_id.get());
                    slots.push(Slot::Index);
                }
                (BindingPattern::ArrayPattern(pattern), 0) if pattern.rest.is_none() => {
                    for (index, element) in pattern.elements.iter().enumerate() {
                        match element {
                            ArrayPatternElement::Elision(_) => {}
                            ArrayPatternElement::BindingIdentifier(identifier) => {
                                scope.push(identifier.symbol_id.get());
                                slots.push(Slot::ItemAt(index));
                            }
                            _ => return None,
                        }
                    }
                }
                _ => return None,
            }
        }
        Some(Expr::Map {
            array: Box::new(self.lower(array, params)?),
            slots,
            body: Box::new(self.lower(body, &scope)?),
        })
    }

    /// Names every export of the module, in source order.
    pub fn export_names(&self) -> Vec<String> {
        let mut names = Vec::new();
        for statement in &self.parsed.program.body {
            match statement {
                Statement::ExportDeclaration(export) => match &export.declaration {
                    oxc_ast::ast::Declaration::VariableDeclaration(declaration) => {
                        for declarator in &declaration.declarations {
                            names.extend(declarator.id.get_binding_identifiers().iter().map(|id| id.name.to_string()));
                        }
                    }
                    oxc_ast::ast::Declaration::FunctionDeclaration(function) => {
                        names.extend(function.id.as_ref().map(|id| id.name.to_string()));
                    }
                    _ => {}
                },
                Statement::ExportNamedDeclaration(export) if !export.export_kind.is_type() => names.extend(
                    export
                        .specifiers
                        .iter()
                        .filter(|specifier| !specifier.export_kind.is_type())
                        .map(|specifier| export_name(&specifier.exported)),
                ),
                // `export type { … } from` names types: evaluating them would import the module for
                // nothing, and close a cycle the runtime never has.
                Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => names.extend(
                    export
                        .specifiers
                        .iter()
                        .filter(|specifier| !specifier.export_kind.is_type())
                        .map(|specifier| export_name(&specifier.exported)),
                ),
                Statement::ExportDefaultDeclaration(_) => names.push("default".to_owned()),
                // `export type * as ns from` names a namespace of types, which the runtime never loads.
                Statement::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                    names.extend(export.exported.as_ref().map(export_name));
                }
                _ => {}
            }
        }
        names
    }

    /// The value of one export; `export *` re-exports are followed through the host.
    pub fn export(&self, name: &str) -> Value {
        let scoping = self.parsed.semantic.scoping();
        let found = |statement: &Statement<'a>| -> Option<Value> {
            match statement {
                Statement::ExportDeclaration(export) => match &export.declaration {
                    oxc_ast::ast::Declaration::VariableDeclaration(declaration) => declaration
                        .declarations
                        .iter()
                        .flat_map(|declarator| declarator.id.get_binding_identifiers())
                        .find_map(|identifier| {
                            (identifier.name.as_str() == name).then(|| {
                                identifier.symbol_id.get().map_or(Value::Undefined, |symbol| self.symbol_value(symbol))
                            })
                        }),
                    oxc_ast::ast::Declaration::FunctionDeclaration(function) => function
                        .id
                        .as_ref()
                        .is_some_and(|id| id.name.as_str() == name)
                        .then(|| self.lower_declared_function(function)),
                    _ => None,
                },
                Statement::ExportNamedDeclaration(export) => export.specifiers.iter().find_map(|specifier| {
                    (export_name(&specifier.exported) == name).then(|| {
                        let local = export_name(&specifier.local);
                        scoping
                            .get_root_binding(local.as_str().into())
                            .map_or(Value::Undefined, |symbol| self.symbol_value(symbol))
                    })
                }),
                Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                    export.specifiers.iter().find_map(|specifier| {
                        (!specifier.export_kind.is_type() && export_name(&specifier.exported) == name).then(|| {
                            let local = export_name(&specifier.local);
                            let import =
                                if local == "default" { ImportName::Default } else { ImportName::Named(local) };
                            self.import_from(&export.source, &import)
                        })
                    })
                }
                Statement::ExportDefaultDeclaration(export) if name == "default" => Some(match &export.declaration {
                    oxc_ast::ast::ExportDefaultDeclarationKind::FunctionDeclaration(function) => {
                        self.lower_declared_function(function)
                    }
                    declaration => declaration.as_expression().map_or_else(
                        || Value::unknown("default export"),
                        |expression| self.portable(&self.exported(expression)),
                    ),
                }),
                Statement::ExportAllDeclaration(export) => export
                    .exported
                    .as_ref()
                    .is_some_and(|exported| export_name(exported) == name)
                    .then(|| self.import_from(&export.source, &ImportName::Namespace)),
                _ => None,
            }
        };
        self.parsed.program.body.iter().find_map(found).unwrap_or(Value::Undefined)
    }

    /// The value `export default` gives: a binding that is not static as a whole is exported as it
    /// is, as `export const` exports it, and the importer's copy keeps only what is static in it
    /// ([`Evaluator::portable`]).
    fn exported(&self, expression: &Expression<'a>) -> Value {
        match self.read(expression) {
            Read::Value(value) => value,
            Read::Partial(partial) => {
                let reached = partial.reached.clone();
                self.runtime_read(partial);
                reached
            }
        }
    }

    /// What a re-export names from its module; unknown when the specifier holds a lone surrogate.
    fn import_from(&self, source: &StringLiteral<'_>, name: &ImportName) -> Value {
        source.value.as_str().map_or_else(
            || Value::unknown(LONE_SURROGATE),
            |specifier| self.host.import(self.ctx.path, specifier, name),
        )
    }

    /// The sources of `export * from "…"` re-exports, searched for names the module does not
    /// declare itself. `export type * from` brings only types: its module is never followed.
    pub fn star_exports(&self) -> Vec<String> {
        self.parsed
            .program
            .body
            .iter()
            .filter_map(|statement| match statement {
                Statement::ExportAllDeclaration(export)
                    if export.exported.is_none() && !export.export_kind.is_type() =>
                {
                    export.source.value.as_str().map(str::to_owned)
                }
                _ => None,
            })
            .collect()
    }
}

const ALL_APIS: [Api; 19] = [
    Api::Css,
    Api::Cx,
    Api::Props,
    Api::Recipe,
    Api::Relation,
    Api::Select,
    Api::Keyframes,
    Api::DefineTokens,
    Api::DefineTheme,
    Api::Mode,
    Api::Media,
    Api::Container,
    Api::Supports,
    Api::FirstThatWorks,
    Api::Fallback,
    Api::PositionTry,
    Api::ViewTransition,
    Api::CounterStyle,
    Api::Own,
];

/// A function's scope: `outer`, the scope of the function it is written in, then its parameters.
/// None when one is a pattern.
fn scope(params: &FormalParameters<'_>, outer: &[Option<SymbolId>]) -> Option<Vec<Option<SymbolId>>> {
    let own = params.items.iter().map(|param| match &param.pattern {
        BindingPattern::BindingIdentifier(identifier) => Some(identifier.symbol_id.get()),
        _ => None,
    });
    outer.iter().copied().map(Some).chain(own).collect()
}

fn single_return<'a, 'b>(body: &'b FunctionBody<'a>) -> Option<&'b Expression<'a>> {
    match body.statements.as_slice() {
        [Statement::ReturnStatement(statement)] => statement.argument.as_ref(),
        _ => None,
    }
}

/// The object literal an expression is, through parentheses and type assertions.
fn object_expression<'a, 'b>(expression: &'b Expression<'a>) -> Option<&'b ObjectExpression<'a>> {
    match expression {
        Expression::ObjectExpression(object) => Some(object),
        Expression::ParenthesizedExpression(inner) => object_expression(&inner.expression),
        Expression::TSAsExpression(inner) => object_expression(&inner.expression),
        Expression::TSSatisfiesExpression(inner) => object_expression(&inner.expression),
        Expression::TSNonNullExpression(inner) => object_expression(&inner.expression),
        Expression::TSTypeAssertion(inner) => object_expression(&inner.expression),
        _ => None,
    }
}

/// Whether a function body returns, and every `return` outside the functions nested in it hands
/// back an object literal: such a function only ever builds a plain object, never a handle.
fn returns_objects(body: &FunctionBody<'_>) -> bool {
    #[derive(Default)]
    struct Returns {
        objects: bool,
        other: bool,
    }
    impl<'a> Visit<'a> for Returns {
        fn visit_return_statement(&mut self, statement: &ReturnStatement<'a>) {
            match statement.argument.as_ref().and_then(object_expression) {
                Some(_) => self.objects = true,
                None => self.other = true,
            }
        }
        fn visit_function(&mut self, _: &Function<'a>, _: ScopeFlags) {}
        fn visit_arrow_function_expression(&mut self, _: &ArrowFunctionExpression<'a>) {}
    }
    let mut returns = Returns::default();
    returns.visit_function_body(body);
    returns.objects && !returns.other
}

pub(crate) fn export_name(name: &ModuleExportName<'_>) -> String {
    match name {
        ModuleExportName::IdentifierName(name) => name.name.to_string(),
        ModuleExportName::IdentifierReference(name) => name.name.to_string(),
        // A name with a lone surrogate matches no import Kirana resolves: U+FFFD stands for it.
        ModuleExportName::StringLiteral(literal) => literal.value.display().to_string(),
    }
}

fn binary_op(operator: BinaryOperator) -> Option<BinaryOp> {
    Some(match operator {
        BinaryOperator::Addition => BinaryOp::Add,
        BinaryOperator::Subtraction => BinaryOp::Sub,
        BinaryOperator::Multiplication => BinaryOp::Mul,
        BinaryOperator::Division => BinaryOp::Div,
        BinaryOperator::Remainder => BinaryOp::Rem,
        BinaryOperator::Equality => BinaryOp::Eq,
        BinaryOperator::Inequality => BinaryOp::NotEq,
        BinaryOperator::StrictEquality => BinaryOp::StrictEq,
        BinaryOperator::StrictInequality => BinaryOp::StrictNotEq,
        BinaryOperator::In => BinaryOp::In,
        BinaryOperator::LessThan => BinaryOp::Lt,
        BinaryOperator::LessEqualThan => BinaryOp::LtEq,
        BinaryOperator::GreaterThan => BinaryOp::Gt,
        BinaryOperator::GreaterEqualThan => BinaryOp::GtEq,
        _ => return None,
    })
}

/// A computed key written as a literal (`[":hover"]`), whose evaluated `Arc` is its own.
fn literal_key(key: &PropertyKey<'_>) -> bool {
    match key.as_expression() {
        Some(Expression::StringLiteral(_) | Expression::NumericLiteral(_)) => true,
        Some(Expression::TemplateLiteral(template)) => template.expressions.is_empty(),
        _ => false,
    }
}

/// The span a property's diagnostics point at: the whole `key: value`, or only the key when the
/// value is a nested object, whose own keys are recorded too.
fn property_span(property: &oxc_ast::ast::ObjectProperty<'_>, value: &Value) -> (u32, u32) {
    match value {
        Value::Object(_) => sp(property.key.span()),
        _ => sp(property.span),
    }
}

/// A computed key from a static value.
pub(crate) fn to_key(value: &Value) -> Option<Key> {
    Some(match value {
        Value::Str(text) => Key::Str(text.clone()),
        Value::Number(number) => Key::Str(Arc::from(number_to_js_string(*number))),
        Value::Conditions(conditions) => Key::Conditions(conditions.clone()),
        Value::Select(target) => Key::Select(target.clone()),
        Value::Token(token) => Key::Token(token.clone()),
        _ => return None,
    })
}

/// The entry an object holds under a condition or a `select` target, read by the value it was
/// written with (`table[wide]` after `{ [wide]: … }`). `None` for any other key, read by its text
/// ([`ops::property`]), and for one the object lacks.
fn keyed(object: &Value, property: &Value) -> Option<Value> {
    let (Value::Object(entries), Some(key @ (Key::Conditions(_) | Key::Select(_)))) = (object, to_key(property)) else {
        return None;
    };
    entries.iter().rev().find_map(|(own, value)| (*own == key).then(|| value.clone()))
}

/// Arguments are static, and so is every value `run` produces from them, so truthiness is known.
const STATIC: &str = "applied values are static";

/// An object read as a token group: each token in it under its own name (`space[8]` is `space.8`).
/// An object that only holds tokens under other keys (`{ base: space[8] }`) is a plain object, and
/// reading a key it lacks is `undefined`.
fn token_group(entries: &[(Key, Value)]) -> bool {
    let mut tokens = entries.iter().filter_map(|(key, value)| match value {
        Value::Token(token) => Some((key, token)),
        _ => None,
    });
    let mut any = false;
    tokens.all(|(key, token)| {
        any = true;
        key.as_str().is_some_and(|name| token.identity.strip_suffix(name).is_some_and(|rest| rest.ends_with('.')))
    }) && any
}

/// Applies a pure-function descriptor to static arguments; `span`, the call, is where a
/// diagnostic its body raises points.
pub(crate) fn apply(
    descriptor: &Descriptor,
    arguments: &[Value],
    evaluator: &Evaluator<'_, '_, '_>,
    span: (u32, u32),
) -> Option<Value> {
    /// Runs a part of a body, unless it nests too deep: a function handed itself (`g => g(g)`) would
    /// call without end.
    fn run(expr: &Expr, arguments: &[Value], evaluator: &Evaluator<'_, '_, '_>, span: (u32, u32)) -> Option<Value> {
        let depth = evaluator.applied.get();
        if depth >= MAX_APPLIED {
            evaluator.stopped.replace(Some(Arc::from("a call nested too deep")));
            return None;
        }
        evaluator.applied.set(depth + 1);
        let value = run_part(expr, arguments, evaluator, span);
        evaluator.applied.set(depth);
        value
    }
    fn run_part(
        expr: &Expr,
        arguments: &[Value],
        evaluator: &Evaluator<'_, '_, '_>,
        span: (u32, u32),
    ) -> Option<Value> {
        let run = |expr: &Expr, arguments: &[Value]| run(expr, arguments, evaluator, span);
        Some(match expr {
            Expr::Value(value) => value.clone(),
            Expr::Param(index) => arguments.get(*index).cloned().unwrap_or(Value::Undefined),
            Expr::Template { quasis, expressions } => {
                let mut text = String::new();
                for (index, quasi) in quasis.iter().enumerate() {
                    text.push_str(quasi);
                    if let Some(inner) = expressions.get(index) {
                        text.push_str(&ops::to_string(&run(inner, arguments)?)?);
                    }
                }
                Value::str(text)
            }
            Expr::Member { object, property } => {
                let object = run(object, arguments)?;
                let property = run(property, arguments)?;
                if let Some(found) = keyed(&object, &property) {
                    return Some(found);
                }
                let key = ops::to_string(&property)?;
                let found = evaluator.member(&object, &key, span);
                if !found.is_static() {
                    // Where a call stopped, should it be reported.
                    evaluator.stopped.replace(Some(Arc::from(format!("`.{key}`"))));
                    return None;
                }
                found
            }
            Expr::Binary { operator, left, right } => {
                ops::binary(*operator, &run(left, arguments)?, &run(right, arguments)?)?
            }
            Expr::Unary { operator, argument } => ops::unary(*operator, &run(argument, arguments)?)?,
            Expr::Logical { operator, left, right } => {
                let left = run(left, arguments)?;
                if ops::logical_pick_left(*operator, &left).expect(STATIC) { left } else { run(right, arguments)? }
            }
            Expr::Conditional { test, consequent, alternate } => {
                if run(test, arguments)?.truthy().expect(STATIC) {
                    run(consequent, arguments)?
                } else {
                    run(alternate, arguments)?
                }
            }
            Expr::Object(properties) => {
                let mut entries = Vec::new();
                for (key, value) in properties {
                    let value = run(value, arguments)?;
                    match key {
                        ExprKey::Static(name) => entries.push((Key::Str(name.clone()), value)),
                        ExprKey::Computed(key) => entries.push((to_key(&run(key, arguments)?)?, value)),
                        ExprKey::Spread => match value {
                            Value::Object(inner) => entries.extend(inner.iter().cloned()),
                            _ => return None,
                        },
                    }
                }
                Value::Object(Arc::new(entries))
            }
            Expr::Array(items) => {
                Value::Array(Arc::new(items.iter().map(|item| run(item, arguments)).collect::<Option<_>>()?))
            }
            Expr::Call { callee, arguments: call_arguments } => {
                let Value::Function(inner) = run(callee, arguments)? else { return None };
                let values =
                    call_arguments.iter().map(|argument| run(argument, arguments)).collect::<Option<Vec<_>>>()?;
                apply(&inner, &values, evaluator, span)?
            }
            Expr::Builtin { builtin, arguments: builtin_arguments } => run_builtin(
                *builtin,
                &builtin_arguments.iter().map(|argument| run(argument, arguments)).collect::<Option<Vec<_>>>()?,
            )?,
            Expr::Map { array, slots, body } => {
                let Value::Array(items) = run(array, arguments)? else { return None };
                let mut mapped = Vec::with_capacity(items.len());
                for (index, item) in items.iter().enumerate() {
                    let mut scope = arguments.to_vec();
                    for slot in slots {
                        scope.push(match slot {
                            Slot::Item => item.clone(),
                            Slot::ItemAt(at) => match item {
                                Value::Array(elements) => elements.get(*at).cloned().unwrap_or(Value::Undefined),
                                _ => return None,
                            },
                            Slot::Index => Value::Number(index as f64),
                        });
                    }
                    mapped.push(run(body, &scope)?);
                }
                Value::Array(Arc::new(mapped))
            }
            Expr::Function(written) => {
                Value::Function(Arc::new(Descriptor { captured: arguments.to_vec(), ..(**written).clone() }))
            }
        })
    }
    if arguments.len() > descriptor.params {
        return None;
    }
    let first = descriptor.captured.len();
    let mut scope = Vec::with_capacity(first + descriptor.params);
    scope.extend(descriptor.captured.iter().chain(arguments).cloned());
    scope.resize(first + descriptor.params, Value::Undefined);
    for (index, default) in &descriptor.defaults {
        if scope[first + index] == Value::Undefined {
            scope[first + index] = run(default, &scope[..first + index], evaluator, span)?;
        }
    }
    run(&descriptor.body, &scope, evaluator, span)
}

/// Runs `Object.entries`, `keys`, `values` or `fromEntries`, `String` or `Number`, on static values.
/// A key reads back as the value it was written with, so a condition key stays a condition. `String`
/// of a value is what a template literal makes of it, by the one conversion both use, and a string is
/// itself, so a template it holds keeps its tokens. `Number` of one is what the unary `+` makes of it.
fn run_builtin(builtin: Builtin, arguments: &[Value]) -> Option<Value> {
    let key_value = |key: &Key| match key {
        Key::Str(text) => Value::Str(text.clone()),
        Key::Conditions(conditions) => Value::Conditions(conditions.clone()),
        Key::Select(target) => Value::Select(target.clone()),
        Key::Token(token) => Value::Token(token.clone()),
    };
    Some(match (builtin, arguments) {
        (Builtin::String, []) => Value::str(""),
        (Builtin::String, [text @ Value::Str(_), ..]) => text.clone(),
        (Builtin::String, [value, ..]) => Value::str(ops::to_string(value)?),
        (Builtin::Number, []) => Value::Number(0.0),
        (Builtin::Number, [value, ..]) => ops::unary(UnaryOp::Plus, value)?,
        (Builtin::ObjectEntries, [Value::Object(entries)]) => Value::Array(Arc::new(
            entries.iter().map(|(key, value)| Value::Array(Arc::new(vec![key_value(key), value.clone()]))).collect(),
        )),
        (Builtin::ObjectKeys, [Value::Object(entries)]) => {
            Value::Array(Arc::new(entries.iter().map(|(key, _)| key_value(key)).collect()))
        }
        (Builtin::ObjectValues, [Value::Object(entries)]) => {
            Value::Array(Arc::new(entries.iter().map(|(_, value)| value.clone()).collect()))
        }
        (Builtin::ObjectFromEntries, [Value::Array(pairs)]) => Value::Object(Arc::new(
            pairs
                .iter()
                .map(|pair| match pair {
                    Value::Array(pair) => {
                        Some((to_key(pair.first()?)?, pair.get(1).cloned().unwrap_or(Value::Undefined)))
                    }
                    _ => None,
                })
                .collect::<Option<_>>()?,
        )),
        _ => return None,
    })
}

/// A template's parts with the empty texts left out and adjacent texts joined.
fn joined(parts: Vec<WrittenValue>) -> Vec<WrittenValue> {
    let mut out: Vec<WrittenValue> = Vec::new();
    for part in parts {
        match (out.last_mut(), part) {
            (_, WrittenValue::Str(text)) if text.is_empty() => {}
            (Some(WrittenValue::Str(last)), WrittenValue::Str(text)) => *last = Arc::from(format!("{last}{text}")),
            (_, part) => out.push(part),
        }
    }
    out
}
