/**
 * `kirana-style ui …` (KRN-DX-020, D-103): the component registry's commands. They live in
 * `@kirana-style/registry`, which a project installs to use them, so the compiler every project
 * installs carries no registry client. The package is resolved from the project, as its other tools
 * are, and runs with the arguments after `ui`.
 */
import { createRequire } from "node:module"
import path from "node:path"
import { pathToFileURL } from "node:url"

import { configuredBelow } from "./cli.ts"
import { findConfigAbove, importFile, importOrRequire } from "./config.ts"
import type { ImportFile } from "./config.ts"
import { isWorkspaceRoot } from "./detect.ts"
import type { Judge } from "./installed-files.ts"

/** The package that provides `kirana-style ui`. */
export const REGISTRY = "@kirana-style/registry"

/** What the package exports for the command: the same contract as this package's `main`. */
export type RegistryCommand = {
  main: (
    argv: readonly string[],
    cwd: string,
    write: (text: string) => void
  ) => Promise<number>
}

/**
 * The commands that find the project below a workspace's root themselves: the server, and those on
 * the items a project has installed. The others read the folder they run in.
 */
const BELOW = new Set(["mcp", "outdated", "diff", "update", "remove", "preset"])

/** The package's entry as `folder` resolves it, or undefined where it does not have the package. */
function registryIn(folder: string): string | undefined {
  try {
    return createRequire(path.join(folder, "package.json")).resolve(REGISTRY)
  } catch {
    return undefined
  }
}

/**
 * The first project below a workspace's root that has the package, where the root has neither it nor
 * a configuration: a package manager that does not hoist leaves it in the app that lists it.
 */
function registryBelow(
  cwd: string
): { folder: string; file: string } | undefined {
  if (!isWorkspaceRoot(cwd) || findConfigAbove(cwd) !== undefined)
    return undefined
  for (const folder of configuredBelow(cwd)) {
    const file = registryIn(path.join(cwd, folder))
    if (file !== undefined)
      return { folder: folder.split(path.sep).join("/"), file }
  }
  return undefined
}

/**
 * Runs `kirana-style ui <argv…>` in `cwd`: the project's `@kirana-style/registry` gets the arguments
 * and returns the exit code. At a workspace's root, the commands that work on the project below it
 * (`BELOW`) and the help run with that project's package; every other command works on the folder it
 * runs in, and is told where the package is. Exit 1, with the reason, when the project does not have the
 * package, when it fails to load (the 0.0.0 placeholder throws on purpose), or when it exports no
 * `main`; without the package, `help` is printed instead for `ui`, `ui --help` and
 * `ui <command> --help`.
 */
export async function runUi(
  argv: readonly string[],
  cwd: string,
  write: (text: string) => void,
  load: ImportFile = importFile,
  help?: string
): Promise<number> {
  let file = registryIn(cwd)
  if (file === undefined) {
    const asked =
      argv.length === 0 ||
      argv.some((arg) => ["help", "--help", "-h"].includes(arg))
    const below = registryBelow(cwd)
    if (asked || BELOW.has(argv[0]!)) file = below?.file
    if (file === undefined) {
      // Asked for help, the reason is the help: what `ui` is and how to get its commands.
      if (help !== undefined && asked) {
        write(help)
        return 0
      }
      write(
        below === undefined
          ? `kirana-style ui needs ${REGISTRY}, which this project does not have: add it as a development dependency, or start a new project with npx ${REGISTRY} init --template <example> <directory>\n`
          : `kirana-style ui needs ${REGISTRY}, which ${below.folder} has and this folder does not: run it in ${below.folder}\n`
      )
      return 1
    }
  }
  let registry: Partial<RegistryCommand>
  try {
    registry = (await load(
      pathToFileURL(file).href
    )) as Partial<RegistryCommand>
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    write(`loading ${REGISTRY}: ${reason.split("\n")[0]}\n`)
    return 1
  }
  if (typeof registry.main !== "function") {
    write(
      `${REGISTRY} (${file}) exports no main(): kirana-style ui needs a version released with Kirana\n`
    )
    return 1
  }
  return registry.main(argv, cwd, write)
}

/**
 * The rule the project's `@kirana-style/registry` tells a reformatted file from an edited one by.
 * It is looked for from each of `folders` in turn: an app may have the package for the components a
 * shared one holds. Undefined where none has it, or has one too old to export the rule.
 */
export async function registryJudge(
  folders: string[]
): Promise<Judge | undefined> {
  try {
    const file = createRequire(import.meta.url).resolve(
      `${REGISTRY}/against-installed`,
      { paths: folders }
    )
    const { againstInstalled } = (await importOrRequire(file, importFile)) as {
      againstInstalled: Judge
    }
    return againstInstalled
  } catch {
    return undefined
  }
}
