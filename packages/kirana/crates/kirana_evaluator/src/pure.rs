//! What loading a module does (D-118): a module whose top level only declares values and loads
//! modules like it can go unloaded once the compiler folded away every read of it.

use oxc_ast::ast::{
    Argument, ArrayExpressionElement, Declaration, ExportDefaultDeclarationKind, Expression, ObjectPropertyKind,
    PropertyKey, Statement,
};
use oxc_syntax::operator::UnaryOperator;

use crate::eval::Evaluator;
use kirana_ir::Value;

/// The package every Kirana module imports its API from: compiled away, it is never loaded.
const CORE: &str = "@kirana-style/core";

impl<'a> Evaluator<'_, 'a, '_> {
    /// The modules loading this one loads, when that is all it does beyond declaring its values:
    /// every top-level statement is an import or re-export, a declaration whose initializers call
    /// nothing but Kirana's own API, a function, or a type. `None` when a statement may act as the
    /// module loads. The specifiers are its value imports' and re-exports', `@kirana-style/core` left
    /// out; whether those modules act too is the host's to judge.
    pub fn top_level_loads(&self) -> Option<Vec<String>> {
        let mut loads = Vec::new();
        for statement in &self.parsed().program.body {
            if !self.declares_only(statement, &mut loads) {
                return None;
            }
        }
        Some(loads)
    }

    /// Whether the module `specifier` names, imported here, can go unloaded once nothing reads it at
    /// runtime ([`Host::droppable`](crate::Host::droppable)).
    pub fn import_droppable(&self, specifier: &str) -> bool {
        self.host.droppable(self.context().path, specifier)
    }

    /// Whether the module `specifier` names, imported here, declares a token `runtime: true` or
    /// loads one that does ([`Host::loads_runtime`](crate::Host::loads_runtime)).
    pub fn import_loads_runtime(&self, specifier: &str) -> bool {
        self.host.loads_runtime(self.context().path, specifier)
    }

    /// Whether `statement` only declares values or loads a module, which it adds to `loads`.
    fn declares_only(&self, statement: &Statement<'a>, loads: &mut Vec<String>) -> bool {
        let source = match statement {
            Statement::ImportDeclaration(import) if !import.import_kind.is_type() => &import.source,
            Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => &export.source,
            Statement::ExportAllDeclaration(export) if !export.export_kind.is_type() => &export.source,
            Statement::ImportDeclaration(_)
            | Statement::ExportFromDeclaration(_)
            | Statement::ExportAllDeclaration(_)
            | Statement::ExportNamedDeclaration(_)
            | Statement::EmptyStatement(_) => return true,
            Statement::ExportDeclaration(export) => return self.pure_declaration(&export.declaration),
            Statement::ExportDefaultDeclaration(export) => {
                return match &export.declaration {
                    ExportDefaultDeclarationKind::FunctionDeclaration(_) => true,
                    declaration => {
                        declaration.as_expression().is_some_and(|expression| self.pure_expression(expression))
                    }
                };
            }
            statement => {
                return statement.as_declaration().is_some_and(|declaration| self.pure_declaration(declaration));
            }
        };
        let Some(source) = source.value.as_str() else { return false };
        if source != CORE {
            loads.push(source.to_owned());
        }
        true
    }

    fn pure_declaration(&self, declaration: &Declaration<'a>) -> bool {
        match declaration {
            Declaration::VariableDeclaration(variables) => variables
                .declarations
                .iter()
                .all(|declarator| declarator.init.as_ref().is_none_or(|init| self.pure_expression(init))),
            Declaration::FunctionDeclaration(_)
            | Declaration::TSTypeAliasDeclaration(_)
            | Declaration::TSInterfaceDeclaration(_) => true,
            _ => false,
        }
    }

    fn pure_expression(&self, expression: &Expression<'a>) -> bool {
        self.pure(expression, false)
    }

    /// Whether evaluating `expression` only builds its value, so that code nothing reads at runtime
    /// can go: what [`top_level_loads`](Self::top_level_loads) accepts, and calls of the
    /// module's or an imported project function that the evaluator applied at build time.
    pub fn builds_only(&self, expression: &Expression<'a>) -> bool {
        self.pure(expression, true)
    }

    fn pure(&self, expression: &Expression<'a>, applied: bool) -> bool {
        match expression {
            Expression::BooleanLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::BigIntLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::RegExpLiteral(_)
            | Expression::Identifier(_)
            | Expression::ArrowFunctionExpression(_)
            | Expression::FunctionExpression(_) => true,
            Expression::TemplateLiteral(template) => template.expressions.iter().all(|inner| self.pure(inner, applied)),
            Expression::ArrayExpression(array) => array.elements.iter().all(|element| match element {
                ArrayExpressionElement::SpreadElement(spread) => self.pure(&spread.argument, applied),
                ArrayExpressionElement::Elision(_) => true,
                element => self.pure(element.to_expression(), applied),
            }),
            Expression::ObjectExpression(object) => object.properties.iter().all(|property| match property {
                ObjectPropertyKind::ObjectProperty(property) => {
                    self.pure_key(&property.key, applied) && self.pure(&property.value, applied)
                }
                // A method is a function, as pure to create as a function expression.
                ObjectPropertyKind::MethodProperty(method) => self.pure_key(&method.key, applied),
                ObjectPropertyKind::SpreadProperty(spread) => self.pure(&spread.argument, applied),
            }),
            Expression::UnaryExpression(unary) => {
                unary.operator != UnaryOperator::Delete && self.pure(&unary.argument, applied)
            }
            Expression::BinaryExpression(binary) => {
                self.pure(&binary.left, applied) && self.pure(&binary.right, applied)
            }
            Expression::LogicalExpression(logical) => {
                self.pure(&logical.left, applied) && self.pure(&logical.right, applied)
            }
            Expression::ConditionalExpression(conditional) => {
                self.pure(&conditional.test, applied)
                    && self.pure(&conditional.consequent, applied)
                    && self.pure(&conditional.alternate, applied)
            }
            Expression::StaticMemberExpression(member) => self.pure(&member.object, applied),
            Expression::ComputedMemberExpression(member) => {
                self.pure(&member.object, applied) && self.pure(&member.expression, applied)
            }
            Expression::ParenthesizedExpression(inner) => self.pure(&inner.expression, applied),
            Expression::TSAsExpression(inner) => self.pure(&inner.expression, applied),
            Expression::TSSatisfiesExpression(inner) => self.pure(&inner.expression, applied),
            Expression::TSNonNullExpression(inner) => self.pure(&inner.expression, applied),
            Expression::TSTypeAssertion(inner) => self.pure(&inner.expression, applied),
            // A call its author marked `/* @__PURE__ */` builds its value and acts on nothing, as a
            // bundler takes it, once its callee and arguments do not act either. Kirana's own calls
            // (`defineTokens`, `css`, a recipe or relation method) are compiled. With `applied`, so is
            // a call of a project function the evaluator applied to a value known at build time: it
            // lowers only a single `return` of reads, literals and such calls, which acts on nothing;
            // and a call of the global `String` or `Number`, which convert as a template literal and
            // the unary `+` do and act no more than they. What lets a module go unloaded stays the syntax alone (D-118).
            Expression::CallExpression(call) => {
                let compiled = if call.pure {
                    self.pure(&call.callee, applied)
                } else {
                    match self.quietly(|| self.eval(&call.callee)) {
                        Value::Api(_) | Value::Method(_) | Value::Recipe(_) => true,
                        Value::Function(_) => applied && self.quietly(|| self.eval(expression)).is_static(),
                        _ => applied && self.global_function(&call.callee).is_some(),
                    }
                };
                compiled && self.pure_arguments(&call.arguments, applied)
            }
            Expression::NewExpression(new) => {
                new.pure && self.pure(&new.callee, applied) && self.pure_arguments(&new.arguments, applied)
            }
            _ => false,
        }
    }

    /// Whether evaluating each argument only builds its value; a spread runs an iterator.
    fn pure_arguments(&self, arguments: &[Argument<'a>], applied: bool) -> bool {
        arguments.iter().all(|argument| argument.as_expression().is_some_and(|argument| self.pure(argument, applied)))
    }

    fn pure_key(&self, key: &PropertyKey<'a>, applied: bool) -> bool {
        key.as_expression().is_none_or(|key| self.pure(key, applied))
    }
}
