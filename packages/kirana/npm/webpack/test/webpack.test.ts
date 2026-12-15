import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { rspack } from "@rspack/core"
import MiniCssExtractPlugin from "mini-css-extract-plugin"
import webpack from "webpack"
import { Driver } from "@kirana-style/compiler"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import { PLACEHOLDER, decodeMappings } from "@kirana-style/compiler/host"

import { KiranaPlugin, writesMaps } from "../src/index.ts"
import type { Compiler } from "../src/index.ts"
import kiranaLoader from "../src/loader.ts"
import type { LoaderContext } from "../src/loader.ts"
import { createSession, sessions } from "../src/session.ts"

const require = createRequire(import.meta.url)
// The bundlers load `loader-shim.mjs`, which calls this module's instance of the loader: one instance,
// so its coverage is measured once rather than split across two copies.
;(globalThis as { [key: symbol]: unknown })[
  Symbol.for("kirana.webpack.test-loader")
] = kiranaLoader
const shim = path.join(import.meta.dirname, "loader-shim.mjs")
const created: string[] = []
function app(): string {
  const directory = mkdtempSync(path.join(import.meta.dirname, ".app-"))
  cpSync(path.join(import.meta.dirname, "app"), directory, { recursive: true })
  created.push(directory)
  return directory
}
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

type Options = {
  bundler?: "webpack" | "rspack"
  css?: "native" | "extract"
  mode?: "production" | "development"
  plugin?: ConstructorParameters<typeof KiranaPlugin>[0]
  /** A persistent cache, which restores modules without running loaders. */
  cache?: boolean
  /** Which source maps the compiler writes; none by default. */
  devtool?: string
}

/** Builds the app and returns its stylesheet, its JavaScript, and what the compiler reported. */
async function bundle(root: string, options: Options = {}) {
  const { bundler = "webpack", css = "native", mode = "production" } = options
  const out = path.join(root, "dist")
  const extract = css === "extract"
  const config = {
    mode,
    context: root,
    ...(options.cache
      ? {
          cache: {
            type: "filesystem",
            cacheDirectory: path.join(root, ".cache"),
          },
        }
      : {}),
    entry: "./src/main.js",
    devtool: options.devtool ?? (false as const),
    output: {
      path: out,
      filename: "[name].[contenthash].js",
      cssFilename: "[name].[contenthash].css",
    },
    ...(bundler === "webpack" && !extract
      ? { experiments: { css: true } }
      : {}),
    module: {
      rules: extract
        ? [
            {
              test: /\.css$/,
              use: [MiniCssExtractPlugin.loader, require.resolve("css-loader")],
            },
          ]
        : bundler === "rspack"
          ? [{ test: /\.css$/, type: "css" }]
          : [],
    },
    plugins: [
      new KiranaPlugin({ loader: shim, ...options.plugin }),
      ...(extract
        ? [new MiniCssExtractPlugin({ filename: "[name].[contenthash].css" })]
        : []),
    ],
  }
  const stats = await new Promise<{
    hasErrors: () => boolean
    toJson: (options: object) => {
      errors?: { message: string }[]
      warnings?: { message: string }[]
    }
  }>((resolve, reject) => {
    const callback = (error: Error | null, result: unknown) =>
      error ? reject(error) : resolve(result as never)
    if (bundler === "rspack") rspack(config as never, callback as never)
    else webpack(config as never, callback as never)
  })
  const json = stats.toJson({ errors: true, warnings: true })
  // A build with errors emits nothing.
  const files = existsSync(out) ? readdirSync(out) : []
  const read = (suffix: string) =>
    files
      .filter((file) => file.endsWith(suffix))
      .map((file) => readFileSync(path.join(out, file), "utf8"))
      .join("\n")
  return {
    files,
    css: read(".css"),
    cssMap: read(".css.map"),
    js: read(".js"),
    errors: (json.errors ?? []).map((error) => error.message).join("\n"),
    warnings: (json.warnings ?? [])
      .map((warning) => warning.message)
      .join("\n"),
  }
}

/** Every module compiles off the host's thread (`transformAsync`) and none on it (`transform`). */
function offThread() {
  const sync = vi.spyOn(Driver.prototype, "transform")
  const async = vi.spyOn(Driver.prototype, "transformAsync")
  return () => {
    expect(async).toHaveBeenCalled()
    expect(sync).not.toHaveBeenCalled()
    sync.mockRestore()
    async.mockRestore()
  }
}

describe("KRN-INT-003 webpack and Rspack", () => {
  it("webpack with native CSS: every atom, including a module built after the stylesheet", async () => {
    const { css, js, files, errors } = await bundle(app())
    expect(errors).toBe("")
    expect(css).toContain("@layer kirana")
    expect(css).toContain("display:grid")
    expect(css).toContain("outline-offset:3px")
    expect(css).not.toContain("kirana-placeholder")
    expect(js).toContain("k5P_")
    // realContentHash named the file by the finished stylesheet, not by the placeholder: other
    // styles, another name.
    const other = app()
    writeFileSync(
      path.join(other, "src/later.js"),
      'import { css } from "@kirana-style/core"\nexport const later = css({ outlineOffset: "4px" })\n'
    )
    const name = (list: string[]) => list.find((file) => file.endsWith(".css"))
    expect(name((await bundle(other)).files)).not.toBe(name(files))
  })

  it("compiles modules a persistent cache restored, which skip the loader", async () => {
    const root = app()
    // The loader and the restored modules alike compile off webpack's thread.
    const compiled = offThread()
    const first = await bundle(root, { cache: true })
    expect(first.css).toContain("display:grid")
    // Another process, as the next build is: a session that has compiled nothing yet.
    const fresh = { driver: { importModule: (url: string) => import(url) } }
    const second = await bundle(root, { cache: true, plugin: fresh })
    expect(second.errors).toBe("")
    expect(second.css).toContain("display:grid")
    expect(second.css).toBe(first.css)
    compiled()
  })

  it("webpack with css-loader and mini-css-extract-plugin, as Next.js builds", async () => {
    const { css, errors } = await bundle(app(), { css: "extract" })
    expect(errors).toBe("")
    expect(css).toContain("outline-offset:3px")
  })

  it("Rspack with native CSS", async () => {
    const { css, js, errors } = await bundle(app(), { bundler: "rspack" })
    expect(errors).toBe("")
    expect(css).toContain("outline-offset:3px")
    expect(js).toContain("k5P_")
  })

  it.each([
    ["webpack", "native"],
    ["webpack", "extract"],
    ["rspack", "native"],
  ] as const)(
    "%s with %s CSS carries the stylesheet's map where devtool writes maps (KRN-OUT-012)",
    async (bundler, css) => {
      const main = readFileSync(
        path.join(import.meta.dirname, "app/src/main.js"),
        "utf8"
      )
      // Each in a folder of its own, so one's output is not read as another's.
      const built = (devtool?: string) =>
        bundle(app(), { bundler, css, devtool })
      const linked = await built("source-map")
      expect(linked.errors).toBe("")
      const name = linked.files.find((file) => file.endsWith(".css"))!
      expect(linked.css).toContain(`/*# sourceMappingURL=${name}.map*/`)
      const map = JSON.parse(linked.cssMap)
      // Named as devtool names every module, from the source the stylesheet's rules came from.
      const source = map.sources.indexOf(
        map.sources.find((found: string) => found.endsWith("/src/main.js"))
      )
      expect(map.sources[source]).toMatch(
        /^webpack:\/\/[^/]*\/\.\/src\/main\.js$/
      )
      expect(map.sourcesContent[source]).toBe(main)
      const lines = decodeMappings(map.mappings)
      for (const declaration of ["display:grid", "gap:1rem"]) {
        const at = linked.css.indexOf(declaration)
        const line = linked.css.slice(0, at).split("\n").length - 1
        const column = at - linked.css.lastIndexOf("\n", at - 1) - 1
        // The segment the declaration is in: the last one starting at or before it.
        const segment = lines[line]!.filter((found) => found[0]! <= column).at(
          -1
        )!
        const key = main.indexOf(`${declaration.split(":")[0]}:`)
        expect(segment.slice(1, 4)).toEqual([
          source,
          main.slice(0, key).split("\n").length - 1,
          key - main.lastIndexOf("\n", key - 1) - 1,
        ])
      }
      // `hidden-source-map`: the file, without the comment.
      const hidden = await built("hidden-source-map")
      expect(hidden.css).not.toContain("sourceMappingURL")
      expect(JSON.parse(hidden.cssMap).mappings).toBe(map.mappings)
      // Off, the default: no map, and the same stylesheet.
      const off = await built()
      expect(off.cssMap).toBe("")
      expect(off.css).not.toContain("sourceMappingURL")
      expect(linked.css.startsWith(off.css.trimEnd())).toBe(true)
    }
  )

  it("development mode writes the stylesheet unminified", async () => {
    const { css } = await bundle(app(), { mode: "development" })
    expect(css).toContain("display: grid;")
  })

  it.each(["webpack", "rspack"] as const)(
    "%s watch rebuilds see every file changed or deleted together, not only the first",
    async (bundler) => {
      const root = app()
      const file = (name: string) => path.join(root, "src", name)
      const config = {
        mode: "development",
        context: root,
        entry: "./src/main.js",
        devtool: false as const,
        output: { path: path.join(root, "dist") },
        ...(bundler === "webpack" ? { experiments: { css: true } } : {}),
        module: {
          rules: bundler === "rspack" ? [{ test: /\.css$/, type: "css" }] : [],
        },
        plugins: [new KiranaPlugin({ loader: shim })],
      }
      const compiler = (bundler === "rspack"
        ? rspack(config as never)
        : webpack(config as never)) as unknown as {
        options: {
          module: { rules: { use?: { options?: { session?: string } }[] }[] }
        }
        watch: (
          options: object,
          callback: (error: Error | null) => void
        ) => { close: (callback: () => void) => void }
      }
      const id = compiler.options.module.rules[0]!.use![0]!.options!.session!
      // Unchanged modules are answered from their first transform (D-085), and every file the
      // watcher batched reaches the engine first, so nothing is answered stale.
      const reuse = vi.spyOn(Driver.prototype, "reuseTransforms")
      const driver = await sessions.get(id)!.driver()
      expect(reuse).toHaveBeenCalledTimes(1)
      reuse.mockRestore()
      const invalidated = vi.spyOn(driver, "invalidate")
      const removed = vi.spyOn(driver, "remove")
      const stylesheet = () => driver.stylesheet(false)
      // Resolves at the end of the first build after which `ready` holds.
      let check = () => {}
      const until = (ready: () => boolean) =>
        new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`timed out:\n${stylesheet()}`)),
            15_000
          )
          check = () => {
            if (!ready()) return
            clearTimeout(timer)
            resolve()
          }
          check()
        })
      const watching = compiler.watch({ aggregateTimeout: 300 }, (error) => {
        if (error) throw error
        check()
      })
      try {
        await until(() => /outline-offset: 3px/.test(stylesheet()))
        // A token and a style, saved together.
        writeFileSync(
          file("tokens.js"),
          'import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { 4: "2rem" })\n'
        )
        writeFileSync(
          file("later.js"),
          'import { css } from "@kirana-style/core"\nexport const later = css({ outlineOffset: "5px" })\n'
        )
        const called = (spy: { mock: { calls: string[][] } }, name: string) =>
          spy.mock.calls.some(([given]) => given === file(name))
        await until(
          () =>
            called(invalidated, "tokens.js") &&
            called(invalidated, "later.js") &&
            /outline-offset: 5px/.test(stylesheet())
        )
        expect(stylesheet()).toContain("gap: 2rem")
        expect(stylesheet()).not.toContain("gap: 1rem")
        // A module deleted, and the one that imported it changed, in one batch: its atoms go.
        writeFileSync(file("late.js"), "export const late = undefined\n")
        rmSync(file("later.js"))
        await until(
          () =>
            called(removed, "later.js") && !/outline-offset/.test(stylesheet())
        )
      } finally {
        await new Promise<void>((resolve) => watching.close(resolve))
      }
    },
    40_000
  )

  it("fails on error diagnostics and warns on the rest", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/later.js"),
      'import { css } from "@kirana-style/core"\nexport const later = css({ colour: "red" })\n'
    )
    expect((await bundle(root)).errors).toContain("unknown-property")

    const info = app()
    writeFileSync(
      path.join(info, "src/later.js"),
      'import { css } from "@kirana-style/core"\nexport const later = css({ color: { "[data-a]": "red", "[data-b]": "blue" } })\n'
    )
    const { warnings } = await bundle(info, {
      plugin: { reportInfo: true, root: info },
    })
    expect(warnings).toContain("ambiguous-precedence")
  })

  it("reports project warnings once every module is built", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/later.js"),
      'import { css, cx, relation } from "@kirana-style/core"\nconst field = relation("field")\nexport const later = cx(field.anchor, css({ outlineOffset: "3px" }))\n'
    )
    expect((await bundle(root)).warnings).toContain("relation-unused")
  })

  it("reports project diagnostics once every module is built", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/later.js"),
      'import { css, relation } from "@kirana-style/core"\nconst field = relation("field")\nexport const later = css({ opacity: { [field.within()]: 0.5 } })\n'
    )
    expect((await bundle(root)).errors).toContain("relation-without-anchor")
  })
})

describe("the loader and plugin contract", () => {
  it("refuses to run without the plugin", async () => {
    const error = await new Promise<Error | null>((resolve) =>
      kiranaLoader.call(
        {
          getOptions: () => ({ session: "missing" }),
          async: () => resolve,
        } as unknown as LoaderContext,
        ""
      )
    )
    expect(error?.message).toContain("new KiranaPlugin()")
  })

  it("answers every kind of module", async () => {
    const root = app()
    const stylesheet = path.join(root, "kirana.css")
    const id = createSession({}, root, stylesheet, true)
    const load = (resourcePath: string, source: string) =>
      new Promise<{ error: Error | null; code?: string; map?: unknown }>(
        (resolve) =>
          kiranaLoader.call(
            {
              resourcePath,
              resourceQuery: "",
              getOptions: () => ({ session: id }),
              async:
                () => (error: Error | null, code?: string, map?: unknown) =>
                  resolve({ error, code, map }),
              addDependency: () => {},
              emitWarning: () => {},
            },
            source,
            "input map"
          )
      )
    const main = path.join(root, "src/later.js")
    const compiled = await load(main, readFileSync(main, "utf8"))
    expect(compiled.code).toContain("k")
    expect(compiled.map).toMatchObject({ version: 3 })
    expect((await load(stylesheet, "")).code).toBe(PLACEHOLDER)
    expect(await load(path.join(root, "src/a.css"), "a{}")).toEqual({
      error: null,
      code: "a{}",
      map: "input map",
    })
    const comment = "// @kirana-style/ in a comment\nexport const x = 1\n"
    expect((await load(path.join(root, "src/plain.js"), comment)).code).toBe(
      comment
    )
    const failed = await load(
      path.join(root, "src/bad.js"),
      'import { css } from "@kirana-style/core"\nexport const bad = css({ colour: "red" })\n'
    )
    expect(failed.error?.message).toContain("unknown-property")
  })

  it("shares one Driver per project across compilers, never an injected one", async () => {
    const root = app()
    const shared = (options: object) =>
      sessions.get(createSession(options, root, "", true))!.driver
    const server = shared({})
    expect(shared({})).toBe(server)
    expect(shared({ config: { names: { prefix: "ds" } } })).not.toBe(server)
    expect(shared({ reportInfo: true })).not.toBe(server)
    const native = { Compiler: class {} } as never
    const injected = shared({ driver: { native } })
    expect(injected).not.toBe(server)
    expect(shared({ driver: { native } })).not.toBe(injected)
  })

  it("while watching, answers the stylesheet live and rewrites the file it follows", async () => {
    const hooks: Record<string, () => Promise<void>> = {}
    const tap = (name: string) => ({
      tap: () => {},
      tapPromise: (_: string, hook: () => Promise<void>) =>
        (hooks[name] = hook),
    })
    const root = app()
    const compiler = {
      context: root,
      options: {
        module: { rules: [] as { use: { options: { session: string } }[] }[] },
      },
      webpack: { WebpackError: Error },
      hooks: {
        thisCompilation: tap("thisCompilation"),
        watchRun: tap("watchRun"),
        done: tap("done"),
      },
    }
    new KiranaPlugin({ driver: { importModule: (url) => import(url) } }).apply(
      compiler as unknown as Compiler
    )
    await hooks.watchRun!()
    await hooks.watchRun!()
    const session = sessions.get(
      compiler.options.module.rules[1]!.use[0]!.options.session
    )!
    const live = session.live!
    expect(readFileSync(live, "utf8")).toBe("")
    const dependencies: string[] = []
    const answer = await new Promise<string | undefined>((resolve) =>
      kiranaLoader.call(
        {
          resourcePath: session.stylesheetFile,
          resourceQuery: "",
          getOptions: () => ({
            session: [...sessions].find(([, value]) => value === session)![0],
          }),
          async: () => (_: Error | null, code?: string) => resolve(code),
          addDependency: (file: string) => void dependencies.push(file),
          emitWarning: () => {},
        },
        ""
      )
    )
    expect(dependencies).toEqual([live])
    expect(answer).toContain("@layer kirana")
    await hooks.done!()
    expect(readFileSync(live, "utf8")).toContain("@layer kirana")
    await hooks.done!()
  })

  it("while watching with source maps, answers the stylesheet with its map (KRN-OUT-012)", async () => {
    const hooks: Record<string, () => Promise<void>> = {}
    const tap = (name: string) => ({
      tap: () => {},
      tapPromise: (_: string, hook: () => Promise<void>) =>
        (hooks[name] = hook),
    })
    const root = app()
    const compiler = {
      context: root,
      options: {
        devtool: "eval-source-map",
        module: { rules: [] as { use: { options: { session: string } }[] }[] },
      },
      webpack: { WebpackError: Error },
      hooks: {
        thisCompilation: tap("thisCompilation"),
        watchRun: tap("watchRun"),
        done: tap("done"),
      },
    }
    new KiranaPlugin({ driver: { importModule: (url) => import(url) } }).apply(
      compiler as unknown as Compiler
    )
    await hooks.watchRun!()
    const id = compiler.options.module.rules[1]!.use[0]!.options.session
    const session = sessions.get(id)!
    expect(session.maps).toBe(true)
    const run = (file: string, source: string, sourceMap: boolean) =>
      new Promise<{ code?: string; map?: { sources: string[] } }>((resolve) =>
        kiranaLoader.call(
          {
            resourcePath: file,
            resourceQuery: "",
            sourceMap,
            getOptions: () => ({ session: id }),
            async: () => (_: Error | null, code?: string, map?: unknown) =>
              resolve({ code, map: map as { sources: string[] } }),
            addDependency: () => {},
            emitWarning: () => {},
          },
          source
        )
      )
    const main = path.join(root, "src/main.js")
    await run(main, readFileSync(main, "utf8"), true)
    const answer = await run(session.stylesheetFile, "", true)
    expect(answer.code).toContain("display:")
    // Absolute sources, which the CSS loaders and `devtool` name as they name every module.
    expect(answer.map!.sources).toContain(main)
    // A loader context that writes no maps gets the stylesheet alone.
    expect((await run(session.stylesheetFile, "", false)).map).toBeUndefined()
  })

  it("writes maps where devtool names them, or the configuration adds webpack's plugin itself", () => {
    class SourceMapDevToolPlugin {}
    const compiler = (options: object) =>
      ({
        options: { module: { rules: [] }, ...options },
        webpack: { SourceMapDevToolPlugin },
      }) as unknown as Compiler
    expect(writesMaps(compiler({}))).toBe(false)
    expect(writesMaps(compiler({ devtool: false }))).toBe(false)
    expect(writesMaps(compiler({ devtool: "eval" }))).toBe(false)
    expect(writesMaps(compiler({ devtool: "hidden-source-map" }))).toBe(true)
    expect(
      writesMaps(
        compiler({ devtool: [{ type: "javascript", use: "source-map" }] })
      )
    ).toBe(false)
    expect(
      writesMaps(
        compiler({
          devtool: [{ type: "css" }, { type: "css", use: "source-map" }],
        })
      )
    ).toBe(true)
    expect(writesMaps(compiler({ plugins: [{}] }))).toBe(false)
    expect(
      writesMaps(compiler({ plugins: [new SourceMapDevToolPlugin()] }))
    ).toBe(true)
  })

  it("hands every file changed or deleted since the last run to the Driver, before the run", async () => {
    const hooks: Record<string, () => Promise<void>> = {}
    const tap = (name: string) => ({
      tap: () => {},
      tapPromise: (_: string, hook: () => Promise<void>) =>
        (hooks[name] = hook),
    })
    const root = app()
    const compiler: {
      context: string
      options: {
        module: { rules: { use: { options: { session: string } }[] }[] }
      }
      modifiedFiles?: Set<string>
      removedFiles?: Set<string>
      [key: string]: unknown
    } = {
      context: root,
      options: { module: { rules: [] } },
      webpack: { WebpackError: Error },
      hooks: {
        thisCompilation: tap("thisCompilation"),
        watchRun: tap("watchRun"),
        done: tap("done"),
      },
    }
    new KiranaPlugin({ driver: { importModule: (url) => import(url) } }).apply(
      compiler as unknown as Compiler
    )
    const session = sessions.get(
      compiler.options.module.rules[1]!.use[0]!.options.session
    )!
    const driver = await session.driver()
    const invalidate = vi.spyOn(driver, "invalidate")
    const remove = vi.spyOn(driver, "remove")
    // The first run: neither set exists yet.
    await hooks.watchRun!()
    expect(invalidate).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    // A save-all: every file of the batch, not only the first, and the deleted one leaves the
    // graph, so a later build compiles it again if it comes back.
    const file = (name: string) => path.join(root, "src", name)
    session.compiled.add(file("late.js"))
    compiler.modifiedFiles = new Set([file("tokens.js"), file("later.js")])
    compiler.removedFiles = new Set([file("late.js")])
    await hooks.watchRun!()
    expect(invalidate.mock.calls).toEqual([
      [file("tokens.js")],
      [file("later.js")],
    ])
    expect(remove.mock.calls).toEqual([[file("late.js")]])
    expect(session.compiled.has(file("late.js"))).toBe(false)
  })

  it("opens a new Driver for every compiler of the project once kirana.config.* changes", async () => {
    const root = app()
    const config = path.join(root, "kirana.config.json")
    writeFileSync(config, "{}")
    // Two compilers of one project, as Next.js's server and client are.
    const compilers = [0, 1].map(() => {
      const hooks: Record<string, () => Promise<void>> = {}
      const tap = (name: string) => ({
        tap: () => {},
        tapPromise: (_: string, hook: () => Promise<void>) =>
          (hooks[name] = hook),
      })
      const compiler = {
        context: root,
        options: {
          module: {
            rules: [] as { use: { options: { session: string } }[] }[],
          },
        },
        webpack: { WebpackError: Error },
        hooks: {
          thisCompilation: tap("thisCompilation"),
          watchRun: tap("watchRun"),
          done: tap("done"),
        },
      }
      new KiranaPlugin().apply(compiler as unknown as Compiler)
      const session = sessions.get(
        compiler.options.module.rules[1]!.use[0]!.options.session
      )!
      return { hooks, session }
    })
    const [server, client] = compilers as [
      (typeof compilers)[0],
      (typeof compilers)[0],
    ]
    const first = await server.session.driver()
    expect(await client.session.driver()).toBe(first)
    expect(first.prefix).toBe("k")
    server.session.compiled.add(path.join(root, "src/main.js"))
    writeFileSync(config, '{ "names": { "prefix": "ds" } }')
    const later = new Date(Date.now() + 5000)
    utimesSync(config, later, later)
    await server.hooks.watchRun!()
    // The second compiler finds the Driver opened on the new configuration, and keeps it.
    await client.hooks.watchRun!()
    const second = await server.session.driver()
    expect(second).not.toBe(first)
    expect(second.prefix).toBe("ds")
    expect(await client.session.driver()).toBe(second)
    // Its modules compile again: none counts as compiled by the old Driver.
    expect(server.session.compiled.size).toBe(0)
  })

  it("depends on kirana.config.*, and recovers once a configuration that failed to load is fixed", async () => {
    const hooks: Record<string, () => Promise<void>> = {}
    const tap = (name: string) => ({
      tap: () => {},
      tapPromise: (_: string, hook: () => Promise<void>) =>
        (hooks[name] = hook),
    })
    const root = app()
    const config = path.join(root, "kirana.config.json")
    writeFileSync(config, "{ not json")
    const compiler = {
      context: root,
      options: {
        module: { rules: [] as { use: { options: { session: string } }[] }[] },
      },
      webpack: { WebpackError: Error },
      hooks: {
        thisCompilation: tap("thisCompilation"),
        watchRun: tap("watchRun"),
        done: tap("done"),
      },
    }
    new KiranaPlugin().apply(compiler as unknown as Compiler)
    const id = compiler.options.module.rules[1]!.use[0]!.options.session
    const main = path.join(root, "src/main.js")
    const load = () => {
      const dependencies: string[] = []
      return new Promise<{ error: Error | null; dependencies: string[] }>(
        (resolve) =>
          kiranaLoader.call(
            {
              resourcePath: main,
              resourceQuery: "",
              getOptions: () => ({ session: id }),
              async: () => (error: Error | null) =>
                resolve({ error, dependencies }),
              addDependency: (file: string) => void dependencies.push(file),
              emitWarning: () => {},
            },
            readFileSync(main, "utf8")
          )
      )
    }
    // A watch run and its end with the configuration broken: the loader says why, and the build
    // watches the file.
    await hooks.watchRun!()
    const failed = await load()
    expect(failed.error?.message).toContain("kirana.config.json")
    expect(failed.dependencies).toEqual([config])
    await hooks.done!()
    writeFileSync(config, "{}")
    await hooks.watchRun!()
    const fixed = await load()
    expect(fixed.error).toBeNull()
    expect(fixed.dependencies).toContain(config)
    await hooks.done!()
  })

  it("fills the stylesheet asset that holds the placeholder", async () => {
    const hooks: Record<string, (value: unknown) => unknown> = {}
    const tap = (name: string) => ({
      tap: (_: string, hook: (value: unknown) => unknown) =>
        (hooks[name] = hook),
      tapPromise: (_: string, hook: (value: unknown) => unknown) =>
        (hooks[name] = hook),
    })
    const compiler = {
      context: app(),
      options: { module: { rules: [] } },
      webpack: {
        WebpackError: Error,
        Compilation: { PROCESS_ASSETS_STAGE_OPTIMIZE: 100 },
        sources: {
          RawSource: class {
            text: string
            constructor(text: string) {
              this.text = text
            }
            source() {
              return this.text
            }
          },
        },
      },
      hooks: {
        thisCompilation: tap("thisCompilation"),
        watchRun: tap("watchRun"),
        done: tap("done"),
      },
    } as unknown as Compiler
    // Not watching: `done` has nothing to keep up to date.
    new KiranaPlugin().apply(compiler)
    await hooks.done!(undefined)
    expect(compiler.options.module.rules).toHaveLength(2)

    // Only a CSS asset holding the placeholder is rewritten.
    let fill: () => Promise<void> = async () => {}
    const updated: string[] = []
    hooks.thisCompilation!({
      getAssets: () =>
        [
          ["main.js", PLACEHOLDER],
          ["other.css", "a{}"],
          ["main.css", `a{}${PLACEHOLDER}`],
        ].map(([name, text]) => ({ name, source: { source: () => text } })),
      updateAsset: (name: string, source: { source: () => string }) =>
        updated.push(`${name}: ${source.source()}`),
      hooks: {
        finishModules: { tapPromise: () => {} },
        processAssets: {
          tapPromise: (_: unknown, hook: () => Promise<void>) => (fill = hook),
        },
      },
    })
    await fill()
    expect(updated).toEqual([
      expect.stringMatching(/^main\.css: a\{\}@layer kirana/),
    ])
  })
})
