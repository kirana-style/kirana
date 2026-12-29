/**
 * `kirana-style ui add <item…>` (KRN-DX-028, D-108): each item and every item it needs, read and
 * checked (KRN-DX-026), placed under the project's alias for its type with its `@/registry/` imports
 * rewritten, its packages installed and recorded in the lockfile (KRN-DX-025). A font item's
 * stylesheet is imported in the app's entry. Nothing is written when a file the project has
 * would change, unless `--overwrite` replaces it or `--keep` leaves it (D-142); a file the project
 * only reformatted is kept as it is. An item the named ones need that is installed as its registry
 * has it now is left as it is. A file an item gives the project as its own (`owner: "project"`,
 * D-107) is written where the project has none and is the project's after: never read, replaced
 * or recorded.
 */
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import {
  commandLine,
  formatDiagnostics,
  main as kirana,
  parseDiagnostics,
} from "@kirana-style/compiler"
import type { Diagnostic } from "@kirana-style/compiler"
import { unchangedFiles } from "@kirana-style/compiler/installed-files"

import { hashOf } from "./check.ts"
import { againstInstalled, codeHash, sameCode } from "./code.ts"
import { parseArgs } from "./command.ts"
import type { Options, Run } from "./command.ts"
import { importFonts } from "./font.ts"
import {
  checkedNames,
  inlineNames,
  keepsPlaceholder,
  resolveIcons,
} from "./icons.ts"
import { fetchInlineIcons, fetchPackagedIcons } from "./inline-icons.ts"
import type { InlineIcon } from "./inline-icons.ts"
import { readLockfile, writeLockfile } from "./lockfile.ts"
import {
  aliasDirectory,
  documentSources,
  frameworkOf,
  generateCommand,
  onSolid2,
  readProject,
  formatterOf,
  FORMATTER_NAMES,
} from "./project.ts"
import type { Project, ReadFile } from "./project.ts"
import { parseReference, read, RegistryError, registryOf } from "./read.ts"
import {
  ALLOW_NEWER,
  installCommands,
  refusesNewer,
  releaseIn,
} from "./release.ts"
import { baseRefusal, defaultBaseOn, runtimeOf } from "./runtime.ts"
import { REFERENCE_PATTERN } from "./schema.ts"
import { loadSettings } from "./settings.ts"
import type { AliasedType, Settings } from "./settings.ts"
import type {
  Framework,
  Index,
  Item,
  Locked,
  Lockfile,
  Packages,
  RegistryFile,
} from "./types.ts"
import { workspaceLine, workspaceRootOf } from "./workspace.ts"

/** An item to install: where it came from, the markup chosen, and what it needs. */
export type Planned = {
  /** `@namespace/name`. */
  key: string
  template: string
  item: Item
  framework?: Framework
  base?: string
  /** The item's files and its base's, in the order they install. */
  files: RegistryFile[]
  packages: Packages
  /**
   * The flattened builds it installs, `style=vega` or several (`style=vega, baseColor=stone`), with
   * `base=aria` for the files built for the base alone; none when every file is as written.
   */
  design?: string
  /** The icons its files draw inline, read from their library's data (`readIcons`). */
  icons?: ReadonlyMap<string, InlineIcon>
  /**
   * Needed by a named item and installed as its registry has it now (D-142): none of its files is
   * placed, they only provide what the others import.
   */
  left?: true
  /**
   * Needed by a named item and installed otherwise than its registry has it now, so this run updates
   * it.
   */
  updated?: true
}

/** A file about to be written, and how it stands against the project's. */
export type Placed = {
  item: string
  file: RegistryFile
  /** Absolute; `relative` is from the project's root, with forward slashes. */
  destination: string
  relative: string
  content: string
  /**
   * `reformatted`: the project's file is `content` with other formatting, and is kept;
   * `differs`: it is other code; `untouched`: it is other code, but the project left it as the
   * lockfile says it was written, so it is replaced without `--overwrite`; `kept`: it is other
   * code and `--keep` leaves it, recorded as the registry's file the project then changed;
   * `owned`: the item gives it to the project as its own (`owner: "project"`) and the project has
   * one, which is left as it is without being read.
   */
  state:
    | "new"
    | "same"
    | "reformatted"
    | "differs"
    | "untouched"
    | "kept"
    | "owned"
  /** The project's file, when it is reformatted. */
  current?: string | undefined
  /** Packages its icons need (`lucide-react`). */
  packages: string[]
}

/** How each state is marked in a command's list of files. */
export const MARKS = {
  new: "+",
  same: "=",
  reformatted: "~",
  differs: "!",
  untouched: "+",
  kept: "~",
  owned: "~",
} as const

/** Whether a placed file is written, and not left as the project has it. */
export const isWritten = ({ state }: Placed): boolean =>
  state === "new" || state === "differs" || state === "untouched"

/** Whether a placed file is one its item gives the project as its own (D-107). */
export const isOwned = (file: Placed): boolean => file.file.owner === "project"

/**
 * A placed file's line in a command's list: its mark, its place, and what the mark does not say: of
 * a file that is the project's, and of an installed one written over.
 */
export const placedLine = (file: Placed): string => {
  const words =
    file.state === "kept"
      ? ": yours, kept"
      : file.state === "owned"
        ? ": yours, left as it is"
        : isOwned(file) && file.state === "new"
          ? ": yours from now on"
          : file.state === "untouched"
            ? ": updated"
            : ""
  return `  ${MARKS[file.state]} ${file.relative}${words}\n`
}

/**
 * The files `place` found other than the registry's that the project never changed: an
 * installed item's file whose text is what its lockfile entry says was written, or that code laid
 * out otherwise, is `untouched`, and is written as `update` writes the registry's change.
 * Only a file the project changed is `differs`, which stops the command without `--overwrite`.
 */
export function markUntouched(
  placed: readonly Placed[],
  lockfile: Lockfile
): void {
  for (const file of placed) {
    const was = lockfile.items[file.item]?.files[file.relative]
    if (
      file.state === "differs" &&
      was !== undefined &&
      againstInstalled(
        file.relative,
        readFileSync(file.destination, "utf8"),
        was
      ) !== "changed"
    )
      file.state = "untouched"
  }
}

/**
 * `--keep` (D-142): every file the project changed is kept as the project has it, and the rest is
 * written. A file `markUntouched` found as installed is not the project's change, so it is read first.
 */
export function keepChanged(placed: readonly Placed[]): void {
  for (const file of placed) if (file.state === "differs") file.state = "kept"
}

const IMPORT = /(["'])@\/registry\/([a-z]+)\/([^"']+)\1/g

/** The full reference of a dependency named in an item of `namespace`: a bare name is its registry's. */
const qualify = (dependency: string, namespace: string) =>
  dependency.startsWith("@") ? dependency : `${namespace}/${dependency}`

/**
 * The framework and base whose markup the project gets, or why it cannot get any: `base` (the
 * project's `ui.base`) when set, else the item's only base, else `fallback`, its registry's default
 * for the framework, when the item has it.
 */
export function chooseBase(
  key: string,
  item: Item,
  framework: Framework | undefined,
  base: string | undefined,
  fallback?: string
): { framework?: Framework; base?: string } {
  if (!item.frameworks) return {}
  const supported = Object.entries(item.frameworks)
    .map(([name, bases]) => `${name} (${Object.keys(bases!).join(", ")})`)
    .join(", ")
  if (framework === undefined)
    throw new RegistryError(
      `${key} has markup for ${supported}: set ui.framework in kirana.config`
    )
  const bases = item.frameworks[framework]
  if (!bases)
    throw new RegistryError(
      `${key} has no markup for ${framework}: it supports ${supported}`
    )
  const names = Object.keys(bases)
  if (base !== undefined && names.includes(base)) return { framework, base }
  if (base === undefined && names.length === 1)
    return { framework, base: names[0]! }
  if (base === undefined && fallback !== undefined && names.includes(fallback))
    return { framework, base: fallback }
  const lacking =
    fallback === undefined
      ? ""
      : `, and not ${fallback}, ${parseReference(key).namespace}'s default`
  throw new RegistryError(
    base === undefined
      ? `${key} has several ${framework} bases (${names.join(", ")})${lacking}: set ui.base in kirana.config`
      : `${key} has no ${framework} markup for the base ${base}: it has ${names.join(", ")}`
  )
}

/** Reads each registry's index once per command, by namespace. */
export function indexReader(
  settings: Settings,
  options: Options = {}
): (namespace: string) => Promise<Index> {
  const indexes = new Map<string, Promise<Index>>()
  return (namespace) => {
    let index = indexes.get(namespace)
    if (index === undefined) {
      index = read(`${namespace}/index`, settings, options).then(
        ({ document }) => document as Index
      )
      indexes.set(namespace, index)
    }
    return index
  }
}

/**
 * A registry's default base for a framework, from its index: the first of its defaults that runs on
 * the project's `runtime`, where its packages say which (`defaultBaseOn`). None when the index names
 * none or cannot be read, which leaves the choice to `ui.base`.
 */
export const defaultBase = (
  indexOf: (namespace: string) => Promise<Index>,
  namespace: string,
  framework: Framework,
  runtime?: string
): Promise<{ base: string; others: string[] } | undefined> =>
  indexOf(namespace).then(
    (index) => defaultBaseOn(index, framework, runtime),
    () => undefined
  )

/** One item as it installs: its files and its base's, and the packages they need. */
export function planItem(
  key: string,
  item: Item,
  settings: Settings,
  chosen: { framework?: Framework; base?: string },
  projectFramework?: Framework
): Planned {
  const entry =
    chosen.framework === undefined
      ? undefined
      : item.frameworks![chosen.framework]![chosen.base!]!
  // The registry's flattenings for the project's design and base, when it built them (D-110); with
  // `ui.allDesigns`, none: every design stays.
  const flattened = settings.allDesigns ? undefined : item.flattened
  const axis = flattened?.axis
  const value = axis === undefined ? undefined : settings.design[axis]
  const base = chosen.base ?? settings.base
  const framework = chosen.framework ?? projectFramework
  // A base's entry, the one written for the framework's markup on it first (`react/kirana`).
  const forProject = <T>(entries: Record<string, T> | undefined) => {
    const own = `${framework}/${base}`
    const taken = entries?.[own] ? own : base!
    return entries?.[taken] && { key: taken, files: entries[taken] }
  }
  const build =
    value === undefined || base === undefined
      ? undefined
      : // `builds` comes with `axis`.
        forProject(flattened!.builds![value])?.files
  // The files built for the base alone: beside the value's build when the item flattens
  // for an axis and has one, in place of `styles` when it flattens for none.
  const forBase =
    base === undefined || (axis !== undefined && build === undefined)
      ? undefined
      : forProject(flattened?.bases)
  const styles =
    build === undefined && forBase === undefined
      ? (item.styles ?? [])
      : [...(build ?? []), ...(forBase?.files ?? [])]
  // Each file that reads one other axis alone, as the registry built it for the project's value.
  const built = Object.entries(flattened?.axes ?? {}).flatMap(
    ([name, values]) => {
      const chosenValue = settings.design[name]
      const files = chosenValue === undefined ? undefined : values[chosenValue]
      return files === undefined ? [] : [{ name, value: chosenValue!, files }]
    }
  )
  const replaced = new Map(
    built.flatMap(({ files }) =>
      files.map((file) => [`${file.type}:${file.path}`, file] as const)
    )
  )
  const designs = [
    ...(build === undefined ? [] : [`${axis}=${value}`]),
    ...(forBase === undefined ? [] : [`base=${forBase.key}`]),
    ...built.map((flat) => `${flat.name}=${flat.value}`),
  ]
  // A file the item gives the project stays the project's in whichever build of it installs.
  const owned = new Set(
    [...(item.files ?? []), ...(item.styles ?? []), ...(entry?.files ?? [])]
      .filter((file) => file.owner !== undefined)
      .map((file) => `${file.type}:${file.path}`)
  )
  return {
    key,
    template: registryOf(parseReference(key).namespace, settings).template,
    item,
    ...chosen,
    files: [...(item.files ?? []), ...styles, ...(entry?.files ?? [])]
      .map((file) => replaced.get(`${file.type}:${file.path}`) ?? file)
      .map((file) =>
        file.owner === undefined && owned.has(`${file.type}:${file.path}`)
          ? { ...file, owner: "project" as const }
          : file
      ),
    packages: { ...item.dependencies, ...entry?.dependencies },
    ...(designs.length === 0 ? {} : { design: designs.join(", ") }),
  }
}

/**
 * The items to install, each after the items it needs, every item read once. A reference that is not
 * an item, or one whose markup the project cannot take, stops it. With the project's lockfile
 * (`installed`), an item only needed by the named ones is `left` when it is installed as its registry
 * has it now, and `updated` when it is installed otherwise.
 */
export async function plan(
  references: readonly string[],
  settings: Settings,
  project: Project,
  options: Options = {},
  installed?: Lockfile
): Promise<Planned[]> {
  const planned = await planFrom(
    references,
    settings,
    project,
    async (key) => {
      const found = await read(key, settings, options)
      if (found.kind === "index")
        throw new RegistryError(`${key} is an index, not an item`)
      return found.document as Item
    },
    indexReader(settings, options),
    installed
  )
  // An item left as it is draws nothing new.
  await readIcons(
    planned.filter((entry) => !entry.left),
    settings,
    project,
    options
  )
  return planned
}

/**
 * Whether the lockfile records the item as installing it now would: from the same registry, at its
 * version, for the same framework, base and design. The registry then has nothing new for it, so
 * whatever its files differ in is the project's own.
 */
const installedAs = (entry: Planned, locked: Locked): boolean =>
  locked.registry === entry.template &&
  locked.version === entry.item.version &&
  locked.framework === entry.framework &&
  locked.base === entry.base &&
  locked.design === entry.design

/**
 * `plan` with the items read by `readItem` (by key, `@namespace/name`) and the indexes by `indexOf`,
 * its icons not read: what the registry's installed check (`installed.ts`) plans from the items it
 * holds.
 */
export async function planFrom(
  references: readonly string[],
  settings: Settings,
  project: Project,
  readItem: (key: string) => Promise<Item>,
  indexOf: (namespace: string) => Promise<Index>,
  installed?: Lockfile
): Promise<Planned[]> {
  const framework = settings.framework ?? frameworkOf(project)
  const planned: Planned[] = []
  const visited = new Set<string>()
  // A named item is placed again whatever the lockfile says: asking for it is asking for its files.
  const named = new Set(
    references
      .filter((reference) => REFERENCE_PATTERN.test(reference))
      .map((reference) => {
        const { namespace, name } = parseReference(reference)
        return `${namespace}/${name}`
      })
  )
  const visit = async (reference: string) => {
    if (!REFERENCE_PATTERN.test(reference))
      throw new RegistryError(
        `${reference} is not an item: @namespace/name, or a name for @kirana's`
      )
    const { namespace, name } = parseReference(reference)
    const key = `${namespace}/${name}`
    if (visited.has(key)) return
    visited.add(key)
    const item = await readItem(key)
    // The registry's default, read only to choose among several bases: of a list, the first that
    // runs on the project's runtime.
    const fallback =
      settings.base === undefined &&
      framework !== undefined &&
      Object.keys(item.frameworks?.[framework] ?? {}).length > 1
        ? await defaultBase(
            indexOf,
            namespace,
            framework,
            runtimeOf(project.listed, framework)
          )
        : undefined
    const chosen = chooseBase(
      key,
      item,
      framework,
      settings.base,
      fallback?.base
    )
    const entry =
      chosen.framework === undefined
        ? undefined
        : item.frameworks![chosen.framework]![chosen.base!]!
    // A base on another runtime than the project's: the index is read only where the
    // project's packages say which runtime it is on, and one that cannot be read names none.
    const runtime =
      chosen.framework === undefined
        ? undefined
        : runtimeOf(project.listed, chosen.framework)
    if (runtime !== undefined) {
      const refused = await indexOf(namespace).then(
        (index) =>
          baseRefusal(
            index,
            namespace,
            chosen.framework!,
            chosen.base!,
            runtime,
            Object.keys(item.frameworks![chosen.framework!]!),
            // The base is the registry's first default where one was read, and none of them runs.
            fallback?.others
          ),
        () => undefined
      )
      if (refused)
        throw new RegistryError(
          `${key}: ${refused.message}: ${refused.fits.length > 0 ? `set ui.base to a base on ${runtime} (${refused.fits.join(", ")})` : `it has no ${chosen.framework} base on ${runtime}`}`
        )
    }
    for (const dependency of [
      ...(item.registryDependencies ?? []),
      ...(entry?.registryDependencies ?? []),
    ])
      await visit(qualify(dependency, namespace))
    const planning = planItem(key, item, settings, chosen, framework)
    const locked = named.has(key) ? undefined : installed?.items[key]
    planned.push(
      locked === undefined
        ? planning
        : installedAs(planning, locked)
          ? { ...planning, left: true }
          : { ...planning, updated: true }
    )
  }
  for (const reference of references) await visit(reference)
  return planned
}

/** Where `readIcons` reads icons from: the libraries' data over the network, by default. */
export type IconSources = {
  packaged: typeof fetchPackagedIcons
  inline: typeof fetchInlineIcons
}

const NETWORK: IconSources = {
  packaged: fetchPackagedIcons,
  inline: fetchInlineIcons,
}

/**
 * Reads the icons the planned files draw inline in the project's icon library, once each, and gives
 * every planned item the ones it draws. A name a package draws only when its exports have it
 * (`@lucide/angular`) is checked first, and drawn inline when the package lacks it.
 */
export async function readIcons(
  planned: readonly Planned[],
  settings: Settings,
  project: Project,
  options: Options = {},
  sources: IconSources = NETWORK
): Promise<void> {
  const framework = settings.framework ?? frameworkOf(project)
  const packaged = await sources.packaged(
    [
      ...new Set(
        planned.flatMap((entry) =>
          entry.files.flatMap((file) =>
            checkedNames(
              file.content,
              entry.framework ?? framework,
              settings.iconLibrary
            )
          )
        )
      ),
    ].sort(),
    options
  )
  const names = new Map<Planned, string[]>()
  for (const entry of planned)
    names.set(
      entry,
      entry.files.flatMap((file) =>
        inlineNames(
          file.content,
          entry.framework ?? framework,
          settings.iconLibrary,
          onSolid2(project),
          packaged
        )
      )
    )
  const icons = await sources.inline(
    settings.iconLibrary,
    [...new Set([...names.values()].flat())].sort(),
    options
  )
  for (const [entry, wanted] of names)
    if (wanted.length > 0)
      entry.icons = new Map(wanted.map((name) => [name, icons.get(name)!]))
}

/** The place a file names: `ui/button.tsx` as `ui/button`, an `index` by its folder too. */
export const placeOf = (type: string, file: string) =>
  `${type}/${file.replace(/\.[cm]?[jt]sx?$|\.vue$|\.svelte$/, "")}`

/**
 * Every file at its destination with its imports rewritten, and how it stands against what the
 * project has. An import of `@/registry/<type>/<path>` that no planned file provides, or of a type
 * without an alias, stops it.
 */
export function place(
  planned: readonly Planned[],
  settings: Settings,
  project: Project,
  readFile?: ReadFile,
  /** False to place one installed item again, whose dependencies are installed already. */
  provides = true
): Placed[] {
  const directories = new Map<string, string>()
  const directoryOf = (type: AliasedType, key: string) => {
    const alias = settings.aliases[type]
    if (alias === undefined)
      throw new RegistryError(
        `${key} installs a ${type} file: set ui.aliases.${type} in kirana.config`
      )
    let directory = directories.get(alias)
    if (directory === undefined) {
      directory = aliasDirectory(project.root, alias, readFile)
      directories.set(alias, directory)
    }
    return directory
  }
  const provided = new Set<string>()
  for (const { files } of planned)
    for (const file of files)
      if (file.type !== "file") {
        provided.add(placeOf(file.type, file.path))
        provided.add(placeOf(file.type, file.path).replace(/\/index$/, ""))
      }
  const placed: Placed[] = []
  const taken = new Map<string, string>()
  /** Where a file installs, which no two items share. */
  const claim = (file: RegistryFile, key: string) => {
    const destination =
      file.type === "file"
        ? path.resolve(project.root, file.target!)
        : path.join(directoryOf(file.type, key), file.path)
    const relative = path
      .relative(project.root, destination)
      .split(path.sep)
      .join("/")
    const owner = taken.get(destination)
    if (owner !== undefined)
      throw new RegistryError(`${key} and ${owner} both install ${relative}`)
    taken.set(destination, key)
    return { destination, relative }
  }
  const projectFramework = settings.framework ?? frameworkOf(project)
  for (const {
    key,
    item,
    files,
    framework,
    base,
    icons: inline,
    left,
  } of planned)
    for (const file of files) {
      // An item left as it is keeps its place and provides its files; nothing of it is compared.
      if (left) {
        claim(file, key)
        continue
      }
      const icons = resolveIcons(
        `${key}: ${file.path}`,
        file.content,
        framework ?? projectFramework,
        settings.iconLibrary,
        inline,
        onSolid2(project),
        // An item that depends on the placeholder's own item keeps it.
        keepsPlaceholder([
          ...(item.registryDependencies ?? []),
          ...((framework &&
            item.frameworks?.[framework]?.[base!]?.registryDependencies) ??
            []),
        ])
      )
      const content = icons.content.replace(
        IMPORT,
        (_, quote: string, type: string, rest: string) => {
          const alias = settings.aliases[type as AliasedType]
          if (type === "file" || alias === undefined)
            throw new RegistryError(
              `${key}: ${file.path} imports @/registry/${type}/${rest}, a type without an alias`
            )
          if (provides && !provided.has(placeOf(type, rest)))
            throw new RegistryError(
              `${key}: ${file.path} imports @/registry/${type}/${rest}, which no item being installed provides`
            )
          return `${quote}${alias}/${rest}${quote}`
        }
      )
      const { destination, relative } = claim(file, key)
      // The project's own, once it has one (`owner: "project"`): not read, whatever it holds, and
      // the packages the registry's text draws its icons from are not the project's to install.
      if (file.owner === "project" && existsSync(destination)) {
        placed.push({
          item: key,
          file,
          destination,
          relative,
          content,
          state: "owned",
          packages: [],
        })
        continue
      }
      const current = existsSync(destination)
        ? readFileSync(destination, "utf8")
        : undefined
      const state =
        current === undefined
          ? "new"
          : current === content
            ? "same"
            : sameCode(relative, current, content)
              ? "reformatted"
              : "differs"
      placed.push({
        item: key,
        file,
        destination,
        relative,
        content,
        state,
        ...(state === "reformatted" ? { current } : {}),
        packages: icons.packages,
      })
    }
  return placed
}

/** What an install takes for icons beside the packages its files draw from. */
export type Icons = {
  /** The ranges the design system names for icon packages (`iconRanges`). */
  ranges: Packages
  /** The design's library's packages, installed whether or not a file draws from them yet. */
  library?: readonly string[]
}

/** The range each icon package is installed at, as the design systems among `items` name it. */
export const iconRanges = (items: readonly Item[]): Packages =>
  Object.assign({}, ...items.map((item) => item.design?.iconPackages))

/**
 * The packages the items need that the project does not list: `name@range` for an item's, and for an
 * icon library's where `icons` has a range for it, else the name alone (its latest).
 */
export function missingPackages(
  planned: readonly Pick<Planned, "packages">[],
  project: Project,
  placed: readonly Pick<Placed, "packages">[],
  { ranges, library = [] }: Icons = { ranges: {} }
): string[] {
  const needed = new Map<string, string>()
  for (const name of [...library, ...placed.flatMap((file) => file.packages)])
    if (!(name in project.listed)) {
      const range = ranges[name]
      needed.set(name, range === undefined ? name : `${name}@${range}`)
    }
  for (const { packages } of planned)
    for (const [name, range] of Object.entries(packages))
      if (!(name in project.listed)) needed.set(name, `${name}@${range}`)
  return [...needed.values()].sort()
}

/** The app a workspace's package is installed from (D-129), else the project itself. */
export const appOf = (settings: Settings, project: Project): Project =>
  settings.app === undefined ? project : readProject(settings.app.root)

/**
 * `missingPackages`, the project's and the app's: in a workspace (D-129) a font item's packages are
 * the app's, which imports its stylesheet, so that an isolated linker (Bun's, pnpm's) resolves them
 * from there, and are missing when the app does not list them; every other item's are the
 * package's. The design's icon library is both's: the package's components draw from it, and so do
 * the pages of the app. Outside a workspace the app is the project, and all are its own.
 */
export function splitPackages(
  planned: readonly Pick<Planned, "item" | "packages">[],
  project: Project,
  placed: readonly Placed[],
  app: Project,
  icons?: Icons
): { own: string[]; app: string[] } {
  if (app.root === project.root)
    return { own: missingPackages(planned, project, placed, icons), app: [] }
  const font = (entry: Pick<Planned, "item">) => entry.item.font !== undefined
  return {
    own: missingPackages(
      planned.filter((entry) => !font(entry)),
      project,
      placed,
      icons
    ),
    app: missingPackages(planned.filter(font), app, [], icons),
  }
}

/** Install commands, each a program and its arguments: the project's, and the app's in a workspace. */
export type Commands = { own: string[][]; app: string[][] }

/**
 * The install commands of `splitPackages`' two lists, each with its project's package manager, Kirana's
 * packages at the release of both.
 */
export async function packageCommands(
  planned: readonly Pick<Planned, "item" | "packages">[],
  project: Project,
  placed: readonly Placed[],
  app: Project,
  icons: Icons
): Promise<Commands> {
  const packages = splitPackages(planned, project, placed, app, icons)
  const release = await releaseIn([project, app])
  return {
    own: installCommands(project.manager, release, packages.own),
    app: installCommands(app.manager, release, packages.app),
  }
}

/** A line for each command, the app's with `app: ` before it, as `init` reports them. */
export function writeCommands(
  commands: Commands,
  write: (text: string) => void
): void {
  for (const command of commands.own)
    write(`packages: ${commandLine(command)}\n`)
  for (const command of commands.app)
    write(`packages: app: ${commandLine(command)}\n`)
}

/** `installPackages` in the project with its commands, then in the app with the app's, if any. */
export function installBoth(
  commands: Commands,
  project: Project,
  app: Project,
  write: (text: string) => void,
  options: Options
): boolean {
  return (
    installPackages(commands.own, project, write, options) &&
    (commands.app.length === 0 ||
      installPackages(commands.app, app, write, options))
  )
}

/**
 * A word as cmd.exe passes it on unchanged, as cross-spawn writes one: quoted for the program's own
 * reading of its command line (a backslash doubled before a quote), then every character cmd reads
 * specially escaped with `^`. The quotes keep it whole through a `.cmd` shim's `%*` as well; what
 * no escape keeps whole there (`"`, `%`, `!`) an item cannot hold (`schema.ts`).
 */
export const cmdWord = (word: string): string => {
  // One pass, counting the backslashes met: a pattern for "backslashes, then a quote" tries every
  // run of them again from each of its backslashes, which a long run in a path makes slow.
  let quoted = ""
  let backslashes = 0
  for (const character of word) {
    if (character === "\\") {
      backslashes += 1
      continue
    }
    quoted +=
      character === '"'
        ? `${"\\".repeat(backslashes * 2 + 1)}"`
        : "\\".repeat(backslashes) + character
    backslashes = 0
  }
  // The ones that end the word stand before the closing quote, so they are doubled as well.
  return `"${quoted}${"\\".repeat(backslashes * 2)}"`.replace(
    /[()[\]%!^"`<>&|;, *?]/g,
    "^$&"
  )
}

/**
 * Runs a program with its arguments, its output shown; a signal or a program that cannot start
 * counts as a failure. No shell reads the arguments, which hold names and paths from a registry.
 * On Windows the package managers are `.cmd` shims, which Node starts only through cmd.exe
 * (CVE-2024-27980): there each argument is escaped for it (`cmdWord`).
 */
export function runProgram(
  command: readonly string[],
  cwd: string,
  platform: NodeJS.Platform = process.platform,
  spawn: typeof spawnSync = spawnSync
): number {
  const [program, ...args] = command as [string, ...string[]]
  const result =
    platform === "win32"
      ? spawn([program, ...args.map(cmdWord)].join(" "), {
          cwd,
          shell: true,
          stdio: "inherit",
        })
      : spawn(program, args, { cwd, stdio: "inherit" })
  if (result.error)
    process.stderr.write(`${program}: ${result.error.message}\n`)
  return result.status ?? 1
}

/** How the commands run package managers: the tests' `run`, else `runProgram`. */
export const runOf = (options: Options): Run => options.run ?? runProgram

/** What `add` says a file the project changed can become, in its refusal. */
const WAYS_OUT = "--overwrite replaces them, --keep leaves them as they are"

/**
 * `add <item…>`: plans, refuses or writes, installs packages, records the lockfile. Exit 1 when an
 * item cannot be read or installed or is built for a later Kirana, 2 without an item, for an unknown option, for `--keep` with
 * `--overwrite`, or with settings it cannot use.
 */
export async function runAdd(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("add", args, [
    "--dry-run",
    "--overwrite",
    "--keep",
    ALLOW_NEWER,
    "--no-check",
    "--no-format",
  ])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  if (parsed.rest.length === 0) {
    write("kirana-style ui add needs at least one item\n")
    return 2
  }
  if (parsed.flags.has("--keep") && parsed.flags.has("--overwrite")) {
    write(
      "kirana-style ui add: --keep and --overwrite both decide a file the project changed: pass one\n"
    )
    return 2
  }
  let settings: Settings
  try {
    settings = await loadSettings(cwd, options.load)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 2
  }
  const project = readProject(settings.root)
  let planned: Planned[]
  let placed: Placed[]
  let lockfile: Lockfile
  try {
    lockfile = readLockfile(project.root)
    planned = await plan(parsed.rest, settings, project, options, lockfile)
    placed = place(planned, settings, project)
    markUntouched(placed, lockfile)
    if (parsed.flags.has("--keep")) keepChanged(placed)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 1
  }
  const left = planned.filter((entry) => entry.left)
  // What this run installs: the lines, the packages, the fonts and the lockfile are these items'.
  const added = planned.filter((entry) => !entry.left)
  const updated = added.filter((entry) => entry.updated)
  /** An item's version, after the one it is installed at when that is another. */
  const versions = ({ key, item }: Planned) => {
    const was = lockfile.items[key]?.version ?? item.version
    return was === item.version ? was : `${was} → ${item.version}`
  }
  if (settings.app) write(workspaceLine(settings, cwd))
  if (left.length > 0)
    write(
      `installed as the registry has them, left as they are: ${left.map((entry) => entry.key).join(", ")}\n`
    )
  if (updated.length > 0)
    write(
      `installed, not as the registry has them now, updated: ${updated.map((entry) => entry.key).join(", ")}\n`
    )
  for (const entry of added) {
    const { key, framework, base } = entry
    write(
      `${key} ${versions(entry)}${framework ? ` · ${framework}/${base}` : ""}\n`
    )
    for (const file of placed.filter(({ item }) => item === key))
      write(placedLine(file))
  }
  // A font is imported where Kirana's stylesheet is, and its package installed there: in a
  // workspace, in the app (D-129).
  const app = appOf(settings, project)
  // A file the app lacks reads as none: an Angular CLI app is told apart by its angular.json.
  const fonts = importFonts(
    added,
    scriptsOf(app.root),
    (file) => {
      const absolute = path.join(app.root, file)
      return existsSync(absolute) ? readFileSync(absolute, "utf8") : undefined
    },
    app.root
  )
  for (const line of fonts.report) write(`font: ${line}\n`)
  for (const line of fonts.manual) write(`by hand: ${line}\n`)
  // An item left as it is still says what the icons it drew before are installed at.
  const commands = await packageCommands(added, project, placed, app, {
    ranges: iconRanges(planned.map((entry) => entry.item)),
  })
  writeCommands(commands, write)
  if (
    await refusesNewer(
      added,
      placed.filter(isWritten),
      parsed.flags,
      [project, app],
      cwd,
      write
    )
  )
    return 1
  if (refuses(placed, parsed.flags.has("--overwrite"), write, WAYS_OUT))
    return 1
  sayKept(placed, write)
  if (parsed.flags.has("--dry-run")) {
    if (updated.length > 0)
      write(
        `to update what is installed first, on its own: kirana-style ui update ${updated.map((entry) => entry.key).join(" ")}\n`
      )
    write("dry run: nothing written\n")
    return 0
  }
  writePlaced(placed)
  writeEdits(app.root, fonts.edits)
  if (!installBoth(commands, project, app, write, options)) return 1
  if (!parsed.flags.has("--no-format"))
    formatWritten(
      placed,
      [{ root: app.root, files: fonts.edits.keys() }],
      [project, app],
      write,
      options
    )
  record(lockfile, added, placed)
  writeLockfile(project.root, lockfile)
  write(`kirana-style.lock.json: ${added.length} item(s) recorded\n`)
  if (parsed.flags.has("--no-check")) return 0
  return (await checkWritten(
    placed,
    project.root,
    write,
    designSystemsOf(added),
    // A design system left as it is has its files where the lockfile says.
    designSystemsOf(left).flatMap((key) =>
      Object.keys(lockfile.items[key]!.files)
    )
  ))
    ? 0
    : 1
}

/** Script files Kirana checks: the markup and style modules, not a stylesheet. */
export const SCRIPT = /\.(?:[cm]?[jt]sx?|vue|svelte)$/

/**
 * `kirana-style check` on the scripts just written, from the project's root, as the project's own
 * build will compile them; false, said, when it reports an error. `--no-check` skips it.
 *
 * A design system's relation is read by the items installed after it, so a project that has only
 * the design system reads none of them yet: `relation-unused` on a relation declared in one of the
 * `designSystems`' files is left out, as it is in `leftFiles`, the files of a design system installed
 * before and left as it is.
 *
 * A relation is anchored in one file and read in another, and a write may leave one of the two as
 * it was: a check of the written files alone sees half of it. When that check reports a relation as
 * unread or unanchored, `kirana-style check` on the project judges it, and only what it reports
 * too is kept ({@link judgedByProject}).
 *
 * Errors and warnings are printed in full; infos, notes to a file's author, are counted with the
 * command that shows them, and only in the project's own files: one in a file just written from an
 * item, or installed before and at most reformatted since, is for the item's author, who checked it
 * before publishing, and `kirana-style check` does not print it either. A file `--keep` kept is the
 * project's own, as is one an item gives the project (`owner: "project"`), from the run that
 * writes it.
 */
export async function checkWritten(
  placed: readonly Placed[],
  root: string,
  write: (text: string) => void,
  designSystems: readonly string[] = [],
  leftFiles: readonly string[] = []
): Promise<boolean> {
  const scripts = placed
    .filter((file) => SCRIPT.test(file.relative))
    .map((file) => file.relative)
  if (scripts.length === 0) return true
  write(`check: kirana-style check on ${scripts.length} file(s)\n`)
  let output = ""
  // A name that starts with `-` goes as `./-…`, after `--`: a path to the command and to the engine.
  await kirana(
    ["check", "--format", "json", "--", ...scripts.map(pathArgument)],
    root,
    (text) => (output += text)
  )
  // `check --format json` answers with the array even when the configuration fails to validate or
  // to load: the configuration is to blame then, not the files written.
  const diagnostics: Diagnostic[] = parseDiagnostics(output)
  const config = diagnostics.filter(({ name }) => name === "invalid-config")
  if (config.length > 0) {
    for (const report of formatDiagnostics(config)) write(`\n${report}\n`)
    write("\nkirana-style check could not run on what was written (above)\n")
    return false
  }
  const quiet = new Set([
    ...placed
      .filter((file) => designSystems.includes(file.item))
      .map((file) => file.relative),
    ...leftFiles,
  ])
  const shown = await judgedByProject(
    diagnostics.filter(
      (diagnostic) =>
        !(diagnostic.name === "relation-unused" && quiet.has(diagnostic.file))
    ),
    root,
    write
  )
  const written = new Set(
    placed
      .filter((file) => file.state !== "kept" && !isOwned(file))
      .map((file) => file.relative)
  )
  const noted = shown.filter(
    ({ severity, file }) => severity === "info" && !written.has(file)
  )
  const installed = await unchangedFiles(
    root,
    (file) => noted.some((info) => info.file === file),
    async () => againstInstalled
  )
  const infos = noted.filter(({ file }) => !installed.includes(file))
  const reported = shown.filter((diagnostic) => diagnostic.severity !== "info")
  // A diagnostic with a span points into a file the check just read; one without names its file.
  const spanned = new Set(
    reported
      .filter(({ span }) => span.start > 0 || span.end > 0)
      .map(({ file }) => file)
  )
  const source = (file: string) =>
    spanned.has(file) ? readFileSync(path.join(root, file), "utf8") : undefined
  for (const report of formatDiagnostics(reported, source))
    write(`\n${report}\n`)
  if (reported.length) write("\n")
  if (infos.length) {
    const files = [...new Set(infos.map(({ file }) => file))].join(" ")
    write(
      `${infos.length} info(s) not shown; kirana-style check ${files} shows them\n`
    )
  }
  const count = (severity: Diagnostic["severity"]) =>
    reported.filter((diagnostic) => diagnostic.severity === severity).length
  const errors = count("error")
  const warnings = count("warning")
  // As `kirana-style check` sums it up: its warnings only when there are some.
  write(
    `${reported.length + infos.length} diagnostic(s), ${errors} error(s)${warnings > 0 ? `, ${warnings} warning(s)` : ""}\n`
  )
  if (errors === 0) return true
  write("kirana-style check found errors in what was written (above)\n")
  return false
}

/**
 * The diagnostics a check of some files raises from what it did not read: a relation it saw
 * anchored and not read, or read and not anchored, may be read or anchored in a file it was not
 * given (D-090).
 */
const RELATIONS = new Set(["relation-unused", "relation-without-anchor"])

/**
 * `diagnostics` of the written files without the {@link RELATIONS} ones that `kirana-style check`
 * on the whole project, run from `root`, does not report. The project is checked only when there is
 * one to judge; one it reports too, an error or a warning, stays.
 */
async function judgedByProject(
  diagnostics: Diagnostic[],
  root: string,
  write: (text: string) => void
): Promise<Diagnostic[]> {
  if (!diagnostics.some(({ name }) => RELATIONS.has(name))) return diagnostics
  write(
    "check: a relation may be anchored or read in a file not written: kirana-style check on the project\n"
  )
  let output = ""
  await kirana(
    ["check", "--format", "json", "."],
    root,
    (text) => (output += text)
  )
  const key = ({ code, file, span, message }: Diagnostic) =>
    JSON.stringify([code, file, span.start, span.end, message])
  const project = new Set(parseDiagnostics(output).map(key))
  return diagnostics.filter(
    (diagnostic) =>
      !RELATIONS.has(diagnostic.name) || project.has(key(diagnostic))
  )
}

/** The design-system items among those planned, by key. */
export const designSystemsOf = (planned: readonly Planned[]): string[] =>
  planned
    .filter((entry) => entry.item.type === "design-system")
    .map((entry) => entry.key)

/**
 * The project's scripts and its Astro, Svelte and Vue components, relative to its root, with
 * forward slashes: where the stylesheet's entry and the root document are looked for.
 */
export const scriptsOf = (root: string): string[] =>
  documentSources(root).map((file) =>
    path.relative(root, file).split(path.sep).join("/")
  )

/** Writes edited texts, by file relative to `root`. */
export function writeEdits(
  root: string,
  edits: ReadonlyMap<string, string>
): void {
  for (const [file, text] of edits) writeFileSync(path.join(root, file), text)
}

/**
 * A relative path as a program's argument: one that starts with `-` (TanStack Router's
 * `-components`) as `./-…`, which no program reads as an option.
 */
export const pathArgument = (file: string): string =>
  file.startsWith("-") ? `./${file}` : file

/**
 * The most files one formatter command takes, and the most characters their paths have together, so
 * a long list stays under Windows' command length (8,191 in cmd.exe, which `cmdWord` escapes for).
 */
const FILES_PER_COMMAND = 50
const PATHS_PER_COMMAND = 4000

/** The files as one formatter command after another takes them. */
function commandFiles(files: readonly string[]): string[][] {
  const batches: string[][] = []
  let length = 0
  for (const file of files) {
    const last = batches.at(-1)
    length += file.length
    if (
      last === undefined ||
      last.length === FILES_PER_COMMAND ||
      length > PATHS_PER_COMMAND
    ) {
      batches.push([file])
      length = file.length
    } else last.push(file)
  }
  return batches
}

/**
 * Where a formatter is looked for, first found first: the project and the app (the same project
 * outside a workspace's package), then the root of the workspace the app is in, where a monorepo
 * lists Vite+, Biome or Prettier and its `format` script. Each is named for the line that
 * says none was found.
 */
function formatterProjects(
  projects: readonly Project[]
): { project: Project; whose: string }[] {
  const found: { project: Project; whose: string }[] = []
  const add = (project: Project, whose: string) => {
    if (!found.some((each) => each.project.root === project.root))
      found.push({ project, whose })
  }
  projects.forEach((project, index) =>
    add(project, index === 0 ? "the project's" : "the app's")
  )
  // Beside its app, the project is the workspace's package the items install into (D-129).
  if (found.length > 1) found[0]!.whose = "the package's"
  const top = workspaceRootOf(projects.at(-1)!.root)
  if (top !== undefined) add(readProject(top), "the workspace's")
  return found
}

/**
 * Lays out what `init` or `add` wrote as the project's formatter does (D-108 amended): the
 * files written and those `edited` (each relative to its root), by the first of `projects`, or of
 * the workspace's root above them, that names a formatter, from its root. A file outside that root
 * (the package's, beside the app that lists the formatter) is given by its absolute path: Vite+ and
 * Oxfmt refuse one with `..`. A file the formatter only re-laid out is recorded as the project has
 * it (`current`), as is one the project reformatted. A formatter that fails leaves the files as
 * written, said; one that cannot run yet is named for the project to run; none found is said too.
 */
export function formatWritten(
  placed: readonly Placed[],
  edited: readonly { root: string; files: Iterable<string> }[],
  projects: readonly Project[],
  write: (text: string) => void,
  options: Options
): void {
  const written = placed.filter(isWritten)
  const files = written.map((file) => file.destination)
  for (const { root, files: changed } of edited)
    for (const file of changed) files.push(path.join(root, file))
  if (files.length === 0) return
  const looked = formatterProjects(projects)
  const project = looked.find(
    (each) => formatterOf(each.project) !== undefined
  )?.project
  if (project === undefined) {
    const whose = looked.map((each) => each.whose)
    const formatters = FORMATTER_NAMES.join(", ")
    write(
      `format: ${
        whose.length === 1
          ? `${whose[0]} package.json lists no formatter (${formatters}) and no format script`
          : `neither ${whose.slice(0, -1).join(", ")} nor ${whose.at(-1)} package.json lists a formatter (${formatters}) or a format script`
      }: the files stay as they were written\n`
    )
    return
  }
  const { command, files: takesFiles, installed } = formatterOf(project)!
  if (!installed) {
    write(
      `format: ${commandLine(command)} lays out what was written as the project's formatter does; ui add keeps a file that differs only in formatting\n`
    )
    return
  }
  const line = commandLine(command)
  write(`format: ${line}${takesFiles ? ` on ${files.length} file(s)` : ""}\n`)
  const run = runOf(options)
  const given = files.map((file) => {
    const relative = path.relative(project.root, file)
    const outside = relative.startsWith(`..${path.sep}`)
    return pathArgument((outside ? file : relative).split(path.sep).join("/"))
  })
  const batches = takesFiles
    ? commandFiles(given).map((batch) => [...command, ...batch])
    : [command]
  if (!batches.every((batch) => run(batch, project.root) === 0))
    write(`format: ${line} failed: the files stay as they were written\n`)
  for (const file of written) {
    const now = readFileSync(file.destination, "utf8")
    if (now !== file.content && sameCode(file.relative, file.content, now))
      file.current = now
  }
}

/** Says how many files the project only reformatted, which are kept. */
export function sayReformatted(
  placed: readonly Placed[],
  write: (text: string) => void
): void {
  const reformatted = placed.filter((file) => file.state === "reformatted")
  if (reformatted.length > 0)
    write(
      `${reformatted.length} file(s) differ only in formatting (~): kept as the project has them\n`
    )
}

/**
 * Says which files the project only reformatted, which are kept, and which it changed, which stop
 * the command (true) unless `overwrite`; `waysOut` is what the command offers for them.
 */
export function refuses(
  placed: readonly Placed[],
  overwrite: boolean,
  write: (text: string) => void,
  waysOut = "--overwrite replaces them"
): boolean {
  sayReformatted(placed, write)
  const conflicts = placed.filter((file) => file.state === "differs")
  if (conflicts.length === 0 || overwrite) return false
  write(
    `${conflicts.length} file(s) the project has would change beyond formatting (!): nothing written; ${waysOut}\n`
  )
  return true
}

/** Says how many files `--keep` kept, and the command that shows them against the registry's. */
export function sayKept(
  placed: readonly Placed[],
  write: (text: string) => void
): void {
  const kept = placed.filter((file) => file.state === "kept")
  if (kept.length > 0)
    write(
      `${kept.length} file(s) the project changed (~) are kept: kirana-style ui diff shows them against the registry's\n`
    )
}

/**
 * Writes every file that is new or differs; one the project only reformatted, or changed and
 * `--keep` kept, or was given as its own, stays as the project has it.
 */
export function writePlaced(placed: readonly Placed[]): void {
  for (const file of placed)
    if (isWritten(file)) {
      mkdirSync(path.dirname(file.destination), { recursive: true })
      writeFileSync(file.destination, file.content)
    }
}

/**
 * Runs each install command, then the framework's generator where the tsconfig it writes is
 * missing; false, said, when one fails, since the lockfile is then not written.
 */
export function installPackages(
  commands: readonly (readonly string[])[],
  project: Project,
  write: (text: string) => void,
  options: Options
): boolean {
  const run = runOf(options)
  const ran = (command: readonly string[]) => {
    if (run(command, project.root) === 0) return true
    write(
      `${commandLine(command)} failed: the files are written, the lockfile is not\n`
    )
    return false
  }
  if (!commands.every(ran)) return false
  // Once the packages are in, which may have removed the tsconfig the generator writes.
  const generate = generateCommand(project.root, project.manager)
  if (generate === undefined) return true
  write(`packages: ${commandLine(generate)}\n`)
  return ran(generate)
}

/**
 * A placed file as the lockfile records it: the registry's hash (`source`), the project's file's
 * (`written`: what was written, or the project's own text where it only reformatted it), and its
 * code's (`code`, for a kind of file that has a form). A file `--keep` kept is recorded as what
 * installing it would have written, so the project's text reads as its change to it (D-142).
 */
export function lockedFile(file: Placed): Locked["files"][string] {
  const code = codeHash(file.relative, file.content)
  return {
    source: file.file.hash,
    written: hashOf(file.current ?? file.content),
    ...(code === undefined ? {} : { code }),
  }
}

/**
 * Each planned item in the lockfile, with the hashes of every file it wrote. A file the item gives
 * the project as its own is not recorded, written now or there before: it is the project's.
 */
export function record(
  lockfile: Lockfile,
  planned: readonly Planned[],
  placed: readonly Placed[]
): void {
  for (const { key, template, item, framework, base, design } of planned) {
    const files: Locked["files"] = {}
    for (const file of placed.filter((entry) => entry.item === key))
      if (!isOwned(file)) files[file.relative] = lockedFile(file)
    lockfile.items[key] = {
      registry: template,
      version: item.version,
      ...(framework === undefined ? {} : { framework, base }),
      ...(design === undefined ? {} : { design }),
      files,
    }
  }
}
