/**
 * Installed items against their registries (KRN-DX-025, KRN-DX-030): each item read again and
 * placed as installing it now would write it, and each file compared by the lockfile's two hashes,
 * the registry's content (`source`) and what was written (`written`), so a registry's change is told
 * from the project's own edit, and by its code's (`code`), so a file the project only reformatted is
 * told from one it changed. `ui outdated`, `ui diff`, `ui update` and `ui remove` read it. A file an
 * item gives the project as its own (`owner: "project"`) is no installed file: it is kept apart
 * (`owned`), neither compared nor counted.
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { diffChange, findConfigFile } from "@kirana-style/compiler"

import {
  appOf,
  isOwned,
  place,
  planItem,
  readIcons,
  splitPackages,
} from "./add.ts"
import type { Placed, Planned } from "./add.ts"
import { hashOf } from "./check.ts"
import { againstInstalled, hasCode } from "./code.ts"
import { failureLine, parseArgs } from "./command.ts"
import type { Failure, Options } from "./command.ts"
import { LOCKFILE, readLockfile } from "./lockfile.ts"
import { frameworkOf, readProject } from "./project.ts"
import type { Project } from "./project.ts"
import { parseReference, read, RegistryError } from "./read.ts"
import {
  loadSettings,
  projectsBelow,
  SettingsError,
  severalBelow,
} from "./settings.ts"
import type { Settings } from "./settings.ts"
import type { Framework, Item, Locked, Lockfile } from "./types.ts"

/** One installed file: whether the registry and the project changed it since it was installed. */
export type FileStatus = {
  relative: string
  /** `added`: the registry has it now, the install did not write it; `removed`: the other way. */
  registry: "same" | "changed" | "added" | "removed"
  /**
   * `reformatted`: the project's formatter rewrote it, its code as installed; `missing`:
   * the project no longer has it.
   */
  project: "same" | "reformatted" | "changed" | "missing"
  /** What installing the item now would write; none for a file the registry removed. */
  next?: Placed
  /** The project's file, when it has one. */
  current?: string
  /**
   * Installing it now would write it differently from what was written, the registry's content
   * aside: another icon library, alias or design.
   */
  restyled?: boolean
}

/** One installed item: its version then and now, and its files. */
export type ItemStatus = {
  key: string
  locked: Locked
  item: Item
  /** The item as installing it now would place it: its framework, base and flattened build. */
  planned: Planned
  files: FileStatus[]
  /**
   * The files it gives the project as its own, as placed now: `new` where the project has none,
   * which placing the item again writes, else `owned`.
   */
  owned: Placed[]
}

/** The framework and base an installed item is placed for: by default the ones it was installed with. */
export type Choose = (
  key: string,
  item: Item,
  locked: Locked
) => { framework?: Framework; base?: string }

const asInstalled: Choose = (_, __, locked) =>
  locked.framework === undefined
    ? {}
    : { framework: locked.framework, base: locked.base! }

/** Whether an item is behind its registry: a new version, or a file the registry changed. */
export const isOutdated = (status: ItemStatus) =>
  status.item.version !== status.locked.version ||
  status.files.some((file) => file.registry !== "same")

/** The items an item needs, by key: its own and its installed base's. */
export function neededItems(key: string, item: Item, locked: Locked): string[] {
  const { namespace } = parseReference(key)
  const base =
    locked.framework === undefined
      ? undefined
      : item.frameworks?.[locked.framework]?.[locked.base!]
  return [
    ...(item.registryDependencies ?? []),
    ...(base?.registryDependencies ?? []),
  ].map((dependency) =>
    dependency.startsWith("@") ? dependency : `${namespace}/${dependency}`
  )
}

/**
 * Whether an item's new version changes nothing in this project: its files here are as the registry
 * has them, and the packages and the items it needs are here already. An item is one document for
 * every framework and base and has one version, so a change to another framework's markup moves the
 * version of every project's copy. Such an item is up to date; `update` records its version. A file
 * the new version gives the project is a change here where the project lacks it, or where the
 * lockfile still records it as installed.
 */
export const sameHere = (
  status: ItemStatus,
  lockfile: Lockfile,
  project: Project,
  app: Project
) =>
  status.item.version !== status.locked.version &&
  status.files.every((file) => file.registry === "same") &&
  status.owned.every(
    (file) =>
      file.state !== "new" && status.locked.files[file.relative] === undefined
  ) &&
  neededItems(status.key, status.item, status.locked).every(
    (key) => lockfile.items[key] !== undefined
  ) &&
  Object.values(splitPackages([status.planned], project, [], app)).every(
    (missing) => missing.length === 0
  )

/** The line for the items `sameHere` holds for, counted. */
export const sameHereLine = (count: number) =>
  `${count} item(s) have a new version that changes nothing here`

/** Whether the registry changed an item's files without changing its version, which is refused. */
export const changedInPlace = (status: ItemStatus) =>
  status.item.version === status.locked.version &&
  status.files.some((file) => file.registry !== "same")

/**
 * An installed item as a command names it: `@acme/card`, or a name alone for the one installed item
 * of that name, else `@kirana`'s.
 */
export function installedKey(reference: string, lockfile: Lockfile): string {
  const { namespace, name } = parseReference(reference)
  if (reference.startsWith("@")) return `${namespace}/${name}`
  const found = Object.keys(lockfile.items).filter((key) =>
    key.endsWith(`/${name}`)
  )
  return found.length === 1 ? found[0]! : `${namespace}/${name}`
}

/** Each installed item named (all of them by default) against its registry, or why it cannot be read. */
export async function statusOf(
  keys: readonly string[],
  settings: Settings,
  project: Project,
  lockfile: Lockfile,
  options: Options,
  choose: Choose = asInstalled
): Promise<{ statuses: ItemStatus[]; failures: Failure[] }> {
  const statuses: ItemStatus[] = []
  const failures: Failure[] = []
  const wanted =
    keys.length > 0
      ? keys.map((key) => installedKey(key, lockfile))
      : Object.keys(lockfile.items)
  for (const key of wanted) {
    const locked = lockfile.items[key]
    try {
      if (locked === undefined)
        throw new RegistryError("is not installed (kirana-style.lock.json)")
      const found = await read(key, settings, options)
      const item = found.document as Item
      const planned = planItem(
        key,
        item,
        settings,
        choose(key, item, locked),
        settings.framework ?? frameworkOf(project)
      )
      await readIcons([planned], settings, project, options)
      const placed = place([planned], settings, project, undefined, false)
      // The project's own files are none of the installed ones, whatever the lockfile held of them
      // before the item gave them away.
      const owned = placed.filter(isOwned)
      const installed = placed.filter((next) => !isOwned(next))
      const files: FileStatus[] = installed.map((next) => {
        const was = locked.files[next.relative]
        return {
          relative: next.relative,
          registry:
            was === undefined
              ? "added"
              : was.source === next.file.hash
                ? "same"
                : "changed",
          ...projectSide(next.destination, next.relative, was, next.content),
          next,
          // What was written is the project's reformatted text when `add` kept it: its code says.
          restyled:
            was !== undefined &&
            hashOf(next.content) !== was.written &&
            (was.code === undefined ||
              !hasCode(next.relative, next.content, was.code)),
        }
      })
      for (const [relative, was] of Object.entries(locked.files))
        if (!placed.some((next) => next.relative === relative))
          files.push({
            relative,
            registry: "removed",
            ...projectSide(`${project.root}/${relative}`, relative, was),
          })
      statuses.push({ key, locked, item, planned, files, owned })
    } catch (error) {
      failures.push({ document: key, message: (error as Error).message })
    }
  }
  return { statuses, failures }
}

/**
 * The project's side of a file: its content, and whether it still is what was written, only
 * reformatted, or changed. `installed` is what installing it now writes, which a lockfile
 * without `code` hashes compares with when it is exactly what was written.
 */
function projectSide(
  file: string,
  relative: string,
  was: Locked["files"][string] | undefined,
  installed?: string
): Pick<FileStatus, "project" | "current"> {
  if (!existsSync(file)) return { project: "missing" }
  const current = readFileSync(file, "utf8")
  return {
    project:
      was === undefined
        ? "changed"
        : againstInstalled(relative, current, was, installed),
    current,
  }
}

/** Whether a lockfile is beside a folder's configuration, which is where installed items are. */
const hasLockfile = (root: string) => existsSync(path.join(root, LOCKFILE))

/**
 * The settings of the project a command on installed items is for: `cwd`'s, or at a workspace's root,
 * with neither a configuration nor a lockfile, those of the one project below it that has a
 * lockfile. It is read through the app that names it in `ui.workspace` when one app does, as a
 * command run in that app reads it. Several with a lockfile stop the command, which cannot choose.
 */
async function installedSettings(
  command: string,
  cwd: string,
  options: Options
): Promise<Settings> {
  const found = new Map<string, Settings[]>()
  for (const directory of hasLockfile(cwd) ? [] : projectsBelow(cwd)) {
    // Loading a configuration runs it, so only one that can lead to installed items is: the one
    // beside a lockfile, or one that writes `ui.workspace`.
    if (
      !hasLockfile(directory) &&
      !readFileSync(findConfigFile(directory)!, "utf8").includes("workspace")
    )
      continue
    const settings = await loadSettings(directory, options.load)
    if (hasLockfile(settings.root))
      found.set(settings.root, [...(found.get(settings.root) ?? []), settings])
  }
  if (found.size > 1)
    throw new SettingsError(
      severalBelow(command, cwd, [...found.keys()].sort(), "run it")
    )
  const [project] = found.values()
  if (project === undefined) return loadSettings(cwd, options.load)
  const apps = project.filter((settings) => settings.app !== undefined)
  return apps.length === 1
    ? apps[0]!
    : (project.find((settings) => settings.app === undefined) ?? project[0]!)
}

/**
 * Settings, project and lockfile for a command on installed items; nothing when they cannot be read,
 * which is said and is exit 2. A project found below `cwd` is named first, since the paths a command
 * prints are from that project's folder.
 */
export async function installedProject(
  command: string,
  cwd: string,
  write: (text: string) => void,
  options: Options
): Promise<
  { settings: Settings; project: Project; lockfile: Lockfile } | undefined
> {
  try {
    const settings = await installedSettings(command, cwd, options)
    const project = readProject(settings.root)
    const lockfile = readLockfile(project.root)
    const inside = path.relative(cwd, settings.root)
    if (inside !== "" && !inside.startsWith(".."))
      write(`in ${inside.split(path.sep).join("/")}\n`)
    return { settings, project, lockfile }
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return undefined
  }
}

/**
 * `outdated [item…]`: the installed items behind their registries. Exit 1 when one is. An item whose
 * new version changes nothing here is counted, not named, and is not behind.
 */
export async function runOutdated(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("outdated", args, [])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  const found = await installedProject("outdated", cwd, write, options)
  if (found === undefined) return 2
  const { statuses, failures } = await statusOf(
    parsed.rest,
    found.settings,
    found.project,
    found.lockfile,
    options
  )
  const app = appOf(found.settings, found.project)
  const same = statuses.filter((status) =>
    sameHere(status, found.lockfile, found.project, app)
  )
  const behind = statuses.filter(
    (status) => isOutdated(status) && !same.includes(status)
  )
  for (const status of behind) {
    const changed = status.files.filter((file) => file.registry !== "same")
    write(
      changedInPlace(status)
        ? `${status.key} ${status.locked.version}: ${changed.length} file(s) changed under the same version, which update refuses\n`
        : `${status.key} ${status.locked.version} → ${status.item.version}${changed.length > 0 ? ` (${changed.length} file(s) changed)` : ""}\n`
    )
  }
  if (behind.length === 0 && failures.length === 0)
    write(`${statuses.length} item(s), all up to date\n`)
  if (same.length > 0)
    write(`${sameHereLine(same.length)}; kirana-style ui update records it\n`)
  for (const failure of failures) write(failureLine(failure))
  return behind.length > 0 || failures.length > 0 ? 1 : 0
}

/**
 * `diff [item…]`: for each file the registry or the project changed since it was installed, the
 * lines between the project's file and what installing the item now would write.
 */
export async function runDiff(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("diff", args, [])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  const found = await installedProject("diff", cwd, write, options)
  if (found === undefined) return 2
  const { statuses, failures } = await statusOf(
    parsed.rest,
    found.settings,
    found.project,
    found.lockfile,
    options
  )
  let differences = 0
  const words = {
    reformatted: "reformatted",
    changed: "changed",
    missing: "removed",
  }
  for (const status of statuses)
    for (const file of status.files) {
      // A file the project only reformatted is the same code.
      if (
        file.registry === "same" &&
        file.project !== "changed" &&
        file.project !== "missing"
      )
        continue
      differences++
      // A file the registry added is one the project never had: only the registry's side is news.
      const theirs =
        file.registry === "added" && file.project === "missing"
          ? "same"
          : file.project
      const who = [
        ...(file.registry === "same"
          ? []
          : [`the registry ${file.registry} it`]),
        ...(theirs === "same" ? [] : [`the project ${words[theirs]} it`]),
      ].join(", ")
      write(`${status.key}: ${file.relative}: ${who}\n`)
      write(
        diffChange({
          file: file.relative,
          ...(file.current === undefined ? {} : { before: file.current }),
          after: file.next?.content ?? "",
        })
      )
    }
  if (differences === 0 && failures.length === 0)
    write(`${statuses.length} item(s), no differences\n`)
  for (const failure of failures) write(failureLine(failure))
  return failures.length > 0 ? 1 : 0
}
