/**
 * The vocabularies of `@kirana-style/states` for two Angular libraries read the same way: spartan's
 * brain (`@spartan-ng/brain`, MIT) and Angular Aria (`@angular/aria`, MIT, Google LLC). Each ships
 * its directives compiled for Angular's linker (`ɵɵngDeclareDirective`, one `fesm2022/*.mjs` bundle
 * per entry point) and its types (`types/*.d.ts`); both are read by their syntax tree
 * (`oxc-parser`), never run.
 *
 * A part is a directive or component an entry point exports, named by its class (spartan's
 * `BrnDialogContent` is `Dialog.Content`, Angular Aria's `AccordionTrigger` `Accordion.Trigger`).
 * Its states are what it binds on its host element (`host.properties`, `"attr.data-state":
 * "state()"`), with what the directives it extends or composes (`hostDirectives`) bind, what its
 * template binds on the element its `class` input styles, and what code writes on its element with
 * `setAttribute` (`imperativeWrites`). A binding's values come from its expression: the literals it
 * gives, else the declared type of what it reads (`Signal<'open' | 'closed'>`), followed through
 * members, aliases and enums in `types/*.d.ts`, or through the code of a member the declarations
 * leave untyped. Angular writes `true` and `false` as text, so a boolean state is its "true" value
 * (`expanded: '[aria-expanded="true"]'`); a string or a number is the attribute's presence.
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { parseSync } from "oxc-parser"

import { camel, entriesOf, installed, pascal, sorted } from "./states-shared.ts"
import type { State, Vocabulary } from "./states-shared.ts"

/**
 * spartan's attributes that name no state a style keys on, each with why. Its states are its `data-*`
 * attributes, so its ARIA ones are not read.
 */
export const SPARTAN_NOT_STATES: ReadonlyMap<string, string> = new Map([
  ["data-value", "echoes an item's value, or a progress bar's number"],
  ["data-max", "echoes a progress bar's maximum, a number"],
  ["data-panel-id", "carries a resizable panel's id"],
  ["data-panel-group-id", "carries a resizable group's id"],
  ["data-panel-size", "carries a resizable panel's size, a number"],
  ["data-message-id", "carries a message's id, which the scroller reads back"],
  [
    "data-shortcut",
    "echoes the keys a questionnaire choice's shortcut is bound to",
  ],
  [
    "data-shortcuts",
    "echoes the keys a questionnaire item's shortcuts are bound to",
  ],
  ["data-slot", "names the part on every element of it"],
  [
    "data-message-scroller-spacer",
    "marks a spacer the scroller's content creates, which is no part",
  ],
])

/**
 * Angular Aria's attributes that name no state a style keys on, each with why. Its states are its
 * `data-*` attributes and the ARIA ones it writes as a part changes.
 */
export const ANGULAR_ARIA_NOT_STATES: ReadonlyMap<string, string> = new Map([
  ["aria-controls", "points at the element a part controls, by id"],
  ["aria-labelledby", "points at the element that labels a part, by id"],
  ["aria-activedescendant", "points at the active item, by id"],
  ["aria-level", "carries a tree item's depth, a number"],
  ["aria-setsize", "carries the number of items in a tree item's level"],
  ["aria-posinset", "carries a tree item's position in its level, a number"],
  ["aria-rowindex", "carries a row's or a cell's index, a number"],
  ["aria-colindex", "carries a cell's column index, a number"],
  ["aria-rowspan", "carries the rows a cell spans, a number"],
  ["aria-colspan", "carries the columns a cell spans, a number"],
])

// Reading the bundles ---------------------------------------------------------------------------

/** An ESTree node, as `oxc-parser` returns it. */
type Node = { type: string; start: number; end: number; [key: string]: unknown }

type Comment = { type: string; value: string; start: number; end: number }

/** A parsed file of the library: a bundle or a declaration file. */
type Source = {
  file: string
  text: string
  body: Node[]
  comments: Comment[]
  /** A local name → the module it is imported from and its name there (`*` for a namespace). */
  imports: Map<string, { from: string; name: string }>
  /** An exported name → the local name it exports, or the module it re-exports it from. */
  exports: Map<string, { local: string; from?: string }>
}

/** A class in a bundle: its name, its declaration and the bundle it is in. */
type ClassCode = { name: string; node: Node; source: Source }

/** A library read by this module, and what tells its parts and its states apart. */
type Library = {
  /** The package. */
  name: string
  /** The entry point a bundle holds a component's parts for (`dialog`), or none (a chunk, tests). */
  entry: (file: string) => string | undefined
  /** What every directive's class name starts with (`Brn`), left out of its part's name. */
  prefix: string
  /** The attributes that can be states. */
  attributes: RegExp
  notStates: ReadonlyMap<string, string>
}

const isFunction = (node: unknown) =>
  !!node &&
  typeof node === "object" &&
  [
    "ArrowFunctionExpression",
    "FunctionExpression",
    "FunctionDeclaration",
  ].includes((node as Node).type)

/** Every node under `node`, in source order; the functions inside it too unless `shallow`. */
function walk(
  node: unknown,
  visit: (node: Node) => void,
  shallow = false,
  root: unknown = node
) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, shallow, root)
    return
  }
  if (!node || typeof node !== "object") return
  const current = node as Node
  if (shallow && current !== root && isFunction(current)) return
  if (typeof current.type === "string") visit(current)
  for (const [key, value] of Object.entries(current))
    if (key !== "parent" && value && typeof value === "object")
      walk(value, visit, shallow, root)
}

const nameOf = (node: unknown) =>
  (node as Node | null)?.type === "Identifier"
    ? ((node as Node).name as string)
    : undefined

/** A string literal's text, or a template literal's with nothing interpolated. */
function textOf(node: unknown): string | undefined {
  const current = node as Node | null
  if (current?.type === "Literal" && typeof current.value === "string")
    return current.value
  if (
    current?.type === "TemplateLiteral" &&
    (current.expressions as Node[]).length === 0
  )
    return ((current.quasis as Node[])[0]!.value as { cooked: string }).cooked
  return undefined
}

/** A property's key, `foo` or `"attr.data-foo"`, when it is not computed. */
function keyOf(property: Node): string | undefined {
  if (property.computed) return undefined
  return nameOf(property.key) ?? textOf(property.key)
}

/** An object literal's property, by key. */
function field(object: unknown, key: string): Node | undefined {
  if ((object as Node | null)?.type !== "ObjectExpression") return undefined
  for (const property of (object as Node).properties as Node[])
    if (property.type === "Property" && keyOf(property) === key)
      return property.value as Node
  return undefined
}

const sources = new Map<string, Source>()

/** A file of the library, parsed once; throws if it does not parse. */
function load(file: string): Source {
  const known = sources.get(file)
  if (known) return known
  const text = readFileSync(file, "utf8")
  const { program, errors, comments } = parseSync(path.basename(file), text)
  if (errors.length > 0)
    throw new Error(`${path.basename(file)}: ${errors[0]!.message}`)
  const source: Source = {
    file,
    text,
    body: (program as unknown as Node).body as Node[],
    comments: comments as Comment[],
    imports: new Map(),
    exports: new Map(),
  }
  for (const statement of source.body) {
    if (statement.type === "ImportDeclaration")
      for (const specifier of statement.specifiers as Node[])
        source.imports.set(nameOf(specifier.local)!, {
          from: (statement.source as Node).value as string,
          name:
            specifier.type === "ImportSpecifier"
              ? (nameOf(specifier.imported) ?? textOf(specifier.imported)!)
              : specifier.type === "ImportDefaultSpecifier"
                ? "default"
                : "*",
        })
    if (statement.type === "ExportNamedDeclaration")
      for (const specifier of statement.specifiers as Node[])
        source.exports.set(nameOf(specifier.exported)!, {
          local: nameOf(specifier.local)!,
          from: (statement.source as Node | null)?.value as string | undefined,
        })
  }
  sources.set(file, source)
  return source
}

/** The top-level statements of a source, each declaration unwrapped from its `export`. */
const statements = (source: Source) =>
  source.body.map((statement) =>
    statement.type === "ExportNamedDeclaration" && statement.declaration
      ? (statement.declaration as Node)
      : statement
  )

/** The library's package, its bundles and its declaration files. */
type Package = {
  directory: string
  version: string
  library: Library
  exportsMap: Record<string, { default?: string } | string>
  classes: Map<string, ClassCode[]>
  declared: Map<string, Declared[]>
}

/** A module specifier, from a source of the package, as the file it names; none for another package. */
function resolveModule(
  pkg: Package,
  from: Source,
  specifier: string
): string | undefined {
  if (specifier.startsWith("."))
    return path.resolve(path.dirname(from.file), specifier)
  if (!specifier.startsWith(pkg.library.name)) return undefined
  const subpath = `.${specifier.slice(pkg.library.name.length)}`
  const target = pkg.exportsMap[subpath]
  const file = typeof target === "string" ? target : target?.default
  return file ? path.join(pkg.directory, file) : undefined
}

/** A class a source names, followed through its imports and re-exports. */
function classNamed(
  pkg: Package,
  source: Source,
  name: string,
  depth = 0
): ClassCode | undefined {
  if (depth > 8) return undefined
  for (const statement of statements(source))
    if (statement.type === "ClassDeclaration" && nameOf(statement.id) === name)
      return { name, node: statement, source }
  const imported = source.imports.get(name)
  if (imported && imported.name !== "*") {
    const file = resolveModule(pkg, source, imported.from)
    return file && existsSync(file)
      ? exportedClass(pkg, load(file), imported.name, depth + 1)
      : undefined
  }
  return undefined
}

/** The class a source exports under `name`. */
function exportedClass(
  pkg: Package,
  source: Source,
  name: string,
  depth: number
): ClassCode | undefined {
  const exported = source.exports.get(name)
  if (!exported) return classNamed(pkg, source, name, depth)
  if (exported.from === undefined)
    return classNamed(pkg, source, exported.local, depth)
  const file = resolveModule(pkg, source, exported.from)
  return file && existsSync(file)
    ? exportedClass(pkg, load(file), exported.local, depth + 1)
    : undefined
}

/** The class an expression in a source names: `BrnDialog`, or `i1.BrnFieldControl` through a namespace. */
function classOf(
  pkg: Package,
  source: Source,
  node: Node
): ClassCode | undefined {
  const name = nameOf(node)
  if (name) return classNamed(pkg, source, name)
  if (node.type === "MemberExpression" && !node.computed) {
    const imported = source.imports.get(nameOf(node.object) ?? "")
    const file =
      imported?.name === "*"
        ? resolveModule(pkg, source, imported.from)
        : undefined
    return file && existsSync(file)
      ? exportedClass(pkg, load(file), nameOf(node.property)!, 0)
      : undefined
  }
  return undefined
}

/** The metadata a class's `ɵdir` or `ɵcmp` declares: what makes it a directive or a component. */
function metadataOf(code: ClassCode): Node | undefined {
  for (const member of (code.node.body as Node).body as Node[]) {
    const key = member.static ? keyOf(member) : undefined
    if (key !== "ɵdir" && key !== "ɵcmp") continue
    const call = member.value as Node
    return call.type === "CallExpression"
      ? ((call.arguments as Node[])[0] as Node)
      : undefined
  }
  return undefined
}

// Reading the declarations ----------------------------------------------------------------------

/** A declaration in `types/*.d.ts`: a class, an interface, an alias, an enum, a function or a constant. */
type Declared = { node: Node; source: Source }

/** A type as declared, in the file that declares it, with what its type parameters stand for. */
type Type = { node: Node; source: Source; params?: ReadonlyMap<string, Type> }

/** Every declaration of every declaration file, by name. */
function declarations(typings: string): Map<string, Declared[]> {
  const out = new Map<string, Declared[]>()
  const add = (name: string | undefined, node: Node, source: Source) => {
    if (!name) return
    out.set(name, [...(out.get(name) ?? []), { node, source }])
  }
  for (const entry of entriesOf(typings).filter((file) =>
    file.endsWith(".d.ts")
  )) {
    const source = load(path.join(typings, entry))
    for (const statement of statements(source)) {
      if (statement.type === "VariableDeclaration")
        for (const declarator of statement.declarations as Node[])
          add(nameOf(declarator.id), declarator, source)
      else if (
        [
          "ClassDeclaration",
          "TSInterfaceDeclaration",
          "TSTypeAliasDeclaration",
          "TSEnumDeclaration",
          "TSDeclareFunction",
        ].includes(statement.type)
      )
        add(nameOf(statement.id), statement, source)
    }
  }
  return out
}

/**
 * A name a declaration file uses, as declared: in that file first, then under the name it is
 * imported by (`import { X as Y }`), anywhere in the package.
 */
function declaredNamed(
  pkg: Package,
  source: Source,
  name: string
): Declared | undefined {
  const real = source.imports.get(name)?.name ?? name
  const all = pkg.declared.get(real) ?? []
  return all.find((declared) => declared.source === source) ?? all[0]
}

/** The text of the JSDoc just before a declaration, its first paragraph, its tags left out. */
function jsdoc(source: Source, node: Node): string {
  const before = source.comments.filter(
    (candidate) =>
      candidate.type === "Block" &&
      candidate.value.startsWith("*") &&
      candidate.end <= node.start &&
      source.text.slice(candidate.end, node.start).trim() === ""
  )
  const comment = before[before.length - 1]
  if (!comment) return ""
  const paragraph: string[] = []
  for (const line of comment.value
    .slice(1)
    .split("\n")
    .map((text) => text.replace(/^\s*\*\s?/, "").trim())) {
    if (line.startsWith("@") || (line === "" && paragraph.length)) break
    if (line) paragraph.push(line)
  }
  return paragraph.join(" ")
}

const typeArguments = (node: Node) =>
  (((node.typeArguments ?? node.superTypeArguments) as Node | null)?.params ??
    []) as Node[]

/** The name a type reference uses, the last of a qualified one (`_angular_core.Signal` → `Signal`). */
function referenceName(node: Node): string | undefined {
  const name = node.typeName as Node
  return name.type === "TSQualifiedName" ? nameOf(name.right) : nameOf(name)
}

/** What a declaration's type parameters stand for, given a reference's arguments. */
function bind(
  declared: Node,
  args: readonly Node[],
  context: Type
): ReadonlyMap<string, Type> {
  const params = ((declared.typeParameters as Node | null)?.params ??
    []) as Node[]
  return new Map(
    params.flatMap((param, index) => {
      const arg = args[index] ?? (param.default as Node | null)
      return arg
        ? [[nameOf(param.name)!, { ...context, node: arg }] as const]
        : []
    })
  )
}

/** A type parameter's argument, where the reference that reached it gave one. */
const paramOf = (type: Type) =>
  type.node.type === "TSTypeReference" &&
  type.node.typeName &&
  (type.node.typeName as Node).type === "Identifier"
    ? type.params?.get(referenceName(type.node)!)
    : undefined

/**
 * Angular's signals and their likes, which a binding reads by calling (`state()`): `Signal`,
 * `WritableSignal`, `InputSignal`, `InputSignalWithTransform`, `ModelSignal`, Angular Aria's
 * `SignalLike`. Calling one gives its first type argument.
 */
const SIGNAL = /Signal(?:Like|WithTransform)?$/

// Values ----------------------------------------------------------------------------------------

/** What an attribute is set to: its values, and whether it is also free text or empty (a presence). */
type Written = { values: string[]; presence: boolean; doc?: string }

const NONE: Written = { values: [], presence: false }
const FREE: Written = { values: [], presence: true }
const BOOLEAN: Written = { values: ["true", "false"], presence: false }

/** Several writes of one attribute as one: every value, a presence if any is, the first description. */
function merge(...all: Written[]): Written {
  const doc = all.find((written) => written.doc)?.doc
  return {
    values: [...new Set(all.flatMap((written) => written.values))],
    presence: all.some((written) => written.presence),
    ...(doc ? { doc } : {}),
  }
}

/** A literal as Angular writes it: text, `true` and `false` as text, a number free, `null` nothing. */
function literal(value: unknown): Written {
  if (value === null || value === undefined) return NONE
  if (typeof value === "boolean")
    return { values: [String(value)], presence: false }
  if (typeof value === "string")
    return value === "" ? FREE : { values: [value], presence: false }
  return FREE
}

/** A declared type's values, through its aliases, enums, unions and type parameters. */
function typeValues(pkg: Package, type: Type, depth = 0): Written {
  if (depth > 12) throw new Error("a type nests too deep")
  const node = type.node
  switch (node.type) {
    case "TSStringKeyword":
    case "TSNumberKeyword":
    case "TSBigIntKeyword":
    case "TSTemplateLiteralType":
      return FREE
    case "TSBooleanKeyword":
      return BOOLEAN
    case "TSNullKeyword":
    case "TSUndefinedKeyword":
    case "TSVoidKeyword":
    case "TSNeverKeyword":
      return NONE
    case "TSLiteralType": {
      const text = textOf(node.literal)
      return text === undefined
        ? literal((node.literal as Node).value)
        : literal(text)
    }
    case "TSUnionType":
      return merge(
        ...(node.types as Node[]).map((member) =>
          typeValues(pkg, { ...type, node: member }, depth + 1)
        )
      )
    case "TSParenthesizedType":
    case "TSTypeOperator":
      return typeValues(
        pkg,
        { ...type, node: node.typeAnnotation as Node },
        depth + 1
      )
    case "TSTypeReference": {
      const param = paramOf(type)
      if (param) return typeValues(pkg, param, depth + 1)
      const declared = declaredNamed(pkg, type.source, referenceName(node)!)
      if (declared?.node.type === "TSTypeAliasDeclaration")
        return typeValues(
          pkg,
          {
            node: declared.node.typeAnnotation as Node,
            source: declared.source,
            params: bind(declared.node, typeArguments(node), type),
          },
          depth + 1
        )
      if (declared?.node.type === "TSEnumDeclaration")
        return merge(
          ...((declared.node.body as Node).members as Node[]).map((member) =>
            literal((member.initializer as Node | null)?.value ?? 0)
          )
        )
    }
  }
  throw new Error(
    `cannot read the values of ${type.source.text.slice(node.start, node.end)} (${path.basename(type.source.file)})`
  )
}

// Following what a binding reads ----------------------------------------------------------------

/**
 * What an expression stands for as it is followed: a value of a declared type; a declared method,
 * whose call gives a type; code the declarations leave untyped, with the scope it is read in; a
 * function of that code (`computed(() => …)`, a method), whose call gives what it returns; or values
 * already known.
 */
type Ref =
  | { type: Type; doc?: string }
  | { returns: Type; doc?: string }
  | { code: Node; scope: Scope }
  | { computed: Node; scope: Scope }
  | { written: Written }

/**
 * Where an expression is read: a binding of a part (`state()` reads the part's own `state`), or
 * a function of a class's code, with its local names.
 */
type Scope = {
  pkg: Package
  /** The class `this` is. */
  owner: ClassCode
  /** A binding's bare names are the class's members; code's are its locals. */
  bindings: boolean
  locals: Locals
}

/** A bundle's or a declaration file's name without its extension: `grid` for both of Angular Aria's grid. */
const stem = (source: Source) =>
  path.basename(source.file).replace(/\.(?:mjs|d\.ts)$/, "")

/**
 * Of the things a name can stand for, the one in the file beside `near` (`types/grid.d.ts` for
 * `fesm2022/grid.mjs`), else the first: Angular Aria declares a `Grid` directive and a `Grid` its
 * chunks use.
 */
const nearest = <T extends { source: Source }>(
  all: readonly T[],
  near: Source | undefined
) =>
  all.find((candidate) => near && stem(candidate.source) === stem(near)) ??
  all[0]

/** A class's declared type, where `types/*.d.ts` declares it, beside the file `near` if it can. */
function declaredClass(
  pkg: Package,
  name: string,
  near?: Source
): Type | undefined {
  const declared = nearest(
    (pkg.declared.get(name) ?? []).filter(
      (candidate) => candidate.node.type === "ClassDeclaration"
    ),
    near
  )
  return declared && { node: declared.node, source: declared.source }
}

/**
 * The class or interface a type stands for, with what its parameters stand for, through aliases and
 * nullable unions (`BrnCollapsible | null`).
 */
function shapeOf(pkg: Package, type: Type, depth = 0): Type[] {
  if (depth > 8) return []
  const node = type.node
  if (
    [
      "ClassDeclaration",
      "TSInterfaceDeclaration",
      "TSTypeLiteral",
      "TSTupleType",
    ].includes(node.type)
  )
    return [type]
  if (node.type === "TSUnionType")
    return (node.types as Node[]).flatMap((member) =>
      shapeOf(pkg, { ...type, node: member }, depth + 1)
    )
  if (node.type !== "TSTypeReference") return []
  const param = paramOf(type)
  if (param) return shapeOf(pkg, param, depth + 1)
  const declared = declaredNamed(pkg, type.source, referenceName(node)!)
  if (!declared) return []
  const params = bind(declared.node, typeArguments(node), type)
  if (declared.node.type === "TSTypeAliasDeclaration")
    return shapeOf(
      pkg,
      {
        node: declared.node.typeAnnotation as Node,
        source: declared.source,
        params,
      },
      depth + 1
    )
  return [{ node: declared.node, source: declared.source, params }]
}

/** A member of a class, an interface or an object type, through what each extends. */
function memberOf(
  pkg: Package,
  type: Type,
  name: string,
  depth = 0
): Ref | undefined {
  if (depth > 8) return undefined
  for (const shape of shapeOf(pkg, type)) {
    const node = shape.node
    const members = (
      node.type === "TSTypeLiteral"
        ? node.members
        : ((node.body as Node | undefined)?.body ?? [])
    ) as Node[]
    for (const member of members) {
      if (member.static || keyOf(member) !== name) continue
      const doc = jsdoc(shape.source, member)
      const annotation = (member.typeAnnotation as Node | null)
        ?.typeAnnotation as Node | undefined
      if (annotation)
        return { type: { ...shape, node: annotation }, ...(doc && { doc }) }
      const returns = (
        ((member.value as Node | undefined)?.returnType ??
          member.returnType) as Node | undefined
      )?.typeAnnotation as Node | undefined
      if (returns)
        return { returns: { ...shape, node: returns }, ...(doc && { doc }) }
      // Declared without a type (a private member): its code says what it is.
      if (node.type === "ClassDeclaration")
        return codeMember(pkg, nameOf(node.id)!, name, shape.source)
    }
    const heritage =
      node.type === "ClassDeclaration" && node.superClass
        ? [{ expression: node.superClass, args: typeArguments(node) }]
        : node.type === "TSInterfaceDeclaration"
          ? (node.extends as Node[]).map((parent) => ({
              expression: parent.expression,
              args: typeArguments(parent),
            }))
          : []
    for (const { expression, args } of heritage) {
      const parent = nameOf(expression)
      if (!parent) continue
      const found = memberOf(
        pkg,
        {
          node: {
            type: "TSTypeReference",
            start: 0,
            end: 0,
            typeName: expression,
            typeArguments: {
              type: "TSTypeParameterInstantiation",
              params: args,
            },
          },
          source: shape.source,
          params: shape.params,
        },
        name,
        depth + 1
      )
      if (found) return found
    }
  }
  return undefined
}

/** A member as a class's code defines it, through the classes it extends. */
function codeMember(
  pkg: Package,
  className: string,
  name: string,
  near?: Source,
  depth = 0
): Ref | undefined {
  const code = nearest(pkg.classes.get(className) ?? [], near)
  if (!code || depth > 8) return undefined
  const scope = codeScope(pkg, code)
  for (const member of (code.node.body as Node).body as Node[]) {
    if (member.static || keyOf(member) !== name) continue
    if (member.type === "MethodDefinition")
      return { computed: member.value as Node, scope }
    if (member.type === "PropertyDefinition" && member.value)
      return initializer(member.value as Node, scope)
  }
  const parent = code.node.superClass as Node | null
  const parentCode = parent && classOf(pkg, code.source, parent)
  return parentCode
    ? codeMember(pkg, parentCode.name, name, parentCode.source, depth + 1)
    : undefined
}

/**
 * What a member's initializer makes it: `computed(() => …)` and `linkedSignal(() => …)` read as what
 * the function returns; what `inject(X)`, `new X()` or a declared function (`injectBrnAccordion()`)
 * gives, as its declared type; another member it aliases (`_state = this._item.state`) as that one;
 * anything else as its code.
 */
function initializer(node: Node, scope: Scope): Ref {
  if (node.type === "CallExpression" || node.type === "NewExpression") {
    const callee = nameOf(node.callee)
    const first = (node.arguments as Node[])[0]
    if (
      (callee === "computed" || callee === "linkedSignal") &&
      isFunction(first)
    )
      return { computed: first!, scope }
    const injected =
      node.type === "NewExpression"
        ? (node.callee as Node)
        : callee === "inject"
          ? first
          : undefined
    const code = injected && classOf(scope.pkg, scope.owner.source, injected)
    const type =
      injected &&
      declaredClass(
        scope.pkg,
        code?.name ?? nameOf(injected) ?? nameOf(injected.property) ?? "",
        code?.source
      )
    if (type) return { type }
    const fn = (scope.pkg.declared.get(callee ?? "") ?? []).find(
      (declared) => declared.node.type === "TSDeclareFunction"
    )
    if (fn && node.type === "CallExpression")
      return {
        type: {
          node: (fn.node.returnType as Node).typeAnnotation as Node,
          source: fn.source,
        },
      }
  }
  if (node.type === "MemberExpression" || node.type === "ChainExpression")
    return refOf(node, scope)
  return { code: node, scope }
}

/** The scope of a class's code. */
const codeScope = (pkg: Package, owner: ClassCode): Scope => ({
  pkg,
  owner,
  bindings: false,
  locals: new Map(),
})

/** What `this` is in a scope: the class's declared type, or its code when nothing declares it. */
function thisRef(scope: Scope): Ref {
  const type = declaredClass(scope.pkg, scope.owner.name, scope.owner.source)
  if (!type) throw new Error(`${scope.owner.name} has no declared type to read`)
  return { type }
}

/** A member of what a ref stands for. */
function memberRef(scope: Scope, of: Ref, name: string): Ref {
  if ("type" in of) {
    const found = memberOf(scope.pkg, of.type, name)
    if (found) return found
    // A class's own member the declarations do not list: its code.
    for (const shape of shapeOf(scope.pkg, of.type))
      if (shape.node.type === "ClassDeclaration") {
        const code = codeMember(
          scope.pkg,
          nameOf(shape.node.id)!,
          name,
          shape.source
        )
        if (code) return code
      }
  }
  throw new Error(`${scope.owner.name}: cannot read the member ${name}`)
}

/** What calling a ref gives: a method's return, a signal's value, a function's return. */
function called(scope: Scope, ref: Ref): Ref {
  if ("returns" in ref)
    return { type: ref.returns, ...(ref.doc && { doc: ref.doc }) }
  if ("computed" in ref) return { written: returned(ref.computed, ref.scope) }
  if ("type" in ref) {
    const type = callable(scope.pkg, ref.type)
    if (type) return { type, ...(ref.doc && { doc: ref.doc }) }
  }
  throw new Error(`${scope.owner.name}: cannot call what it reads`)
}

/** What calling a value of a type gives: a signal's argument, a function type's return. */
function callable(pkg: Package, type: Type, depth = 0): Type | undefined {
  if (depth > 8) return undefined
  const node = type.node
  if (node.type === "TSFunctionType")
    return {
      ...type,
      node: (node.returnType as Node).typeAnnotation as Node,
    }
  if (node.type === "TSUnionType")
    for (const member of node.types as Node[]) {
      if (["TSNullKeyword", "TSUndefinedKeyword"].includes(member.type))
        continue
      const found = callable(pkg, { ...type, node: member }, depth + 1)
      if (found) return found
    }
  if (node.type !== "TSTypeReference") return undefined
  const param = paramOf(type)
  if (param) return callable(pkg, param, depth + 1)
  const name = referenceName(node)!
  const declared = declaredNamed(pkg, type.source, name)
  if (declared?.node.type === "TSTypeAliasDeclaration")
    return callable(
      pkg,
      {
        node: declared.node.typeAnnotation as Node,
        source: declared.source,
        params: bind(declared.node, typeArguments(node), type),
      },
      depth + 1
    )
  if (SIGNAL.test(name) && typeArguments(node)[0])
    return { ...type, node: typeArguments(node)[0]! }
  return undefined
}

/** What an expression that reads something stands for: `_pattern.disabled`, `this._state()`. */
function refOf(node: Node, scope: Scope): Ref {
  switch (node.type) {
    case "ParenthesizedExpression":
    case "ChainExpression":
    case "TSNonNullExpression":
    case "TSAsExpression":
      return refOf(node.expression as Node, scope)
    case "ThisExpression":
      return thisRef(scope)
    case "Identifier": {
      const local = localOf(scope.locals, node)
      if (local) return initializer(local, scope)
      if (scope.bindings)
        return memberRef(scope, thisRef(scope), node.name as string)
      break
    }
    case "MemberExpression": {
      const object = refOf(node.object as Node, scope)
      if (!node.computed)
        return memberRef(scope, object, nameOf(node.property)!)
      const index = (node.property as Node).value
      if ("type" in object && typeof index === "number") {
        if (object.type.node.type === "TSArrayType")
          return {
            type: {
              ...object.type,
              node: object.type.node.elementType as Node,
            },
          }
        for (const shape of shapeOf(scope.pkg, object.type))
          if (shape.node.type === "TSTupleType")
            return {
              type: {
                ...shape,
                node: (shape.node.elementTypes as Node[])[index]!,
              },
            }
      }
      break
    }
    case "CallExpression":
      return called(scope, refOf(node.callee as Node, scope))
  }
  throw new Error(
    `${scope.owner.name}: cannot follow ${scope.owner.source.text.slice(node.start, node.end) || node.type}`
  )
}

/** What a ref's value writes. */
function refValues(scope: Scope, ref: Ref): Written {
  if ("written" in ref) return ref.written
  if ("type" in ref) {
    const values = typeValues(scope.pkg, ref.type)
    return ref.doc ? { ...values, doc: ref.doc } : values
  }
  if ("code" in ref) return evaluate(ref.code, ref.scope)
  throw new Error(`${scope.owner.name}: reads a function as a value`)
}

/** Methods that give text whatever they are given. */
const TEXT_METHODS = new Set(["join", "toString", "toFixed", "trim"])

/** What an expression writes, read as Angular writes a bound value. */
function evaluate(node: Node, scope: Scope): Written {
  switch (node.type) {
    case "ParenthesizedExpression":
    case "TSNonNullExpression":
    case "TSAsExpression":
      return evaluate(node.expression as Node, scope)
    case "Literal":
      return literal(node.value)
    case "TemplateLiteral":
      return textOf(node) === undefined ? FREE : literal(textOf(node))
    case "ConditionalExpression":
      return merge(
        evaluate(node.consequent as Node, scope),
        evaluate(node.alternate as Node, scope)
      )
    case "LogicalExpression": {
      const right = evaluate(node.right as Node, scope)
      const left = evaluate(node.left as Node, scope)
      // `a || b` writes `b` where `a` is `false`; `a && b` writes `a` where it is `false`.
      if (node.operator === "||")
        return merge(
          { ...left, values: left.values.filter((value) => value !== "false") },
          right
        )
      if (node.operator === "&&")
        return merge(
          left.values.includes("false") ? literal(false) : NONE,
          right
        )
      return merge(left, right)
    }
    case "UnaryExpression":
      if (node.operator === "!") return BOOLEAN
      if (node.operator === "void") return NONE
      return FREE
    case "BinaryExpression":
      return /^(?:[=!]==?|[<>]=?|in|instanceof)$/.test(node.operator as string)
        ? BOOLEAN
        : FREE
    case "Identifier":
      if (node.name === "undefined") return NONE
      break
    case "MemberExpression": {
      // `pos.split('-')[0]`: each value's piece, as spartan's toaster splits its position.
      const call = node.object as Node
      const callee = call.callee as Node | undefined
      const separator = textOf((call.arguments as Node[] | undefined)?.[0])
      const index = (node.property as Node).value
      if (
        node.computed &&
        typeof index === "number" &&
        call.type === "CallExpression" &&
        callee?.type === "MemberExpression" &&
        nameOf(callee.property) === "split" &&
        separator !== undefined
      ) {
        const whole = evaluate(callee.object as Node, scope)
        return whole.presence
          ? FREE
          : merge(
              ...whole.values.map((value) =>
                literal(value.split(separator)[index])
              )
            )
      }
      break
    }
    case "CallExpression": {
      const callee = node.callee as Node
      if (
        callee.type === "MemberExpression" &&
        TEXT_METHODS.has(nameOf(callee.property) ?? "")
      )
        return FREE
      break
    }
  }
  return refValues(scope, refOf(node, scope))
}

/** What a function returns, every `return` of it (not of the functions inside it) merged. */
function returned(fn: Node, scope: Scope): Written {
  const inner = { ...scope, locals: localsOf(fn) }
  const body = fn.body as Node
  if (body.type !== "BlockStatement") return evaluate(body, inner)
  const out: Written[] = []
  walk(
    body,
    (node) => {
      if (node.type === "ReturnStatement" && node.argument)
        out.push(evaluate(node.argument as Node, inner))
    },
    true
  )
  return merge(...out)
}

/** A binding's expression, as Angular's template syntax writes it, parsed as TypeScript. */
function parseBinding(text: string): Node {
  const { program, errors } = parseSync("binding.ts", `(${text});`)
  if (errors.length > 0)
    throw new Error(`the binding ${text} does not parse: ${errors[0]!.message}`)
  return ((program as unknown as Node).body as Node[])[0]!.expression as Node
}

/**
 * What a binding writes, and the description of the member it reads where it reads one member as
 * it is (`expanded()`): the library's own words for the state.
 */
function bindingValues(text: string, scope: Scope): Written {
  const node = parseBinding(text)
  const plain =
    node.type === "ParenthesizedExpression" ? (node.expression as Node) : node
  const written = evaluate(plain, scope)
  if (written.doc && !isRead(plain)) {
    const { doc: _, ...rest } = written
    return rest
  }
  return written
}

/** An expression that only reads a member: `state()`, `_pattern.disabled()`, `toast().dismissible`. */
const isRead = (node: Node): boolean =>
  node.type === "Identifier" ||
  (node.type === "ChainExpression" && isRead(node.expression as Node)) ||
  (node.type === "CallExpression" &&
    (node.arguments as Node[]).length === 0 &&
    isRead(node.callee as Node)) ||
  (node.type === "MemberExpression" &&
    !node.computed &&
    isRead(node.object as Node))

// A part's states ----------------------------------------------------------------------------------

/** A part's states as they are read: each attribute and what it is set to. */
type Found = Map<string, Written>

/** Adds what an attribute is set to, merged with what the part already sets it to. */
function note(found: Found, attribute: string, written: Written) {
  if (!written.values.length && !written.presence) return
  const known = found.get(attribute)
  found.set(attribute, known ? merge(known, written) : written)
}

/** The scope of a part's bindings. */
const bindingScope = (pkg: Package, owner: ClassCode): Scope => ({
  ...codeScope(pkg, owner),
  bindings: true,
})

/** Whether an attribute can be one of the library's states. */
const stateAttribute = (pkg: Package, attribute: string) =>
  pkg.library.attributes.test(attribute) &&
  !pkg.library.notStates.has(attribute)

/** What a part binds on its host: `host.properties`, `"attr.data-state": "state()"`. */
function hostBindings(pkg: Package, code: ClassCode, found: Found) {
  const properties = field(field(metadataOf(code), "host"), "properties")
  for (const property of (properties?.properties ?? []) as Node[]) {
    const attribute = /^attr\.(.+)$/.exec(keyOf(property) ?? "")?.[1]
    if (attribute && stateAttribute(pkg, attribute))
      note(
        found,
        attribute,
        bindingValues(textOf(property.value)!, bindingScope(pkg, code))
      )
  }
}

/**
 * What a component's template binds on the element its `class` input styles (`<button
 * [class]="class()" [attr.data-state]="…">` in spartan's switch, whose host is `display: contents`).
 */
function templateBindings(pkg: Package, code: ClassCode, found: Found) {
  const metadata = metadataOf(code)
  const template = textOf(field(metadata, "template"))
  if (!template) return
  const member = classInput(code)
  if (!member) return
  const scope = bindingScope(pkg, code)
  // A loop's variable is an element of what it loops over: `@for (pos of _possiblePositions(); …)`.
  // One that loops over what a pipe gives (`_toasts() | toastFilter: …`) is not read.
  for (const [, name, over] of template.matchAll(
    /@for\s*\(\s*(\w+)\s+of\s+([^;|]+);/g
  ))
    scope.locals.set(name!, [
      {
        init: {
          type: "MemberExpression",
          start: 0,
          end: 0,
          object: parseBinding(over!),
          property: { type: "Literal", value: 0, start: 0, end: 0 },
          computed: true,
        },
        from: 0,
        to: Number.POSITIVE_INFINITY,
      },
    ])
  for (const [tag] of template.matchAll(
    /<[a-zA-Z][\w-]*(?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*\s*\/?>/g
  )) {
    const attributes = new Map(
      [...tag.matchAll(/([^\s=>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(
        ([, key, double, single]) => [key!, double ?? single ?? ""]
      )
    )
    if (attributes.get("[class]")?.replace(/\(\)$/, "") !== member) continue
    for (const [key, text] of attributes) {
      const attribute = /^\[attr\.(.+)\]$/.exec(key)?.[1]
      if (attribute && stateAttribute(pkg, attribute))
        note(found, attribute, bindingValues(text, scope))
    }
  }
}

/** The directives a part composes: `hostDirectives: [BrnFieldControl]` or `[{ directive: … }]`. */
function hostDirectives(pkg: Package, code: ClassCode): ClassCode[] {
  const list = field(metadataOf(code), "hostDirectives")
  return ((list?.elements ?? []) as Node[]).flatMap((element) => {
    const target =
      element.type === "ObjectExpression"
        ? field(element, "directive")
        : element
    const composed = target && classOf(pkg, code.source, target)
    return composed ? [composed] : []
  })
}

/** The class a part extends, when it is a directive whose bindings Angular gives the part. */
function parentDirective(pkg: Package, code: ClassCode): ClassCode | undefined {
  const parent = code.node.superClass as Node | null
  const parentCode = parent && classOf(pkg, code.source, parent)
  return parentCode && metadataOf(parentCode) ? parentCode : undefined
}

// What code writes with setAttribute ------------------------------------------------------------

/** A write of an attribute by code: on what element, the attribute, and its value's expression. */
type Write = {
  /** The class whose code makes the write. */
  owner: ClassCode
  /** The function the write is in. */
  fn: Node
  target: Node
  attribute: Node
  value: Node | undefined
  /** `toggleAttribute`, which writes an empty attribute. */
  toggle: boolean
}

/**
 * Every `setAttribute` and `toggleAttribute` in a class's code: the DOM's (`element.setAttribute(name,
 * value)`) and `Renderer2`'s (`renderer.setAttribute(element, name, value)`).
 */
function writesIn(code: ClassCode): Write[] {
  const out: Write[] = []
  // Each write with the innermost function it is in (an `effect(() => …)` in a constructor).
  const visit = (node: unknown, fn: Node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, fn)
      return
    }
    if (!node || typeof node !== "object") return
    const current = node as Node
    if (typeof current.type !== "string") return
    const inner = isFunction(current) ? current : fn
    if (current.type === "CallExpression") {
      const callee = current.callee as Node
      const method =
        callee.type === "MemberExpression" ? nameOf(callee.property) : ""
      const args = current.arguments as Node[]
      const own = { owner: code, fn: inner }
      if (method === "toggleAttribute" && args.length >= 1)
        out.push({
          ...own,
          target: callee.object as Node,
          attribute: args[0]!,
          value: undefined,
          toggle: true,
        })
      else if (method === "setAttribute" && args.length === 2)
        out.push({
          ...own,
          target: callee.object as Node,
          attribute: args[0]!,
          value: args[1],
          toggle: false,
        })
      else if (method === "setAttribute" && args.length === 3)
        out.push({
          ...own,
          target: args[0]!,
          attribute: args[1]!,
          value: args[2],
          toggle: false,
        })
    }
    for (const [key, value] of Object.entries(current))
      if (key !== "parent") visit(value, inner)
  }
  for (const member of (code.node.body as Node).body as Node[])
    if (isFunction(member.value)) visit(member.value, member.value as Node)
  return out
}

/** The names a function binds as its parameters. */
const paramsOf = (fn: Node) =>
  (fn.params as Node[]).map((param) => nameOf(param))

/** A local constant: what it is set to, and the block it is visible in. */
type Local = { init: Node; from: number; to: number }
type Locals = Map<string, Local[]>

/**
 * The local constants a function and the functions inside it declare, by name, each with its
 * block: those it takes apart from `this` (`const { _pattern: pattern } = this`, as a member
 * read), and a loop's variable, as the array it loops over (`for (const element of [root,
 * viewport])`).
 */
function localsOf(fn: Node): Locals {
  const out: Locals = new Map()
  const add = (name: string | undefined, init: Node, block: Node) => {
    if (name)
      out.set(name, [
        ...(out.get(name) ?? []),
        { init, from: block.start, to: block.end },
      ])
  }
  const visit = (node: unknown, block: Node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, block)
      return
    }
    if (!node || typeof node !== "object") return
    const current = node as Node
    if (typeof current.type !== "string") return
    const inner =
      current.type === "BlockStatement" || current.type === "ForOfStatement"
        ? current
        : block
    if (current.type === "ForOfStatement") {
      const declaration = current.left as Node
      const id = (declaration.declarations as Node[] | undefined)?.[0]?.id
      add(nameOf(id), current.right as Node, current)
    }
    if (current.type === "VariableDeclarator" && current.init) {
      const id = current.id as Node
      if (id.type === "Identifier") add(nameOf(id), current.init as Node, block)
      if (id.type === "ObjectPattern")
        for (const property of id.properties as Node[])
          add(
            nameOf(property.value),
            {
              type: "MemberExpression",
              start: current.start,
              end: current.end,
              object: current.init,
              property: {
                type: "Identifier",
                name: keyOf(property),
                start: 0,
                end: 0,
              },
              computed: false,
            },
            block
          )
    }
    for (const [key, value] of Object.entries(current))
      if (key !== "parent" && value && typeof value === "object")
        visit(value, inner)
  }
  visit(fn.body, fn)
  return out
}

/** The local a name stands for where it is read: the one of the innermost block holding it. */
function localOf(locals: Locals, node: Node): Node | undefined {
  const name = nameOf(node)
  const visible = (locals.get(name ?? "") ?? []).filter(
    (local) => local.from <= node.start && node.end <= local.to
  )
  visible.sort((a, b) => a.to - a.from - (b.to - b.from))
  return visible[0]?.init
}

/**
 * The values a write sets: its value's, with a parameter of its function read from each call of that
 * function in the class (`_setDataState('open')`).
 */
function writeValues(pkg: Package, write: Write): Written {
  if (write.toggle || !write.value) return FREE
  const scope: Scope = {
    ...codeScope(pkg, write.owner),
    locals: localsOf(write.fn),
  }
  const value = write.value
  const param = paramsOf(write.fn).indexOf(nameOf(value))
  if (param < 0) return evaluate(value, scope)
  return merge(
    ...callsOf(write.owner, write.fn).map((call) => {
      const arg = (call.node.arguments as Node[])[param]
      return arg ? evaluate(arg, { ...scope, locals: localsOf(call.fn) }) : NONE
    })
  )
}

/** The calls of a class's method in its own code (`this._setDataState(…)`), each with its function. */
function callsOf(code: ClassCode, fn: Node) {
  const method = ((code.node.body as Node).body as Node[]).find(
    (member) => member.value === fn
  )
  const name = method && keyOf(method)
  const out: { node: Node; fn: Node }[] = []
  if (!name) return out
  for (const member of (code.node.body as Node).body as Node[])
    if (isFunction(member.value))
      walk(member.value, (node) => {
        const callee = node.callee as Node | undefined
        if (
          node.type === "CallExpression" &&
          callee?.type === "MemberExpression" &&
          (callee.object as Node).type === "ThisExpression" &&
          nameOf(callee.property) === name
        )
          out.push({ node, fn: member.value as Node })
      })
  return out
}

/**
 * The attribute names a write can set: its literal; or, where the name is its function's parameter
 * (Angular Aria's grid cell writes through `_toggleAttribute(name, value)`), each literal it is
 * called with, through a local it is taken apart into (`const { _toggleAttribute: toggle } = this`).
 */
function writtenAttributes(
  pkg: Package,
  write: Write
): { attribute: string; values: () => Written }[] {
  const name = textOf(write.attribute)
  if (name !== undefined)
    return [{ attribute: name, values: () => writeValues(pkg, write) }]
  const param = paramsOf(write.fn).indexOf(nameOf(write.attribute))
  const valueParam = paramsOf(write.fn).indexOf(nameOf(write.value))
  const member = ((write.owner.node.body as Node).body as Node[]).find(
    (candidate) => candidate.value === write.fn
  )
  if (param < 0 || !member) return []
  const out: { attribute: string; values: () => Written }[] = []
  for (const other of (write.owner.node.body as Node).body as Node[]) {
    if (!isFunction(other.value)) continue
    const fn = other.value as Node
    const locals = localsOf(fn)
    walk(fn, (node) => {
      if (node.type !== "CallExpression") return
      const callee = node.callee as Node
      const reaches =
        (callee.type === "MemberExpression" &&
          (callee.object as Node).type === "ThisExpression" &&
          nameOf(callee.property) === keyOf(member)) ||
        (callee.type === "Identifier" &&
          localOf(locals, callee)?.type === "MemberExpression" &&
          nameOf(localOf(locals, callee)!.property) === keyOf(member))
      const args = node.arguments as Node[]
      const attribute = textOf(args[param])
      if (!reaches || attribute === undefined) return
      out.push({
        attribute,
        values: () =>
          valueParam < 0 || !args[valueParam]
            ? FREE
            : evaluate(args[valueParam]!, {
                ...codeScope(pkg, write.owner),
                locals,
              }),
      })
    })
  }
  return out
}

/**
 * The text of each element a write's target can be, through the locals it is held in and the array
 * a loop takes it from (`for (const element of [root, viewport])`).
 */
function targetTexts(write: Write): string[] {
  const locals = localsOf(write.fn)
  const expand = (node: Node, depth: number): string[] => {
    const local = nameOf(node) ? localOf(locals, node) : undefined
    if (local && depth < 4) return expand(local, depth + 1)
    if (node.type === "ArrayExpression")
      return (node.elements as Node[]).flatMap((element) =>
        expand(element, depth + 1)
      )
    return [write.owner.source.text.slice(node.start, node.end)]
  }
  return expand(write.target, 0)
}

/**
 * Elements of an Angular CDK overlay that spartan's overlays and dialogs write their `data-state` on
 * (`overlayRef.overlayElement.setAttribute('data-state', state)`), by the method a part hands its
 * `class` input to so it lands on that element: the content's becomes the overlay pane's class
 * (`registerContent(template, context, this.className)`), the overlay's the backdrop's
 * (`registerOverlayClass(…)`).
 */
const OVERLAY_ELEMENTS: Readonly<Record<string, string>> = {
  overlayElement: "registerContent",
  backdropElement: "registerOverlayClass",
}

/**
 * Where a write lands, by the text of its target: on an element of a CDK overlay
 * (`OVERLAY_ELEMENTS`); on none of the library's parts, for an element its code finds in the
 * document or creates (the `<label>` spartan's switch marks disabled); on an element a class that is
 * no directive keeps in a member (`this._root`); or on the element of the part whose code it is.
 */
function landing(
  code: ClassCode,
  text: string
):
  | { overlay: string }
  | { elsewhere: true }
  | { kept: string }
  | { own: true } {
  for (const element of Object.keys(OVERLAY_ELEMENTS))
    if (text.endsWith(`.${element}`)) return { overlay: element }
  if (/\.(?:closest|querySelector|createElement)\(/.test(text))
    return { elsewhere: true }
  const kept = /^this\.(\w+)$/.exec(text)?.[1]
  if (kept && !metadataOf(code)) return { kept }
  return { own: true }
}

/**
 * What code writes on a part's element with `setAttribute`, by part: its own code's writes; what a
 * class that keeps elements in members writes on them (spartan's message scroller writes
 * `data-scrollable` on `this._root`, which `setRootElement(element)` keeps), on each part that hands it
 * its element through that method; and what an overlay writes on its pane and backdrop, on the part
 * whose `class` input lands there.
 */
function imperativeWrites(pkg: Package): Map<Node, Found> {
  const out = new Map<Node, Found>()
  const add = (code: ClassCode, attribute: string, written: Written) => {
    if (!stateAttribute(pkg, attribute)) return
    const found = out.get(code.node) ?? new Map()
    note(found, attribute, written)
    out.set(code.node, found)
  }
  const all = [...pkg.classes.values()].flat()
  for (const code of all)
    for (const write of writesIn(code))
      for (const { attribute, values } of writtenAttributes(pkg, write)) {
        if (!stateAttribute(pkg, attribute)) continue
        const landings = targetTexts(write)
          .map((text) => ({ text, where: landing(code, text) }))
          .filter(({ where }) => !("elsewhere" in where))
        // Read only where it lands on a part: a value written elsewhere need not be readable.
        const written = landings.length ? values() : NONE
        for (const { text, where } of landings) {
          if ("elsewhere" in where) continue
          if ("own" in where) {
            if (metadataOf(code)) add(code, attribute, written)
            continue
          }
          const parts = all.filter((part) =>
            "overlay" in where
              ? handsClass(part, OVERLAY_ELEMENTS[where.overlay]!)
              : metadataOf(part) &&
                keepers(code, where.kept).some((method) =>
                  callsMethod(part, method)
                )
          )
          if (!parts.length)
            throw new Error(
              `${code.name} writes ${attribute} on ${text}, which no part hands it`
            )
          for (const part of parts) add(part, attribute, written)
        }
      }
  return out
}

/** The methods of a class that keep an element in the member a write targets (`this._root = element`). */
function keepers(code: ClassCode, kept: string): string[] {
  return ((code.node.body as Node).body as Node[]).flatMap((member) => {
    if (member.type !== "MethodDefinition") return []
    const fn = member.value as Node
    const params = paramsOf(fn)
    let keeps = false
    walk(fn.body, (node) => {
      const left = node.left as Node | undefined
      if (
        node.type === "AssignmentExpression" &&
        left?.type === "MemberExpression" &&
        (left.object as Node).type === "ThisExpression" &&
        nameOf(left.property) === kept &&
        params.includes(nameOf(node.right))
      )
        keeps = true
    })
    return keeps ? [keyOf(member)!] : []
  })
}

/** A component's or directive's `class` input, by the member that holds it. */
function classInput(code: ClassCode): string | undefined {
  const inputs = field(metadataOf(code), "inputs")
  const input = ((inputs?.properties ?? []) as Node[]).find(
    (candidate) => textOf(field(candidate.value, "publicName")) === "class"
  )
  return input && keyOf(input)
}

/**
 * Whether a part's code hands its `class` input to a method of that name: the input itself
 * (`registerContent(template, context, this.className)`), or a member computed from it
 * (`registerOverlayClass(this._resolvedClass)`).
 */
function handsClass(code: ClassCode, method: string): boolean {
  const input = classInput(code)
  if (!input) return false
  const members = new Map(
    ((code.node.body as Node).body as Node[]).map((member) => [
      keyOf(member),
      member.value as Node | null,
    ])
  )
  const reads = (node: Node | undefined) => {
    if (node?.type !== "MemberExpression") return false
    if ((node.object as Node).type !== "ThisExpression") return false
    const name = nameOf(node.property)
    const value = members.get(name)
    return (
      name === input ||
      (!!value &&
        code.source.text
          .slice(value.start, value.end)
          .includes(`this.${input}`))
    )
  }
  let found = false
  walk(code.node.body, (node) => {
    const callee = node.callee as Node | undefined
    if (
      node.type === "CallExpression" &&
      callee?.type === "MemberExpression" &&
      nameOf(callee.property) === method &&
      (node.arguments as Node[]).some(reads)
    )
      found = true
  })
  return found
}

/** Whether a class's code calls a method of that name on anything. */
function callsMethod(code: ClassCode, method: string): boolean {
  let found = false
  walk(code.node.body, (node) => {
    const callee = node.callee as Node | undefined
    if (
      node.type === "CallExpression" &&
      callee?.type === "MemberExpression" &&
      nameOf(callee.property) === method
    )
      found = true
  })
  return found
}

// The vocabulary --------------------------------------------------------------------------------

/**
 * A part's states: what it binds on its host and through its template, what code writes on its
 * element, and what every directive it extends or composes gives it, through every level.
 */
function partStates(
  pkg: Package,
  code: ClassCode,
  writes: ReadonlyMap<Node, Found>,
  trail: readonly ClassCode[] = []
): Found {
  const found: Found = new Map()
  hostBindings(pkg, code, found)
  templateBindings(pkg, code, found)
  for (const [attribute, written] of writes.get(code.node) ?? [])
    note(found, attribute, written)
  const parent = parentDirective(pkg, code)
  for (const other of [
    ...(parent ? [parent] : []),
    ...hostDirectives(pkg, code),
  ])
    if (!trail.some((seen) => seen.node === other.node))
      for (const [attribute, written] of partStates(pkg, other, writes, [
        ...trail,
        code,
      ]))
        note(found, attribute, written)
  return found
}

/**
 * A state as a vocabulary lists it, named by its attribute without `data-` or `aria-`. A state
 * written only as "true" or "false" is its "true" value (`expanded: '[aria-expanded="true"]'`, as
 * a style keys on it); one with more values has a key per value.
 */
function stateOf(attribute: string, written: Written): State {
  const name = camel(attribute.replace(/^(?:data|aria)-/, ""))
  const doc = written.doc ?? ""
  const boolean =
    written.values.includes("true") &&
    written.values.every((value) => value === "true" || value === "false")
  if (boolean && !written.presence)
    return {
      name,
      attribute,
      doc,
      values: [],
      selector: `[${attribute}="true"]`,
    }
  return {
    name,
    attribute,
    doc,
    values: written.values,
    ...(written.presence && written.values.length ? { presence: true } : {}),
  }
}

/**
 * A part's name within its component, from its class without the library's prefix: `Dialog` itself
 * is `Root`, `DialogContent` `Content`, and a class that does not start with the component's name
 * keeps its own (`Option` in Listbox, `ToastAction` in Sonner).
 */
function partName(name: string, component: string): string {
  if (name === component) return "Root"
  const rest = name.slice(component.length)
  return name.startsWith(component) && /^[A-Z]/.test(rest) ? rest : name
}

/** Reads a library's bundles and declarations into its vocabulary. */
function read(library: Library): { vocabulary: Vocabulary; version: string } {
  const { directory, version } = installed(library.name)
  const manifest = JSON.parse(
    readFileSync(path.join(directory, "package.json"), "utf8")
  ) as { exports: Package["exportsMap"] }
  const pkg: Package = {
    directory,
    version,
    library,
    exportsMap: manifest.exports,
    classes: new Map(),
    declared: declarations(path.join(directory, "types")),
  }
  const modules = path.join(directory, "fesm2022")
  const bundles = entriesOf(modules).filter((file) => file.endsWith(".mjs"))
  for (const file of bundles) {
    const source = load(path.join(modules, file))
    for (const statement of statements(source))
      if (statement.type === "ClassDeclaration" && nameOf(statement.id)) {
        const name = nameOf(statement.id)!
        pkg.classes.set(name, [
          ...(pkg.classes.get(name) ?? []),
          { name, node: statement, source },
        ])
      }
  }
  const writes = imperativeWrites(pkg)
  const out: Vocabulary = new Map()
  for (const file of bundles) {
    const entry = library.entry(file)
    if (!entry) continue
    const source = load(path.join(modules, file))
    const component = pascal(entry)
    const parts = new Map<string, State[]>()
    for (const [exported, { local, from }] of source.exports) {
      if (from !== undefined || exported !== local) continue
      const code = classNamed(pkg, source, local)
      if (!code || code.source !== source || !metadataOf(code)) continue
      const found = partStates(pkg, code, writes)
      if (!found.size) continue
      const name = partName(local.slice(library.prefix.length), component)
      if (parts.has(name))
        throw new Error(
          `${library.name}: two parts of ${component} are named ${name}`
        )
      parts.set(
        name,
        [...found]
          .map(([attribute, written]) => stateOf(attribute, written))
          .sort((a, b) => a.name.localeCompare(b.name))
      )
    }
    if (parts.size)
      out.set(
        component,
        new Map([...parts].sort(([a], [b]) => a.localeCompare(b)))
      )
  }
  return { vocabulary: sorted(out), version }
}

/** spartan's brain: `Brn…` directives, one bundle per entry point; its states are `data-*`. */
export function spartan(): { vocabulary: Vocabulary; version: string } {
  return read({
    name: "@spartan-ng/brain",
    entry: (file) => /^spartan-ng-brain-([\w-]+)\.mjs$/.exec(file)?.[1],
    prefix: "Brn",
    attributes: /^data-[a-z][a-z0-9-]*$/,
    notStates: SPARTAN_NOT_STATES,
  })
}

/**
 * Angular Aria: one bundle per entry point beside the chunks they share (`_menu-chunk.mjs`) and
 * their test harnesses; its states are `data-*` and ARIA.
 */
export function angularAria(): { vocabulary: Vocabulary; version: string } {
  return read({
    name: "@angular/aria",
    entry: (file) =>
      /^(?!_|aria\.|private\.)([\w-]+?)(?<!-testing)\.mjs$/.exec(file)?.[1],
    prefix: "",
    attributes: /^(?:data|aria)-[a-z][a-z0-9-]*$/,
    notStates: ANGULAR_ARIA_NOT_STATES,
  })
}
