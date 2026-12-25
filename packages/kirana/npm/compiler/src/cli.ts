/**
 * The `kirana-style` command (its binary lives in the `kirana-style` package). `init`, `doctor` and
 * `dev` run here in Node.js because they read and write the project around the compiler; `ui` hands
 * its arguments to the project's `@kirana-style/registry`; everything else loads configuration and
 * runs the native command line, or the language server for `kirana-style lsp`.
 */
import { spawnSync } from "node:child_process"
import { readdirSync, statSync } from "node:fs"
import path from "node:path"
import { createInterface } from "node:readline/promises"
import type { Readable, Writable } from "node:stream"

import {
  ConfigLoadError,
  findConfigAbove,
  findConfigFile,
  resolveConfig,
  resolveConfigFile,
} from "./config.ts"
import type { ResolvedConfig } from "./config.ts"
import type { Io } from "./init.ts"
import type { NativeBinding } from "./native.ts"
import { loadNative } from "./native.ts"

/** A terminal's questions and commands for `kirana-style init`. */
export function terminal(
  input: Readable & { isTTY?: boolean },
  output: Writable,
  write: (text: string) => void
): Omit<Io, "write"> {
  return {
    async ask(question) {
      if (!input.isTTY) {
        write(
          `${question}\nnot a terminal: pass --yes to write without asking\n`
        )
        return false
      }
      const prompt = createInterface({ input, output })
      const answer = await prompt.question(question)
      prompt.close()
      return /^y(es)?$/i.test(answer.trim())
    },
    run(command) {
      const result = spawnSync(command, { shell: true, stdio: "inherit" })
      return result.status ?? 1
    },
  }
}

/**
 * Whether diagnostics written to `stream` get colours, as the engine's binary decides it:
 * `FORCE_COLOR` turns them on unless it is `0` or `false`, else a non-empty `NO_COLOR` turns them
 * off, else a terminal gets them.
 */
export function colourOf(
  stream: { isTTY?: boolean },
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (env.FORCE_COLOR !== undefined)
    return env.FORCE_COLOR !== "0" && env.FORCE_COLOR !== "false"
  if (env.NO_COLOR) return false
  return stream.isTTY === true
}

/**
 * The help of each command this package runs in Node.js rather than in the engine. Its first line
 * is the line the engine's `--help` lists the command with, which lists all of them.
 */
export const NODE_HELP = {
  init: `Set a project up: the configuration, the bundler plugin, the stylesheet and the \`sx\` types

Usage: kirana-style init [OPTIONS]

Detects the framework, bundler and package manager, shows each change as a diff and writes the
changes once you confirm. A configuration it cannot edit safely gets the step printed instead.

Options:
  -y, --yes      Write without asking
      --dry-run  Show the changes and write nothing
      --install  Also run the install command for the packages it adds
      --preset   Also set up the scales preset (@kirana-style/preset-scales)
  -h, --help     Print help
`,
  dev: `Watch files and rewrite the stylesheet when they change, for a project without a bundler plugin

Usage: kirana-style dev [PATHS]... [OPTIONS]

Arguments:
  [PATHS]...  Directories to watch: src, else the project root, when none are given

Options:
      --out <FILE>  Where to write the stylesheet [default: kirana.css]
      --minify      Write minified CSS
  -h, --help        Print help
`,
  ui: `Install components from a registry and keep them up to date, with @kirana-style/registry

Usage: kirana-style ui <COMMAND>

The commands come from @kirana-style/registry, which this project does not have: add it as a
development dependency, or start a new project with
npx @kirana-style/registry init --template <example> <directory>. Then kirana-style ui --help
lists its commands, and kirana-style ui <COMMAND> --help prints one command's help.
`,
  doctor: `Say what the project's Kirana setup is and what is missing; \`--report\` writes a bug report

Usage: kirana-style doctor [OPTIONS]

Reports the engine, the installed @kirana-style packages, the configuration, the framework,
bundler and package manager, and whether the plugin, stylesheet and \`sx\` types are set up.
Exits with 1 when something fails.

Options:
      --json                         Print the checks as JSON
      --report [FILE]                Write a bug report to paste into an issue instead, to
                                     kirana-report.md unless a file follows; with --json, print it
      --trace <FILE:LINE> <PROPERTY> With --report, add the trace of one property
  -h, --help                         Print help
`,
} as const

/** Whether `argv` asks a command for its help. */
function asksHelp(argv: readonly string[]): boolean {
  return argv.some((arg) => arg === "--help" || arg === "-h")
}

/**
 * Runs `kirana-style` with `argv`, writing its output through `write`; returns the exit code.
 * `colour` adds ANSI colours to diagnostics, for a terminal that shows them: the binary passes
 * whether its standard output does, asked of the descriptor (`isatty(1)`), never of
 * `process.stdout`.
 */
export async function main(
  argv: readonly string[],
  cwd: string,
  write: (text: string) => void,
  native?: NativeBinding,
  io?: Omit<Io, "write">,
  colour = false
): Promise<number> {
  const [command, ...rest] = argv
  // `help <command>` and `--help` for a command run here. `ui`'s commands are the registry
  // package's, which prints their help when the project has it.
  const asked = command === "help" ? rest[0] : command
  // The component registry's commands, from their own package (D-103).
  if (command === "ui" || (command === "help" && asked === "ui")) {
    const { runUi } = await import("./ui.ts")
    return runUi(
      command === "ui" ? rest : ["--help"],
      cwd,
      write,
      undefined,
      NODE_HELP.ui
    )
  }
  if (
    asked !== undefined &&
    Object.hasOwn(NODE_HELP, asked) &&
    (command === "help" || asksHelp(rest))
  ) {
    write(NODE_HELP[asked as keyof typeof NODE_HELP])
    return 0
  }
  // These work before a configuration exists, or to find out why one does not load. Only `init`
  // touches `process.stdin`: once Node.js opens it, the language server can no longer read fd 0.
  // Nothing on the way to `lsp` may touch `process.stdout` either: Node.js makes the pipe
  // non-blocking, and the server's writer gives up on a full one, cutting a reply short.
  // Each is loaded when it runs: `check` and `lsp`, which start most often, read none of them.
  if (command === "init") {
    const { runInit } = await import("./init.ts")
    return runInit(rest, cwd, {
      ...(io ?? terminal(process.stdin, process.stdout, write)),
      write,
    })
  }
  if (command === "doctor") {
    const run = rest.includes("--report")
      ? (await import("./report.ts")).runReport
      : (await import("./doctor.ts")).runDoctor
    return run(rest, cwd, write, native && (() => native))
  }
  if (command === "dev") {
    const { runDev } = await import("./dev.ts")
    return (await runDev(rest, cwd, write, { native, colour })).code
  }
  const binding = native ?? loadNative()
  // The engine's help, its own commands' and its version need no configuration: one that does not
  // load must not hide them. `help <command>` is `<command> --help`.
  if (command === "help")
    return emit(
      write,
      binding.runCli(["kirana-style", ...rest, "--help"], colour)
    )
  if (
    command === undefined ||
    command === "--version" ||
    command === "-V" ||
    asksHelp(argv)
  )
    return emit(write, binding.runCli(["kirana-style", ...argv], colour))
  try {
    // The language server owns stdin and stdout until the editor shuts it down (KRN-DX-001). It
    // reads the nearest configuration at or above the folder it starts in, as `check` does: an
    // editor may start it from a folder under the project's root.
    if (command === "lsp") {
      const found = findConfigAbove(cwd)
      const root = found === undefined ? cwd : path.dirname(found)
      return binding.runLsp((await resolveConfig(root)).json)
    }
    return await runGrouped(argv, cwd, write, binding, colour)
  } catch (error) {
    if (!(error instanceof ConfigLoadError)) throw error
    // Under `lsp`, standard output is the protocol's stream, where any other text breaks the
    // editor's reading of it; editors show what the server writes on standard error in its log.
    if (command === "lsp")
      process.stderr.write(`kirana-style lsp: ${error.message}\n`)
    else write(`${error.message}\n`)
    return 2
  }
}

/** Options of the native commands that take a value, so that the value is not taken for a path. */
const VALUED = new Set([
  "--format",
  "--max-warnings",
  "--out",
  "--report",
  "--html",
])

/** The commands whose paths each read their own configuration. */
const PER_PATH = new Set(["check", "trace", "export"])

/**
 * Runs a native command as {@link runGroups} does. A configuration file that fails to load stops
 * `check --format json` or `github` with the failure as a KRN1901 diagnostic in that format, so a
 * tool reading the output still reads it; other commands and formats print it as text.
 */
async function runGrouped(
  argv: readonly string[],
  cwd: string,
  write: (text: string) => void,
  binding: NativeBinding,
  colour: boolean
): Promise<number> {
  try {
    return await runGroups(argv, cwd, write, binding, colour)
  } catch (error) {
    const format = argv[0] === "check" ? valueOf(argv, "--format") : undefined
    if (
      !(error instanceof ConfigLoadError) ||
      (format !== "json" && format !== "github")
    )
      throw error
    write(`${configFailure(error, format, cwd)}\n`)
    return 2
  }
}

/**
 * A configuration that failed to load as `check` prints a diagnostic: one KRN1901 entry of the
 * JSON array, or one GitHub workflow command, naming the file from `cwd`.
 */
function configFailure(
  error: ConfigLoadError,
  format: "json" | "github",
  cwd: string
): string {
  const file = path.relative(cwd, error.file)
  if (format === "json")
    return JSON.stringify([
      {
        code: "KRN1901",
        name: "invalid-config",
        severity: "error",
        file,
        span: { start: 0, end: 0 },
        message: error.message,
        help: [],
      },
    ])
  // A workflow command escapes `%` and line breaks, and in a property also `:` and `,`.
  const data = (text: string) =>
    text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")
  const property = (text: string) =>
    data(text).replaceAll(":", "%3A").replaceAll(",", "%2C")
  return `::error file=${property(file)},title=KRN1901 invalid-config::${data(error.message)}`
}

/**
 * Runs a native command. `check`, `trace` and `export` read, for each path, the nearest
 * `kirana.config.*` above it, as TypeScript finds a `tsconfig.json`, so a command at a workspace
 * root reads each app's own; paths with no configuration above them read the working directory's.
 * `--config <file>` makes every path read that file. Paths that share a configuration run together;
 * when that is not the working directory's, or there are several, the human output names which
 * configuration each group read, a check names files from the working directory in every format,
 * and `--max-warnings` caps the warnings of all the groups together.
 */
async function runGroups(
  argv: readonly string[],
  cwd: string,
  write: (text: string) => void,
  binding: NativeBinding,
  colour: boolean
): Promise<number> {
  const [command = "", ...rest] = argv
  const forced = valueOf(rest, "--config")
  // `--config` with no file after it would otherwise read each path's own configuration unasked.
  if (
    (forced === undefined && rest.includes("--config")) ||
    forced === "" ||
    forced?.startsWith("-")
  ) {
    write(`kirana-style ${command}: --config needs a file\n`)
    return 2
  }
  const args = withoutOption(rest, "--config")
  // A problem with the configuration names the file it came from.
  const run = async (
    config: ResolvedConfig,
    commandArgs: readonly string[],
    indices: readonly number[] = [...paths.keys()]
  ) => {
    const { file, json } = config
    const given = indices.map((index) => path.resolve(cwd, paths[index]!.file))
    const installed =
      command === "check" ? await installedIn(config, args, given, cwd) : []
    return binding.runCli(
      [
        "kirana-style",
        "--config-json",
        json,
        ...(file === undefined
          ? []
          : ["--config-name", path.relative(cwd, file)]),
        command,
        ...installed.map((name) => `--installed=${name}`),
        ...commandArgs,
      ],
      colour
    )
  }
  const paths = PER_PATH.has(command) ? pathsOf(command, args) : []
  const every = withPaths(args, paths, [...paths.keys()], cwd)
  if (forced !== undefined) {
    return emit(
      write,
      await run(await resolveConfigFile(path.resolve(cwd, forced)), every)
    )
  }
  const own = await resolveConfig(cwd)
  if (paths.length === 0) {
    // `check` with no path and no configuration here: the folder under the configuration above it,
    // else, at a workspace's root, each package of it that has one, each with its own. Checking
    // nothing would say "0 diagnostic(s)", as a clean project does.
    const workspace =
      command === "check" && own.file === undefined
        ? findConfigAbove(cwd) === undefined
          ? configuredBelow(cwd)
          : ["."]
        : []
    if (workspace.length > 0)
      return runGrouped(
        [command, ...args, ...workspace],
        cwd,
        write,
        binding,
        colour
      )
    return emit(write, await run(own, args))
  }
  // Each path's configuration file, or undefined for the working directory's.
  const groups = new Map<string | undefined, number[]>()
  for (const [index, entry] of paths.entries()) {
    const target = path.resolve(cwd, entry.file)
    const directory = isDirectory(target) ? target : path.dirname(target)
    const found = findConfigAbove(directory)
    const key = found === undefined || found === own.file ? undefined : found
    groups.set(key, [...(groups.get(key) ?? []), index])
  }
  if (groups.size === 1 && groups.has(undefined))
    return emit(write, await run(own, every))
  if (command === "export" && groups.size > 1) {
    write(
      `kirana-style export reads one configuration, and these paths read ${groups.size}: ${[
        ...groups.keys(),
      ]
        .map((file) => path.relative(cwd, file ?? own.file ?? cwd) || ".")
        .join(", ")}; pass --config <file>\n`
    )
    return 2
  }
  const format = valueOf(args, "--format")
  const asJson = format === "json"
  // Each group of a check names its files from here and counts what it found, for the total.
  const counting = command === "check"
  const grouped = counting ? ["--grouped-from", path.resolve(cwd)] : []
  // Configurations checked together are one project: a relation one of them exports and anchors
  // may be read by another, as a workspace's app reads its package's (D-090). Each group says which
  // relations it reads and which it left unreported for that reason.
  const together = counting && groups.size > 1 ? ["--other-configurations"] : []
  const results: (Printed & {
    file: string | undefined
    indices: number[]
    again: (options: readonly string[]) => Promise<Printed>
  })[] = []
  for (const [file, indices] of groups) {
    const config = file === undefined ? own : await resolveConfigFile(file)
    // The engine's own options go first: after a `--`, it reads every argument as a path.
    const check = async (options: readonly string[]) =>
      printedBy(
        await run(
          config,
          [...grouped, ...options, ...withPaths(args, paths, indices, cwd)],
          indices
        )
      )
    results.push({ file, indices, again: check, ...(await check(together)) })
  }
  // A relation a group left that no other group reads is unused: the group runs again, told which
  // of them the others read, and reports the rest.
  for (const result of results) {
    const read = new Set(
      results.flatMap((other) => (other === result ? [] : other.read))
    )
    if (result.left.some((marker) => !read.has(marker)))
      Object.assign(
        result,
        await result.again(
          result.left
            .filter((marker) => read.has(marker))
            .map((marker) => `--read-elsewhere=${marker}`)
        )
      )
  }
  const total = [0, 0, 0]
  const answers: unknown[] = []
  let code = 0
  for (const { file, indices, status, output, counts } of results) {
    for (const [index, count] of counts.entries()) total[index]! += count
    code = Math.max(code, status)
    const shown = indices.map((index) => paths[index]!.file).join(", ")
    const source = file ?? own.file
    const label = `${source === undefined ? "no kirana.config" : path.relative(cwd, source)}: ${shown}`
    if (asJson && groups.size > 1) {
      const answer = parsedArray(output)
      if (answer === undefined) {
        // The arrays are printed as one, so a group that printed something else stops the run.
        write(
          `${label}: kirana-style ${command} printed this instead of JSON:\n${output}`
        )
        return Math.max(status, 2)
      }
      answers.push(...answer)
      continue
    }
    if (!asJson) {
      write(`${label}\n`)
    }
    write(output)
  }
  if (asJson && groups.size > 1) write(`${JSON.stringify(answers, null, 2)}\n`)
  if (!counting) return code
  const human = !asJson && format !== "github"
  const [diagnostics, errors, warnings] = total as [number, number, number]
  if (human && groups.size > 1)
    write(
      `${diagnostics} diagnostic(s), ${errors} error(s)${warnings > 0 ? `, ${warnings} warning(s)` : ""} in ${groups.size} configurations\n`
    )
  const max = valueOf(args, "--max-warnings")
  if (max !== undefined && warnings > Number(max)) {
    if (human)
      write(`${warnings} warning(s), more than --max-warnings ${max}\n`)
    code = Math.max(code, 1)
  }
  return code
}

/**
 * The files whose infos a check of this configuration only counts: those `kirana-style ui` installed
 * and nobody has edited, since an info is a note to a file's author. Only those among the `given`
 * paths are read, every one when none is given, so a check of a few staged files stays quick. None
 * where every info is printed: in a format another tool reads, and under `--all-infos`.
 */
async function installedIn(
  { file, ui }: ResolvedConfig,
  args: readonly string[],
  given: readonly string[],
  cwd: string
): Promise<string[]> {
  if (
    file === undefined ||
    !ui ||
    args.includes("--all-infos") ||
    (valueOf(args, "--format") ?? "human") !== "human"
  )
    return []
  const { unchangedFiles } = await import("./installed-files.ts")
  const root = path.dirname(file)
  return unchangedFiles(
    root,
    (name) =>
      given.length === 0 ||
      given.some((one) => isWithin(one, path.join(root, name))),
    async () => (await import("./ui.ts")).registryJudge([root, cwd])
  )
}

/** Whether `file` is `directory` or in it. */
function isWithin(directory: string, file: string): boolean {
  const relative = path.relative(directory, file)
  return relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative)
}

/** The last line of a group of a check: its diagnostics, errors and warnings. */
const COUNTS = /kirana-style counts: (\d+) (\d+) (\d+)\n$/

/**
 * The line before the counts of a group checked with other configurations: the markers of the
 * relations it reads, then of those it exports and anchors but left unreported.
 */
const RELATIONS = /kirana-style relations: ([^;\n]*);([^\n]*)\n$/

/** What a group printed and how it ended, apart from the lines the engine ends a group with. */
type Printed = {
  status: number
  output: string
  /** Its diagnostics, errors and warnings; none when it stopped before checking. */
  counts: number[]
  read: string[]
  left: string[]
}

/**
 * A group's run, without the lines it ends with and with what they say: its counts, and among
 * other configurations its relations. Neither when it stopped before checking (a path that does
 * not exist).
 */
function printedBy([status, printed]: [number, string]): Printed {
  const counts = COUNTS.exec(printed)
  const body = counts === null ? printed : printed.slice(0, counts.index)
  const relations = RELATIONS.exec(body)
  const markers = (text = "") => text.split(",").filter(Boolean)
  return {
    status,
    output: relations === null ? body : body.slice(0, relations.index),
    counts: counts === null ? [] : counts.slice(1).map(Number),
    read: markers(relations?.[1]),
    left: markers(relations?.[2]),
  }
}

/**
 * The folders under `root` that have a `kirana.config.*` of their own, outside installed packages,
 * build output and hidden folders, a workspace's apps and packages (`apps/web`, `packages/ui`), none
 * looked for inside one that has.
 */
export function configuredBelow(root: string, depth = 4): string[] {
  const found: string[] = []
  const walk = (directory: string, left: number) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        !entry.isDirectory() ||
        entry.name.startsWith(".") ||
        entry.name === "node_modules" ||
        entry.name === "dist"
      )
        continue
      const inner = path.join(directory, entry.name)
      if (findConfigFile(inner)) found.push(path.relative(root, inner))
      else if (left > 1) walk(inner, left - 1)
    }
  }
  walk(root, depth)
  return found.sort()
}

/** `text` as the JSON array it should be, or undefined when it is not one. */
function parsedArray(text: string): unknown[] | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}

function emit(
  write: (text: string) => void,
  [code, output]: [number, string]
): number {
  write(output)
  return code
}

/** A path argument: where it is among the arguments, and the file or directory it names. */
type PathArgument = { at: number; file: string }

/**
 * The paths among a command's arguments: every positional of `check` and `export`, and the
 * `file` of each `file:line property` pair of `trace`. Everything after `--` is positional, `-x`
 * too.
 */
function pathsOf(command: string, args: readonly string[]): PathArgument[] {
  const positional: PathArgument[] = []
  const end = args.indexOf("--")
  for (let at = 0; at < args.length; at++) {
    const arg = args[at]!
    if (end !== -1 && at > end) positional.push({ at, file: arg })
    else if (VALUED.has(arg)) at++
    else if (!arg.startsWith("-")) positional.push({ at, file: arg })
  }
  if (command !== "trace") return positional
  return positional
    .filter((_, index) => index % 2 === 0)
    .map(({ at, file }) => ({ at, file: file.replace(/:\d+$/, "") }))
}

/**
 * `args` with only the paths at `keep` (a `trace` pair keeps its property), each written from the
 * process's directory, which the engine resolves them against: the same text when that is `cwd`. A
 * path that would start with `-` keeps a leading `./`, so the engine does not read it as an option.
 */
function withPaths(
  args: readonly string[],
  paths: readonly PathArgument[],
  keep: readonly number[],
  cwd: string
): string[] {
  const out = [...args]
  const dropped = new Set<number>()
  for (const [index, { at, file }] of paths.entries()) {
    if (keep.includes(index)) {
      // `join` writes the directory itself as `.`, where `relative` gives "".
      const joined = path.join(
        path.relative(process.cwd(), path.resolve(cwd, file))
      )
      const written = joined.startsWith("-") ? `.${path.sep}${joined}` : joined
      out[at] = written + args[at]!.slice(file.length)
      continue
    }
    dropped.add(at)
    // A trace location's property follows it.
    if (args[at] !== file) dropped.add(at + 1)
  }
  return out.filter((_, at) => !dropped.has(at))
}

function valueOf(args: readonly string[], option: string): string | undefined {
  const at = args.indexOf(option)
  if (at !== -1) return args[at + 1]
  return args
    .find((arg) => arg.startsWith(`${option}=`))
    ?.slice(option.length + 1)
}

function withoutOption(args: readonly string[], option: string): string[] {
  const at = args.indexOf(option)
  if (at !== -1) return [...args.slice(0, at), ...args.slice(at + 2)]
  return args.filter((arg) => !arg.startsWith(`${option}=`))
}

function isDirectory(file: string): boolean {
  try {
    return statSync(file).isDirectory()
  } catch {
    return false
  }
}
