/**
 * The Driver (KRN-INT-001): owns configuration, the compiler session and change tracking.
 * Host adapters only translate their host's API into these calls.
 */
import path from "node:path"
import { clearTimeout, setTimeout } from "node:timers"

import MagicString from "magic-string"
import type { SourceMap } from "magic-string"

import type { KiranaConfig } from "@kirana-style/core/config"

import {
  hostConfig,
  importFile,
  resolveFoundConfig,
  resolveFoundConfigSync,
} from "./config.ts"
import type { ImportFile } from "./config.ts"
import type { Diagnostic } from "./diagnostics.ts"
import type {
  DesignSystemExport,
  RelationInfo,
  Site,
  TailwindLowering,
  TokenInfo,
  TraceAnswer,
  TraceQuery,
} from "./inspect.ts"
import { parseDiagnostics } from "./diagnostics.ts"
import type { Engine, NativeBinding } from "./native.ts"
import { engineOf, loadNative } from "./native.ts"
import { compiledLibraries, compilesModule } from "./host.ts"
import { compileComponent, moduleAnchors, withoutAnchors } from "./sfc.ts"

export type DriverOptions = {
  /** Project root; defaults to the current working directory. */
  root?: string | undefined
  /** Options that override `kirana.config.*`. */
  config?: KiranaConfig | undefined
  /** The native binding (tests inject one). */
  native?: NativeBinding | undefined
  /**
   * How `kirana.config.*` and framework parsers are imported (tests; see `loadConfigFile`: Vitest's
   * module runner gives the default no `import()`).
   */
  importModule?: ImportFile | undefined
}

/** How the stylesheet's source map is written (`Driver.stylesheet`). */
export type StylesheetMapOptions = {
  /**
   * The folder the map names its sources from: the one the map, or the stylesheet that holds it
   * inline, is served from, so a browser finds them. Default: the project root.
   */
  sourcesFrom?: string | undefined
  /** The stylesheet's name, which the map gives as its `file`. */
  file?: string | undefined
}

/** How one module is compiled. */
export type TransformOptions = {
  /** Whether to build the source map; `true` unless the host writes none. */
  map?: boolean | undefined
}

export type TransformResult = {
  code?: string | undefined
  map?: string | undefined
  diagnostics: Diagnostic[]
  cssChanged: boolean
  dependencies: string[]
}

/**
 * How long after the last call into the engine the Driver gives its freed memory back (D-123): a
 * dev server compiles a module per save, and the editor saves again within a second while typing.
 */
const RELEASE_AFTER_MS = 1000

/**
 * How many modules one call into the engine takes (`transformAsync`). A bundler hands over about a
 * thousand in a turn of the event loop; in batches of this size the engine compiles one while the
 * Driver hands on the results of the one before, instead of waiting for the whole turn's.
 */
const BATCH = 256

/**
 * The pending release, a second after the last call into the engine by any Driver: the release is
 * the process's (every session's allocator at once), so one timer serves every Driver, re-armed by
 * each call. A Driver per build, as a benchmark opens them, would otherwise leave a timer per
 * Driver, each releasing the whole allocator while later builds run.
 */
let idle: ReturnType<typeof setTimeout> | undefined

/** A transform result as the engine returns it. */
type NativeResult = {
  code?: string | null
  map?: string | null
  diagnostics: string
  cssChanged: boolean
  dependencies: string[]
  reused: boolean
  reusable: boolean
  began: number
  ended: number
}

/** One `transformAsync`, waiting for the engine's answer with the others of its event-loop turn. */
type Pending = {
  id: string
  text: string
  map: boolean
  resolve: (result: NativeResult) => void
  reject: (error: unknown) => void
}

/** A transform the Driver answers again itself, for the source it was made of. */
type Answer = {
  code: string
  map: boolean
  result: TransformResult
}

/** A native transform result as the Driver hands it on. */
function toResult(result: NativeResult): TransformResult {
  return {
    code: result.code ?? undefined,
    map: result.map ?? undefined,
    diagnostics: parseDiagnostics(result.diagnostics),
    cssChanged: result.cssChanged,
    dependencies: result.dependencies,
  }
}

export class Driver {
  /**
   * The project root: the one asked for, or the package root above it that holds the configuration
   * (`hostRoot`). Project diagnostics name their files from it.
   */
  readonly root: string
  readonly configFile: string | undefined
  /** The class-name prefix (`names.prefix`). */
  readonly prefix: string
  /** The attribute `props()` returns classes under (`jsx`: `className`, or `class`). */
  readonly classAttribute: string
  /** Which engine compiles: the native addon, or the WASI fallback (KRN-INT-006). */
  readonly engine: Engine
  /**
   * Installed packages compiled as the application's own (KRN-INT-008): Kirana's own style
   * packages (`KIRANA_LIBRARIES`), then the configuration's `libraries`.
   */
  readonly libraries: readonly string[]
  /** The class map's modules (`classes.modules`), absolute; empty without one (D-069). */
  readonly classModules: readonly string[]
  readonly #compiler: InstanceType<NativeBinding["Compiler"]>
  readonly #import: ImportFile
  /** Each component's block modules, by component file (Vue, Svelte, Astro). */
  readonly #components = new Map<string, string[]>()
  /** The component of each block module: `invalidate` names a block by it without a scan. */
  readonly #owners = new Map<string, string>()
  /**
   * The answers the engine would give again, by module (`reuseTransforms`). Asking the engine
   * copies the whole module across Node-API and its result back, the diagnostics through JSON: an
   * editor, a watcher or a build's second environment that sends an unchanged module again is
   * answered here. Each was kept at `#epoch`.
   */
  readonly #answers = new Map<string, Answer>()
  /**
   * The latest hash epoch the engine has reported (`Transformed::began`, `ended`). A file the
   * session knew changing moves it on, and drops every answer; a compile that changes no hash does
   * not.
   */
  #epoch = 0
  /**
   * Moves on with every call that may change what the engine answers without moving the epoch (a
   * removal, a dense mark, a check): a transform asked before it is not kept.
   */
  #generation = 0
  /**
   * The engine's transforms in flight, by module, and the modules two of them overlapped for: which
   * of two finished last in the engine is unknown, so neither is kept.
   */
  readonly #flying = new Map<string, number>()
  readonly #overlapped = new Set<string>()
  /** The transforms of this turn of the event loop, asked of the engine together (`#flush`). */
  #pending: Pending[] = []
  /** Whether `markDense` has started the dense build. */
  #dense = false
  /** The last dense stylesheet `finishedStylesheet` gave, and the text it was renamed from. */
  #renamed: { css: string; written: string } | undefined

  private constructor(
    root: string,
    configFile: string | undefined,
    compiler: InstanceType<NativeBinding["Compiler"]>,
    prefix: string,
    classAttribute: string,
    load: ImportFile,
    engine: Engine,
    libraries: readonly string[],
    classModules: readonly string[]
  ) {
    this.root = root
    this.configFile = configFile
    this.prefix = prefix
    this.classAttribute = classAttribute
    this.engine = engine
    this.libraries = compiledLibraries(libraries)
    this.classModules = classModules
    this.#compiler = compiler
    this.#import = load
  }

  /** Loads configuration and opens a session; invalid configuration throws with diagnostics. */
  static async create(options: DriverOptions = {}): Promise<Driver> {
    // Absolute, so the configuration module, the engine and the class map resolve from it alike.
    const { root, file: found } = hostConfig(
      path.resolve(options.root ?? process.cwd())
    )
    const { file, json } = await resolveFoundConfig(
      root,
      found,
      options.config,
      options.importModule
    )
    return Driver.#open(root, file, json, options)
  }

  /**
   * `create` for hosts whose hooks are synchronous (Jest's `process`): the configuration module is
   * loaded with `require()`.
   */
  static createSync(
    options: DriverOptions & { requireModule?: (file: string) => unknown } = {}
  ): Driver {
    // Absolute, so the configuration module, the engine and the class map resolve from it alike.
    const { root, file: found } = hostConfig(
      path.resolve(options.root ?? process.cwd())
    )
    const { file, json } = resolveFoundConfigSync(
      root,
      found,
      options.config,
      options.requireModule
    )
    return Driver.#open(root, file, json, options)
  }

  static #open(
    root: string,
    file: string | undefined,
    json: string,
    options: DriverOptions
  ): Driver {
    const native = options.native ?? loadNative()
    const resolved = JSON.parse(json) as {
      names?: { prefix?: string }
      jsx?: string
      libraries?: string[]
      classes?: { modules: string[] }
    }
    return new Driver(
      root,
      file,
      new native.Compiler(json),
      resolved.names?.prefix ?? "k",
      (resolved.jsx ?? "react") === "react" ? "className" : "class",
      options.importModule ?? importFile,
      engineOf(native),
      resolved.libraries ?? [],
      (resolved.classes?.modules ?? []).map((module) =>
        path.resolve(root, module)
      )
    )
  }

  /**
   * Compiles one module (KRN-CMP-007). `map: false` leaves its source map out: a host that writes
   * none (a build without source maps, a linter, a stylesheet-only host) asks for none, since the
   * map copies the whole module and is about a tenth of a compile. An Angular component or an Ember
   * template tag is compiled with the anchors its template names (`moduleAnchors`).
   */
  transform(
    id: string,
    code: string,
    options: TransformOptions = {}
  ): TransformResult {
    const map = options.map ?? true
    const kept = this.#answered(id, code, map)
    if (kept) return kept
    const generation = this.#asking(id)
    const appended = moduleAnchors(id, code)
    const text = code + appended
    return this.#settle(
      id,
      code,
      appended,
      map,
      generation,
      this.#compiler.transform(id, text, options.map)
    )
  }

  /**
   * `transform` on a worker thread, so a bundler that runs module hooks concurrently compiles
   * modules in parallel. The modules asked for in one turn of the event loop go to the engine
   * together: a bundler hands over hundreds in a turn, and each crossing into the engine costs a
   * worker's wake and a context switch, so a build of ten thousand modules crosses a few times
   * instead of ten thousand (KRN-CMP-009). The WASI engine compiles on the calling thread, as
   * `transform` does.
   */
  async transformAsync(
    id: string,
    code: string,
    options: TransformOptions = {}
  ): Promise<TransformResult> {
    if (this.engine !== "native") return this.transform(id, code, options)
    const map = options.map ?? true
    const kept = this.#answered(id, code, map)
    if (kept) return kept
    const generation = this.#asking(id)
    const appended = moduleAnchors(id, code)
    const text = code + appended
    return this.#settle(
      id,
      code,
      appended,
      map,
      generation,
      await this.#queued(id, text, map)
    )
  }

  /** The engine's transform of a module, asked with the others of this turn of the event loop. */
  #queued(id: string, text: string, map: boolean): Promise<NativeResult> {
    return new Promise((resolve, reject) => {
      if (this.#pending.length === 0) setImmediate(() => this.#flush())
      const failed = (error: unknown) => {
        this.#landed(id)
        reject(error)
      }
      this.#pending.push({ id, text, map, resolve, reject: failed })
    })
  }

  /**
   * Asks the engine for the pending transforms, one call per source map setting; each promise
   * settles in order, so an answer is kept or dropped as it is when the engine is asked one at a
   * time.
   */
  #flush(): void {
    const pending = this.#pending.splice(0)
    for (const map of [true, false]) {
      const alike = pending.filter((entry) => entry.map === map)
      for (let start = 0; start < alike.length; start += BATCH) {
        const batch = alike.slice(start, start + BATCH)
        this.#compiler
          .transformManyAsync(
            batch.map(({ id, text }) => ({ id, code: text })),
            map
          )
          .then(
            (results) => {
              batch.forEach((entry, index) => entry.resolve(results[index]!))
            },
            (error: unknown) => {
              for (const entry of batch) entry.reject(error)
            }
          )
      }
    }
  }

  /**
   * The engine's answer to this module, when the Driver holds it: the same source and source map
   * setting, and no file the session knew changed since. It is the engine's own reused transform,
   * with the stylesheet unchanged. It is looked up by the source as the host gave it, before the
   * template's anchors are looked for: that scan reads the whole module, which would make an
   * unchanged module's answer cost time in proportion to its size. A template in another file
   * changes the answer only through `invalidate`, which drops it.
   */
  #answered(
    id: string,
    code: string,
    map: boolean
  ): TransformResult | undefined {
    const answer = this.#answers.get(id)
    if (answer === undefined || answer.code !== code || answer.map !== map)
      return undefined
    const { result } = answer
    return {
      ...result,
      cssChanged: false,
      diagnostics: [...result.diagnostics],
      dependencies: [...result.dependencies],
    }
  }

  /** Notes a transform of `id` asked of the engine; returns the generation it is asked in. */
  #asking(id: string): number {
    const flying = this.#flying.get(id) ?? 0
    if (flying > 0) this.#overlapped.add(id)
    this.#flying.set(id, flying + 1)
    return this.#generation
  }

  /** Notes a transform of `id` back from the engine; returns whether no other overlapped it. */
  #landed(id: string): boolean {
    const alone = !this.#overlapped.has(id)
    const flying = this.#flying.get(id)! - 1
    if (flying > 0) this.#flying.set(id, flying)
    else {
      this.#flying.delete(id)
      this.#overlapped.delete(id)
    }
    return alone
  }

  /**
   * Hands an engine transform on, the template's anchors cut from it (`appended`), keeping it to
   * answer again when the engine would reuse it (D-085): it is reusable, the hash epoch did not
   * move while it ran and is the latest seen, no other transform of the module ran beside it, and
   * nothing that drops every answer happened meanwhile. A later epoch drops every answer: a file
   * the session knew changed, and any answer may have read it. A compile that moves no epoch
   * changes no answer the engine would give, so it drops none: the engine reuses a transform while
   * every file it read has the hash it had, and otherwise only an invalidation or a removal takes a
   * module's transform back, which `invalidate` and `remove` drop here too.
   */
  #settle(
    id: string,
    code: string,
    appended: string,
    map: boolean,
    generation: number,
    native: NativeResult
  ): TransformResult {
    const result = withoutAnchors(toResult(native), code, appended)
    const alone = this.#landed(id)
    if (!native.reused) this.#used()
    if (native.ended > this.#epoch) {
      this.#epoch = native.ended
      this.#answers.clear()
    }
    if (
      native.reusable &&
      alone &&
      generation === this.#generation &&
      native.began === this.#epoch &&
      native.ended === this.#epoch
    )
      this.#answers.set(id, { code, map, result })
    else this.#answers.delete(id)
    return result
  }

  /** The engine may have changed: no answer the Driver holds is current until asked again. */
  #changed(): void {
    this.#answers.clear()
    this.#generation += 1
    this.#used()
  }

  /**
   * The engine compiled or wrote something: what it freed goes back to the system once the session
   * has been idle for a second (D-123).
   */
  #used(): void {
    clearTimeout(idle)
    idle = setTimeout(() => this.releaseMemory(), RELEASE_AFTER_MS).unref()
  }

  /**
   * Gives the memory the native engine freed back to the system (D-123). Its allocator keeps freed
   * pages to reuse them, which is where its speed comes from, so a session that stays open would
   * hold them. The Driver calls this a second after the last compile, invalidation, removal or
   * stylesheet, on a timer that keeps no process alive; a host that knows its session went idle (a
   * watch build's `buildEnd`) calls it at once. A no-op on the WASI engine.
   */
  releaseMemory(): void {
    clearTimeout(idle)
    idle = undefined
    this.#compiler.releaseMemory()
  }

  /** Whether a module is this application's to compile (its own, or a listed library's). */
  compiles(id: string): boolean {
    return compilesModule(id, this.libraries)
  }

  /**
   * Compiles a Vue, Svelte or Astro component (`design-notes/sfc-masking.md`): its script blocks as
   * modules of their own, its `sx` bindings into runtime spreads. `map: false` leaves the
   * component's source map out, as `transform` does. A block's own map is never built: the
   * component's map is made from the component's edits, and the block's code is the same either way.
   */
  async transformComponent(
    file: string,
    source: string,
    options: TransformOptions = {}
  ): Promise<TransformResult> {
    const result = await compileComponent({
      file,
      source,
      root: this.root,
      prefix: this.prefix,
      classAttribute: this.classAttribute,
      compile: (id, code) => this.transform(id, code, { map: false }),
      map: options.map,
      load: this.#import,
    })
    // A block that is gone (a removed `<script setup>`) leaves the build graph.
    for (const id of this.#components.get(file) ?? []) {
      if (!result.modules.includes(id)) {
        this.#changed()
        this.#compiler.remove(id)
        this.#owners.delete(id)
      }
    }
    this.#components.set(file, result.modules)
    for (const id of result.modules) this.#owners.set(id, file)
    const { modules: _, ...rest } = result
    return rest
  }

  /**
   * The stylesheet for every module compiled so far. A finished bundle uses `finishedStylesheet`.
   * With `map`, also its source map (KRN-OUT-012), as JSON, as a module's map is: each rule maps to
   * the `css()`, `sx` or recipe site that produced it, and a token's declaration to its entry.
   */
  stylesheet(minify: boolean): string
  stylesheet(
    minify: boolean,
    options: { map: StylesheetMapOptions }
  ): { css: string; map: string }
  stylesheet(
    minify: boolean,
    options?: { map: StylesheetMapOptions }
  ): string | { css: string; map: string } {
    this.#used()
    const css = this.#compiler.stylesheet(minify)
    if (options === undefined) return css
    return { css, map: this.sourceMap(css, options.map) }
  }

  /**
   * Compiles each module once for the session: a transform of a module whose source, and every
   * file its evaluation read, are unchanged returns the previous result. A build compiles the same
   * modules for the client and again for the server, and a dev server or a watch build sends
   * unchanged ones again. A module that missed an import is compiled each time, as without
   * reuse, since a file created later could be the one it names.
   */
  reuseTransforms(): void {
    this.#compiler.reuseTransforms()
  }

  /**
   * From now on every entry records where its key was written, so `stylesheet(…, { map })` maps
   * each rule to the property key that wrote it rather than to the site that applies it
   * (KRN-OUT-012). Call it before the first transform: a module compiled before records it from its
   * next compile.
   */
  recordWritten(): void {
    this.#changed()
    this.#compiler.recordWritten()
  }

  /**
   * Starts a dense build (D-084): from now on every module marks the names the compiler writes into
   * it, and `dense` renames those and nothing else. Call it before the first transform. A build
   * that calls it once per environment starts the dense build once: the answers the Driver keeps
   * from the first environment stay current for the next.
   */
  markDense(): void {
    if (this.#dense) return
    this.#dense = true
    this.#changed()
    this.#compiler.markDense()
  }

  /**
   * The stylesheet of a finished bundle (D-086): a variable token that only code names, and no rule
   * reads, is written when `named` holds it (every token the bundle's chunks and other stylesheets
   * still name) or it is declared `runtime: true`. Also returns the tokens left out, which a later
   * chunk must not name. With `dense`, in dense names (D-084), definitions included: one without a
   * code yet gets one unless `named` holds it.
   */
  finishedStylesheet(
    named: Iterable<string>,
    dense = false
  ): { css: string; pruned: { variable: string; identity: string }[] } {
    const list = [...named]
    const { css, pruned } = this.#compiler.finishedStylesheet(true, list)
    if (!dense) return { css, pruned }
    const renamed = this.#compiler.denseStylesheet(css, list)
    this.#renamed = { css: renamed, written: css }
    return { css: renamed, pruned }
  }

  /**
   * `finishedStylesheet` as it stands for `named`, changing nothing: with `dense`, in the codes
   * given so far, a definition that has none under its full name. A host hashes it into the name of
   * a chunk that names the stylesheet, which is settled before the bundle's other assets exist for
   * `finishedStylesheet` to read.
   */
  stylesheetSoFar(named: Iterable<string>, dense = false): string {
    const { css } = this.#compiler.finishedStylesheet(true, [...named])
    return dense ? this.#compiler.denseRename(css) : css
  }

  /**
   * The source map of `css`, a stylesheet this session wrote (`stylesheet`, `finishedStylesheet`),
   * as JSON (KRN-OUT-012), as `stylesheet(…, { map })` gives it. The last dense stylesheet
   * `finishedStylesheet` gave maps through the text it was renamed from, which names each rule's
   * atom as the session knows it (D-084).
   */
  sourceMap(css: string, options: StylesheetMapOptions = {}): string {
    this.#used()
    const { sourcesFrom = this.root, file } = options
    const renamed = this.#renamed
    return renamed?.css === css
      ? this.#compiler.denseStylesheetSourceMap(
          css,
          renamed.written,
          sourcesFrom,
          file
        )
      : this.#compiler.stylesheetSourceMap(css, sourcesFrom, file)
  }

  /**
   * `code` with dense names (D-084) and, when `map`, a source map of the renaming, or `undefined`
   * when it names no Kirana class. Codes are assigned on first sight and kept for the session, so a
   * chunk renamed early stays valid while later modules compile. `source` is the name the map gives
   * the input. A build that writes no map asks for none, and the engine then renames the
   * chunk in one pass rather than sending every edit here: 1.7 instead of 6.6 ms on a module of a
   * thousand components (16,000 edits).
   */
  dense(
    code: string,
    source: string,
    map = true
  ): { code: string; map?: SourceMap } | undefined {
    if (!map) {
      const renamed = this.#compiler.denseChunk(code)
      return renamed === null ? undefined : { code: renamed }
    }
    const { starts, ends, texts } = this.#compiler.denseEdits(code)
    if (starts.length === 0) return undefined
    const magic = new MagicString(code)
    starts.forEach((start, index) =>
      magic.overwrite(start, ends[index]!, texts[index]!)
    )
    return {
      code: magic.toString(),
      map: magic.generateMap({
        source,
        hires: "boundary",
        includeContent: true,
      }),
    }
  }

  /**
   * `text`, another stylesheet of a finished bundle, with every definition that has a dense code
   * renamed (D-084), or `undefined` when it names none. Codes are given before the bundle's other
   * files are seen, so a stylesheet another plugin adds follows them.
   */
  denseAsset(text: string): string | undefined {
    return this.#compiler.denseDefinitions(text) ?? undefined
  }

  /**
   * The class map for server templates (D-069): `classes.modules` compiled, and the class string of
   * every handle they export. `undefined` without `classes`.
   */
  classMap():
    | { out: string; json: string; diagnostics: Diagnostic[] }
    | undefined {
    this.#changed()
    const map = this.#compiler.classMap()
    return map
      ? { ...map, diagnostics: parseDiagnostics(map.diagnostics) }
      : undefined
  }

  /** Project-wide diagnostics. */
  diagnostics(): Diagnostic[] {
    return parseDiagnostics(this.#compiler.diagnostics())
  }

  /**
   * Compiles every source file under `paths` (files or directories, relative to the root) into the
   * session, as `kirana-style check` does; returns every diagnostic, project-wide ones included.
   */
  check(paths: readonly string[]): Diagnostic[] {
    this.#changed()
    return parseDiagnostics(
      this.#compiler.check(paths.map((entry) => path.resolve(this.root, entry)))
    )
  }

  /** The style sites of a module this session transformed (KRN-DX-002). */
  sites(id: string): Site[] {
    return JSON.parse(this.#compiler.sites(id)) as Site[]
  }

  /** Every token the session has evaluated, inlined ones included. */
  tokens(): TokenInfo[] {
    return JSON.parse(this.#compiler.tokens()) as TokenInfo[]
  }

  /**
   * The project file `specifier` resolves to from the module `from`, as the build resolves it, or
   * undefined for an installed package the application does not compile (one not in `libraries`)
   * or a specifier that does not resolve.
   */
  resolve(from: string, specifier: string): string | undefined {
    return this.#compiler.resolve(from, specifier) ?? undefined
  }

  /** Every relation the session has seen declared, with where it is anchored and read. */
  relations(): RelationInfo[] {
    return JSON.parse(this.#compiler.relations()) as RelationInfo[]
  }

  /**
   * Which value wins for each `{ file, line, property }`, as `kirana-style trace --format json`
   * answers, compiling each file once however many queries name it.
   */
  trace(queries: readonly TraceQuery[]): TraceAnswer[] {
    this.#changed()
    const resolved = queries.map((query) => ({
      ...query,
      file: path.resolve(this.root, query.file),
    }))
    const answers = JSON.parse(this.#compiler.trace(resolved)) as TraceAnswer[]
    return answers.map((answer, index) => ({
      ...answer,
      file: queries[index]!.file,
    }))
  }

  /**
   * The design system declared under `paths` (the project root when empty), as `kirana-style
   * export` prints it; with `definitions`, what each exported style and recipe evaluates to.
   */
  export(
    paths: readonly string[] = [],
    { definitions = false }: { definitions?: boolean } = {}
  ): DesignSystemExport {
    this.#changed()
    return JSON.parse(
      this.#compiler.export(
        paths.map((entry) => path.resolve(this.root, entry)),
        definitions
      )
    ) as DesignSystemExport
  }

  /**
   * A Tailwind class string lowered as `kirana-style migrate tailwind` lowers a `className` in
   * `file` (relative to the root): token imports are written as that file would write them. Throws
   * when the configuration has no utility grammar.
   */
  lowerTailwind(classes: string, file = "index.tsx"): TailwindLowering {
    this.#changed()
    return JSON.parse(
      this.#compiler.lowerTailwind(path.resolve(this.root, file), classes)
    ) as TailwindLowering
  }

  /**
   * A file changed; returns the files whose output may have to be recompiled. A component stands for
   * its block modules, and a block module reported back is named by its component. A file that
   * existed and was read before, saved again, drops only its own answer and the affected modules':
   * every module whose transform read it is among them, and no other transform the engine would
   * reuse changes. Anything else (a file created or deleted, a manifest, or an epoch the Driver
   * had not seen yet) drops every answer.
   */
  invalidate(id: string): string[] {
    // A transform in flight may have read the file as it was.
    this.#generation += 1
    this.#used()
    const affected: string[] = []
    for (const module of this.#components.get(id) ?? [id]) {
      const done = this.#compiler.invalidateWithEpochs(module)
      if (done.kept && done.before === this.#epoch)
        for (const dropped of [module, ...done.affected])
          this.#answers.delete(dropped)
      else this.#answers.clear()
      this.#epoch = done.after
      affected.push(...done.affected)
    }
    return [
      ...new Set(affected.map((module) => this.#owners.get(module) ?? module)),
    ]
  }

  /** A module (or component) left the build graph; returns whether the stylesheet changed. */
  remove(id: string): boolean {
    this.#changed()
    const modules = this.#components.get(id) ?? [id]
    this.#components.delete(id)
    for (const module of modules) this.#owners.delete(module)
    return modules.map((module) => this.#compiler.remove(module)).some(Boolean)
  }
}
