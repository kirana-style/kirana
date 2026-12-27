//! Building handles from style objects (KRN-API-001, KRN-CAS-001, KRN-CAS-004) and style parts
//! from handle expressions (KRN-DYN-002, KRN-DYN-003).

use std::sync::Arc;

use kirana_cascade::{
    DeclarationError, DeclarationWarning, Declared, Expanded, RawValue, WritePlan, breadth, declare_with,
    inset_beside_translate, joint_removal, longhands_of, mixed_logical_physical, prepare_set, removal, write_plan,
};
use kirana_css_data::PropertyRank::Shorthand;
use kirana_css_data::grammar::Takes;
use kirana_css_data::media::FeatureMiss;
use kirana_diagnostics::Code;
use kirana_ir::{
    AtomValue, Condition, ConditionSet, Dep, Dynamic, EntryKey, Handle, Key, Op, Property, StylePart, Target, Value,
    ambiguous_pairs, condition_key_set, parse_condition_key,
};
use kirana_shared::FxHashSet;

use crate::eval::{DYNAMIC_SPREAD, Evaluator, PlainObject, RuntimePart};

/// Style parts in merge order, with adjacent static handles merged at build time.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Parts(pub Vec<StylePart>);

impl Parts {
    /// Adds a handle built for this style: merged into the last static part, its operations moving.
    fn push_static(&mut self, handle: Handle) {
        // An `own()` handle renders nothing but carries its claim on.
        if handle.is_empty() && handle.own.is_empty() {
            return;
        }
        match self.0.last_mut() {
            Some(StylePart::Static(last)) => Arc::make_mut(last).absorb(handle),
            _ => self.0.push(StylePart::Static(Arc::new(handle))),
        }
    }

    /// Adds a handle another value holds (`cx(card)`, `sx={card}`): merged into the last static part,
    /// or, where it starts one, shared rather than copied.
    fn push_shared(&mut self, handle: &Arc<Handle>) {
        if handle.is_empty() && handle.own.is_empty() {
            return;
        }
        match self.0.last_mut() {
            Some(StylePart::Static(last)) => Arc::make_mut(last).merge(handle),
            _ => self.0.push(StylePart::Static(handle.clone())),
        }
    }

    fn push(&mut self, part: StylePart) {
        match part {
            StylePart::Static(handle) => match Arc::try_unwrap(handle) {
                Ok(handle) => self.push_static(handle),
                Err(shared) => self.push_shared(&shared),
            },
            other => self.0.push(other),
        }
    }

    /// The single static handle (empty when there are no parts), if the parts are static.
    pub fn static_handle(&self) -> Option<Arc<Handle>> {
        match self.0.as_slice() {
            [] => Some(Arc::default()),
            [StylePart::Static(handle)] => Some(handle.clone()),
            _ => None,
        }
    }

    /// [`Parts::static_handle`] taken out of the parts, copied only when another value shares it.
    pub(crate) fn into_static_handle(self) -> Option<Handle> {
        match <[StylePart; 1]>::try_from(self.0) {
            Ok([StylePart::Static(handle)]) => Some(Arc::unwrap_or_clone(handle)),
            Ok(_) => None,
            Err(parts) => parts.is_empty().then(Handle::default),
        }
    }

    /// A handle value, or a dynamic style value.
    pub(crate) fn into_value(self) -> Value {
        match <[StylePart; 1]>::try_from(self.0) {
            // A handle built here gives back the room each of its lists grew, as a copy would have,
            // without copying its operations. A session keeps values (up to 16,384 literal styles),
            // so that room is memory held: 6 MB across a 40,000-edit session. Another value's handle,
            // untouched, is shared as it is.
            Ok([StylePart::Static(handle)]) => Value::Handle(match Arc::try_unwrap(handle) {
                Ok(mut built) => {
                    built.shrink_to_fit();
                    Arc::new(built)
                }
                Err(shared) => shared,
            }),
            Ok([part]) => Value::Dynamic(Arc::new(Dynamic::Style(vec![part]))),
            Err(parts) if parts.is_empty() => Value::Handle(Arc::new(Handle::default())),
            Err(parts) => Value::Dynamic(Arc::new(Dynamic::Style(parts))),
        }
    }
}

/// How strings are treated where handles are expected.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Strings {
    /// `sx`: a string is the reserved utility surface (KRN-API-012).
    Utility,
    /// `cx` / `props`: a string is a foreign class name passed through at runtime.
    ClassName,
}

impl<'a> Evaluator<'_, 'a, '_> {
    /// The style parts of an `sx` attribute value: strings are the reserved utility surface.
    pub fn sx_parts(&self, expression: &oxc_ast::ast::Expression<'a>) -> Parts {
        let mut parts = Parts::default();
        let span = crate::eval::sp(oxc_span::GetSpan::span(expression));
        if self.interpolated_utility(expression) {
            return parts;
        }
        self.push_handle_value(&self.eval(expression), span, &mut parts, Strings::Utility);
        parts
    }

    /// Reports a template literal with substitutions where `sx` takes a value: a utility string must
    /// be known at build time, and at run time it would pass through as meaningless class names.
    fn interpolated_utility(&self, expression: &oxc_ast::ast::Expression<'a>) -> bool {
        use oxc_ast::ast::{ArrayExpressionElement, Expression, LogicalOperator};
        match expression {
            Expression::TemplateLiteral(template) if !template.expressions.is_empty() => {
                self.report(
                    Code::UtilityNotStatic,
                    crate::eval::sp(template.span),
                    "a utility string must be written out: interpolated utilities cannot compile",
                    Some("write the values as an object — css({ paddingInline: n }) — or pick between whole strings"),
                );
                true
            }
            Expression::ParenthesizedExpression(inner) => self.interpolated_utility(&inner.expression),
            Expression::ArrayExpression(array) => {
                // Every element, not the first found: each interpolated string is its own report.
                let mut found = false;
                for element in array.elements.iter().filter_map(ArrayExpressionElement::as_expression) {
                    found |= self.interpolated_utility(element);
                }
                found
            }
            Expression::ConditionalExpression(conditional) => {
                self.interpolated_utility(&conditional.consequent) | self.interpolated_utility(&conditional.alternate)
            }
            Expression::LogicalExpression(logical) if logical.operator == LogicalOperator::And => {
                self.interpolated_utility(&logical.right)
            }
            _ => false,
        }
    }

    /// The style parts of a string `sx` (`sx="px-4"`): the utility surface (KRN-API-012).
    pub fn utility_parts(&self, text: &str, span: (u32, u32)) -> Parts {
        let mut parts = Parts::default();
        self.push_handle_value(&Value::str(text), span, &mut parts, Strings::Utility);
        parts
    }

    /// The style parts of `cx()` or `props()` arguments: strings pass through as class names.
    pub fn call_parts(&self, call: &oxc_ast::ast::CallExpression<'a>) -> Parts {
        let mut parts = Parts::default();
        for (value, span) in self.arguments(call) {
            self.push_handle_value(&value, span, &mut parts, Strings::ClassName);
        }
        parts
    }

    /// Converts a handle-position value (an `sx` value, a `cx` argument) into style parts.
    pub(crate) fn push_handle_value(&self, value: &Value, span: (u32, u32), parts: &mut Parts, strings: Strings) {
        match value {
            Value::Handle(handle) => parts.push_shared(handle),
            Value::Null | Value::Undefined | Value::Bool(_) => {}
            Value::Array(items) => items.iter().for_each(|item| self.push_handle_value(item, span, parts, strings)),
            Value::Dynamic(dynamic) => match &**dynamic {
                Dynamic::Open(open) => match self.plain_objects.borrow().get(open) {
                    Some(PlainObject { builder, stopped_at: None }) => self.report(
                        Code::NotEvaluable,
                        span,
                        format!(
                            "{builder} builds a plain object at runtime, which no merge can apply: a style must be written out to compile"
                        ),
                        Some("write the declarations in css({ … }), or pass a handle css() made"),
                    ),
                    // A helper of the project's own, with where the compiler stopped folding it.
                    Some(PlainObject { builder, stopped_at: Some(stopped_at) }) => self.report(
                        Code::NotEvaluable,
                        span,
                        format!(
                            "{builder} builds a plain object at runtime, which no merge can apply: the compiler stops at {stopped_at}"
                        ),
                        Some("write the declarations in css({ … }), or make the helper one `return` of values the compiler folds"),
                    ),
                    // An object with a key or spread decided at runtime is not a handle either.
                    None => match self.runtime_reason(value) {
                        Some(reason) => self.report_unknown(&reason, span),
                        None => parts.push(StylePart::Runtime(*open)),
                    },
                },
                Dynamic::Spread(span) => parts.push(StylePart::Spread(*span)),
                Dynamic::Style(inner) => inner.iter().cloned().for_each(|part| parts.push(part)),
                Dynamic::Conditional { span, test, consequent, alternate } => {
                    let branch = |value: &Value| match value {
                        // `open && "bg-muted"`: a utility string in either branch is lowered too.
                        Value::Str(_) if strings == Strings::Utility => {
                            let mut lowered = Parts::default();
                            self.push_handle_value(value, *span, &mut lowered, strings);
                            lowered.into_static_handle()
                        }
                        other => static_handle(other),
                    };
                    match (branch(consequent), branch(alternate)) {
                        (Some(consequent), Some(alternate)) => {
                            parts.push(StylePart::Conditional { test: *test, consequent, alternate });
                        }
                        _ => parts.push(StylePart::Runtime(*span)),
                    }
                }
            },
            Value::Str(_) if strings == Strings::ClassName => parts.push(StylePart::Runtime(span)),
            Value::Str(text) => match self.utility_object(text, span) {
                Some((handles, object)) => {
                    for handle in &handles {
                        self.push_handle_value(handle, span, parts, strings);
                    }
                    self.push_css_argument(&object, span, parts);
                }
                None => self.report(
                    Code::UtilitySurfaceDisabled,
                    span,
                    "string `sx` values need a utility grammar",
                    Some(
                        "add a preset that declares one (`import scales from \"@kirana-style/preset-scales/preset\"`, \
                         then `presets: [scales()]`), or write css({ … })",
                    ),
                ),
            },
            Value::Object(_) => self.report(
                Code::UnsupportedSyntax,
                span,
                "a style object must be compiled with css() before it is applied",
                Some("wrap the object: css({ … })"),
            ),
            Value::Unknown(reason) => self.report_unknown(reason, span),
            _ => self.report(Code::UnsupportedSyntax, span, "this value is not a style handle", None),
        }
    }

    pub(crate) fn report_unknown(&self, reason: &str, span: (u32, u32)) {
        if reason == crate::helpers::REPORTED {
            return;
        }
        if let Some(part) = RuntimePart::read(reason) {
            // Where it is written, when that is this module; else where the style uses it.
            let (span, from) =
                if part.file == self.ctx.file { (part.span, part.origin) } else { (span, Some(part.file)) };
            if part.kind == DYNAMIC_SPREAD {
                self.report_helps(
                    Code::DynamicSpread,
                    span,
                    match from {
                        None => "a spread in a style must be known at build time".to_owned(),
                        Some(file) => format!(
                            "a spread in a style must be known at build time: this object, from {file}, spreads a runtime value"
                        ),
                    },
                    &[part.why, Some("declare the properties explicitly instead of spreading a runtime object")]
                        .into_iter()
                        .flatten()
                        .collect::<Vec<_>>(),
                );
            } else {
                self.report(
                    Code::DynamicKey,
                    span,
                    match from {
                        None => "a property or condition key must be known at build time".to_owned(),
                        Some(file) => format!(
                            "a property or condition key must be known at build time: this object, from {file}, has one decided at runtime"
                        ),
                    },
                    Some("use a fixed key, or move the choice into a conditional value"),
                );
            }
        } else {
            // A function's reason goes on with where folding it stopped, which matters to its calls.
            let reason = reason.lines().next().unwrap_or_default();
            self.report(
                Code::NotEvaluable,
                span,
                format!("this value cannot be evaluated at build time ({reason})"),
                None,
            );
        }
    }

    /// Builds a style from a `css()` argument.
    pub(crate) fn push_css_argument(&self, value: &Value, span: (u32, u32), parts: &mut Parts) {
        match value {
            Value::Object(entries) => {
                let mut built = Parts::default();
                let outer = self.fresh_path();
                let around = self.argument.replace(span);
                self.style_object(entries, &Target::Element, &ConditionSet::default(), span, &mut built);
                self.argument.set(around);
                self.restore_path(outer);
                for part in &built.0 {
                    if let StylePart::Static(handle) = part {
                        self.check_handle(handle, entries, span);
                    }
                }
                built.0.into_iter().for_each(|part| parts.push(part));
            }
            Value::Str(_) => self.report(
                Code::UnsupportedSyntax,
                span,
                "css() takes style objects and handles, not strings",
                Some("write the declarations as an object"),
            ),
            other => self.push_handle_value(other, span, parts, Strings::ClassName),
        }
    }

    /// The project's own attributes (`conditions.ownAttributes`) with those a handle claims.
    fn owned<'s>(&'s self, claimed: &[String]) -> std::borrow::Cow<'s, [String]> {
        let project = &self.ctx.config.conditions.own_attributes;
        if claimed.is_empty() {
            return std::borrow::Cow::Borrowed(project);
        }
        let mut own = project.clone();
        own.extend(claimed.iter().filter(|name| !project.contains(name)).cloned());
        std::borrow::Cow::Owned(own)
    }

    /// What a caller's `sx` value loses to a component's own styles on the element the component
    /// applies it to (`root`, merged first): the component's physical sides that win over the
    /// caller's logical ones there, or the reverse, as `(the component's sides, the caller's)`.
    /// Nothing when the value is not known at build time or nothing is lost.
    pub fn beaten_sides(&self, root: Handle, caller: &Value) -> Option<(Vec<String>, Vec<String>)> {
        let caller = static_handle(caller)?;
        let (theirs, ours) = (covered(&root), covered(&caller));
        let mut merged = root;
        merged.absorb(caller);
        let (mut winners, mut losers) = (Vec::new(), Vec::new());
        for pair in mixed_logical_physical(&merged) {
            let (winner, loser) =
                if pair.winner == pair.logical { (pair.logical, pair.physical) } else { (pair.physical, pair.logical) };
            // Each side pairs with one other, so neither list repeats.
            if theirs.contains(&winner) && !ours.contains(&winner) && ours.contains(&loser) {
                winners.push(winner);
                losers.push(loser);
            }
        }
        (!winners.is_empty()).then_some((winners, losers))
    }

    /// What a caller's `sx` value leaves of a component's own styles on the element the component
    /// applies it to (`root`, merged first): each property the caller sets with one entry and no
    /// condition, and the component only under conditions, to another value, as
    /// `(property, the caller's value, the conditions)`. A merge replaces an entry, not a property,
    /// so the caller's value applies only outside them, and with no entry of the component's own to
    /// replace, nothing at the call shows that the component sets the property at all. A caller that
    /// replaces a default keeps the component's states as every merge does. Nothing when the value
    /// is not known at build time or the component keeps no such entry.
    pub fn kept_conditions(&self, root: &Handle, caller: &Value) -> Vec<(String, String, Vec<String>)> {
        let Some(caller) = static_handle(caller) else { return Vec::new() };
        let of = |key: &kirana_ir::EntryKey, plain: &kirana_ir::EntryKey| {
            key.target == kirana_ir::Target::Element && key.property == plain.property
        };
        // Written with a condition as well, the caller knows the property has several entries; over
        // an entry of the component's own, it replaces what it means to.
        let plain: Vec<_> = caller
            .entries()
            .filter(|(plain, _)| {
                of(plain, plain)
                    && plain.conditions.is_empty()
                    && !caller.entries().any(|(key, _)| of(key, plain) && !key.conditions.is_empty())
                    && root.entries().any(|(key, _)| of(key, plain))
                    && !root.entries().any(|(key, _)| of(key, plain) && key.conditions.is_empty())
            })
            .collect();
        // Most calls end here, with nothing merged.
        if plain.is_empty() {
            return Vec::new();
        }
        // What the caller removes (`"*": null`) is gone from the merge.
        let mut merged = root.clone();
        merged.merge(&caller);
        let mut kept = Vec::new();
        for (plain, value) in plain {
            let conditions: Vec<String> = merged
                .entries()
                .filter(|(key, theirs)| of(key, plain) && !key.conditions.is_empty() && theirs.css != value.css)
                .map(|(key, _)| key.conditions.canonical())
                .collect();
            if !conditions.is_empty() {
                kept.push((plain.property.name.to_string(), value.css.to_string(), conditions));
            }
        }
        kept
    }

    /// Warnings that need a whole merged handle.
    pub(crate) fn check_handle(&self, handle: &Handle, entries: &[(Key, Value)], span: (u32, u32)) {
        let own = self.owned(&handle.own);
        let declared = kirana_ir::Declared {
            groups: &self.ctx.config.conditions.exclusive,
            across: &self.ctx.config.conditions.exclusive_across,
            own: &own,
        };
        for (property, first, second) in ambiguous_pairs(handle, declared) {
            self.report(
                Code::AmbiguousPrecedence,
                self.written_span(entries, &property, span),
                format!("{property}: `{first}` and `{second}` have equal precedence and can match together"),
                Some("nest one condition inside the other to state which wins"),
            );
        }
        for pair in mixed_logical_physical(handle) {
            let message = if pair.equal {
                format!(
                    "{} and {} are both set with the same number of longhands; the physical property wins",
                    pair.logical, pair.physical
                )
            } else {
                let loser = if pair.winner == pair.logical { &pair.physical } else { &pair.logical };
                format!(
                    "{} and {} are both set; {loser} is written later but {} wins because it sets fewer longhands",
                    pair.logical, pair.physical, pair.winner
                )
            };
            // The side that loses is the one to look at; at equal counts that is the logical one.
            let loser = if pair.winner == pair.logical { &pair.physical } else { &pair.logical };
            let at = self.written_span(entries, loser, span);
            self.report(Code::MixedLogicalPhysical, at, message, Some("use one axis family on an element"));
        }
        for (inset, translate) in inset_beside_translate(handle) {
            self.report(
                Code::MixedLogicalPhysical,
                self.written_span(entries, &translate, span),
                format!(
                    "{inset} is logical but {translate} is physical: with dir=\"rtl\" the inset moves to the other side and the {translate} still pulls the same way"
                ),
                Some("use left or right for the inset, or give the translate its value under `:dir(rtl)` too"),
            );
        }
    }

    /// A value under one more condition key. A set holding two conditions Kirana knows never meet
    /// (two values of one attribute, a `conditions.exclusive` group, two libraries'
    /// `exclusiveAcross` vocabularies) matches no element, so its entries are left out, and the
    /// author is told once, at the key (D-105).
    #[allow(clippy::too_many_arguments)]
    fn nested(
        &self,
        name: &str,
        key: &Key,
        value: &Value,
        target: &Target,
        conditions: &ConditionSet,
        span: (u32, u32),
        parts: &mut Parts,
    ) {
        let own = self.owned(&self.claimed.borrow());
        let declared = kirana_ir::Declared {
            groups: &self.ctx.config.conditions.exclusive,
            across: &self.ctx.config.conditions.exclusive_across,
            own: &own,
        };
        if kirana_ir::unreachable_pair(conditions, declared).is_some() {
            // A pair only `exclusiveAcross` keeps apart is a style written once for several
            // libraries, as meant: left out without a word. Any other pair is a mistake.
            let alone = kirana_ir::Declared { across: &[], ..declared };
            if let Some((first, second)) = kirana_ir::unreachable_pair(conditions, alone) {
                // An entry written in this very style is dead wherever it is read; one of an object
                // declared apart may apply where another style reads it.
                let style = self.argument.get();
                let exact = self.recorded_span(key).is_some_and(|own| style.0 <= own.0 && own.1 <= style.1);
                self.report_entry(
                    Code::UnreachableEntry,
                    span,
                    exact,
                    format!("`{first}` and `{second}` never match one element together, so nothing here can apply"),
                    "it is left out of the stylesheet; write each state's value under its own key",
                );
            }
            return;
        }
        self.property(name, value, target, conditions, false, span, parts)
    }

    /// A pseudo-class nested under a `select` target reads the element carrying the style, not the
    /// target (D-061): `[select.child("a")]: { color: { ":hover": x } }` turns the link `x` while
    /// its parent is hovered. Said once per condition key, as an info: the parent's state is
    /// sometimes meant, and a key written with `&` before it (`"&:hover"`) says so without one
    /// (D-098).
    fn check_select_state(&self, parsed: &[Condition], target: &Target, span: (u32, u32)) {
        let Target::Contextual { child, selector, .. } = target else { return };
        let state: String = parsed
            .iter()
            .filter_map(|condition| match condition {
                Condition::Pseudo(text) => Some(text.as_str()),
                _ => None,
            })
            .collect();
        if state.is_empty() {
            return;
        }
        let call = if *child { "child" } else { "descendant" };
        // The key's selectors as written, which `&` goes before: `[data-open]:hover`.
        let written: String = parsed
            .iter()
            .filter(|condition| matches!(condition, Condition::Pseudo(_) | Condition::Attribute(_)))
            .map(Condition::canonical)
            .collect();
        self.report(
            Code::SelectStateOnParent,
            span,
            format!("`{state}` under select.{call}({selector:?}) is the state of this element, not of the {selector}"),
            Some(&format!(
                "for the {selector}'s own state, put it in the target: `[select.{call}({:?})]`; for this element's, write the key with `&` before it: `\"&{}\"`",
                format!("{selector}{state}"),
                written
            )),
        );
    }

    /// The span of the last top-level entry that writes `property` (kebab-case) itself or through a
    /// shorthand, or `fallback`.
    fn written_span(&self, entries: &[(Key, Value)], property: &str, fallback: (u32, u32)) -> (u32, u32) {
        entries
            .iter()
            .rev()
            .find(|(key, _)| {
                matches!(key, Key::Str(name) if kirana_shared::kebab_case(name) == property
                    || longhands_of(name).is_ok_and(|longhands| longhands.iter().any(|longhand| &*longhand.name == property)))
            })
            .map_or(fallback, |(key, _)| self.entry_span(key, fallback))
    }

    /// A static handle for a position that requires one (recipes, themes). Callers check that the
    /// definition is static, so every part is a static handle.
    pub(crate) fn static_style(&self, value: &Value, span: (u32, u32)) -> Handle {
        let mut parts = Parts::default();
        self.push_css_argument(value, span, &mut parts);
        parts.into_static_handle().unwrap_or_default()
    }

    fn style_object(
        &self,
        entries: &[(Key, Value)],
        target: &Target,
        conditions: &ConditionSet,
        span: (u32, u32),
        parts: &mut Parts,
    ) {
        let top = *target == Target::Element && conditions.is_empty();
        let mut joint = self.joint_removal(entries, target);
        for (index, (key, value)) in entries.iter().enumerate() {
            let _key = self.enter(key);
            let span = self.entry_span(key, span);
            if let Some((_, handle)) = joint.take_if(|(at, _)| *at == index) {
                self.push_removal(handle, parts);
            }
            match key {
                Key::Str(name) if name.starts_with("::") => {
                    let pseudo = name.split('(').next().unwrap_or(name);
                    // A functional pseudo-element's argument (`::part(label)`) is written as authored,
                    // so it may not end the `<style>` element (KRN-OUT-011).
                    if kirana_ir::style_end_outside_string(name) {
                        self.report(
                            Code::UnknownCondition,
                            span,
                            format!("{name:?}: {}", kirana_ir::STYLE_END_REASON),
                            Some(kirana_ir::STYLE_END_HELP),
                        );
                    } else if !kirana_css_data::is_pseudo_element(pseudo) {
                        let help = kirana_css_data::nearest_pseudo_element(pseudo).map(kirana_shared::did_you_mean);
                        self.report(
                            Code::UnknownCondition,
                            span,
                            format!("{name} is not a pseudo-element"),
                            help.as_deref(),
                        );
                    } else if let Value::Object(inner) = value {
                        let inner_target = match target {
                            Target::Element => Target::PseudoElement(name.to_string()),
                            Target::Contextual { child, selector, pseudo_element: None } => Target::Contextual {
                                child: *child,
                                selector: selector.clone(),
                                pseudo_element: Some(name.to_string()),
                            },
                            _ => {
                                self.report(Code::UnsupportedSyntax, span, "pseudo-elements cannot nest", None);
                                continue;
                            }
                        };
                        self.style_object(inner, &inner_target, conditions, span, parts);
                    } else {
                        self.report(Code::InvalidValue, span, format!("{name} takes a style object"), None);
                    }
                }
                Key::Select(select) => match (value, top) {
                    (Value::Object(inner), true) => self.style_object(inner, select, conditions, span, parts),
                    _ => self.report(
                        Code::UnsupportedContextualTarget,
                        span,
                        "select.* keys are top-level style keys whose value is a style object",
                        None,
                    ),
                },
                Key::Token(token) => match &token.variable {
                    Some(variable) => self.property(variable, value, target, conditions, true, span, parts),
                    None => self.report(
                        Code::TokenNotVariable,
                        span,
                        format!("{} is not a variable token, so it cannot be assigned", token.identity),
                        Some("declare the token with `variable: true`"),
                    ),
                },
                Key::Str(name) if &**name == "base" || &**name == "*" => self.report(
                    Code::UnknownProperty,
                    span,
                    format!("{name:?} belongs inside a property's conditional value"),
                    Some("write `property: { base: value, [condition]: value }`"),
                ),
                Key::Str(name) if name.starts_with([':', '[', '@']) => self.report(
                    Code::UnknownCondition,
                    self.computed_span(key).unwrap_or(span),
                    format!("{name:?} is a condition, and conditions nest inside property values"),
                    Some("write `property: { [condition]: value }`"),
                ),
                Key::Conditions(_) => self.report(
                    Code::UnknownCondition,
                    self.computed_span(key).unwrap_or(span),
                    "conditions nest inside property values",
                    Some("write `property: { [condition]: value }`"),
                ),
                Key::Str(name) => {
                    self.check_obsolete(name, key, span);
                    self.check_missing(name, value, None);
                    self.property(name, value, target, conditions, true, span, parts)
                }
            }
        }
    }

    /// `obsolete-property` for a property MDN marks obsolete that one current property replaces
    /// exactly (`gridGap`, `gap`), named as the key was written, camel or kebab case. The declaration
    /// is still written: browsers still apply the old name.
    fn check_obsolete(&self, name: &str, key: &Key, span: (u32, u32)) {
        let Some(replacement) = kirana_css_data::obsolete(&kirana_shared::kebab_case(name)) else { return };
        let written = if name.contains('-') {
            replacement.property.to_owned()
        } else {
            kirana_shared::camel_case(replacement.property)
        };
        let help = match replacement.value {
            Some(value) => format!("write `{written}`: {value}"),
            None => format!("write `{written}`, which means the same"),
        };
        let message = format!("{name} is obsolete, replaced by {written}");
        let exact = self.recorded_span(key).is_some();
        self.report_entry(Code::ObsoleteProperty, span, exact, message, &help);
    }

    /// `missing-key` for an entry skipped as `undefined` because its value, written as a member read
    /// in this module, found no key on a whole object (D-013): the author wrote a value there, and
    /// reading a key the object may lack is written otherwise (`?? undefined`). `property` is the
    /// property whose conditional value holds the entry, or `None` for the property's own entry.
    fn check_missing(&self, key: &Arc<str>, value: &Value, property: Option<&str>) {
        self.report_missed(key, value, &|| match property {
            Some(property) => format!("the `{key}` entry of `{property}` is skipped"),
            None => format!("`{key}` is skipped"),
        });
    }

    /// `missing-key` for the entry `key` of an object written in this module, when its value is
    /// `undefined` because it is written as a member read that found nothing ([`Missed`]): the
    /// message says why, from what was read, then `outcome`, what becomes of the entry. A keyframe,
    /// a recipe's variants and its selections report it as a style's entries do.
    pub(crate) fn report_missed(&self, key: &Arc<str>, value: &Value, outcome: &dyn Fn() -> String) {
        if *value != Value::Undefined {
            return;
        }
        let Some(missed) = self.missed(key) else { return };
        let read = &self.parsed.source[missed.span.0 as usize..missed.span.1 as usize];
        let (reason, nearest) = missed.reason();
        let message = format!("`{read}` is undefined: {reason}, so {}", outcome());
        let meant = format!("to leave it out on purpose, write `{read} ?? undefined`");
        let help: Vec<&str> = nearest.as_deref().into_iter().chain([meant.as_str()]).collect();
        self.report_helps(Code::MissingKey, missed.span, message, &help);
    }

    /// `unknown-media-feature` for each feature of a `@media`, `@container` or `@supports` condition
    /// key the browser would not know, or keyword its feature does not take, when one it knows is an
    /// edit or two away ([`kirana_ir::misspelt_features`]): the browser reads it as false, so the
    /// query never matches. A warning, since the feature may be newer than the data; the rule is
    /// still written.
    pub(crate) fn check_features(&self, key: &str, span: (u32, u32)) {
        let key = key.trim_start();
        let (kind, query) = if key.starts_with("@container") {
            ("container", "query")
        } else if key.starts_with("@supports") {
            ("supports", "condition")
        } else {
            ("media", "query")
        };
        for miss in kirana_ir::misspelt_features(key) {
            let (written, meant, what) = match miss {
                FeatureMiss::Name { written, meant } => (written, meant, format!("a {kind} feature")),
                FeatureMiss::Value { feature, written, meant } => (written, meant, format!("a value of `{feature}`")),
                FeatureMiss::Property { written, meant } => (written, meant, "a CSS property".to_owned()),
                FeatureMiss::Function { written, meant } => (written, meant, format!("a {kind} function")),
            };
            let message = format!("`{written}` is not {what}, so the {query} never matches");
            let help = kirana_shared::did_you_mean(meant);
            self.report(Code::UnknownMediaFeature, span, message, Some(&help));
        }
    }

    /// What the whole removals among `entries` remove together, and the entry it goes with.
    fn joint_removal(&self, entries: &[(Key, Value)], target: &Target) -> Option<(usize, Handle)> {
        let whole = |value: &Value| match value {
            Value::Null => true,
            Value::Object(inner) => {
                inner.iter().any(|(key, value)| matches!((key, value), (Key::Str(key), Value::Null) if &**key == "*"))
            }
            _ => false,
        };
        // Names that are not properties have no plan; their own entry reports them.
        let removals: Vec<(usize, Arc<WritePlan>)> = entries
            .iter()
            .enumerate()
            .filter_map(|(index, (key, value))| match key {
                Key::Str(name) if whole(value) => write_plan(name).ok().map(|plan| (index, plan)),
                _ => None,
            })
            .collect();
        let plans: Vec<&WritePlan> = removals.iter().map(|(_, plan)| &**plan).collect();
        joint_removal(&plans, target).map(|(first, handle)| (removals[first].0, handle))
    }

    /// One property's value. `top` is true for `prop: value` itself and false inside its conditional
    /// value object, where `null` removes a single entry rather than the whole property.
    #[allow(clippy::too_many_arguments)]
    fn property(
        &self,
        name: &str,
        value: &Value,
        target: &Target,
        conditions: &ConditionSet,
        top: bool,
        span: (u32, u32),
        parts: &mut Parts,
    ) {
        match value {
            Value::Undefined => {}
            Value::Null => {
                let Some(plan) = self.plan(name, span) else { return };
                let every = top && conditions.is_empty();
                self.push_removal(removal(&plan, target, conditions, every), parts);
            }
            Value::Object(entries) => {
                for (entry, inner) in entries.iter() {
                    let _key = self.enter(entry);
                    let span = self.entry_span(entry, span);
                    match entry {
                        Key::Str(key) if &**key == "base" => {
                            self.check_missing(key, inner, Some(name));
                            self.property(name, inner, target, conditions, false, span, parts)
                        }
                        Key::Str(key) if &**key == "*" => match inner {
                            Value::Null if conditions.is_empty() => {
                                if let Some(plan) = self.plan(name, span) {
                                    self.push_removal(removal(&plan, target, conditions, true), parts);
                                }
                            }
                            _ => self.report(
                                Code::InvalidValue,
                                span,
                                "`\"*\"` only accepts null, at the top of a property",
                                None,
                            ),
                        },
                        Key::Str(key) => {
                            // Under a target, `&` before a key says the element's own state is
                            // meant (D-098): the same conditions, without the info.
                            let contextual = matches!(target, Target::Contextual { .. });
                            let own = kirana_ir::own_state(key).filter(|_| contextual);
                            match condition_key_set(own.unwrap_or(key)) {
                                Ok(parsed) => {
                                    if own.is_none() && contextual {
                                        // In the order written, which the report quotes and a set does not keep.
                                        parse_condition_key(key)
                                            .iter()
                                            .for_each(|written| self.check_select_state(written, target, span));
                                    }
                                    self.check_features(key, span);
                                    self.check_missing(key, inner, Some(name));
                                    self.nested(name, entry, inner, target, &conditions.and(&parsed), span, parts)
                                }
                                Err(error) => {
                                    let error = kirana_ir::ConditionError { key: key.to_string(), ..error };
                                    let help = if contextual {
                                        kirana_ir::target_condition_help(key)
                                    } else {
                                        kirana_ir::condition_help(key)
                                    };
                                    self.report(Code::UnknownCondition, span, error.to_string(), help.as_deref());
                                }
                            }
                        }
                        Key::Conditions(parsed) => {
                            if self.refused_nearest(parsed, target, span) {
                                continue;
                            }
                            self.check_select_state(parsed, target, span);
                            self.record_relation_reads(parsed, span);
                            self.nested(name, entry, inner, target, &conditions.with(&parsed[..]), span, parts);
                        }
                        Key::Select(_) | Key::Token(_) => {
                            self.report(
                                Code::UnknownCondition,
                                span,
                                "only conditions may key a conditional value",
                                None,
                            );
                        }
                    }
                }
            }
            Value::Str(_)
            | Value::Number(_)
            | Value::Token(_)
            | Value::Keyframes(_)
            | Value::PositionTry(_)
            | Value::CounterStyle(_) => match self.declare_value(name, value) {
                Ok(expanded) => self.set_expanded(name, value, &expanded, target, conditions, span, parts),
                Err(error) => self.report_declaration(error, span),
            },
            Value::Fallbacks(members) => {
                if let Some(expanded) = self.fallbacks(name, members, span) {
                    self.set_expanded(name, value, &expanded, target, conditions, span, parts);
                }
            }
            Value::Dynamic(dynamic) => match &**dynamic {
                Dynamic::Conditional { span: whole, test, consequent, alternate } => {
                    let branch = |value: &Value| {
                        let mut inner = Parts::default();
                        self.property(name, value, target, conditions, top, span, &mut inner);
                        inner.into_static_handle()
                    };
                    match (branch(consequent), branch(alternate)) {
                        (Some(consequent), Some(alternate)) => {
                            parts.push(StylePart::Conditional { test: *test, consequent, alternate });
                        }
                        _ => self.bridge(name, *whole, target, conditions, parts),
                    }
                }
                Dynamic::Open(open) => self.bridge(name, *open, target, conditions, parts),
                Dynamic::Style(_) | Dynamic::Spread(_) => {
                    self.report(Code::InvalidValue, span, "a style handle is not a property value", None);
                }
            },
            Value::Unknown(reason) => self.report_unknown(reason, span),
            _ => self.report(Code::InvalidValue, span, format!("{name}: this value is not a CSS value"), None),
        }
    }

    /// Expands one CSS-bearing value of a property into its declarations.
    pub(crate) fn declare_value(&self, name: &str, value: &Value) -> Declared {
        let variables = |variable: &str| self.variable_values(variable);
        match value {
            Value::Number(number) => declare_with(name, RawValue::Number(*number), &variables),
            Value::Str(text) => declare_with(name, RawValue::Str(text), &variables),
            _ => {
                let text = crate::ops::to_string(value).expect("css-bearing values print");
                declare_with(name, RawValue::Str(&text), &variables)
            }
        }
    }

    /// A removal, recorded as written at the current path.
    fn push_removal(&self, mut handle: Handle, parts: &mut Parts) {
        handle.stamp(&self.written(None));
        parts.push_static(handle);
    }

    /// Writes expanded declarations as one handle part, recorded as `value` written at the current
    /// path.
    #[allow(clippy::too_many_arguments)]
    fn set_expanded(
        &self,
        name: &str,
        value: &Value,
        expanded: &Expanded,
        target: &Target,
        conditions: &ConditionSet,
        span: (u32, u32),
        parts: &mut Parts,
    ) {
        let plan = write_plan(name).expect("a declared property has a plan");
        let mut handle = Handle::default();
        let longhands = expanded.longhands();
        let atom = expanded
            .declarations
            .first()
            .filter(|(property, _)| property.rank == Shorthand)
            .map(|(property, _)| property.name.as_ref());
        prepare_set(&mut handle, &plan, target, conditions, atom, longhands);
        for (property, css) in &expanded.declarations {
            let key = EntryKey::new(target.clone(), property.clone(), conditions.clone());
            handle.apply(Op::Set(key, self.atom_value(css.clone(), longhands)));
        }
        for warning in &expanded.warnings {
            match warning {
                DeclarationWarning::Unsplittable { property } => {
                    // An unsplittable declaration is its one shorthand atom, whose text the report names.
                    let value_text = expanded.declarations.first().map_or("", |(_, css)| css);
                    self.report_unsplittable(property, value_text, span);
                }
                DeclarationWarning::NearMiss { property, written, keyword } => {
                    self.report_keyword(property, written, &kirana_shared::did_you_mean(keyword), span);
                }
                // A token's word is written where the token is declared, not here.
                DeclarationWarning::UnknownWord { .. } if matches!(value, Value::Token(_)) => {}
                DeclarationWarning::UnknownWord { property, written, takes } => {
                    self.report_keyword(property, written, &takes_help(takes), span);
                }
            }
        }
        handle.stamp(&self.written(Some(value)));
        parts.push_static(handle);
    }

    /// A `firstThatWorks` run (KRN-API-017): every member expands on its own, and each longhand
    /// carries all its members' values, preferred first. Members must expand to the same longhands,
    /// or the browser would keep a fallback for one longhand and the preferred value for another.
    pub(crate) fn fallbacks(&self, name: &str, members: &[Value], span: (u32, u32)) -> Option<Arc<Expanded>> {
        if name.starts_with("--") {
            self.report(
                Code::FallbackOnVariable,
                span,
                format!("{name} accepts any value, so the browser keeps the preferred one and never falls back"),
                Some("put the fallback where the variable is read: var(--name, fallback)"),
            );
        }
        let mut runs: Vec<Arc<Expanded>> = Vec::new();
        for member in members {
            match self.declare_value(name, member) {
                Ok(expanded) => runs.push(expanded),
                Err(error) => {
                    self.report_declaration(error, span);
                    return None;
                }
            }
        }
        let properties = |expanded: &Expanded| -> Vec<String> {
            expanded.declarations.iter().map(|(property, _)| property.name.to_string()).collect()
        };
        let first = properties(&runs[0]);
        if runs.iter().any(|run| properties(run) != first) {
            self.report(
                Code::InvalidFallback,
                span,
                format!("the values of firstThatWorks() set different longhands of {name}"),
                Some("give every value the same shape, or write the longhands separately"),
            );
            return None;
        }
        let mut combined = Arc::unwrap_or_clone(runs.remove(0));
        for (index, (_, css)) in combined.declarations.iter_mut().enumerate() {
            let mut joined = css.to_string();
            for run in &runs {
                joined.push(kirana_ir::FALLBACK_SEPARATOR);
                joined.push_str(&run.declarations[index].1);
            }
            *css = joined.into();
        }
        // Runs of the same longhands carry the same warnings, so the first run's stand for all. A
        // fallback is how newer CSS is written, so a word the data does not know is not reported.
        combined.warnings.retain(|warning| matches!(warning, DeclarationWarning::Unsplittable { .. }));
        Some(Arc::new(combined))
    }

    fn plan(&self, name: &str, span: (u32, u32)) -> Option<Arc<WritePlan>> {
        write_plan(name).map_err(|error| self.report_declaration(error, span)).ok()
    }

    /// An open value: one atom reading a custom property. A shorthand stays one shorthand atom, so
    /// a runtime value with several components (`"1px 2px"`) is valid too (D-045).
    fn bridge(&self, name: &str, value: (u32, u32), target: &Target, conditions: &ConditionSet, parts: &mut Parts) {
        let Some(plan) = self.plan(name, value) else { return };
        let property = if plan.longhands.len() > 1 {
            Property::shorthand(kirana_shared::kebab_case(name))
        } else {
            plan.longhands[0].clone()
        };
        let key = EntryKey::new(target.clone(), property, conditions.clone());
        let variable = self.ctx.names.bridge_variable(&key);
        let mut handle = Handle::default();
        let atom = (key.property.rank == Shorthand).then_some(key.property.name.as_ref());
        let longhands = atom.map_or(1, breadth);
        prepare_set(&mut handle, &plan, target, conditions, atom, longhands);
        handle.apply(Op::Set(key, AtomValue { css: format!("var({variable})").into(), deps: Vec::new(), longhands }));
        handle.stamp(&self.written(None));
        self.report(Code::DynamicBridged, value, format!("{name} is set at runtime through {variable}"), None);
        parts.push(StylePart::Bridge { handle, variable, value });
    }

    /// Records where each relation `conditions` read is first read in the module.
    fn record_relation_reads(&self, conditions: &[Condition], span: (u32, u32)) {
        let mut definitions = self.definitions.borrow_mut();
        for marker in conditions.iter().flat_map(read_markers) {
            if !definitions.relation_reads.iter().any(|(read, _)| read == marker) {
                definitions.relation_reads.push((marker.to_owned(), span));
            }
        }
    }

    /// `unsupported-contextual-target` for a `nearest()` read under a `select` target, and
    /// `unknown-condition` under a pseudo-element (D-136): a container query is answered for the
    /// element the rule styles, which there is the target or the pseudo-element, and the element
    /// carrying the style counts among its ancestors, so it would read its own anchor, or one inside
    /// it, rather than the nearest one above it.
    fn refused_nearest(&self, conditions: &[Condition], target: &Target, span: (u32, u32)) -> bool {
        if !conditions.iter().any(|condition| matches!(condition, Condition::Nearest { .. })) {
            return false;
        }
        match target {
            Target::Element => return false,
            Target::Contextual { selector, .. } => self.report(
                Code::UnsupportedContextualTarget,
                span,
                format!("a `nearest()` read cannot be written under a select target: the {selector} would read the nearest anchor above itself, which may be this element or one inside it"),
                Some("read the relation with `within()` here, or style the target on its own element"),
            ),
            Target::PseudoElement(name) => self.report(
                Code::UnknownCondition,
                span,
                format!("a `nearest()` read cannot be written under {name}: a pseudo-element reads the element that carries it, so an anchor would read its own state"),
                Some("read the relation with `within()` here, or give the pseudo-element's value a custom property this element sets"),
            ),
        }
        true
    }

    fn report_keyword(&self, property: &str, written: &str, help: &str, span: (u32, u32)) {
        let message = format!("{property}: `{written}` is not a keyword the CSS data has for it");
        self.report(Code::UnknownKeyword, span, message, Some(help));
    }

    /// Once per property and value in the module, with how many declarations write it: a
    /// codebase that writes `borderColor: "var(--divider)"` everywhere needs to read it once.
    fn report_unsplittable(&self, property: &str, value: &str, span: (u32, u32)) {
        self.report_repeated(
            Code::UnsplittableShorthand,
            span,
            format!("{property}: {value}"),
            |count| {
                let more = if count > 1 {
                    format!(" ({count} declarations in this module write {property}: {value})")
                } else {
                    String::new()
                };
                format!(
                    "{property} cannot be split, so it stays one shorthand atom; if a later style removes one of its \
                     longhands, the remaining longhands receive this whole value, which is only valid for a single \
                     component{more}"
                )
            },
            Some("write the longhands instead when a later style removes some of them"),
        );
    }

    pub(crate) fn report_declaration(&self, error: DeclarationError, span: (u32, u32)) {
        match error {
            DeclarationError::UnknownProperty { name } => {
                // A name near no known property may be one newer than the data, which the configuration
                // lists (D-135).
                let help = kirana_css_data::nearest_property(&name)
                    .map(|nearest| kirana_shared::did_you_mean(&nearest))
                    .or_else(|| {
                        let kebab = kirana_shared::kebab_case(&name);
                        kirana_css_data::is_property_name(&kebab).then(|| {
                            format!(
                                "if `{kebab}` is a CSS property newer than Kirana's data, list it in the \
                                 configuration: `extraProperties: [{kebab:?}]`"
                            )
                        })
                    });
                self.report(Code::UnknownProperty, span, format!("{name} is not a CSS property"), help.as_deref());
            }
            DeclarationError::InvalidValue { property, reason, nearest } => {
                let help = nearest.map(kirana_shared::did_you_mean);
                self.report(Code::InvalidValue, span, format!("{property}: {reason}"), help.as_deref());
            }
            DeclarationError::UnitlessLength { property, number } => self.report(
                Code::UnitlessLength,
                span,
                format!("{property} does not accept a bare number ({number})"),
                Some(&format!("write the unit, for example \"{number}px\"")),
            ),
        }
    }

    /// An atom value with the definitions its text refers to ([`Evaluator::deps_in`]).
    pub(crate) fn atom_value(&self, css: Arc<str>, longhands: u8) -> AtomValue {
        AtomValue { deps: self.deps_in(&css), css, longhands }
    }

    /// The declared values (one per mode) of a project variable token.
    pub(crate) fn variable_values(&self, variable: &str) -> Option<Vec<String>> {
        let Some(Dep::Token(token)) = self.deps_in(variable).into_iter().next() else { return None };
        Some(match &token.value {
            kirana_ir::TokenValue::Plain(value) => vec![value.clone()],
            kirana_ir::TokenValue::Modes { light, dark } => vec![light.clone(), dark.clone()],
        })
    }

    /// The variable tokens, keyframes, position-try fallbacks, view transitions and counter styles a
    /// piece of CSS text refers to.
    pub fn deps_in(&self, text: &str) -> Vec<Dep> {
        // One scan for the prefix; the kind letter after it says which marker, if any. Most values
        // name no definition, and a style module asks this for every value and every call it holds.
        let prefix = self.ctx.names.prefix.as_str();
        let bytes = text.as_bytes();
        let mut found: Vec<(usize, &str)> = Vec::new();
        let mut from = 0;
        while let Some(at) = find_from(bytes, prefix.as_bytes(), from) {
            from = at + 1;
            let Some(&letter) = bytes.get(at + prefix.len()) else { break };
            // Every class name starts with the prefix too, and a marker's letter follows few of them.
            if !matches!(letter, b'v' | b'f' | b'p' | b'w' | b'c') {
                continue;
            }
            let bridged = at >= 2 && &bytes[at - 2..at] == b"--";
            let Some(rank) = self
                .markers
                .iter()
                .position(|(marker, kind)| *kind as u8 == letter && marker.starts_with("--") == bridged)
            else {
                continue;
            };
            let start = if bridged { at - 2 } else { at };
            let hash = at + prefix.len() + 1;
            let end = hash + kirana_ir::NAME_HASH;
            let boundary = start == 0 || !bytes[start - 1].is_ascii_alphanumeric();
            if !boundary || end > text.len() || !bytes[hash..end].iter().all(u8::is_ascii_alphanumeric) {
                continue;
            }
            found.push((rank, &text[start..end]));
            from = end;
        }
        if !found.is_empty() {
            self.named.set(self.named.get() + 1);
        }
        // In the order the markers are listed, then the text's, each name once: a theme's text names
        // its tokens many times over, and a definition is compared by all it declares.
        // One name, as most values that name any have, is in order and named once already.
        if found.len() > 1 {
            found.sort_by_key(|(rank, _)| *rank);
            let mut named = FxHashSet::default();
            found.retain(|(_, name)| named.insert(*name));
        }
        let mut deps = Vec::new();
        for (rank, name) in found {
            let kind = self.markers[rank].1;
            let local = {
                let definitions = self.definitions.borrow();
                match kind {
                    'v' => definitions.tokens.iter().find(|token| token.variable == name).cloned().map(Dep::Token),
                    'f' => definitions.keyframes.iter().find(|frames| frames.name == name).cloned().map(Dep::Keyframes),
                    'p' => definitions
                        .position_tries
                        .iter()
                        .find(|fallback| fallback.name == name)
                        .cloned()
                        .map(Dep::PositionTry),
                    'c' => definitions
                        .counter_styles
                        .iter()
                        .find(|style| style.name == name)
                        .cloned()
                        .map(Dep::CounterStyle),
                    _ => definitions
                        .view_transitions
                        .iter()
                        .find(|transition| transition.class == name)
                        .cloned()
                        .map(Dep::ViewTransition),
                }
            };
            if let Some(dep) = local.or_else(|| self.host.lookup_dep(name)) {
                deps.push(dep);
            }
        }
        deps
    }
}

/// Where `needle` (never empty) first occurs in `text` at or after `from`. A scan for its first
/// byte, which most CSS text lacks, then a comparison: `str::find` prepares a substring searcher
/// on every call, which costs more than the scan on text as short as a value or a `css()` call, and
/// [`Evaluator::deps_in`] searches each of them.
fn find_from(text: &[u8], needle: &[u8], mut from: usize) -> Option<usize> {
    while let Some(offset) = text[from..].iter().position(|byte| *byte == needle[0]) {
        let at = from + offset;
        if text[at..].starts_with(needle) {
            return Some(at);
        }
        from = at + 1;
    }
    None
}

/// How many keywords a help names before it says there are more.
const KEYWORDS_NAMED: usize = 6;

/// What a property takes, for a word near no keyword it has: its keywords, a colour, or,
/// where it takes neither, its syntax.
fn takes_help(takes: &Takes) -> String {
    let named: Vec<String> = takes.keywords.iter().take(KEYWORDS_NAMED).map(|word| format!("`{word}`")).collect();
    let more = if takes.keywords.len() > KEYWORDS_NAMED { ", among others" } else { "" };
    match (named.is_empty(), takes.colour) {
        (true, true) => "it takes a colour".to_owned(),
        (true, false) => format!("it takes `{}`", takes.syntax),
        (false, true) => format!("it takes a colour, or a keyword: {}{more}", named.join(", ")),
        (false, false) => format!("its keywords: {}{more}", named.join(", ")),
    }
}

/// The longhands a handle's entries set, shorthands through theirs.
fn covered(handle: &Handle) -> Vec<String> {
    let mut names = Vec::new();
    for (key, _) in handle.entries() {
        match kirana_cascade::known_longhands(&key.property.name) {
            Some(longhands) if key.property.rank == Shorthand => {
                names.extend(longhands.iter().map(|longhand| longhand.name.to_string()));
            }
            _ => names.push(key.property.name.to_string()),
        }
    }
    names
}

/// The one handle a value applies when the build knows it: a handle, nothing, or an array of them
/// merged in order.
pub(crate) fn static_handle(value: &Value) -> Option<Handle> {
    match value {
        Value::Handle(handle) => Some((**handle).clone()),
        Value::Null | Value::Undefined | Value::Bool(false) => Some(Handle::default()),
        Value::Array(items) => items.iter().try_fold(Handle::default(), |mut merged, item| {
            merged.absorb(static_handle(item)?);
            Some(merged)
        }),
        _ => None,
    }
}

/// The relation conditions (for validation) a handle reads: where the reader is placed against each
/// relation's anchor. A `nearest()` read is placed as a `within()` read is (D-136).
pub fn relation_reads(handle: &Handle) -> Vec<(String, kirana_ir::RelationKind)> {
    let mut reads = Vec::new();
    for (key, _) in handle.entries() {
        for condition in key.conditions.conditions() {
            let (marker, kind) = match condition {
                Condition::Relation { marker, kind, .. } => (marker, *kind),
                Condition::Nearest { marker, .. } => (marker, kirana_ir::RelationKind::Within),
                _ => continue,
            };
            if !reads.contains(&(marker.clone(), kind)) {
                reads.push((marker.clone(), kind));
            }
        }
    }
    reads
}

/// The markers of every relation a condition reads (KRN-CAS-005, R1 and R2): a read's relation, and
/// each relation a `nearest()` read names in `outside`, whose anchors it reads too (D-136).
pub fn read_markers(condition: &Condition) -> Vec<&str> {
    match condition {
        Condition::Relation { marker, .. } => vec![marker],
        Condition::Nearest { marker, outside, .. } => {
            std::iter::once(marker).chain(outside).map(String::as_str).collect()
        }
        _ => Vec::new(),
    }
}

/// [`read_markers`] of every condition a handle's entries hold, each once.
pub fn read_relations(handle: &Handle) -> Vec<String> {
    let mut markers: Vec<String> = Vec::new();
    for (key, _) in handle.entries() {
        for marker in key.conditions.conditions().iter().flat_map(read_markers) {
            if !markers.iter().any(|read| read == marker) {
                markers.push(marker.to_owned());
            }
        }
    }
    markers
}

#[cfg(test)]
mod tests {
    use super::*;

    fn color(css: &str) -> Handle {
        let mut handle = Handle::default();
        let key = EntryKey::new(Target::Element, Property::longhand("color"), ConditionSet::default());
        handle.apply(Op::Set(key, AtomValue { css: css.into(), deps: vec![], longhands: 1 }));
        handle
    }

    /// A runtime key's or spread's reason reads back as written: a module under a scope (`@acme`)
    /// keeps its name whole, and an origin and a why come after it, each on its own line.
    #[test]
    fn a_runtime_part_reads_back_from_its_reason() {
        let part = RuntimePart {
            kind: crate::eval::DYNAMIC_KEY,
            span: (3, 9),
            file: "node_modules/@acme/ui/a.ts",
            origin: None,
            why: None,
        };
        let reason = part.reason();
        assert_eq!(&*reason, "dynamic key@3:9@node_modules/@acme/ui/a.ts\n\n");
        let read = RuntimePart::read(&reason).unwrap();
        assert_eq!((read.kind, read.span, read.file, read.origin), (part.kind, part.span, part.file, None));
        assert!(read.why.is_none());
        let anchored =
            RuntimePart { kind: DYNAMIC_SPREAD, file: "card.tsx", origin: Some("parts.ts"), ..part }.reason();
        let read = RuntimePart::read(&anchored).unwrap();
        assert_eq!((read.kind, read.file, read.origin), (DYNAMIC_SPREAD, "card.tsx", Some("parts.ts")));
        let explained = RuntimePart { why: Some("`parts.a` is known only at runtime"), ..part }.reason();
        let read = RuntimePart::read(&explained).unwrap();
        assert_eq!((read.origin, read.why), (None, Some("`parts.a` is known only at runtime")));
        assert!(RuntimePart::read("global").is_none());
    }

    #[test]
    fn a_handle_another_value_holds_is_shared_until_merged_into() {
        let held = Arc::new(color("red"));
        // Alone (`cx(card)`), the value is the very handle the other value holds.
        let mut parts = Parts::default();
        parts.push_shared(&held);
        assert!(matches!(parts.static_handle(), Some(handle) if Arc::ptr_eq(&handle, &held)));
        assert!(matches!(parts.into_value(), Value::Handle(value) if Arc::ptr_eq(&value, &held)));
        // Merged into, it is copied and the other value's stays as it was.
        let mut parts = Parts::default();
        parts.push(StylePart::Static(held.clone()));
        parts.push(StylePart::Static(Arc::new(color("blue"))));
        assert_eq!(parts.into_value(), Value::Handle(Arc::new(color("blue"))));
        assert_eq!(*held, color("red"));
        // An empty handle adds no part, whichever way it comes.
        let mut parts = Parts::default();
        parts.push_static(Handle::default());
        parts.push_shared(&Arc::default());
        assert!(parts.0.is_empty());
        // A handle built here is taken out without a copy, one shared with a copy.
        let mut parts = Parts::default();
        parts.push_static(color("green"));
        assert_eq!(parts.into_static_handle(), Some(color("green")));
        let mut parts = Parts::default();
        parts.push_shared(&held);
        assert_eq!(parts.into_static_handle(), Some(color("red")));
        assert_eq!(Parts::default().into_static_handle(), Some(Handle::default()));
        assert_eq!(Parts(vec![StylePart::Runtime((0, 1))]).into_static_handle(), None);
        assert_eq!(Parts(vec![StylePart::Runtime((0, 1)), StylePart::Spread((2, 3))]).into_static_handle(), None);
    }
}
