/**
 * `kirana-style ui update [item…]` and `ui remove <item…>` (KRN-DX-031), on the lockfile's record
 * (KRN-DX-025). An update writes what the registry changed and keeps what the project changed: a
 * file both changed stops it, since the lockfile keeps hashes, not the content to merge from; `diff`
 * shows both sides and `--overwrite` takes the registry's. A file the project only reformatted counts
 * as left as installed. An item whose new version changes nothing here has its version recorded and
 * nothing written. A removal deletes the files the project left as they were installed,
 * and refuses an item another installed item needs.
 */
import { existsSync, readFileSync, unlinkSync } from "node:fs"
import path from "node:path"

import {
  appOf,
  checkWritten,
  formatWritten,
  iconRanges,
  installBoth,
  isOwned,
  lockedFile,
  packageCommands,
  place,
  placedLine,
  plan,
  writeCommands,
  writePlaced,
} from "./add.ts"
import type { Placed, Planned } from "./add.ts"
import { againstInstalled } from "./code.ts"
import { failureLine, parseArgs } from "./command.ts"
import type { Options } from "./command.ts"
import { writeLockfile } from "./lockfile.ts"
import { read } from "./read.ts"
import { ALLOW_NEWER, refusesNewer } from "./release.ts"
import {
  changedInPlace,
  installedKey,
  installedProject,
  isOutdated,
  neededItems,
  sameHere,
  sameHereLine,
  statusOf,
} from "./status.ts"
import type { ItemStatus } from "./status.ts"
import type { Item, Locked, Lockfile, Packages } from "./types.ts"

/** `update [item…]`: every outdated item by default. */
export async function runUpdate(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("update", args, [
    "--dry-run",
    "--overwrite",
    ALLOW_NEWER,
    "--no-check",
    "--no-format",
  ])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  const found = await installedProject("update", cwd, write, options)
  if (found === undefined) return 2
  const { settings, project, lockfile } = found
  const { statuses, failures } = await statusOf(
    parsed.rest,
    settings,
    project,
    lockfile,
    options
  )
  for (const failure of failures) write(failureLine(failure))
  const refused = statuses.filter(changedInPlace)
  for (const status of refused)
    write(
      `${status.key} ${status.locked.version}: the registry changed its files without a new version; refused\n`
    )
  // A font's packages are the app's in a workspace, where its stylesheet is imported.
  const app = appOf(settings, project)
  const same = statuses.filter((status) =>
    sameHere(status, lockfile, project, app)
  )
  const outdated = statuses.filter(
    (status) =>
      isOutdated(status) && !changedInPlace(status) && !same.includes(status)
  )
  if (same.length > 0) write(`${sameHereLine(same.length)}\n`)
  if (outdated.length === 0) {
    if (same.length > 0) {
      if (parsed.flags.has("--dry-run")) write("dry run: nothing written\n")
      else {
        recordVersions(lockfile, same)
        writeLockfile(project.root, lockfile)
        write(`kirana-style.lock.json: ${same.length} item(s) recorded\n`)
      }
    } else if (failures.length === 0 && refused.length === 0)
      write(`${statuses.length} item(s), all up to date\n`)
    return failures.length > 0 || refused.length > 0 ? 1 : 0
  }

  // Items an update newly needs are installed with it.
  let added: Placed[]
  let newcomers: Planned[]
  let ranges: Packages
  try {
    const planned = await plan(
      outdated.map((status) => status.key),
      settings,
      project,
      options
    )
    ranges = iconRanges(planned.map((entry) => entry.item))
    newcomers = planned.filter(
      (entry) => lockfile.items[entry.key] === undefined
    )
    added = place(newcomers, settings, project, undefined, false)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 1
  }

  const { writes, deletes, conflicts } = reconcile(
    outdated,
    project.root,
    parsed.flags.has("--overwrite"),
    (status) =>
      write(
        `${status.key} ${status.locked.version} → ${status.item.version}\n`
      ),
    write
  )
  writes.push(...added)
  for (const newcomer of newcomers) {
    write(`${newcomer.key} ${newcomer.item.version}: newly needed\n`)
    for (const file of added.filter((entry) => entry.item === newcomer.key))
      write(isOwned(file) ? placedLine(file) : `  + ${file.relative}\n`)
  }

  const commands = await packageCommands(
    [
      ...outdated.map((status) => ({
        item: status.item,
        packages: packagesOf(status.item, status.locked),
      })),
      ...newcomers,
    ],
    project,
    writes,
    app,
    { ranges }
  )
  writeCommands(commands, write)
  if (
    await refusesNewer(
      [...outdated, ...newcomers],
      writes,
      parsed.flags,
      [project, app],
      cwd,
      write
    )
  )
    return 1
  if (conflicts.length > 0) {
    write(
      `${conflicts.length} file(s) changed on both sides: nothing written; kirana-style ui diff shows them, --overwrite takes the registry's\n`
    )
    return 1
  }
  if (parsed.flags.has("--dry-run")) {
    write("dry run: nothing written\n")
    return 0
  }
  writePlaced(writes)
  // Each was found as installed, so it is there.
  for (const file of deletes) unlinkSync(file)
  if (!installBoth(commands, project, app, write, options)) return 1
  // Laid out as the project's formatter does, as `add` lays it out, before it is recorded.
  if (!parsed.flags.has("--no-format"))
    formatWritten(writes, [], [project, app], write, options)
  recordStatuses(lockfile, outdated, writes)
  recordVersions(lockfile, same)
  for (const newcomer of newcomers) {
    const files: Locked["files"] = {}
    for (const file of added.filter((entry) => entry.item === newcomer.key))
      if (!isOwned(file)) files[file.relative] = lockedFile(file)
    lockfile.items[newcomer.key] = {
      registry: newcomer.template,
      version: newcomer.item.version,
      ...(newcomer.framework === undefined
        ? {}
        : { framework: newcomer.framework, base: newcomer.base! }),
      files,
    }
  }
  writeLockfile(project.root, lockfile)
  write(
    `kirana-style.lock.json: ${outdated.length + newcomers.length + same.length} item(s) recorded\n`
  )
  if (parsed.flags.has("--no-check"))
    return failures.length > 0 || refused.length > 0 ? 1 : 0
  const checked = await checkWritten(writes, project.root, write)
  return checked && failures.length === 0 && refused.length === 0 ? 0 : 1
}

/**
 * What placing these items again changes, file by file: the registry's change written where the
 * project left the file as installed or only reformatted it, the project's kept, a file
 * both changed a conflict unless `overwrite`; each item's header, then a line per file, reported as
 * it goes. A file the item gives the project as its own is written where the project has none, and
 * not named where it has one.
 */
export function reconcile(
  statuses: readonly ItemStatus[],
  root: string,
  overwrite: boolean,
  header: (status: ItemStatus) => void,
  write: (text: string) => void
): { writes: Placed[]; deletes: string[]; conflicts: string[] } {
  const writes: Placed[] = []
  const deletes: string[] = []
  const conflicts: string[] = []
  for (const status of statuses) {
    header(status)
    for (const file of status.files) {
      const theirs = file.project === "changed" || file.project === "missing"
      if (file.registry === "same") {
        if (theirs) write(`  ~ ${file.relative}: yours, kept\n`)
        else if (file.restyled) {
          // The project's settings write it differently now (an icon library, an alias).
          writes.push(file.next!)
          write(`  + ${file.relative}\n`)
        }
        continue
      }
      if (file.registry === "removed") {
        if (file.project === "changed")
          write(`  ~ ${file.relative}: no longer the item's; yours, kept\n`)
        else if (file.project !== "missing") {
          deletes.push(path.join(root, file.relative))
          write(`  - ${file.relative}\n`)
        }
        continue
      }
      if (file.project === "changed" && !overwrite) {
        conflicts.push(file.relative)
        write(`  ! ${file.relative}: you and the registry both changed it\n`)
        continue
      }
      writes.push(file.next!)
      write(
        file.project === "reformatted"
          ? `  + ${file.relative}: reformatted only, so the registry's is written\n`
          : `  + ${file.relative}\n`
      )
    }
    for (const file of status.owned)
      if (file.state === "new") {
        writes.push(file)
        write(placedLine(file))
      }
  }
  return { writes, deletes, conflicts }
}

/**
 * Each item in the lockfile as now placed: its version, framework, base and build, the files
 * written with both hashes, and the ones the registry left alone as they were recorded.
 */
export function recordStatuses(
  lockfile: Lockfile,
  statuses: readonly ItemStatus[],
  writes: readonly Placed[]
): void {
  for (const status of statuses) {
    const files: Locked["files"] = {}
    for (const file of status.files) {
      const was = status.locked.files[file.relative]
      if (writes.some((entry) => entry.relative === file.relative))
        files[file.relative] = lockedFile(file.next!)
      else if (file.registry === "same" && was) files[file.relative] = was
    }
    const { framework, base, design } = status.planned
    const { framework: _, base: __, design: ___, ...rest } = status.locked
    lockfile.items[status.key] = {
      ...rest,
      version: status.item.version,
      ...(framework === undefined ? {} : { framework, base: base! }),
      ...(design === undefined ? {} : { design }),
      files,
    }
  }
}

/** Each item's new version in the lockfile, the rest of its record as it was: nothing of it changed. */
export function recordVersions(
  lockfile: Lockfile,
  statuses: readonly ItemStatus[]
): void {
  for (const status of statuses)
    lockfile.items[status.key] = {
      ...status.locked,
      version: status.item.version,
    }
}

/** An item's packages and its installed base's, as the lockfile records the base. */
function packagesOf(item: Item, locked: Locked): Record<string, string> {
  const base =
    locked.framework === undefined
      ? undefined
      : item.frameworks?.[locked.framework]?.[locked.base!]
  return { ...item.dependencies, ...base?.dependencies }
}

/** `remove <item…>`: the files the project left as installed, and the lockfile's entries. */
export async function runRemove(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("remove", args, ["--dry-run"])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  if (parsed.rest.length === 0) {
    write("kirana-style ui remove needs at least one item\n")
    return 2
  }
  const found = await installedProject("remove", cwd, write, options)
  if (found === undefined) return 2
  const { settings, project, lockfile } = found
  const keys = parsed.rest.map((reference) => installedKey(reference, lockfile))
  const missing = keys.filter((key) => lockfile.items[key] === undefined)
  if (missing.length > 0) {
    write(`${missing.join(", ")}: not installed (kirana-style.lock.json)\n`)
    return 1
  }
  // Who still needs them: every other installed item, as its registry has it now.
  const needs: string[] = []
  for (const [key, locked] of Object.entries(lockfile.items)) {
    if (keys.includes(key)) continue
    let item: Item
    try {
      item = (await read(key, settings, options)).document as Item
    } catch (error) {
      write(`${key}: ${(error as Error).message}\n`)
      return 1
    }
    for (const full of neededItems(key, item, locked))
      if (keys.includes(full)) needs.push(`${key} needs ${full}`)
  }
  if (needs.length > 0) {
    write(`${needs.join("\n")}\nnothing removed\n`)
    return 1
  }
  for (const key of keys) {
    write(`${key}\n`)
    for (const [relative, was] of Object.entries(lockfile.items[key]!.files)) {
      const file = path.join(project.root, relative)
      if (!existsSync(file)) continue
      // A file the project only reformatted is as installed.
      if (
        againstInstalled(relative, readFileSync(file, "utf8"), was) ===
        "changed"
      ) {
        write(`  ~ ${relative}: yours, kept\n`)
        continue
      }
      write(`  - ${relative}\n`)
      if (!parsed.flags.has("--dry-run")) unlinkSync(file)
    }
  }
  if (parsed.flags.has("--dry-run")) {
    write("dry run: nothing removed\n")
    return 0
  }
  for (const key of keys) delete lockfile.items[key]
  writeLockfile(project.root, lockfile)
  write(`kirana-style.lock.json: ${keys.length} item(s) removed\n`)
  return 0
}
