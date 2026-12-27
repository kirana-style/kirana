/**
 * `kirana-style ui build [registry.json] --out <dir>` (KRN-DX-034): a source registry built into
 * the documents `ui add` reads, `<out>/<name>.json` and `<out>/index.json`. Each source file names
 * where it is read from in place of its content (`{ "source": "src/ui/button.tsx", "type": "ui" }`,
 * or the path alone where a folder says its type). Its imports of the registry's files are written
 * as an installed project names them (`@/registry/<type>/<path>`), the packages it imports become
 * the item's dependencies at the registry's ranges, and the items holding what it imports its
 * registry dependencies. Nothing is written when an item or the index has a problem. Kirana UI
 * builds its registry with `buildRegistry`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import { check, hashOf, iconPackageProblems } from "./check.ts"
import { parseArgs } from "./command.ts"
import {
  PLACEHOLDER_ITEM,
  iconProblems,
  isPlaceholderImport,
  keepsPlaceholder,
} from "./icons.ts"
import { INSTALLED_FLAGS, INSTALLED_VALUES, runInstalled } from "./installed.ts"
import { LOCKFILE, readLockfile } from "./lockfile.ts"
import { aliasDirectory } from "./project.ts"
import type { ReadFile } from "./project.ts"
import { RegistryError } from "./read.ts"
import { ALIASED_TYPES } from "./schema.ts"
import { expanded, shareItem, shareProblems } from "./share.ts"
import { loadSettings } from "./settings.ts"
import type { Settings } from "./settings.ts"
import type {
  DefaultBases,
  FileType,
  Framework,
  Item,
  RegistryFile,
  Requires,
} from "./types.ts"

/** A file in the source: where it is read from, and where it installs. */
export type SourceFile =
  | string
  | {
      source: string
      type?: FileType
      path?: string
      target?: string
      /** `project`: the project's own file once written (`RegistryFile.owner`). */
      owner?: RegistryFile["owner"]
    }

type Packages = Record<string, string>

/** A framework's base in the source. */
export type SourceBase = {
  files: SourceFile[]
  dependencies?: Packages
  registryDependencies?: string[]
}

/**
 * An item in the source: the item schema's fields, files by their source. A base may be the key of
 * another beside it (D-145).
 */
export type SourceItem = Omit<
  Item,
  "$schema" | "styles" | "files" | "frameworks"
> & {
  styles?: SourceFile[]
  files?: SourceFile[]
  frameworks?: Partial<Record<Framework, Record<string, SourceBase | string>>>
}

/** An item of the source with each of its bases in full. */
type WholeItem = Omit<SourceItem, "frameworks"> & {
  frameworks?: Partial<Record<Framework, Record<string, SourceBase>>>
}

/** A source registry, `registry.json`. */
export type SourceRegistry = {
  $schema?: string
  name?: string
  homepage?: string
  /** The base each framework takes without `ui.base`, or its list of them, written to the index. */
  defaultBase?: DefaultBases
  /** The runtime each base needs, per framework, written to the index. */
  requires?: Requires
  items: SourceItem[]
}

/** A framework and one of its bases, where a package's range may differ. */
export type Combination = { framework: Framework; base: string }

/**
 * A package's range: for a framework and base when one is given, which may differ from another
 * base's, else the registry's. A callback that reads the name alone still serves.
 */
export type Versions = (
  name: string,
  combination?: Combination
) => string | undefined

export const ITEM_SCHEMA_URL = "https://kirana.style/schema/registry-item.json"
export const INDEX_SCHEMA_URL =
  "https://kirana.style/schema/registry-index.json"

/**
 * Packages a project has by being of its framework, or by having Kirana: never a dependency. Solid
 * 2's DOM runtime is Solid's own, as `react-dom` is React's.
 */
const PROVIDED = new Set([
  "react",
  "react-dom",
  "vue",
  "svelte",
  "solid-js",
  "@solidjs/web",
  "@angular/core",
  "kirana-style",
])

/** The folder that names a file's type, when the source does not: `src/ui/button.tsx` is `ui`. */
const FOLDERS: [string, FileType][] = [
  ["ui", "ui"],
  ["lib", "lib"],
  ["hooks", "hook"],
  ["components", "component"],
  ["blocks", "component"],
  ["pages", "page"],
]

/**
 * A module specifier after `from`, `import` or `import(`: each part matches what the next cannot, so
 * the pattern stays linear on any source (no run that can stretch over the next statement).
 */
const IMPORT =
  /\bfrom\s*(["'])([^"'\n]+)\1|\bimport\s*(?:\(\s*)?(["'])([^"'\n]+)\3/g

/**
 * The code without its comments: block comments (an unclosed one to the end), and line comments
 * that are not a URL's `://`. A scan, not a pattern: it is linear in the source, whatever it holds.
 */
export function withoutComments(code: string): string {
  let out = ""
  let at = 0
  // The next `/*` and the next `//` that is no URL's, each found again only once passed.
  let block = -1
  let line = -1
  const next = (from: number) => {
    if (block < from && block !== Infinity)
      block =
        code.indexOf("/*", from) === -1 ? Infinity : code.indexOf("/*", from)
    if (line < from && line !== Infinity) {
      let found = code.indexOf("//", from)
      while (found > 0 && code[found - 1] === ":")
        found = code.indexOf("//", found + 2)
      line = found === -1 ? Infinity : found
    }
  }
  for (next(0); block !== Infinity || line !== Infinity; next(at)) {
    const start = Math.min(block, line)
    out += code.slice(at, start)
    const end =
      start === block
        ? code.indexOf("*/", start + 2)
        : code.indexOf("\n", start + 2)
    at = end === -1 ? code.length : start === block ? end + 2 : end
  }
  return out + code.slice(at)
}

/** Every module a file's source imports; comments first, so one's apostrophe hides no statement. */
export function importsOf(code: string): string[] {
  return [...withoutComments(code).matchAll(IMPORT)].map(
    (match) => match[2] ?? match[4]!
  )
}

/** The npm package a specifier names: `@scope/name` or `name`. */
export const packageOf = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/")

/**
 * A source file's place: its type, its path under the type's alias, a `file`'s target, and whose it
 * is once installed.
 */
export function sourcePlace(file: SourceFile): {
  source: string
  type: FileType
  path: string
  target?: string
  owner?: RegistryFile["owner"]
} {
  const entry = typeof file === "string" ? { source: file } : file
  const source = entry.source.replaceAll("\\", "/").replace(/^\.\//, "")
  // The deepest folder that names a type (the given one, if any): `components/ui/x` is `ui`.
  const parts = source.split("/").slice(0, -1)
  let type = entry.type
  let at = -1
  for (const [folder, folderType] of FOLDERS) {
    const found = parts.lastIndexOf(folder)
    if (found > at && (entry.type === undefined || entry.type === folderType)) {
      at = found
      type = folderType
    }
  }
  if (type === undefined)
    throw new RegistryError(
      `${source}: no folder says its type (ui/, lib/, hooks/, components/, blocks/, pages/): give it a "type"`
    )
  const all = source.split("/")
  const place =
    entry.path ?? (at >= 0 ? all.slice(at + 1).join("/") : all.at(-1)!)
  return {
    source,
    type,
    path: place,
    ...(entry.target === undefined ? {} : { target: entry.target }),
    ...(entry.owner === undefined ? {} : { owner: entry.owner }),
  }
}

const SCRIPT = /\.(ts|tsx|js|jsx|mjs|mts)$/
const EXTENSION = /\.(ts|tsx|js|jsx|mjs|mts|vue|svelte|css|json)$/
const RESOLVE = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".vue",
  ".svelte",
  "/index.ts",
  "/index.tsx",
  "/index.js",
]

/** A place as an import names it: without a script's extension. */
const named = (place: string) => place.replace(SCRIPT, "")

type Located = {
  item: string
  type: FileType
  path: string
}

/** The registry built: each item, the index, and what stopped it. */
export type Built = {
  items: Item[]
  index: {
    $schema: string
    name?: string
    homepage?: string
    defaultBase?: DefaultBases
    requires?: Requires
    items: {
      name: string
      type: Item["type"]
      title?: string
      description?: string
      version: string
      frameworks?: Partial<Record<Framework, string[]>>
    }[]
  }
  problems: string[]
}

/**
 * Another registry's items installed where this one is written (D-141), as the folder's lockfile
 * records them: the item each installed file belongs to, by the file's path from the root, and the
 * folder each type's alias stands for, the deepest first.
 */
export type Installed = {
  items: ReadonlyMap<string, string>
  folders: readonly { type: FileType; alias: string; prefix: string }[]
}

/**
 * What `root`'s lockfile says is installed there, placed by the project's aliases (`ui.aliases`,
 * else shadcn/ui's); nothing where no item is installed. An alias no `tsconfig.json` path maps to
 * a folder places no file.
 */
export function installedFrom(
  root: string,
  aliases: Settings["aliases"],
  read?: ReadFile
): Installed | undefined {
  const locked = Object.entries(readLockfile(root).items)
  if (locked.length === 0) return undefined
  const folders = ALIASED_TYPES.flatMap((type) => {
    const alias = aliases[type]
    if (alias === undefined) return []
    try {
      const directory = path
        .relative(root, aliasDirectory(root, alias, read))
        .split(path.sep)
        .join("/")
      return [{ type, alias, prefix: directory === "" ? "" : `${directory}/` }]
    } catch {
      return []
    }
  })
  // Stable, so two types that share a folder keep the order the types are listed in.
  folders.sort((one, other) => other.prefix.length - one.prefix.length)
  return {
    items: new Map(
      locked.flatMap(([item, { files }]) =>
        Object.keys(files).map((file) => [file, item] as const)
      )
    ),
    folders,
  }
}

/**
 * The registry's items and index, from its source. `root` is where the sources are read from;
 * `versions` gives a package's range, asked with the framework and base for the packages a base
 * needs: the registry's `package.json` and its bases' by default, `versionsFrom`. `installed` is
 * what another registry installed there (`installedFrom`): an import of one of its files is
 * written as an import of the registry's own, and its item becomes a registry dependency by its
 * full name (`@kirana/button`).
 */
export function buildRegistry(
  source: SourceRegistry,
  root: string,
  versions: Versions = versionsFrom(root),
  installed?: Installed
): Built {
  const problems: string[] = []
  const written = source.items.map((item): WholeItem => {
    const wrong = shareProblems(item)
    if (wrong.length === 0) return expanded(item) as WholeItem
    for (const { pointer, message } of wrong)
      problems.push(`${item.name}: ${pointer} ${message}`)
    const { frameworks: _, flattened: __, ...rest } = item
    return rest
  })
  // Every source file's item and place, the item's own first.
  const located = new Map<string, Located[]>()
  /** The items holding each installed place (`lib/utils`), the first the one others import. */
  const holders = new Map<string, string[]>()
  type Group = { key: string; files: ReturnType<typeof sourcePlace>[] }
  const groupsOf = (item: WholeItem): Group[] => {
    const groups: Group[] = []
    const place = (key: string, files: SourceFile[] | undefined) => {
      if (files === undefined) return
      try {
        groups.push({ key, files: files.map(sourcePlace) })
      } catch (error) {
        problems.push(`${item.name}: ${(error as Error).message}`)
      }
    }
    place("styles", item.styles)
    place("files", item.files)
    for (const [framework, bases] of Object.entries(item.frameworks ?? {}))
      for (const [base, entry] of Object.entries(bases))
        place(`${framework}/${base}`, entry.files)
    return groups
  }
  const groups = new Map<WholeItem, Group[]>()
  for (const item of written) {
    if (item.name === "index")
      problems.push("index: an item cannot be named index")
    const found = groupsOf(item)
    groups.set(item, found)
    for (const { files } of found)
      for (const file of files) {
        located.set(file.source, [
          ...(located.get(file.source) ?? []),
          { item: item.name, type: file.type, path: file.path },
        ])
        const key = `${file.type}/${named(file.path)}`
        holders.set(key, [...(holders.get(key) ?? []), item.name])
      }
  }

  /** The registry file a relative import names, from the importing file. */
  const resolve = (from: string, specifier: string) => {
    const base = path.posix.join(path.posix.dirname(from), specifier)
    return RESOLVE.map((extension) => `${base}${extension}`).find((candidate) =>
      located.has(candidate)
    )
  }
  /** The file another registry installed at a path from the root, named with or without its extension. */
  const installedFile = (base: string) =>
    RESOLVE.map((extension) => `${base}${extension}`).find((candidate) =>
      installed?.items.has(candidate)
    )
  /** That file's item and its place in a project, where an alias reaches it. */
  const foreign = (base: string): Located | undefined => {
    const file = installedFile(base)
    const folder = installed?.folders.find(
      ({ prefix }) => file?.startsWith(prefix) === true
    )
    return folder === undefined
      ? undefined
      : {
          item: installed!.items.get(file!)!,
          type: folder.type,
          path: file!.slice(folder.prefix.length),
        }
  }
  /** The item of another registry that installed a place (`ui/kbd`), if one did. */
  const foreignItem = (place: string) => {
    const [type, ...rest] = place.split("/")
    const folder = installed?.folders.find((entry) => entry.type === type)
    const file = folder && installedFile(`${folder.prefix}${rest.join("/")}`)
    return file === undefined ? undefined : installed!.items.get(file)
  }

  const items = written.map((item): Item => {
    const dependencies: Packages = { ...item.dependencies }
    const registryDependencies = new Set(item.registryDependencies ?? [])
    /**
     * What a group of files gathers: its packages and items, the ranges its source declares, and
     * the base it is for. The files every base installs gather their packages unresolved
     * (`pending`, each with the first file that imports it): a range may differ between bases.
     */
    type Into = {
      packages: Packages
      items: Set<string>
      declared: Packages
      combination?: Combination
      pending: Map<string, string>
    }
    /** One file read, its imports written for an installed project, its dependencies gathered. */
    const build = (
      file: ReturnType<typeof sourcePlace>,
      into: Into
    ): RegistryFile | undefined => {
      const where = `${item.name}: ${file.source}`
      const absolute = path.resolve(root, file.source)
      if (!existsSync(absolute)) {
        problems.push(`${where}: not found`)
        return undefined
      }
      const own = located
        .get(file.source)!
        .find((place) => place.item === item.name)!
      const original = readFileSync(absolute, "utf8")
      // The placeholder's own imports, which the installer drops, need no item, here or in another
      // registry.
      const placeholderImports = (text: string) =>
        new Set(
          [
            ...text.matchAll(
              /^[ \t]*import\b[^;"'`]*?\bfrom\s*(["'])([^"'\n]+)\1/gm
            ),
          ].flatMap(([statement, , specifier]) =>
            isPlaceholderImport(statement) ? [specifier!] : []
          )
        )
      let placeholders = placeholderImports(original)
      const needs = (specifier: string, holder: string) =>
        !(placeholders.has(specifier) && keepsPlaceholder([holder]))
      let content = original.replace(
        /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']+)\2/g,
        (whole, lead: string, quote: string, specifier: string) => {
          const target = resolve(file.source, specifier)
          const places = target === undefined ? [] : located.get(target)!
          const place =
            places.find((entry) => entry.item === item.name) ??
            places[0] ??
            foreign(path.posix.join(path.posix.dirname(file.source), specifier))
          if (place === undefined) {
            problems.push(
              `${where}: imports ${specifier}, which is not a file of the registry`
            )
            return whole
          }
          if (place.item !== item.name && needs(specifier, place.item))
            into.items.add(place.item)
          // A folder's `index`, imported by the folder, keeps being imported by the folder.
          const imported = specifier.endsWith("index")
            ? named(place.path)
            : named(place.path).replace(/\/index$/, "")
          // A specifier that names its file's extension (`./Button.vue`) keeps it.
          const keep = EXTENSION.test(specifier) ? place.path : imported
          const beside =
            place.type === own.type &&
            path.posix.dirname(place.path) === path.posix.dirname(own.path)
          return `${lead}${quote}${beside ? `./${path.posix.basename(keep)}` : `@/registry/${place.type}/${keep}`}${quote}`
        }
      )
      // The project's own alias for a file another registry installed, as its files are imported.
      if (installed !== undefined)
        content = content.replace(
          /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'.][^"']*)\2/g,
          (whole, lead: string, quote: string, specifier: string) => {
            const folder = installed.folders.find(
              ({ alias, prefix }) =>
                specifier.startsWith(`${alias}/`) &&
                installedFile(
                  `${prefix}${specifier.slice(alias.length + 1)}`
                ) !== undefined
            )
            return folder === undefined
              ? whole
              : `${lead}${quote}@/registry/${folder.type}/${specifier.slice(folder.alias.length + 1)}${quote}`
          }
        )
      placeholders = placeholderImports(content)
      for (const specifier of importsOf(content)) {
        if (specifier.startsWith(".")) continue
        if (specifier.startsWith("@/registry/")) {
          const key = named(specifier.slice("@/registry/".length))
          const held = holders.get(key) ?? holders.get(`${key}/index`)
          const other = held === undefined ? foreignItem(key) : undefined
          if (other !== undefined) {
            if (needs(specifier, other)) into.items.add(other)
          } else if (held === undefined)
            problems.push(
              `${where}: imports ${specifier}, which no item provides`
            )
          else if (!held.includes(item.name) && needs(specifier, held[0]!))
            into.items.add(held[0]!)
          continue
        }
        if (specifier.startsWith("node:") || specifier.startsWith("@/"))
          continue
        const name = packageOf(specifier)
        if (PROVIDED.has(name) || name.startsWith("@kirana-style/")) continue
        const declared = into.declared[name]
        if (declared !== undefined) into.packages[name] = declared
        else if (into.combination === undefined) {
          if (!into.pending.has(name)) into.pending.set(name, where)
        } else {
          const range = versions(name, into.combination)
          if (range === undefined)
            problems.push(
              `${where}: imports ${name}, which has no version: name it in the item's dependencies`
            )
          else into.packages[name] = range
        }
      }
      content = content.replace(/\r\n/g, "\n")
      // Each placeholder the installer cannot resolve for some library, at its source's line.
      const keeps =
        item.name === PLACEHOLDER_ITEM ||
        keepsPlaceholder([...(item.registryDependencies ?? []), ...into.items])
      for (const { line, message } of iconProblems(content, keeps))
        problems.push(`${where}:${line}: ${message}`)
      return {
        path: file.path,
        type: file.type,
        ...(file.target === undefined ? {} : { target: file.target }),
        ...(file.owner === undefined ? {} : { owner: file.owner }),
        content,
        hash: hashOf(content),
      }
    }
    const shared: Into = {
      packages: dependencies,
      items: registryDependencies,
      declared: { ...item.dependencies },
      pending: new Map(),
    }
    const built: Partial<Pick<Item, "styles" | "files" | "frameworks">> = {}
    const bases: (Combination & { files: RegistryFile[]; own: Into })[] = []
    for (const group of groups.get(item)!) {
      if (group.key === "styles" || group.key === "files") {
        built[group.key] = group.files.flatMap(
          (file) => build(file, shared) ?? []
        )
        continue
      }
      const [framework, base] = group.key.split("/") as [Framework, string]
      const declared = item.frameworks![framework]![base]!
      const own: Into = {
        packages: { ...declared.dependencies },
        items: new Set(declared.registryDependencies ?? []),
        declared: { ...item.dependencies, ...declared.dependencies },
        combination: { framework, base },
        pending: new Map(),
      }
      const files = group.files.flatMap((file) => build(file, own) ?? [])
      for (const name of own.items)
        if (registryDependencies.has(name)) own.items.delete(name)
      own.items.delete(item.name)
      bases.push({ framework, base, files, own })
    }
    // A package the files every base installs import, at each base's range: the item's when
    // every base takes the same one (or the item has no base), else each base's own.
    for (const [name, where] of shared.pending) {
      const ranges =
        bases.length === 0
          ? [versions(name)]
          : bases.map(
              ({ own }) => own.declared[name] ?? versions(name, own.combination)
            )
      const lacking = (at: string) =>
        problems.push(
          `${where}: imports ${name}, which has no version${at}: name it in the item's dependencies`
        )
      if (ranges.every((range) => range === ranges[0])) {
        if (ranges[0] === undefined) lacking("")
        else dependencies[name] = ranges[0]
        continue
      }
      bases.forEach(({ framework, base, own }, at) => {
        if (ranges[at] === undefined) lacking(` for ${framework}/${base}`)
        else own.packages[name] = ranges[at]
      })
    }
    for (const { framework, base, files, own } of bases) {
      built.frameworks ??= {}
      built.frameworks[framework] ??= {}
      built.frameworks[framework]![base] = {
        files,
        ...(Object.keys(own.packages).length === 0
          ? {}
          : { dependencies: sorted(own.packages) }),
        ...(own.items.size === 0
          ? {}
          : { registryDependencies: [...own.items].sort() }),
      }
    }
    registryDependencies.delete(item.name)
    const {
      styles: _styles,
      files: _files,
      frameworks: _frameworks,
      ...fields
    } = item
    const document: Item = {
      $schema: ITEM_SCHEMA_URL,
      ...fields,
      ...(registryDependencies.size === 0
        ? {}
        : { registryDependencies: [...registryDependencies].sort() }),
      ...(Object.keys(dependencies).length === 0
        ? {}
        : { dependencies: sorted(dependencies) }),
      ...built,
    } as Item
    if (Object.keys(dependencies).length === 0) delete document.dependencies
    // Its placeholders are reported by source, above.
    for (const problem of [
      ...check(document, { icons: false }).problems,
      ...iconPackageProblems(document),
    ])
      problems.push(`${item.name}: ${problem.pointer} ${problem.message}`)
    return document
  })

  const index: Built["index"] = {
    $schema: INDEX_SCHEMA_URL,
    ...(source.name === undefined ? {} : { name: source.name }),
    ...(source.homepage === undefined ? {} : { homepage: source.homepage }),
    ...(source.defaultBase === undefined
      ? {}
      : { defaultBase: source.defaultBase }),
    ...(source.requires === undefined ? {} : { requires: source.requires }),
    items: items.map((item) => ({
      name: item.name,
      type: item.type,
      ...(item.title === undefined ? {} : { title: item.title }),
      ...(item.description === undefined
        ? {}
        : { description: item.description }),
      version: item.version,
      ...(item.frameworks === undefined
        ? {}
        : {
            frameworks: Object.fromEntries(
              Object.entries(item.frameworks).map(([framework, bases]) => [
                framework,
                Object.keys(bases!),
              ])
            ),
          }),
    })),
  }
  // The index, from items that are valid: its default bases and the bases it names runtimes
  // for.
  if (problems.length === 0)
    for (const problem of check(index).problems)
      problems.push(`index: ${problem.pointer} ${problem.message}`)
  return { items, index, problems }
}

const sorted = (packages: Packages): Packages =>
  Object.fromEntries(
    Object.entries(packages).sort(([a], [b]) => a.localeCompare(b))
  )

/** A workspace's catalogs: the default one (`catalog:`) and the named ones (`catalog:<name>`). */
type Catalogs = { catalog?: Packages; catalogs?: Record<string, Packages> }

/** The version of a package as `folder` has it installed or linked, in a `node_modules` at or above. */
function installedVersion(folder: string, name: string): string | undefined {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    const file = path.join(at, "node_modules", name, "package.json")
    if (existsSync(file))
      return (JSON.parse(readFileSync(file, "utf8")) as { version?: string })
        .version
    if (path.dirname(at) === at) return undefined
  }
}

/**
 * A `workspace:` range of `name` as a package manager writes it into what it publishes, since no
 * project outside the workspace can install one: `workspace:*` as the version of the package linked
 * in `folder`, `workspace:^` and `workspace:~` with that prefix, and a range after the protocol
 * (`workspace:^1.2.0`) as that range. Undefined where the package is not linked or has no version,
 * and for a path or another package's name, which no published range says.
 */
function publishedRange(
  range: string,
  name: string,
  folder: string
): string | undefined {
  const asked = range.slice("workspace:".length)
  if (/^[~^<>= ]*\d/.test(asked)) return asked
  if (!["*", "^", "~"].includes(asked)) return undefined
  const version = installedVersion(folder, name)
  return version && `${asked === "*" ? "" : asked}${version}`
}

/**
 * Each package's range as the registry's `package.json` declares it (its dependencies, then its
 * peer and dev dependencies); for a framework and base, as `bases/<framework>-<base>/package.json`
 * declares it when that names the package, which lets two bases of one framework take two majors of
 * it. A workspace's `catalog:` and `catalog:<name>` are read from the nearest `package.json`
 * above that has catalogs, and a `workspace:` range as `publishedRange` writes it.
 */
export function versionsFrom(root: string): Versions {
  const read = (file: string) =>
    existsSync(file)
      ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>)
      : undefined
  const declaredIn = (folder: string): Packages => {
    const manifest = read(path.join(folder, "package.json")) ?? {}
    return {
      ...(manifest.devDependencies as Packages | undefined),
      ...(manifest.peerDependencies as Packages | undefined),
      ...(manifest.dependencies as Packages | undefined),
    }
  }
  const declared = declaredIn(root)
  const bases = new Map<string, Packages>()
  const baseFolder = ({ framework, base }: Combination) =>
    path.join(root, "bases", `${framework}-${base}`)
  const baseOf = (combination: Combination) => {
    const folder = baseFolder(combination)
    if (!bases.has(folder)) bases.set(folder, declaredIn(folder))
    return bases.get(folder)!
  }
  let catalogs: Catalogs | undefined
  const catalogsOf = (): Catalogs => {
    if (catalogs !== undefined) return catalogs
    for (let at = path.resolve(root); ; at = path.dirname(at)) {
      const manifest = read(path.join(at, "package.json")) as
        | (Catalogs & { workspaces?: Catalogs })
        | undefined
      const found = [manifest?.workspaces, manifest].find(
        (entry) => entry?.catalog !== undefined || entry?.catalogs !== undefined
      )
      if (found !== undefined) return (catalogs = found)
      if (path.dirname(at) === at) return (catalogs = {})
    }
  }
  return (name, combination) => {
    const own = combination && baseOf(combination)[name]
    const range = own ?? declared[name]
    if (range?.startsWith("workspace:"))
      return publishedRange(
        range,
        name,
        own === undefined ? root : baseFolder(combination!)
      )
    if (range === undefined || !range.startsWith("catalog:")) return range
    const catalog = range.slice("catalog:".length)
    const found = catalogsOf()
    return (catalog === "" ? found.catalog : found.catalogs?.[catalog])?.[name]
  }
}

/**
 * `kirana-style ui build [registry.json] [--out <dir>]`: 0 when built, 1 on a problem, 2 on a
 * malformed command. With `--installed` (or `--item`, `--on`), each item is also checked as `ui add`
 * installs it (`checkInstalled`), and an error there is a problem.
 */
export async function runBuild(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void
): Promise<number> {
  const parsed = parseArgs(
    "build",
    args,
    ["--share", ...INSTALLED_FLAGS],
    ["--out", ...INSTALLED_VALUES]
  )
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  if (parsed.rest.length > 1) {
    write("kirana-style ui build takes one source registry\n")
    return 2
  }
  const file = path.resolve(cwd, parsed.rest[0] ?? "registry.json")
  const out = path.resolve(
    cwd,
    parsed.values.get("--out")?.at(-1) ?? "public/r"
  )
  let source: SourceRegistry
  try {
    source = JSON.parse(readFileSync(file, "utf8")) as SourceRegistry
  } catch (error) {
    write(`${path.relative(cwd, file) || file}: ${(error as Error).message}\n`)
    return 1
  }
  if (!Array.isArray(source.items)) {
    write(`${path.relative(cwd, file)}: lists no items\n`)
    return 1
  }
  const root = path.dirname(file)
  let others: Installed | undefined
  try {
    // Read only where something is installed, so a registry of its own needs no configuration.
    if (existsSync(path.join(root, LOCKFILE)))
      others = installedFrom(root, (await loadSettings(root)).aliases)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 1
  }
  const built = buildRegistry(source, root, versionsFrom(root), others)
  if (built.problems.length > 0) {
    for (const problem of built.problems) write(`${problem}\n`)
    write(`build: ${built.problems.length} problem(s), nothing written\n`)
    return 1
  }
  const installed = await runInstalled(
    parsed,
    built.items,
    { root, requires: built.index.requires },
    write
  )
  if (installed > 0) {
    write(`build: ${installed} error(s) as installed, nothing written\n`)
    return 1
  }
  mkdirSync(out, { recursive: true })
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
  for (const item of built.items)
    writeFileSync(
      path.join(out, `${item.name}.json`),
      json(parsed.flags.has("--share") ? shareItem(item) : item)
    )
  writeFileSync(path.join(out, "index.json"), json(built.index))
  write(
    `build: ${built.items.length} item(s) and the index in ${path.relative(cwd, out) || "."}\n`
  )
  return 0
}
