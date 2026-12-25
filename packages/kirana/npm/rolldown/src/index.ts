/**
 * The Rolldown host adapter (KRN-INT-001, KRN-INT-002): it selects modules, forwards transform
 * results and file changes to the Driver, and emits the stylesheet; it never interprets styles
 * (D-028). The Vite adapter extends it. Vite bundles CSS, so there the stylesheet entry is a
 * placeholder the plugin fills; Rolldown alone gets the stylesheet as an asset of its own.
 */
import { COMPONENT, Driver } from "@kirana-style/compiler"
import type { DriverOptions } from "@kirana-style/compiler"
import {
  ASSET_QUERY,
  HostSession,
  VIRTUAL,
  PLACEHOLDER,
  SCRIPT,
  STYLE_BEARING,
  cleanId,
  createReporter,
  fillStylesheet,
  fillStylesheetMap,
  importCurrent,
  inlineMapUrl,
  linkMap,
  renameAsset,
  sameFile,
  slashed,
  stylesheetPath,
  definitionNames,
} from "@kirana-style/compiler/host"
import type { RawSourceMap } from "@kirana-style/compiler/host"
import type { KiranaConfig } from "@kirana-style/core/config"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import type {
  NormalizedOutputOptions,
  OutputBundle,
  OutputOptions,
  Plugin,
  PluginContext,
  TransformPluginContext,
} from "rolldown"

/** A request for part of a Vue, Svelte or Astro component, which carries a query. */
const COMPONENT_PART = /\.(?:vue|svelte|astro)\?/

/**
 * The Vite environment a hook runs in (`client`, `ssr`, …), or `""` under Rolldown alone, which
 * builds one bundle at a time.
 */
const environmentOf = (context: unknown) =>
  (context as { environment?: { name: string } }).environment?.name ?? ""

export type KiranaRolldownOptions = {
  /** The project root: where `kirana.config.*` and `@kirana-style/core` are found. Default: the working directory. */
  root?: string
  /** Options that override `kirana.config.*`. */
  config?: KiranaConfig
  /** Report `info` diagnostics (such as `dynamic-bridged`) as warnings. */
  reportInfo?: boolean
  /**
   * Where the stylesheet is written in the output, when Rolldown builds on its own. Rolldown does
   * not bundle CSS, so importing `@kirana-style/core/stylesheet.css` yields this name and the finished
   * stylesheet is emitted under it; link it from your HTML. Default `kirana.css`. Under Vite, which
   * bundles CSS, the stylesheet follows Vite's asset naming instead.
   */
  fileName?: string
  /**
   * `"dense"` gives a production build short class names (D-084): the condition and value hashes
   * in every chunk and in the stylesheet become codes of one or two characters, assigned from the
   * whole build, and everything the runtime merge reads stays. A development server keeps the
   * hashed names. Not available with a class map (`classes`), whose server-side helpers read hashed
   * names. Default `"dense"`, or `"hashed"` with a class map; `"hashed"` keeps the structured
   * names in production too.
   */
  names?: "hashed" | "dense"
  /** Injected Driver options (tests). */
  driver?: Pick<DriverOptions, "native" | "importModule">
}

/** What a host that extends this plugin supplies. */
export type Host = {
  /**
   * Whether the hook whose context this is runs for a dev server, which serves the live stylesheet
   * instead of the placeholder.
   */
  development?: (context: unknown) => boolean
  /** A transform changed the stylesheet. */
  cssChanged?: () => void
  /** The host bundles CSS (Vite): the entry is a placeholder stylesheet it processes like any other. */
  bundlesCss?: boolean
  /**
   * False when something later renames the finished stylesheet itself (`@kirana-style/astro`, because
   * Astro links each page's CSS by the name it recorded before `generateBundle`): the asset is filled
   * where it is, and its name is added to `filled`.
   */
  renames?: boolean
  /**
   * Whether the module a transform hook is compiling needs its source map, given the hook's
   * context (Vite: its environment's `build.sourcemap`). Unset, every module gets one; a dev
   * server always does.
   */
  sourcemaps?: (context: unknown) => boolean
}

/**
 * The plugin's hooks, written out so its declaration names each one: a host that extends the plugin
 * and the tests call them directly.
 */
export type KiranaPlugin = {
  name: string
  /** Notes whether an output writes source maps, before the build starts. */
  outputOptions: (options: OutputOptions) => null
  buildStart: (this: PluginContext, input?: { cwd?: string }) => Promise<void>
  renderChunk: (
    this: { error: (message: string) => never },
    code: string,
    chunk: { fileName: string },
    output: { sourcemap?: boolean | "inline" | "hidden" | null }
  ) => Promise<NonNullable<ReturnType<Driver["dense"]>> | null>
  /** What a chunk holding the stylesheet's module adds to its hash: the stylesheet's own. */
  augmentChunkHash: (chunk: { moduleIds: string[] }) => string | undefined
  load: {
    filter: { id: RegExp[] }
    handler: (
      this: PluginContext,
      id: string
    ) => Promise<
      | string
      | {
          code: string
          map?: string | undefined
          moduleType?: "js" | undefined
        }
      | null
    >
  }
  transform: {
    filter: { id: { include: RegExp; exclude: RegExp[] }; code: RegExp }
    handler: (
      this: TransformPluginContext,
      code: string,
      id: string
    ) => Promise<{ code: string; map: string | undefined } | null>
  }
  /** A watch rebuild: modules that read the changed file's tokens or relations compile again. */
  watchChange: (id: string) => Promise<void>
  buildEnd: (this: PluginContext) => Promise<void>
  generateBundle: {
    order: "pre"
    handler: (
      this: PluginContext,
      output: NormalizedOutputOptions,
      bundle: OutputBundle
    ) => Promise<void>
  }
}

/**
 * The plugin, with the session and the settings a host that extends it may change (the Vite
 * adapter sets the root from Vite's resolved configuration).
 */
export type Kirana = {
  plugin: KiranaPlugin
  session: () => Promise<Driver>
  state: { root: string; stylesheetFile: string }
  /** Stylesheet assets filled in place (`Host.renames` false), by output file name. */
  filled: Set<string>
  fill: (
    bundle: OutputBundle,
    context: AssetContext,
    output?: Output
  ) => Promise<void>
}

/** The plugin, with the session and the settings a host that extends it may change ({@link Kirana}). */
export function createKirana(
  options: KiranaRolldownOptions = {},
  host: Host = {}
): Kirana {
  const state = { root: options.root ?? process.cwd(), stylesheetFile: "" }
  /**
   * The Driver, opened at the root as it is when first asked for (Vite sets it first), again after
   * an opening that failed, and again at a watch rebuild's start once `kirana.config.*` changed.
   */
  let hosted: HostSession | undefined
  const reporter = createReporter(options)
  const renamed = new Map<string, string>()
  /** Stylesheet assets filled in place (`Host.renames` false), by output file name. */
  const filled = new Set<string>()
  const development = (context: unknown) => host.development?.(context) ?? false
  /**
   * Whether anything watches the files a module read: a dev server, or a build run with
   * `--watch`. A one-off build registers none, since each is a call on the bundler's thread and a
   * module that reads tokens names several: 10,000 such components took 0.85 s of a 9.5 s build.
   */
  const watching = (context: { meta?: { watchMode?: boolean } }) =>
    development(context) || context.meta?.watchMode !== false
  const fileName = options.fileName ?? "kirana.css"
  /**
   * Whether an output asks for source maps (`output.sourcemap`, Vite's `build.sourcemap`): Rolldown
   * reads the output options before it builds, so every module then records where its keys were
   * written, which the stylesheet's map points each rule at (KRN-OUT-012). Off, nothing is recorded.
   */
  let mapsAsked = false
  const recording = new WeakSet<Driver>()
  /** The folder a relative output `dir` is in: the build's `cwd`. */
  let cwd = process.cwd()
  /** The source maps this plugin emitted, which a later pass leaves as they are. */
  const maps = new Set<string>()
  /**
   * The names a build writes, settled by `buildStart`: dense in production unless `names` asks for
   * hashed ones or a class map needs them (D-084).
   */
  let naming = options.names ?? "dense"
  const dense = (context: unknown) =>
    naming === "dense" && !development(context)
  /**
   * The variable tokens and keyframes each environment's bundle names, and (`pruned`) the ones the
   * last stylesheet left out, by identity (D-086). A stylesheet reads every environment's names, since
   * a server bundle renders the client's classes; each build of an environment starts its set again,
   * so a watch rebuild's names do not pile up.
   */
  const named = new Map<string, Set<string>>()
  const namedBy = (context: unknown) => {
    const environment = environmentOf(context)
    let names = named.get(environment)
    if (names === undefined) named.set(environment, (names = new Set()))
    return names
  }
  let pruned = new Map<string, string>()
  /** The session that rendered the chunks about to be named: `augmentChunkHash` cannot wait for it. */
  let rendering: Driver | undefined
  /**
   * The stylesheet a one-off build wrote, the environment that wrote it and the modules that import
   * it there; the modules compiled before it was written and the files they read (`early`), whose
   * styles it holds; and the modules a later environment compiled styles in, each with the files
   * it read them from. A module read only for its styles is never the bundler's to load.
   * SolidStart builds the client first and renders `<html>` in its server entry, which only the
   * server build compiles: styles first compiled there are in no stylesheet a page links.
   */
  let written:
    | { environment: string; css: string; importers: string[] }
    | undefined
  const early = new Set<string>()
  const lateModules = new Map<string, readonly string[]>()
  /**
   * Notes a module a one-off build compiled: before its stylesheet is written, or one that changed
   * the stylesheet after another environment wrote it.
   */
  const compiled = (
    context: { meta?: { watchMode?: boolean } },
    file: string,
    result: { cssChanged: boolean; dependencies: readonly string[] }
  ) => {
    if (written === undefined) {
      if (!watching(context)) {
        early.add(slashed(file))
        for (const read of result.dependencies) early.add(slashed(read))
      }
    } else if (
      result.cssChanged &&
      written.environment !== environmentOf(context)
    )
      lateModules.set(file, result.dependencies)
  }

  const session = () => {
    hosted ??= new HostSession(state.root, () =>
      Driver.create({
        root: state.root,
        config: options.config,
        importModule: importCurrent(),
        ...options.driver,
      })
    )
    return hosted.driver()
  }
  const stylesheetFile = () =>
    (state.stylesheetFile ||= stylesheetPath(state.root))

  const plugin = {
    name: "kirana",

    outputOptions(output: OutputOptions) {
      if (output.sourcemap) mapsAsked = true
      return null
    },

    async buildStart(input?: { cwd?: string }) {
      cwd = input?.cwd ?? cwd
      named.set(environmentOf(this), new Set())
      // A watch rebuild after `kirana.config.*` changed compiles every module again, with a new
      // Driver; the file is watched for that. Vite's dev server restarts instead.
      hosted?.refresh()
      const compiler = await session()
      if (compiler.configFile && watching(this))
        this.addWatchFile(compiler.configFile)
      // Vite compiles the same modules for the client and again for the server, and a dev server
      // or a watch build sends unchanged ones again: each is answered from its first transform
      // while its source and what it read are unchanged.
      compiler.reuseTransforms()
      if (mapsAsked && !recording.has(compiler)) {
        recording.add(compiler)
        compiler.recordWritten()
      }
      const classMap = compiler.classModules.length > 0
      if (options.names === "dense" && classMap) {
        throw new Error(
          'kirana: `names: "dense"` cannot be used with a class map (`classes`): server templates read hashed names'
        )
      }
      naming = options.names ?? (classMap ? "hashed" : "dense")
      if (dense(this)) compiler.markDense()
    },

    async renderChunk(
      this: { error: (message: string) => never },
      code: string,
      chunk: { fileName: string },
      output: { sourcemap?: boolean | "inline" | "hidden" | null }
    ) {
      if (development(this)) return null
      const compiler = await session()
      rendering = compiler
      const names = definitionNames(code, compiler.prefix)
      const late = names.filter((name) => pruned.has(name))
      const tokens = late.filter((name) => name.startsWith("--"))
      const keyframes = late.filter((name) => !name.startsWith("--"))
      if (tokens.length > 0) {
        const list = tokens
          .map((name) => `${pruned.get(name)} (${name})`)
          .join(", ")
        this.error(
          `kirana: ${chunk.fileName} reads tokens the stylesheet left out: ${list}. Nothing the stylesheet's own build bundled named them at runtime. Declare each one \`runtime: true\` in defineTokens.`
        )
      }
      if (keyframes.length > 0) {
        this.error(
          `kirana: ${chunk.fileName} names keyframes the stylesheet left out: ${keyframes.join(", ")}. Nothing the stylesheet's own build bundled named them. Apply them in a style a module of that build compiles (\`animationName\`), so a rule reads them.`
        )
      }
      const own = namedBy(this)
      for (const name of names) own.add(name)
      if (!dense(this)) return null
      // The renaming's map only for a build that writes maps: it is most of the pass.
      return (
        compiler.dense(code, chunk.fileName, Boolean(output.sourcemap)) ?? null
      )
    },

    /**
     * A chunk that holds the stylesheet's module is named after the stylesheet too. The host named
     * the asset from the placeholder, and `generateBundle`, which writes the stylesheet and points
     * the chunks at its new name, runs after every chunk has its name: a chunk whose only change is
     * that name would keep its own, and a browser that holds it would go on linking the stylesheet
     * of the build before. Every chunk is rendered by now, so the names the stylesheet is finished
     * from are known; the chunks that import this one follow through the bundler's own hashing.
     */
    augmentChunkHash(chunk: { moduleIds: string[] }) {
      if (!host.bundlesCss || rendering === undefined) return undefined
      const file = stylesheetFile()
      if (!chunk.moduleIds.some((id) => sameFile(cleanId(id), file)))
        return undefined
      const every = new Set([...named.values()].flatMap((names) => [...names]))
      return createHash("sha256")
        .update(rendering.stylesheetSoFar(every, dense(this)))
        .digest("base64url")
        .slice(0, 8)
    },

    load: {
      // No `node_modules` exclusion here: in an installed app the stylesheet entry lives there.
      filter: { id: [/stylesheet\.css/, COMPONENT] },
      async handler(this, id: string) {
        // A Vue, Svelte or Astro component is compiled as it is read, before any framework plugin's
        // `transform` — Astro's compiles `.astro` files ahead of every user plugin, so a transform
        // would only ever see its output (design-notes/sfc-masking.md).
        if (COMPONENT.test(id)) {
          // An installed component is compiled only when its package is in `libraries`.
          const compiler = await session()
          if (!compiler.compiles(id)) return null
          const source = await readFile(id, "utf8")
          // Vite watches a file outside the root only when it reads the file itself; a component read
          // here, from a workspace package beside the app, would otherwise never hot-reload.
          const watched = watching(this)
          if (watched) this.addWatchFile(id)
          // A build that writes no source maps asks for none, as the transform hook does.
          const result = await compiler.transformComponent(id, source, {
            map: development(this) || (host.sourcemaps?.(this) ?? true),
          })
          if (watched)
            for (const dependency of result.dependencies)
              this.addWatchFile(dependency)
          reporter.module(this, id, source, result.diagnostics)
          if (result.cssChanged) host.cssChanged?.()
          compiled(this, id, result)
          return result.code === undefined
            ? null
            : { code: result.code, map: result.map }
        }
        if (!sameFile(cleanId(id), stylesheetFile())) return null
        // Rolldown alone: the import is a module naming the file emitted at the end of the build.
        if (!host.bundlesCss) {
          return {
            code: `export default ${JSON.stringify(fileName)}`,
            moduleType: "js" as const,
          }
        }
        // `?inline` asks for the stylesheet as a string: in development that is the live stylesheet
        // (SvelteKit's server render inlines CSS this way). `?url` and `?raw`, and `?inline` in a
        // build, are Vite's to answer from the file.
        if (ASSET_QUERY.test(id)) {
          return development(this) && /[?&]inline\b/.test(id)
            ? (await session()).stylesheet(false)
            : null
        }
        return development(this)
          ? (await session()).stylesheet(false)
          : PLACEHOLDER
      },
    },

    transform: {
      filter: {
        id: {
          include: SCRIPT,
          // A framework's own requests for a component's parts (`Card.vue?vue&type=script&lang.ts`)
          // hold what it derived from the component, which `load` compiled already.
          // Generated modules (`virtual:…`, `\0…`) hold a plugin's code, never a project's styles.
          // Installed packages are excluded in the handler, which knows `libraries`.
          exclude: [ASSET_QUERY, COMPONENT_PART, VIRTUAL],
        },
        code: STYLE_BEARING,
      },
      async handler(this, code: string, id: string) {
        const file = cleanId(id)
        const compiler = await session()
        if (!compiler.compiles(file)) return null
        // A build that writes no source maps throws each module's away, and building one copies
        // the whole module: a tenth of a compile.
        const map = development(this) || (host.sourcemaps?.(this) ?? true)
        // A build compiles off the bundler's thread, so modules compile in parallel
        // (`Driver.transformAsync`). A dev server keeps one transform at a time: its stylesheet
        // updates follow the order transforms finish in.
        const result = development(this)
          ? compiler.transform(file, code, { map })
          : await compiler.transformAsync(file, code, { map })
        if (watching(this))
          for (const dependency of result.dependencies)
            this.addWatchFile(dependency)
        reporter.module(this, file, code, result.diagnostics)
        if (result.cssChanged) host.cssChanged?.()
        compiled(this, file, result)
        return result.code === undefined
          ? null
          : { code: result.code, map: result.map }
      },
    },

    /** A watch rebuild: modules that read the changed file's tokens or relations compile again. */
    async watchChange(id: string) {
      ;(await session()).invalidate(id)
    },

    async buildEnd() {
      const compiler = await session()
      if (!development(this))
        reporter.project(this, compiler.root, compiler.diagnostics())
      // A watch build keeps its session until the next change, and a dev server that restarts keeps
      // the old one until it is collected: what the build freed goes back now (D-123). Between
      // builds, the Driver gives it back a second after its last call into the engine.
      compiler.releaseMemory()
    },

    // First, so every plugin that reads CSS assets reads the finished stylesheet: Astro inlines
    // small stylesheets into its pages in its own `generateBundle`. Vite writes HTML later from each
    // chunk's `viteMetadata.importedCss`, which is renamed here along with the asset.
    generateBundle: {
      order: "pre",
      async handler(output, bundle) {
        if (!host.bundlesCss) {
          const css = await finished(bundle, this)
          await write(bundle, this, css, output)
          const mode = output.sourcemap || undefined
          const map = mode
            ? (JSON.parse(
                (await session()).sourceMap(css, {
                  sourcesFrom: folderOf(output, fileName),
                })
              ) as RawSourceMap)
            : undefined
          this.emitFile({
            type: "asset",
            fileName,
            source: map
              ? withMap(this, fileName, { text: css, map }, mode!)
              : css,
          })
          return
        }
        await fill(bundle, this, output)
      },
    },
  } satisfies Plugin

  /**
   * The stylesheet for this bundle (D-086, D-094): the token and keyframes names its other files
   * hold join the chunks', and the definitions left out are kept for the chunks rendered after it.
   */
  const finished = async (bundle: OutputBundle, context: unknown) => {
    const compiler = await session()
    const own = namedBy(context)
    for (const file of Object.values(bundle)) {
      if (file.type === "asset" && typeof file.source === "string")
        for (const name of definitionNames(file.source, compiler.prefix))
          own.add(name)
    }
    const every = new Set([...named.values()].flatMap((names) => [...names]))
    const result = compiler.finishedStylesheet(every, dense(context))
    pruned = new Map(
      result.pruned.map((token) => [token.variable, token.identity])
    )
    return result.css
  }

  /** A file as a message names it: from the project's root, with forward slashes. */
  const fromRoot = (file: string) =>
    path.relative(state.root, file).split(path.sep).join("/")

  /** How many of the files a late module read styles from a warning names. */
  const SOURCES = 3

  /**
   * What a build warns when it compiled styles that `wrote`'s stylesheet, written before, lacks.
   * It names every module that first compiled styles after it, the stylesheet holding some of them,
   * perhaps all of one's. A module that uses another's style in `sx` (SolidStart's server entry,
   * `<body sx={brand}>`) holds its classes, and its own import of that style is dropped with the
   * read, so it is named with the files it read that `wrote`'s build did not compile: those are
   * the modules to import, in the module that imports the stylesheet there, named when known.
   */
  const lateStyles = (wrote: NonNullable<typeof written>) => {
    const modules = [...lateModules]
      .map(([file, read]) => {
        const sources = read
          .filter((source) => !early.has(slashed(source)))
          .map(fromRoot)
          .sort()
        if (sources.length === 0) return fromRoot(file)
        const more = sources.length - SOURCES
        return `${fromRoot(file)} (styles from ${sources.slice(0, SOURCES).join(", ")}${more > 0 ? ` and ${more} more` : ""})`
      })
      .sort()
    const { environment, importers } = wrote
    const where =
      importers.length === 0
        ? "the one that imports Kirana's stylesheet"
        : `${importers.join(", ")}, which ${importers.length === 1 ? "imports" : "import"} Kirana's stylesheet`
    return `kirana: the ${environment} build wrote its stylesheet before these modules compiled, and it lacks some of the styles they use, so pages render those classes without rules: ${modules.join(", ")}. Import the modules those styles come from in one the ${environment} build compiles too, such as ${where}.`
  }

  /**
   * The modules that import Kirana's stylesheet in the build `context` is of, by name: where a
   * reader adds an import. Not a plugin's own module (`\0…`), which is not theirs to edit, nor
   * the stylesheet under another query (`?url` loads the file itself).
   */
  const stylesheetImporters = (context: AssetContext) => {
    const file = stylesheetFile()
    const own = (id: string) => sameFile(cleanId(id), file)
    const importers = new Set<string>()
    for (const id of context.getModuleIds())
      if (own(id))
        for (const importer of context.getModuleInfo(id)!.importers)
          if (!importer.includes("\0") && !own(importer))
            importers.add(fromRoot(cleanId(importer)))
    return [...importers].sort()
  }

  /**
   * Fills every stylesheet asset still holding the placeholder, renaming it by content unless the
   * host keeps names, and points the chunks and assets that named it at the new name. A second pass
   * finds nothing to do, so a host may run it again later in `generateBundle` for assets another
   * plugin added after the first pass (Qwik's).
   */
  const fill = async (
    bundle: OutputBundle,
    context: AssetContext,
    output?: Output
  ) => {
    const css = await finished(bundle, context)
    const environment = environmentOf(context)
    if (
      written !== undefined &&
      written.environment !== environment &&
      lateModules.size > 0
    ) {
      if (css !== written.css) context.warn(lateStyles(written))
      lateModules.clear()
    }
    const wrote = await write(bundle, context, css, output)
    if (wrote && !watching(context))
      written ??= { environment, css, importers: stylesheetImporters(context) }
  }

  /**
   * Writes `css` into every asset holding the placeholder, and has the bundle's other files follow
   * the dense codes (D-084): a definition gets its code before they are seen, so another plugin's
   * stylesheet that names one in full is renamed with it. An asset that changes keeps a name its
   * plugin chose; a stylesheet named by its content takes a name of its new content, as the
   * stylesheet does, unless the host renames stylesheets itself; any other file named by its
   * content fails the build, since nothing here can rename it. Then points the chunks and assets
   * that named a renamed asset at its new name. Returns whether `css` was written anywhere.
   */
  const write = async (
    bundle: OutputBundle,
    context: AssetContext,
    css: string,
    output?: Output
  ) => {
    const compiler = await session()
    let wrote = false
    for (const [key, asset] of Object.entries(bundle)) {
      if (asset.type !== "asset" || maps.has(asset.fileName)) continue
      const stylesheet = fillStylesheet(String(asset.source), css)
      const text =
        stylesheet ??
        (typeof asset.source === "string" ? asset.source : undefined)
      const followed =
        text !== undefined && dense(context)
          ? compiler.denseAsset(text)
          : undefined
      const source = followed ?? stylesheet
      if (source === undefined) continue
      if (stylesheet === undefined) {
        // A name the asset's plugin chose holds no hash of its content, so it stays.
        if (asset.names.length === 0) {
          asset.source = source
          continue
        }
        if (!asset.fileName.endsWith(".css")) {
          context.error(
            `kirana: ${asset.fileName} names definitions by their full names, which this dense build shortened (D-084), and only a stylesheet's name can follow its content here. Declare a token it reads \`runtime: true\` in defineTokens to keep its name, or build with \`names: "hashed"\`, which a relation marker or a theme class it names needs.`
          )
        }
      }
      wrote ||= stylesheet !== undefined
      // With source maps, the stylesheet's own (KRN-OUT-012), where it stands in the asset: the same
      // text, the host's around it renamed before the stylesheet is placed.
      const mode =
        stylesheet === undefined ? undefined : output?.sourcemap || undefined
      const mapped = mode
        ? fillStylesheetMap(
            (dense(context)
              ? compiler.denseAsset(String(asset.source))
              : undefined) ?? String(asset.source),
            css,
            JSON.parse(
              compiler.sourceMap(css, {
                sourcesFrom: folderOf(output!, asset.fileName),
              })
            ) as RawSourceMap
          )!
        : undefined
      if (host.renames === false) {
        asset.source = mapped
          ? withMap(context, asset.fileName, mapped, mode!)
          : source
        filled.add(asset.fileName)
        continue
      }
      const hashed =
        renamed.get(asset.fileName) ?? renameAsset(asset.fileName, source)
      renamed.set(asset.fileName, hashed)
      delete bundle[key]
      context.emitFile({
        type: "asset",
        fileName: hashed,
        source: mapped ? withMap(context, hashed, mapped, mode!) : source,
      })
    }
    // Every rename so far, not only this pass's: a server bundle names the client's asset.
    for (const [from, to] of renamed) {
      const oldBase = path.posix.basename(from)
      const newBase = path.posix.basename(to)
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") {
          file.code = file.code.replaceAll(oldBase, newBase)
          const imported = (
            file as { viteMetadata?: { importedCss: Set<string> } }
          ).viteMetadata?.importedCss
          if (imported?.delete(from)) imported.add(to)
        } else if (typeof file.source === "string") {
          file.source = file.source.replaceAll(oldBase, newBase)
        }
      }
    }
    return wrote
  }

  /** The folder a build writes `file` to, which the stylesheet's map names its sources from. */
  const folderOf = (output: Output, file: string) =>
    path.dirname(
      path.resolve(cwd, output.dir ?? path.dirname(output.file ?? "."), file)
    )

  /**
   * The stylesheet `text` written as `file`, with its map as the output's `sourcemap` asks, as
   * Rolldown writes a chunk's: a `.map` file beside it, linked by a comment (`true`) or not
   * (`"hidden"`), or the map inline in the comment (`"inline"`).
   */
  const withMap = (
    context: AssetContext,
    file: string,
    { text, map }: { text: string; map: RawSourceMap },
    mode: true | "inline" | "hidden"
  ) => {
    const json = JSON.stringify({ ...map, file: path.posix.basename(file) })
    if (mode === "inline") return linkMap(text, inlineMapUrl(json))
    maps.add(`${file}.map`)
    context.emitFile({ type: "asset", fileName: `${file}.map`, source: json })
    return mode === "hidden"
      ? text
      : linkMap(text, `${path.posix.basename(file)}.map`)
  }

  return { plugin, session, state, filled, fill }
}

/** What the stylesheet's map reads of a build's output options. */
type Output = Pick<NormalizedOutputOptions, "dir" | "file" | "sourcemap">

/** What writing the stylesheet into a bundle's assets asks of a plugin context. */
type AssetContext = {
  emitFile: (file: {
    type: "asset"
    fileName: string
    source: string
  }) => unknown
  warn: (message: string) => void
  error: (message: string) => never
  meta?: { watchMode?: boolean }
  /** The build's module graph, which says what imports the stylesheet. */
  getModuleIds: () => Iterable<string>
  getModuleInfo: (id: string) => { importers: readonly string[] } | null
}

export default function kirana(options: KiranaRolldownOptions = {}): Plugin {
  return createKirana(options).plugin
}
