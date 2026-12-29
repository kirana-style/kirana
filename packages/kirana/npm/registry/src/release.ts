/**
 * The Kirana an item needs against the project's (KRN-DX-038, D-148). An item's `kirana` starts at the
 * oldest release its files compile on. A command that would write one built for a later release than
 * the project's stops before it writes, and gives the commands that move its Kirana packages.
 */
import path from "node:path"

import { commandLine, installArgs } from "@kirana-style/compiler"

import type { Placed, Planned } from "./add.ts"
import { readProject } from "./project.ts"
import type { Project } from "./project.ts"
import { installedVersion, isLater, startOf, version } from "./version.ts"
import { membersOf, workspaceRootOf } from "./workspace.ts"

/** The option that writes items built for a later Kirana all the same. */
export const ALLOW_NEWER = "--allow-newer"

/** Whether a package is one of Kirana's own, which release together at one version. */
export const isKirana = (name: string): boolean =>
  name === "kirana-style" || name.startsWith("@kirana-style/")

/**
 * The release that compiles these projects' files: this package's, or an earlier one a Kirana package
 * they list is installed at (`npx` ran this one).
 */
async function releaseIn(projects: readonly Project[]): Promise<string> {
  let release = await version()
  for (const { root, listed } of projects)
    for (const name of Object.keys(listed).filter(isKirana)) {
      const installed = installedVersion(root, name)
      if (installed !== undefined && isLater(release, installed))
        release = installed
    }
  return release
}

/**
 * Says which of the items about to be written (`files`, those written) are built for a later Kirana
 * than the project's, and stops the command (true) unless `flags` has `--allow-newer`. `projects` are the
 * ones the command changes: the project, and in a workspace its app after it.
 */
export async function refusesNewer(
  items: readonly Pick<Planned, "key" | "item">[],
  files: readonly Placed[],
  flags: ReadonlySet<string>,
  projects: readonly Project[],
  cwd: string,
  write: (text: string) => void
): Promise<boolean> {
  const own = await releaseIn(projects)
  const written = new Set(files.map((file) => file.item))
  const needed = new Map<string, string[]>()
  for (const { key, item } of items)
    if (written.has(key) && isLater(item.kirana ?? "", own)) {
      const release = startOf(item.kirana!)!
      needed.set(release, [...(needed.get(release) ?? []), key])
    }
  if (needed.size === 0) return false
  for (const [release, keys] of needed)
    write(
      `built for Kirana ${release} or later, and this project has ${own}: ${keys.join(", ")}\n`
    )
  if (flags.has(ALLOW_NEWER)) return false
  const release = [...needed.keys()].reduce((latest, next) =>
    isLater(next, latest) ? next : latest
  )
  write(
    `nothing written; ${ALLOW_NEWER} writes them all the same\nto update Kirana first: ${updateTo(release, projects, cwd)}\n`
  )
  return true
}

/**
 * How a project moves to a release: every package of Kirana's that a package.json lists at an earlier
 * one, installed at it, exactly, as `init` records them: in a workspace, its root's and every
 * package's, since another app may compile the same files. It ends in the folder it starts in.
 * Versions a catalog sets are named to change by hand. Where nothing listed is behind, it is this package
 * that is (`npx` ran an earlier one).
 */
function updateTo(
  release: string,
  projects: readonly Project[],
  cwd: string
): string {
  const top = workspaceRootOf(projects[0]!.root)
  const others = new Set(top === undefined ? [] : [top, ...membersOf(top)])
  for (const { root } of projects) others.delete(root)
  const roots = [...[...others].map(readProject), ...new Set(projects)]
  const start = path.resolve(cwd)
  const steps: string[] = []
  let at = start
  const go = (to: string) => {
    if (to !== at)
      steps.push(
        commandLine(["cd", path.relative(at, to).split(path.sep).join("/")])
      )
    at = to
  }
  for (const { root, packageJson, manager } of roots) {
    const behind = (listed: Readonly<Record<string, string>> = {}) =>
      Object.entries(listed)
        .filter(([name, range]) => isKirana(name) && isLater(release, range))
        .map(([name]) => `${name}@${release}`)
    const commands = installArgs(
      manager,
      behind(packageJson.dependencies),
      behind(packageJson.devDependencies),
      { exact: true }
    )
    if (commands.length === 0) continue
    go(root)
    steps.push(...commands.map(commandLine))
  }
  go(start)
  const inCatalog = roots
    .flatMap(({ listed }) => Object.entries(listed))
    .filter(([name, range]) => isKirana(name) && range.startsWith("catalog:"))
    .map(([name]) => name)
  return (
    [
      ...(steps.length > 0 ? [steps.join(" && ")] : []),
      ...(inCatalog.length > 0
        ? [
            `${[...new Set(inCatalog)].sort().join(", ")} at ${release} in the workspace's catalog, by hand`,
          ]
        : []),
    ].join("; ") || `run it with @kirana-style/registry@${release}`
  )
}
