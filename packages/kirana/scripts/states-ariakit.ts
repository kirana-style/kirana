/**
 * The Ariakit vocabulary of `@kirana-style/states`, read from the TypeScript source that
 * `@ariakit/react-components` (MIT, Ariakit FZ-LLC) ships beside its `dist/`. `@ariakit/react`
 * re-exports its components and depends on one release of it, the one read here.
 *
 * Ariakit exports each piece as a component of its own (`MenuButton`, `SelectPopover`), so the
 * vocabulary is flat, one entry per component `@ariakit/react` exports, as React Aria's is. A
 * component's states are the attributes its hook (`useMenuButton`) writes in the props it returns
 * and those written by the hooks it composes (`usePopoverDisclosure`, `useCommand`, `useFocusable`),
 * followed through the components it renders, all read by their syntax trees (`oxc-parser`), never
 * by running them. Ariakit marks most states with the ARIA attribute assistive technology reads
 * (`aria-expanded`, `aria-checked`) and the rest with a data attribute (`data-active-item`,
 * `data-enter`); a style keys on either, so both are states here. An `aria-*` state is named for
 * its attribute and matches its `"true"` value (`expanded` is `[aria-expanded="true"]`); one that
 * Ariakit's hook also writes with another value React's types allow for it, as a checkbox's
 * `"mixed"`, has a key per value where the component's options take that value, and one whose
 * values are words (`aria-orientation`) a key per word.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { parseSync } from "oxc-parser"

import {
  camel,
  descendants,
  identifier,
  installed,
  sorted,
} from "./states-shared.ts"
import type { Node, State, Vocabulary } from "./states-shared.ts"

/** Attributes Ariakit writes that name no state a style keys on, each with why. */
export const ARIAKIT_NOT_STATES: ReadonlyMap<string, string> = new Map([
  [
    "aria-activedescendant",
    "carries the id of the item a composite has active",
  ],
  ["aria-atomic", "tells a screen reader how to announce a live list, always"],
  [
    "aria-autocomplete",
    "echoes how the combobox completes, which its props set",
  ],
  ["aria-controls", "carries the id of the element a part controls"],
  ["aria-describedby", "carries the id of a description"],
  [
    "aria-haspopup",
    "names the kind of popup a trigger opens, one per component",
  ],
  [
    "aria-hidden",
    "hides a decorative part (an arrow, a check, a focus trap) from assistive technology, always",
  ],
  ["aria-label", "carries a label's text"],
  ["aria-labelledby", "carries the id of a label"],
  ["aria-level", "carries a heading's level, a number"],
  ["aria-live", "tells a screen reader to announce a list's changes, always"],
  [
    "aria-multiselectable",
    "says a list takes several values, which the store's value sets once",
  ],
  ["aria-owns", "carries the id of a portal's node"],
  ["aria-posinset", "carries an item's position, a number"],
  ["aria-relevant", "tells a screen reader which changes to announce, always"],
  ["aria-setsize", "carries the number of items"],
  [
    "data-autocomplete-value",
    "marks the spans ComboboxItemValue renders inside it, which no style on the component reaches",
  ],
  [
    "data-autofocus",
    "marks the element Ariakit focuses first, from the `autoFocus` prop",
  ],
  [
    "data-backdrop",
    "carries the id of the dialog a backdrop belongs to, on the element the `backdrop` prop renders",
  ],
  ["data-combobox-list", "marks a combobox list for Ariakit's own queries"],
  [
    "data-composite-container",
    "marks a composite container for Ariakit's own queries",
  ],
  ["data-dialog", "marks every dialog for Ariakit's own queries"],
  [
    "data-dialog-dismiss",
    "marks every dismiss button for Ariakit's own queries",
  ],
  [
    "data-dialog-hidden-dismiss",
    "marks the hidden dismiss button a dialog renders before itself",
  ],
  ["data-dialog-portal", "carries the id of a modal dialog's portal"],
  [
    "data-dialog-prevent-body-scroll",
    "marks the document's body while a modal dialog locks its scroll",
  ],
  ["data-focus-trap", "marks the focus traps a portal and a dialog render"],
  ["data-name", "echoes the `name` prop, which a form reads"],
  [
    "data-placing",
    "mirrors a store state Ariakit's own code says is not part of its public API",
  ],
  [
    "data-portal-placeholder",
    "marks the element a portal renders in its place until its own node exists",
  ],
  [
    "data-truly-disabled",
    "tells an outer hook whether an inner one disabled the element fully, for Ariakit itself",
  ],
  [
    "data-user-value",
    "marks the spans ComboboxItemValue renders inside it, which no style on the component reaches",
  ],
])

/**
 * Hooks that write attributes with `setAttribute` on the elements of another hook rather than in
 * the props they return: the composite marks the item it has active with `data-focus` while focus
 * stays on the composite itself.
 */
const WRITES_ON: ReadonlyMap<string, string> = new Map([
  ["useComposite", "useCompositeItem"],
])

// Reading modules -------------------------------------------------------------------------------

type Comment = { type: string; value: string; start: number; end: number }
type Module = {
  file: string
  text: string
  program: Node
  nodes: Node[]
  comments: Comment[]
}

const modules = new Map<string, Module>()

/** A module of the package, parsed once. */
function moduleAt(file: string): Module {
  const known = modules.get(file)
  if (known) return known
  const text = readFileSync(file, "utf8")
  const { program, comments, errors } = parseSync(path.basename(file), text)
  if (errors.length > 0)
    throw new Error(`${path.basename(file)}: ${errors[0]!.message}`)
  const module: Module = {
    file,
    text,
    program: program as unknown as Node,
    nodes: descendants(program),
    comments,
  }
  modules.set(file, module)
  return module
}

/** Every `.ts` and `.tsx` file under a directory, in name order. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

/** A module's file from its specifier, `../menu/menu.tsx` or `@ariakit/react-components/menu/menu`. */
function fileOf(specifier: string, from: string, source: string) {
  const local = specifier.startsWith(".")
    ? path.resolve(path.dirname(from), specifier)
    : specifier.startsWith("@ariakit/react-components/")
      ? path.join(source, specifier.slice("@ariakit/react-components/".length))
      : undefined
  if (!local) return undefined
  if (/\.tsx?$/.test(local)) return local
  return [".tsx", ".ts"]
    .map((extension) => local + extension)
    .find((file) => existsSync(file))
}

/** The two packages: `@ariakit/react` and the components it re-exports, resolved from it. */
function packages() {
  const react = installed("@ariakit/react")
  const require = createRequire(path.join(react.directory, "package.json"))
  const components = path.dirname(
    require.resolve("@ariakit/react-components/package.json")
  )
  return { react, source: path.join(components, "src") }
}

// What `@ariakit/react` exports -------------------------------------------------------------------

/** Each capitalised value `@ariakit/react` exports, with the module and name it re-exports. */
function exported(reactDirectory: string, source: string) {
  const out: { name: string; local: string; file: string }[] = []
  for (const file of sourceFiles(path.join(reactDirectory, "src")))
    for (const node of moduleAt(file).nodes) {
      if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type")
        continue
      const from = (node.source as Node | null)?.value as string | undefined
      const target = from && fileOf(from, file, source)
      if (!target) continue
      for (const specifier of node.specifiers as Node[]) {
        const name = identifier(specifier.exported)
        const local = identifier(specifier.local)
        if (
          specifier.exportKind !== "type" &&
          name &&
          local &&
          /^[A-Z]/.test(name)
        )
          out.push({ name, local, file: target })
      }
    }
  return out
}

// Hooks -----------------------------------------------------------------------------------------

type Write = { attribute: string; value: Node; hook: string }
type Hook = {
  name: string
  module: Module
  body: Node
  /** What it writes in the props it returns. */
  writes: Write[]
  /** What it writes with `setAttribute` on other elements. */
  elsewhere: Write[]
  /** The hooks it calls, which add to the props it returns. */
  composes: Set<string>
}

const STATE_ATTRIBUTE = /^(?:data|aria)-[a-z]+(?:-[a-z]+)*$/

/** A string literal's value. */
const literal = (node: unknown) =>
  (node as Node | null)?.type === "Literal" &&
  typeof (node as Node).value === "string"
    ? ((node as Node).value as string)
    : undefined

/** Every hook made with `createHook`, by name, its function and its module. */
function hookDefinitions(source: string) {
  const out = new Map<string, Hook>()
  for (const file of sourceFiles(source)) {
    const module = moduleAt(file)
    for (const node of module.nodes) {
      const name = identifier(node.id)
      const init = node.init as Node | undefined
      if (
        node.type !== "VariableDeclarator" ||
        !name ||
        init?.type !== "CallExpression" ||
        identifier(init.callee) !== "createHook"
      )
        continue
      if (out.has(name)) throw new Error(`${name} is made twice`)
      const body = (init.arguments as Node[])[0]!
      out.set(name, {
        name,
        module,
        body,
        writes: [],
        elsewhere: [],
        composes: new Set(),
      })
    }
  }
  for (const hook of out.values()) readHook(hook, out)
  return out
}

/**
 * Fills in what a hook writes and composes: the `"data-*"` and `"aria-*"` keys of the objects it
 * builds its props from, `props["data-…"] = …`, `setAttribute("data-…", …)`, and the calls to
 * other hooks. Attributes written in JSX are on other elements (a hidden native select, the
 * spans of an item's value) and are not read.
 */
function readHook(hook: Hook, hooks: ReadonlyMap<string, Hook>) {
  for (const node of descendants(hook.body)) {
    if (node.type === "Property" && !node.computed) {
      const attribute = literal(node.key)
      if (attribute && STATE_ATTRIBUTE.test(attribute))
        hook.writes.push({
          attribute,
          value: node.value as Node,
          hook: hook.name,
        })
    }
    if (node.type === "AssignmentExpression") {
      const target = node.left as Node
      const attribute =
        target.type === "MemberExpression" && target.computed
          ? literal(target.property)
          : undefined
      if (attribute && STATE_ATTRIBUTE.test(attribute))
        hook.writes.push({
          attribute,
          value: node.right as Node,
          hook: hook.name,
        })
    }
    if (node.type !== "CallExpression") continue
    const callee = node.callee as Node
    const called = identifier(callee)
    if (called && hooks.has(called) && called !== hook.name)
      hook.composes.add(called)
    const [first, value] = node.arguments as Node[]
    const attribute = literal(first)
    if (
      callee.type === "MemberExpression" &&
      identifier(callee.property) === "setAttribute" &&
      attribute &&
      STATE_ATTRIBUTE.test(attribute)
    )
      hook.elsewhere.push({ attribute, value: value!, hook: hook.name })
  }
}

/** A hook and every hook it composes, at any depth. */
function closure(
  names: Iterable<string>,
  hooks: ReadonlyMap<string, Hook>,
  out = new Set<string>()
): Set<string> {
  for (const name of names) {
    if (out.has(name)) continue
    out.add(name)
    closure(hooks.get(name)!.composes, hooks, out)
  }
  return out
}

// Components ------------------------------------------------------------------------------------

/** What a name in a module stands for: its own declaration, or the one it imports. */
function binding(
  module: Module,
  name: string,
  source: string
): { node: Node; module: Module } | undefined {
  for (const node of module.program.body as Node[]) {
    const declaration =
      node.type === "ExportNamedDeclaration"
        ? (node.declaration as Node | null)
        : node
    if (!declaration) continue
    if (
      declaration.type === "FunctionDeclaration" &&
      identifier(declaration.id) === name
    )
      return { node: declaration, module }
    if (declaration.type === "VariableDeclaration")
      for (const declarator of declaration.declarations as Node[])
        if (identifier(declarator.id) === name && declarator.init)
          return { node: declarator.init as Node, module }
    if (declaration.type === "ImportDeclaration")
      for (const specifier of declaration.specifiers as Node[])
        if (
          identifier(specifier.local) === name &&
          specifier.type === "ImportSpecifier"
        ) {
          const file = fileOf(
            (declaration.source as Node).value as string,
            module.file,
            source
          )
          return file
            ? binding(moduleAt(file), identifier(specifier.imported)!, source)
            : undefined
        }
  }
  return undefined
}

/**
 * The hooks a component calls to make its element's props, followed through what it renders as
 * itself: another name it is (`ComboboxInput = Combobox`), a component it wraps
 * (`createDialogComponent(DialogImpl)`), and an element it renders with its own props spread on it
 * (`<DisclosureContentImpl {...props} />`). An element it renders without them (a context
 * provider, a dialog's backdrop) is another element.
 */
function componentHooks(
  name: string,
  module: Module,
  hooks: ReadonlyMap<string, Hook>,
  source: string,
  seen = new Set<string>()
): Set<string> {
  const out = new Set<string>()
  const key = `${module.file}#${name}`
  if (seen.has(key)) return out
  seen.add(key)
  const found = binding(module, name, source)
  if (!found) return out
  const follow = (inner: string) => {
    for (const hook of componentHooks(inner, found.module, hooks, source, seen))
      out.add(hook)
  }
  const alias = identifier(found.node)
  if (alias) follow(alias)
  for (const node of descendants(found.node)) {
    const called = identifier(node.callee)
    if (node.type === "CallExpression" && called) {
      if (hooks.has(called)) out.add(called)
      for (const argument of node.arguments as Node[]) {
        const passed = identifier(argument)
        if (passed && /^[A-Z]/.test(passed)) follow(passed)
      }
    }
    if (node.type === "JSXOpeningElement") {
      const tag = node.name as Node
      const rendered =
        tag.type === "JSXIdentifier" ? (tag.name as string) : undefined
      const spreads = (node.attributes as Node[]).some(
        (attribute) => attribute.type === "JSXSpreadAttribute"
      )
      if (rendered && /^[A-Z]/.test(rendered) && spreads) follow(rendered)
    }
  }
  return out
}

// States ----------------------------------------------------------------------------------------

/**
 * The values React's types allow each `aria-*` attribute (`@types/react`'s `AriaAttributes`):
 * whether it is a boolean (`true` or `"true"`), and the words it also takes (`"mixed"`).
 */
function ariaValues() {
  const { directory } = installed("@types/react")
  const types = moduleAt(path.join(directory, "index.d.ts"))
  const declaration = types.nodes.find(
    (node) =>
      node.type === "TSInterfaceDeclaration" &&
      identifier(node.id) === "AriaAttributes"
  )
  if (!declaration) throw new Error("React's types have no AriaAttributes")
  const out = new Map<string, { boolean: boolean; words: string[] }>()
  for (const member of (declaration.body as Node).body as Node[]) {
    const attribute = literal(member.key)
    const type = descendants(member.typeAnnotation)
    if (!attribute) continue
    const boolean = type.some(
      (node) =>
        node.type === "TSBooleanKeyword" ||
        identifier(node.typeName) === "Booleanish"
    )
    const words = type
      .map(literal)
      .filter(
        (word): word is string => !!word && word !== "true" && word !== "false"
      )
    out.set(attribute, { boolean, words })
  }
  return out
}

/** The string literals an expression can evaluate to: itself, a condition's branches, `a || b`. */
function outputs(node: Node): string[] {
  const value = literal(node)
  if (value !== undefined) return [value]
  if (node.type === "ConditionalExpression")
    return [
      ...outputs(node.consequent as Node),
      ...outputs(node.alternate as Node),
    ]
  if (node.type === "LogicalExpression")
    return [...outputs(node.left as Node), ...outputs(node.right as Node)]
  return []
}

/**
 * The paragraph of a hook's component's JSDoc that names an attribute, from the sentence naming
 * it (Focusable's on `data-focus-visible`), its Markdown links as their text; empty when it names
 * none.
 */
function docOf(hook: Hook, attribute: string): string {
  const component = hook.name.replace(/^use/, "")
  const declaration = hook.module.nodes.find(
    (node) =>
      node.type === "ExportNamedDeclaration" &&
      (
        (node.declaration as Node | null)?.declarations as Node[] | undefined
      )?.some((declarator) => identifier(declarator.id) === component)
  )
  if (!declaration) return ""
  // The one block that only white space parts from the declaration.
  const jsdoc = hook.module.comments.find(
    (block) =>
      block.type === "Block" &&
      block.value.startsWith("*") &&
      block.end <= (declaration.start as number) &&
      !hook.module.text.slice(block.end, declaration.start as number).trim()
  )
  if (!jsdoc) return ""
  const lines = jsdoc.value
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trimEnd())
  const tags = lines.findIndex((line) => line.startsWith("@"))
  const prose = tags < 0 ? lines : lines.slice(0, tags)
  for (const paragraph of prose.join("\n").split(/\n\s*\n/)) {
    const text = paragraph
      .replace(/\s+/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .trim()
    const sentences = text.split(/(?<=\.) (?=[A-Z])/)
    const first = sentences.findIndex((sentence) =>
      sentence.includes(`\`${attribute}\``)
    )
    if (first >= 0) return sentences.slice(first).join(" ")
  }
  return ""
}

/**
 * The type a component's options interface gives a prop, as written (`"mixed" | boolean`),
 * followed through the interfaces it extends and past what an `Omit` drops; undefined where none
 * declares it.
 */
function optionType(
  name: string,
  module: Module,
  prop: string,
  source: string
): string | undefined {
  for (const node of module.nodes) {
    if (node.type === "ImportDeclaration")
      for (const specifier of node.specifiers as Node[]) {
        const file = fileOf(
          (node.source as Node).value as string,
          module.file,
          source
        )
        if (identifier(specifier.local) === name && file)
          return optionType(
            identifier(specifier.imported)!,
            moduleAt(file),
            prop,
            source
          )
      }
    if (node.type !== "TSInterfaceDeclaration" || identifier(node.id) !== name)
      continue
    for (const member of (node.body as Node).body as Node[]) {
      const annotation = member.typeAnnotation as Node | null
      if (identifier(member.key) === prop && annotation)
        return module.text.slice(
          annotation.start as number,
          annotation.end as number
        )
    }
    for (const heritage of node.extends as Node[]) {
      const params =
        ((heritage.typeArguments as Node | null)?.params as Node[]) ?? []
      let base = identifier(heritage.expression)!
      if (base === "Omit" || base === "Pick") {
        const listed = descendants(params[1]).map(literal).includes(prop)
        // `Omit<Base, "prop">` drops it, `Pick<Base, "other">` leaves it out.
        if (base === "Omit" ? listed : !listed) continue
        base = identifier(params[0]!.typeName)!
      }
      const found = optionType(base, module, prop, source)
      if (found !== undefined) return found
    }
    return undefined
  }
  return undefined
}

/**
 * A component's state from one attribute and what its hooks write in it: a data attribute's
 * presence, or its values when it takes several words; an `aria-*` one by React's types for it.
 */
function stateOf(
  attribute: string,
  writes: readonly Write[],
  hooks: ReadonlyMap<string, Hook>,
  aria: ReturnType<typeof ariaValues>,
  declared: (prop: string) => string | undefined
): State {
  const doc =
    writes
      .map((write) => docOf(hooks.get(write.hook)!, attribute))
      .find(Boolean) ?? ""
  if (attribute.startsWith("data-")) {
    const words = [
      ...new Set(writes.flatMap((write) => outputs(write.value))),
    ].filter(Boolean)
    const name = camel(attribute.slice("data-".length))
    return { name, attribute, doc, values: words.length > 1 ? words : [] }
  }
  const name = camel(attribute.slice("aria-".length))
  const allowed = aria.get(attribute)
  if (!allowed) throw new Error(`React's types have no ${attribute}`)
  if (!allowed.boolean) return { name, attribute, doc, values: allowed.words }
  // A word React allows beside true and false, where a hook writing the attribute names it and
  // the component's options let it through: a menu's checkbox item writes `aria-checked` with
  // the checkbox's hook, which names "mixed", but its own `checked` is a boolean.
  const type = declared(name)
  const words = allowed.words.filter(
    (word) =>
      (type === undefined || type.includes(`"${word}"`)) &&
      writes.some((write) =>
        descendants(hooks.get(write.hook)!.body).some(
          (node) => literal(node) === word
        )
      )
  )
  if (words.length > 0)
    return { name, attribute, doc, values: ["true", "false", ...words] }
  return {
    name,
    attribute,
    doc,
    values: [],
    selector: `[${attribute}="true"]`,
  }
}

/**
 * A component's states, from the hooks it calls and composes, by name; `declared` gives the type
 * its options give a prop.
 */
function statesOf(
  called: Set<string>,
  hooks: ReadonlyMap<string, Hook>,
  aria: ReturnType<typeof ariaValues>,
  declared: (prop: string) => string | undefined
): State[] {
  const reached = closure(called, hooks)
  const writes = [...reached].flatMap((name) => hooks.get(name)!.writes)
  for (const [writer, on] of WRITES_ON)
    if (reached.has(on)) writes.push(...hooks.get(writer)!.elsewhere)
  const byAttribute = new Map<string, Write[]>()
  for (const write of writes) {
    if (ARIAKIT_NOT_STATES.has(write.attribute)) continue
    byAttribute.set(write.attribute, [
      ...(byAttribute.get(write.attribute) ?? []),
      write,
    ])
  }
  const states = [...byAttribute].map(([attribute, list]) =>
    stateOf(attribute, list, hooks, aria, declared)
  )
  const names = new Set<string>()
  for (const state of states) {
    if (names.has(state.name))
      throw new Error(`Two attributes are named ${state.name}`)
    names.add(state.name)
  }
  return states.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Checks that every attribute a hook writes elsewhere has a home: an element `WRITES_ON` names,
 * or a reason it is no state.
 */
function checkElsewhere(hooks: ReadonlyMap<string, Hook>) {
  for (const hook of hooks.values())
    for (const write of hook.elsewhere)
      if (!WRITES_ON.has(hook.name) && !ARIAKIT_NOT_STATES.has(write.attribute))
        throw new Error(
          `${hook.name} sets ${write.attribute} on another element: say whose in WRITES_ON`
        )
}

export function ariakit(): { vocabulary: Vocabulary; version: string } {
  const { react, source } = packages()
  const hooks = hookDefinitions(source)
  checkElsewhere(hooks)
  const aria = ariaValues()
  const out: Vocabulary = new Map()
  for (const { name, local, file } of exported(react.directory, source)) {
    const module = moduleAt(file)
    const called = componentHooks(local, module, hooks, source)
    const states = statesOf(called, hooks, aria, (prop) =>
      optionType(`${local}Options`, module, prop, source)
    )
    if (states.length > 0) out.set(name, states)
  }
  return { vocabulary: sorted(out), version: react.version }
}
