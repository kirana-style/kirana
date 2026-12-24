/**
 * The Kobalte vocabulary of `@kirana-style/states`, read from `@kobalte/core` (MIT), Kobalte's
 * headless components for SolidJS. Each component is an entry of the package
 * (`@kobalte/core/dialog`) whose namespace holds its parts (`Dialog.Content`, and `Root`); a part's
 * states are the `data-*` attributes its element ends up with.
 *
 * Kobalte ships no data of its states, so they are read from its code: the build it publishes for
 * Solid's compiler (`dist/<entry>/*.jsx`, its JSX kept), by its syntax tree (`oxc-parser`), never by
 * running it. A part's element is the one it renders with the props it is given; its states are
 * what is written there, in attributes and in the objects spread there (a context's `dataset()`,
 * the form control's from `@solid-primitives/a11y`), followed through the contexts and helpers
 * that build them and into the components the element is rendered with (a trigger's button, a
 * content's dismissable layer), plus what the part's handlers write on the element they run on.
 * A value is read from the literals the code writes, else from the literal union the declarations
 * give the attribute or the field it is read from (`Orientation`, `DrawerSide`); any other value is
 * the attribute's presence. Kobalte describes a few states in its JSDoc (`@data`); those are the
 * descriptions, and every other state has none.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs"
import path from "node:path"
import { parseSync } from "oxc-parser"

import { camel, entriesOf, installed, sorted } from "./states-shared.ts"
import type { State, Vocabulary } from "./states-shared.ts"

/**
 * Attributes Kobalte writes or reads that name no state a style keys on, each with why. Any other
 * attribute a part always writes as one constant (a marker) is left out too.
 */
export const KOBALTE_NOT_STATES: ReadonlyMap<string, string> = new Map([
  ["data-key", "carries an item's key in its collection"],
  ["data-value", "echoes a calendar cell's date"],
  [
    "data-kb-menu-value-trigger",
    "echoes a menu's value, for Kobalte to find its trigger",
  ],
  [
    "data-kb-top-layer",
    "marks a layer for Kobalte's own outside-click and inert handling",
  ],
  ["data-live-announcer", "marks the live region Kobalte announces through"],
  ["data-popper-positioner", "marks every positioner, a constant"],
  ["data-kb-otp-field-root", "marks every one-time code field, a constant"],
  ["data-kb-otp-field-input", "marks every one-time code input, a constant"],
  ["data-kb-resizable-root", "marks every resizable root, a constant"],
  ["data-kb-resizable-panel", "marks every resizable panel, a constant"],
  ["data-kb-resizable-handle", "marks every resizable handle, a constant"],
  [
    "data-kb-resizable-handle-start-intersection",
    "marks an element a handle renders inside it, where it meets another handle",
  ],
  [
    "data-kb-resizable-handle-end-intersection",
    "marks an element a handle renders inside it, where it meets another handle",
  ],
  [
    "data-no-drag",
    "is read from the user's own elements inside a drawer, never written",
  ],
  [
    "data-kb-theme",
    "marks the colour scheme on the page's root element, set by the colour mode provider",
  ],
  [
    "data-pointer-type",
    "records the last pointer's type for a trigger's own click handling",
  ],
])

// Reading modules -------------------------------------------------------------------------------

/** An ESTree node, as `oxc-parser` returns it. */
type Node = { type: string; start: number; end: number; [key: string]: unknown }

/** A comment, as `oxc-parser` returns it. */
type Comment = { type: string; value: string; start: number; end: number }

/** A module read: its syntax tree and comments, its scope and its exports. */
type Module = {
  file: string
  text: string
  program: Node
  comments: Comment[]
  env: Env
  /** Exported name → binding. */
  exported: Map<string, () => Binding | undefined>
  /** Modules whose exports this one passes on whole (`export * from`). */
  stars: string[]
}

/**
 * What a name stands for: an expression in its scope, a member or an item of another binding, a
 * `let` set by assignments, an import from a package read as opaque, or nothing known.
 */
type Binding =
  | { node: Node; env: Env }
  | { of: Binding; key: string }
  | { item: Binding; index: number; pattern: Node; env: Env }
  | { assigned: string; scope: Node; env: Env }
  | { external: string; name: string }
  | { namespace: string }
  | { opaque: string }
  | { link: () => Binding | undefined }

/** A scope: the names it binds, inside the scope around it. */
type Env = { module: Module; vars: Map<string, Binding>; parent?: Env }

/** A value as far as it can be read without running the code. */
type Value =
  | { kind: "object"; entries: Entry[] }
  | { kind: "function"; node: Node; env: Env }
  | { kind: "external"; module: string; name: string }
  /** What `createContext` returns, known by its call. */
  | { kind: "context"; node: Node }
  /** `partial` when some of the options could not be read. */
  | { kind: "union"; options: Value[]; partial?: boolean }
  | { kind: "literal"; value: unknown }
  | { kind: "unknown" }

/** An object's entry: a key's expression (a getter's function), or what it spreads. */
type Entry =
  | { key: string; node: Node; env: Env; getter?: boolean }
  | { spread: Node; env: Env }

const UNKNOWN: Value = { kind: "unknown" }

const modules = new Map<string, Module>()
/** Each node's parent, for the scope a node is read in. */
const parents = new WeakMap<object, Node>()

/** Whether a node is a function, of any of its three forms. */
const isFunction = (node: Node | undefined) =>
  !!node &&
  (node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression" ||
    node.type === "FunctionDeclaration")

/** Every node under `node`, in source order, nested functions included unless `shallow`. */
function walk(node: unknown, visit: (node: Node) => void, shallow = false) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, shallow)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  if (typeof current.type === "string") visit(current)
  for (const [key, value] of Object.entries(current)) {
    if (key === "parent" || !value || typeof value !== "object") continue
    if (shallow && isFunction(value as Node)) continue
    walk(value, visit, shallow)
  }
}

/** Records every node's parent under `node`. */
function link(node: unknown, parent?: Node) {
  if (Array.isArray(node)) {
    for (const item of node) link(item, parent)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  const isNode = typeof current.type === "string"
  if (isNode && parent) parents.set(current, parent)
  for (const [key, value] of Object.entries(current))
    if (key !== "parent" && value && typeof value === "object")
      link(value, isNode ? current : parent)
}

/** An identifier's name, in code or in a JSX tag. */
const name = (node: unknown) =>
  (node as Node | null)?.type === "Identifier" ||
  (node as Node | null)?.type === "JSXIdentifier"
    ? ((node as Node).name as string)
    : undefined

/** A property's key, `foo` or `"data-foo"`, when it is not computed. */
function staticKey(property: Node): string | undefined {
  if (property.computed) return undefined
  const key = property.key as Node
  if (key.type === "Identifier") return key.name as string
  if (key.type === "Literal" && typeof key.value === "string") return key.value
  return undefined
}

/** A property's key, a computed one included when it is a constant (`[DATA_TOP_LAYER_ATTR]`). */
function keyOf(property: Node, env: Env): string | undefined {
  if (!property.computed) return staticKey(property)
  const key = evaluate(property.key as Node, env)
  return key.kind === "literal" && typeof key.value === "string"
    ? key.value
    : undefined
}

/** The packages whose code is read; any other import is opaque (`solid-js`, `@floating-ui/dom`). */
const READ = /^@(?:kobalte|solid-primitives)\//

/** The file a package's entry resolves to, for its code or its declarations. */
function resolvePackage(
  from: string,
  specifier: string,
  kind: "code" | "types"
): string | undefined {
  const segments = specifier.split("/")
  const packageName = segments
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/")
  const subpath = `.${specifier.slice(packageName.length)}`
  for (let directory = path.dirname(from); ;) {
    const candidate = path.join(directory, "node_modules", packageName)
    if (existsSync(path.join(candidate, "package.json"))) {
      const manifest = JSON.parse(
        readFileSync(path.join(candidate, "package.json"), "utf8")
      ) as Record<string, unknown>
      const target =
        exportTarget(manifest.exports, subpath, kind) ??
        (subpath === "."
          ? ((kind === "types"
              ? manifest.types
              : (manifest.module ?? manifest.main)) as string | undefined)
          : undefined)
      return target ? path.join(realpathSync(candidate), target) : undefined
    }
    const up = path.dirname(directory)
    if (up === directory) return undefined
    directory = up
  }
}

/** The target of a subpath in a package's `exports`, by the conditions of code or declarations. */
function exportTarget(
  exports: unknown,
  subpath: string,
  kind: "code" | "types"
): string | undefined {
  if (!exports || typeof exports !== "object") return undefined
  const keyed = Object.keys(exports).some((key) => key.startsWith("."))
  const entry = keyed
    ? (exports as Record<string, unknown>)[subpath]
    : subpath === "."
      ? exports
      : undefined
  const order = kind === "types" ? ["types", "import"] : ["import", "default"]
  const pick = (value: unknown): string | undefined => {
    if (typeof value === "string") return value
    if (!value || typeof value !== "object") return undefined
    for (const condition of [...order, "default"])
      if (condition in value) {
        const found = pick((value as Record<string, unknown>)[condition])
        if (found) return found
      }
    return undefined
  }
  return pick(entry)
}

/** Where an import of a module's code points: a file read as code, or an opaque package. */
function importTarget(from: string, specifier: string): string | undefined {
  if (specifier.startsWith(".")) {
    const file = path.resolve(path.dirname(from), specifier)
    return existsSync(file) ? file : undefined
  }
  return READ.test(specifier)
    ? resolvePackage(from, specifier, "code")
    : undefined
}

/** A module of the package or of a package it reads, parsed once. */
function load(file: string): Module {
  const known = modules.get(file)
  if (known) return known
  const text = readFileSync(file, "utf8")
  const { program, comments, errors } = parseSync(path.basename(file), text)
  if (errors.length > 0)
    throw new Error(`${path.basename(file)}: ${errors[0]!.message}`)
  const module = {
    file,
    text,
    program: program as unknown as Node,
    comments: comments as Comment[],
    exported: new Map(),
    stars: [],
  } as unknown as Module
  module.env = { module, vars: new Map() }
  modules.set(file, module)
  link(program)
  for (const statement of (program as unknown as Node).body as Node[])
    readStatement(module, statement)
  return module
}

/** Binds what a top-level statement declares, imports and exports. */
function readStatement(module: Module, statement: Node) {
  const declaration =
    statement.type === "ExportNamedDeclaration"
      ? (statement.declaration as Node | null)
      : statement
  if (declaration) bindDeclarations(declaration, module.env, true)
  if (statement.type === "ImportDeclaration") {
    const specifier = (statement.source as Node).value as string
    const from = importTarget(module.file, specifier)
    for (const imported of statement.specifiers as Node[]) {
      const as = name(imported.local)!
      if (imported.type === "ImportNamespaceSpecifier") {
        module.env.vars.set(
          as,
          from ? { namespace: from } : { opaque: specifier }
        )
        continue
      }
      const original =
        imported.type === "ImportSpecifier"
          ? (name(imported.imported) ??
            ((imported.imported as Node).value as string))
          : "default"
      module.env.vars.set(
        as,
        from
          ? { link: () => exportOf(load(from), original) }
          : { external: specifier, name: original }
      )
    }
  }
  if (statement.type === "ExportAllDeclaration") {
    const from = importTarget(
      module.file,
      (statement.source as Node).value as string
    )
    if (from) module.stars.push(from)
  }
  if (statement.type === "ExportNamedDeclaration") {
    const from = statement.source
      ? importTarget(module.file, (statement.source as Node).value as string)
      : undefined
    for (const specifier of statement.specifiers as Node[]) {
      const exported =
        name(specifier.exported) ??
        ((specifier.exported as Node).value as string)
      const own =
        name(specifier.local) ?? ((specifier.local as Node).value as string)
      module.exported.set(exported, () =>
        statement.source
          ? from
            ? exportOf(load(from), own)
            : undefined
          : module.env.vars.get(own)
      )
    }
    if (declaration)
      for (const declared of declaredNames(declaration))
        module.exported.set(declared, () => module.env.vars.get(declared))
  }
}

/** A module's export by name, through what it passes on whole. */
function exportOf(module: Module, exported: string): Binding | undefined {
  const own = module.exported.get(exported)
  if (own) return own()
  for (const star of module.stars) {
    const found = exportOf(load(star), exported)
    if (found) return found
  }
  return undefined
}

/** The names a top-level declaration exports. */
function declaredNames(declaration: Node): string[] {
  if (declaration.type === "FunctionDeclaration") return [name(declaration.id)!]
  if (declaration.type === "VariableDeclaration")
    return (declaration.declarations as Node[]).flatMap((declarator) => {
      const declared = name(declarator.id)
      return declared ? [declared] : []
    })
  return []
}

/** Binds the names a declaration introduces (`const { a } = b`, `function f() {}`) into `env`. */
function bindDeclarations(statement: Node, env: Env, topLevel = false) {
  if (statement.type === "FunctionDeclaration") {
    const declared = name(statement.id)
    if (declared && (!topLevel || !env.vars.has(declared)))
      env.vars.set(declared, { node: statement, env })
  } else if (statement.type === "VariableDeclaration")
    for (const declarator of statement.declarations as Node[]) {
      const id = declarator.id as Node
      if (declarator.init)
        bindPattern(id, { node: declarator.init as Node, env }, env)
      else if (id.type === "Identifier")
        // A `let` declared empty takes the values it is assigned in the function around it.
        env.vars.set(id.name as string, {
          assigned: id.name as string,
          scope: enclosingFunction(statement) ?? env.module.program,
          env,
        })
    }
}

/** Binds a pattern's names to the parts of `binding` they take. */
function bindPattern(pattern: Node, binding: Binding | undefined, env: Env) {
  if (pattern.type === "Identifier")
    env.vars.set(
      pattern.name as string,
      binding ?? { opaque: pattern.name as string }
    )
  else if (pattern.type === "AssignmentPattern")
    bindPattern(
      pattern.left as Node,
      binding ?? { node: pattern.right as Node, env },
      env
    )
  else if (pattern.type === "ObjectPattern")
    for (const property of pattern.properties as Node[]) {
      if (property.type === "RestElement") {
        bindPattern(property.argument as Node, binding, env)
        continue
      }
      const key = staticKey(property)
      bindPattern(
        property.value as Node,
        key && binding ? { of: binding, key } : undefined,
        env
      )
    }
  else if (pattern.type === "ArrayPattern")
    (pattern.elements as (Node | null)[]).forEach((element, index) => {
      if (element)
        bindPattern(
          element,
          binding ? { item: binding, index, pattern, env } : undefined,
          env
        )
    })
}

/** A name's binding in a scope or the scopes around it. */
function lookup(env: Env | undefined, variable: string): Binding | undefined {
  for (let scope = env; scope; scope = scope.parent) {
    const found = scope.vars.get(variable)
    if (found) return found
  }
  return undefined
}

/** A binding that is not an import. */
type Settled = Exclude<Binding, { link: unknown }>

/** A binding with its imports followed to what they import. */
function settle(binding: Binding | undefined): Settled | undefined {
  let current = binding
  for (let hops = 0; current && "link" in current && hops < 20; hops++)
    current = current.link()
  return current && "link" in current ? undefined : current
}

/** The function a node is in, if any. */
function enclosingFunction(node: Node): Node | undefined {
  for (let up = parents.get(node); up; up = parents.get(up))
    if (isFunction(up)) return up
  return undefined
}

/** The scope a call runs in: its parameters bound to the arguments, its body's declarations. */
function callScope(
  fn: Node,
  parent: Env,
  args: readonly Node[] = [],
  callerEnv?: Env
): Env {
  const env: Env = { module: parent.module, vars: new Map(), parent }
  ;(fn.params as Node[]).forEach((param, index) => {
    const arg = args[index]
    bindPattern(
      param,
      arg && callerEnv && arg.type !== "SpreadElement"
        ? { node: arg, env: callerEnv }
        : undefined,
      env
    )
  })
  const body = fn.body as Node
  if (body.type === "BlockStatement")
    walk(
      body,
      (statement) => {
        if (
          statement.type === "VariableDeclaration" ||
          statement.type === "FunctionDeclaration"
        )
          bindDeclarations(statement, env)
      },
      true
    )
  return env
}

/** Each function's scope as written, its parameters unknown, for reading a part's own code. */
const ownScopes = new Map<Node, Env>()

/** The scope a node is read in: its function's, inside those around it, inside its module's. */
function envAt(node: Node, module: Module): Env {
  const fn = enclosingFunction(node)
  if (!fn) return module.env
  let env = ownScopes.get(fn)
  if (!env) {
    env = callScope(fn, envAt(fn, module))
    ownScopes.set(fn, env)
  }
  return env
}

// Evaluating ------------------------------------------------------------------------------------

/** Calls in progress, so a function that recurses is read once. */
const calling = new Set<Node>()

/** An expression without the parentheses, optional chain and type assertions around it. */
const unwrap = (node: Node): Node =>
  node.type === "ParenthesizedExpression" ||
  node.type === "ChainExpression" ||
  node.type === "TSAsExpression" ||
  node.type === "TSNonNullExpression"
    ? unwrap(node.expression as Node)
    : node

/** One value for several a node may hold, the unknown ones dropped and noted as `partial`. */
function union(options: Value[]): Value {
  const known = options.filter((option) => option.kind !== "unknown")
  if (known.length === 0) return UNKNOWN
  const partial =
    known.length < options.length ||
    known.some((option) => option.kind === "union" && option.partial)
  if (known.length === 1 && !partial) return known[0]!
  return { kind: "union", options: known, ...(partial ? { partial } : {}) }
}

/** What a binding holds. */
function valueOf(binding: Binding | undefined, depth: number): Value {
  const settled = settle(binding)
  if (!settled || "opaque" in settled || "assigned" in settled) return UNKNOWN
  if ("external" in settled)
    return { kind: "external", module: settled.external, name: settled.name }
  if ("node" in settled) return evaluate(settled.node, settled.env, depth)
  if ("item" in settled) return UNKNOWN
  if ("namespace" in settled) {
    const module = load(settled.namespace)
    const entries: Entry[] = []
    for (const exported of module.exported.keys()) {
      const target = settle(exportOf(module, exported))
      if (target && "node" in target)
        entries.push({ key: exported, node: target.node, env: target.env })
    }
    return { kind: "object", entries }
  }
  return member(valueOf(settled.of, depth + 1), settled.key, depth + 1)
}

/** Objects built from their arguments: `merge(defaults, props)`, `Object.assign(Root, parts)`. */
const spreading = (args: readonly Node[], env: Env): Value => ({
  kind: "object",
  entries: args.map((arg) => ({ spread: arg, env })),
})

/** What one of Solid's functions returns, as far as the states need it. */
function solid(
  fn: string,
  args: readonly Node[],
  env: Env,
  call: Node,
  depth: number
): Value {
  const first = args[0]
  switch (fn) {
    case "createContext":
      return { kind: "context", node: call }
    case "useContext": {
      const context = first ? evaluate(first, env, depth + 1) : UNKNOWN
      return context.kind === "context" ? provided(context.node) : UNKNOWN
    }
    // A memo is read as the function it runs: `dataset()` returns what the memo's function does.
    case "createMemo":
      return first ? evaluate(first, env, depth + 1) : UNKNOWN
    case "merge":
    case "mergeProps":
      return spreading(args, env)
    case "omit":
      return first ? evaluate(first, env, depth + 1) : UNKNOWN
    case "untrack": {
      const inner = first ? evaluate(first, env, depth + 1) : UNKNOWN
      return inner.kind === "function"
        ? invoke(inner, [], env, depth + 1)
        : inner
    }
    default:
      return UNKNOWN
  }
}

/** What an expression holds, as far as it can be read. */
function evaluate(raw: Node, env: Env, depth = 0): Value {
  if (depth > 60) return UNKNOWN
  const node = unwrap(raw)
  switch (node.type) {
    case "Identifier":
      if (node.name === "undefined")
        return { kind: "literal", value: undefined }
      return valueOf(lookup(env, node.name as string), depth + 1)
    case "Literal":
      return { kind: "literal", value: node.value }
    case "TemplateLiteral":
      return (node.expressions as Node[]).length === 0
        ? {
            kind: "literal",
            value: ((node.quasis as Node[])[0]!.value as { cooked: string })
              .cooked,
          }
        : UNKNOWN
    case "ObjectExpression":
      return {
        kind: "object",
        entries: (node.properties as Node[]).flatMap((property): Entry[] => {
          if (property.type === "SpreadElement")
            return [{ spread: property.argument as Node, env }]
          const key = keyOf(property, env)
          if (!key) return []
          return [
            {
              key,
              node: property.value as Node,
              env,
              ...(property.kind === "get" ? { getter: true } : {}),
            },
          ]
        }),
      }
    case "ArrowFunctionExpression":
    case "FunctionExpression":
    case "FunctionDeclaration":
      return { kind: "function", node, env }
    case "ConditionalExpression":
      return union([
        evaluate(node.consequent as Node, env, depth + 1),
        evaluate(node.alternate as Node, env, depth + 1),
      ])
    case "LogicalExpression":
      return node.operator === "&&"
        ? evaluate(node.right as Node, env, depth + 1)
        : union([
            evaluate(node.left as Node, env, depth + 1),
            evaluate(node.right as Node, env, depth + 1),
          ])
    case "SequenceExpression":
      return evaluate((node.expressions as Node[]).at(-1)!, env, depth + 1)
    case "MemberExpression": {
      const key = memberKey(node, env)
      return key === undefined
        ? UNKNOWN
        : member(evaluate(node.object as Node, env, depth + 1), key, depth + 1)
    }
    case "CallExpression":
      return evaluateCall(node, env, depth)
    default:
      return UNKNOWN
  }
}

/** What a call returns: a Solid function's result, a namespace's object, or the callee's returns. */
function evaluateCall(node: Node, env: Env, depth: number): Value {
  const args = node.arguments as Node[]
  const target = unwrap(node.callee as Node)
  // `Object.assign(DialogRoot, { Content, … })`: the namespace a component's parts hang on.
  if (
    target.type === "MemberExpression" &&
    name(target.object) === "Object" &&
    memberKey(target, env) === "assign"
  )
    return spreading(args, env)
  // The bundler's namespace object, `__exportAll({ Root: () => ButtonRoot })`: each key a getter.
  if (name(target) === "__exportAll" && args[0]?.type === "ObjectExpression")
    return {
      kind: "object",
      entries: (args[0].properties as Node[]).flatMap((property): Entry[] => {
        const key = staticKey(property)
        return key
          ? [{ key, node: property.value as Node, env, getter: true }]
          : []
      }),
    }
  const calls = (callee: Value): Value =>
    callee.kind === "function"
      ? invoke(callee, args, env, depth + 1)
      : callee.kind === "external"
        ? solid(callee.name, args, env, node, depth + 1)
        : callee.kind === "union"
          ? union(callee.options.map(calls))
          : UNKNOWN
  return calls(evaluate(node.callee as Node, env, depth + 1))
}

/** A member expression's key, a computed one included when it is a constant. */
function memberKey(node: Node, env: Env): string | undefined {
  const property = node.property as Node
  if (!node.computed) return name(property)
  const key = evaluate(property, env)
  return key.kind === "literal" && typeof key.value === "string"
    ? key.value
    : undefined
}

/** A member of a value: the last entry of that key, or the member of what it spreads. */
function member(value: Value, key: string, depth: number): Value {
  if (depth > 60) return UNKNOWN
  if (value.kind === "union")
    return union(value.options.map((option) => member(option, key, depth + 1)))
  if (value.kind !== "object") return UNKNOWN
  for (let index = value.entries.length - 1; index >= 0; index--) {
    const entry = value.entries[index]!
    if ("key" in entry) {
      if (entry.key !== key) continue
      const found = evaluate(entry.node, entry.env, depth + 1)
      return entry.getter && found.kind === "function"
        ? invoke(found, [], entry.env, depth + 1)
        : found
    }
    const found = member(
      evaluate(entry.spread, entry.env, depth + 1),
      key,
      depth + 1
    )
    if (found.kind !== "unknown") return found
  }
  return UNKNOWN
}

/** What a function returns: its expression body, or the argument of each of its `return`s. */
function returns(fn: Node): Node[] {
  const body = fn.body as Node
  if (body.type !== "BlockStatement") return [body]
  const out: Node[] = []
  walk(
    body,
    (node) => {
      if (node.type === "ReturnStatement" && node.argument)
        out.push(node.argument as Node)
    },
    true
  )
  return out
}

/** What a function returns when called with some arguments. */
function invoke(
  fn: { node: Node; env: Env },
  args: readonly Node[],
  callerEnv: Env,
  depth: number
): Value {
  if (calling.has(fn.node)) return UNKNOWN
  calling.add(fn.node)
  try {
    const env = callScope(fn.node, fn.env, args, callerEnv)
    return union(returns(fn.node).map((node) => evaluate(node, env, depth + 1)))
  } finally {
    calling.delete(fn.node)
  }
}

// Contexts --------------------------------------------------------------------------------------

/** Each context's providers, `<DialogContext value={context}>`, by its `createContext` call. */
let providers: Map<Node, { node: Node; env: Env }[]> | undefined
const providedValues = new Map<Node, Value>()

/** Finds every element that provides a context, in the modules read so far. */
function indexProviders() {
  providers = new Map()
  for (const module of modules.values())
    walk(module.program, (node) => {
      if (node.type !== "JSXOpeningElement") return
      const env = envAt(node, module)
      const tag = jsxValue(node.name as Node, env)
      if (tag.kind !== "context") return
      const value = (node.attributes as Node[]).find(
        (attribute) =>
          attribute.type === "JSXAttribute" &&
          name(attribute.name) === "value" &&
          (attribute.value as Node | null)?.type === "JSXExpressionContainer"
      )
      if (!value) return
      const list = providers!.get(tag.node) ?? []
      list.push({
        node: (value.value as Node).expression as Node,
        env,
      })
      providers!.set(tag.node, list)
    })
}

/** What a context holds: every value provided for it, and the default it is created with. */
function provided(context: Node): Value {
  const known = providedValues.get(context)
  if (known) return known
  // Read once, unknown while it is being read, so a provider that reads its own context ends.
  providedValues.set(context, UNKNOWN)
  if (!providers) indexProviders()
  const fallback = (context.arguments as Node[])[0]
  const options = (providers!.get(context) ?? []).map(({ node, env }) =>
    evaluate(node, env)
  )
  if (fallback) {
    const module = [...modules.values()].find((candidate) =>
      within(context, candidate.program)
    )
    if (module) options.push(evaluate(fallback, envAt(context, module)))
  }
  const value = union(options)
  providedValues.set(context, value)
  return value
}

/** Whether a node lies within another. */
function within(node: Node, ancestor: Node): boolean {
  for (let up: Node | undefined = node; up; up = parents.get(up))
    if (up === ancestor) return true
  return false
}

/** What a JSX tag names: a component, a context, or nothing (an element of the page). */
function jsxValue(tag: Node, env: Env, inner = false): Value {
  // A lower-case tag is an element of the page; a lower-case object (`button_exports.Root`) is not.
  if (tag.type === "JSXIdentifier")
    return /^[a-z]/.test(tag.name as string) && !inner
      ? UNKNOWN
      : valueOf(lookup(env, tag.name as string), 0)
  if (tag.type === "JSXMemberExpression")
    return member(
      jsxValue(tag.object as Node, env, true),
      (tag.property as Node).name as string,
      0
    )
  return UNKNOWN
}

// What an attribute is written with -------------------------------------------------------------

/**
 * What a part writes on one attribute, over every place it sets it: its presence (`""`), string
 * literals, the fields its value is read from (`orientation`), or a value no key can list (`open`).
 * `varies` is false for a constant.
 */
type Written = {
  presence: boolean
  values: string[]
  fields: string[]
  open: boolean
  varies: boolean
}

/** An attribute nothing has been seen to write yet. */
const nothing = (): Written => ({
  presence: false,
  values: [],
  fields: [],
  open: false,
  varies: false,
})

/** Adds what another place writes on an attribute to what is known of it. */
function mergeWritten(into: Written, more: Written) {
  into.presence ||= more.presence
  into.open ||= more.open
  into.varies ||= more.varies
  for (const value of more.values)
    if (!into.values.includes(value)) into.values.push(value)
  for (const field of more.fields)
    if (!into.fields.includes(field)) into.fields.push(field)
}

const COMPARISONS = new Set([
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
])

/** What an expression writes on an attribute. Solid writes `true` empty and drops `false`. */
function written(
  raw: Node,
  env: Env,
  out = nothing(),
  seen = new Set<Node>(),
  depth = 0
): Written {
  const node = unwrap(raw)
  if (depth > 40 || seen.has(node)) {
    out.open = true
    return out
  }
  seen.add(node)
  const recurse = (next: Node, nextEnv: Env) =>
    written(next, nextEnv, out, seen, depth + 1)
  switch (node.type) {
    case "Literal":
      if (typeof node.value === "string") {
        if (node.value === "") out.presence = true
        else if (!out.values.includes(node.value)) out.values.push(node.value)
      } else if (node.value === true) out.presence = true
      else if (typeof node.value === "number") out.open = true
      break
    case "TemplateLiteral":
      if ((node.expressions as Node[]).length === 0) {
        const cooked = ((node.quasis as Node[])[0]!.value as { cooked: string })
          .cooked
        if (cooked === "") out.presence = true
        else if (!out.values.includes(cooked)) out.values.push(cooked)
      } else out.open = true
      break
    case "UnaryExpression":
      out.varies = true
      if (node.operator === "!") out.presence = true
      else if (node.operator !== "void") out.open = true
      break
    case "BinaryExpression":
      out.varies = true
      if (COMPARISONS.has(node.operator as string)) out.presence = true
      else out.open = true
      break
    case "ConditionalExpression":
      out.varies = true
      recurse(node.consequent as Node, env)
      recurse(node.alternate as Node, env)
      break
    case "LogicalExpression":
      out.varies = true
      if (node.operator !== "&&") recurse(node.left as Node, env)
      recurse(node.right as Node, env)
      break
    case "Identifier":
      if (node.name !== "undefined") writtenName(node, env, out, recurse)
      break
    case "MemberExpression": {
      out.varies = true
      const key = memberKey(node, env)
      const object = evaluate(node.object as Node, env)
      // `TYPE_MAPPING[segment.type]`: any value of a table of constants.
      if (key === undefined) {
        if (object.kind === "object")
          for (const entry of object.entries)
            if ("key" in entry) recurse(entry.node, entry.env)
        out.open ||= object.kind !== "object"
        break
      }
      const found = keyEntries(object, key)
      for (const entry of found.entries) recurse(entry.node, entry.env)
      if (!found.complete && !out.fields.includes(key)) out.fields.push(key)
      break
    }
    case "CallExpression":
      out.varies = true
      writtenCall(node, env, out, recurse)
      break
    default:
      out.varies = true
      out.open = true
  }
  return out
}

/** What a name writes: its expression, the values a `let` is assigned, or the field it names. */
function writtenName(
  node: Node,
  env: Env,
  out: Written,
  recurse: (next: Node, nextEnv: Env) => void
) {
  out.varies = true
  const binding = settle(lookup(env, node.name as string))
  if (binding && "node" in binding) recurse(binding.node, binding.env)
  else if (binding && "assigned" in binding)
    walk(binding.scope, (assignment) => {
      if (
        assignment.type === "AssignmentExpression" &&
        name(assignment.left) === binding.assigned
      )
        recurse(assignment.right as Node, envAt(assignment, binding.env.module))
    })
  else if (binding && "of" in binding) {
    const found = keyEntries(valueOf(binding.of, 0), binding.key)
    for (const entry of found.entries) recurse(entry.node, entry.env)
    if (!found.complete && !out.fields.includes(binding.key))
      out.fields.push(binding.key)
  } else if (!out.fields.includes(node.name as string))
    out.fields.push(node.name as string)
}

/** What a call writes: a signal's values, a function's returns, or the method it names. */
function writtenCall(
  node: Node,
  env: Env,
  out: Written,
  recurse: (next: Node, nextEnv: Env) => void
) {
  const target = unwrap(node.callee as Node)
  const binding =
    target.type === "Identifier"
      ? settle(lookup(env, target.name as string))
      : undefined
  // `const [motion, setMotion] = createSignal()`: what it starts with and what it is set to.
  if (binding && "item" in binding && binding.index === 0) {
    const signal = signalOf(binding)
    if (signal) {
      const [initial] = signal.call.arguments as Node[]
      if (initial) recurse(initial, binding.env)
      const setter = name((binding.pattern.elements as (Node | null)[])[1])
      const scope = enclosingFunction(binding.pattern)
      if (setter && scope)
        walk(scope, (call) => {
          if (call.type !== "CallExpression" || name(call.callee) !== setter)
            return
          const [value] = call.arguments as Node[]
          if (value) recurse(value, envAt(call, binding.env.module))
        })
      return
    }
  }
  const callee = evaluate(node.callee as Node, env)
  const functions =
    callee.kind === "function"
      ? [callee]
      : callee.kind === "union"
        ? callee.options.filter((option) => option.kind === "function")
        : []
  for (const fn of functions as Extract<Value, { kind: "function" }>[]) {
    if (calling.has(fn.node)) continue
    calling.add(fn.node)
    try {
      const scope = callScope(fn.node, fn.env, node.arguments as Node[], env)
      for (const result of returns(fn.node)) recurse(result, scope)
    } finally {
      calling.delete(fn.node)
    }
  }
  if (functions.length > 0 && callee.kind === "function") return
  // A method of an object built at run time (`context.orientation()`): the field it names.
  const method =
    target.type === "MemberExpression" ? memberKey(target, env) : undefined
  if (method === undefined) out.open = true
  else if (!out.fields.includes(method)) out.fields.push(method)
}

/** The `createSignal` call an array pattern's item comes from. */
function signalOf(binding: Extract<Binding, { item: unknown }>) {
  const source = settle(binding.item)
  if (!source || !("node" in source)) return undefined
  const call = unwrap(source.node)
  if (call.type !== "CallExpression") return undefined
  const callee = evaluate(call.callee as Node, source.env)
  return callee.kind === "external" && callee.name === "createSignal"
    ? { call }
    : undefined
}

/**
 * The entries of a key in a value, over each option of a union, and whether they are all it can
 * hold: not when an option could not be read or lacks the key.
 */
function keyEntries(
  value: Value,
  key: string
): { entries: { node: Node; env: Env }[]; complete: boolean } {
  if (value.kind === "union") {
    const each = value.options.map((option) => keyEntries(option, key))
    return {
      entries: each.flatMap((found) => found.entries),
      complete: !value.partial && each.every((found) => found.complete),
    }
  }
  if (value.kind !== "object") return { entries: [], complete: false }
  // A later spread that cannot be read may set the key too: the props a part is given, spread
  // over its defaults (`merge({ orientation: "horizontal" }, props)`).
  let unread = false
  for (let index = value.entries.length - 1; index >= 0; index--) {
    const entry = value.entries[index]!
    if ("key" in entry) {
      if (entry.key !== key) continue
      if (!entry.getter) return { entries: [entry], complete: !unread }
      const getter = unwrap(entry.node)
      const scope = callScope(getter, entry.env)
      return {
        entries: returns(getter).map((node) => ({ node, env: scope })),
        complete: !unread,
      }
    }
    const inner = keyEntries(evaluate(entry.spread, entry.env), key)
    if (inner.entries.length > 0)
      return { entries: inner.entries, complete: inner.complete && !unread }
    unread ||= !inner.complete
  }
  return { entries: [], complete: false }
}

/** The `data-*` entries of a value spread on an element, each with what it writes. */
function dataEntries(
  value: Value,
  out: Map<string, Written>,
  conditional = false,
  depth = 0
) {
  if (depth > 20) return
  if (value.kind === "union") {
    for (const option of value.options)
      dataEntries(option, out, true, depth + 1)
    return
  }
  if (value.kind !== "object") return
  for (const entry of value.entries) {
    if ("spread" in entry) {
      dataEntries(
        evaluate(entry.spread, entry.env),
        out,
        conditional,
        depth + 1
      )
      continue
    }
    if (!entry.key.startsWith("data-")) continue
    const wrote = nothing()
    if (entry.getter) {
      const getter = unwrap(entry.node)
      const scope = callScope(getter, entry.env)
      for (const result of returns(getter)) written(result, scope, wrote)
    } else written(entry.node, entry.env, wrote)
    wrote.varies ||= conditional
    add(out, entry.key, wrote)
  }
}

/** Records what an attribute is written with, beside what is already known of it. */
function add(out: Map<string, Written>, attribute: string, wrote: Written) {
  const known = out.get(attribute)
  if (known) mergeWritten(known, wrote)
  else out.set(attribute, wrote)
}

// A part's element ------------------------------------------------------------------------------

/** The attributes on one element a part may render, by name. */
type Element = Map<string, Written>

/** A component's elements, one per way it renders, with the descriptions its JSDoc gives. */
type Rendered = { elements: Element[]; docs: Map<string, string> }

/** What each component renders, by the names it is handed its props under (none: as its own). */
const renderedBy = new Map<Node, Map<string, Rendered>>()

/**
 * The names in a component's body that hold the props it is given: the parameter, and what is
 * made from it (`merge(defaults, props)`, `omit(mergedProps, …)`, `() => omit(others, …)`). A
 * component handed another's props under names of its own (`<Inner others={others} />`) holds
 * them where it reads one of those off its parameter (`props.others`), which is not itself them.
 */
function propsNames(fn: Node, handed?: ReadonlySet<string>): Set<string> {
  const names = new Set<string>()
  const first = (fn.params as Node[])[0]
  const parameter =
    first?.type === "Identifier" ? (first.name as string) : undefined
  if (parameter && !handed) names.add(parameter)
  const isHanded = (raw: Node) => {
    const node = unwrap(raw)
    return (
      handed !== undefined &&
      node.type === "MemberExpression" &&
      !node.computed &&
      name(node.object) === parameter &&
      handed.has(name(node.property) ?? "")
    )
  }
  const declarators: Node[] = []
  walk(fn.body, (node) => {
    if (node.type === "VariableDeclarator" && node.init) declarators.push(node)
  })
  for (let grown = true; grown;) {
    grown = false
    for (const declarator of declarators)
      if (
        isHanded(declarator.init as Node) ||
        fromProps(declarator.init as Node, names)
      )
        walk(declarator.id, (id) => {
          if (id.type === "Identifier" && !names.has(id.name as string)) {
            names.add(id.name as string)
            grown = true
          }
        })
  }
  return names
}

/** Whether an expression is the props or made from them, not a single prop read from them. */
function fromProps(raw: Node, names: ReadonlySet<string>): boolean {
  const node = unwrap(raw)
  if (node.type === "Identifier") return names.has(node.name as string)
  if (node.type === "ArrowFunctionExpression" && node.expression)
    return fromProps(node.body as Node, names)
  if (node.type === "ConditionalExpression")
    return (
      fromProps(node.consequent as Node, names) ||
      fromProps(node.alternate as Node, names)
    )
  if (node.type === "CallExpression")
    return (
      fromProps(node.callee as Node, names) ||
      (node.arguments as Node[]).some((arg) => fromProps(arg, names))
    )
  return false
}

/** The names a component's props are handed on under, whole: `<Inner others={others} />`. */
function handedOn(opening: Node, own: ReadonlySet<string>): Set<string> {
  const names = new Set<string>()
  for (const attribute of opening.attributes as Node[]) {
    const value = attribute.value as Node | null
    const handedName = name(attribute.name)
    if (
      handedName &&
      value?.type === "JSXExpressionContainer" &&
      fromProps(value.expression as Node, own)
    )
      names.add(handedName)
  }
  return names
}

/** What one element's attributes write, in the order Solid applies them. */
function attributesOf(opening: Node, env: Env): Element {
  const out: Element = new Map()
  for (const attribute of opening.attributes as Node[]) {
    if (attribute.type === "JSXSpreadAttribute") {
      dataEntries(evaluate(attribute.argument as Node, env), out)
      continue
    }
    const attributeName = name(attribute.name)
    if (!attributeName?.startsWith("data-")) continue
    const value = attribute.value as Node | null
    const wrote = nothing()
    if (!value) wrote.presence = true
    else if (value.type === "JSXExpressionContainer")
      written(value.expression as Node, env, wrote)
    else written(value, env, wrote)
    add(out, attributeName, wrote)
  }
  return out
}

/** What a part's handlers write on the element they run on (`e.currentTarget.setAttribute`). */
function handlerWrites(fn: Node, module: Module): Element {
  const out: Element = new Map()
  const onTarget = (node: unknown) => {
    const target = node as Node
    return (
      target?.type === "MemberExpression" &&
      name(target.property) === "currentTarget"
    )
  }
  walk(fn.body, (node) => {
    if (node.type === "CallExpression") {
      const callee = unwrap(node.callee as Node)
      const [attribute, value] = node.arguments as Node[]
      if (
        callee.type === "MemberExpression" &&
        name(callee.property) === "setAttribute" &&
        onTarget(callee.object) &&
        attribute?.type === "Literal" &&
        String(attribute.value).startsWith("data-") &&
        value
      ) {
        const wrote = written(value, envAt(node, module))
        wrote.varies = true
        add(out, attribute.value as string, wrote)
      }
    }
    // `e.currentTarget.dataset.pointerType = …` writes `data-pointer-type`.
    if (node.type === "AssignmentExpression") {
      const left = node.left as Node
      const dataset = left.type === "MemberExpression" ? left.object : undefined
      if (
        (dataset as Node | undefined)?.type === "MemberExpression" &&
        name((dataset as Node).property) === "dataset" &&
        onTarget((dataset as Node).object)
      ) {
        const key = name(left.property)!
        const wrote = written(node.right as Node, envAt(node, module))
        wrote.varies = true
        add(
          out,
          `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
          wrote
        )
      }
    }
  })
  return out
}

/** The states a component's JSDoc describes: an `@data` tag each, its attribute and then its text. */
function dataDocs(fn: Node, module: Module): Map<string, string> {
  const docs = new Map<string, string>()
  // The block comment right before the function, with nothing but space between.
  const comment = module.comments
    .filter(
      (candidate) =>
        candidate.type === "Block" &&
        candidate.end <= fn.start &&
        module.text.slice(candidate.end, fn.start).trim() === ""
    )
    .at(-1)
  for (const line of comment?.value.split("\n") ?? []) {
    const tag = /@data\s+`(data-[a-z-]+)`\s*[\u2014\u2013-]\s*(.+)$/.exec(
      line.trim()
    )
    if (tag) docs.set(tag[1]!, tag[2]!.trim())
  }
  return docs
}

/** The component a tag renders: a function, or the root a namespace is assigned onto. */
function componentOf(
  value: Value
): Extract<Value, { kind: "function" }> | undefined {
  if (value.kind === "function") return value
  const first = value.kind === "object" ? value.entries[0] : undefined
  if (!first || !("spread" in first)) return undefined
  const root = evaluate(first.spread, first.env)
  return root.kind === "function" ? root : undefined
}

/**
 * Every element a component may render with the props it is given, each with what is written on
 * it there and by the component that element is (a part rendered as `<ButtonRoot … {...others}>`
 * has the button's states too). A component it hands those props on to under a name, to spread
 * on an element of its own (a date field's segment, whose editable half is one), renders the
 * part's elements too.
 */
function rendered(
  fn: Node,
  module: Module,
  handed?: ReadonlySet<string>
): Rendered {
  const cached = renderedBy.get(fn) ?? new Map<string, Rendered>()
  renderedBy.set(fn, cached)
  const key = handed ? [...handed].sort().join(" ") : ""
  const known = cached.get(key)
  if (known) return known
  // Nothing while it is being read, so a component that renders itself ends.
  cached.set(key, { elements: [], docs: new Map() })
  const own = propsNames(fn, handed)
  const docs = dataDocs(fn, module)
  const elements: Element[] = []
  walk(fn.body, (node) => {
    if (node.type !== "JSXOpeningElement") return
    const takesProps = (node.attributes as Node[]).some(
      (attribute) =>
        attribute.type === "JSXSpreadAttribute" &&
        fromProps(attribute.argument as Node, own)
    )
    const handsOn = takesProps ? undefined : handedOn(node, own)
    if (handsOn?.size === 0) return
    const env = envAt(node, module)
    const attributes: Element = takesProps ? attributesOf(node, env) : new Map()
    const tag = componentOf(jsxValue(node.name as Node, env))
    if (!tag) {
      if (takesProps) elements.push(attributes)
      return
    }
    // A component: its element has what this one passes it and what it writes itself.
    const inner = rendered(tag.node, tag.env.module, handsOn)
    for (const [attribute, doc] of inner.docs)
      if (!docs.has(attribute)) docs.set(attribute, doc)
    for (const element of inner.elements) {
      const merged: Element = new Map()
      for (const source of [attributes, element])
        for (const [attribute, wrote] of source)
          add(merged, attribute, {
            ...wrote,
            values: [...wrote.values],
            fields: [...wrote.fields],
          })
      elements.push(merged)
    }
  })
  const handlers = handlerWrites(fn, module)
  for (const element of elements)
    for (const [attribute, wrote] of handlers) add(element, attribute, wrote)
  const result = { elements, docs }
  cached.set(key, result)
  return result
}

// Values from the declarations ------------------------------------------------------------------

/** A declaration file: its type aliases, imports, exports and the members its interfaces declare. */
type Declarations = {
  file: string
  aliases: Map<string, Node>
  imports: Map<string, { file?: string; name: string }>
  exports: Map<string, string>
  members: { key: string; type: Node }[]
}

const declarationFiles = new Map<string, Declarations>()

/** Where a declaration file's import points: another declaration file, or nowhere read. */
function declarationTarget(from: string, specifier: string) {
  if (specifier.startsWith(".")) {
    const file = path
      .resolve(path.dirname(from), specifier)
      .replace(/\.js$/, ".d.ts")
    return existsSync(file) ? file : undefined
  }
  return READ.test(specifier)
    ? resolvePackage(from, specifier, "types")
    : undefined
}

/** A declaration file, parsed once. */
function declarations(file: string): Declarations {
  const known = declarationFiles.get(file)
  if (known) return known
  const { program, errors } = parseSync(
    path.basename(file),
    readFileSync(file, "utf8")
  )
  if (errors.length > 0)
    throw new Error(`${path.basename(file)}: ${errors[0]!.message}`)
  const out: Declarations = {
    file,
    aliases: new Map(),
    imports: new Map(),
    exports: new Map(),
    members: [],
  }
  declarationFiles.set(file, out)
  walk(program, (node) => {
    if (node.type === "ImportDeclaration") {
      const target = declarationTarget(
        file,
        (node.source as Node).value as string
      )
      for (const specifier of node.specifiers as Node[])
        out.imports.set(name(specifier.local)!, {
          file: target,
          name:
            specifier.type === "ImportSpecifier"
              ? name(specifier.imported)!
              : "default",
        })
    } else if (node.type === "ExportNamedDeclaration" && !node.source)
      for (const specifier of node.specifiers as Node[])
        out.exports.set(name(specifier.exported)!, name(specifier.local)!)
    else if (node.type === "TSTypeAliasDeclaration")
      out.aliases.set(name(node.id)!, node.typeAnnotation as Node)
    else if (
      node.type === "TSPropertySignature" ||
      node.type === "TSMethodSignature"
    ) {
      const key = staticKey(node)
      const annotation = (
        node.type === "TSPropertySignature"
          ? node.typeAnnotation
          : node.returnType
      ) as Node | null
      if (key && annotation)
        out.members.push({ key, type: annotation.typeAnnotation as Node })
    }
  })
  return out
}

/** The type alias a name in a declaration file stands for, through imports and exports. */
function aliasOf(
  file: Declarations,
  typeName: string,
  depth = 0
): { file: Declarations; type: Node } | undefined {
  if (depth > 20) return undefined
  const own = file.aliases.get(typeName)
  if (own) return { file, type: own }
  const imported = file.imports.get(typeName)
  if (!imported?.file) return undefined
  const target = declarations(imported.file)
  return aliasOf(
    target,
    target.exports.get(imported.name) ?? imported.name,
    depth + 1
  )
}

/** Generic types whose first argument is what they hold: an accessor's value. */
const HOLDERS = new Set(["Accessor", "MaybeAccessor", "MaybeAccessorValue"])

/** The string literals a type allows, and whether it allows anything else. */
function literalsOf(
  type: Node,
  file: Declarations,
  out = { values: [] as string[], other: false },
  depth = 0
) {
  if (depth > 20) {
    out.other = true
    return out
  }
  switch (type.type) {
    case "TSLiteralType": {
      const literal = type.literal as Node
      if (literal.type === "Literal" && typeof literal.value === "string") {
        if (literal.value && !out.values.includes(literal.value))
          out.values.push(literal.value)
      } else out.other = true
      break
    }
    case "TSUnionType":
      for (const option of type.types as Node[])
        literalsOf(option, file, out, depth + 1)
      break
    case "TSUndefinedKeyword":
    case "TSNullKeyword":
    case "TSVoidKeyword":
    case "TSNeverKeyword":
      break
    case "TSParenthesizedType":
      literalsOf(type.typeAnnotation as Node, file, out, depth + 1)
      break
    case "TSFunctionType":
      literalsOf(
        (type.returnType as Node).typeAnnotation as Node,
        file,
        out,
        depth + 1
      )
      break
    case "TSTypeReference": {
      const typeName = name(type.typeName)
      const parameters = (type.typeArguments as Node | null)?.params as
        | Node[]
        | undefined
      const alias = typeName ? aliasOf(file, typeName) : undefined
      if (typeName && HOLDERS.has(typeName) && parameters?.[0])
        literalsOf(parameters[0], file, out, depth + 1)
      else if (alias) literalsOf(alias.type, alias.file, out, depth + 1)
      else out.other = true
      break
    }
    default:
      out.other = true
  }
  return out
}

/** An entry's declaration files: its `index.d.ts` and every one of the package's it imports. */
function entryDeclarations(index: string, root: string): Declarations[] {
  const out: Declarations[] = []
  const queue = [index]
  const seen = new Set(queue)
  while (queue.length > 0) {
    const file = declarations(queue.shift()!)
    out.push(file)
    for (const imported of file.imports.values())
      if (
        imported.file &&
        imported.file.startsWith(root) &&
        !seen.has(imported.file)
      ) {
        seen.add(imported.file)
        queue.push(imported.file)
      }
  }
  return out
}

/** The values the declarations give a member, where every type found for it is a literal union. */
function declaredValues(
  files: readonly Declarations[],
  key: string
): string[] | undefined {
  const values: string[] = []
  for (const file of files)
    for (const declared of file.members)
      if (declared.key === key) {
        const found = literalsOf(declared.type, file)
        if (found.other || found.values.length === 0) continue
        for (const value of found.values)
          if (!values.includes(value)) values.push(value)
      }
  return values.length > 0 ? values : undefined
}

// The vocabulary --------------------------------------------------------------------------------

/** A part's states from the elements it renders: what each attribute is written with. */
function statesOf(part: Rendered, files: readonly Declarations[]): State[] {
  const attributes = new Set(
    part.elements.flatMap((element) => [...element.keys()])
  )
  const states: State[] = []
  for (const attribute of attributes) {
    if (KOBALTE_NOT_STATES.has(attribute)) continue
    const writes = part.elements.flatMap((element) => {
      const wrote = element.get(attribute)
      return wrote ? [wrote] : []
    })
    const wrote = nothing()
    for (const each of writes) mergeWritten(wrote, each)
    // A constant on every element the part renders is a marker, not a state.
    if (!wrote.varies && writes.length === part.elements.length) continue
    const values = [...wrote.values]
    let presence = wrote.presence
    if (wrote.open || wrote.fields.length > 0) {
      // The attribute's declared type, else the type of a field it is read from, in the
      // component's declarations.
      const declared =
        declaredValues(files, attribute) ??
        wrote.fields
          .map((field) => declaredValues(files, field))
          .find((found) => found !== undefined)
      if (!declared) presence = true
      for (const value of declared ?? [])
        if (!values.includes(value)) values.push(value)
    }
    values.sort()
    states.push({
      name: camel(attribute.slice("data-".length)),
      attribute,
      doc: part.docs.get(attribute) ?? "",
      values,
      ...(presence && values.length > 0 ? { presence: true } : {}),
    })
  }
  return states.sort((a, b) => a.name.localeCompare(b.name))
}

/** An entry's namespace (`Dialog`) and its parts by name, each the component it is. */
function namespaceOf(
  module: Module
):
  | { name: string; parts: Map<string, Extract<Value, { kind: "function" }>> }
  | undefined {
  const root = valueOf(exportOf(module, "Root"), 0)
  if (root.kind !== "function") return undefined
  for (const exported of module.exported.keys()) {
    if (!/^[A-Z]/.test(exported) || exported === "Root") continue
    const value = valueOf(exportOf(module, exported), 0)
    const parts = new Map([["Root", root]])
    // `Object.assign(DialogRoot, { Content: DialogContent, … })`, or the root itself (`Button`).
    if (
      value.kind === "object" &&
      value.entries[0] &&
      "spread" in value.entries[0]
    ) {
      const first = evaluate(value.entries[0].spread, value.entries[0].env)
      if (first.kind !== "function" || first.node !== root.node) continue
      for (const entry of value.entries.slice(1))
        if ("spread" in entry) {
          const members = evaluate(entry.spread, entry.env)
          if (members.kind !== "object") continue
          for (const property of members.entries) {
            if (!("key" in property) || !/^[A-Z]/.test(property.key)) continue
            const part = evaluate(property.node, property.env)
            if (part.kind === "function") parts.set(property.key, part)
          }
        }
      return { name: exported, parts }
    }
    if (value.kind === "function" && value.node === root.node)
      return { name: exported, parts }
  }
  return undefined
}

/** Every file under a folder, in name order. */
const filesUnder = (folder: string): string[] =>
  entriesOf(folder).flatMap((entry) => {
    const file = path.join(folder, entry)
    return statSync(file).isDirectory() ? filesUnder(file) : [file]
  })

/**
 * Pairs Kobalte writes as the two sides of one boolean (`data-expanded={isOpen() ? "" : void 0}`
 * beside `data-closed={!isOpen() ? "" : void 0}`, and the toast's `data-opened`), so a part never
 * has both. Each is exported where one part has both presences; the test holds the code to the
 * shape. Another library's `expanded` (a drawer's snap point) can sit beside `closed`, so these are
 * Kobalte's own and not inferred for every vocabulary.
 */
export const KOBALTE_EXCLUSIVE: readonly (readonly [string, string])[] = [
  ["expanded", "closed"],
  ["opened", "closed"],
  ["valid", "invalid"],
]

/** The groups of `KOBALTE_EXCLUSIVE` some part has both presences of. */
function exclusiveOf(vocabulary: Vocabulary): string[][] {
  const groups = new Map<string, string[]>()
  for (const parts of vocabulary.values())
    for (const states of Array.isArray(parts) ? [parts] : parts.values())
      for (const pair of KOBALTE_EXCLUSIVE) {
        const found = pair.map((wanted) =>
          states.find((state) => state.name === wanted && !state.values.length)
        )
        if (found.every(Boolean))
          groups.set(
            pair.join(),
            found.map((state) => `[${state!.attribute}]`)
          )
      }
  return [...groups.values()]
}

/** Kobalte's vocabulary: each component's parts with their states, and the release read. */
export function kobalte(): {
  vocabulary: Vocabulary
  version: string
  exclusive: string[][]
} {
  const core = installed("@kobalte/core", "button")
  const dist = path.join(core.directory, "dist")
  // Every module first, so the contexts' providers are all known before any is read.
  const files = filesUnder(dist)
  for (const file of files) if (file.endsWith(".jsx")) load(file)
  indexProviders()
  const entries = entriesOf(dist).filter((entry) =>
    existsSync(path.join(dist, entry, "index.jsx"))
  )
  const vocabulary: Vocabulary = new Map()
  for (const entry of entries) {
    const namespace = namespaceOf(load(path.join(dist, entry, "index.jsx")))
    if (!namespace) continue
    const own = entryDeclarations(path.join(dist, entry, "index.d.ts"), dist)
    const parts = new Map<string, State[]>()
    for (const [part, fn] of [...namespace.parts].sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      const states = statesOf(rendered(fn.node, fn.env.module), own)
      if (states.length > 0) parts.set(part, states)
    }
    if (parts.size > 0) vocabulary.set(namespace.name, parts)
  }
  const all = sorted(vocabulary)
  return { vocabulary: all, version: core.version, exclusive: exclusiveOf(all) }
}
