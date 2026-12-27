/**
 * What a registry document is and everything wrong with it: its schema's problems, then what a
 * schema cannot say (KRN-DX-021, KRN-DX-024): each file's hash against its content, and a `target`
 * on exactly the files of type `file`; an index's default bases among its items', and the
 * bases it names runtimes for; each icon placeholder the installer cannot resolve for some
 * library, and each range named for a package no icon library has.
 */
import { hashOf } from "@kirana-style/compiler/installed-files"

import {
  ICON_PACKAGES,
  iconProblems,
  keepsPlaceholder,
  PLACEHOLDER_ITEM,
} from "./icons.ts"
import { INDEX_SCHEMA, ITEM_SCHEMA, LOCKFILE_SCHEMA } from "./schema.ts"
import { shareProblems } from "./share.ts"
import type {
  Base,
  Framework,
  Index,
  Item,
  ItemDocument,
  RegistryFile,
} from "./types.ts"
import { escape, readable, validate } from "./validate.ts"
import type { Problem } from "./validate.ts"

export type Kind = "item" | "index" | "lockfile"

const SCHEMAS = {
  item: ITEM_SCHEMA,
  index: INDEX_SCHEMA,
  lockfile: LOCKFILE_SCHEMA,
} as const

export { hashOf }

/**
 * Which document this is: what its `$schema` names, else its shape (a lockfile has a
 * `lockfileVersion`, an index an `items` list); anything else is read as an item.
 */
export function kindOf(document: unknown): Kind {
  if (typeof document !== "object" || document === null) return "item"
  const record = document as Record<string, unknown>
  const declared = typeof record.$schema === "string" ? record.$schema : ""
  if (declared.endsWith("/lockfile.json") || "lockfileVersion" in record)
    return "lockfile"
  if (declared.endsWith("/registry-index.json") || Array.isArray(record.items))
    return "index"
  return "item"
}

/** The files an item writes out, each with its JSON pointer: a shared entry's are at the entry it names. */
function filesOf(item: ItemDocument): [string, RegistryFile][] {
  const found: [string, RegistryFile][] = []
  const add = (pointer: string, files: RegistryFile[] | string = []) => {
    if (typeof files !== "string")
      files.forEach((file, index) => found.push([`${pointer}/${index}`, file]))
  }
  add("/styles", item.styles)
  add("/files", item.files)
  for (const [value, bases] of Object.entries(item.flattened?.builds ?? {}))
    for (const [base, files] of Object.entries(bases))
      add(`/flattened/builds/${escape(value)}/${escape(base)}`, files)
  for (const [base, files] of Object.entries(item.flattened?.bases ?? {}))
    add(`/flattened/bases/${escape(base)}`, files)
  for (const [axis, values] of Object.entries(item.flattened?.axes ?? {}))
    for (const [value, files] of Object.entries(values))
      add(`/flattened/axes/${axis}/${value}`, files)
  for (const [framework, bases] of Object.entries(item.frameworks ?? {}))
    for (const [base, entry] of Object.entries(bases))
      add(
        `/frameworks/${framework}/${base}/files`,
        typeof entry === "string" ? entry : entry.files
      )
  return found
}

/** What the item schema cannot check: hashes, and targets. */
function fileProblems(item: ItemDocument): Problem[] {
  const problems: Problem[] = []
  for (const [pointer, file] of filesOf(item)) {
    if (file.type === "file" && file.target === undefined)
      problems.push({
        pointer: `${pointer}/target`,
        message: "is required for a file of type file",
      })
    if (file.type !== "file" && file.target !== undefined)
      problems.push({
        pointer: `${pointer}/target`,
        message: `is only for a file of type file; a ${file.type} installs under its alias`,
      })
    const actual = hashOf(file.content)
    if (actual !== file.hash)
      problems.push({
        pointer: `${pointer}/hash`,
        message: `does not match the content, whose hash is ${actual}`,
      })
  }
  return problems
}

/** The package a module specifier is in: `@scope/name` or `name`, without its path. */
const packageOf = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/")

/**
 * What the item schema cannot check across fields: a font item names its font and the
 * package its stylesheet is in, and only a font item has one; an axis build replaces a file the
 * item installs; an axis names items only for its own values.
 */
function itemProblems(item: ItemDocument): Problem[] {
  const problems: Problem[] = []
  if (item.type === "font" && item.font === undefined)
    problems.push({ pointer: "/font", message: "is required for a font item" })
  if (item.type !== "font" && item.font !== undefined)
    problems.push({
      pointer: "/font",
      message: `is only for a font item; this one is a ${item.type}`,
    })
  if (
    item.font !== undefined &&
    !(packageOf(item.font.import) in (item.dependencies ?? {}))
  )
    problems.push({
      pointer: "/font/import",
      message: `is in ${packageOf(item.font.import)}, which dependencies does not list`,
    })
  // An axis build replaces one of the item's files; one that replaces none would install nothing.
  const own = new Set(
    filesOf(item)
      .filter(([pointer]) => !pointer.startsWith("/flattened/axes/"))
      .map(([, file]) => `${file.type}:${file.path}`)
  )
  for (const [axis, values] of Object.entries(item.flattened?.axes ?? {}))
    for (const [value, files] of Object.entries(values))
      files.forEach((file, index) => {
        if (!own.has(`${file.type}:${file.path}`))
          problems.push({
            pointer: `/flattened/axes/${axis}/${value}/${index}`,
            message: `replaces ${file.type} ${file.path}, which the item does not install`,
          })
      })
  for (const [axis, { values, items }] of Object.entries(
    item.design?.axes ?? {}
  ))
    for (const value of Object.keys(items ?? {}))
      if (!values.includes(value))
        problems.push({
          pointer: `/design/axes/${axis}/items/${value}`,
          message: `names an item for ${value}, which is not one of the axis's values`,
        })
  return problems
}

/**
 * What the index schema cannot check: each default base, alone or in a list, and each base a
 * runtime is required for is one an entry lists.
 */
function indexProblems(index: Index): Problem[] {
  const problems: Problem[] = []
  const listed = (framework: string, base: string) =>
    index.items.some((entry) =>
      entry.frameworks?.[framework as Framework]?.includes(base)
    )
  for (const [framework, named] of Object.entries(index.defaultBase ?? {})) {
    // A name, or a list of them, each at its place in it.
    const single = typeof named === "string"
    for (const [at, base] of (single ? [named] : named).entries())
      if (!listed(framework, base))
        problems.push({
          pointer: `/defaultBase/${framework}${single ? "" : `/${at}`}`,
          message: `names ${base}, which no item has for ${framework}`,
        })
  }
  for (const [framework, bases] of Object.entries(index.requires ?? {}))
    for (const base of Object.keys(bases))
      if (!listed(framework, base))
        problems.push({
          pointer: `/requires/${framework}/${base}`,
          message: `is for ${base}, which no item has for ${framework}`,
        })
  return problems
}

/**
 * Each icon placeholder of the item's files the installer cannot resolve for some library,
 * at its file's content and line. A file keeps a placeholder named at run time when its item, or the
 * base it is in, depends on the placeholder's own item.
 */
function placeholderProblems(item: ItemDocument): Problem[] {
  const own = item.name === PLACEHOLDER_ITEM
  return filesOf(item).flatMap(([pointer, file]) => {
    const base = /^\/frameworks\/([^/]+)\/([^/]+)\//.exec(pointer)
    const keeps =
      own ||
      keepsPlaceholder([
        ...(item.registryDependencies ?? []),
        // A file's base is written out: a shared one has none of its own.
        ...((base &&
          (item.frameworks![base[1] as Framework]![base[2]!] as Base)
            .registryDependencies) ??
          []),
      ])
    return iconProblems(file.content, keeps).map(({ line, message }) => ({
      pointer: `${pointer}/content`,
      message: `line ${line}: ${message}`,
    }))
  })
}

/**
 * Each range a design system names for a package no icon library's icons come from, which no install
 * reads. Kept from the installer, whose release may know fewer libraries than the registry's.
 */
export const iconPackageProblems = (item: Pick<Item, "design">): Problem[] =>
  Object.keys(item.design?.iconPackages ?? {})
    .filter((name) => !ICON_PACKAGES.has(name))
    .map((name) => ({
      pointer: `/design/iconPackages/${escape(name)}`,
      message: `is no icon library's package: ${[...ICON_PACKAGES].sort().join(", ")} are`,
    }))

/** The schema's problems with a document, or where it finds none, what it cannot say. */
function problemsOf(
  kind: Kind,
  document: unknown,
  problems: Problem[],
  icons: boolean
): Problem[] {
  if (problems.length > 0) return problems
  if (kind === "index") return indexProblems(document as Index)
  if (kind === "lockfile") return []
  const item = document as ItemDocument
  return [
    ...shareProblems(item),
    ...itemProblems(item),
    ...fileProblems(item),
    ...(icons
      ? [...iconPackageProblems(item), ...placeholderProblems(item)]
      : []),
  ]
}

/**
 * The document's kind and its problems, in document order; none when it is valid. `icons: false`
 * leaves out what an item says of icons, which `ui build` reports by source.
 */
export function check(
  document: unknown,
  { icons = true }: { icons?: boolean } = {}
): { kind: Kind; problems: Problem[] } {
  const kind = kindOf(document)
  const problems = validate(document, SCHEMAS[kind])
  return { kind, problems: problemsOf(kind, document, problems, icons) }
}

/**
 * `check` for a document read to install from: without the fields this release does not know, which
 * `unknown` points at. What an item says of icons is not checked: the install stops on a
 * placeholder only for the project's icon library (`resolveIcons`).
 */
export function checkRead(document: unknown): {
  kind: Kind
  document: unknown
  unknown: string[]
  problems: Problem[]
} {
  const kind = kindOf(document)
  const read = readable(document, SCHEMAS[kind])
  return {
    kind,
    ...read,
    problems: problemsOf(kind, read.document, read.problems, false),
  }
}
