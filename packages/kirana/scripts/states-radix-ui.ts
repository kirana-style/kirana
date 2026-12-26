/**
 * The Radix UI vocabulary of `@kirana-style/states`, read from `radix-ui` (MIT, WorkOS), the package
 * that re-exports each `@radix-ui/react-*` primitive as a namespace (`import { Dialog } from
 * "radix-ui"`, then `Dialog.Content`): a component is a namespace, a part one of its capitalised
 * exports. Radix ships no list of its data attributes, so the states are read from each primitive's
 * published code (`dist/index.mjs`) by its syntax tree (`oxc-parser`), never by running it.
 *
 * A part's states are the `data-*` props of the element its component hands its forwarded ref to,
 * and of every component that element is rendered through: the part's inner components
 * (`DialogContent` renders `DialogContentModal`, then `DialogContentImpl`), another primitive's
 * part (a menu's content is a popper's, which writes `data-side`), and the `asChild` wrappers that
 * merge their props onto it (roving focus writes `data-orientation` on each tab). A prop's values
 * are the string literals its expression can give, through the helpers it calls (`getState`), the
 * values it reads in its function and the context providers that set them (the tooltip's
 * `stateAttribute`); `""` or `true` is the attribute's presence. A value the code takes from a prop
 * (`orientation`, a popper's `side`) has the values its declared type fixes, read from the
 * primitive's `.d.mts` files.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

import {
  camel,
  descendants,
  entriesOf,
  identifier,
  installed,
  parsed,
  sorted,
} from "./states-shared.ts"
import type { Node, State, Vocabulary } from "./states-shared.ts"

/** Attributes Radix writes that name no state a style keys on, each with why. */
export const RADIX_NOT_STATES: ReadonlyMap<string, string> = new Map([
  ["data-max", "echoes a progress bar's maximum, a number always present"],
  [
    "data-value",
    "echoes a progress bar's value, a number; its `state` says whether it has one",
  ],
  ["data-lpignore", "asks a password manager to leave a code input alone"],
  ["data-bwignore", "asks a password manager to leave a code input alone"],
  [
    "data-protonpass-ignore",
    "asks a password manager to leave a code input alone",
  ],
  ["data-radix-index", "carries a code input's index"],
  ...[
    "aria-hidden-exclude",
    "aspect-ratio-wrapper",
    "collection-item",
    "focus-guard",
    "menu-content",
    "menubar-content",
    "menubar-subtrigger",
    "otp-input",
    "popover-focus-sentinel",
    "popper-content-wrapper",
    "scroll-area-viewport",
    "select-viewport",
    "toast-announce-alt",
    "toast-announce-exclude",
  ].map((name): [string, string] => [
    `data-radix-${name}`,
    "marks an element for Radix's own code to find",
  ]),
  ...["side", "align"].map((name): [string, string] => [
    `data-radix-popper-${name}`,
    "Radix's own copy of the placement on an anchor, in its namespace and undocumented",
  ]),
])

/** A primitive's published module, parsed once. */
type Module = {
  directory: string
  nodes: Node[]
  parents: Map<Node, Node>
  /** Top-level bindings by name: a declarator's value, or a function declaration. */
  top: Map<string, Node>
  /** Imported names by local name, `*` for a namespace. */
  imports: Map<string, { source: string; imported: string }>
  /** Exported names, each to the local name it exports. */
  exported: Map<string, string>
  /** A context's hook (`useDialogContext`) to the provider that sets it (`DialogProvider`). */
  providers: Map<string, string>
  /** The names `react/jsx-runtime` is imported as (`jsx`, `jsxs`). */
  jsx: Set<string>
}

/** What an attribute's expression gives: its values, its presence, and whether some is unknown. */
type Found = { values: string[]; presence: boolean; open: boolean }

/** Nothing written: `undefined`, `null`, `false`. */
const none = (): Found => ({ values: [], presence: false, open: false })
/** Something not followed: a prop, a number, a value computed at run time. */
const open = (): Found => ({ values: [], presence: false, open: true })

/** Adds what one expression gives to what another does. */
function join(into: Found, more: Found): Found {
  for (const value of more.values)
    if (!into.values.includes(value)) into.values.push(value)
  into.presence ||= more.presence
  into.open ||= more.open
  return into
}

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
])

/** A value that names a state's value: what a selector can match. */
const VALUE = /^[a-z0-9][a-z0-9-]*$/

/** A property's or a specifier's name, written as a name or a string (`"data-state"`). */
const key = (node: unknown) => {
  const current = node as Node | null
  return (
    identifier(current) ??
    (current?.type === "Literal" && typeof current.value === "string"
      ? current.value
      : undefined)
  )
}

/** A string literal's value. */
const stringOf = (node: unknown) =>
  (node as Node | null)?.type === "Literal" &&
  typeof (node as Node).value === "string"
    ? ((node as Node).value as string)
    : undefined

/** An expression without what leaves its value as it is: parentheses and esbuild's `__name(…)`. */
function bare(node: Node): Node {
  let current = node
  for (;;) {
    if (current.type === "ParenthesizedExpression")
      current = current.expression as Node
    else if (
      current.type === "CallExpression" &&
      identifier(current.callee) === "__name"
    )
      current = (current.arguments as Node[])[0]!
    else return current
  }
}

/** The nodes under a function that are its own, not those of a function inside it. */
function own(node: Node, out: Node[] = []): Node[] {
  for (const [name, value] of Object.entries(node)) {
    if (name === "parent") continue
    for (const child of Array.isArray(value) ? value : [value])
      if (
        child &&
        typeof child === "object" &&
        typeof child.type === "string"
      ) {
        out.push(child as Node)
        if (!FUNCTIONS.has(child.type as string)) own(child as Node, out)
      }
  }
  return out
}

/** Each node's parent, for the function or the element a node sits in. */
function parentsOf(root: Node): Map<Node, Node> {
  const parents = new Map<Node, Node>()
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    for (const [name, value] of Object.entries(node)) {
      if (name === "parent") continue
      for (const child of Array.isArray(value) ? value : [value])
        if (
          child &&
          typeof child === "object" &&
          typeof child.type === "string"
        ) {
          parents.set(child as Node, node)
          stack.push(child as Node)
        }
    }
  }
  return parents
}

// Modules ---------------------------------------------------------------------------------------

/** A package's real directory, resolved from the package that depends on it, as Node would. */
function packageDirectory(name: string, from: string): string | undefined {
  let file: string
  try {
    file = createRequire(path.join(from, "package.json")).resolve(name)
  } catch {
    return undefined
  }
  let directory = path.dirname(realpathSync(file))
  while (!existsSync(path.join(directory, "package.json")))
    directory = path.dirname(directory)
  return directory
}

const modules = new Map<string, Module | undefined>()

/** A `@radix-ui/*` package's module, from the package that imports it; none for another package. */
function moduleOf(name: string, from: string): Module | undefined {
  if (!name.startsWith("@radix-ui/")) return undefined
  const directory = packageDirectory(name, from)
  if (!directory) return undefined
  if (!modules.has(directory)) modules.set(directory, read(directory))
  return modules.get(directory)
}

/** Reads a package's ES module: its top-level bindings, imports, exports and contexts. */
function read(directory: string): Module | undefined {
  const manifest = JSON.parse(
    readFileSync(path.join(directory, "package.json"), "utf8")
  ) as { module?: string }
  if (!manifest.module) return undefined
  const nodes = parsed(path.join(directory, manifest.module))
  const program = nodes[0]!
  const module: Module = {
    directory,
    nodes,
    parents: parentsOf(program),
    top: new Map(),
    imports: new Map(),
    exported: new Map(),
    providers: new Map(),
    jsx: new Set(),
  }
  for (const statement of program.body as Node[]) {
    if (statement.type === "ImportDeclaration") {
      const source = stringOf(statement.source)!
      for (const specifier of statement.specifiers as Node[]) {
        const local = identifier(specifier.local)!
        const imported =
          specifier.type === "ImportNamespaceSpecifier"
            ? "*"
            : specifier.type === "ImportDefaultSpecifier"
              ? "default"
              : key(specifier.imported)!
        module.imports.set(local, { source, imported })
        if (source === "react/jsx-runtime") module.jsx.add(local)
      }
    } else if (statement.type === "ExportNamedDeclaration" && !statement.source)
      for (const specifier of statement.specifiers as Node[])
        module.exported.set(key(specifier.exported)!, key(specifier.local)!)
    else if (statement.type === "FunctionDeclaration")
      module.top.set(identifier(statement.id)!, statement)
    else if (statement.type === "VariableDeclaration")
      for (const declarator of statement.declarations as Node[]) {
        const id = declarator.id as Node
        const name = identifier(id)
        if (name && declarator.init)
          module.top.set(name, declarator.init as Node)
        // `var [DialogProvider, useDialogContext] = createDialogContext(…)`.
        const [provider, hook] = (
          id.type === "ArrayPattern" ? (id.elements as Node[]) : []
        ).map(identifier)
        if (provider && hook) module.providers.set(hook, provider)
      }
  }
  return module
}

/** Whether a call renders an element: `jsx(…)`, `jsxs(…)` or `createElement(…)`. */
function isElement(module: Module, node: Node): boolean {
  if (node.type !== "CallExpression") return false
  const callee = node.callee as Node
  const name = identifier(callee)
  if (name) return module.jsx.has(name)
  return (
    callee.type === "MemberExpression" &&
    identifier(callee.property) === "createElement"
  )
}

/** An element's props object, when it is written as one. */
function propsOf(element: Node): Node[] {
  const props = (element.arguments as Node[])[1]
  return props?.type === "ObjectExpression" ? (props.properties as Node[]) : []
}

/** The function a node sits in, innermost first, up to the module's top level. */
function functionsAround(module: Module, node: Node): Node[] {
  const out: Node[] = []
  for (
    let current = module.parents.get(node);
    current;
    current = module.parents.get(current)
  )
    if (FUNCTIONS.has(current.type)) out.push(current)
  return out
}

// Values ----------------------------------------------------------------------------------------

/** How a name is bound in a function: a value, a key of what is destructured, or a parameter. */
type Binding =
  | { kind: "value"; init: Node }
  | { kind: "member"; of: Node | undefined; name: string; fallback?: Node }
  | { kind: "unknown"; fallback?: Node }

const bindingsCache = new Map<Node, Map<string, Binding>>()

/** The names a pattern binds, each with how. */
function patternBindings(
  pattern: Node,
  of: Node | undefined,
  out: Map<string, Binding>
) {
  if (pattern.type === "Identifier") {
    if (!out.has(pattern.name as string))
      out.set(
        pattern.name as string,
        of ? { kind: "value", init: of } : { kind: "unknown" }
      )
  } else if (pattern.type === "ObjectPattern")
    for (const property of pattern.properties as Node[]) {
      if (property.type !== "Property") continue
      const name = key(property.key)
      let value = property.value as Node
      let fallback: Node | undefined
      if (value.type === "AssignmentPattern") {
        fallback = value.right as Node
        value = value.left as Node
      }
      const local = identifier(value)
      if (name && local && !out.has(local))
        out.set(local, { kind: "member", of, name, fallback })
    }
  else if (pattern.type === "ArrayPattern")
    for (const element of pattern.elements as (Node | null)[]) {
      if (!element) continue
      const fallback =
        element.type === "AssignmentPattern"
          ? (element.right as Node)
          : undefined
      const local = identifier(
        element.type === "AssignmentPattern" ? element.left : element
      )
      if (local && !out.has(local))
        out.set(local, { kind: "unknown", fallback })
    }
}

/** The names a function binds itself: its parameters and its own declarations. */
function bindingsOf(fn: Node): Map<string, Binding> {
  const cached = bindingsCache.get(fn)
  if (cached) return cached
  const out = new Map<string, Binding>()
  for (const param of fn.params as Node[])
    patternBindings(param, undefined, out)
  for (const node of own(fn.body as Node))
    if (node.type === "VariableDeclarator")
      patternBindings(
        node.id as Node,
        (node.init as Node | null) ?? undefined,
        out
      )
  bindingsCache.set(fn, out)
  return out
}

/** How a name read at a node is bound: in a function around it, or at the module's top level. */
function bindingAt(
  module: Module,
  at: Node,
  name: string
): Binding | Node | undefined {
  for (const fn of functionsAround(module, at)) {
    const found = bindingsOf(fn).get(name)
    if (found) return found
  }
  return module.top.get(name)
}

/** What a function returns: its body, if an expression, or each `return`'s value. */
function returned(fn: Node): Node[] {
  const body = fn.body as Node
  if (body.type !== "BlockStatement") return [body]
  return own(body)
    .filter((node) => node.type === "ReturnStatement" && node.argument)
    .map((node) => node.argument as Node)
}

/** The helper a call reaches: a function of the module, or one another primitive exports. */
function helper(
  module: Module,
  callee: Node,
  depth: number
): { module: Module; fn: Node } | undefined {
  const name = identifier(callee)
  if (!name || depth > 8) return undefined
  const bound = bindingAt(module, callee, name)
  if (bound && "type" in bound) {
    const fn = bare(bound)
    return FUNCTIONS.has(fn.type) ? { module, fn } : undefined
  }
  if (bound) return undefined
  const imported = module.imports.get(name)
  const from = imported && moduleOf(imported.source, module.directory)
  const local = from?.exported.get(imported!.imported)
  const fn = local ? from!.top.get(local) : undefined
  return fn && FUNCTIONS.has(bare(fn).type)
    ? { module: from!, fn: bare(fn) }
    : undefined
}

/**
 * The values a context's key holds where it is read (`context.stateAttribute`): what each of its
 * provider's elements in the module sets it to.
 */
function provided(
  module: Module,
  hook: string,
  name: string,
  depth: number
): Found {
  const provider = module.providers.get(hook)
  const found = none()
  let any = false
  if (provider)
    for (const node of module.nodes) {
      if (
        !isElement(module, node) ||
        identifier((node.arguments as Node[])[0]) !== provider
      )
        continue
      for (const property of propsOf(node))
        if (property.type === "Property" && key(property.key) === name) {
          any = true
          join(found, valuesOf(module, property.value as Node, depth + 1))
        }
    }
  return any ? found : open()
}

/** What a value read from a call's result gives: a context's key, or something unknown. */
function memberOf(
  module: Module,
  of: Node | undefined,
  name: string,
  depth: number
): Found {
  const hook = of && of.type === "CallExpression" && identifier(of.callee)
  return hook && module.providers.has(hook)
    ? provided(module, hook, name, depth)
    : open()
}

const visiting = new Set<Node>()

/**
 * The values an expression gives an attribute, followed through what it reads. `""` and `true`
 * are its presence; `undefined`, `null` and `false` write nothing; anything not followed is open.
 */
function valuesOf(module: Module, expression: Node, depth = 0): Found {
  const node = bare(expression)
  if (depth > 12 || visiting.has(node)) return open()
  visiting.add(node)
  try {
    return evaluated(module, node, depth)
  } finally {
    visiting.delete(node)
  }
}

/** What one expression gives, by its kind; `valuesOf` guards against following a loop. */
function evaluated(module: Module, node: Node, depth: number): Found {
  switch (node.type) {
    case "Literal": {
      const { value } = node
      if (value === "" || value === true)
        return { values: [], presence: true, open: false }
      if (typeof value === "string" && VALUE.test(value))
        return { values: [value], presence: false, open: false }
      return value === null || value === false ? none() : open()
    }
    case "UnaryExpression":
      return node.operator === "void" ? none() : open()
    case "ConditionalExpression":
      return join(
        valuesOf(module, node.consequent as Node, depth + 1),
        valuesOf(module, node.alternate as Node, depth + 1)
      )
    case "LogicalExpression": {
      const right = valuesOf(module, node.right as Node, depth + 1)
      return node.operator === "&&"
        ? right
        : join(valuesOf(module, node.left as Node, depth + 1), right)
    }
    case "Identifier":
      return identified(module, node, depth)
    case "MemberExpression":
      return memberValues(module, node, depth)
    case "CallExpression":
      return called(module, node, depth)
    default:
      return open()
  }
}

/** What a name gives: a local value, a destructured key, a parameter's default, a module constant. */
function identified(module: Module, node: Node, depth: number): Found {
  const name = node.name as string
  if (name === "undefined") return none()
  const bound = bindingAt(module, node, name)
  if (!bound) return open()
  if ("type" in bound) return valuesOf(module, bound, depth + 1)
  if (bound.kind === "value") return valuesOf(module, bound.init, depth + 1)
  const fallback = bound.fallback
    ? valuesOf(module, bound.fallback, depth + 1)
    : none()
  if (bound.kind === "member")
    return join(memberOf(module, bound.of, bound.name, depth), fallback)
  return join(open(), fallback)
}

/**
 * What a member gives: a key of a module constant (`Orientation.Horizontal`), or of a context
 * (`context.orientation`).
 */
function memberValues(module: Module, node: Node, depth: number): Found {
  const object = node.object as Node
  const name = node.computed ? undefined : identifier(node.property)
  const receiver = identifier(object)
  if (!name || !receiver) return open()
  const bound = bindingAt(module, object, receiver)
  if (bound && "type" in bound) {
    const value = bare(bound)
    if (value.type === "ObjectExpression") {
      const property = (value.properties as Node[]).find(
        (entry) => entry.type === "Property" && key(entry.key) === name
      )
      return property
        ? valuesOf(module, property.value as Node, depth + 1)
        : open()
    }
    return open()
  }
  if (bound?.kind === "value") return memberOf(module, bound.init, name, depth)
  return open()
}

/** What a call gives: a helper's returns, a memo's, or a function called where it is written. */
function called(module: Module, node: Node, depth: number): Found {
  const callee = bare(node.callee as Node)
  const memo =
    (callee.type === "MemberExpression" &&
      identifier(callee.property) === "useMemo") ||
    identifier(callee) === "useMemo"
  const fn = memo
    ? bare((node.arguments as Node[])[0]!)
    : FUNCTIONS.has(callee.type)
      ? callee
      : undefined
  const target = fn ? { module, fn } : helper(module, callee, depth)
  if (!target || !FUNCTIONS.has(target.fn.type)) return open()
  const found = none()
  for (const value of returned(target.fn))
    join(found, valuesOf(target.module, value, depth + 1))
  return found
}

// Declared types --------------------------------------------------------------------------------

const declarationFiles = new Map<string, Node[]>()

/** A declaration file's top-level statements, parsed once; none for a file that is missing. */
function statementsOf(file: string): Node[] {
  if (!declarationFiles.has(file))
    declarationFiles.set(
      file,
      existsSync(file) ? (parsed(file)[0]!.body as Node[]) : []
    )
  return declarationFiles.get(file)!
}

/** The declaration file a module specifier names from another: `./popper.mjs`, a primitive. */
function declarationFile(source: string, from: string): string | undefined {
  if (source.startsWith("."))
    return path.resolve(
      path.dirname(from),
      source.replace(/\.m?js$/, "").concat(".d.mts")
    )
  if (!source.startsWith("@radix-ui/")) return undefined
  const target = packageDirectory(source, packageRoot(from))
  if (!target) return undefined
  const manifest = JSON.parse(
    readFileSync(path.join(target, "package.json"), "utf8")
  ) as { exports?: { ".": { import?: { types?: string } } }; types?: string }
  const types = manifest.exports?.["."].import?.types ?? manifest.types
  return types ? path.join(target, types) : undefined
}

/**
 * The declaration a file gives a name, its own, imported or re-exported: a type (an alias or an
 * interface) or a constant, which Radix names alike (`Orientation` is both).
 */
function declarationOf(
  name: string,
  file: string,
  space: "type" | "value",
  depth = 0
): { node: Node; file: string } | undefined {
  if (depth > 6) return undefined
  const statements = statementsOf(file)
  for (const statement of statements) {
    const node =
      statement.type === "ExportNamedDeclaration" && statement.declaration
        ? (statement.declaration as Node)
        : statement
    if (
      space === "type" &&
      (node.type === "TSTypeAliasDeclaration" ||
        node.type === "TSInterfaceDeclaration") &&
      identifier(node.id) === name
    )
      return { node, file }
    if (space === "value" && node.type === "VariableDeclaration")
      for (const declarator of node.declarations as Node[])
        if (identifier(declarator.id) === name)
          return { node: declarator, file }
  }
  for (const statement of statements) {
    const source = stringOf(statement.source)
    if (!source) continue
    const target = declarationFile(source, file)
    if (!target) continue
    if (statement.type === "ExportAllDeclaration") {
      const found = declarationOf(name, target, space, depth + 1)
      if (found) return found
      continue
    }
    for (const specifier of (statement.specifiers ?? []) as Node[]) {
      const local =
        statement.type === "ImportDeclaration"
          ? identifier(specifier.local)
          : key(specifier.exported)
      const imported = key(
        statement.type === "ImportDeclaration"
          ? specifier.imported
          : specifier.local
      )
      if (local === name && imported)
        return declarationOf(imported, target, space, depth + 1)
    }
  }
  return undefined
}

/** A member's type in an object type's members, by its key. */
const memberType = (members: Node[], name: string) =>
  (
    members.find(
      (entry) => entry.type === "TSPropertySignature" && key(entry.key) === name
    )?.typeAnnotation as Node | undefined
  )?.typeAnnotation as Node | undefined

/**
 * The string values a declared type fixes: its literals, through the aliases, the constants
 * (`(typeof Orientation)[keyof typeof Orientation]`, `(typeof SIDE_OPTIONS)[number]`) and the
 * members (`RovingFocusGroupProps['orientation']`) it names, `undefined` and `null` left out. None
 * when any member is something else.
 */
function typeValues(type: Node, file: string, depth = 0): string[] | undefined {
  if (depth > 8) return undefined
  switch (type.type) {
    case "TSParenthesizedType":
      return typeValues(type.typeAnnotation as Node, file, depth + 1)
    case "TSUndefinedKeyword":
    case "TSNullKeyword":
      return []
    case "TSLiteralType": {
      const value = stringOf(type.literal)
      return value !== undefined && VALUE.test(value) ? [value] : undefined
    }
    case "TSUnionType": {
      const out: string[] = []
      for (const member of type.types as Node[]) {
        const values = typeValues(member, file, depth + 1)
        if (!values) return undefined
        for (const value of values) if (!out.includes(value)) out.push(value)
      }
      return out
    }
    case "TSTypeReference": {
      const name = identifier(type.typeName)
      const found =
        name && !type.typeArguments && declarationOf(name, file, "type")
      return found && found.node.type === "TSTypeAliasDeclaration"
        ? typeValues(found.node.typeAnnotation as Node, found.file, depth + 1)
        : undefined
    }
    case "TSIndexedAccessType":
      return indexedValues(type, file, depth)
    default:
      return undefined
  }
}

/** The values of `(typeof C)[keyof typeof C]`, `(typeof C)[number]` and `Props['key']`. */
function indexedValues(
  type: Node,
  file: string,
  depth: number
): string[] | undefined {
  let object = type.objectType as Node
  while (object.type === "TSParenthesizedType")
    object = object.typeAnnotation as Node
  const index = type.indexType as Node
  if (object.type === "TSTypeQuery") {
    const name = identifier(object.exprName)
    const found = name && declarationOf(name, file, "value")
    let declared = (
      (found && (found.node.id as Node | undefined)?.typeAnnotation) as
        | Node
        | undefined
    )?.typeAnnotation as Node | undefined
    if (!found || !declared) return undefined
    if (declared.type === "TSTypeOperator")
      declared = declared.typeAnnotation as Node
    const members =
      declared.type === "TSTypeLiteral" && index.type === "TSTypeOperator"
        ? (declared.members as Node[]).map(
            (entry) => (entry.typeAnnotation as Node).typeAnnotation as Node
          )
        : declared.type === "TSTupleType" && index.type === "TSNumberKeyword"
          ? (declared.elementTypes as Node[])
          : undefined
    if (!members) return undefined
    const out: string[] = []
    for (const member of members) {
      const values = typeValues(member, found.file, depth + 1)
      if (!values) return undefined
      out.push(...values)
    }
    return out
  }
  const property = index.type === "TSLiteralType" && stringOf(index.literal)
  return property ? propsValues(object, file, property, depth + 1) : undefined
}

/**
 * The values a props type gives one of its keys: a member of an interface or an object type, or,
 * for `React.ComponentPropsWithoutRef<typeof RovingFocusGroup.Root>`, a prop of that name declared
 * by the primitive the component comes from.
 */
function propsValues(
  type: Node,
  file: string,
  property: string,
  depth: number
): string[] | undefined {
  if (depth > 8) return undefined
  if (type.type === "TSParenthesizedType")
    return propsValues(type.typeAnnotation as Node, file, property, depth + 1)
  if (type.type === "TSTypeLiteral") {
    const member = memberType(type.members as Node[], property)
    return member && typeValues(member, file, depth + 1)
  }
  if (type.type === "TSIntersectionType") {
    for (const member of type.types as Node[]) {
      const values = propsValues(member, file, property, depth + 1)
      if (values) return values
    }
    return undefined
  }
  if (type.type !== "TSTypeReference") return undefined
  const typeName = type.typeName as Node
  const name = identifier(typeName) ?? identifier(typeName.right)
  const query = (
    (type.typeArguments as Node | undefined)?.params as Node[] | undefined
  )?.[0]
  if (
    (name ?? "").startsWith("ComponentProps") &&
    query?.type === "TSTypeQuery"
  ) {
    // `typeof RovingFocusGroup.Root`: the namespace or the name it is imported as.
    let head = query.exprName as Node
    while (head.type === "TSQualifiedName") head = head.left as Node
    const source = importSource(identifier(head) ?? "", file)
    const target = source && declarationFile(source, file)
    return target
      ? declaredIn(packageRoot(target), property, depth + 1)
      : undefined
  }
  const found = name && declarationOf(name, file, "type")
  if (!found) return undefined
  if (found.node.type === "TSTypeAliasDeclaration")
    return propsValues(
      found.node.typeAnnotation as Node,
      found.file,
      property,
      depth + 1
    )
  const member = memberType((found.node.body as Node).body as Node[], property)
  return (
    (member && typeValues(member, found.file, depth + 1)) ??
    propertyValues(found.file, property, depth + 1)
  )
}

/** The module a declaration file imports a name from. */
function importSource(name: string, file: string): string | undefined {
  for (const statement of statementsOf(file))
    if (
      statement.type === "ImportDeclaration" &&
      (statement.specifiers as Node[]).some(
        (specifier) => identifier(specifier.local) === name
      )
    )
      return stringOf(statement.source)
  return undefined
}

/** The directory of the package a file is in. */
function packageRoot(file: string): string {
  let directory = path.dirname(file)
  while (!existsSync(path.join(directory, "package.json")))
    directory = path.dirname(directory)
  return directory
}

/** The values of the first property of a name in a declaration file whose type fixes them. */
function propertyValues(
  file: string,
  name: string,
  depth = 0
): string[] | undefined {
  for (const node of descendants(statementsOf(file))) {
    if (node.type !== "TSPropertySignature" || key(node.key) !== name) continue
    const type = (node.typeAnnotation as Node | undefined)?.typeAnnotation as
      | Node
      | undefined
    const values = type && typeValues(type, file, depth)
    if (values?.length) return values
  }
  return undefined
}

const declaredCache = new Map<string, string[] | undefined>()

/** The values a package's declarations give a prop of a name (`orientation`, `side`), if any. */
function declaredIn(
  directory: string,
  name: string,
  depth = 0
): string[] | undefined {
  const cacheKey = `${directory}#${name}`
  if (!declaredCache.has(cacheKey)) {
    const dist = path.join(directory, "dist")
    let values: string[] | undefined
    for (const entry of entriesOf(dist).filter((file) =>
      file.endsWith(".d.mts")
    )) {
      values = propertyValues(path.join(dist, entry), name, depth)
      if (values) break
    }
    declaredCache.set(cacheKey, values)
  }
  return declaredCache.get(cacheKey)
}

/**
 * An attribute's values once what the code leaves open is settled: the values its prop's declared
 * type fixes, else those the code gives, else its presence (a free text or a number).
 */
function settled(module: Module, attribute: string, found: Found): Found {
  if (!found.open) return found
  const declared = declaredIn(
    module.directory,
    camel(attribute.replace(/^data-/, ""))
  )
  if (declared)
    return {
      values: [...new Set([...declared, ...found.values])],
      presence: found.presence,
      open: false,
    }
  return found.values.length > 0
    ? { ...found, open: false }
    : { values: [], presence: true, open: false }
}

// Elements --------------------------------------------------------------------------------------

/** A component as it is defined: its module and its top-level name. */
type Component = { module: Module; name: string }

/** A component's render function, and the name of the ref it is forwarded, if it forwards one. */
function forwarded(component: Component) {
  const init = component.module.top.get(component.name)
  let node = init && bare(init)
  // `React.forwardRef(…)`, possibly in `React.memo(…)`.
  while (
    node?.type === "CallExpression" &&
    /^(?:forwardRef|memo)$/.test(
      identifier(node.callee) ??
        identifier((node.callee as Node).property) ??
        ""
    )
  ) {
    const inner = bare((node.arguments as Node[])[0]!)
    if (FUNCTIONS.has(inner.type)) {
      const ref = identifier((inner.params as Node[])[1])
      return ref ? { fn: inner, ref } : undefined
    }
    node = inner
  }
  return undefined
}

/** The components a tag names: a local one, an imported primitive's part, or a local holding one. */
function components(module: Module, tag: Node, depth = 0): Component[] {
  if (depth > 4) return []
  const node = bare(tag)
  if (node.type === "ConditionalExpression")
    return [
      ...components(module, node.consequent as Node, depth + 1),
      ...components(module, node.alternate as Node, depth + 1),
    ]
  if (node.type === "MemberExpression") {
    const imported = module.imports.get(identifier(node.object) ?? "")
    const from =
      imported?.imported === "*"
        ? moduleOf(imported.source, module.directory)
        : undefined
    const local = from?.exported.get(identifier(node.property) ?? "")
    return from && local ? [{ module: from, name: local }] : []
  }
  const name = identifier(node)
  if (!name) return []
  const bound = bindingAt(module, node, name)
  if (bound && !("type" in bound))
    return bound.kind === "value"
      ? components(module, bound.init, depth + 1)
      : []
  if (bound) {
    const value = bare(bound)
    return value.type === "Identifier" || value.type === "ConditionalExpression"
      ? components(module, value, depth + 1)
      : [{ module, name }]
  }
  const imported = module.imports.get(name)
  const from = imported && moduleOf(imported.source, module.directory)
  const local = from?.exported.get(imported!.imported)
  return from && local ? [{ module: from, name: local }] : []
}

/**
 * The `asChild` elements around an element, which merge their props onto it: walks up through the
 * `children` each passes it as, while the one around it renders as its child.
 */
function wrappers(module: Module, element: Node): Node[] {
  const out: Node[] = []
  let current = element
  for (;;) {
    let parent = module.parents.get(current)
    while (
      parent &&
      (parent.type === "ConditionalExpression" ||
        parent.type === "LogicalExpression" ||
        parent.type === "ParenthesizedExpression")
    )
      parent = module.parents.get(parent)
    if (parent?.type !== "Property" || key(parent.key) !== "children") break
    const props = module.parents.get(parent)
    const wrapper = props && module.parents.get(props)
    if (!wrapper || !isElement(module, wrapper)) break
    const asChild = propsOf(wrapper).find(
      (property) =>
        property.type === "Property" && key(property.key) === "asChild"
    )
    // Only a literal `asChild`: one passed on from a prop may render an element of its own.
    if ((asChild?.value as Node | undefined)?.value !== true) break
    out.push(wrapper)
    current = wrapper
  }
  return out
}

/** Adds what one element writes, by attribute, to what another does. */
function merge(into: Map<string, Found>, more: Map<string, Found>) {
  for (const [attribute, found] of more)
    into.set(attribute, join(into.get(attribute) ?? none(), found))
}

/** The attributes an element's own props write: its `data-*` props and what its handlers set. */
function written(module: Module, element: Node): Map<string, Found> {
  const out = new Map<string, Found>()
  const add = (attribute: string, value: Node) =>
    merge(
      out,
      new Map([
        [attribute, settled(module, attribute, valuesOf(module, value))],
      ])
    )
  for (const property of propsOf(element)) {
    const name = property.type === "Property" ? key(property.key) : undefined
    if (name?.startsWith("data-")) add(name, property.value as Node)
  }
  // `event.currentTarget.setAttribute("data-swipe", "start")` in a handler on the element.
  for (const node of descendants(propsOf(element)))
    if (
      node.type === "CallExpression" &&
      identifier((node.callee as Node).property) === "setAttribute"
    ) {
      const [name, value] = node.arguments as Node[]
      const attribute = stringOf(name)
      if (attribute?.startsWith("data-") && value) add(attribute, value)
    }
  return out
}

const elements = new Map<string, Map<string, Found>>()

/**
 * What ends up on the element a component renders: the elements it hands its forwarded ref to,
 * the `asChild` wrappers around each, and what each of their components writes in turn.
 */
function elementOf(component: Component): Map<string, Found> {
  const id = `${component.module.directory}#${component.name}`
  const cached = elements.get(id)
  if (cached) return cached
  const out = new Map<string, Found>()
  // Stored first, so a component reached again while it is being read stops there.
  elements.set(id, out)
  const render = forwarded(component)
  if (!render) return out
  const { module } = component
  const refs = new Set([render.ref])
  const declarators = descendants(render.fn.body).filter(
    (node) => node.type === "VariableDeclarator" && identifier(node.id)
  )
  // `const composedRefs = useComposedRefs(forwardedRef, …)` holds the ref too.
  for (let grown = true; grown;) {
    grown = false
    for (const node of declarators) {
      const name = identifier(node.id)!
      if (
        !refs.has(name) &&
        descendants(node.init).some(
          (inner) =>
            inner.type === "Identifier" && refs.has(inner.name as string)
        )
      ) {
        refs.add(name)
        grown = true
      }
    }
  }
  for (const node of descendants(render.fn.body)) {
    if (!isElement(module, node)) continue
    const ref = propsOf(node).find(
      (property) => property.type === "Property" && key(property.key) === "ref"
    )
    if (
      !ref ||
      !descendants(ref.value).some(
        (inner) => inner.type === "Identifier" && refs.has(inner.name as string)
      )
    )
      continue
    for (const element of [node, ...wrappers(module, node)]) {
      merge(out, written(module, element))
      for (const inner of components(module, (element.arguments as Node[])[0]!))
        merge(out, elementOf(inner))
    }
  }
  return out
}

// Vocabulary ------------------------------------------------------------------------------------

/**
 * The last words two or more values end with when no value is that word alone, beside a value of
 * one word: `open` for the tooltip's `delayed-open` and `instant-open` beside `closed`, so a style
 * reads it open whichever delay opened it. A navigation menu's `from-end` and `to-end`, one coming
 * in and one going out, share no `end`.
 */
function sharedEndings(values: readonly string[]): string[] {
  if (!values.some((value) => !value.includes("-"))) return []
  const count = new Map<string, number>()
  for (const value of values) {
    const ending = /-([a-z0-9]+)$/.exec(value)?.[1]
    if (ending) count.set(ending, (count.get(ending) ?? 0) + 1)
  }
  return [...count]
    .filter(([ending, times]) => times > 1 && !values.includes(ending))
    .map(([ending]) => ending)
}

/** A part's states, from what ends up on its element, less what is no state. */
function statesOf(component: Component): State[] {
  const out: State[] = []
  for (const [attribute, found] of elementOf(component)) {
    if (RADIX_NOT_STATES.has(attribute)) continue
    if (found.values.length === 0 && !found.presence) continue
    const endings = sharedEndings(found.values)
    out.push({
      name: camel(attribute.replace(/^data-/, "")),
      attribute,
      doc: "",
      values: found.values,
      ...(found.values.length > 0 && found.presence ? { presence: true } : {}),
      ...(endings.length > 0 ? { endings } : {}),
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The namespaces `radix-ui` exports, each with the primitive it re-exports. An `unstable_` one
 * (`unstable_OneTimePasswordField`) is left out: Radix may change it in any release, and its name
 * is not a component's.
 */
function namespaces(directory: string): Map<string, string> {
  const nodes = parsed(path.join(directory, "dist/index.mjs"))
  const out = new Map<string, string>()
  for (const node of nodes)
    if (node.type === "ImportDeclaration")
      for (const specifier of node.specifiers as Node[]) {
        const name = identifier(specifier.local)!
        if (
          specifier.type === "ImportNamespaceSpecifier" &&
          /^[A-Z]/.test(name)
        )
          out.set(name, stringOf(node.source)!)
      }
  return out
}

export function radixUi(): { vocabulary: Vocabulary; version: string } {
  const { directory, version } = installed("radix-ui")
  const vocabulary: Vocabulary = new Map()
  for (const [name, source] of namespaces(directory)) {
    const module = moduleOf(source, directory)
    if (!module)
      throw new Error(
        `radix-ui: ${source}, which ${name} re-exports, is missing`
      )
    const parts = new Map<string, State[]>()
    // A part is an export under a name of its own (`DialogContent as Content`); a component's
    // full names (`DialogContent`) and `unstable_` exports are not parts.
    for (const [exported, local] of [...module.exported].sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      if (exported === local || !/^[A-Z]/.test(exported)) continue
      const states = statesOf({ module, name: local })
      if (states.length > 0) parts.set(exported, states)
    }
    if (parts.size > 0) vocabulary.set(name, parts)
  }
  return { vocabulary: sorted(vocabulary), version }
}
