//! Values produced by the restricted evaluator (KRN-CMP-003, KRN-DYN-001).

use std::sync::Arc;

use crate::condition::Condition;
use crate::defs::{CounterStyleDef, Dep, KeyframesDef, PositionTryDef};
use crate::style::{Handle, Target};

/// A byte range in the module being compiled.
pub(crate) type SourceSpan = (u32, u32);

/// The `@kirana-style/core` exports the compiler recognises.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Api {
    Css,
    Cx,
    Props,
    Recipe,
    Relation,
    Select,
    Keyframes,
    DefineTokens,
    DefineTheme,
    Mode,
    Media,
    Container,
    Supports,
    FirstThatWorks,
    Fallback,
    PositionTry,
    ViewTransition,
    CounterStyle,
    Own,
}

impl Api {
    /// Looks an export up by name.
    pub fn from_export(name: &str) -> Option<Api> {
        Some(match name {
            "css" => Api::Css,
            "cx" => Api::Cx,
            "props" => Api::Props,
            "recipe" => Api::Recipe,
            "relation" => Api::Relation,
            "select" => Api::Select,
            "keyframes" => Api::Keyframes,
            "defineTokens" => Api::DefineTokens,
            "defineTheme" => Api::DefineTheme,
            "mode" => Api::Mode,
            "media" => Api::Media,
            "container" => Api::Container,
            "supports" => Api::Supports,
            "firstThatWorks" => Api::FirstThatWorks,
            "fallback" => Api::Fallback,
            "positionTry" => Api::PositionTry,
            "viewTransition" => Api::ViewTransition,
            "counterStyle" => Api::CounterStyle,
            "own" => Api::Own,
            _ => return None,
        })
    }

    /// The export name.
    pub fn export(self) -> &'static str {
        match self {
            Api::Css => "css",
            Api::Cx => "cx",
            Api::Props => "props",
            Api::Recipe => "recipe",
            Api::Relation => "relation",
            Api::Select => "select",
            Api::Keyframes => "keyframes",
            Api::DefineTokens => "defineTokens",
            Api::DefineTheme => "defineTheme",
            Api::Mode => "mode",
            Api::Media => "media",
            Api::Container => "container",
            Api::Supports => "supports",
            Api::FirstThatWorks => "firstThatWorks",
            Api::Fallback => "fallback",
            Api::PositionTry => "positionTry",
            Api::ViewTransition => "viewTransition",
            Api::CounterStyle => "counterStyle",
            Api::Own => "own",
        }
    }
}

/// A method obtained by member access on a Kirana value, before it is called.
#[derive(Debug, Clone, PartialEq)]
pub enum Method {
    /// `field.within` / `field.parent` / `field.after` / `field.before`.
    RelationRead(Arc<RelationValue>, crate::condition::RelationKind),
    /// `field.nearest` (D-136).
    Nearest(Arc<RelationValue>),
    /// `select.descendant` / `select.child`.
    Select { child: bool },
}

/// A declared relation (`relation("field")`).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct RelationValue {
    pub name: String,
    pub marker: String,
}

/// A token reference.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct TokenRef {
    /// The CSS text used where the token appears: its literal value or `var(--kv…)`.
    pub css: String,
    /// The custom property when the token is a variable token.
    pub variable: Option<String>,
    /// `namespace.path`.
    pub identity: String,
    pub deps: Vec<Dep>,
}

/// The handles of one variant option or compound entry, one per slot.
pub(crate) type SlotHandles = Vec<Handle>;

/// `(group, option)` selections.
pub(crate) type Selections = Vec<(String, String)>;

/// A recipe definition ([06](../../../../spec/06-authoring-api.md#recipe--variants-and-slots)).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Recipe {
    /// Slot names; `None` for a single-element recipe.
    pub slots: Option<Vec<String>>,
    /// One handle per slot (or one).
    pub base: Vec<Handle>,
    /// Groups in declaration order: `(group, [(option, handles)])`.
    pub variants: Vec<(String, Vec<(String, SlotHandles)>)>,
    /// `(required options, handles)`.
    pub compounds: Vec<(Selections, SlotHandles)>,
    pub defaults: Vec<(String, String)>,
}

impl Recipe {
    /// The number of slots (1 without slots).
    pub fn slot_count(&self) -> usize {
        self.slots.as_ref().map_or(1, Vec::len)
    }

    /// Resolves static options (an unknown option name or value is an error string).
    pub fn resolve(&self, options: &[(String, String)]) -> Result<Vec<Handle>, String> {
        for (group, option) in options {
            let Some((_, choices)) = self.variants.iter().find(|(name, _)| name == group) else {
                return Err(format!("the recipe has no variant {group:?}"));
            };
            if !choices.iter().any(|(name, _)| name == option) {
                return Err(format!("variant {group:?} has no option {option:?}"));
            }
        }
        let chosen = |group: &str| {
            options.iter().chain(&self.defaults).find(|(name, _)| name == group).map(|(_, option)| option.as_str())
        };
        let mut result = self.base.clone();
        for (group, choices) in &self.variants {
            if let Some(option) = chosen(group)
                && let Some((_, handles)) = choices.iter().find(|(name, _)| name == option)
            {
                merge_slots(&mut result, handles);
            }
        }
        for (required, handles) in &self.compounds {
            if required.iter().all(|(group, option)| chosen(group) == Some(option.as_str())) {
                merge_slots(&mut result, handles);
            }
        }
        Ok(result)
    }
}

fn merge_slots(into: &mut [Handle], from: &[Handle]) {
    for (target, source) in into.iter_mut().zip(from) {
        target.merge(source);
    }
}

/// An object key after evaluation.
#[derive(Debug, Clone, PartialEq)]
pub enum Key {
    Str(Arc<str>),
    /// A condition value used as a computed key.
    Conditions(Arc<Vec<Condition>>),
    /// A `select.*` target used as a computed key.
    Select(Arc<Target>),
    /// A variable token used as a computed key assigns its custom property (D-035).
    Token(Arc<TokenRef>),
}

impl Key {
    /// The text of a string key.
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Key::Str(text) => Some(text),
            _ => None,
        }
    }
}

/// A value only partly known at build time.
#[derive(Debug, Clone, PartialEq)]
pub enum Dynamic {
    /// Only known at runtime; the span is the expression to copy into the output.
    Open(SourceSpan),
    /// `test ? consequent : alternate` (or `test && consequent`) with a runtime test. `span` is the
    /// whole expression.
    Conditional { span: SourceSpan, test: SourceSpan, consequent: Value, alternate: Value },
    /// A style whose parts are merged at runtime (KRN-DYN-002, KRN-DYN-003).
    Style(Vec<StylePart>),
    /// A runtime spread argument (`...variants`) in a handle position.
    Spread(SourceSpan),
}

/// One part of a runtime-merged style, in merge order.
#[derive(Debug, Clone, PartialEq)]
pub enum StylePart {
    /// A handle known at build time, shared with the value it came from until something merges into it.
    Static(Arc<Handle>),
    /// A class expression: one of two handles chosen by a runtime test.
    Conditional { test: SourceSpan, consequent: Handle, alternate: Handle },
    /// A handle only known at runtime (a prop, a runtime recipe call).
    Runtime(SourceSpan),
    /// Runtime handles spread into the argument list (`...recipe(options)`).
    Spread(SourceSpan),
    /// A bridged atom plus the runtime assignment of its custom property.
    Bridge { handle: Handle, variable: String, value: SourceSpan },
}

/// An owned, lowered expression for pure-function descriptors.
#[derive(Debug, Clone, PartialEq)]
pub enum Expr {
    Value(Value),
    Param(usize),
    Template {
        quasis: Vec<Arc<str>>,
        expressions: Vec<Expr>,
    },
    Member {
        object: Box<Expr>,
        property: Box<Expr>,
    },
    Call {
        callee: Box<Expr>,
        arguments: Vec<Expr>,
    },
    Binary {
        operator: BinaryOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Unary {
        operator: UnaryOp,
        argument: Box<Expr>,
    },
    Logical {
        operator: LogicalOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Conditional {
        test: Box<Expr>,
        consequent: Box<Expr>,
        alternate: Box<Expr>,
    },
    Object(Vec<(ExprKey, Expr)>),
    Array(Vec<Expr>),
    /// `Object.entries(x)` and its kin, `String(x)` or `Number(x)`, over values known at build time.
    Builtin {
        builtin: Builtin,
        arguments: Vec<Expr>,
    },
    /// `array.map(callback)`: the callback's parameters follow the enclosing function's, so its
    /// body reads both; each is the item, one element of it (`([key, value]) =>`) or the index.
    Map {
        array: Box<Expr>,
        slots: Vec<Slot>,
        body: Box<Expr>,
    },
    /// A function written in the body, with nothing [`captured`](Descriptor::captured) yet: its
    /// value is the function with the scope it is evaluated in.
    Function(Arc<Descriptor>),
}

/// A global function the evaluator runs on build-time values.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Builtin {
    ObjectEntries,
    ObjectKeys,
    ObjectValues,
    ObjectFromEntries,
    /// The global `String`: its first argument as a template literal writes it.
    String,
    /// The global `Number`: its first argument as the unary `+` reads it.
    Number,
}

/// What a `map` callback's parameter receives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Slot {
    /// `(item) =>`.
    Item,
    /// One element of an array item: `([key, value]) =>` is `ItemAt(0)`, `ItemAt(1)`.
    ItemAt(usize),
    /// `(item, index) =>`.
    Index,
}

/// An object key in a lowered expression.
#[derive(Debug, Clone, PartialEq)]
pub enum ExprKey {
    Static(Arc<str>),
    Computed(Expr),
    Spread,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinaryOp {
    Add,
    Sub,
    Mul,
    Div,
    Rem,
    Eq,
    NotEq,
    StrictEq,
    StrictNotEq,
    /// `key in object`.
    In,
    Lt,
    LtEq,
    Gt,
    GtEq,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnaryOp {
    Not,
    Minus,
    Plus,
    TypeOf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogicalOp {
    And,
    Or,
    Coalesce,
}

/// A small pure function the evaluator may apply at build time. [`Expr::Param`] counts its scope:
/// what it captured, then its own parameters.
#[derive(Debug, Clone, PartialEq)]
pub struct Descriptor {
    /// The scope of the function it is written in, as that call left it (`key` in
    /// `(key, value) => value((v) => pick(key, v))`); empty for a function of a module.
    pub captured: Vec<Value>,
    pub params: usize,
    /// Each parameter written with a default (`later = color`), by its index among the parameters:
    /// the default is evaluated in the function's scope when the argument is absent or `undefined`.
    pub defaults: Vec<(usize, Expr)>,
    /// Shared by every value of the function: one written in another has a value for each call.
    pub body: Arc<Expr>,
}

/// The reason prefix of [`Value::unresolved`].
const UNRESOLVED: &str = "unresolved import ";

/// The reason prefix of [`Value::cycle`].
const CYCLE: &str = "import cycle ";

/// An evaluated value.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Undefined,
    Null,
    Bool(bool),
    Number(f64),
    Str(Arc<str>),
    Array(Arc<Vec<Value>>),
    Object(Arc<Vec<(Key, Value)>>),
    Handle(Arc<Handle>),
    Token(Arc<TokenRef>),
    Keyframes(Arc<KeyframesDef>),
    /// A `@position-try` rule: its dashed ident at runtime.
    PositionTry(Arc<PositionTryDef>),
    /// A `@counter-style` rule: its custom ident at runtime.
    CounterStyle(Arc<CounterStyleDef>),
    /// `firstThatWorks(...)`: the preferred value first. Members are static CSS-bearing values.
    Fallbacks(Arc<Vec<Value>>),
    Conditions(Arc<Vec<Condition>>),
    Select(Arc<Target>),
    Relation(Arc<RelationValue>),
    Recipe(Arc<Recipe>),
    Api(Api),
    Method(Arc<Method>),
    Function(Arc<Descriptor>),
    Dynamic(Arc<Dynamic>),
    /// Not evaluable; the reason is shown when a static value was required.
    Unknown(Arc<str>),
}

impl Value {
    /// A string value.
    pub fn str(text: impl AsRef<str>) -> Value {
        Value::Str(Arc::from(text.as_ref()))
    }

    /// An unknown value with a reason.
    pub fn unknown(reason: impl AsRef<str>) -> Value {
        Value::Unknown(Arc::from(reason.as_ref()))
    }

    /// The value of an import whose specifier did not resolve from the file `from`.
    pub fn unresolved(specifier: &str, from: &str) -> Value {
        Value::unknown(format!("{UNRESOLVED}{specifier:?} from {from}"))
    }

    /// The value of an import that closes a cycle (`a.ts → b.ts → a.ts`): the module it names is
    /// still being evaluated, so none of its exports is known yet.
    pub fn cycle(chain: &str) -> Value {
        Value::unknown(format!("{CYCLE}{chain}"))
    }

    /// The first import cycle (`a.ts → b.ts → a.ts`) this value was cut short by.
    pub fn import_cycle(&self) -> Option<&str> {
        match self {
            Value::Unknown(reason) => reason.strip_prefix(CYCLE),
            Value::Array(items) => items.iter().find_map(Value::import_cycle),
            Value::Object(entries) => entries.iter().find_map(|(_, value)| value.import_cycle()),
            _ => None,
        }
    }

    /// The first unresolved import (`"specifier" from file`) this value depends on.
    pub fn unresolved_import(&self) -> Option<&str> {
        match self {
            Value::Unknown(reason) => reason.strip_prefix(UNRESOLVED),
            Value::Array(items) => items.iter().find_map(Value::unresolved_import),
            Value::Object(entries) => entries.iter().find_map(|(_, value)| value.unresolved_import()),
            _ => None,
        }
    }

    /// Whether the value is fully known at build time (no dynamic or unknown parts inside).
    pub fn is_static(&self) -> bool {
        match self {
            Value::Dynamic(_) | Value::Unknown(_) => false,
            Value::Array(items) => items.iter().all(Value::is_static),
            Value::Object(entries) => entries.iter().all(|(_, value)| value.is_static()),
            _ => true,
        }
    }

    /// JavaScript truthiness, when it is known.
    pub fn truthy(&self) -> Option<bool> {
        Some(match self {
            Value::Undefined | Value::Null => false,
            Value::Bool(value) => *value,
            Value::Number(number) => *number != 0.0 && !number.is_nan(),
            Value::Str(text) => !text.is_empty(),
            Value::Dynamic(_) | Value::Unknown(_) => return None,
            _ => true,
        })
    }

    /// The static string keys of an object value, in order; none for any other value.
    pub fn keys(&self) -> Vec<&str> {
        match self {
            Value::Object(entries) => entries.iter().filter_map(|(key, _)| key.as_str()).collect(),
            _ => Vec::new(),
        }
    }

    /// Looks a static string key up in an object value.
    pub fn get(&self, name: &str) -> Option<&Value> {
        match self {
            Value::Object(entries) => {
                entries.iter().rev().find_map(|(key, value)| (key.as_str() == Some(name)).then_some(value))
            }
            _ => None,
        }
    }
}

/// A whole number's digits, when every one of them is the number's own: below 2^53, where the next
/// number is at most one away. Most numbers in a style are such (`color.gray[500]`, `zIndex: 10`), and
/// an integer is written without the search for a float's shortest digits. `-0` is `0`.
fn whole_digits(number: f64) -> Option<String> {
    (number.fract() == 0.0 && number.abs() < 9_007_199_254_740_992.0).then(|| (number as i64).to_string())
}

/// A number as JavaScript writes it in text: ECMAScript's `Number::toString(x, 10)`, which a
/// template literal, `+` with a string and a property key call. The digits are the fewest that read
/// back as the number, as Rust's are; outside 1e-6 to 1e21 JavaScript lays them out with an
/// exponent (`1e+21`, `1.5e-7`), and Rust writes every zero.
pub fn number_to_js_string(number: f64) -> String {
    if let Some(digits) = whole_digits(number) {
        return digits;
    }
    if number.is_nan() || number.is_infinite() {
        return number_to_css(number);
    }
    if (1e-6..1e21).contains(&number.abs()) {
        return number.to_string();
    }
    // `{:e}` lays the number out as JavaScript does, but for a positive exponent's sign.
    let scientific = format!("{number:e}");
    if scientific.contains("e-") { scientific } else { scientific.replace('e', "e+") }
}

/// A number as CSS text: the fewest digits that read back as it, written out in full, never with
/// an exponent, so `zIndex: 1e21` is `1000000000000000000000`, which `<integer>` takes and `1e+21`
/// is not. A style's bare number, a token's, and the codemods' are written so; `-0` is `0`.
pub fn number_to_css(number: f64) -> String {
    if let Some(digits) = whole_digits(number) {
        digits
    } else if number.is_infinite() {
        if number > 0.0 { "Infinity".to_owned() } else { "-Infinity".to_owned() }
    } else {
        number.to_string()
    }
}
