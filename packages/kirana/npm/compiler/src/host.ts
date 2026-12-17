/**
 * What every host adapter shares (KRN-INT-001): which modules reach the Driver, the stylesheet
 * entry's placeholder and its content-hashed replacement, and how diagnostics are reported once.
 * None of it interprets styles (D-028); it is the part of an adapter that does not depend on the
 * host's API.
 */
import { createHash } from "node:crypto"
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs"
import * as nodeModule from "node:module"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { findConfigFile, hostRoot, importFile } from "./config.ts"
import type { ImportFile } from "./config.ts"
import { formatDiagnostics } from "./diagnostics.ts"
import type { Diagnostic } from "./diagnostics.ts"
import type { Driver, TransformOptions, TransformResult } from "./driver.ts"

export { definitionNames } from "./definition-names.ts"
export {
  decodeMappings,
  encodeMappings,
  fillStylesheetMap,
  inlineMapUrl,
  linkMap,
  readInlineMap,
  readMapComment,
} from "./stylesheet-map.ts"
export type { RawSourceMap } from "./stylesheet-map.ts"

/** The placeholder rule the stylesheet entry compiles to until the adapter replaces it. */
export const PLACEHOLDER = '.kirana-placeholder{--kirana:"stylesheet"}'
// `[^{}]`, not `[^}]`: a body never holds a brace, and excluding the opening one too keeps the
// match linear on a stylesheet with many unclosed `.kirana-placeholder{` (CodeQL js/polynomial-redos).
export const PLACEHOLDER_RULE = /\.kirana-placeholder\s*\{[^{}]*\}/

/**
 * A module to compile, including one a framework re-emits under a query: TanStack Start's route
 * splitting serves `route.tsx?tsr-split=component`, which would reach the browser uncompiled.
 */
export const SCRIPT = /\.[cm]?[jt]sx?(?:[?#]|$)/
/** `?raw`, `?url` and `?inline` ask for the file itself, not for a module. */
export const ASSET_QUERY = /[?&](url|raw|inline)\b/
/**
 * A module a plugin generates rather than reads from a file (`virtual:vite-rsc/css?…&lang.js`,
 * Rollup's `\0`-prefixed ids): it holds the plugin's own code, never a project's styles, though its
 * id can end in a script extension.
 */
export const VIRTUAL = /^(?:\0|virtual:)/
/** Installed packages are compiled by their own build, or consumed through a manifest (KRN-INT-008). */
export const NODE_MODULES = /[\\/]node_modules[\\/]/
/**
 * Source that can hold a style: imports Kirana, passes `sx`, reads a relation it imports
 * (`scope.within(…)`), or applies one's anchor (`scope.anchor`). The engine's
 * prefilter is exact.
 */
export const STYLE_BEARING =
  /@kirana-style\/|\bsx\s*[=:]|\.(?:within|parent|after|before|nearest)\s*\(|\.anchor(?![\w$])/

/** A script a project's styles are written in, by file name. */
export const SCRIPT_FILE = /\.[cm]?[jt]sx?$/

/** Directories that hold no source: installed packages, build output, tools' caches. */
export const SKIPPED = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
])

/** Every script under `directory`, without installed packages, build output, hidden folders or declarations. */
export function sources(directory: string, out: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name) && !entry.name.startsWith("."))
        sources(file, out)
    } else if (SCRIPT_FILE.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(file)
    }
  }
  return out
}

/**
 * Kirana's own packages that declare tokens or styles. An application compiles them from
 * `node_modules` as it compiles a listed library, without listing them: the evaluator already folds
 * their values as Kirana's (KRN-TOK-008), and a module of theirs that the application imports at
 * runtime would otherwise reach the browser with its `defineTokens()` calls uncompiled.
 */
export const KIRANA_LIBRARIES: readonly string[] = [
  "@kirana-style/preset-scales",
]

/** The installed packages an application compiles: Kirana's own, then its `libraries`. */
export function compiledLibraries(libraries: readonly string[]): string[] {
  return [...new Set([...KIRANA_LIBRARIES, ...libraries])]
}

/**
 * Whether a module is the application's to compile: anything outside `node_modules`, and inside it
 * only the packages listed in `libraries` (KRN-INT-008). The path is matched as
 * `node_modules/<name>/`, which holds for npm's, pnpm's and Bun's layouts alike, and for Yarn's
 * Plug'n'Play, whose zip archives hold each package as `node_modules/<name>/`.
 */
export function compilesModule(
  id: string,
  libraries: readonly string[]
): boolean {
  if (!NODE_MODULES.test(id)) return true
  const normalized = id.replaceAll("\\", "/")
  return libraries.some((name) => normalized.includes(`/node_modules/${name}/`))
}

/** Whether a host without its own filters should hand this module to the Driver. */
export function shouldCompile(
  id: string,
  code: string,
  libraries: readonly string[] = []
): boolean {
  return (
    SCRIPT.test(id) &&
    !ASSET_QUERY.test(id) &&
    !VIRTUAL.test(id) &&
    compilesModule(id, libraries) &&
    STYLE_BEARING.test(code)
  )
}

/** The module id without a query string. */
export function cleanId(id: string): string {
  return id.split("?", 1)[0]!
}

/**
 * A path as Vite writes module ids: with forward slashes, which a Windows path (`C:\app\x.css`) has
 * as backslashes. Nothing changes where the separator is already `/`.
 */
export function slashed(file: string, separator: string = path.sep): string {
  return separator === "\\" ? file.replaceAll("\\", "/") : file
}

/** Whether two module ids name the same file, one written by Node.js and one by the bundler. */
export function sameFile(
  a: string,
  b: string,
  separator: string = path.sep
): boolean {
  return slashed(a, separator) === slashed(b, separator)
}

/**
 * The URL a Vite dev server serves a file outside its root at: `/@fs/` and the path, which on
 * Windows starts with its drive letter (`/@fs/C:/app/x.css`).
 */
export function fsUrl(file: string, separator: string = path.sep): string {
  return `/@fs/${slashed(file, separator).replace(/^\/+/, "")}`
}

/**
 * The directory of an installed package as a project at `root` finds it, or undefined when it is not
 * installed. Node.js's `findPackageJSON` (22.14) finds a package whose `exports` leave out
 * `package.json`, which resolving `<name>/package.json` cannot. Where it is missing (Bun) or finds
 * nothing (a resolver it does not consult, as Yarn's Plug'n'Play), that path is resolved, and then
 * the nearest `node_modules` holding the package is looked for.
 */
export function packageDirectory(
  name: string,
  root: string,
  find: typeof nodeModule.findPackageJSON | undefined = (
    nodeModule as { findPackageJSON?: typeof nodeModule.findPackageJSON }
  ).findPackageJSON
): string | undefined {
  const base = path.join(root, "package.json")
  const attempts = [
    () => find?.(name, base),
    () => createRequire(base).resolve(`${name}/package.json`),
  ]
  // The real path, as Node.js resolves modules: the engine names a linked package's files by it.
  for (const attempt of attempts) {
    try {
      const file = attempt()
      if (file !== undefined) return realpathSync(path.dirname(file))
    } catch {
      // Not found this way.
    }
  }
  for (let directory = root; ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, "node_modules", name)
    if (existsSync(path.join(candidate, "package.json")))
      return realpathSync(candidate)
    if (path.dirname(directory) === directory) return undefined
  }
}

/**
 * Where `@kirana-style/core/stylesheet.css` resolves from a project root. Under Yarn's Plug'n'Play
 * it is Yarn's runtime that answers, which `yarn <command>` loads into Node.js, with a path inside
 * the package's zip archive that the bundler resolves the import to as well.
 */
export function stylesheetPath(root: string): string {
  return createRequire(path.join(root, "package.json")).resolve(
    "@kirana-style/core/stylesheet.css"
  )
}

/** A stylesheet with the placeholder rule replaced by the compiled one; undefined when it has none. */
export function fillStylesheet(
  source: string,
  css: string
): string | undefined {
  return PLACEHOLDER_RULE.test(source)
    ? source.replace(PLACEHOLDER_RULE, () => css)
    : undefined
}

/**
 * The name the real stylesheet takes in place of the placeholder asset: its own content hash for the
 * placeholder's.
 */
export function renameAsset(fileName: string, css: string): string {
  const hash = createHash("sha256").update(css).digest("base64url").slice(0, 8)
  const directory = path.posix.dirname(fileName)
  // Vite separates the hash with `-`, Astro with `.`: either is replaced, not appended to.
  const base = path.posix
    .basename(fileName, ".css")
    .replace(/[.-][\w-]{8}$/, "")
  return path.posix.join(directory, `${base}-${hash}.css`)
}

/** A diagnostic's source file read from the project root, for its line and column; undefined when unreadable. */
export function readSource(root: string, file: string): string | undefined {
  try {
    return readFileSync(path.resolve(root, file), "utf8")
  } catch {
    return undefined
  }
}

/** FNV-1a of a module's source: enough to tell "same text" from "new text". */
export function digestOf(text: string): number {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** The two things a host lets an adapter do with a diagnostic. */
export type ReportContext = {
  warn: (message: string) => void
  error: (message: string) => never
}

/**
 * Reports diagnostics the way every adapter does: warnings (and infos when asked) through the
 * host's warning channel, errors together as one failure. A host may compile a module twice (Vite's
 * client and SSR environments, webpack's server and client compilers) and end the build twice, so a
 * module's warnings print once per source text and the project's once per identical list; errors
 * fail every time. A hash stands in for the text, which would otherwise be a second copy in memory.
 */
export function createReporter(options: { reportInfo?: boolean } = {}) {
  const digests = new Map<string, number>()
  const project = new Set<string>()

  const report = (
    context: ReportContext,
    diagnostics: readonly Diagnostic[],
    sourceOf: (file: string) => string | undefined,
    warn: boolean
  ) => {
    const shown = diagnostics.filter(
      (diagnostic) =>
        diagnostic.severity === "error" ||
        (warn &&
          (diagnostic.severity === "warning" ||
            (options.reportInfo && diagnostic.severity === "info")))
    )
    const reports = formatDiagnostics(shown, sourceOf)
    const errors: string[] = []
    for (const [index, diagnostic] of shown.entries()) {
      if (diagnostic.severity === "error") errors.push(reports[index]!)
      else context.warn(reports[index]!)
    }
    if (errors.length) context.error(errors.join("\n\n"))
  }

  return {
    /** A module's diagnostics, after its transform. */
    module(
      context: ReportContext,
      file: string,
      code: string,
      diagnostics: readonly Diagnostic[]
    ) {
      // Only a module with something to report needs its text remembered, and forgetting it keeps
      // a later warning fresh: hashing every module's source was 10 ms of a 2 s build.
      if (diagnostics.length === 0) {
        digests.delete(file)
        return
      }
      const digest = digestOf(code)
      const fresh = digests.get(file) !== digest
      digests.set(file, digest)
      report(context, diagnostics, () => code, fresh)
    },
    /** The project's diagnostics, at the end of a build. */
    project(
      context: ReportContext,
      root: string,
      diagnostics: readonly Diagnostic[]
    ) {
      const key = JSON.stringify(diagnostics)
      report(
        context,
        diagnostics,
        (file) => readSource(root, file),
        !project.has(key)
      )
      project.add(key)
    },
  }
}

/** A diagnostic placed in its source, for a host that shows messages itself (esbuild). */
export type PlacedDiagnostic = {
  severity: Diagnostic["severity"]
  /** `message (name)`, as the ESLint plugin writes it. */
  text: string
  name: string
  /** The file as the diagnostic names it, relative to the project root; empty for the project. */
  file: string
  /** Where its span starts: line from 1, column from 0 in UTF-8 bytes, as esbuild counts. */
  line?: number
  column?: number
  /** The span's length in bytes, up to the end of its first line. */
  length?: number
  lineText?: string
  help: string[]
}

/**
 * The diagnostics a host shows, placed in their sources: errors, warnings, and infos when asked.
 * `sourceOf` gives the text of a file a diagnostic names; one it cannot read keeps no position.
 */
export function placeDiagnostics(
  diagnostics: readonly Diagnostic[],
  sourceOf: (file: string) => string | undefined,
  options: { reportInfo?: boolean } = {}
): PlacedDiagnostic[] {
  return diagnostics
    .filter(
      (diagnostic) => diagnostic.severity !== "info" || options.reportInfo
    )
    .map((diagnostic) => {
      const placed: PlacedDiagnostic = {
        severity: diagnostic.severity,
        text: `${diagnostic.message} (${diagnostic.name})`,
        name: diagnostic.name,
        file: diagnostic.file,
        help: diagnostic.help,
      }
      const source = diagnostic.file ? sourceOf(diagnostic.file) : undefined
      if (source === undefined) return placed
      // The engine counts UTF-8 bytes.
      const bytes = Buffer.from(source)
      const start = Math.min(diagnostic.span.start, bytes.length)
      const lineStart = bytes.subarray(0, start).lastIndexOf(10) + 1
      const newline = bytes.indexOf(10, start)
      const lineEnd = newline === -1 ? bytes.length : newline
      return {
        ...placed,
        line:
          bytes.subarray(0, lineStart).filter((byte) => byte === 10).length + 1,
        column: start - lineStart,
        length: Math.max(0, Math.min(diagnostic.span.end, lineEnd) - start),
        lineText: bytes.subarray(lineStart, lineEnd).toString(),
      }
    })
}

/** A file's modification time; undefined when there is none to read (deleted, or inside an archive). */
export function modifiedAt(file: string): number | undefined {
  try {
    return statSync(file).mtimeMs
  } catch {
    return undefined
  }
}

/** What handing changed files to the engine asks of a Driver. */
type Invalidates = Pick<Driver, "invalidate" | "remove">

/**
 * The files a session's transforms read from disk, each with its modification time when it was
 * first read, for a host that does not say which files changed (esbuild, Bun, Parcel, Turbopack's
 * loader). The engine keeps a file it read until it is invalidated (KRN-INT-009), so without this a
 * watch or dev session answers with the token values a module had when it was first compiled.
 */
export class FileChanges {
  /**
   * Each file read, and whether it has been invalidated since a module last read it: the engine then
   * reads it again when asked, and invalidating a file it holds nothing of makes it resolve every
   * import again.
   */
  readonly #files = new Map<string, { time: number; dropped: boolean }>()
  /** What each module's last transform read. */
  readonly #read = new Map<string, readonly string[]>()

  /**
   * Hands `driver` every one of `files` (by default every file recorded) changed since it was read:
   * invalidated, or removed when it is gone, as `@kirana-style/postcss` does with the project's
   * sources. Returns whether any had changed.
   */
  check(driver: Invalidates, files: Iterable<string> = this.#files.keys()) {
    let changed = false
    for (const file of files) {
      const known = this.#files.get(file)
      if (known === undefined) continue
      const time = modifiedAt(file)
      if (time === known.time) continue
      changed = true
      if (time === undefined) {
        this.#files.delete(file)
        this.#read.delete(file)
        driver.remove(file)
        continue
      }
      known.time = time
      if (!known.dropped) driver.invalidate(file)
      known.dropped = true
    }
    return changed
  }

  /** Notes what a module's transform read, the module included. */
  record(module: string, dependencies: readonly string[]): void {
    this.#read.set(module, dependencies)
    for (const file of [module, ...dependencies]) {
      const known = this.#files.get(file)
      if (known) {
        known.dropped = false
        continue
      }
      const time = modifiedAt(file)
      if (time !== undefined) this.#files.set(file, { time, dropped: false })
    }
  }

  /**
   * Compiles a module as the files it reads are now: what its last transform read is checked
   * before, and what it reads for the first time after, since another module may have read that
   * file before it changed; then it is compiled again.
   */
  async transform(
    driver: Invalidates,
    module: string,
    compile: () => Promise<TransformResult>
  ): Promise<TransformResult> {
    const before = this.#read.get(module) ?? []
    this.check(driver, before)
    let result = await compile()
    const checked = new Set(before)
    const fresh = result.dependencies.filter((file) => !checked.has(file))
    if (this.check(driver, fresh)) {
      // The first compile's styles are in the stylesheet already, and the second may change none.
      const { cssChanged } = result
      result = await compile()
      result.cssChanged ||= cssChanged
    }
    this.record(module, result.dependencies)
    return result
  }
}

/** The configuration file a Driver opened at `root` reads (`hostRoot`); undefined without one. */
export function configFileOf(root: string): string | undefined {
  return findConfigFile(hostRoot(path.resolve(root)))
}

/** What `kirana.config.*` is for a project root now: its file and modification time. Empty without one. */
export function configVersion(root: string): string {
  const file = configFileOf(root)
  return file === undefined ? "" : `${file}\n${modifiedAt(file)}`
}

/**
 * Imports `kirana.config.*` as it is on disk now. Node.js keeps every module it imported, and the
 * error of one that failed, by URL, so a Driver opened again after an edit would read the old
 * configuration: the configuration's URL carries the file's modification time. Other modules (a
 * framework's parser) keep their own URL, so they load once.
 */
export function importCurrent(load: ImportFile = importFile): ImportFile {
  return (url) => {
    if (!/\/kirana\.config\.[^/]+$/.test(url)) return load(url)
    return load(`${url}?t=${modifiedAt(fileURLToPath(url))}`)
  }
}

/**
 * A host's Driver for one project, opened when first asked for and kept across builds. It opens
 * again when the `kirana.config.*` it read was edited or deleted since (`refresh`, one `stat`, cheap
 * enough before every transform), and after an opening that failed, so a running watch or dev server
 * picks up an edited configuration, and fixing a broken one recovers without a restart.
 */
export class HostSession {
  readonly root: string
  readonly #open: () => Promise<Driver>
  #current:
    | {
        driver: Promise<Driver>
        /** The configuration file it read, and that file's modification time then. */
        file: string | undefined
        time: number | undefined
        changes: FileChanges
      }
    | undefined

  constructor(root: string, open: () => Promise<Driver>) {
    this.root = root
    this.#open = open
  }

  /** The configuration file the open Driver read, or the one it would read now; undefined without one. */
  get configFile(): string | undefined {
    return this.#current ? this.#current.file : configFileOf(this.root)
  }

  #opening() {
    if (this.#current) return this.#current
    const file = configFileOf(this.root)
    const current = {
      file,
      time: file === undefined ? undefined : modifiedAt(file),
      changes: new FileChanges(),
      driver: undefined as unknown as Promise<Driver>,
    }
    current.driver = this.#open().catch((error: unknown) => {
      if (this.#current === current) this.#current = undefined
      throw error
    })
    return (this.#current = current)
  }

  driver(): Promise<Driver> {
    return this.#opening().driver
  }

  /** Drops the Driver when the `kirana.config.*` it read changed since it opened; returns whether it did. */
  refresh(): boolean {
    const current = this.#current
    if (
      current?.file === undefined ||
      modifiedAt(current.file) === current.time
    )
      return false
    this.#current = undefined
    return true
  }

  /**
   * At a build's start: the Driver is dropped if the configuration changed, and otherwise told of
   * every file its transforms read that changed since (`FileChanges.check`).
   */
  async sync(): Promise<void> {
    if (this.refresh() || !this.#current) return
    const { driver, changes } = this.#current
    const opened = await driver.catch(() => undefined)
    if (opened) changes.check(opened)
  }

  /** Compiles a module off the host's thread, as the files it reads are now (`FileChanges.transform`). */
  async transform(
    file: string,
    code: string,
    options?: TransformOptions
  ): Promise<TransformResult> {
    const { driver, changes } = this.#opening()
    const opened = await driver
    return changes.transform(opened, file, () =>
      opened.transformAsync(file, code, options)
    )
  }
}
