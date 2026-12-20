/**
 * The Melt vocabulary of `@kirana-style/states`, read from `melt` (MIT, Thomas G. Lopes), Melt UI
 * rebuilt for Svelte 5. Melt ships builders: classes whose getters and methods return the
 * attributes a user spreads on each element (`{...accordion.root}`, `{...item.trigger}`,
 * `{...tabs.getTrigger(value)}`). Its components only hand a builder to a snippet and write
 * nothing of their own, so the builders under `dist/builders/` are what is read.
 *
 * A part's states are read from its code by its syntax tree (`oxc-parser`), never by running it:
 * the `"data-*"` keys of the object it returns, through what that object spreads and
 * `Object.assign`s, the getters and methods it calls, the helpers a value passes through
 * (`dataAttr`) and the object an item is built with (a radio item's `getSharedAttrs`); plus what
 * `useFloating` writes, from the placement Floating UI resolves, on the element whose attachment
 * calls it and on the arrow it finds inside. A value is the string literals it can be: a public
 * member's is the type the package's `.d.ts` declares for it, a private field's its initialiser and
 * every assignment to it. A free-text or numeric value is the attribute's presence. Only `data-*`
 * attributes are states, as in every vocabulary read from a library's data attributes.
 *
 * The components are the builder classes `melt/builders` exports, less a base another builder
 * extends (`BasePopover`, whose parts each popover builder has) and an item class a builder makes
 * (`AccordionItem`, whose parts are the accordion's). A part is named by the marker Melt writes on
 * it, `data-melt-<builder>-<part>` (`createBuilderMetadata("tree", ["root", "item", "group"])`):
 * the getter's own name wherever a user spreads a getter or a method of the builder (`trigger`,
 * `triggerList`, and `getTrigger(value)` as `Trigger`), and the item's name where the part is an
 * item object's `attrs` (`radioGroup.getItem(value).attrs` is `Item`) or a list's element
 * (`pinInput.inputs` is `Input`). A part with no marker is named by its getter. A member another
 * part merges into its own attributes (`getPopover()`, a dialog's `sharedProps`) is a building
 * block of that part, not a part.
 */
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { parseSync } from "oxc-parser"

import { camel, installed, pascal, sorted } from "./states-shared.ts"
import type { State, Vocabulary } from "./states-shared.ts"

/**
 * Attributes Melt writes that name no state a style keys on, each with why. An attribute a part
 * writes as one constant that is not listed here stops the reader, so a new marker is named here
 * before it is left out.
 */
export const MELT_NOT_STATES: ReadonlyMap<string, string> = new Map([
  [
    "data-value",
    "echoes an item's value, or the number a slider or a progress bar holds",
  ],
  ["data-label", "echoes an option's label"],
  ["data-max", "echoes a progress bar's maximum, a number"],
  [
    "data-heading-level",
    "echoes the heading level an accordion item is given, a number",
  ],
  [
    "data-arrow",
    "marks every arrow, for the positioning to find it inside its content",
  ],
  [
    "data-melt-scroll-locked",
    "marks the document's root element while a dialog locks the page's scroll, no part's element",
  ],
])

// Reading modules -------------------------------------------------------------------------------

/** An ESTree node, as `oxc-parser` returns it. */
type Node = { type: string; start: number; end: number; [key: string]: unknown }

/** A parsed module of the package: its statements, what it imports, declares and exports. */
type Module = {
  file: string
  body: Node[]
  /** A name imported: from a file of the package, or from a package by its name. */
  imports: Map<string, { from: string; name: string }>
  /** A top-level function, class or `const` by name; a destructured `const` keeps the key it takes. */
  declared: Map<string, { node: Node; key?: string }>
  exported: Set<string>
}

/** Each module read, by its file. */
const modules = new Map<string, Module>()

/** Whether a node is a function: an arrow, an expression or a declaration. */
const isFunction = (node: unknown): node is Node => {
  const type = (node as Node | null)?.type
  return (
    type === "ArrowFunctionExpression" ||
    type === "FunctionExpression" ||
    type === "FunctionDeclaration"
  )
}

/** An expression without the parentheses, optional chain or type assertion around it. */
function unwrap(node: Node): Node {
  let current = node
  while (
    current.type === "ParenthesizedExpression" ||
    current.type === "ChainExpression" ||
    current.type === "TSAsExpression" ||
    current.type === "TSNonNullExpression"
  )
    current = current.expression as Node
  return current
}

/** An identifier's name, through the parentheses around it. */
const name = (node: unknown) => {
  const current = node ? unwrap(node as Node) : undefined
  return current?.type === "Identifier" ? (current.name as string) : undefined
}

/** A property's or a member's key when it is written out: `foo`, `"data-foo"`, `#foo`. */
function keyOf(node: Node): string | undefined {
  const key = node.key as Node
  if (key.type === "PrivateIdentifier") return `#${key.name as string}`
  if (key.type === "Literal" && typeof key.value === "string") return key.value
  if (!node.computed && key.type === "Identifier") return key.name as string
  return undefined
}

/** A member expression's key when it is written out: `this.foo`, `this.#foo`, `foo["hidden-input"]`. */
function memberName(node: Node): string | undefined {
  const property = node.property as Node
  if (property.type === "PrivateIdentifier")
    return `#${property.name as string}`
  if (property.type === "Literal" && typeof property.value === "string")
    return property.value
  if (!node.computed && property.type === "Identifier")
    return property.name as string
  return undefined
}

/**
 * Every node under `node` in source order, with the nodes it sits in; the functions it nests are
 * skipped when `shallow`.
 */
function walk(
  node: unknown,
  visit: (node: Node, ancestors: readonly Node[]) => void,
  shallow = false,
  ancestors: Node[] = []
) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, shallow, ancestors)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  const isNode = typeof current.type === "string"
  if (isNode) visit(current, ancestors)
  if (isNode) ancestors.push(current)
  for (const [key, value] of Object.entries(current)) {
    if (key === "parent" || !value || typeof value !== "object") continue
    if (shallow && isFunction(value)) continue
    walk(value, visit, shallow, ancestors)
  }
  if (isNode) ancestors.pop()
}

/**
 * A module specifier of the package as its file: `../utils/attribute` is `attribute.js`, and
 * `../utils/polygon` the folder's `index.js`.
 */
function local(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined
  const file = path.resolve(path.dirname(from), specifier)
  return [file, `${file}.js`, path.join(file, "index.js")].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile()
  )
}

/** A module of the package, parsed once. */
function load(file: string): Module {
  const known = modules.get(file)
  if (known) return known
  const { program, errors } = parseSync(
    path.basename(file),
    readFileSync(file, "utf8")
  )
  if (errors.length > 0)
    throw new Error(`${path.basename(file)}: ${errors[0]!.message}`)
  const body = (program as unknown as Node).body as Node[]
  const module: Module = {
    file,
    body,
    imports: new Map(),
    declared: new Map(),
    exported: new Set(),
  }
  for (const statement of body) {
    if (statement.type === "ImportDeclaration") {
      const specifier = (statement.source as Node).value as string
      for (const imported of statement.specifiers as Node[])
        module.imports.set(name(imported.local)!, {
          from: local(file, specifier) ?? specifier,
          name:
            imported.type === "ImportSpecifier"
              ? (name(imported.imported) ?? "")
              : "default",
        })
    }
    const isExport = statement.type === "ExportNamedDeclaration"
    const declaration = isExport
      ? (statement.declaration as Node | null)
      : statement
    if (!declaration) continue
    const named = name(declaration.id)
    if (
      named &&
      (declaration.type === "FunctionDeclaration" ||
        declaration.type === "ClassDeclaration")
    ) {
      module.declared.set(named, { node: declaration })
      if (isExport) module.exported.add(named)
    }
    if (declaration.type !== "VariableDeclaration") continue
    for (const declarator of declaration.declarations as Node[]) {
      const id = declarator.id as Node
      const init = declarator.init as Node | null
      if (!init) continue
      if (id.type === "Identifier") {
        module.declared.set(id.name as string, { node: init })
        if (isExport) module.exported.add(id.name as string)
      }
      if (id.type === "ObjectPattern")
        for (const property of id.properties as Node[])
          if (property.type === "Property")
            module.declared.set(name(property.value)!, {
              node: init,
              key: keyOf(property),
            })
    }
  }
  modules.set(file, module)
  return module
}

// Classes ---------------------------------------------------------------------------------------

/** A class of the package, with the module it is in and the class it extends. */
type Class = { name: string; node: Node; module: Module; base?: Class }

/** Each class read, by its declaration, so a class and its base are read once. */
const classes = new Map<Node, Class>()

/** A class a module declares or imports from another of the package's modules. */
function classNamed(
  module: Module,
  named: string | undefined
): Class | undefined {
  if (!named) return undefined
  const declared = module.declared.get(named)?.node
  if (declared?.type === "ClassDeclaration") {
    const known = classes.get(declared)
    if (known) return known
    const cls: Class = { name: named, node: declared, module }
    classes.set(declared, cls)
    cls.base = classNamed(module, name(declared.superClass))
    return cls
  }
  const imported = module.imports.get(named)
  return imported && existsSync(imported.from)
    ? classNamed(load(imported.from), imported.name)
    : undefined
}

/** A class body's members. */
const membersOf = (cls: Class) => (cls.node.body as Node).body as Node[]

/** Whether a class member is one a value is read from: no constructor, setter or static member. */
const readable = (node: Node) =>
  !node.static && node.kind !== "set" && node.kind !== "constructor"

/**
 * The member a key names on a class: from the class up its bases, or the class's own for a private
 * key (`#props`).
 */
function member(
  cls: Class | undefined,
  key: string
): { owner: Class; node: Node; key: string } | undefined {
  for (
    let owner = cls;
    owner;
    owner = key.startsWith("#") ? undefined : owner.base
  ) {
    const node = membersOf(owner).find(
      (candidate) => readable(candidate) && keyOf(candidate) === key
    )
    if (node) return { owner, node, key }
  }
  return undefined
}

/** A class's public members, a subclass's before its base's, each key once. */
function publicMembers(cls: Class) {
  const out = new Map<string, { owner: Class; node: Node; key: string }>()
  for (let owner: Class | undefined = cls; owner; owner = owner.base)
    for (const node of membersOf(owner)) {
      const key = keyOf(node)
      if (readable(node) && key && !key.startsWith("#") && !out.has(key))
        out.set(key, { owner, node, key })
    }
  return [...out.values()]
}

// Values ----------------------------------------------------------------------------------------

/** What an attribute can hold, as far as it can be read without running the code. */
type Val = {
  /** The string literals it can be; `""` is the attribute's presence alone. */
  strings: Set<string>
  /** `true` and `false`, each where it can be one. */
  booleans: Set<boolean>
  /** A number or a text no literal names. */
  free: boolean
  /** Anything: what could not be read. */
  unknown: boolean
  /** `undefined` or `null`, which leaves the attribute off. */
  absent: boolean
}

/** A value that can be nothing yet, which the others are built from. */
const blank = (): Val => ({
  strings: new Set(),
  booleans: new Set(),
  free: false,
  unknown: false,
  absent: false,
})
const UNKNOWN = (): Val => ({ ...blank(), unknown: true })
const FREE = (): Val => ({ ...blank(), free: true })
const ABSENT = (): Val => ({ ...blank(), absent: true })
const BOOLEAN = (): Val => ({ ...blank(), booleans: new Set([true, false]) })

/** What any of several values can hold. */
function unite(...vals: Val[]): Val {
  const out = blank()
  for (const val of vals) {
    for (const string of val.strings) out.strings.add(string)
    for (const boolean of val.booleans) out.booleans.add(boolean)
    out.free ||= val.free
    out.unknown ||= val.unknown
    out.absent ||= val.absent
  }
  return out
}

/** Whether a value can hold nothing: a branch it leaves no way into. */
const isEmpty = (val: Val) =>
  !val.strings.size &&
  !val.booleans.size &&
  !val.free &&
  !val.unknown &&
  !val.absent

/** What an expression bound to a name stands for: an expression in its scope, or a value. */
type Binding = { node: Node; ctx: Ctx } | { val: Val }
/** The names a function binds, inside the scope it is written in. */
type Scope = { vars: Map<string, Binding>; parent?: Scope }
/** Where code is read: for which instance, in which class and module, with which names bound. */
type Ctx = {
  /** The instance's class, which `this.name` reads from. */
  self: Class
  /** The class whose code this is, which `this.#name` and `super` read from. */
  home: Class
  /** The module whose code this is, which a bare name reads from. */
  module: Module
  scope?: Scope
  /** The object an item was built with, which its `this.#props` reads. */
  props?: { node: Node; ctx: Ctx }
}

/** A name in a scope, then in its module and the package's module it is imported from. */
function lookup(named: string, ctx: Ctx): Binding | undefined {
  for (let scope = ctx.scope; scope; scope = scope.parent) {
    const bound = scope.vars.get(named)
    if (bound) return bound
  }
  const top = ctx.module.declared.get(named)
  if (top && top.key === undefined)
    return { node: top.node, ctx: { ...ctx, scope: undefined } }
  const imported = ctx.module.imports.get(named)
  if (!imported || !existsSync(imported.from)) return undefined
  const module = load(imported.from)
  const found = module.declared.get(imported.name)
  return found && found.key === undefined && module.exported.has(imported.name)
    ? { node: found.node, ctx: { ...ctx, module, scope: undefined } }
    : undefined
}

/** The expressions a function returns: an arrow's body, or each `return` outside the functions it nests. */
function returns(fn: Node): Node[] {
  if (fn.expression) return [fn.body as Node]
  const out: Node[] = []
  walk(
    fn.body,
    (node) => {
      if (node.type === "ReturnStatement" && node.argument)
        out.push(node.argument as Node)
    },
    true
  )
  return out
}

/** A function's body in a scope of its own: its parameters bound to the arguments, its locals to their values. */
function enter(fn: Node, args: readonly Binding[], ctx: Ctx): Ctx {
  const vars = new Map<string, Binding>()
  const inner: Ctx = { ...ctx, scope: { vars, parent: ctx.scope } }
  for (const [index, param] of (fn.params as Node[]).entries()) {
    const id = param.type === "AssignmentPattern" ? (param.left as Node) : param
    if (id.type !== "Identifier") continue
    const bound =
      args[index] ??
      (param.type === "AssignmentPattern"
        ? { node: param.right as Node, ctx: inner }
        : { val: UNKNOWN() })
    vars.set(id.name as string, bound)
  }
  walk(
    fn.body,
    (node) => {
      const id = node.id as Node | undefined
      if (node.type === "VariableDeclarator" && id?.type === "Identifier")
        vars.set(
          id.name as string,
          node.init
            ? { node: node.init as Node, ctx: inner }
            : { val: ABSENT() }
        )
    },
    true
  )
  return inner
}

/** The functions being read, so a function that reaches itself (a tree's `children`) stops. */
const active = new Set<Node>()

/** `run`, unless `fn` is already being read, when `fallback` stands for what it gives. */
function within<T>(fn: Node, fallback: T, run: () => T): T {
  if (active.has(fn)) return fallback
  active.add(fn)
  try {
    return run()
  } finally {
    active.delete(fn)
  }
}

/** A call's arguments, each read where the call is. */
const argsOf = (call: Node, ctx: Ctx): Binding[] =>
  (call.arguments as Node[]).map((node) => ({ node, ctx }))

/** A member's code in its own class, for the instance `ctx` reads. */
const memberCtx = (found: { owner: Class }, ctx: Ctx): Ctx => ({
  self: ctx.self,
  home: found.owner,
  module: found.owner.module,
  props: ctx.props,
})

/** `this.name`, `this.#name` or `super.name`: the member it reads. */
function thisMember(node: Node, ctx: Ctx) {
  if (node.type !== "MemberExpression") return undefined
  const key = memberName(node)
  const object = unwrap(node.object as Node)
  if (!key) return undefined
  if (object.type === "Super") return member(ctx.home.base, key)
  if (object.type !== "ThisExpression") return undefined
  return member(key.startsWith("#") ? ctx.home : ctx.self, key)
}

/** `this.#props.name` in an item: the expression the object it was built with gives `name`. */
function propOf(node: Node, ctx: Ctx): Binding | undefined {
  if (node.type !== "MemberExpression" || !ctx.props) return undefined
  const object = unwrap(node.object as Node)
  if (object.type !== "MemberExpression" || memberName(object) !== "#props")
    return undefined
  if (unwrap(object.object as Node).type !== "ThisExpression") return undefined
  const key = memberName(node)
  const property = (ctx.props.node.properties as Node[]).find(
    (candidate) => candidate.type === "Property" && keyOf(candidate) === key
  )
  return property
    ? { node: property.value as Node, ctx: ctx.props.ctx }
    : undefined
}

/** `$derived(x)`, `$derived.by(fn)` and `$state(x)`: Svelte's runes, which hold what they are given. */
function rune(call: Node): { node?: Node; by?: Node } | undefined {
  const callee = unwrap(call.callee as Node)
  const [first] = call.arguments as Node[]
  if (name(callee) === "$derived" || name(callee) === "$state")
    return { node: first }
  if (
    callee.type === "MemberExpression" &&
    name(callee.object) === "$derived" &&
    memberName(callee) === "by" &&
    first
  )
    return { by: first }
  return undefined
}

/**
 * `name === true` or `name === false` on a name bound to a value: the name, the literal and the
 * value, so each branch of a conditional reads the name as what that branch leaves it.
 */
function narrowing(test: Node, ctx: Ctx) {
  if (test.type !== "BinaryExpression" || test.operator !== "===")
    return undefined
  const named = name(test.left)
  const literal = unwrap(test.right as Node)
  if (
    !named ||
    literal.type !== "Literal" ||
    typeof literal.value !== "boolean"
  )
    return undefined
  const bound = lookup(named, ctx)
  if (!bound) return undefined
  const val = "val" in bound ? bound.val : holds(bound.node, bound.ctx)
  return { named, literal: literal.value, val }
}

/** A scope where one name holds a value: what a conditional's branch leaves it. */
const withVar = (ctx: Ctx, named: string, val: Val): Ctx => ({
  ...ctx,
  scope: { vars: new Map([[named, { val }]]), parent: ctx.scope },
})

/** What an expression can hold. */
function holds(expr: Node, ctx: Ctx): Val {
  const node = unwrap(expr)
  switch (node.type) {
    case "Literal": {
      if (typeof node.value === "string")
        return { ...blank(), strings: new Set([node.value]) }
      if (typeof node.value === "boolean")
        return { ...blank(), booleans: new Set([node.value]) }
      return node.value === null ? ABSENT() : FREE()
    }
    case "TemplateLiteral":
      return (node.expressions as Node[]).length === 0
        ? {
            ...blank(),
            strings: new Set([
              ((node.quasis as Node[])[0]!.value as { cooked: string }).cooked,
            ]),
          }
        : FREE()
    case "Identifier": {
      if (node.name === "undefined") return ABSENT()
      const bound = lookup(node.name as string, ctx)
      if (!bound) return UNKNOWN()
      return "val" in bound ? bound.val : holds(bound.node, bound.ctx)
    }
    case "ConditionalExpression": {
      const consequent = node.consequent as Node
      const alternate = node.alternate as Node
      const narrowed = narrowing(unwrap(node.test as Node), ctx)
      if (!narrowed) return unite(holds(consequent, ctx), holds(alternate, ctx))
      const { named, literal, val } = narrowed
      const out: Val[] = []
      if (val.unknown || val.booleans.has(literal))
        out.push(
          holds(
            consequent,
            withVar(ctx, named, {
              ...blank(),
              booleans: new Set([literal]),
            })
          )
        )
      const rest: Val = {
        ...val,
        booleans: new Set([...val.booleans].filter((b) => b !== literal)),
      }
      if (!isEmpty(rest)) out.push(holds(alternate, withVar(ctx, named, rest)))
      return unite(...out)
    }
    case "LogicalExpression": {
      const left = holds(node.left as Node, ctx)
      const right = holds(node.right as Node, ctx)
      if (node.operator === "??")
        return left.absent || left.unknown
          ? unite({ ...left, absent: false }, right)
          : left
      // What the left gives when it decides (`&&` its falsy part, `||` its truthy part), and the right.
      const falsy = node.operator === "&&"
      const kept: Val = {
        strings: new Set([...left.strings].filter((s) => (s === "") === falsy)),
        booleans: new Set([...left.booleans].filter((b) => !b === falsy)),
        free: left.free,
        unknown: left.unknown,
        absent: falsy && left.absent,
      }
      return unite(kept, right)
    }
    case "BinaryExpression":
      return [
        "===",
        "!==",
        "==",
        "!=",
        "<",
        ">",
        "<=",
        ">=",
        "in",
        "instanceof",
      ].includes(node.operator as string)
        ? BOOLEAN()
        : FREE()
    case "UnaryExpression":
      if (node.operator === "!") return BOOLEAN()
      return node.operator === "void" ? ABSENT() : FREE()
    case "MemberExpression":
      return memberValue(node, ctx)
    case "CallExpression":
      return callValue(node, ctx)
    default:
      return UNKNOWN()
  }
}

/** What each `return` of a function gives, called with `args`. */
function returnedValue(fn: Node, args: readonly Binding[], ctx: Ctx): Val {
  return within(fn, UNKNOWN(), () => {
    const inner = enter(fn, args, ctx)
    return unite(...returns(fn).map((node) => holds(node, inner)))
  })
}

/** A function a callee names: a member's, an item's prop, or a function of the package. */
function calleeOf(node: Node, ctx: Ctx): { fn: Node; ctx: Ctx } | undefined {
  const found = thisMember(node, ctx)
  if (found) {
    const own = found.node
    const fn =
      own.type === "MethodDefinition"
        ? own.kind === "method"
          ? (own.value as Node)
          : undefined
        : own.value && unwrap(own.value as Node)
    return isFunction(fn) ? { fn, ctx: memberCtx(found, ctx) } : undefined
  }
  const bound =
    propOf(node, ctx) ?? (name(node) ? lookup(name(node)!, ctx) : undefined)
  if (!bound || !("node" in bound)) return undefined
  const fn = unwrap(bound.node)
  return isFunction(fn) ? { fn, ctx: bound.ctx } : undefined
}

/** What a call returns: a rune's value, or what the function it names returns. */
function callValue(node: Node, ctx: Ctx): Val {
  const held = rune(node)
  if (held?.by) return returnedValue(unwrap(held.by), [], ctx)
  if (held) return held.node ? holds(held.node, ctx) : ABSENT()
  const target = calleeOf(unwrap(node.callee as Node), ctx)
  return target
    ? returnedValue(target.fn, argsOf(node, ctx), target.ctx)
    : UNKNOWN()
}

/**
 * A member's value: a public member's is the type the package declares for it, which states what a
 * prop-fed field holds; a private one's, read from its code with every assignment to it.
 */
function memberValue(node: Node, ctx: Ctx): Val {
  const prop = propOf(node, ctx)
  if (prop) return "val" in prop ? prop.val : holds(prop.node, prop.ctx)
  const found = thisMember(node, ctx)
  if (!found) return UNKNOWN()
  if (!found.key.startsWith("#")) {
    const declared = declaredType(ctx.self, found.key)
    const typed = declared && typeValue(declared.node, declared.file)
    if (typed && !typed.unknown) return typed
  }
  const inner = memberCtx(found, ctx)
  const own = found.node
  if (own.type === "MethodDefinition")
    return own.kind === "get"
      ? returnedValue(own.value as Node, [], inner)
      : UNKNOWN()
  const init = own.value as Node | null
  return within(own, UNKNOWN(), () =>
    unite(
      init ? holds(init, inner) : UNKNOWN(),
      ...assignments(found.owner, found.key).map((right) => holds(right, inner))
    )
  )
}

/** Every value a class's code assigns to one of its fields (`this.#dragging = …`). */
function assignments(owner: Class, key: string): Node[] {
  const out: Node[] = []
  walk(owner.node, (node) => {
    if (node.type !== "AssignmentExpression" || node.operator !== "=") return
    const left = unwrap(node.left as Node)
    if (
      left.type === "MemberExpression" &&
      unwrap(left.object as Node).type === "ThisExpression" &&
      memberName(left) === key
    )
      out.push(node.right as Node)
  })
  return out
}

// Declared types --------------------------------------------------------------------------------

/** Each declaration file read, by its path. */
const typeFiles = new Map<string, Node[]>()

/** A declaration file's statements, parsed once. */
function typeFile(file: string): Node[] {
  const known = typeFiles.get(file)
  if (known) return known
  const { program } = parseSync(path.basename(file), readFileSync(file, "utf8"))
  const body = (program as unknown as Node).body as Node[]
  typeFiles.set(file, body)
  return body
}

/** A statement's declaration, inside an `export` or not. */
const declarationOf = (statement: Node) =>
  statement.type === "ExportNamedDeclaration"
    ? (statement.declaration as Node | null)
    : statement

/** The type a class or one of its bases declares in its `.d.ts` for a field or a getter. */
function declaredType(cls: Class, key: string) {
  for (let owner: Class | undefined = cls; owner; owner = owner.base) {
    const file = owner.module.file.replace(/\.js$/, ".d.ts")
    if (!existsSync(file)) continue
    const declared = typeFile(file)
      .map(declarationOf)
      .find(
        (node) =>
          node?.type === "ClassDeclaration" && name(node.id) === owner!.name
      )
    if (!declared) continue
    for (const node of (declared.body as Node).body as Node[]) {
      if (keyOf(node) !== key) continue
      const annotation =
        node.type === "MethodDefinition" && node.kind === "get"
          ? ((node.value as Node).returnType as Node | null)
          : node.type === "PropertyDefinition"
            ? (node.typeAnnotation as Node | null)
            : null
      if (annotation) return { node: annotation.typeAnnotation as Node, file }
    }
  }
  return undefined
}

/** What a declared type lets a value hold. */
function typeValue(node: Node, file: string): Val {
  switch (node.type) {
    case "TSBooleanKeyword":
      return BOOLEAN()
    case "TSStringKeyword":
    case "TSNumberKeyword":
      return FREE()
    case "TSUndefinedKeyword":
    case "TSNullKeyword":
    case "TSVoidKeyword":
      return ABSENT()
    case "TSUnionType":
      return unite(
        ...(node.types as Node[]).map((type) => typeValue(type, file))
      )
    case "TSLiteralType": {
      const literal = (node.literal as Node).value
      if (typeof literal === "boolean")
        return { ...blank(), booleans: new Set([literal]) }
      return typeof literal === "string"
        ? { ...blank(), strings: new Set([literal]) }
        : FREE()
    }
    default: {
      const strings = typeStrings(node, file)
      return strings ? { ...blank(), strings } : UNKNOWN()
    }
  }
}

/** A package's declaration file, found from a file that imports it. */
function typesOf(pkg: string, from: string): string {
  const manifest = createRequire(from).resolve(`${pkg}/package.json`)
  const { types, typings } = JSON.parse(readFileSync(manifest, "utf8")) as {
    types?: string
    typings?: string
  }
  return path.join(path.dirname(manifest), (types ?? typings)!)
}

/**
 * The declaration file an import names: beside the importing one (`../types` is `types.d.ts`, a
 * `.js` specifier its `.d.ts`), or a package's; none when it cannot be found.
 */
function declarationFile(specifier: string, from: string): string | undefined {
  if (!specifier.startsWith(".")) {
    try {
      return typesOf(specifier, from)
    } catch {
      return undefined
    }
  }
  const file = path.resolve(path.dirname(from), specifier)
  return [
    file.replace(/\.js$/, ".d.ts"),
    `${file}.d.ts`,
    path.join(file, "index.d.ts"),
  ].find((candidate) => candidate.endsWith(".d.ts") && existsSync(candidate))
}

/** A type or an interface a declaration file declares or imports, with the file it is in. */
function typeDeclaration(
  named: string,
  file: string
): { node: Node; file: string } | undefined {
  for (const statement of typeFile(file)) {
    const node = declarationOf(statement)
    if (
      (node?.type === "TSTypeAliasDeclaration" ||
        node?.type === "TSInterfaceDeclaration") &&
      name(node.id) === named
    )
      return { node, file }
    if (statement.type !== "ImportDeclaration") continue
    for (const specifier of statement.specifiers as Node[])
      if (name(specifier.local) === named) {
        const from = declarationFile(
          (statement.source as Node).value as string,
          file
        )
        return from
          ? typeDeclaration(name(specifier.imported) ?? named, from)
          : undefined
      }
  }
  return undefined
}

/** A generic alias's parameters, each bound to the type it is given and the file that gives it. */
type TypeArgs = Map<string, { node: Node; file: string }>

/**
 * The string literals a type is a union of, through aliases, imports and template literals; none
 * when it holds anything else. A mapped type over `keyof T` (`Prettify<T>`) maps a union of
 * strings to itself, and an empty object type beside it adds nothing.
 */
function typeStrings(
  node: Node,
  file: string,
  args: TypeArgs = new Map()
): Set<string> | undefined {
  switch (node.type) {
    case "TSLiteralType": {
      const literal = (node.literal as Node).value
      return typeof literal === "string" ? new Set([literal]) : undefined
    }
    case "TSUnionType": {
      const out = new Set<string>()
      for (const type of node.types as Node[]) {
        const strings = typeStrings(type, file, args)
        if (!strings) return undefined
        for (const string of strings) out.add(string)
      }
      return out
    }
    case "TSTemplateLiteralType": {
      const quasis = (node.quasis as Node[]).map(
        (quasi) => (quasi.value as { cooked: string }).cooked
      )
      let out = new Set([quasis[0]!])
      for (const [index, type] of (node.types as Node[]).entries()) {
        const strings = typeStrings(type, file, args)
        if (!strings) return undefined
        out = new Set(
          [...out].flatMap((head) =>
            [...strings].map((string) => head + string + quasis[index + 1]!)
          )
        )
      }
      return out
    }
    case "TSIntersectionType": {
      const kept = (node.types as Node[]).filter(
        (type) =>
          type.type !== "TSTypeLiteral" || (type.members as Node[]).length > 0
      )
      return kept.length === 1 ? typeStrings(kept[0]!, file, args) : undefined
    }
    case "TSMappedType": {
      const constraint = node.constraint as Node | null
      const mapped =
        constraint?.type === "TSTypeOperator" && constraint.operator === "keyof"
          ? args.get(name((constraint.typeAnnotation as Node).typeName) ?? "")
          : undefined
      return mapped ? typeStrings(mapped.node, mapped.file) : undefined
    }
    case "TSTypeReference": {
      const named = name(node.typeName)
      if (!named) return undefined
      const argument = args.get(named)
      if (argument) return typeStrings(argument.node, argument.file)
      const declared = typeDeclaration(named, file)
      if (declared?.node.type !== "TSTypeAliasDeclaration") return undefined
      const params =
        ((declared.node.typeParameters as Node | null)?.params as Node[]) ?? []
      const given =
        ((node.typeArguments as Node | null)?.params as Node[]) ?? []
      const bound: TypeArgs = new Map()
      for (const [index, param] of params.entries())
        if (given[index])
          bound.set(name(param.name)!, { node: given[index], file })
      return typeStrings(
        declared.node.typeAnnotation as Node,
        declared.file,
        bound
      )
    }
    default:
      return undefined
  }
}

// Parts -----------------------------------------------------------------------------------------

/** The attributes an object a part spreads writes. */
type Attributes = {
  kind: "attributes"
  /** Each `data-*` attribute it writes, with what it can hold. */
  written: Map<string, Val>
  /** The part's name in the last `data-melt-*` marker it writes. */
  marker?: string
  /** Whether an attachment on it calls `useFloating`, which places it and writes on it. */
  floating: boolean
  /** The members whose attributes it merges into its own, as `Class.member`. */
  merged: Set<string>
}
/** An item a builder makes (`new AccordionItem({…})`), with the object it is built with. */
type Instance = {
  kind: "instance"
  cls: Class
  props?: { node: Node; ctx: Ctx }
}
type Read = Attributes | Instance | undefined

/** An object that writes nothing yet. */
const attributes = (): Attributes => ({
  kind: "attributes",
  written: new Map(),
  floating: false,
  merged: new Set(),
})

/** `Object.assign` and a spread: what comes later replaces what came before. */
function assign(target: Attributes, source: Attributes) {
  for (const [key, val] of source.written) target.written.set(key, val)
  target.marker = source.marker ?? target.marker
  target.floating ||= source.floating
  for (const key of source.merged) target.merged.add(key)
}

/** Reads of branches only one of which runs: an attribute one leaves out may be absent. */
function either(reads: Read[]): Read {
  const found = reads.filter((read) => read?.kind === "attributes")
  if (found.length === 0) return reads.find((read) => read?.kind === "instance")
  const out = attributes()
  const keys = new Set(found.flatMap((read) => [...read.written.keys()]))
  for (const key of keys)
    out.written.set(
      key,
      unite(...found.map((read) => read.written.get(key) ?? ABSENT()))
    )
  out.marker = found.find((read) => read.marker)?.marker
  out.floating = found.some((read) => read.floating)
  for (const read of found) for (const key of read.merged) out.merged.add(key)
  return out
}

/** What an expression a part returns is: an object of attributes, an item, or neither. */
function shapeOf(expr: Node, ctx: Ctx): Read {
  const node = unwrap(expr)
  switch (node.type) {
    case "ObjectExpression":
      return readObject(node, ctx)
    case "NewExpression": {
      const cls = classNamed(ctx.module, name(node.callee))
      const [first] = node.arguments as Node[]
      return cls
        ? {
            kind: "instance",
            cls,
            props:
              first && unwrap(first).type === "ObjectExpression"
                ? { node: unwrap(first), ctx }
                : undefined,
          }
        : undefined
    }
    case "Identifier": {
      const bound = lookup(node.name as string, ctx)
      return bound && "node" in bound
        ? shapeOf(bound.node, bound.ctx)
        : undefined
    }
    case "MemberExpression": {
      const found = thisMember(node, ctx)
      return found ? merging(found, readMember(found, ctx)) : undefined
    }
    case "CallExpression":
      return readCall(node, ctx)
    case "ConditionalExpression":
      return either([
        shapeOf(node.consequent as Node, ctx),
        shapeOf(node.alternate as Node, ctx),
      ])
    case "LogicalExpression":
      return either([
        shapeOf(node.left as Node, ctx),
        shapeOf(node.right as Node, ctx),
      ])
    default:
      return undefined
  }
}

/** A member's attributes, marked as merged into the part that reached it. */
function merging(found: { owner: Class; key: string }, result: Read): Read {
  if (result?.kind === "attributes")
    result.merged.add(`${found.owner.name}.${found.key}`)
  return result
}

/** What each `return` of a function gives, called with `args`. */
function readReturns(fn: Node, args: readonly Binding[], ctx: Ctx): Read {
  return within(fn, undefined as Read, () => {
    const inner = enter(fn, args, ctx)
    return either(returns(fn).map((node) => shapeOf(node, inner)))
  })
}

/**
 * What a member gives: a getter's or a field's value, or, called with `args`, what a method or a
 * field holding a function returns.
 */
function readMember(
  found: { owner: Class; node: Node },
  ctx: Ctx,
  args?: readonly Binding[]
): Read {
  const inner = memberCtx(found, ctx)
  const own = found.node
  if (own.type === "MethodDefinition")
    return own.kind === "get" || args
      ? readReturns(own.value as Node, args ?? [], inner)
      : undefined
  const init = own.value as Node | null
  if (!init) return undefined
  if (isFunction(unwrap(init)))
    return args ? readReturns(unwrap(init), args, inner) : undefined
  return within(own, undefined as Read, () => shapeOf(init, inner))
}

/**
 * What a call gives: a rune's value, `Object.assign`'s merge, a list's elements, or what the member or
 * function it names returns.
 */
function readCall(node: Node, ctx: Ctx): Read {
  const held = rune(node)
  if (held?.by) return readReturns(unwrap(held.by), [], ctx)
  if (held) return held.node ? shapeOf(held.node, ctx) : undefined
  const target = unwrap(node.callee as Node)
  const args = node.arguments as Node[]
  if (
    target.type === "MemberExpression" &&
    name(target.object) === "Object" &&
    memberName(target) === "assign"
  ) {
    const out = attributes()
    for (const arg of args) {
      const part = shapeOf(arg, ctx)
      if (part?.kind === "attributes") assign(out, part)
    }
    return out
  }
  // A list of parts (`Array(n).fill(0).map((_, i) => this.#getInput(i))`): each element's.
  if (
    target.type === "MemberExpression" &&
    memberName(target) === "map" &&
    isFunction(args[0] && unwrap(args[0]))
  )
    return readReturns(unwrap(args[0]!), [], ctx)
  const found = thisMember(target, ctx)
  if (found) return merging(found, readMember(found, ctx, argsOf(node, ctx)))
  const fn = calleeOf(target, ctx)
  return fn ? readReturns(fn.fn, argsOf(node, ctx), fn.ctx) : undefined
}

/** An object literal's attributes: its `data-*` keys, what it spreads, its marker and its attachments. */
function readObject(node: Node, ctx: Ctx): Attributes {
  const out = attributes()
  for (const property of node.properties as Node[]) {
    if (property.type === "SpreadElement") {
      const spread = shapeOf(property.argument as Node, ctx)
      if (spread?.kind === "attributes") assign(out, spread)
      continue
    }
    if (property.computed) {
      const marker = markerOf(property.key as Node, ctx)
      if (marker) out.marker = marker
      else if (callsUseFloating(property.value as Node, ctx))
        out.floating = true
      continue
    }
    const key = keyOf(property)
    if (key?.startsWith("data-"))
      out.written.set(key, holds(property.value as Node, ctx))
  }
  return out
}

/**
 * A computed key that is a part's marker (`[dataAttrs.trigger]`, `[identifiers["hidden-input"]]`,
 * `[metadata.dataAttrs.item]`): the part it names, from the list `createBuilderMetadata` or
 * `createDataIds` (`utils/identifiers.js`) was given. Any other computed key is an attachment's.
 */
function markerOf(key: Node, ctx: Ctx): string | undefined {
  const node = unwrap(key)
  if (node.type !== "MemberExpression") return undefined
  const part = memberName(node)
  let object = unwrap(node.object as Node)
  let viaDataAttrs = false
  if (
    object.type === "MemberExpression" &&
    memberName(object) === "dataAttrs"
  ) {
    object = unwrap(object.object as Node)
    viaDataAttrs = true
  }
  const declared = ctx.module.declared.get(name(object) ?? "")
  if (!declared || !part) return undefined
  const call = unwrap(declared.node)
  const factory = name(call.callee)
  const isMarkers =
    call.type === "CallExpression" &&
    (factory === "createDataIds"
      ? !viaDataAttrs && declared.key === undefined
      : factory === "createBuilderMetadata" &&
        (viaDataAttrs
          ? declared.key === undefined
          : declared.key === "dataAttrs"))
  if (!isMarkers) return undefined
  const list = (call.arguments as Node[])[1]
  const parts = ((list && (unwrap(list).elements as Node[])) ?? []).map(
    (element) => element.value as string
  )
  if (!parts.includes(part))
    throw new Error(
      `${path.basename(ctx.module.file)} marks a part ${part} its ${factory}() does not list`
    )
  return part
}

/** Whether an attachment's function (`this.#popoverAttachment`, an arrow) calls `useFloating`. */
function callsUseFloating(expr: Node, ctx: Ctx): boolean {
  let node = unwrap(expr)
  let module = ctx.module
  const found = thisMember(node, ctx)
  if (found) {
    node = unwrap((found.node.value as Node | null) ?? node)
    module = found.owner.module
  }
  if (!isFunction(node)) return false
  let calls = false
  walk(node, (inner) => {
    if (inner.type !== "CallExpression") return
    const imported = module.imports.get(name(inner.callee) ?? "")
    if (
      imported?.name === "useFloating" &&
      path.basename(imported.from) === "use-floating.svelte.js"
    )
      calls = true
  })
  return calls
}

// The positioning -------------------------------------------------------------------------------

/** Where `useFloating` writes: on the floating element, or on one it finds inside by a selector. */
type Target = "floating" | { inside: string } | undefined

/**
 * The declaration a name has at a point of a function: a parameter or a variable of the innermost
 * function around it that declares one, with the functions around that.
 */
function declarationAt(named: string, ancestors: readonly Node[]) {
  for (let index = ancestors.length - 1; index >= 0; index--) {
    const fn = ancestors[index]!
    if (!isFunction(fn)) continue
    const around = ancestors.slice(0, index + 1)
    for (const param of fn.params as Node[]) {
      const id = param.type === "AssignmentPattern" ? param.left : param
      if (name(id) === named)
        return { kind: "param" as const, fn, param, around }
    }
    let found: { declarator: Node; at: number | string | undefined } | undefined
    walk(
      fn.body,
      (node) => {
        if (found || node.type !== "VariableDeclarator") return
        const id = node.id as Node
        if (name(id) === named) found = { declarator: node, at: undefined }
        if (id.type === "ArrayPattern")
          for (const [at, element] of (
            id.elements as (Node | null)[]
          ).entries()) {
            const target =
              element?.type === "AssignmentPattern" ? element.left : element
            if (name(target) === named) found = { declarator: node, at }
          }
        if (id.type === "ObjectPattern")
          for (const property of id.properties as Node[])
            if (name(property.value) === named)
              found = { declarator: node, at: keyOf(property) }
      },
      true
    )
    if (found) return { kind: "variable" as const, ...found, around }
  }
  return undefined
}

/** The element an expression in `useFloating` stands for. */
function targetOf(
  expr: Node,
  ancestors: readonly Node[],
  useFloating: Node
): Target {
  const node = unwrap(expr)
  if (node.type === "Identifier") {
    const declared = declarationAt(node.name as string, ancestors)
    if (declared?.kind === "param") {
      const param = declared.param
      return param.type === "AssignmentPattern"
        ? targetOf(param.right as Node, declared.around, useFloating)
        : undefined
    }
    return declared?.kind === "variable" && declared.at === undefined
      ? targetOf(declared.declarator.init as Node, declared.around, useFloating)
      : undefined
  }
  if (node.type === "LogicalExpression")
    return (
      targetOf(node.left as Node, ancestors, useFloating) ??
      targetOf(node.right as Node, ancestors, useFloating)
    )
  if (node.type === "MemberExpression") {
    // `args.floating`: the element `useFloating` is given to place.
    const [args] = useFloating.params as Node[]
    return name(node.object) === name(args) && memberName(node) === "floating"
      ? "floating"
      : undefined
  }
  if (node.type !== "CallExpression") return undefined
  const callee = unwrap(node.callee as Node)
  const [first] = node.arguments as Node[]
  // `$derived(extract(args.floating))`: both hand back what they are given.
  if (["$derived", "extract"].includes(name(callee) ?? "") && first)
    return targetOf(first, ancestors, useFloating)
  if (
    callee.type === "MemberExpression" &&
    memberName(callee) === "querySelector" &&
    first?.type === "Literal" &&
    targetOf(callee.object as Node, ancestors, useFloating) === "floating"
  )
    return { inside: first.value as string }
  return undefined
}

/**
 * `placement`, destructured from what Floating UI's `computePosition` resolves to: the string
 * literals its declared `placement` type is, read from `@floating-ui/dom`'s declarations.
 */
function placements(
  named: string,
  ancestors: readonly Node[],
  module: Module
): Set<string> {
  const fail = (): never => {
    throw new Error(
      "useFloating() no longer writes what Floating UI's computePosition() resolves to"
    )
  }
  const declared = declarationAt(named, ancestors)
  if (declared?.kind !== "variable" || typeof declared.at !== "string")
    return fail()
  const at = declared.at
  // `const { placement } = returned`, where `returned` is what `computePosition(…).then` hands on.
  const source = declarationAt(
    name(declared.declarator.init) ?? "",
    declared.around
  )
  if (source?.kind !== "param") return fail()
  const call = source.around[source.around.length - 2]
  const promise = call && unwrap(call.callee as Node)
  const computed = promise && unwrap(promise.object as Node)
  const imported = module.imports.get(name(computed?.callee) ?? "")
  if (
    call?.type !== "CallExpression" ||
    memberName(promise!) !== "then" ||
    !imported ||
    existsSync(imported.from)
  )
    return fail()
  const types = typesOf(imported.from, module.file)
  const fn = typeFile(types)
    .map(declarationOf)
    .flatMap((node) =>
      node?.type === "VariableDeclaration" ? (node.declarations as Node[]) : []
    )
    .find((declaration) => name(declaration.id) === imported.name)
  const signature = (
    ((fn?.id as Node | undefined)?.typeAnnotation as Node | undefined)
      ?.typeAnnotation as Node | undefined
  )?.returnType as Node | undefined
  const resolved = signature?.typeAnnotation as Node | undefined
  const [returned] =
    ((resolved?.typeArguments as Node | null)?.params as Node[]) ?? []
  const shape =
    name(resolved?.typeName) === "Promise" && returned
      ? typeDeclaration(name(returned.typeName) ?? "", types)
      : undefined
  const property =
    shape?.node.type === "TSInterfaceDeclaration"
      ? ((shape.node.body as Node).body as Node[]).find(
          (entry) => keyOf(entry) === at
        )
      : undefined
  const strings =
    property &&
    typeStrings(
      (property.typeAnnotation as Node).typeAnnotation as Node,
      shape!.file
    )
  return strings ?? fail()
}

/**
 * What an expression `useFloating` writes holds: a part of the placement split at `-`
 * (`const [side, align = "center"] = placement.split("-")`, `placement.split("-")[0]`).
 */
function placed(expr: Node, ancestors: readonly Node[], module: Module): Val {
  const node = unwrap(expr)
  const declared =
    node.type === "Identifier"
      ? declarationAt(node.name as string, ancestors)
      : undefined
  if (declared?.kind !== "variable")
    throw new Error("useFloating() writes a value it no longer names")
  let init = unwrap(declared.declarator.init as Node)
  let index = typeof declared.at === "number" ? declared.at : undefined
  if (init.type === "MemberExpression" && init.computed) {
    index = (init.property as Node).value as number
    init = unwrap(init.object as Node)
  }
  const split = unwrap(init.callee as Node)
  const separator = (init.arguments as Node[])[0]?.value
  if (
    index === undefined ||
    split.type !== "MemberExpression" ||
    memberName(split) !== "split" ||
    typeof separator !== "string"
  )
    throw new Error("useFloating() no longer splits the placement it writes")
  const out = blank()
  for (const placement of placements(
    name(split.object) ?? "",
    declared.around,
    module
  )) {
    const piece = placement.split(separator)[index]
    if (piece !== undefined) out.strings.add(piece)
    else out.absent = true
  }
  // `align = "center"`: the default a missing piece takes.
  const pattern = (declared.declarator.id as Node).elements as
    | (Node | null)[]
    | undefined
  const element = pattern?.[index]
  const fallback =
    element?.type === "AssignmentPattern"
      ? unwrap(element.right as Node)
      : undefined
  if (out.absent && fallback) {
    if (fallback.type !== "Literal" || typeof fallback.value !== "string")
      throw new Error("useFloating() no longer defaults a piece to a literal")
    out.absent = false
    out.strings.add(fallback.value)
  }
  return out
}

/**
 * What `useFloating` (`utils/use-floating.svelte.js`) writes once Floating UI has placed the
 * floating element: its `dataset` writes on that element, and on the one it finds inside by a
 * selector (the arrow), with the selector.
 */
function positioning(directory: string) {
  const module = load(path.join(directory, "dist/utils/use-floating.svelte.js"))
  const useFloating = module.declared.get("useFloating")?.node
  if (useFloating?.type !== "FunctionDeclaration")
    throw new Error("use-floating.svelte.js no longer declares useFloating()")
  const floating = new Map<string, Val>()
  const inside = new Map<string, Map<string, Val>>()
  walk(useFloating, (node, ancestors) => {
    if (node.type !== "AssignmentExpression") return
    const left = unwrap(node.left as Node)
    const dataset =
      left.type === "MemberExpression" ? unwrap(left.object as Node) : undefined
    if (
      dataset?.type !== "MemberExpression" ||
      memberName(dataset) !== "dataset"
    )
      return
    const attribute = `data-${memberName(left)!.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
    const target = targetOf(dataset.object as Node, ancestors, useFloating)
    const written = placed(node.right as Node, ancestors, module)
    if (target === "floating") floating.set(attribute, written)
    else if (target) {
      const list = inside.get(target.inside) ?? new Map<string, Val>()
      list.set(attribute, written)
      inside.set(target.inside, list)
    } else
      throw new Error(
        `useFloating() writes ${attribute} on an element it no longer names`
      )
  })
  if (!floating.has("data-side"))
    throw new Error(
      "useFloating() no longer writes data-side on the floating element"
    )
  return { floating, inside }
}

// The vocabulary --------------------------------------------------------------------------------

/** The builders' modules, from `export * from "./Accordion.svelte"` in `dist/builders/index.js`. */
function builderModules(directory: string): Module[] {
  const index = load(path.join(directory, "dist/builders/index.js"))
  return index.body
    .filter((statement) => statement.type === "ExportAllDeclaration")
    .map((statement) =>
      load(local(index.file, (statement.source as Node).value as string)!)
    )
}

/** Every class a module's code makes with `new`, in the members of another class. */
function madeBy(module: Module): Set<string> {
  const out = new Set<string>()
  for (const { node } of module.declared.values()) {
    if (node.type !== "ClassDeclaration") continue
    walk(node.body, (inner) => {
      const made = name(inner.callee)
      if (inner.type === "NewExpression" && made && made !== name(node.id))
        out.add(made)
    })
  }
  return out
}

/** A state from what an attribute can hold. */
function stateOf(
  attribute: string,
  val: Val,
  where: string
): State | undefined {
  if (val.booleans.has(false))
    throw new Error(
      `${where} writes ${attribute} as false, which Svelte writes as the text "false"`
    )
  const values = [...val.strings].filter((string) => string !== "").sort()
  const empty = val.strings.has("") || val.booleans.has(true)
  if (!values.length && !empty && !val.free && !val.unknown) return undefined
  const constant =
    !val.absent &&
    !val.free &&
    !val.unknown &&
    values.length + (empty ? 1 : 0) === 1
  if (constant)
    throw new Error(
      `${where} writes ${attribute} as one constant, a marker: name it in MELT_NOT_STATES`
    )
  const state: State = {
    name: camel(attribute.slice("data-".length)),
    attribute,
    doc: "",
    values: [],
  }
  if (val.free || val.unknown || !values.length) return state
  return { ...state, values, ...(empty ? { presence: true } : {}) }
}

/** A builder's parts, each with its states: its own, those of its bases, and its items'. */
function partsOf(
  builder: Class,
  floating: ReturnType<typeof positioning>
): Map<string, State[]> {
  const candidates: { from: string; name: string; read: Attributes }[] = []
  const seen = new Set<Class>()
  const queue: { cls: Class; props?: Instance["props"] }[] = [{ cls: builder }]
  for (const { cls, props } of queue) {
    if (seen.has(cls)) continue
    seen.add(cls)
    const ctx: Ctx = { self: cls, home: cls, module: cls.module, props }
    for (const found of publicMembers(cls)) {
      const result = readMember(found, ctx, [])
      if (result?.kind === "instance")
        queue.push({ cls: result.cls, props: result.props })
      if (result?.kind === "attributes")
        candidates.push({
          from: `${found.owner.name}.${found.key}`,
          name: pascal(result.marker ?? found.key.replace(/^get(?=[A-Z])/, "")),
          read: result,
        })
    }
  }
  const merged = new Set(candidates.flatMap(({ read }) => [...read.merged]))
  const parts = candidates.filter(({ from }) => !merged.has(from))
  // What `useFloating` writes on a floating part, and on a part its selector finds inside one.
  if (parts.some(({ read }) => read.floating))
    for (const { read } of parts) {
      if (read.floating)
        for (const [key, val] of floating.floating) read.written.set(key, val)
      for (const [selector, written] of floating.inside) {
        const attribute = /^\[([\w-]+)\]$/.exec(selector)?.[1]
        if (attribute && read.written.has(attribute))
          for (const [key, val] of written) read.written.set(key, val)
      }
    }
  const out = new Map<string, State[]>()
  for (const part of parts) {
    const where = `${builder.name}.${part.name}`
    const states = [...part.read.written]
      .filter(([attribute]) => !MELT_NOT_STATES.has(attribute))
      .map(([attribute, val]) => stateOf(attribute, val, where))
      .filter((state): state is State => !!state)
      .sort((a, b) => a.name.localeCompare(b.name))
    if (states.length === 0) continue
    if (out.has(part.name))
      throw new Error(`${builder.name} has two parts named ${part.name}`)
    if (part.name === "Attrs")
      throw new Error(`${where} is an item's attrs with no marker to name it`)
    out.set(part.name, states)
  }
  return new Map([...out].sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * Melt's vocabulary: each builder `melt/builders` exports, with the states of its parts; a builder
 * none of whose parts has a state (Avatar, Toaster) has no entry.
 */
export function melt(): { vocabulary: Vocabulary; version: string } {
  const { directory, version } = installed("melt")
  const identifiers = readFileSync(
    path.join(directory, "dist/utils/identifiers.js"),
    "utf8"
  )
  if (!identifiers.includes("`data-melt-${name}-${part}`"))
    throw new Error(
      "identifiers.js no longer marks a part data-melt-<builder>-<part>"
    )
  const floating = positioning(directory)
  const builders = builderModules(directory)
  const made = new Set(builders.flatMap((module) => [...madeBy(module)]))
  const exported = builders.flatMap((module) =>
    [...module.exported]
      .map((named) => classNamed(module, named))
      .filter((cls): cls is Class => !!cls)
  )
  const bases = new Set(exported.map((cls) => cls.base?.name))
  const vocabulary: Vocabulary = new Map()
  for (const builder of exported) {
    if (made.has(builder.name) || bases.has(builder.name)) continue
    const parts = partsOf(builder, floating)
    if (parts.size > 0) vocabulary.set(builder.name, parts)
  }
  if (!vocabulary.has("Select") || !vocabulary.has("Tabs"))
    throw new Error("melt/builders no longer exports Select and Tabs")
  return { vocabulary: sorted(vocabulary), version }
}
