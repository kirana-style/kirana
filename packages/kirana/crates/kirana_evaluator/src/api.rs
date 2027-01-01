//! The `@kirana-style/core` API calls.

use std::borrow::Cow;
use std::sync::Arc;

use kirana_cascade::{DeclarationError, RawValue, declare, is_color};
use kirana_diagnostics::Code;
use kirana_ir::canonical::{self, Canonical};
use kirana_ir::{
    Api, AtomValue, Condition, ConditionSet, Dep, Descriptor, Dynamic, EntryKey, Handle, Key, KeyframesDef, Method, Op,
    Place, Property, Recipe, Refusal, Registration, RelationValue, Target, ThemeDef, TokenDef, TokenRef, TokenValue,
    Value, collapse_whitespace, parse_simple_selectors, query_form, refusal, value_text,
};
use oxc_ast::ast::CallExpression;

use crate::eval::{Evaluator, function_of, sp};
use crate::ops;
use crate::style::{Parts, Strings};

/// Whose values a walk of token overrides reads, for the words of what it reports.
#[derive(Clone, Copy)]
enum Overrides {
    /// `defineTheme`'s second argument.
    Theme,
    /// A condition's values in `defineTokens`' `when`.
    When,
}

/// Where a token's value can read a token of its own group.
const DERIVE: &str = "a function after the values is given the group and returns the tokens that read it: `defineTokens(name, values, (tokens) => ({ … }))`";

/// The place in `own`, the tokens one `defineTokens` call defined, of one `deps` reads that is the token
/// at `place` or reads it, through any number of others.
fn reads_back(own: &[Arc<TokenDef>], deps: &[Dep], place: usize) -> Option<usize> {
    deps.iter()
        .filter_map(|dep| own_place(own, dep))
        .find(|&read| read == place || reads_back(own, &own[read].deps, place).is_some())
}

/// Where the token `dep` names is in `own`, when the same call defined it.
fn own_place(own: &[Arc<TokenDef>], dep: &Dep) -> Option<usize> {
    let Dep::Token(read) = dep else { return None };
    own.iter().position(|token| token.variable == read.variable)
}

/// Makes the token at `place` read the others of its call as they are once `when` is applied: one that
/// reads another was made before that one had its conditions, and the stylesheet declares what it reads.
fn settle(own: &mut [Arc<TokenDef>], place: usize, settled: &mut [bool]) {
    if std::mem::replace(&mut settled[place], true) {
        return;
    }
    for index in 0..own[place].deps.len() {
        if let Some(read) = own_place(own, &own[place].deps[index]) {
            settle(own, read, settled);
            let read = Dep::Token(own[read].clone());
            Arc::make_mut(&mut own[place]).deps[index] = read;
        }
    }
}

impl<'a> Evaluator<'_, 'a, '_> {
    pub(crate) fn api_call(&self, api: Api, call: &CallExpression<'a>) -> Value {
        let span = sp(call.span);
        // `css()` and `recipe()` evaluate their arguments only when the session has not compiled the
        // same call: a style written out in full is answered before any of them is needed.
        let arguments = if matches!(api, Api::Css | Api::Recipe) { Vec::new() } else { self.arguments(call) };
        match api {
            Api::Css => self.literal_style(api, call, &|| {
                let arguments = self.arguments(call);
                // A handle an argument passes claims its attributes for every style object of the
                // call; the call's own handle carries them on.
                let mut claims = Vec::new();
                for (value, _) in &arguments {
                    claimed_by(value, &mut claims);
                }
                let outer = std::mem::replace(&mut *self.claimed.borrow_mut(), claims);
                let mut parts = Parts::default();
                for (value, span) in &arguments {
                    self.push_css_argument(value, *span, &mut parts);
                }
                *self.claimed.borrow_mut() = outer;
                self.check_budget(&parts, span);
                parts.into_value()
            }),
            Api::Cx => {
                let mut parts = Parts::default();
                for (value, span) in &arguments {
                    self.push_handle_value(value, *span, &mut parts, Strings::ClassName);
                }
                parts.into_value()
            }
            Api::Props => Value::Dynamic(Arc::new(Dynamic::Open(span))),
            Api::Own => self.own(&arguments, span),
            Api::Recipe => self.literal_style(api, call, &|| self.recipe(&self.arguments(call), span)),
            Api::Relation => match arguments.as_slice() {
                [(Value::Str(name), _), rest @ ..] => {
                    // `{ optional: true }`: a reader may be installed without the anchor's component,
                    // where the read never matches (D-112).
                    let optional = match rest {
                        [] => false,
                        [(Value::Object(options), _)]
                            if options.iter().all(|(key, value)| {
                                key.as_str() == Some("optional") && matches!(value, Value::Bool(_))
                            }) =>
                        {
                            options.iter().any(|(_, value)| *value == Value::Bool(true))
                        }
                        _ => {
                            return self.not_evaluable(
                                span,
                                "relation() takes a string name, then `{ optional: true }` at most",
                            );
                        }
                    };
                    let marker = self.ctx.names.named('r', &[self.ctx.package, name]);
                    self.definitions.borrow_mut().relations.push((name.to_string(), marker.clone(), optional));
                    Value::Relation(Arc::new(RelationValue { name: name.to_string(), marker }))
                }
                _ => self.not_evaluable(span, "relation() takes a string name"),
            },
            Api::Keyframes => self.keyframes(arguments.first(), span),
            Api::DefineTokens => self.define_tokens(&arguments, span),
            Api::DefineTheme => self.define_theme(&arguments, span),
            Api::Media | Api::Supports => match arguments.first() {
                Some((Value::Str(query), _)) if !query.trim().is_empty() => {
                    let at_rule = if api == Api::Media { "@media" } else { "@supports" };
                    let key = format!("{at_rule} {query}");
                    if let Some(refusal) = refusal(&key, Place::Prelude) {
                        return self.refused_condition(&key, refusal, span);
                    }
                    self.check_features(&key, span);
                    Value::Conditions(Arc::new(vec![if api == Api::Media {
                        Condition::Media(query_form(query))
                    } else {
                        Condition::Supports(collapse_whitespace(query))
                    }]))
                }
                _ => self.not_evaluable(span, "condition constructors take a query string"),
            },
            Api::Container => self.container(&arguments, span),
            Api::FirstThatWorks => self.first_that_works(&arguments, span),
            Api::Fallback => self.fallback(&arguments, span),
            Api::PositionTry => self.position_try(arguments.first(), span),
            Api::ViewTransition => self.view_transition(arguments.first(), span),
            Api::CounterStyle => self.counter_style(arguments.first(), span),
            Api::Select | Api::Mode => {
                self.report(Code::UnsupportedSyntax, span, format!("{} is not a function", api.export()), None);
                Value::unknown("not callable")
            }
        }
    }

    fn not_evaluable(&self, span: (u32, u32), message: &str) -> Value {
        self.report(Code::NotEvaluable, span, message, None);
        Value::unknown(message)
    }

    /// `unknown-condition` for a `media()`, `supports()` or `container()` whose text the stylesheet
    /// cannot hold, as the condition key `key` it makes would be. The value is reported, so the key it
    /// becomes is not a `dynamic-key` too.
    fn refused_condition(&self, key: &str, refusal: Refusal, span: (u32, u32)) -> Value {
        let message = format!("{key:?}: {}", refusal.reason);
        self.report(Code::UnknownCondition, span, message, refusal.help);
        Value::unknown(crate::helpers::REPORTED)
    }

    /// `container(query, name?)`: the condition of the key `@container name query`. The query is read
    /// as that key reads the text after its at-keyword ([`kirana_ir::container_parts`]), so a name
    /// written at its start is the container's, and the helper and the key never make one condition
    /// text for two conditions. A name given both ways, even the same one, would write the key
    /// `@container card card (…)`, and a second argument the grammar does not read as a name (`none`,
    /// `card x`) a key whose name is another, so either is `unknown-condition`, reported here so the
    /// key it becomes is not a `dynamic-key` too.
    fn container(&self, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        let (query, given) = match arguments {
            [(Value::Str(query), _), rest @ ..] if !query.trim().is_empty() => match rest.first() {
                Some((Value::Str(name), _)) => (query, Some(name)),
                _ => (query, None),
            },
            _ => return self.not_evaluable(span, "container() takes a query string and an optional name"),
        };
        // The name is written before the query, so the two are judged as the key they make.
        let named = given.map_or_else(String::new, |name| format!("{name} "));
        let key = format!("@container {named}{query}");
        if let Some(refusal) = refusal(&format!("{named}{query}"), Place::Prelude) {
            return self.refused_condition(&key, refusal, span);
        }
        let (written, query) = kirana_ir::container_parts(query);
        let refused = |reason: String, help: &str| {
            self.report(Code::UnknownCondition, span, format!("{key:?}: {reason}"), Some(help));
            Value::unknown(crate::helpers::REPORTED)
        };
        let name = match (written, given) {
            (written, None) => written,
            (Some(written), Some(given)) => {
                return refused(
                    if written == given.trim() {
                        format!("the container `{written}` is named twice, in the query and as the second argument")
                    } else {
                        format!("the query names the container `{written}` and the second argument names it `{given}`")
                    },
                    "write the container's name once: at the start of the query or as the second argument",
                );
            }
            (None, Some(given)) if kirana_ir::is_container_name(given.trim()) => Some(given.trim().to_owned()),
            (None, Some(given)) => {
                return refused(
                    format!("{given:?} is not a container name"),
                    "a container's name is an identifier other than `none`, `and`, `not` and `or`",
                );
            }
        };
        self.check_features(&key, span);
        Value::Conditions(Arc::new(vec![Condition::Container { name, query }]))
    }

    fn check_budget(&self, parts: &Parts, span: (u32, u32)) {
        let alternatives =
            parts.0.iter().filter(|part| matches!(part, kirana_ir::StylePart::Conditional { .. })).count();
        let budget = self.ctx.config.dynamic.branch_budget as usize;
        if alternatives > budget {
            self.report(
                Code::BranchBudgetExceeded,
                span,
                format!("{alternatives} conditional values exceed the branch budget of {budget}"),
                Some("split the conditionals into separate handles, or raise dynamic.branchBudget"),
            );
        }
    }

    pub(crate) fn method_call(&self, method: &Method, call: &CallExpression<'a>) -> Value {
        let span = sp(call.span);
        let arguments = self.arguments(call);
        match method {
            Method::RelationRead(relation, kind) => {
                match self.relation_state(arguments.first(), span) {
                    Some(state) => Value::Conditions(Arc::new(vec![Condition::Relation {
                        marker: relation.marker.clone(),
                        kind: *kind,
                        state,
                    }])),
                    // Reported here, so the key it becomes is not a `dynamic-key` too, as a refused
                    // contextual target is not.
                    None => Value::unknown(crate::helpers::REPORTED),
                }
            }
            Method::Select { child } => match arguments.first() {
                Some((Value::Str(selector), _)) if kirana_ir::is_contextual_target(selector) => {
                    Value::Select(Arc::new(Target::Contextual {
                        child: *child,
                        selector: collapse_whitespace(selector),
                        pseudo_element: None,
                    }))
                }
                _ => {
                    self.report(
                        Code::UnsupportedContextualTarget,
                        span,
                        "a contextual target is one compound selector: an element name, classes, attribute selectors and pseudo-classes, with no combinator or pseudo-element",
                        Some("for example select.descendant('svg'), select.descendant('.ts-chart__grid') or select.child('[data-slot=\"icon\"]:hover'); a pseudo-element is a key inside the target's style"),
                    );
                    // Reported here, so the key it becomes is not a `dynamic-key` too.
                    Value::unknown(crate::helpers::REPORTED)
                }
            },
            Method::Nearest(relation) => self.nearest(relation, &arguments, span),
        }
    }

    /// A relation read's state: the anchor's own selectors as one string, empty when none is given.
    /// `None` once a state that is not one has been reported, so the key it becomes is not a
    /// `dynamic-key` too.
    fn relation_state(&self, argument: Option<&(Value, (u32, u32))>, span: (u32, u32)) -> Option<String> {
        match argument {
            None => Some(String::new()),
            Some((Value::Str(text), _)) => match parse_simple_selectors(text.trim()) {
                Ok(conditions) => Some(conditions.iter().map(Condition::canonical).collect()),
                Err(reason) => {
                    let help = kirana_ir::condition_help(text);
                    self.report(Code::UnknownCondition, span, format!("{text:?}: {reason}"), help.as_deref());
                    None
                }
            },
            Some(_) => {
                self.report(Code::NotEvaluable, span, "a relation state must be a selector string", None);
                None
            }
        }
    }

    /// `field.nearest(state?, { outside? })` (D-136): the nearest anchor above the element is the
    /// relation's and in `state`, with no anchor of an `outside` relation nearer. With neither, that
    /// is some anchor above it, which `within()` already reads, and the read is that one.
    fn nearest(&self, relation: &RelationValue, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        const USAGE: &str = "nearest() takes a state, then `{ outside: relation }` or `{ outside: [relations] }`";
        // Reported here, so the key it becomes is not a `dynamic-key` too.
        let refuse = |message: &str| {
            self.report(Code::NotEvaluable, span, message, None);
            Value::unknown(crate::helpers::REPORTED)
        };
        let (state, options) = match arguments {
            [] => (None, None),
            [(Value::Object(options), _)] | [(Value::Undefined, _), (Value::Object(options), _)] => {
                (None, Some(options))
            }
            [state] => (Some(state), None),
            [state, (Value::Object(options), _)] => (Some(state), Some(options)),
            _ => return refuse(USAGE),
        };
        let mut outside = Vec::new();
        for (key, value) in options.into_iter().flat_map(|options| options.iter()) {
            let limits = match value {
                Value::Array(items) => items.iter().collect(),
                one => vec![one],
            };
            for limit in limits {
                match (key.as_str(), limit) {
                    (Some("outside"), Value::Relation(limit)) if limit.marker != relation.marker => {
                        outside.push(limit.marker.clone());
                    }
                    (Some("outside"), Value::Relation(_)) => {
                        return refuse("a relation's own anchor is never outside it");
                    }
                    _ => return refuse(USAGE),
                }
            }
        }
        outside.sort_unstable();
        outside.dedup();
        let Some(state) = self.relation_state(state, span) else { return Value::unknown(crate::helpers::REPORTED) };
        let marker = relation.marker.clone();
        let condition = if state.is_empty() && outside.is_empty() {
            Condition::Relation { marker, kind: kirana_ir::RelationKind::Within, state }
        } else {
            // Named as a variable token is, from what makes the read: a dense build renames it (D-084).
            let mut parts = vec!["nearest", marker.as_str(), state.as_str()];
            parts.extend(outside.iter().map(String::as_str));
            let property = self.ctx.names.token_variable(&parts);
            Condition::Nearest { marker, state, outside, property }
        };
        Value::Conditions(Arc::new(vec![condition]))
    }

    pub(crate) fn mode(&self, name: &str) -> Option<Value> {
        let (scheme, marker) = match name {
            "system" => ("light dark", None),
            "light" => ("light", Some(self.ctx.names.mode_marker("light"))),
            "dark" => ("dark", Some(self.ctx.names.mode_marker("dark"))),
            _ => return None,
        };
        let mut handle = Handle { markers: marker.into_iter().collect(), ..Handle::default() };
        handle.apply(Op::Set(
            EntryKey::new(Target::Element, Property::longhand("color-scheme"), ConditionSet::default()),
            AtomValue::longhand(scheme),
        ));
        Some(Value::Handle(Arc::new(handle)))
    }

    fn keyframes(&self, argument: Option<&(Value, (u32, u32))>, span: (u32, u32)) -> Value {
        let Some((Value::Object(frames), _)) = argument else {
            return self.not_evaluable(span, "keyframes() takes an object of frames");
        };
        let mut list = Vec::new();
        let mut canonical = String::new();
        for (key, style) in frames.iter() {
            let (Key::Str(selector), Value::Object(declarations)) = (key, style) else {
                return self.not_evaluable(span, "each keyframe is a selector string with a style object");
            };
            // A selector is written as authored, so one the stylesheet cannot hold is refused; the
            // frame is left out, as a declaration it refuses is.
            if let Some(refusal) = refusal(selector, Place::Prelude) {
                self.report(
                    Code::InvalidValue,
                    self.entry_span(key, span),
                    format!("keyframe selector {selector:?}: {}", refusal.reason),
                    refusal.help,
                );
                continue;
            }
            let mut out = Vec::new();
            for (property, value) in declarations.iter() {
                // A variable token as a key animates its custom property (a registered one interpolates).
                let property: &str = match property {
                    Key::Str(name) => {
                        self.report_missed(name, value, &|| {
                            format!("the `{selector}` keyframe skips `{}`", kirana_shared::kebab_case(name))
                        });
                        name
                    }
                    Key::Token(token) if token.variable.is_some() => token.variable.as_deref().expect("checked"),
                    _ => return self.not_evaluable(span, "keyframe declarations must be static"),
                };
                // An `undefined` declaration is skipped, as a style's entry is (D-013).
                if *value == Value::Undefined {
                    continue;
                }
                if let Value::Fallbacks(members) = value {
                    if let Some(expanded) = self.fallbacks(property, members, span) {
                        out.extend(expanded.declarations.iter().map(|(p, css)| (p.name.to_string(), css.to_string())));
                    }
                    continue;
                }
                let Some(text) = ops::to_string(value).filter(|_| value.is_static()) else {
                    return self.not_evaluable(span, "keyframe declarations must be static");
                };
                let raw = match value {
                    Value::Number(number) => RawValue::Number(*number),
                    _ => RawValue::Str(&text),
                };
                match declare(property, raw) {
                    Ok(expanded) => {
                        out.extend(expanded.declarations.iter().map(|(p, css)| (p.name.to_string(), css.to_string())))
                    }
                    Err(error) => {
                        // An invalid value says why, as a style's does; an unknown property is named
                        // so already.
                        let why = match error {
                            DeclarationError::InvalidValue { reason, .. } => format!(": {reason}"),
                            _ => String::new(),
                        };
                        self.report(
                            Code::InvalidValue,
                            span,
                            format!("keyframe declaration {property}: {text:?} is invalid{why}"),
                            None,
                        );
                    }
                }
            }
            canonical.push_str(selector);
            canonical.push('{');
            out.write_canonical(&mut canonical);
            canonical.push('}');
            list.push((collapse_whitespace(selector), out));
        }
        let deps = self.deps_in(&canonical);
        let definition = Arc::new(KeyframesDef {
            name: self.ctx.names.named('f', &[self.ctx.package, &canonical]),
            frames: list,
            deps,
        });
        self.definitions.borrow_mut().keyframes.push(definition.clone());
        Value::Keyframes(definition)
    }

    fn define_tokens(&self, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        let [(Value::Str(namespace), _), (Value::Object(values), _), ..] = arguments else {
            if arguments.iter().any(|(value, _)| !value.is_static()) {
                self.report(Code::DynamicToken, span, "token values must be known at build time", None);
                return Value::unknown("tokens");
            }
            return self.not_evaluable(span, "defineTokens(namespace, values) takes a string and an object");
        };
        self.definitions.borrow_mut().namespaces.push((namespace.to_string(), span));
        // A function after the values derives tokens from them; the options come after it.
        let third = arguments.get(2).map(|(value, _)| value);
        let derives = third.and_then(function_of);
        let options = if derives.is_some() { arguments.get(3).map(|(value, _)| value) } else { third };
        let option = |name: &str| matches!(options.and_then(|options| options.get(name)), Some(Value::Bool(true)));
        // A runtime token is read through its custom property, so it is a variable too (D-086).
        let runtime = option("runtime");
        let first = {
            let definitions = self.definitions.borrow();
            (definitions.tokens.len(), definitions.catalogue.len())
        };
        let variable = option("variable") || runtime;
        let mut group = self.token_group(namespace, &[], values, span, variable, runtime);
        if let Some(derives) = derives
            && let Some(derived) = self.derived_tokens(derives, &group, namespace, span)
            && let Value::Object(written) = &group
            && let Value::Object(derived) = self.token_group(namespace, &[], &derived, span, variable, runtime)
        {
            group = Value::Object(Arc::new(written.iter().chain(derived.iter()).cloned().collect()));
        }
        if let Some(when) = options.and_then(|options| options.get("when")) {
            self.token_conditions(&group, when, span, first);
        }
        group
    }

    /// The tokens a function written after the values returns for the group they make (D-146), each
    /// with a name the values do not have. `None` once reported.
    fn derived_tokens(
        &self,
        derives: Result<&Descriptor, &str>,
        group: &Value,
        namespace: &str,
        span: (u32, u32),
    ) -> Option<Vec<(Key, Value)>> {
        let derived = self.given_group(derives, group, span, &format!("the tokens {namespace} derives"))?;
        let Value::Object(derived) = derived else {
            self.report(
                Code::InvalidValue,
                span,
                "the function after the values returns an object: the tokens it derives, each with its value",
                None,
            );
            return None;
        };
        let new = |(key, _): &&(Key, Value)| {
            let taken = key.as_str().filter(|name| group.get(name).is_some());
            if let Some(name) = taken {
                self.report(
                    Code::InvalidValue,
                    self.entry_span(key, span),
                    format!("{namespace} has a token {name:?} among its values, so it cannot derive another"),
                    None,
                );
            }
            taken.is_none()
        };
        Some(derived.iter().filter(new).cloned().collect())
    }

    /// What a function in a `defineTokens` call returns for the group. `None` once reported: `what`
    /// is not known at build time.
    fn given_group(
        &self,
        function: Result<&Descriptor, &str>,
        group: &Value,
        span: (u32, u32),
        what: &str,
    ) -> Option<Value> {
        match self.applied_to(function, group, span) {
            Ok(value) => Some(value),
            Err(stopped) => {
                let message = format!("{what} must be known at build time: the function stops folding at {stopped}");
                self.report(Code::DynamicToken, span, message, None);
                None
            }
        }
    }

    /// `when` (KRN-TOK-013): the values the group's tokens take while a condition holds on the root
    /// element, each key a condition and its value what a theme's overrides are. They are kept with
    /// the tokens this call defined, which the stylesheet declares them with, and with their entries
    /// in the catalogue: `first` is where each list stood before the call.
    fn token_conditions(&self, group: &Value, when: &Value, span: (u32, u32), first: (usize, usize)) {
        let returned;
        let when = if let Some(function) = function_of(when) {
            let Some(value) = self.given_group(function, group, span, "the values of `when`") else { return };
            returned = value;
            &returned
        } else {
            when
        };
        let Value::Object(entries) = when else {
            return self.report(
                Code::InvalidValue,
                span,
                "`when` takes an object: each key a condition on the root element, each value the tokens' values under it",
                None,
            );
        };
        for (order, (key, values)) in entries.iter().enumerate() {
            let at = self.entry_span(key, span);
            let conditions = match key {
                Key::Str(text) => kirana_ir::parse_condition_key(text).ok(),
                Key::Conditions(conditions) => Some(conditions.to_vec()),
                _ => None,
            };
            // The root has no ancestor, sibling or container to read.
            let Some(conditions) = conditions.filter(|conditions| {
                conditions.iter().all(|condition| {
                    matches!(
                        condition,
                        Condition::Pseudo(_) | Condition::Attribute(_) | Condition::Media(_) | Condition::Supports(_)
                    )
                })
            }) else {
                self.report(
                    Code::UnknownCondition,
                    at,
                    "a key of `when` is a condition on the root element: an attribute, a pseudo-class, `@media` or `@supports`",
                    Some("for example '[data-theme=\"blue\"]', or a `media()` constant as a computed key"),
                );
                continue;
            };
            let Value::Object(values) = values else {
                self.report(
                    Code::InvalidValue,
                    at,
                    "a condition of `when` takes the tokens' values under it, as an object",
                    None,
                );
                continue;
            };
            let mut declarations = Vec::new();
            self.overrides(group, values, span, Overrides::When, &mut declarations);
            let conditions = ConditionSet::new(conditions);
            // What each value reads is found before the definitions are borrowed to be changed.
            let declared: Vec<_> = declarations
                .into_iter()
                .map(|(variable, value)| {
                    let text = match &value {
                        TokenValue::Plain(css) => css.clone(),
                        TokenValue::Modes { light, dark } => [light.as_str(), " ", dark.as_str()].concat(),
                    };
                    (variable, self.deps_in(&text), value)
                })
                .collect();
            let text = conditions.canonical();
            let mut definitions = self.definitions.borrow_mut();
            let definitions = &mut *definitions;
            let own = &mut definitions.tokens[first.0..];
            for (variable, deps, value) in declared {
                // One whose own value was refused is not defined, so it is declared no other.
                let Some(place) = own.iter().position(|token| token.variable == variable) else { continue };
                if let Some(read) = reads_back(own, &deps, place) {
                    let identity = &own[place].identity;
                    let read = if read == place {
                        "the token itself, which leaves it with none".to_owned()
                    } else {
                        format!("{}, which reads {identity}: CSS gives neither a value", own[read].identity)
                    };
                    self.report(
                        Code::InvalidValue,
                        at,
                        format!("`when` value for {identity} reads {read}"),
                        Some("give one of them a value of its own"),
                    );
                    continue;
                }
                let token = Arc::make_mut(&mut own[place]);
                token.deps.extend(deps);
                let entry = definitions.catalogue[first.1..]
                    .iter_mut()
                    .find(|entry| entry.identity == token.identity)
                    .expect("its entry in the catalogue");
                entry.when.push((text.clone(), value.clone()));
                token.when.push(kirana_ir::TokenWhen {
                    order: u32::try_from(order).unwrap_or(u32::MAX),
                    conditions: conditions.clone(),
                    value,
                });
            }
        }
        let own = &mut self.definitions.borrow_mut().tokens[first.0..];
        let mut settled = vec![false; own.len()];
        for place in 0..own.len() {
            settle(own, place, &mut settled);
        }
    }

    /// Reports a value that reads the binding its own call defines, which holds nothing yet, and
    /// whether it does: `what` names the value, `help` where the group's own tokens can be read.
    fn reads_own_call(&self, value: &Value, at: (u32, u32), what: &str, help: Option<&str>) -> bool {
        let read = self.read_in_own_call(value);
        if let Some(name) = &read {
            self.report(Code::DynamicToken, at, format!("{what} reads `{name}`, which this call defines"), help);
        }
        read.is_some()
    }

    fn token_group(
        &self,
        namespace: &str,
        path: &[String],
        values: &[(Key, Value)],
        span: (u32, u32),
        group_variable: bool,
        group_runtime: bool,
    ) -> Value {
        let mut entries = Vec::new();
        for (key, value) in values {
            // Diagnostics about one token point at its entry; the catalogue keeps where it is written.
            let at = self.entry_span(key, span);
            let Key::Str(name) = key else {
                self.report(Code::NotEvaluable, span, "token names must be static strings", None);
                continue;
            };
            let mut inner_path = path.to_vec();
            inner_path.push(String::from(&**name));
            let token = match value {
                Value::Str(_) | Value::Number(_) | Value::Token(_) => self.token(
                    at,
                    namespace,
                    &inner_path,
                    TokenValue::Plain(css_text(value).expect("printable")),
                    group_variable,
                    group_runtime,
                    None,
                ),
                Value::Object(inner) => {
                    let get = |field: &str| value.get(field);
                    let identity = || format!("{namespace}.{}", inner_path.join("."));
                    let registration = match get("syntax") {
                        None => None,
                        Some(Value::Str(syntax))
                            if !syntax.trim().is_empty() && !syntax.contains(['"', '\\', ';', '{', '}']) =>
                        {
                            Some(Registration {
                                syntax: collapse_whitespace(syntax),
                                inherits: !matches!(get("inherits"), Some(Value::Bool(false))),
                            })
                        }
                        Some(_) => {
                            self.report(
                                Code::InvalidValue,
                                at,
                                format!("token {} has an invalid syntax; write a CSS syntax string", identity()),
                                Some("for example { value: \"0px\", syntax: \"<length-percentage>\" }"),
                            );
                            continue;
                        }
                    };
                    let runtime = group_runtime || matches!(get("runtime"), Some(Value::Bool(true)));
                    let variable = group_variable
                        || runtime
                        || registration.is_some()
                        || matches!(get("variable"), Some(Value::Bool(true)));
                    match (
                        get("light").and_then(css_text),
                        get("dark").and_then(css_text),
                        get("value").and_then(css_text),
                    ) {
                        (_, _, plain) if registration.is_some() => {
                            // The universal syntax may start unset: no initial value, and a reference
                            // falls back to nothing (`var(--k…,)`), as Tailwind's `--tw-blur` does.
                            let universal =
                                registration.as_ref().is_some_and(|registration| registration.syntax == "*");
                            let Some(plain) = plain.or_else(|| universal.then(String::new)) else {
                                self.report(
                                    Code::InvalidValue,
                                    at,
                                    format!("registered token {} takes one `value`, its initial value", identity()),
                                    Some("an @property initial value cannot differ per mode; only syntax \"*\" may leave it out"),
                                );
                                continue;
                            };
                            self.token(
                                at,
                                namespace,
                                &inner_path,
                                TokenValue::Plain(plain),
                                true,
                                runtime,
                                registration,
                            )
                        }
                        (Some(light), Some(dark), _) => {
                            let token_value = if is_color(&light) && is_color(&dark) {
                                TokenValue::Plain(format!("light-dark({light}, {dark})"))
                            } else {
                                TokenValue::Modes { light, dark }
                            };
                            self.token(at, namespace, &inner_path, token_value, variable, runtime, None)
                        }
                        (_, _, Some(plain)) => {
                            self.token(at, namespace, &inner_path, TokenValue::Plain(plain), variable, runtime, None)
                        }
                        _ if inner.iter().any(|(_, value)| !value.is_static()) => {
                            if !self.reads_own_call(value, at, &format!("token {}", identity()), Some(DERIVE)) {
                                self.report(Code::DynamicToken, span, "token values must be known at build time", None);
                            }
                            continue;
                        }
                        _ => self.token_group(namespace, &inner_path, inner, span, group_variable, group_runtime),
                    }
                }
                _ if !value.is_static() => {
                    let token = format!("token {namespace}.{}", inner_path.join("."));
                    if !self.reads_own_call(value, at, &token, Some(DERIVE)) {
                        self.report(Code::DynamicToken, at, format!("{token} is not known at build time"), None);
                    }
                    continue;
                }
                _ => {
                    self.report(
                        Code::InvalidValue,
                        at,
                        format!("token {namespace}.{} is not a CSS value", inner_path.join(".")),
                        None,
                    );
                    continue;
                }
            };
            entries.push((Key::Str(name.clone()), token));
        }
        Value::Object(Arc::new(entries))
    }

    #[allow(clippy::too_many_arguments)]
    fn token(
        &self,
        at: (u32, u32),
        namespace: &str,
        path: &[String],
        mut value: TokenValue,
        variable: bool,
        runtime: bool,
        registration: Option<Registration>,
    ) -> Value {
        // Written by hand: a module of tokens builds one of these for each, and `format!` costs more
        // than the copy.
        let mut identity =
            String::with_capacity(namespace.len() + path.iter().map(|part| part.len() + 1).sum::<usize>());
        identity.push_str(namespace);
        for part in path {
            identity.push('.');
            identity.push_str(part);
        }
        self.definitions.borrow_mut().catalogue.push(crate::TokenEntry {
            identity: identity.clone(),
            value: value.clone(),
            variable: variable || matches!(value, TokenValue::Modes { .. }),
            span: at,
            when: Vec::new(),
        });
        // A value the stylesheet cannot hold is refused where it is written. The token stays, so a use
        // of it is not a second error, but nothing writes the value: a use reads a custom property no
        // rule sets, as if the declaration were left out. An inlined token's text may be a part of a
        // value (one quote of a string), so what a part left open makes is judged where it is used.
        let refused = match &mut value {
            TokenValue::Plain(css) if !variable => {
                kirana_ir::style_end_outside_string(css).then_some(kirana_ir::STYLE_END)
            }
            value => normalize(value),
        };
        if let Some(refusal) = refused {
            self.report(Code::InvalidValue, at, format!("token {identity}: {}", refusal.reason), refusal.help);
        }
        // Modes always need a variable.
        let value = match value {
            TokenValue::Plain(css) if !variable && refused.is_none() => {
                return Value::Token(Arc::new(TokenRef { css, variable: None, identity, deps: Vec::new() }));
            }
            value => value,
        };
        let mut parts: Vec<&str> = vec![self.ctx.package, namespace];
        parts.extend(path.iter().map(String::as_str));
        let name = self.ctx.names.token_variable(&parts);
        let text = match &value {
            TokenValue::Plain(css) => css.clone(),
            TokenValue::Modes { light, dark } => [light.as_str(), " ", dark.as_str()].concat(),
        };
        let definition = Arc::new(TokenDef {
            variable: name.clone(),
            value,
            identity: identity.clone(),
            deps: self.deps_in(&text),
            registration,
            runtime,
            when: Vec::new(),
        });
        let unset = matches!(&definition.value, TokenValue::Plain(css) if css.is_empty());
        if refused.is_none() {
            self.definitions.borrow_mut().tokens.push(definition);
        }
        Value::Token(Arc::new(TokenRef {
            css: ["var(", &name, if unset { ",)" } else { ")" }].concat(),
            variable: Some(name),
            identity,
            deps: Vec::new(),
        }))
    }

    fn define_theme(&self, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        let [(group @ Value::Object(_), _), (Value::Object(overrides), _), ..] = arguments else {
            return self.not_evaluable(span, "defineTheme(tokens, overrides) takes a token group and an object");
        };
        let mut declarations = Vec::new();
        self.overrides(group, overrides, span, Overrides::Theme, &mut declarations);
        // A theme that sets nothing is a style with no entries: no class to write, no rule to emit.
        if declarations.is_empty() {
            return Value::Handle(Arc::new(Handle::default()));
        }
        let canonical = canonical::text(&declarations);
        let class = self.ctx.names.named('t', &[self.ctx.package, &canonical]);
        let deps = self.deps_in(&canonical);
        let definition = Arc::new(ThemeDef { class: class.clone(), declarations, deps });
        Value::Handle(Arc::new(Handle {
            markers: vec![class],
            marker_deps: vec![kirana_ir::Dep::Theme(definition)],
            ..Handle::default()
        }))
    }

    /// The custom properties `overrides` sets, each with its value, for the tokens of `group` it
    /// names: what a theme declares on its element, and what `when` declares on the root.
    fn overrides(
        &self,
        group: &Value,
        overrides: &[(Key, Value)],
        span: (u32, u32),
        by: Overrides,
        out: &mut Vec<(String, TokenValue)>,
    ) {
        let (cannot, value_of, help) = match by {
            Overrides::Theme => ("a theme cannot override it", "theme value", None),
            Overrides::When => (
                "`when` cannot give it another value",
                "`when` value",
                Some("write `when` as a function: it is given the group, `when: (tokens) => ({ … })`"),
            ),
        };
        for (key, value) in overrides {
            let Key::Str(name) = key else { continue };
            match group.get(name) {
                Some(Value::Token(token)) => {
                    let Some(variable) = &token.variable else {
                        self.report(
                            Code::TokenNotVariable,
                            span,
                            format!("{} is not a variable token, so {cannot}", token.identity),
                            Some("declare the token with `variable: true`"),
                        );
                        continue;
                    };
                    let mut token_value = match (
                        value.get("light").and_then(css_text),
                        value.get("dark").and_then(css_text),
                        css_text(value),
                    ) {
                        (Some(light), Some(dark), _) if is_color(&light) && is_color(&dark) => {
                            TokenValue::Plain(format!("light-dark({light}, {dark})"))
                        }
                        (Some(light), Some(dark), _) => TokenValue::Modes { light, dark },
                        (_, _, Some(plain)) => TokenValue::Plain(plain),
                        _ => {
                            let what = format!("{value_of} for {}", token.identity);
                            if !self.reads_own_call(value, self.entry_span(key, span), &what, help) {
                                self.report(Code::InvalidValue, span, format!("{what} is not a CSS value"), None);
                            }
                            continue;
                        }
                    };
                    // Refused as a token's own value is; the theme leaves the token as it is.
                    if let Some(refusal) = normalize(&mut token_value) {
                        self.report(
                            Code::InvalidValue,
                            self.entry_span(key, span),
                            format!("{value_of} for {}: {}", token.identity, refusal.reason),
                            refusal.help,
                        );
                        continue;
                    }
                    out.push((variable.clone(), token_value));
                }
                Some(inner @ Value::Object(_)) => match value {
                    Value::Object(nested) => self.overrides(inner, nested, span, by, out),
                    _ => self.report(
                        Code::InvalidValue,
                        span,
                        format!("{name} is a token group; override its tokens"),
                        None,
                    ),
                },
                _ => self.report(
                    Code::UnknownToken,
                    span,
                    format!("the token group has no token {name:?}"),
                    nearest_key(group, name).as_deref(),
                ),
            }
        }
    }

    fn recipe(&self, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        let Some((config @ Value::Object(written), _)) = arguments.first() else {
            return self.not_evaluable(span, "recipe() takes a configuration object");
        };
        if !config.is_static() {
            return self.not_evaluable(span, "a recipe definition must be static");
        }
        let slots: Option<Vec<String>> = match config.get("slots") {
            Some(Value::Array(items)) => Some(items.iter().filter_map(ops::to_string).collect()),
            _ => None,
        };
        let slot_styles = |value: Option<&Value>| -> Vec<Handle> {
            match (&slots, value) {
                (None, value) => vec![value.map_or_else(Handle::default, |value| self.static_style(value, span))],
                (Some(names), Some(Value::Object(entries))) => {
                    for (key, _) in entries.iter() {
                        if let Key::Str(key) = key
                            && !names.iter().any(|name| name == &**key)
                        {
                            let help = kirana_shared::nearest(key, names.iter().map(String::as_str))
                                .map(kirana_shared::did_you_mean);
                            self.report(
                                Code::UnknownSlot,
                                span,
                                format!("the recipe has no slot {key:?}"),
                                help.as_deref(),
                            );
                        }
                    }
                    names
                        .iter()
                        .map(|name| {
                            self.missed_entry(entries, name, &|| format!("its `{name}` slot adds no style"));
                            value
                                .and_then(|value| value.get(name))
                                .map_or_else(Handle::default, |value| self.static_style(value, span))
                        })
                        .collect()
                }
                (Some(names), _) => vec![Handle::default(); names.len()],
            }
        };
        self.missed_entry(written, "base", &|| "the recipe's `base` adds no style".to_owned());
        let base = slot_styles(config.get("base"));
        let mut variants = Vec::new();
        if let Some(Value::Object(groups)) = config.get("variants") {
            for (group, options) in groups.iter() {
                let (Key::Str(group), Value::Object(options)) = (group, options) else { continue };
                let options = options
                    .iter()
                    .filter_map(|(option, style)| match option {
                        Key::Str(option) => {
                            self.report_missed(option, style, &|| {
                                format!("the `{option}` option of `{group}` adds no style")
                            });
                            Some((option.to_string(), slot_styles(Some(style))))
                        }
                        _ => None,
                    })
                    .collect();
                variants.push((group.to_string(), options));
            }
        }
        let known = |group: &str, option: &str| {
            variants.iter().any(|(name, options): &(String, Vec<(String, Vec<Handle>)>)| {
                name == group && options.iter().any(|(candidate, _)| candidate == option)
            })
        };
        // A selection that is `undefined` is left out: a default then has none, and a compound
        // variant applies whatever that variant is.
        let selections = |value: &Value, compound: bool| -> Vec<(String, String)> {
            let Value::Object(entries) = value else { return Vec::new() };
            entries
                .iter()
                .filter_map(|(key, value)| match (key, ops::to_string(value)) {
                    (Key::Str(key), _) if &**key == "css" => {
                        self.report_missed(key, value, &|| "`css` adds no style".to_owned());
                        None
                    }
                    (Key::Str(key), Some(option)) if !matches!(value, Value::Undefined) => {
                        if !known(key, &option) {
                            self.report(
                                Code::UnknownVariant,
                                span,
                                format!("variant {key:?} has no option {option:?}"),
                                variant_help(&variants, key, &option).as_deref(),
                            );
                        }
                        Some((key.to_string(), option))
                    }
                    (Key::Str(key), _) if matches!(value, Value::Undefined) => {
                        self.report_missed(key, value, &|| {
                            if compound {
                                format!("the compound variant leaves `{key}` out and applies whatever `{key}` is")
                            } else {
                                format!("`{key}` has no default")
                            }
                        });
                        None
                    }
                    _ => None,
                })
                .collect()
        };
        let compounds = match config.get("compoundVariants") {
            Some(Value::Array(items)) => {
                items.iter().map(|item| (selections(item, true), slot_styles(item.get("css")))).collect()
            }
            _ => Vec::new(),
        };
        let defaults = config.get("defaultVariants").map(|value| selections(value, false)).unwrap_or_default();
        Value::Recipe(Arc::new(Recipe { slots, base, variants, compounds, defaults }))
    }

    pub(crate) fn recipe_call(&self, recipe: &Recipe, call: &CallExpression<'a>) -> Value {
        let span = sp(call.span);
        let arguments = self.arguments(call);
        let options = match arguments.first() {
            None => Some(Vec::new()),
            Some((value @ Value::Object(entries), _)) if value.is_static() => Some(
                entries
                    .iter()
                    .filter_map(|(key, value)| match (key, value) {
                        // The group's default, as the runtime reads them (`options[group] ?? default`).
                        (_, Value::Undefined | Value::Null) => None,
                        (Key::Str(key), value) => ops::to_string(value).map(|option| (key.to_string(), option)),
                        _ => None,
                    })
                    .collect(),
            ),
            _ => None,
        };
        let Some(options) = options else {
            self.report(
                Code::DynamicVariant,
                span,
                "variant options are chosen at runtime from the recipe's table",
                None,
            );
            return Value::Dynamic(Arc::new(Dynamic::Open(span)));
        };
        match recipe.resolve(&options) {
            Ok(handles) => match &recipe.slots {
                None => Value::Handle(Arc::new(handles.into_iter().next().expect("one slot"))),
                Some(names) => Value::Object(Arc::new(
                    names
                        .iter()
                        .zip(handles)
                        .map(|(name, handle)| (Key::Str(Arc::from(name.as_str())), Value::Handle(Arc::new(handle))))
                        .collect(),
                )),
            },
            Err(message) => {
                let help = options.iter().find_map(|(group, option)| variant_help(&recipe.variants, group, option));
                self.report(Code::UnknownVariant, span, message, help.as_deref());
                Value::unknown("variant")
            }
        }
    }
}

impl Evaluator<'_, '_, '_> {
    /// [`Evaluator::report_missed`] for the entry `name` of `entries`, the one a read of it finds.
    fn missed_entry(&self, entries: &[(Key, Value)], name: &str, outcome: &dyn Fn() -> String) {
        if let Some((Key::Str(key), value)) = entries.iter().rev().find(|(key, _)| key.as_str() == Some(name)) {
            self.report_missed(key, value, outcome);
        }
    }
}

/// The variant group, or the option of a known group, nearest to a misspelt one.
fn variant_help<T>(variants: &[(String, Vec<(String, T)>)], group: &str, option: &str) -> Option<String> {
    match variants.iter().find(|(name, _)| name == group) {
        Some((_, options)) => kirana_shared::nearest(option, options.iter().map(|(name, _)| name.as_str()))
            .map(kirana_shared::did_you_mean),
        None => kirana_shared::nearest(group, variants.iter().map(|(name, _)| name.as_str()))
            .map(kirana_shared::did_you_mean),
    }
}

/// The key of a token group nearest to a misspelt token name.
pub(crate) fn nearest_key(group: &Value, name: &str) -> Option<String> {
    kirana_shared::nearest(name, group.keys()).map(kirana_shared::did_you_mean)
}

/// A token's or a theme's value as CSS text, when it is a string, a number or a token.
fn css_text(value: &Value) -> Option<String> {
    match value {
        Value::Str(_) | Value::Number(_) | Value::Token(_) => ops::css_text(value),
        _ => None,
    }
}

/// Writes a token's value in the form a property's value has (KRN-CAS-009), in each of its modes, or
/// says why the stylesheet cannot hold it.
fn normalize(value: &mut TokenValue) -> Option<Refusal> {
    let texts = match value {
        TokenValue::Plain(css) => [Some(css), None],
        TokenValue::Modes { light, dark } => [Some(light), Some(dark)],
    };
    for css in texts.into_iter().flatten() {
        match value_text(css) {
            Ok(Cow::Borrowed(_)) => {}
            Ok(Cow::Owned(normal)) => *css = normal,
            Err(refusal) => return Some(refusal),
        }
    }
    None
}

/// The attributes the handles in `value` claim (`own()`), each once.
fn claimed_by(value: &Value, claims: &mut Vec<String>) {
    match value {
        Value::Handle(handle) => {
            for attribute in &handle.own {
                if !claims.contains(attribute) {
                    claims.push(attribute.clone());
                }
            }
        }
        Value::Array(items) => items.iter().for_each(|item| claimed_by(item, claims)),
        _ => {}
    }
}

impl Evaluator<'_, '_, '_> {
    /// `own("data-side", …)`: a handle with no styles that claims the attributes its component writes
    /// itself. A style built on it treats a key on one as the component's, though a
    /// library's vocabulary names it too, as `conditions.ownAttributes` does for the whole project.
    fn own(&self, arguments: &[(Value, (u32, u32))], span: (u32, u32)) -> Value {
        let mut handle = Handle::default();
        for (value, at) in arguments {
            match value {
                Value::Str(name) if kirana_ir::is_attribute_name(name) => {
                    if !handle.own.iter().any(|own| own == &**name) {
                        handle.own.push(name.to_string());
                    }
                }
                _ => self.report(
                    Code::InvalidValue,
                    *at,
                    "own() takes attribute names, such as \"data-side\"",
                    Some("name the attribute, not a selector: own(\"data-side\")"),
                ),
            }
        }
        if arguments.is_empty() {
            self.report(Code::InvalidValue, span, "own() needs at least one attribute name", None);
        }
        Value::Handle(Arc::new(handle))
    }
}
