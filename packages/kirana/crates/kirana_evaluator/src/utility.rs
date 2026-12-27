//! The utility surface (KRN-API-012, `design-notes/utility-surface.md`): a string `sx` is lowered to
//! the style object a person would have written — scale values read through the same import
//! resolution a real `import` uses — and that object goes through the function `css()` uses, so
//! both forms produce the same atoms. The lowering itself is `kirana_utility`'s, shared with
//! `kirana-style migrate tailwind`; this renders its values as IR.

use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_ir::{Key, Value};
use kirana_utility::{Expr, Scales, Tree};

use crate::ImportName;
use crate::eval::{Evaluator, apply};
use crate::ops;

impl Scales for Evaluator<'_, '_, '_> {
    fn export(&self, module: &str, export: &str) -> Value {
        self.host.import(self.ctx.path, module, &ImportName::Named(export.to_owned()))
    }
}

/// A declaration under its conditions, its value rendered.
type Lowered = (Vec<String>, String, Value);

/// An expression's value: the token itself, or CSS text around it. `call` runs the function a
/// bracketed value goes through.
fn value_of(expr: Expr, call: &dyn Fn(&str, &str, Value) -> Value) -> Value {
    // A scale value is a string or a token, and `call` gives one, so its CSS text always exists.
    let text = |expr: Expr| ops::css_text(&value_of(expr, call)).unwrap_or_default();
    match expr {
        Expr::Text(text) => Value::str(text),
        Expr::Token { value, .. } => value,
        Expr::Call { module, export, argument } => call(&module, &export, value_of(*argument, call)),
        Expr::Negate(inner) => Value::str(format!("calc({} * -1)", text(*inner))),
        Expr::Alpha(inner, percent) => {
            Value::str(format!("color-mix(in oklab, {} {percent}%, transparent)", text(*inner)))
        }
        Expr::Concat(parts) => Value::str(parts.into_iter().map(text).collect::<String>()),
        // A pair still here after `kirana_utility::settle_pairs` is its value.
        Expr::Paired(inner) => value_of(*inner, call),
    }
}

/// A property's tree as the object literal `css()` would receive.
fn tree_value(tree: Tree<Value>) -> Value {
    if tree.conditions.is_empty() {
        return tree.base.unwrap_or(Value::Undefined);
    }
    let mut entries: Vec<(Key, Value)> = Vec::new();
    if let Some(base) = tree.base {
        entries.push((Key::Str(Arc::from("base")), base));
    }
    for (condition, tree) in tree.conditions {
        entries.push((Key::Str(Arc::from(condition.as_str())), tree_value(tree)));
    }
    Value::Object(Arc::new(entries))
}

impl Evaluator<'_, '_, '_> {
    /// What `export` of `module` makes of a bracketed value, as `css()` would read the call. One that
    /// gives no CSS value is reported, and the value stays as written.
    fn arbitrary(&self, module: &str, export: &str, argument: Value, span: (u32, u32)) -> Value {
        // An export that is no function was refused with its utility.
        if let Value::Function(descriptor) = Scales::export(self, module, export)
            && let Some(value) = apply(&descriptor, std::slice::from_ref(&argument), self, span)
            && ops::css_text(&value).is_some()
        {
            return value;
        }
        self.report(
            Code::UtilityUnsupported,
            span,
            format!("`{export}({:?})` gives no CSS value at build time", ops::css_text(&argument).unwrap_or_default()),
            Some("the function a scale's `arbitrary` names takes the value written and returns one"),
        );
        argument
    }

    /// Lowers a utility string to the handles it applies (`utilities.handles`, D-115) and the style
    /// object the rest stands for, reporting what cannot be lowered. `None` when no grammar is
    /// configured (the surface is disabled).
    pub(crate) fn utility_object(&self, text: &str, span: (u32, u32)) -> Option<(Vec<Value>, Value)> {
        let grammar = self.ctx.config.utilities.as_ref()?;
        let mut handles = Vec::new();
        // The element's own declarations, then each pseudo-element's, in first-seen order.
        let mut blocks: Vec<(Option<String>, Vec<Lowered>)> = vec![(None, Vec::new())];
        let mut declarations = Vec::new();
        for utility in kirana_utility::utilities(text) {
            match kirana_utility::handle(grammar, utility) {
                Ok(Some(source)) => {
                    match kirana_utility::export_value(self, source) {
                        Some(handle @ Value::Handle(_)) => handles.push(handle),
                        _ => self.report(
                            Code::UtilityUnsupported,
                            span,
                            format!("`{utility}`: `{}` is not a style handle", source.reference()),
                            Some("point `utilities.handles` at an export css() made"),
                        ),
                    }
                    continue;
                }
                Ok(None) => {}
                Err(failure) => {
                    self.report(failure.code, span, failure.message, failure.help.as_deref());
                    continue;
                }
            }
            match kirana_utility::lower(grammar, self, utility) {
                Ok(lowered) => declarations.extend(lowered),
                Err(failure) => self.report(failure.code, span, failure.message, failure.help.as_deref()),
            }
        }
        for entry in kirana_utility::settle_pairs(declarations) {
            let index = match blocks.iter().position(|(block, _)| *block == entry.block) {
                Some(index) => index,
                None => {
                    blocks.push((entry.block.clone(), Vec::new()));
                    blocks.len() - 1
                }
            };
            let value =
                value_of(entry.value, &|module, export, argument| self.arbitrary(module, export, argument, span));
            blocks[index].1.push((entry.conditions, entry.property, value));
        }
        // A property written `{scale.key}` is that token as the key: it sets the custom property.
        let key = |name: &str| match kirana_utility::property_token(grammar, self, name) {
            Some(Expr::Token { value: Value::Token(token), .. }) => Key::Token(token),
            _ => Key::Str(Arc::from(name)),
        };
        let object = |declarations: Vec<Lowered>| -> Vec<(Key, Value)> {
            kirana_utility::group(declarations).into_iter().map(|(name, tree)| (key(&name), tree_value(tree))).collect()
        };
        let mut blocks = blocks.into_iter();
        let (_, own) = blocks.next().expect("the element's own block is first");
        let mut entries = object(own);
        for (block, mut declarations) in blocks {
            let block = block.expect("only the first block is the element's own");
            if kirana_utility::needs_content(&block)
                && !declarations.iter().any(|(_, property, _)| property == "content")
            {
                // Under the conditions its declarations have, as Tailwind emits `content` with each
                // utility: `focus-visible:after:border-ring` makes the `::after` only when focused.
                let paths = kirana_utility::condition_paths(declarations.iter().map(|(conditions, _, _)| conditions));
                for conditions in paths.into_iter().rev() {
                    declarations.insert(0, (conditions, "content".to_owned(), Value::str("\"\"")));
                }
            }
            entries.push((Key::Str(Arc::from(block.as_str())), Value::Object(Arc::new(object(declarations)))));
        }
        Some((handles, Value::Object(Arc::new(entries))))
    }
}
