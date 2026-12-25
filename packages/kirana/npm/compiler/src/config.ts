/**
 * Configuration loading (KRN-INT-001, KRN-CMP-013): the Driver evaluates `kirana.config.*` once
 * and hands the engine plain JSON.
 */
import { existsSync, readFileSync, statSync } from "node:fs"
import * as nodeModule from "node:module"
import { createRequire } from "node:module"
import type { LoadHookSync } from "node:module"
import path from "node:path"
import { pathToFileURL } from "node:url"

import type { KiranaConfig, UtilityGrammar } from "@kirana-style/core/config"

import {
  engineJson as toEngineJson,
  mergeGrammars as mergeEngineGrammars,
} from "./engine-json.ts"
import type { JsxMode } from "./engine-json.ts"

const CANDIDATES = [
  "kirana.config.ts",
  "kirana.config.mts",
  "kirana.config.js",
  "kirana.config.mjs",
  "kirana.config.json",
]

/**
 * `import()` where no bundler looks: webpack's persistent cache parses every module the Next.js
 * configuration loads and warns on every build about an `import()` of a non-literal ("Build
 * dependencies behind this expression are ignored"). The configuration is read at run time, never a
 * build dependency, so hiding the call loses nothing; it also keeps `vite-plus/pack` from rewriting it.
 */
export const importFile = new Function(
  "url",
  "return import(url)"
) as ImportFile

/** Loads a configuration module by file URL. */
export type ImportFile = (url: string) => Promise<unknown>

/** The configuration file in `root` itself, by the names Kirana reads. */
export function findConfigFile(root: string): string | undefined {
  return CANDIDATES.map((name) => path.join(root, name)).find((file) =>
    existsSync(file)
  )
}

/**
 * The nearest configuration file at or above `start` (a directory), as TypeScript finds a
 * `tsconfig.json`; undefined when no directory up to the file system's root has one.
 */
export function findConfigAbove(start: string): string | undefined {
  for (let directory = start; ; directory = path.dirname(directory)) {
    const file = findConfigFile(directory)
    if (file) return file
    if (path.dirname(directory) === directory) return undefined
  }
}

/**
 * The root a host's Driver compiles from: `root`, unless it has no configuration and sits in a
 * package whose root has one: Vite's `root` is often a folder of the package, while `kirana-style ui
 * init` writes `kirana.config.ts` beside `package.json`. The configuration's directory is
 * then the root, as `--config <file>` makes it, so the paths it names resolve from where it is.
 */
export function hostRoot(root: string): string {
  return hostConfig(root).root
}

/**
 * `hostRoot`, with the configuration file it found there, or none: the walk has looked for it
 * already, so a Driver that opens a session per file does not look again (`resolveFoundConfig`).
 */
export function hostConfig(start: string): { root: string; file?: string } {
  for (let directory = start; ; directory = path.dirname(directory)) {
    const file = findConfigFile(directory)
    if (file) return { root: directory, file }
    const top =
      existsSync(path.join(directory, "package.json")) ||
      path.dirname(directory) === directory
    if (top) return { root: start }
  }
}

/**
 * A configuration file that could not be loaded: which file, and what failed in it, instead of
 * Node.js's stack.
 */
export class ConfigLoadError extends Error {
  readonly file: string

  constructor(file: string, cause: unknown) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    const missing = /Cannot find (?:module|package) '([^']+)'/.exec(reason)?.[1]
    const relative =
      missing !== undefined &&
      path.isAbsolute(missing) &&
      path.extname(missing) === ""
    super(
      missing === undefined
        ? `loading ${file}: ${reason.split("\n")[0]}`
        : `loading ${file}: ${missing} not found` +
            (relative
              ? "; Node.js loads the configuration without a bundler, so its relative imports, and theirs, need their extension (`./states.ts`)"
              : "")
    )
    this.name = "ConfigLoadError"
    this.file = file
  }
}

/** An `import` or `export` statement at a line's start, which CommonJS cannot hold. */
const MODULE_SYNTAX = /^[ \t]*(?:import[ \t]*[\w{*"']|export[ \t])/m

/**
 * A `.ts` file Node.js reads as CommonJS, because its package says `"type": "commonjs"` (as
 * `npm init` writes), is loaded as an ES module when it has `import` or `export` statements: as
 * CommonJS it could only fail, and a package without `"type"` would load it so.
 */
export const moduleTypeScript: LoadHookSync = (url, context, nextLoad) => {
  const loaded = nextLoad(url, context)
  return loaded.format === "commonjs-typescript" &&
    MODULE_SYNTAX.test(String(loaded.source))
    ? { ...loaded, format: "module-typescript" }
    : loaded
}

type RegisterHooks = typeof nodeModule.registerHooks

/** Node.js's `registerHooks`; undefined on Bun and Deno. */
const REGISTER_HOOKS = (nodeModule as { registerHooks?: RegisterHooks })
  .registerHooks

/**
 * `moduleTypeScript` in Node.js's module hooks, which `import()` and `require()` both go through, so
 * the configuration and the files it imports load as they are written; `deregister` ends it. Bun
 * and Deno load TypeScript as written and have no `registerHooks`: nothing to do there.
 */
export function moduleHooks(register: RegisterHooks | undefined): {
  deregister: () => void
} {
  return register?.({ load: moduleTypeScript }) ?? { deregister: () => {} }
}

/** Runs `load` inside `moduleHooks`. */
async function asWritten<T>(load: () => T | Promise<T>): Promise<T> {
  const hooks = moduleHooks(REGISTER_HOOKS)
  try {
    return await load()
  } finally {
    hooks.deregister()
  }
}

/** `asWritten` for the synchronous loader. */
function asWrittenSync<T>(load: () => T): T {
  const hooks = moduleHooks(REGISTER_HOOKS)
  try {
    return load()
  } finally {
    hooks.deregister()
  }
}

/** A configuration module's default export, or a JSON file's content. */
function configOf(file: string, module: () => unknown): KiranaConfig {
  if (file.endsWith(".json"))
    return JSON.parse(readFileSync(file, "utf8")) as KiranaConfig
  return (module() as { default?: KiranaConfig }).default ?? {}
}

/** Finds and evaluates the configuration file in `root`, if any. */
export async function loadConfigFile(
  root: string,
  /** Tests pass `(url) => import(url)`: Vitest's module runner gives `Function` code no `import()`. */
  load: ImportFile = importFile
): Promise<{ file?: string; config: KiranaConfig }> {
  const file = findConfigFile(root)
  if (!file) return { config: {} }
  return { file, config: await loadConfig(file, load) }
}

/** Evaluates one configuration file; a failure is a `ConfigLoadError` naming it. */
async function loadConfig(
  file: string,
  load: ImportFile
): Promise<KiranaConfig> {
  try {
    const module = file.endsWith(".json")
      ? undefined
      : await asWritten(() => importOrRequire(file, load))
    return configOf(file, () => module)
  } catch (error) {
    throw new ConfigLoadError(file, error)
  }
}

/**
 * The configuration module, by `import()`, or by `require()` where the host gives `Function` code
 * no `import()`: a CommonJS project whose bundler `require()`s Kirana's ES-module loader (webpack's
 * loader runner in Docusaurus) fails with `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING`. `require()`
 * reads ES modules and strips TypeScript on current Node.js, as `resolveConfigSync` relies on.
 */
export async function importOrRequire(
  file: string,
  load: ImportFile
): Promise<unknown> {
  try {
    return await load(pathToFileURL(file).href)
  } catch (error) {
    if (
      (error as { code?: string }).code !==
      "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING"
    )
      throw error
    return createRequire(file)(file)
  }
}

/** A configuration resolved for the engine. */
export type ResolvedConfig = {
  /** The file it was loaded from, if any. */
  file?: string | undefined
  json: string
  /** Whether the file has `ui` settings, which the engine's JSON leaves out. */
  ui: boolean
}

/** The JSON the engine receives: file configuration, overridden key by key by inline options. */
export async function resolveConfig(
  root: string,
  inline?: KiranaConfig,
  load?: ImportFile
): Promise<ResolvedConfig> {
  return resolveFoundConfig(root, findConfigFile(root), inline, load)
}

/** `resolveConfig` for a root whose configuration file, `file` or none, was looked for already. */
export async function resolveFoundConfig(
  root: string,
  file: string | undefined,
  inline: KiranaConfig = {},
  load: ImportFile = importFile
): Promise<ResolvedConfig> {
  const config = file ? await loadConfig(file, load) : {}
  return {
    file,
    json: engineJson(root, config, inline),
    ui: config.ui !== undefined,
  }
}

/**
 * `resolveConfig` for one configuration file (`kirana-style check --config <file>`): its directory
 * is the root.
 */
export async function resolveConfigFile(
  file: string,
  load: ImportFile = importFile
): Promise<ResolvedConfig & { file: string }> {
  const root = path.dirname(file)
  const config = await loadConfig(file, load)
  return {
    file,
    json: engineJson(root, config, {}),
    ui: config.ui !== undefined,
  }
}

/**
 * `resolveConfig` for hosts whose hooks are synchronous (Jest's `process`): the configuration module
 * is loaded with `require()`, which reads ES modules and strips TypeScript on current Node.js.
 */
export function resolveConfigSync(
  root: string,
  inline?: KiranaConfig,
  load?: (file: string) => unknown
): { file?: string | undefined; json: string } {
  return resolveFoundConfigSync(root, findConfigFile(root), inline, load)
}

/** `resolveConfigSync` for a root whose configuration file, `file` or none, was looked for already. */
export function resolveFoundConfigSync(
  root: string,
  file: string | undefined,
  inline: KiranaConfig = {},
  load: (file: string) => unknown = createRequire(import.meta.url)
): { file?: string | undefined; json: string } {
  const config = file
    ? configOf(file, () => asWrittenSync(() => load(file)))
    : {}
  return { file, json: engineJson(root, config, inline) }
}

/** The engine's JSON for a project on disk: `jsx` detected from its `tsconfig.json`. */
function engineJson(
  root: string,
  config: KiranaConfig,
  inline: KiranaConfig
): string {
  return toEngineJson(root, config, inline, {
    // Detected only when the configuration names none: a named mode wins.
    jsx: ({ ...config, ...inline }.jsx ?? detectJsx(root)) as
      | JsxMode
      | undefined,
    resolveModule: path.resolve,
  })
}

/** `mergeGrammars` with relative scale modules resolved by Node.js's `path.resolve`. */
export function mergeGrammars(
  grammars: readonly (UtilityGrammar | undefined)[],
  root: string
): UtilityGrammar | undefined {
  return mergeEngineGrammars(grammars, root, path.resolve)
}

/**
 * `jsxImportSource` values that mean a framework other than React. Solid 2's JSX is its DOM
 * runtime's, and its hyperscript's a package of its own.
 */
const JSX_SOURCES: Readonly<Record<string, "preact" | "solid" | "qwik">> = {
  preact: "preact",
  "solid-js": "solid",
  "solid-js/h": "solid",
  "@solidjs/web": "solid",
  "@solidjs/h": "solid",
  "@qwik.dev/core": "qwik",
  "@builder.io/qwik": "qwik",
}

/** The end of the JSON string that opens at `start`, past its escapes: the closing quote's index. */
function stringEnd(text: string, start: number): number {
  let at = start + 1
  for (; at < text.length && text[at] !== '"'; at++) if (text[at] === "\\") at++
  return at
}

/**
 * JSON with comments and trailing commas, as `tsconfig.json` is written: comments out, then commas
 * before a closing bracket, each in one pass that keeps strings as they are, so no input makes it
 * slow (a regular expression for it backtracks).
 */
export function readJsonc(text: string): unknown {
  let bare = ""
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '"') {
      const end = stringEnd(text, at)
      bare += text.slice(at, end + 1)
      at = end
    } else if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at)
      at = end < 0 ? text.length : end - 1
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2)
      at = end < 0 ? text.length : end + 1
    } else bare += text[at]
  }
  let json = ""
  for (let at = 0; at < bare.length; at++) {
    if (bare[at] === '"') {
      const end = stringEnd(bare, at)
      json += bare.slice(at, end + 1)
      at = end
      continue
    }
    if (bare[at] === ",") {
      let next = at + 1
      while (next < bare.length && /\s/.test(bare[next]!)) next++
      if (bare[next] === "}" || bare[next] === "]") continue
    }
    json += bare[at]
  }
  return JSON.parse(json)
}

/** Reads a file: from disk, or as planned changes leave it. Undefined when there is none. */
export type ReadFile = (file: string) => string | undefined

const fromDisk: ReadFile = (file) =>
  existsSync(file) && statSync(file).isFile()
    ? readFileSync(file, "utf8")
    : undefined

/** `file`, else `file.json` unless it ends so already, whichever can be read first, as TypeScript tries them. */
const jsonFile = (file: string, read: ReadFile) =>
  [file, ...(file.endsWith(".json") ? [] : [`${file}.json`])].find(
    (candidate) => read(candidate) !== undefined
  )

/**
 * The tsconfig a package specifier in `extends` names, from the nearest `node_modules` at or above
 * `from` that has it: the package's `tsconfig.json`, or the subpath named, with or without `.json`
 * (`@tsconfig/strictest/tsconfig.json`, `astro/tsconfigs/strict`). A package's `exports` and
 * `tsconfig` fields are not read: published tsconfigs sit at the paths they are named by.
 */
function packageTsconfig(
  specifier: string,
  from: string,
  read: ReadFile
): string | undefined {
  const parts = specifier.split("/")
  const length = specifier.startsWith("@") ? 2 : 1
  const subpath = parts.slice(length).join("/") || "tsconfig.json"
  for (let directory = from; ; directory = path.dirname(directory)) {
    const found = jsonFile(
      path.join(directory, "node_modules", ...parts.slice(0, length), subpath),
      read
    )
    if (found) return found
    if (path.dirname(directory) === directory) return undefined
  }
}

/**
 * The files a tsconfig's `extends` names, resolved as TypeScript resolves them, in the order
 * they apply, a later one over an earlier: one name or an array of them, each a path from the
 * tsconfig's folder (`./`, `../` or absolute, with or without `.json`) or a package
 * (`packageTsconfig`). One that cannot be found is left out.
 */
export function tsconfigExtends(
  file: string,
  extended: unknown,
  read: ReadFile = fromDisk
): string[] {
  const directory = path.dirname(file)
  return (Array.isArray(extended) ? extended : [extended]).flatMap((name) => {
    if (typeof name !== "string") return []
    const found =
      path.isAbsolute(name) || /^\.\.?[\\/]/.test(name)
        ? jsonFile(path.resolve(directory, name), read)
        : packageTsconfig(name, directory, read)
    return found === undefined ? [] : [found]
  })
}

/** A tsconfig as TypeScript reads it: its compiler options, and every file they were read from. */
export type Tsconfig = {
  compilerOptions: Record<string, unknown>
  /** The tsconfig itself, then each file it extends, depth first. */
  files: string[]
}

/**
 * A tsconfig as `tsc --showConfig` gives it: its `compilerOptions` over those of what it
 * `extends`, each extended file read the same way. Undefined when it cannot be read; JSON with
 * comments and trailing commas (`readJsonc`). An extended file that cannot be found is left out, and
 * one already being read, a cycle, is not read again.
 */
export function readTsconfig(
  file: string,
  read: ReadFile = fromDisk,
  reading: ReadonlySet<string> = new Set()
): Tsconfig | undefined {
  const text = reading.has(file) ? undefined : read(file)
  if (text === undefined) return undefined
  const config = readJsonc(text) as {
    extends?: unknown
    compilerOptions?: Record<string, unknown>
  }
  const inner = new Set(reading).add(file)
  const files = [file]
  let compilerOptions: Record<string, unknown> = {}
  for (const base of tsconfigExtends(file, config.extends, read)) {
    const found = readTsconfig(base, read, inner)
    if (found === undefined) continue
    compilerOptions = { ...compilerOptions, ...found.compilerOptions }
    files.push(...found.files)
  }
  return {
    compilerOptions: { ...compilerOptions, ...config.compilerOptions },
    files,
  }
}

/**
 * Whether a tsconfig's `include` takes `file`, relative and with forward slashes, as TypeScript
 * reads it: `*` within a folder, `**` across folders, a last segment without a wildcard or an
 * extension as everything in that folder, and a pattern without an extension as scripts only. `./`
 * and `${configDir}/` name the tsconfig's own folder.
 */
export function compiles(include: readonly string[], file: string): boolean {
  return include.some((entry) => {
    const pattern =
      entry.replace(/^(?:\.|\$\{configDir\})(?:\/|$)/, "").replace(/\/$/, "") ||
      "**/*"
    const last = pattern.split("/").at(-1)!
    const extension = /\.\w+$/.test(last)
    const glob = extension || last.includes("*") ? pattern : `${pattern}/**/*`
    const source = glob
      .split("/")
      .map((segment) =>
        segment === "**"
          ? "(?:[^/]+/)*"
          : `${segment.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}/`
      )
      .join("")
    return (
      new RegExp(`^${source.slice(0, -1)}$`).test(file) &&
      (extension || /\.[cm]?[jt]sx?$/.test(file))
    )
  })
}

/**
 * The `jsx` mode `tsconfig.json`'s `compilerOptions.jsxImportSource` implies (KRN-INT-004), with what
 * it `extends` read as TypeScript reads it, and the tsconfig files read. The mode is
 * undefined for React and when there is no readable `tsconfig.json`.
 */
export function jsxDetection(root: string): {
  jsx?: "preact" | "solid" | "qwik" | undefined
  files: string[]
} {
  try {
    const found = readTsconfig(path.join(root, "tsconfig.json"))
    const source = found?.compilerOptions.jsxImportSource
    return {
      jsx: typeof source === "string" ? JSX_SOURCES[source] : undefined,
      files: found?.files ?? [],
    }
  } catch {
    return { files: [] }
  }
}

/** `jsxDetection`'s mode alone. */
export function detectJsx(
  root: string
): "preact" | "solid" | "qwik" | undefined {
  return jsxDetection(root).jsx
}
