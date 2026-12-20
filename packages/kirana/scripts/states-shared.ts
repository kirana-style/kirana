/**
 * What every vocabulary generator of `@kirana-style/states` shares: the shape of a state and of a
 * vocabulary, and the helpers that find a library and read its code by its syntax tree.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { parseSync } from "oxc-parser"

const require = createRequire(import.meta.url)

export type State = {
  name: string
  /** The attribute, for a state its selector reads by presence or value. */
  attribute: string
  doc: string
  values: string[]
  /** A selector that is not an attribute's presence (`:not([aria-valuenow])`). */
  selector?: string
  /**
   * Also written with no value, beside its values (Angular Primitives' Button writes
   * `data-disabled="soft"`, or an empty one when hard-disabled): its `any` key is the attribute's
   * presence, whatever its value.
   */
  presence?: boolean
  /**
   * Endings several values share where none is the ending itself (Reka UI's tooltip writes
   * `delayed-open` and `instant-open`): a key each, matching every value that ends so.
   */
  endings?: string[]
}
/** Components, each with its parts' states, or its own states when it has no parts. */
export type Vocabulary = Map<string, Map<string, State[]> | State[]>

/**
 * A folder's entries in name order. The file system's own order differs between machines, and
 * would change the committed module (Reka UI's scrollbar values) from one to another.
 */
export const entriesOf = (folder: string): string[] =>
  readdirSync(folder).sort()

/**
 * A package's directory and version. A package whose `exports` hide `package.json` (Headless UI)
 * is found from its main entry under Node, which enforces `exports` where Bun does not.
 */
export function installed(name: string, entry = "package.json") {
  let file: string
  try {
    file = require.resolve(`${name}/${entry}`)
  } catch {
    file = require.resolve(name)
  }
  // The package's own manifest, not one a build folder holds (`dist/package.json`).
  const manifest = (folder: string) => {
    const json = path.join(folder, "package.json")
    return existsSync(json)
      ? (JSON.parse(readFileSync(json, "utf8")) as {
          name?: string
          version: string
        })
      : undefined
  }
  let directory = path.dirname(file)
  while (manifest(directory)?.name !== name) {
    if (path.dirname(directory) === directory)
      throw new Error(`${name} has no package.json of its own`)
    directory = path.dirname(directory)
  }
  return { directory, version: manifest(directory)!.version }
}

/** `inline-end` → `inlineEnd`, and a value of two words (`bottom start`) → `bottomStart`. */
export const camel = (value: string) =>
  value.replace(/[-\s](\w)/g, (_, letter: string) => letter.toUpperCase())

/** `radio-group` → `RadioGroup`. */
export const pascal = (value: string) =>
  camel(value).replace(/^\w/, (letter) => letter.toUpperCase())

/** Comment lines without their `*`, for a JSDoc block's text. */
export const commentLines = (block: string) =>
  block
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trim())
    .filter(Boolean)

export const sorted = (vocabulary: Vocabulary): Vocabulary =>
  new Map([...vocabulary].sort(([a], [b]) => a.localeCompare(b)))

/** An ESTree node, as `oxc-parser` returns it. */
export type Node = { type: string; [key: string]: unknown }

/** A node and every node under it, in source order. */
export function descendants(node: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(node)) for (const item of node) descendants(item, out)
  else if (node && typeof node === "object") {
    const current = node as Node
    if (typeof current.type === "string") out.push(current)
    for (const [key, value] of Object.entries(current))
      if (key !== "parent") descendants(value, out)
  }
  return out
}

/** A module's syntax tree, every node in source order; throws if it is missing or does not parse. */
export function parsed(file: string): Node[] {
  const name = path.basename(file)
  if (!existsSync(file)) throw new Error(`${name} is missing`)
  const { program, errors } = parseSync(name, readFileSync(file, "utf8"))
  if (errors.length > 0) throw new Error(`${name}: ${errors[0]!.message}`)
  return descendants(program)
}

export const identifier = (node: unknown) =>
  (node as Node | null)?.type === "Identifier"
    ? ((node as Node).name as string)
    : undefined

/** The value of each `const` among some nodes, by name, the first of a name kept. */
export function declarations(nodes: readonly Node[]): Map<string, Node> {
  const out = new Map<string, Node>()
  for (const node of nodes) {
    const name = identifier(node.id)
    if (
      node.type === "VariableDeclarator" &&
      name &&
      node.init &&
      !out.has(name)
    )
      out.set(name, node.init as Node)
  }
  return out
}
