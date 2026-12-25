/**
 * The Vite host adapter (KRN-INT-001, KRN-INT-002): the Rolldown adapter's build path, plus the dev
 * server — the live stylesheet, CSS hot updates, and importers of changed tokens re-run through
 * HMR. It never interprets styles (D-028). A page asks whether its stylesheet is current through
 * `waitForStyles` (`client.ts`).
 */
import { createRequire } from "node:module"
import path from "node:path"

import {
  ASSET_QUERY,
  cleanId,
  configFileOf,
  configVersion,
  fsUrl,
  slashed,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import { createKirana } from "@kirana-style/rolldown"
import type { KiranaRolldownOptions } from "@kirana-style/rolldown"
import type { Plugin, ViteDevServer } from "vite"

export {
  PLACEHOLDER,
  cleanId,
  readSource,
  renameAsset,
} from "@kirana-style/compiler/host"

export { cssLayer, wrapInLayer } from "./layer.ts"

export type KiranaViteOptions = Omit<
  KiranaRolldownOptions,
  "root" | "fileName"
> & {
  /**
   * False when an integration renames the finished stylesheet after the build (`@kirana-style/astro`);
   * the plugin's `api.filled` lists the files it filled.
   */
  renameStylesheet?: boolean
}

/**
 * `QUIET` is the silence that ends a burst of transforms, `BURST` the longest a continuous stream may
 * hold an update back. An edit after `QUIET` of silence is sent at once: KRN-PERF-004 gives the whole
 * round trip 50 ms, and the watcher and the transform have spent most of it.
 */
const QUIET = 50
const BURST = 250

/**
 * How many times, `QUIET` apart, an update waits for a stylesheet module Vite has not analysed yet:
 * one second, far longer than a transform in flight takes, and soon over for a module no browser
 * asked for.
 */
const RETRIES = 20

/**
 * What the stylesheet module sends the dev server when it runs in the page: the revision of the
 * stylesheet it holds.
 */
const HELD = "kirana:stylesheet"

/**
 * What the dev server sends a page when Vite will not hot-update the stylesheet module, its HMR being
 * off (`server.hmr: false`, which Vitest sets for its browser mode): the current revision. The
 * stylesheet module then fetches itself again.
 */
const CURRENT = "kirana:stylesheet-revision"

/**
 * What a page sends the dev server from `waitForStyles` (`client.ts`): an id of its own and the
 * revision its stylesheet holds. The server answers that page with `ANSWER`, the id and the revision
 * the stylesheet stood at when it read the ask: every module the page has received was compiled by
 * then, so a stylesheet of that revision holds their rules. An update sent before the ask says
 * nothing of it, which is why the answer is an event of its own.
 */
const ASK = "kirana:stylesheet-ask"
const ANSWER = "kirana:stylesheet-answer"

/** Where the stylesheet module keeps what `waitForStyles` reads, a `Symbol.for` on `globalThis`. */
const SHEET = "kirana.stylesheet"

/**
 * What the dev server ends the text of a page's stylesheet module with: the revision it was read
 * at, in a comment the module's code takes out again (`STAMP`, in the string Vite wrote the text
 * as) and reports as the revision it holds. The revision noted when the module loads (`served`) is
 * not that once a second request for the module loads while the first is still transformed: the
 * first would report the second's revision with its own, older text. Where a tool takes comments
 * out of the stylesheet (Lightning CSS as Vite's `css.transformer`), `served` stands in.
 */
const stamp = (revision: number) => `\n/*!kirana:${revision}*/`
const STAMP = /(?:\\n)?\/\*!kirana:(\d+)\*\//

/** A stylesheet asked for as CSS (a `<link>`, or the stylesheet module fetching itself), not as a module. */
const DIRECT = /[?&]direct\b/

/**
 * The line Vite's CSS plugin ends a JavaScript-imported stylesheet's module with in development: it
 * puts the text in the page's `<style>`. A module without it (`?direct`, `?inline`) is not the page's
 * stylesheet.
 */
const INJECTS = "__vite__updateStyle(__vite__id, __vite__css)"

/**
 * What the stylesheet module runs in the page after Vite's own code: it reports the revision `held`
 * it was served and, told of a newer one, fetches its own text as it stands now (`?direct`, which
 * Vite answers with the CSS) and puts it in place of its `<style>`'s, only when the text changed: a
 * restyle ends a running transition or entrance. A response that a later one overtook is dropped,
 * and a failed fetch leaves the next report to try again.
 *
 * It also answers `waitForStyles` (`client.ts`), through `wait` on `globalThis`: each call asks the
 * server for the revision the stylesheet stands at, and resolves once the page holds a stylesheet
 * of at least that revision. Those waiting are kept on `globalThis` too, not in this module: with
 * HMR on, an update runs the module again, and the new instance, whose text the page then holds,
 * settles what the old one was asked. With HMR off the fetch above settles them, and one that fails
 * rejects those it would have settled, since nothing else would.
 */
function stylesheetClient(held: number): string {
  return `
if (import.meta.hot) {
  const sheet = (globalThis[Symbol.for(${JSON.stringify(SHEET)})] ??= { asked: 0, waiting: new Map() })
  let held = ${held}, latest = ${held}, text = __vite__css
  const settle = () => {
    for (const [id, waiter] of sheet.waiting)
      if (waiter.revision <= held) {
        sheet.waiting.delete(id)
        waiter.resolve()
      }
  }
  import.meta.hot.on(${JSON.stringify(CURRENT)}, async (current) => {
    if (current <= latest) return
    latest = current
    try {
      const url = new URL(import.meta.url)
      url.search = "?direct"
      const response = await fetch(url, { cache: "no-cache" })
      if (!response.ok) throw new Error(String(response.status))
      const next = await response.text()
      if (current !== latest) return
      held = current
      if (next !== text) __vite__updateStyle(__vite__id, (text = next))
      settle()
    } catch (cause) {
      if (current !== latest) return
      latest = held
      for (const [id, waiter] of sheet.waiting)
        if (waiter.revision > held && waiter.revision <= current) {
          sheet.waiting.delete(id)
          waiter.reject(new Error("@kirana-style/vite: the dev server's stylesheet could not be fetched", { cause }))
        }
    }
  })
  import.meta.hot.on(${JSON.stringify(ANSWER)}, ({ id, revision }) => {
    const waiter = sheet.waiting.get(id)
    if (waiter) waiter.revision = revision
    settle()
  })
  sheet.wait = () =>
    new Promise((resolve, reject) => {
      const id = ++sheet.asked
      sheet.waiting.set(id, { resolve, reject })
      import.meta.hot.send(${JSON.stringify(ASK)}, { id, held })
    })
  settle()
  import.meta.hot.send(${JSON.stringify(HELD)}, ${held})
}
`
}

/** The module compiled output imports for the runtime merge (`kirana_transform`). */
const RUNTIME = "@kirana-style/core/internal"

/**
 * This package, whose `client` entry a page imports (`waitForStyles`). Vite serves it as it is: a
 * dependency it finds on a page's first import of it is pre-bundled then, and the page reloaded,
 * which ends a browser test run with no test.
 */
const PACKAGE = "@kirana-style/vite"

/**
 * Whether `specifier` resolves from the project, so naming it to Vite cannot fail: an application
 * that only uses a listed library may not depend on `@kirana-style/core` itself.
 */
function resolves(root: string, specifier: string): boolean {
  try {
    createRequire(path.join(root, "package.json")).resolve(specifier)
    return true
  } catch {
    return false
  }
}

/**
 * Whether the environment a transform runs in writes source maps: its `build.sourcemap`, which
 * Vite leaves `false` unless asked. A context without an environment gets maps.
 */
function sourcemapsOf(context: unknown): boolean {
  const environment = (
    context as { environment?: { config: { build: { sourcemap?: unknown } } } }
  ).environment
  return (
    environment === undefined || Boolean(environment.config.build.sourcemap)
  )
}

/**
 * Whether a dev server's environment shows CSS source maps: its `dev.sourcemap.css`
 * (`css.devSourcemap` before Vite 8), which Vite leaves `false` unless asked. The live stylesheet
 * then carries its map (KRN-OUT-012), which Vite inlines in the `<style>` it injects.
 */
function cssSourcemapsOf(context: unknown): boolean {
  const environment = (
    context as {
      environment?: { config?: { dev?: { sourcemap?: { css?: boolean } } } }
    }
  ).environment
  return environment?.config?.dev?.sourcemap?.css === true
}

/**
 * Whether a hook runs for a dev server: its environment is one of the server's, whichever plugin
 * asked for the module, and before or after this plugin's `configureServer` ran.
 */
function serving(context: unknown): boolean {
  return (
    (context as { environment?: { mode?: string } }).environment?.mode === "dev"
  )
}

/**
 * The plugin, and a second pass after every other plugin's `generateBundle`. The first pass fills the
 * stylesheet asset early, before Astro inlines small stylesheets; a framework that adds its CSS asset
 * later in that hook (Qwik) is filled by the second. Vite flattens the pair in `plugins`.
 */
export default function kirana(
  options: KiranaViteOptions = {}
): [Plugin, Plugin] {
  /**
   * Every dev server this plugin serves, which stylesheet updates go to. Usually one; Nuxt runs one
   * for the client and one for the server with the same plugins, and the update must reach the one
   * the browser is connected to.
   */
  const servers = new Set<ViteDevServer>()
  let stylesheetFile = ""
  let pending: ReturnType<typeof setTimeout> | undefined
  let deadline = 0
  let sent = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  /** How many times a transform changed the stylesheet, and the count each module of it was served. */
  let revision = 0
  const served = new Map<string, number>()

  /**
   * Tells browsers the stylesheet changed, once per burst of transforms (KRN-INT-009): a save after a
   * quiet moment is sent at once, and a cold start's hundreds of transforms cost two updates, not one
   * each.
   */
  const scheduleCssUpdate = () => {
    revision++
    if (servers.size === 0) return
    const now = Date.now()
    if (pending === undefined && now - sent >= QUIET) {
      flush()
      return
    }
    if (pending === undefined) deadline = now + BURST
    else clearTimeout(pending)
    pending = setTimeout(flush, Math.max(0, Math.min(QUIET, deadline - now)))
  }

  /** Sends the update now, with whatever a burst was still holding back: a page that asks waits for it. */
  const flush = () => {
    clearTimeout(pending)
    pending = undefined
    sent = Date.now()
    push()
  }

  /**
   * Reloads the stylesheet module and tells the client to swap it, under the URL the client knows it
   * by (`/node_modules/…` installed, `/@fs/…` in a workspace).
   *
   * Vite's update stops silently at a module it has not analysed yet, and a reload would serve the
   * stylesheet a running transform cached before this change. Such a module is invalidated as an
   * edited file is, which discards that result, and the update is retried.
   *
   * With HMR off (Vitest, in a browser or not) Vite reloads nothing and sends no update: every
   * module of the stylesheet drops what it cached, so the next request reads the current one, and
   * pages are sent its revision, for the stylesheet module to fetch itself again. The modules that
   * import the stylesheet keep theirs, which `invalidateModule` would drop with it: their code does
   * not change with the rules, and a test run would compile each of them again.
   */
  const push = (attempt = 0) => {
    clearTimeout(retry)
    let unanalysed = false
    for (const server of servers) {
      const environment = server.environments.client
      const modules = [
        ...(environment.moduleGraph.getModulesByFile(stylesheetFile) ?? []),
      ]
      const hot = environment.config.server.hmr !== false
      for (const module of modules) {
        if (!hot) {
          // What `invalidateModule` does to the module itself: a transform still running is not
          // cached once it ends, and nothing cached before now is served.
          module.lastInvalidationTimestamp = Date.now()
          environment.moduleGraph.updateModuleTransformResult(module, null)
        } else if (module.isSelfAccepting !== undefined)
          void environment.reloadModule(module)
        else {
          environment.moduleGraph.invalidateModule(module)
          unanalysed = true
        }
      }
      if (!hot) environment.hot.send(CURRENT, revision)
      const urls = new Set(modules.map((module) => module.url))
      if (urls.size === 0) urls.add(fsUrl(stylesheetFile))
      server.ws.send({
        type: "update",
        updates: [...urls].map((url) => ({
          type: "css-update" as const,
          path: url,
          acceptedPath: url,
          timestamp: Date.now(),
        })),
      })
    }
    if (unanalysed && attempt < RETRIES)
      retry = setTimeout(() => push(attempt + 1), QUIET)
  }

  const { renameStylesheet, ...rest } = options
  const { plugin, session, state, filled, fill } = createKirana(rest, {
    development: serving,
    cssChanged: scheduleCssUpdate,
    bundlesCss: true,
    renames: renameStylesheet,
    sourcemaps: (context) => sourcemapsOf(context),
  })
  // Vite reports changes through `hotUpdate`, below; answering `watchChange` too would invalidate twice.
  // The cast: under Vite+ (this workspace) Vite types hooks with a bundled Rolldown, so the identical
  // shapes are distinct types.
  const { watchChange: _, ...build } = plugin as unknown as Plugin
  const load = build.load as {
    filter: unknown
    handler: (this: unknown, id: string) => unknown
  }

  const main: Plugin = {
    ...build,
    enforce: "pre",
    /** Vite's channel between plugins: which stylesheet files were filled without renaming. */
    api: { filled },

    /**
     * The live stylesheet with its source map, where the dev server shows CSS source maps: Vite's CSS
     * plugin carries a `load` hook's map through to the `<style>` it injects and to the `?direct`
     * text an update fetches, so the browser's Styles pane names the `css()` call behind each rule.
     * The sources are named from the root, and carry their text. Everything else is the build's.
     *
     * The text a page's stylesheet module is made from ends with the revision it was read at
     * (`stamp`), noted before the read: a transform that ends meanwhile makes the text newer than it
     * says, never older.
     */
    load: {
      filter: load.filter,
      async handler(id) {
        const live =
          serving(this) &&
          cleanId(id) === stylesheetFile &&
          !ASSET_QUERY.test(id)
        const end = live && !DIRECT.test(id) ? stamp(revision) : ""
        if (live && cssSourcemapsOf(this)) {
          const { css, map } = (await session()).stylesheet(false, {
            map: { sourcesFrom: state.root },
          })
          return { code: `${css}${end}`, map }
        }
        const loaded = await load.handler.call(this, id)
        // In development the build answers the stylesheet with its text.
        return live ? `${loaded as string}${end}` : loaded
      },
    } as Plugin["load"],

    /**
     * Compiled libraries (KRN-INT-008), Kirana's own preset among them, must reach the plugin: Vite
     * would otherwise pre-bundle them in development and leave them external in server builds, and
     * their `css()` and `defineTokens()` calls would run uncompiled. Naming a package the project
     * does not have changes nothing.
     */
    async config(userConfig) {
      state.root = path.resolve(userConfig.root ?? process.cwd())
      const { libraries } = await session()
      return {
        optimizeDeps: { exclude: [...libraries, PACKAGE] },
        ssr: { noExternal: [...libraries] },
      }
    },

    /**
     * The same per environment: the top-level `optimizeDeps` is the client's, and a server environment
     * that pre-bundles (Cloudflare's workerd) would run the libraries uncompiled. The runtime is named
     * up front because no source file imports it, so discovery would find it on the first request and
     * optimise again: a page reload, and in workerd a second React and a failed first page.
     */
    async configEnvironment(name, config) {
      const { libraries } = await session()
      const discovers =
        name === "client" || config.optimizeDeps?.noDiscovery === false
      return {
        optimizeDeps: {
          ...(name === "client" ? {} : { exclude: [...libraries] }),
          ...(discovers && resolves(state.root, RUNTIME)
            ? { include: [RUNTIME] }
            : {}),
        },
        // A server environment leaves dependencies external by default, so Node would import the
        // libraries as published: `ssr.noExternal` above reaches only `ssr`, not Astro 7's
        // `prerender`.
        ...(name === "client"
          ? {}
          : { resolve: { noExternal: [...libraries] } }),
      }
    },

    configResolved(config) {
      state.root = config.root
      // As Vite writes ids, which the module graph and the hooks below compare it with.
      stylesheetFile = state.stylesheetFile = slashed(
        stylesheetPath(config.root)
      )
    },

    /**
     * A dev server that shows CSS source maps maps each rule to the key that wrote it, which every
     * entry records from the first transform on: an environment starts before it compiles
     * anything, even when another plugin's `configureServer` asks for a module before this one's.
     */
    async buildStart(input) {
      if (serving(this) && cssSourcemapsOf(this))
        (await session()).recordWritten()
      await (
        build.buildStart as (this: unknown, ...args: unknown[]) => Promise<void>
      ).call(this, input)
    },

    async configureServer(devServer) {
      servers.add(devServer)
      devServer.httpServer?.once("close", () => servers.delete(devServer))
      // A server in middleware mode has no `httpServer` to say it closed, and updates stop at its
      // `close()`: `astro build` opens one with these plugins for its types and closes it before
      // bundling.
      const close = devServer.close.bind(devServer)
      devServer.close = () => {
        servers.delete(devServer)
        return close()
      }
      // A page that ran a stylesheet older than the current one missed an update: Vite's client
      // drops one for a module that has not run yet, and on a cold start every update can arrive
      // while the page is still loading its modules.
      devServer.environments.client.hot.on(HELD, (held: number) => {
        if (held < revision) push()
      })
      // A page waiting for its styles (`waitForStyles`) is told the revision to wait for, at once,
      // and a page behind it is sent the update a burst may still be holding back.
      devServer.environments.client.hot.on(
        ASK,
        (asked: { id: number; held: number }, client) => {
          client.send(ANSWER, { id: asked.id, revision })
          if (asked.held < revision) flush()
        }
      )
      // An edited, created or deleted `kirana.config.*` restarts the server, which opens a new
      // Driver on it and compiles every module again. Vite watches its root; the file may be in a
      // folder above it (`hostRoot`).
      const configured = configVersion(state.root)
      const configFile = configFileOf(state.root)
      if (configFile) devServer.watcher.add(configFile)
      devServer.watcher.on("all", (_event, file) => {
        if (
          path.basename(file).startsWith("kirana.config.") &&
          configVersion(state.root) !== configured
        )
          void devServer.restart()
      })
    },

    async hotUpdate({ file, modules }) {
      const affected = (await session()).invalidate(file)
      const extra = affected.flatMap((dependent) => [
        ...(this.environment.moduleGraph.getModulesByFile(dependent) ?? []),
      ])
      return extra.length ? [...modules, ...extra] : undefined
    },
  }
  /**
   * What runs after Vite's own plugins. On a dev server, the stylesheet module, once Vite's CSS
   * plugin has made it a script, reports the revision it holds when the page runs it and follows
   * newer ones Vite does not deliver (`stylesheetClient`): the revision its text ends with
   * (`stamp`), which is taken out, else the one `load` noted when the module read the stylesheet.
   * In a build, the stylesheets other plugins added are filled.
   */
  const late: Plugin = {
    name: "kirana:late",
    enforce: "post",
    load: {
      order: "pre",
      filter: { id: /stylesheet\.css/ },
      handler(id) {
        if (cleanId(id) === stylesheetFile) served.set(id, revision)
        return null
      },
    },
    transform: {
      order: "post",
      filter: { id: /stylesheet\.css/ },
      handler(code, id) {
        if (
          !serving(this) ||
          cleanId(id) !== stylesheetFile ||
          !code.includes(INJECTS)
        )
          return null
        const stamped = STAMP.exec(code)
        const held = stamped ? Number(stamped[1]) : (served.get(id) ?? 0)
        return `${code.replace(STAMP, "")}\n${stylesheetClient(held)}`
      },
    },
    generateBundle: {
      order: "post",
      async handler(output, bundle) {
        await fill(bundle, this, output)
      },
    },
  }
  return [main, late]
}
