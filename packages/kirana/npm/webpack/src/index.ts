/**
 * The webpack 5 and Rspack host adapter (KRN-INT-001, KRN-INT-003): a `pre` loader compiles modules
 * and answers the stylesheet entry, ordinary CSS to the host, with the placeholder rule. The plugin
 * fills the emitted asset at `processAssets`' optimize stage: after every module, before the CSS
 * minimizer and `realContentHash`. Not `rebuildModule` at `finishModules`: Rspack 2 panics ("should
 * have event sender") rebuilding a module under Rsbuild's CSS extraction. It never interprets styles
 * (D-028).
 */
import type { Driver } from "@kirana-style/compiler"
import {
  PLACEHOLDER_RULE,
  fillStylesheet,
  shouldCompile,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import { createHash } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { createSession, sessions, stylesheetMap } from "./session.ts"
import type { KiranaWebpackOptions } from "./session.ts"

export type { KiranaWebpackOptions } from "./session.ts"

/** The loader, next to this file with the same extension (TypeScript source in the workspace, JavaScript when packed). */
const LOADER = fileURLToPath(
  new URL(
    `./loader${import.meta.url.slice(import.meta.url.lastIndexOf("."))}`,
    import.meta.url
  )
)

type Source = { source: () => string | Buffer }
type Asset = { name: string; source: Source }
type Compilation = {
  warnings: Error[]
  errors: Error[]
  getAssets: () => readonly Asset[]
  updateAsset: (name: string, source: unknown) => void
  hooks: {
    finishModules: {
      tapPromise: (
        name: string,
        hook: (modules: Iterable<unknown>) => Promise<void>
      ) => void
    }
    processAssets: {
      tapPromise: (
        options: { name: string; stage: number },
        hook: () => Promise<void>
      ) => void
    }
  }
}
/** The part of webpack's and Rspack's compiler the plugin uses. */
export type Compiler = {
  context: string
  /** While watching, the files changed and deleted since the last run, set before `watchRun`. */
  modifiedFiles?: ReadonlySet<string>
  removedFiles?: ReadonlySet<string>
  options: {
    mode?: string
    /**
     * Which source maps the compiler writes: any that names `source-map` writes the stylesheet's.
     * webpack also takes a list by asset type (`[{ type: "css", use: "source-map" }]`).
     */
    devtool?: string | false | { type: string; use?: string }[]
    plugins?: unknown[]
    module: { rules: unknown[] }
  }
  webpack: {
    WebpackError: new (message: string) => Error
    Compilation: {
      PROCESS_ASSETS_STAGE_OPTIMIZE: number
      PROCESS_ASSETS_STAGE_DEV_TOOLING: number
    }
    /** Rspack's version: set under Rspack, which implements this API. */
    rspackVersion?: string
    /** The plugin `devtool` adds, which a configuration may add itself instead. */
    SourceMapDevToolPlugin?: abstract new (...args: never[]) => unknown
    sources: {
      RawSource: new (source: string) => unknown
      ConcatSource: new (...sources: unknown[]) => unknown
      ReplaceSource: new (source: Source) => {
        replace: (start: number, end: number, text: string) => void
      }
      SourceMapSource: new (
        source: string,
        name: string,
        map: object
      ) => unknown
    }
  }
  hooks: {
    thisCompilation: {
      tap: (name: string, hook: (compilation: Compilation) => void) => void
    }
    watchRun: { tapPromise: (name: string, hook: () => Promise<void>) => void }
    done: { tapPromise: (name: string, hook: () => Promise<void>) => void }
  }
}

const NAME = "kirana"
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/

/**
 * Whether a compiler writes source maps, as webpack and Rspack decide it: a `devtool` that names
 * them (`source-map`, `hidden-source-map`, `inline-source-map`, `eval-source-map`, …), or their
 * `SourceMapDevToolPlugin` in `plugins`, which a configuration adds itself to choose its options.
 */
export function writesMaps(compiler: Compiler): boolean {
  const { devtool, plugins = [] } = compiler.options
  const Plugin = compiler.webpack.SourceMapDevToolPlugin
  // A list names one for each asset type: the stylesheet's is CSS's, or all assets'.
  const uses = Array.isArray(devtool)
    ? devtool.filter(({ type }) => type !== "javascript").map(({ use }) => use)
    : [devtool]
  return (
    uses.some((use) => typeof use === "string" && use.includes("source-map")) ||
    (Plugin !== undefined && plugins.some((plugin) => plugin instanceof Plugin))
  )
}

export class KiranaPlugin {
  readonly options: KiranaWebpackOptions

  constructor(options: KiranaWebpackOptions = {}) {
    this.options = options
  }

  apply(compiler: Compiler): void {
    const root = this.options.root ?? compiler.context
    const stylesheetFile = stylesheetPath(root)
    const id = createSession(
      this.options,
      root,
      stylesheetFile,
      compiler.options.mode !== "development",
      writesMaps(compiler)
    )
    const session = sessions.get(id)!
    const loader = {
      loader: this.options.loader ?? LOADER,
      options: { session: id },
    }
    compiler.options.module.rules.unshift(
      {
        enforce: "pre",
        test: SCRIPT_FILE,
        // Installed packages pass through the loader untouched unless they are in `libraries`.
        use: [loader],
      },
      {
        enforce: "pre",
        test: (file: string) => file === stylesheetFile,
        use: [loader],
      }
    )

    compiler.hooks.watchRun.tapPromise(NAME, async () => {
      // A watch rebuild, before any module compiles: every file the watcher batched, as a save-all
      // or a branch switch changes many at once (`invalid` names only the first, and may fire
      // mid-compile). A module that read a changed file's tokens or relations depends on it (the
      // loader adds it), so the bundler compiles it again; a deleted file's atoms leave the
      // stylesheet. Both sets are unset on the first run. An edited `kirana.config.*`, which every
      // module depends on (the loader adds it), opens a new Driver instead, which compiles them all
      // again; the other compilers that share the project find it already opened on the new
      // configuration. A Driver that failed to open is opened again by the loader, which says why.
      const reopened = session.hosted.refresh()
      if (reopened) session.compiled.clear()
      const driver = reopened
        ? undefined
        : await session.driver().catch(() => undefined)
      for (const file of compiler.modifiedFiles ?? []) driver?.invalidate(file)
      for (const file of compiler.removedFiles ?? []) {
        driver?.remove(file)
        session.compiled.delete(file)
      }
      // Watching: the stylesheet entry follows a file the plugin rewrites whenever the stylesheet
      // changes, outside `node_modules`, which bundlers treat as immutable and do not watch.
      if (session.live) return
      session.live = path.join(
        tmpdir(),
        `kirana-${createHash("sha256").update(root).digest("hex").slice(0, 12)}.css`
      )
      await writeFile(session.live, "")
    })
    compiler.hooks.done.tapPromise(NAME, async () => {
      if (!session.live) return
      // A configuration that failed to load failed the build already.
      const driver = await session.driver().catch(() => undefined)
      if (!driver) return
      const css = driver.stylesheet(false)
      if ((await readFile(session.live, "utf8")) !== css)
        await writeFile(session.live, css)
    })

    /**
     * The asset `original` (its text `text`) with `css` in place of the placeholder, as a source
     * that carries the stylesheet's map where it stands and the asset's own map around it: `devtool`
     * writes the file and its comment, as for any CSS asset, after the CSS minimizer has kept
     * them (KRN-OUT-012).
     */
    const mapped = (
      original: Source,
      text: string,
      css: string,
      driver: Driver
    ) => {
      const { ConcatSource, ReplaceSource, SourceMapSource } =
        compiler.webpack.sources
      const found = PLACEHOLDER_RULE.exec(text)!
      const before = new ReplaceSource(original)
      before.replace(found.index, text.length - 1, "")
      const after = new ReplaceSource(original)
      after.replace(0, found.index + found[0].length - 1, "")
      const map = stylesheetMap(driver, css, root)
      return new ConcatSource(
        before,
        new SourceMapSource(css, stylesheetFile, map),
        after
      )
    }

    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      const { Compilation, sources, WebpackError } = compiler.webpack
      compilation.hooks.finishModules.tapPromise(NAME, async (modules) => {
        const driver = await session.driver()
        // Modules a persistent cache restored never reached the loader: compile them from disk, so
        // their atoms are in the stylesheet, all at once off webpack's thread. Their cached code
        // already names the same classes.
        const restored = new Set<string>()
        for (const module of modules) {
          // A module without a file (webpack's runtime) has no `resource`, and is no script.
          const file = String((module as { resource?: string }).resource).split(
            "?"
          )[0]!
          if (SCRIPT_FILE.test(file) && !session.compiled.has(file))
            restored.add(file)
        }
        await Promise.all(
          [...restored].map(async (file) => {
            const source = await readFile(file, "utf8")
            if (!shouldCompile(file, source, driver.libraries)) return
            // Only the stylesheet needs these: the cached code is what the bundle keeps.
            await driver.transformAsync(file, source, { map: false })
            session.compiled.add(file)
          })
        )
        try {
          session.reporter.project(
            {
              warn: (message) =>
                compilation.warnings.push(new WebpackError(message)),
              error: (message) => {
                throw new WebpackError(message)
              },
            },
            driver.root,
            driver.diagnostics()
          )
        } catch (error) {
          compilation.errors.push(error as Error)
        }
      })
      // Under webpack with source maps, after the CSS minimizer, just before `devtool` writes the
      // maps: webpack's own keeps one place per top-level rule, and every rule of Kirana's is in one
      // `@layer` block, which Kirana minifies itself in production. Rspack's keeps each rule's.
      const late = session.maps && compiler.webpack.rspackVersion === undefined
      compilation.hooks.processAssets.tapPromise(
        {
          name: NAME,
          stage: late
            ? Compilation.PROCESS_ASSETS_STAGE_DEV_TOOLING - 1
            : Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE,
        },
        async () => {
          const driver = await session.driver()
          const css = driver.stylesheet(session.minify)
          for (const asset of compilation.getAssets()) {
            if (!asset.name.endsWith(".css")) continue
            const text = String(asset.source.source())
            const source = fillStylesheet(text, css)
            if (source === undefined) continue
            compilation.updateAsset(
              asset.name,
              session.maps
                ? mapped(asset.source, text, css, driver)
                : new sources.RawSource(source)
            )
          }
        }
      )
    })
  }
}

export default KiranaPlugin
