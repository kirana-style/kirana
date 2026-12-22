//! Runtime code for compiled values.

use std::sync::Arc;

use kirana_ir::{Dep, Dynamic, Handle, Recipe, StylePart, Value};

use crate::Piece;

/// Marks a runtime call the compiler writes as free of side effects, so a bundler drops it when its
/// result is unused: a recipe table or a runtime instance whose call sites all resolved at build time.
/// Bundlers still keep the side effects of the call's arguments.
pub(crate) const PURE: &str = "/* @__PURE__ */ ";

/// Accumulates generated code and the handles it materializes.
#[derive(Default)]
pub(crate) struct Code {
    pub pieces: Vec<Piece>,
    pub handles: Vec<Arc<Handle>>,
    /// The class string written for a handle of `handles`, for [`crate::TransformOutput::classes`].
    pub classes: Vec<(Arc<Handle>, String)>,
    /// The recipes written, whose handles `handles` also holds, for what reads them part by part.
    pub recipes: Vec<Arc<Recipe>>,
    pub marker_deps: Vec<Dep>,
    pub runtime: bool,
}

impl Code {
    pub fn text(&mut self, text: impl AsRef<str>) {
        match self.pieces.last_mut() {
            Some(Piece::Text(last)) => last.push_str(text.as_ref()),
            _ => self.pieces.push(Piece::Text(text.as_ref().to_owned())),
        }
    }

    pub fn source(&mut self, span: (u32, u32)) {
        self.pieces.push(Piece::Source(span.0, span.1));
    }

    fn string(&mut self, text: &str) {
        self.text(serde_json::to_string(text).expect("strings serialize"));
    }

    /// A class string literal for a handle, recording the handle. A handle a value holds is
    /// shared, not copied.
    pub fn handle(&mut self, names: &kirana_ir::Names, handle: Arc<Handle>) {
        let classes = names.class_string(&handle);
        self.string(&names.written(&classes));
        if !handle.is_empty() {
            self.classes.push((Arc::clone(&handle), classes));
        }
        self.record(handle);
    }

    /// A host element's class literal (no tombstones): its marked names as a string literal.
    pub(crate) fn dom_literal(names: &kirana_ir::Names, handle: &Handle) -> Option<String> {
        let classes = names.dom_class_string(handle);
        (!classes.is_empty()).then(|| serde_json::to_string(&names.written(&classes)).expect("strings serialize"))
    }

    pub fn record(&mut self, handle: Arc<Handle>) {
        if !handle.is_empty() {
            for dep in &handle.marker_deps {
                if !self.marker_deps.contains(dep) {
                    self.marker_deps.push(dep.clone());
                }
            }
            self.handles.push(handle);
        }
    }

    /// Style parts as a list of runtime arguments.
    pub fn parts(&mut self, names: &kirana_ir::Names, parts: &[StylePart]) {
        for (index, part) in parts.iter().enumerate() {
            if index > 0 {
                self.text(", ");
            }
            match part {
                StylePart::Static(handle) => self.handle(names, handle.clone()),
                StylePart::Conditional { test, consequent, alternate } => {
                    self.text("(");
                    self.source(*test);
                    self.text(") ? ");
                    self.handle(names, Arc::new(consequent.clone()));
                    self.text(" : ");
                    self.handle(names, Arc::new(alternate.clone()));
                }
                StylePart::Runtime(span) => {
                    self.text("(");
                    self.source(*span);
                    self.text(")");
                }
                StylePart::Spread(span) => {
                    self.text("...(");
                    self.source(*span);
                    self.text(")");
                }
                StylePart::Bridge { handle, variable, value } => {
                    self.runtime = true;
                    self.text(PURE);
                    self.text("__k.b(");
                    self.handle(names, Arc::new(handle.clone()));
                    self.text(", ");
                    self.string(&names.written(variable));
                    self.text(", (");
                    self.source(*value);
                    self.text("))");
                }
            }
        }
    }

    /// [`Code::value`] written in place of a call: an object literal (fixed tokens, a relation) opens
    /// with `opening`, a parenthesis, as an inlined `props()` call does, so its `{` never opens a block.
    pub fn expression(&mut self, names: &kirana_ir::Names, value: &Value, opening: &str) -> bool {
        if !matches!(value, Value::Object(_) | Value::Relation(_)) {
            return self.value(names, value);
        }
        self.text(opening);
        self.value(names, value);
        self.text(")");
        true
    }

    /// Code for a value a Kirana call produced. Returns `false` when the call should stay as is.
    pub fn value(&mut self, names: &kirana_ir::Names, value: &Value) -> bool {
        match value {
            Value::Handle(handle) => self.handle(names, handle.clone()),
            Value::Dynamic(dynamic) => {
                // An open or conditional result is a runtime call that stays as written.
                let Dynamic::Style(parts) = &**dynamic else { return false };
                self.runtime = true;
                self.text(PURE);
                self.text("__k.cx(");
                self.parts(names, parts);
                self.text(")");
            }
            Value::Recipe(recipe) => self.recipe(names, recipe),
            Value::Object(entries) => {
                self.text("{");
                for (index, (key, value)) in entries.iter().enumerate() {
                    if index > 0 {
                        self.text(", ");
                    }
                    self.string(key.as_str().expect("only static keys reach runtime objects"));
                    self.text(": ");
                    // Runtime objects hold tokens and handles only, which always render.
                    let rendered = self.value(names, value);
                    debug_assert!(rendered);
                }
                self.text("}");
            }
            Value::Token(token) => self.string(&names.written_definitions(&token.css)),
            Value::Keyframes(frames) => self.string(&names.written_definitions(&frames.name)),
            Value::PositionTry(fallback) => self.string(&names.written_definitions(&fallback.name)),
            Value::CounterStyle(style) => self.string(&names.written_definitions(&style.name)),
            // Outside a style, a run is its preferred value: what a browser that knows it keeps.
            Value::Fallbacks(members) => {
                let preferred = kirana_evaluator::ops::to_string(&members[0]).expect("members are css-bearing");
                self.string(&names.written_definitions(&preferred));
            }
            Value::Conditions(conditions) => {
                let text = conditions.iter().map(kirana_ir::Condition::canonical).collect::<Vec<_>>().join(" & ");
                self.string(&text);
            }
            // A target is its selector, as a condition is its text: `svg`, or `> svg` for a child.
            Value::Select(target) => self.string(&target.canonical()),
            Value::Relation(relation) => {
                self.text("{\"name\": ");
                self.string(&relation.name);
                self.text(", \"anchor\": ");
                // A class like any other the compiler writes: a dense build renames it (D-084).
                self.string(&names.written(&relation.marker));
                self.text("}");
            }
            // An unknown result has already been reported; the other values never result from a
            // Kirana call.
            _ => self.text("undefined"),
        }
        true
    }

    fn slot_list(&mut self, names: &kirana_ir::Names, handles: &[Handle]) {
        self.text("[");
        for (index, handle) in handles.iter().enumerate() {
            if index > 0 {
                self.text(", ");
            }
            self.handle(names, Arc::new(handle.clone()));
        }
        self.text("]");
    }

    fn selections(&mut self, selections: &[(String, String)]) {
        self.text("{");
        for (index, (group, option)) in selections.iter().enumerate() {
            if index > 0 {
                self.text(", ");
            }
            self.string(group);
            self.text(": ");
            self.string(option);
        }
        self.text("}");
    }

    /// `__kirana_recipe(__k, { s, b, v, c, d })`: slots, base, variants, compounds, defaults.
    fn recipe(&mut self, names: &kirana_ir::Names, recipe: &Recipe) {
        self.recipes.push(Arc::new(recipe.clone()));
        self.runtime = true;
        self.text(PURE);
        self.text("__kirana_recipe(__k, {\"s\": ");
        match &recipe.slots {
            Some(slots) => {
                self.text("[");
                for (index, slot) in slots.iter().enumerate() {
                    if index > 0 {
                        self.text(", ");
                    }
                    self.string(slot);
                }
                self.text("]");
            }
            None => self.text("null"),
        }
        self.text(", \"b\": ");
        self.slot_list(names, &recipe.base);
        self.text(", \"v\": {");
        for (group_index, (group, options)) in recipe.variants.iter().enumerate() {
            if group_index > 0 {
                self.text(", ");
            }
            self.string(group);
            self.text(": {");
            for (option_index, (option, handles)) in options.iter().enumerate() {
                if option_index > 0 {
                    self.text(", ");
                }
                self.string(option);
                self.text(": ");
                self.slot_list(names, handles);
            }
            self.text("}");
        }
        self.text("}, \"c\": [");
        for (index, (selections, handles)) in recipe.compounds.iter().enumerate() {
            if index > 0 {
                self.text(", ");
            }
            self.text("[");
            self.selections(selections);
            self.text(", ");
            self.slot_list(names, handles);
            self.text("]");
        }
        self.text("], \"d\": ");
        self.selections(&recipe.defaults);
        self.text("})");
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use kirana_ir::{Names, Target, Value};

    use super::Code;
    use crate::Piece;

    fn written(names: &Names, value: &Value) -> Vec<Piece> {
        let mut code = Code::default();
        assert!(code.value(names, value));
        code.pieces
    }

    /// A `select.*` value left in the code is the selector it targets, as a condition is its text,
    /// and a dense build leaves it alone: its classes are another library's, not the compiler's.
    #[test]
    fn a_select_target_is_written_as_its_selector() {
        let target = |child| {
            Value::Select(Arc::new(Target::Contextual {
                child,
                selector: "svg[data-icon=\"x\"]".into(),
                pseudo_element: None,
            }))
        };
        for names in [Names::default(), Names { prefix: "k".into(), mark: true }] {
            assert_eq!(written(&names, &target(false)), [Piece::Text(r#""svg[data-icon=\"x\"]""#.into())]);
            assert_eq!(written(&names, &target(true)), [Piece::Text(r#""> svg[data-icon=\"x\"]""#.into())]);
        }
    }
}
