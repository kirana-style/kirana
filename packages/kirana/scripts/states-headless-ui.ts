/**
 * The Headless UI vocabulary of `@kirana-style/states`, read from `@headlessui/react` (MIT, Tailwind
 * Labs) by its syntax tree (`oxc-parser`), never by running it: its published code for what each
 * part writes, and its declarations (`dist/**\/*.d.ts`) for what a value it writes can hold.
 *
 * Headless UI 2 writes a part's states as data attributes in three ways, and the reader follows each
 * in the code that does it:
 * - its render function writes each field of the slot a part passes it (the argument of the part's
 *   render prop) whose value is `true` as an empty attribute named in kebab case (`autofocus` as
 *   `data-autofocus`, `selectedOption` as `data-selected-option`), and skips every field that is not
 *   a boolean (`value`, `close`, `selectedIndex`); a field is a boolean where the declarations type
 *   it so on a part's render-prop argument, or, where none declares it, where its code computes one
 *   (`disabled: u || false`);
 * - a helper the part calls that writes `data-${key}` for each key of its argument
 *   (`transitionDataAttributes`, on every part that runs a transition) writes one per boolean key of
 *   that argument's declared type (`data-closed`, `data-enter`, `data-leave`, `data-transition`);
 * - an object the part's code, or a helper it calls, builds with a `"data-*"` key (`data-anchor`,
 *   from `useFloatingPanelProps`), its values the strings the helper's declared type gives it, and
 *   only those the part's own prop of that name allows (only a listbox's options take `selection`).
 *
 * A part also has the states of a component it renders as its element (`CloseButton` renders
 * `Button`, `Legend` renders `Label`), or that wraps its element without rendering one of its own
 * (a dialog's panel in `TransitionChild`, whose element is a fragment); and `Label` and
 * `Description` those of the slot each component that provides them passes (a listbox's `open`).
 *
 * The components are the package's exports, flat as a user imports them (`MenuButton`, not
 * `Menu.Button`, which Headless UI 2 deprecates), each with its own states and no parts.
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { parseSync } from "oxc-parser"

import { commentLines, installed, sorted } from "./states-shared.ts"
import type { State, Vocabulary } from "./states-shared.ts"

/** Attributes Headless UI writes that name no state a style keys on, each with why. */
export const HEADLESS_UI_NOT_STATES: ReadonlyMap<string, string> = new Map([
  [
    "data-headlessui-state",
    "lists a part's true slot fields in one attribute, each of which has its own",
  ],
  [
    "data-headlessui-focus-guard",
    "marks the hidden buttons a focus trap or a popover puts around its content to catch focus",
  ],
  [
    "data-headlessui-portal",
    "marks the element a portal mounts its content in",
  ],
  ["data-index", "carries a virtual combobox option's index, a number"],
])

/**
 * The states Headless UI sets one at a time on a part: none. A part that runs a transition has
 * `data-closed` beside `data-open` for a frame as it enters, so `open` and `closed`, a group in the
 * other vocabularies, are not one here.
 */
export const HEADLESS_UI_EXCLUSIVE: string[][] = []

// Reading modules -------------------------------------------------------------------------------

/** An ESTree node, as `oxc-parser` returns it. */
type Node = { type: string; start: number; end: number; [key: string]: unknown }

/** What a name stands for in a scope. */
type Binding =
  /** `let x = node`, or a function declared by that name. */
  | { kind: "value"; node: Node; scope: Scope }
  /** `let { key: x = fallback } = of`. */
  | { kind: "property"; of: Node; key: string; fallback?: Node; scope: Scope }
  /** `let [, x] = of`. */
  | { kind: "item"; of: Node; index: number; scope: Scope }
  /** An import; `file` is missing for another package's (`react`). */
  | { kind: "import"; source: string; file?: string; name: string }
  /** A parameter or a rest, which the reader does not follow. */
  | { kind: "opaque" }

type Scope = { module: Module; names: Map<string, Binding>; parent?: Scope }

type Module = {
  file: string
  program: Node
  scope: Scope
  /** The scope of each function in the module. */
  scopes: Map<Node, Scope>
  /** Exported name → local name. */
  exportedNames: Map<string, string>
  /** Modules it re-exports whole (`export * from`). */
  stars: string[]
}

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
])

const modules = new Map<string, Module>()

const name = (node: unknown) =>
  (node as Node | null)?.type === "Identifier"
    ? ((node as Node).name as string)
    : undefined

/** A property's key, `foo` or `"data-foo"`, when it is not computed. */
function keyOf(property: Node): string | undefined {
  if (property.computed) return undefined
  const key = property.key as Node
  if (key.type === "Identifier") return key.name as string
  if (key.type === "Literal" && typeof key.value === "string") return key.value
  return undefined
}

/** The children of a node, without the `parent` link some nodes carry. */
function children(node: Node): unknown[] {
  return Object.entries(node)
    .filter(
      ([key, value]) => key !== "parent" && value && typeof value === "object"
    )
    .map(([, value]) => value)
}

/** Every node under `node` with the scope it is read in, nested functions' own scopes included. */
function walk(
  node: unknown,
  scope: Scope,
  visit: (node: Node, scope: Scope) => void
) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, scope, visit)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  if (typeof current.type !== "string") return
  const inner = FUNCTIONS.has(current.type)
    ? (scope.module.scopes.get(current) ?? scope)
    : scope
  visit(current, inner)
  for (const child of children(current)) walk(child, inner, visit)
}

/** Binds the names a pattern declares, each to what it takes from `init`. */
function bindPattern(pattern: Node, init: Node | undefined, scope: Scope) {
  const bind = (node: Node, binding: Binding) => {
    if (node.type === "Identifier")
      scope.names.set(node.name as string, binding)
    else bindPattern(node, undefined, scope)
  }
  if (pattern.type === "Identifier")
    bind(
      pattern,
      init ? { kind: "value", node: init, scope } : { kind: "opaque" }
    )
  else if (pattern.type === "ObjectPattern")
    for (const property of pattern.properties as Node[]) {
      const key = property.type === "Property" ? keyOf(property) : undefined
      const value = (
        property.type === "RestElement" ? property.argument : property.value
      ) as Node
      const target =
        value.type === "AssignmentPattern" ? (value.left as Node) : value
      const fallback =
        value.type === "AssignmentPattern" ? (value.right as Node) : undefined
      bind(
        target,
        init && key
          ? { kind: "property", of: init, key, fallback, scope }
          : { kind: "opaque" }
      )
    }
  else if (pattern.type === "ArrayPattern")
    (pattern.elements as (Node | null)[]).forEach((element, index) => {
      if (element)
        bind(
          element,
          init ? { kind: "item", of: init, index, scope } : { kind: "opaque" }
        )
    })
  else if (pattern.type === "AssignmentPattern")
    bindPattern(pattern.left as Node, undefined, scope)
  else if (pattern.type === "RestElement")
    bindPattern(pattern.argument as Node, undefined, scope)
}

/** Binds what `node` declares in `scope`, and gives each function under it a scope of its own. */
function declare(node: unknown, scope: Scope) {
  if (Array.isArray(node)) {
    for (const item of node) declare(item, scope)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  if (typeof current.type !== "string") return
  if (FUNCTIONS.has(current.type)) {
    const id = name(current.id)
    if (current.type === "FunctionDeclaration" && id)
      scope.names.set(id, { kind: "value", node: current, scope })
    const inner: Scope = {
      module: scope.module,
      names: new Map(),
      parent: scope,
    }
    scope.module.scopes.set(current, inner)
    for (const param of current.params as Node[])
      bindPattern(param, undefined, inner)
    declare(current.body, inner)
    return
  }
  if (current.type === "VariableDeclarator")
    bindPattern(
      current.id as Node,
      (current.init as Node | null) ?? undefined,
      scope
    )
  for (const child of children(current)) declare(child, scope)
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
  const module = {
    file,
    program: program as unknown as Node,
    scopes: new Map(),
    exportedNames: new Map(),
    stars: [],
  } as unknown as Module
  module.scope = { module, names: new Map() }
  modules.set(file, module)
  declare(program, module.scope)
  const local = (source: string) => {
    const resolved = source.startsWith(".")
      ? path.resolve(path.dirname(file), source)
      : undefined
    return resolved && existsSync(resolved) ? resolved : undefined
  }
  for (const statement of (program as unknown as Node).body as Node[]) {
    const source = (statement.source as Node | null)?.value as
      | string
      | undefined
    if (statement.type === "ImportDeclaration")
      for (const specifier of statement.specifiers as Node[])
        module.scope.names.set(name(specifier.local)!, {
          kind: "import",
          source: source!,
          file: local(source!),
          name:
            specifier.type === "ImportDefaultSpecifier"
              ? "default"
              : specifier.type === "ImportNamespaceSpecifier"
                ? "*"
                : (name(specifier.imported) ??
                  ((specifier.imported as Node).value as string)),
        })
    if (statement.type === "ExportAllDeclaration" && local(source!))
      module.stars.push(local(source!)!)
    if (statement.type === "ExportNamedDeclaration" && !source)
      for (const specifier of statement.specifiers as Node[])
        module.exportedNames.set(
          name(specifier.exported)!,
          name(specifier.local)!
        )
  }
  return module
}

/** What a name stands for, from the scope it is read in outwards. */
function lookup(
  identifier: string,
  scope: Scope | undefined
): Binding | undefined {
  for (let current = scope; current; current = current.parent) {
    const binding = current.names.get(identifier)
    if (binding) return binding
  }
  return undefined
}

/** An export of a module, and the module that declares it, through `export * from`. */
function exported(
  module: Module,
  exportedName: string
): { binding: Binding; module: Module } | undefined {
  const own = module.exportedNames.get(exportedName)
  if (own) {
    const binding = lookup(own, module.scope)
    return binding ? { binding, module } : undefined
  }
  for (const star of module.stars) {
    const found = exported(load(star), exportedName)
    if (found) return found
  }
  return undefined
}

/** A binding followed through imports of the package's own modules and aliases (`let a = b`). */
function follow(
  binding: Binding | undefined,
  seen = new Set<Binding>()
): Binding | undefined {
  if (!binding || seen.has(binding)) return binding
  seen.add(binding)
  if (binding.kind === "import" && binding.file)
    return follow(exported(load(binding.file), binding.name)?.binding, seen)
  if (binding.kind === "value" && binding.node.type === "Identifier")
    return (
      follow(lookup(binding.node.name as string, binding.scope), seen) ??
      binding
    )
  return binding
}

/** What an expression stands for, when it is a name. */
const resolve = (node: Node, scope: Scope) =>
  node.type === "Identifier"
    ? follow(lookup(node.name as string, scope))
    : undefined

/** Whether an expression is `react`'s export of that name (`useMemo`, `React.createElement`). */
function isReact(node: Node, scope: Scope, exportName: string): boolean {
  if (node.type === "MemberExpression" && !node.computed) {
    const object = resolve(node.object as Node, scope)
    return (
      name(node.property) === exportName &&
      object?.kind === "import" &&
      object.source === "react" &&
      (object.name === "default" || object.name === "*")
    )
  }
  const binding = resolve(node, scope)
  return (
    binding?.kind === "import" &&
    binding.source === "react" &&
    binding.name === exportName
  )
}

/** A function a call reaches, in the package's own code. */
function calledFunction(
  call: Node,
  scope: Scope
): { fn: Node; scope: Scope } | undefined {
  const binding = resolve(call.callee as Node, scope)
  if (binding?.kind !== "value" || !FUNCTIONS.has(binding.node.type))
    return undefined
  return {
    fn: binding.node,
    scope: binding.scope.module.scopes.get(binding.node)!,
  }
}

/** What a function returns: its expression body, or its last `return`. */
function returned(fn: Node): Node | undefined {
  const body = fn.body as Node
  if (body.type !== "BlockStatement") return body
  const statements = body.body as Node[]
  const last = statements
    .filter((statement) => statement.type === "ReturnStatement")
    .at(-1)
  return (last?.argument as Node | null) ?? undefined
}

/**
 * Whether a call returns its first argument as it is: Headless UI's `useSlot` memoises the object
 * it is given, and `useMemo(() => value)` is that value.
 */
function passesThrough(call: Node, scope: Scope): Node | undefined {
  const argument = (call.arguments as Node[])[0]
  if (!argument) return undefined
  if (isReact(call.callee as Node, scope, "useMemo"))
    return FUNCTIONS.has(argument.type) ? returned(argument) : undefined
  const called = calledFunction(call, scope)
  const param = name((called?.fn.params as Node[] | undefined)?.[0])
  let result = called && returned(called.fn)
  if (
    result?.type === "CallExpression" &&
    isReact(result.callee as Node, called!.scope, "useMemo")
  ) {
    const inner = (result.arguments as Node[])[0]
    result = inner && FUNCTIONS.has(inner.type) ? returned(inner) : undefined
  }
  return param && name(result) === param ? argument : undefined
}

// Declarations ----------------------------------------------------------------------------------

/** A declaration file: its type aliases and interfaces, declared values and imports, by name. */
type Declarations = {
  file: string
  text: string
  comments: { type: string; value: string; start: number; end: number }[]
  types: Map<string, Node>
  values: Map<string, Node>
  imports: Map<string, { file: string; name: string }>
}

const declarationFiles = new Map<string, Declarations>()

/** The declarations beside a module (`menu.js` → `menu.d.ts`), parsed once. */
function declarationsOf(file: string): Declarations {
  const dts = file.replace(/\.js$/, ".d.ts")
  const known = declarationFiles.get(dts)
  if (known) return known
  const text = readFileSync(dts, "utf8")
  const { program, comments, errors } = parseSync(path.basename(dts), text)
  if (errors.length > 0)
    throw new Error(`${path.basename(dts)}: ${errors[0]!.message}`)
  const out: Declarations = {
    file: dts,
    text,
    comments: comments as Declarations["comments"],
    types: new Map(),
    values: new Map(),
    imports: new Map(),
  }
  for (const statement of (program as unknown as Node).body as Node[]) {
    const node =
      statement.type === "ExportNamedDeclaration"
        ? ((statement.declaration as Node | null) ?? statement)
        : statement
    const id = name(node.id)
    if (
      (node.type === "TSTypeAliasDeclaration" ||
        node.type === "TSInterfaceDeclaration") &&
      id
    )
      out.types.set(id, node)
    if (node.type === "TSDeclareFunction" && id) out.values.set(id, node)
    if (node.type === "VariableDeclaration")
      for (const declarator of node.declarations as Node[]) {
        const declared = name(declarator.id)
        if (declared) out.values.set(declared, declarator)
      }
    if (node.type === "ImportDeclaration") {
      const source = (node.source as Node).value as string
      if (!source.startsWith(".")) continue
      for (const specifier of node.specifiers as Node[])
        out.imports.set(name(specifier.local)!, {
          file: path.resolve(path.dirname(dts), source),
          name: name(specifier.imported) ?? name(specifier.local)!,
        })
    }
  }
  declarationFiles.set(dts, out)
  return out
}

/** A named type and the declarations it is in, through imports. */
function typeNamed(
  typeName: string,
  where: Declarations
): { node: Node; where: Declarations } | undefined {
  const own = where.types.get(typeName)
  if (own) return { node: own, where }
  const imported = where.imports.get(typeName)
  if (!imported || !existsSync(imported.file.replace(/\.js$/, ".d.ts")))
    return undefined
  return typeNamed(imported.name, declarationsOf(imported.file))
}

/** The JSDoc right before a member, as one line, its tags kept (an option's `@deprecated` active). */
function docOf(member: Node, where: Declarations): string {
  const before = where.text.slice(0, member.start)
  const comment = where.comments
    .filter(
      (candidate) =>
        candidate.type === "Block" &&
        candidate.value.startsWith("*") &&
        candidate.end <= member.start &&
        before.slice(candidate.end).trim() === ""
    )
    .at(-1)
  return comment ? commentLines(comment.value.slice(1)).join(" ") : ""
}

type Member = { type: Node; doc: string; where: Declarations }

/** The members of an object type, through aliases and intersections (`{ a: … } & { b: … }`). */
function members(
  type: Node | undefined,
  where: Declarations
): Map<string, Member> {
  const out = new Map<string, Member>()
  if (!type) return out
  if (type.type === "TSIntersectionType")
    for (const part of type.types as Node[])
      for (const [key, member] of members(part, where)) out.set(key, member)
  if (type.type === "TSTypeLiteral")
    for (const member of type.members as Node[]) {
      const key =
        member.type === "TSPropertySignature" ? keyOf(member) : undefined
      const annotation = (member.typeAnnotation as Node | null)
        ?.typeAnnotation as Node | undefined
      if (key && annotation)
        out.set(key, { type: annotation, doc: docOf(member, where), where })
    }
  if (type.type === "TSTypeReference") {
    const named = typeNamed(name(type.typeName) ?? "", where)
    if (named?.node.type === "TSTypeAliasDeclaration")
      return members(named.node.typeAnnotation as Node, named.where)
  }
  return out
}

/** The strings a type allows: its string literals, through unions, aliases and template literals. */
function strings(type: Node, where: Declarations): string[] {
  if (type.type === "TSLiteralType") {
    const value = (type.literal as Node).value
    return typeof value === "string" ? [value] : []
  }
  if (type.type === "TSUnionType")
    return (type.types as Node[]).flatMap((option) => strings(option, where))
  if (type.type === "TSParenthesizedType")
    return strings(type.typeAnnotation as Node, where)
  if (type.type === "TSTemplateLiteralType") {
    const quasis = (type.quasis as Node[]).map(
      (quasi) => (quasi.value as { cooked: string }).cooked
    )
    let out = [quasis[0]!]
    ;(type.types as Node[]).forEach((inner, index) => {
      const options = strings(inner, where)
      out = out.flatMap((start) =>
        options.map((option) => start + option + quasis[index + 1])
      )
    })
    return out
  }
  if (type.type === "TSTypeReference") {
    const named = typeNamed(name(type.typeName) ?? "", where)
    if (named?.node.type === "TSTypeAliasDeclaration")
      return strings(named.node.typeAnnotation as Node, named.where)
  }
  return []
}

/** Whether a declared type is a boolean, optional or not (`boolean | undefined`). */
const isBooleanType = (type: Node): boolean =>
  type.type === "TSBooleanKeyword" ||
  (type.type === "TSUnionType" &&
    (type.types as Node[]).some(
      (option) => option.type === "TSBooleanKeyword"
    ) &&
    (type.types as Node[]).every(
      (option) =>
        option.type === "TSBooleanKeyword" ||
        option.type === "TSUndefinedKeyword"
    ))

/** The props parameter of a component's call signature, through interfaces it extends. */
function propsOfComponent(
  type: Node,
  where: Declarations
): { type: Node; where: Declarations } | undefined {
  if (type.type === "TSIntersectionType") {
    for (const part of type.types as Node[]) {
      const found = propsOfComponent(part, where)
      if (found) return found
    }
    return undefined
  }
  if (type.type !== "TSTypeReference") return undefined
  const named = typeNamed(name(type.typeName) ?? "", where)
  if (named?.node.type !== "TSInterfaceDeclaration") return undefined
  const call = ((named.node.body as Node).body as Node[]).find(
    (member) => member.type === "TSCallSignatureDeclaration"
  )
  const props = (call?.params as Node[] | undefined)?.[0]?.typeAnnotation as
    | Node
    | undefined
  if (props) return { type: props.typeAnnotation as Node, where: named.where }
  for (const heritage of (named.node.extends as Node[] | null) ?? []) {
    const found = propsOfComponent(
      {
        type: "TSTypeReference",
        typeName: heritage.expression,
        start: 0,
        end: 0,
      },
      named.where
    )
    if (found) return found
  }
  return undefined
}

/**
 * The type arguments of the `Props<Tag, Slot, Controlled, Overrides>` a component's props are,
 * through the aliases and intersections around it.
 */
function propsArguments(
  type: Node,
  where: Declarations
): { args: Node[]; where: Declarations } | undefined {
  if (type.type === "TSIntersectionType") {
    for (const part of type.types as Node[]) {
      const found = propsArguments(part, where)
      if (found) return found
    }
    return undefined
  }
  if (type.type !== "TSTypeReference") return undefined
  const typeName = name(type.typeName)
  const args =
    ((type.typeArguments as Node | null)?.params as Node[] | undefined) ?? []
  if (
    typeName === "Props" &&
    where.imports.get("Props")?.file.endsWith("types.js")
  )
    return { args, where }
  const named = typeNamed(typeName ?? "", where)
  return named?.node.type === "TSTypeAliasDeclaration"
    ? propsArguments(named.node.typeAnnotation as Node, named.where)
    : undefined
}

type Declared = {
  /** The fields of its render-prop argument. */
  slot: Map<string, Member>
  /** The props it declares itself (`anchor`). */
  props: Map<string, Member>
}

/** What a component's declarations say: its render-prop argument and its own props. */
function declaredComponent(file: string, exportName: string): Declared {
  const where = declarationsOf(file)
  const declarator = where.values.get(exportName)
  const type = (
    (declarator?.id as Node | undefined)?.typeAnnotation as Node | undefined
  )?.typeAnnotation as Node | undefined
  const props = type && propsOfComponent(type, where)
  const args = props && propsArguments(props.type, props.where)
  return {
    slot: members(args?.args[1], args?.where ?? where),
    props: members(args?.args[3], args?.where ?? where),
  }
}

/** A function's declared type, beside the module that holds its code. */
function declaredFunction(file: string, fnName: string): Node | undefined {
  const node = declarationsOf(file).values.get(fnName)
  return node?.type === "TSDeclareFunction" ? node : undefined
}

// What a part writes ----------------------------------------------------------------------------

/** A field of a slot object, with the scope its value is read in. */
type Field = { key: string; value: Node; scope: Scope }

/** The package's modules, for the providers a label's or description's context is filled by. */
let packageModules: Module[] = []

/** The kebab-case attribute render writes for a slot field (`selectedOption` → `data-selected-option`). */
const slotAttribute = (key: string) =>
  `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`

/** The fields of an object a slot is built from, through the names, memos and spreads it passes. */
function objectFields(node: Node, scope: Scope, part: string): Field[] {
  if (node.type === "ObjectExpression")
    return (node.properties as Node[]).flatMap((property) => {
      if (property.type === "SpreadElement")
        return spreadFields(property.argument as Node, scope, part)
      const key = keyOf(property)
      return key ? [{ key, value: property.value as Node, scope }] : []
    })
  if (node.type === "Identifier") {
    const binding = lookup(node.name as string, scope)
    if (binding?.kind === "value")
      return objectFields(binding.node, binding.scope, part)
  }
  if (node.type === "CallExpression") {
    const inner = passesThrough(node, scope)
    if (inner) return objectFields(inner, scope, part)
  }
  if (node.type === "ConditionalExpression")
    return [
      ...objectFields(node.consequent as Node, scope, part),
      ...objectFields(node.alternate as Node, scope, part),
    ]
  throw new Error(`${part}: cannot read the slot ${node.type} at ${node.start}`)
}

/** The fields spread from each context's slot, by the module that reads the context. */
const provided = new Map<string, Field[]>()

/**
 * A slot spread from a context (`...context.slot`, as `Label` and `Description` do): the `slot` each
 * component passes to the providers the context's module hands out, as `useLabels` does.
 */
function spreadFields(node: Node, scope: Scope, part: string): Field[] {
  const object =
    node.type === "MemberExpression" ? (node.object as Node) : undefined
  const binding = object && lookup(name(object) ?? "", scope)
  const reader =
    binding?.kind === "value" && binding.node.type === "CallExpression"
      ? calledFunction(binding.node, binding.scope)
      : undefined
  if (name(node.property) !== "slot" || !reader)
    throw new Error(`${part}: cannot read the slot spread at ${node.start}`)
  const from = reader.scope.module.file
  const known = provided.get(from)
  if (known) return known
  const out: Field[] = []
  provided.set(from, out)
  for (const module of packageModules)
    walk(module.program, module.scope, (element, inner) => {
      const props = elementProps(element, inner)
      const type =
        props && lookup(name((element.arguments as Node[])[0]) ?? "", inner)
      const provider =
        type?.kind === "item" && type.of.type === "CallExpression"
          ? lookup(name(type.of.callee) ?? "", type.scope)
          : undefined
      if (provider?.kind !== "import" || provider.file !== from) return
      const slot = (props!.properties as Node[]).find(
        (property) => property.type === "Property" && keyOf(property) === "slot"
      )
      if (slot) out.push(...objectFields(slot.value as Node, inner, part))
    })
  return out
}

/** The props object of a `createElement` call, when it is written in place. */
function elementProps(node: Node, scope: Scope): Node | undefined {
  if (
    node.type !== "CallExpression" ||
    !isReact(node.callee as Node, scope, "createElement")
  )
    return undefined
  const props = (node.arguments as Node[])[1]
  return props?.type === "ObjectExpression" ? props : undefined
}

/** Whether code computes a boolean: a comparison, a negation, `x || false`, or a call declared so. */
function computesBoolean(
  node: Node,
  scope: Scope,
  seen = new Set<Node>()
): boolean {
  if (seen.has(node)) return false
  seen.add(node)
  switch (node.type) {
    case "Literal":
      return typeof node.value === "boolean"
    case "UnaryExpression":
      return node.operator === "!"
    case "BinaryExpression":
      return /^(?:[=!]==?|[<>]=?|instanceof|in)$/.test(node.operator as string)
    case "LogicalExpression":
      return (
        computesBoolean(node.left as Node, scope, seen) &&
        computesBoolean(node.right as Node, scope, seen)
      )
    case "Identifier": {
      const binding = lookup(node.name as string, scope)
      if (binding?.kind === "value")
        return computesBoolean(binding.node, binding.scope, seen)
      if (binding?.kind === "property" && binding.fallback)
        return computesBoolean(binding.fallback, binding.scope, seen)
      return false
    }
    case "CallExpression": {
      const binding = follow(lookup(name(node.callee) ?? "", scope))
      if (
        binding?.kind !== "value" ||
        binding.node.type !== "FunctionDeclaration"
      )
        return false
      const exportName = exportedAs(binding.node, binding.scope.module)
      const declared = exportName
        ? declaredFunction(binding.scope.module.file, exportName)
        : undefined
      const returns = (declared?.returnType as Node | undefined)
        ?.typeAnnotation as Node | undefined
      return !!returns && isBooleanType(returns)
    }
    default:
      return false
  }
}

/** A `render({ ourProps, theirProps, slot, defaultTag, … })` call: how a part renders its element. */
const isRender = (node: Node) => {
  const [options] = node.arguments as Node[]
  return (
    options?.type === "ObjectExpression" &&
    ["ourProps", "theirProps", "defaultTag"].every((key) =>
      propertyOf(options, key)
    )
  )
}

/** A property of an object written in place. */
const propertyOf = (object: Node, key: string) =>
  (object.properties as Node[]).find(
    (property) => property.type === "Property" && keyOf(property) === key
  )?.value as Node | undefined

/** Whether an element type is `react`'s `Fragment`, which puts its props on the element inside. */
function isFragment(node: Node, scope: Scope): boolean {
  if (isReact(node, scope, "Fragment")) return true
  const binding =
    node.type === "Identifier" ? lookup(node.name as string, scope) : undefined
  return binding?.kind === "value" && binding.node.type === "Identifier"
    ? isFragment(binding.node, binding.scope)
    : false
}

/** A component's function, with its scope. */
type Component = { fn: Node; scope: Scope }

/**
 * The function a component renders with, through `Object.assign` and Headless UI's
 * `forwardRefWithAs`; with `plain`, a function declared as it is too (an internal provider).
 */
function componentOf(
  binding: Binding | undefined,
  plain: boolean
): Component | undefined {
  const followed = follow(binding)
  if (followed?.kind !== "value") return undefined
  const { node, scope } = followed
  const own = (fn: Node) => ({ fn, scope: scope.module.scopes.get(fn)! })
  if (plain && node.type === "FunctionDeclaration") return own(node)
  if (node.type !== "CallExpression") return undefined
  const [first] = node.arguments as Node[]
  if (!first) return undefined
  const callee = node.callee as Node
  const named = (argument: Node): Binding | undefined =>
    argument.type === "Identifier"
      ? lookup(argument.name as string, scope)
      : { kind: "value", node: argument, scope }
  if (
    callee.type === "MemberExpression" &&
    name(callee.object) === "Object" &&
    name(callee.property) === "assign"
  )
    return componentOf(named(first), plain)
  const wrapper = follow(lookup(name(callee) ?? "", scope))
  if (
    wrapper?.kind !== "value" ||
    exportedAs(wrapper.node, wrapper.scope.module) !== "forwardRefWithAs"
  )
    return undefined
  return FUNCTIONS.has(first.type)
    ? own(first)
    : componentOf(named(first), true)
}

/** The name a module exports a function by, if it does. */
const exportedAs = (fn: Node, module: Module) =>
  [...module.exportedNames].find(([, local]) => local === name(fn.id))?.[0]

/** The components an element type can be, through names and conditions (`transition ? A : B`). */
function elementTypes(node: Node, scope: Scope): Component[] {
  if (node.type === "ConditionalExpression")
    return [
      ...elementTypes(node.consequent as Node, scope),
      ...elementTypes(node.alternate as Node, scope),
    ]
  if (node.type !== "Identifier") return []
  const binding = lookup(node.name as string, scope)
  if (
    binding?.kind === "value" &&
    binding.node.type === "ConditionalExpression"
  )
    return elementTypes(binding.node, binding.scope)
  const component = componentOf(binding, true)
  return component ? [component] : []
}

/** What a function does: its render calls, the elements it creates, the functions it calls. */
type Reading = {
  renders: { options: Node; scope: Scope }[]
  created: { type: Node; scope: Scope }[]
  calls: { call: Node; scope: Scope }[]
  /** `"data-*"` keys of the objects it builds, other than an element's props written in place. */
  written: { property: Node; scope: Scope }[]
  /** `` `data-${key}` `` templates. */
  templates: Node[]
}

const readings = new Map<Node, Reading>()

/** Reads a function once: what it renders, creates, calls and writes. */
function read({ fn, scope }: Component): Reading {
  const known = readings.get(fn)
  if (known) return known
  const reading: Reading = {
    renders: [],
    created: [],
    calls: [],
    written: [],
    templates: [],
  }
  readings.set(fn, reading)
  const propsOfElements = new Set<Node>()
  walk(fn.body, scope, (node, inner) => {
    if (node.type === "CallExpression") {
      const [type, props] = node.arguments as Node[]
      const callee = node.callee as Node
      if (isRender(node)) reading.renders.push({ options: type!, scope: inner })
      if (isReact(callee, inner, "createElement") && type) {
        reading.created.push({ type, scope: inner })
        if (props) propsOfElements.add(props)
      } else if (isReact(callee, inner, "cloneElement") && props)
        propsOfElements.add(props)
      else reading.calls.push({ call: node, scope: inner })
    }
    if (node.type === "ObjectExpression" && !propsOfElements.has(node))
      for (const property of node.properties as Node[])
        if (
          property.type === "Property" &&
          keyOf(property)?.startsWith("data-")
        )
          reading.written.push({ property, scope: inner })
    if (
      node.type === "TemplateLiteral" &&
      ((node.quasis as Node[])[0]!.value as { cooked: string }).cooked ===
        "data-" &&
      (node.expressions as Node[]).length === 1
    )
      reading.templates.push(node)
  })
  return reading
}

/** Whether a component renders an element of its own, or only puts its props on the one inside. */
function rendersElement(component: Component, seen = new Set<Node>()): boolean {
  if (seen.has(component.fn)) return false
  seen.add(component.fn)
  const reading = read(component)
  if (reading.renders.length > 0)
    return reading.renders.some(({ options, scope }) => {
      const tag = propertyOf(options, "defaultTag")
      return !tag || !isFragment(tag, scope)
    })
  return reading.created.some(
    ({ type, scope }) =>
      type.type === "Literal" ||
      elementTypes(type, scope).some((inner) => rendersElement(inner, seen))
  )
}

/**
 * The components a part creates that write on its element: all of them when it renders none of
 * its own (`Legend` renders `Label`), else those that render no element of their own around it
 * (`TransitionChild` around a dialog's panel).
 */
function wrapping(component: Component): Component[] {
  const reading = read(component)
  const out: Component[] = []
  for (const { type, scope } of reading.created)
    for (const inner of elementTypes(type, scope))
      if (
        !out.some((known) => known.fn === inner.fn) &&
        (reading.renders.length === 0 || !rendersElement(inner))
      )
        out.push(inner)
  return out
}

/** The states found on a part, by attribute: each one's name and values (none for a presence). */
type Found = Map<string, { name: string; values: Set<string> }>

/** Adds a state, merging its values with what is known of it. */
function add(
  found: Found,
  attribute: string,
  stateName: string,
  values: Iterable<string> = []
) {
  const known = found.get(attribute) ?? {
    name: stateName,
    values: new Set<string>(),
  }
  for (const value of values) known.values.add(value)
  found.set(attribute, known)
}

/** `anchor` for `data-anchor`. */
const propName = (attribute: string) =>
  attribute
    .slice("data-".length)
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())

/**
 * The values a `"data-*"` key takes: a string literal's, none for a boolean, or the strings its
 * declared type allows, kept to those the part's prop of the same name allows (`anchor`).
 */
function valuesOf(
  property: Node,
  scope: Scope,
  type: Member | undefined,
  declared: Declared
): string[] {
  const value = property.value as Node
  if (value.type === "Literal")
    return typeof value.value === "string" && value.value ? [value.value] : []
  if (computesBoolean(value, scope) || !type) return []
  const prop = declared.props.get(propName(keyOf(property)!))
  const allowed = prop && new Set(strings(prop.type, prop.where))
  return strings(type.type, type.where).filter(
    (option) => !allowed || allowed.has(option)
  )
}

/** The type of a member of a declared return type, through function types and intersections. */
function memberType(
  type: Node,
  key: string,
  where: Declarations
): Member | undefined {
  if (type.type === "TSFunctionType")
    return memberType(
      (type.returnType as Node).typeAnnotation as Node,
      key,
      where
    )
  return members(type, where).get(key)
}

/**
 * What a helper of the package a part calls writes: one attribute per boolean key of its first
 * argument's declared type for a `` `data-${key}` `` template, and its `"data-*"` keys.
 */
function helperStates(
  { call, scope }: Reading["calls"][number],
  declared: Declared,
  found: Found
) {
  const binding = follow(lookup(name(call.callee) ?? "", scope))
  if (binding?.kind !== "value" || binding.node.type !== "FunctionDeclaration")
    return
  const module = binding.scope.module
  const exportName = exportedAs(binding.node, module)
  const signature = exportName && declaredFunction(module.file, exportName)
  if (!signature) return
  const where = declarationsOf(module.file)
  const reading = read({
    fn: binding.node,
    scope: module.scopes.get(binding.node)!,
  })
  if (reading.templates.length > 0) {
    const param = (signature.params as Node[])[0]?.typeAnnotation as
      | Node
      | undefined
    const keys = members(param?.typeAnnotation as Node | undefined, where)
    if (keys.size === 0)
      throw new Error(`${exportName} writes data-\${…} from no declared keys`)
    for (const [key, member] of keys)
      if (isBooleanType(member.type)) add(found, `data-${key}`, key)
  }
  const returns = (signature.returnType as Node | undefined)?.typeAnnotation as
    | Node
    | undefined
  for (const { property, scope: inner } of reading.written) {
    const attribute = keyOf(property)!
    const type = returns && memberType(returns, attribute, where)
    add(
      found,
      attribute,
      propName(attribute),
      valuesOf(property, inner, type, declared)
    )
  }
}

/** Field name → whether the render-prop arguments that declare it type it as a boolean. */
let declaredBooleans = new Map<string, boolean>()

/** Every state a part writes on its element, by attribute. */
function statesOf(
  component: Component,
  declared: Declared,
  part: string,
  seen = new Set<Node>()
): Found {
  const found: Found = new Map()
  if (seen.has(component.fn)) return found
  seen.add(component.fn)
  const reading = read(component)
  for (const { options, scope } of reading.renders) {
    const slot = propertyOf(options, "slot")
    for (const field of slot ? objectFields(slot, scope, part) : []) {
      const boolean =
        declaredBooleans.get(field.key) ??
        computesBoolean(field.value, field.scope)
      if (!declaredBooleans.has(field.key) && !boolean)
        throw new Error(
          `${part}: cannot tell whether its slot's ${field.key} is a boolean`
        )
      if (boolean) add(found, slotAttribute(field.key), field.key)
    }
  }
  for (const call of reading.calls) helperStates(call, declared, found)
  for (const { property, scope } of reading.written)
    add(
      found,
      keyOf(property)!,
      propName(keyOf(property)!),
      valuesOf(property, scope, undefined, declared)
    )
  for (const inner of wrapping(component))
    for (const [attribute, state] of statesOf(inner, declared, part, seen))
      add(found, attribute, state.name, state.values)
  return found
}

/**
 * Checks that render still writes a slot as the reader reads it: `data-${key}` for each field that
 * is `typeof … == "boolean"`, its name put in kebab case by `/([A-Z])/g`.
 */
function checkRender(directory: string) {
  const render = load(path.join(directory, "dist/utils/render.js"))
  const nodes: Node[] = []
  walk(render.program, render.scope, (node) => nodes.push(node))
  const checks = {
    "a data-${…} template": nodes.some(
      (node) =>
        node.type === "TemplateLiteral" &&
        ((node.quasis as Node[])[0]!.value as { cooked: string }).cooked ===
          "data-"
    ),
    'a typeof … == "boolean" test': nodes.some(
      (node) =>
        node.type === "BinaryExpression" &&
        (node.left as Node).type === "UnaryExpression" &&
        (node.left as Node).operator === "typeof" &&
        (node.right as Node).value === "boolean"
    ),
    "the kebab case of /([A-Z])/g": nodes.some(
      (node) =>
        node.type === "Literal" &&
        (node.regex as { pattern: string } | undefined)?.pattern === "([A-Z])"
    ),
  }
  for (const [check, found] of Object.entries(checks))
    if (!found)
      throw new Error(
        `Headless UI's render has no ${check}: read again how it writes a slot`
      )
}

/** Every name the package's entry exports, with the module whose declarations declare it. */
function exportsOf(index: Module): Map<string, Module> {
  const out = new Map<string, Module>()
  const collect = (module: Module) => {
    for (const exportName of module.exportedNames.keys())
      out.set(exportName, module)
    for (const star of module.stars) collect(load(star))
  }
  for (const star of index.stars) collect(load(star))
  for (const [exportName, local] of index.exportedNames) {
    const binding = lookup(local, index.scope)
    if (binding?.kind === "import" && binding.file)
      out.set(exportName, load(binding.file))
  }
  return out
}

/** Headless UI's vocabulary, read from the installed `@headlessui/react`. */
export function headlessUi(): {
  vocabulary: Vocabulary
  version: string
  exclusive: string[][]
} {
  const { directory, version } = installed("@headlessui/react")
  checkRender(directory)
  const index = load(path.join(directory, "dist/index.js"))
  const names = exportsOf(index)
  packageModules = [...new Set(names.values())]
  const components = [...names].flatMap(([exportName, module]) => {
    const component = componentOf(exported(module, exportName)?.binding, false)
    return component
      ? [
          {
            exportName,
            component,
            declared: declaredComponent(module.file, exportName),
          },
        ]
      : []
  })
  declaredBooleans = new Map()
  for (const { declared } of components)
    for (const [key, member] of declared.slot) {
      const boolean = isBooleanType(member.type)
      if (declaredBooleans.get(key) === !boolean)
        throw new Error(
          `Headless UI declares the slot field ${key} as a boolean and as not one`
        )
      declaredBooleans.set(key, boolean)
    }
  const vocabulary: Vocabulary = new Map()
  for (const { exportName, component, declared } of components) {
    const states: State[] = [...statesOf(component, declared, exportName)]
      .filter(([attribute]) => !HEADLESS_UI_NOT_STATES.has(attribute))
      .map(([attribute, state]) => ({
        name: state.name,
        attribute,
        doc: declared.slot.get(state.name)?.doc ?? "",
        values: [...state.values].sort(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    if (states.length > 0) vocabulary.set(exportName, states)
  }
  return {
    vocabulary: sorted(vocabulary),
    version,
    exclusive: HEADLESS_UI_EXCLUSIVE,
  }
}
