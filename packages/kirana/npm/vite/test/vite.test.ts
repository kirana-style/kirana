import { EventEmitter } from "node:events"
import { createRequire } from "node:module"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { stripVTControlCharacters } from "node:util"
import {
  afterAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vite-plus/test"
import { build, createServer } from "vite"
import type { Rolldown } from "vite"

import { Driver } from "@kirana-style/compiler"
import {
  decodeMappings,
  readInlineMap,
  readMapComment,
} from "@kirana-style/compiler/host"

import kirana, {
  PLACEHOLDER,
  cleanId,
  cssLayer,
  wrapInLayer,
  readSource,
  renameAsset,
} from "../src/index.ts"
import { waitForStyles } from "../src/client.ts"

/** The original `[line, column]` of every mapped segment of a source map's `mappings`. */
function originals(mappings: string): number[][] {
  const digits =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  const out: number[][] = []
  let [line, column] = [0, 0]
  for (const segment of mappings.split(/[;,]/).filter(Boolean)) {
    const fields: number[] = []
    let [value, shift] = [0, 0]
    for (const character of segment) {
      const digit = digits.indexOf(character)
      value += (digit & 31) << shift
      shift += 5
      if (digit < 32) {
        fields.push(value & 1 ? -(value >> 1) : value >> 1)
        ;[value, shift] = [0, 0]
      }
    }
    if (fields.length < 4) continue
    line += fields[2]!
    column += fields[3]!
    out.push([line, column])
  }
  return out
}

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

describe("helpers", () => {
  it("cleans ids and renames assets by content", () => {
    expect(cleanId("/a/b.css?direct&t=1")).toBe("/a/b.css")
    expect(renameAsset("assets/index-AbC12345.css", "x")).toMatch(
      /^assets\/index-[\w-]{8}\.css$/
    )
    expect(renameAsset("main.css", "x")).toMatch(/^main-[\w-]{8}\.css$/)
    expect(renameAsset("a.css", "x")).toBe(renameAsset("a.css", "x"))
  })

  it("reads a diagnostic's source relative to the root, or nothing", () => {
    expect(readSource(import.meta.dirname, "app/index.html")).toContain("<")
    expect(readSource(import.meta.dirname, "missing.tsx")).toBeUndefined()
  })
})

describe("cssLayer", () => {
  it("wraps a stylesheet in the layer, keeping @charset and @import first", () => {
    expect(wrapInLayer("* { padding: 0 }", "vendor")).toBe(
      "@layer vendor {\n* { padding: 0 }\n}\n"
    )
    expect(
      wrapInLayer(
        '@charset "utf-8";\n@import "./a.css";\n@import "./b.css" layer(own);\np { margin: 0 }',
        "vendor"
      )
    ).toBe(
      '@charset "utf-8";\n@import "./a.css" layer(vendor);\n@import "./b.css" layer(own);\n@layer vendor {\np { margin: 0 }\n}\n'
    )

    // A comment among the leading statements stays with them; an unclosed one, or an import
    // without its semicolon, ends them, and the rest is wrapped as it is.
    expect(wrapInLayer('/* © */\n@import "./a.css";\na {}', "v")).toBe(
      '/* © */\n@import "./a.css" layer(v);\n@layer v {\na {}\n}\n'
    )
    expect(wrapInLayer("/* open\na {}", "v")).toBe(
      "@layer v {\n/* open\na {}\n}\n"
    )
    expect(wrapInLayer('@import "./a.css"', "v")).toBe(
      '@layer v {\n@import "./a.css"\n}\n'
    )
    // Linear on what a pattern could backtrack over: a long run of spaces after the keyword.
    const spaces = `@import ${" ".repeat(200_000)}x`
    const started = performance.now()
    wrapInLayer(spaces, "v")
    expect(performance.now() - started).toBeLessThan(100)
  })

  it("wraps only the stylesheets it is given, by path or pattern", () => {
    type Handler = (code: string, id: string) => { code: string } | null
    const handler = (plugin: ReturnType<typeof cssLayer>) =>
      (plugin.transform as { handler: Handler }).handler
    const byPath = handler(cssLayer("vitepress", "vitepress/dist/client/"))
    expect(
      byPath(
        "p {}",
        "C:\\app\\node_modules\\vitepress\\dist\\client\\base.css?direct"
      )?.code
    ).toBe("@layer vitepress {\np {}\n}\n")
    expect(byPath("p {}", "/app/src/own.css")).toBeNull()
    const byPattern = handler(cssLayer("vendor", /\/carousel\//))
    expect(
      byPattern("p {}", "/app/node_modules/carousel/style.css")?.code
    ).toBe("@layer vendor {\np {}\n}\n")
    expect(cssLayer("vendor", "x").name).toBe("kirana:css-layer:vendor")
  })
})

describe("KRN-INT-009 several dev servers", () => {
  it("serves the live stylesheet to a dev server's environment, and the placeholder to a build's", async () => {
    type Hook = (this: unknown, ...args: unknown[]) => unknown
    const root = app()
    const [plugin] = kirana()
    ;(plugin.configResolved as Hook)({ root })
    const stylesheet = createRequire(path.join(root, "package.json")).resolve(
      "@kirana-style/core/stylesheet.css"
    )
    const load = (mode: string) =>
      (plugin.load as { handler: Hook }).handler.call(
        { environment: { mode, config: {} } },
        stylesheet
      )
    expect(await load("dev")).toContain("@layer kirana")
    expect(await load("build")).toBe(PLACEHOLDER)
  })

  it("sends stylesheet updates to each open server, and forgets one that closes", async () => {
    type Hook = (this: unknown, ...args: unknown[]) => unknown
    const root = app()
    const [plugin] = kirana()
    ;(plugin.configResolved as Hook)({ root })
    // A page reporting an older stylesheet than the current one has every open server send it.
    let held: (revision: number) => void = () => {}
    const open = (httpServer: EventEmitter | null) => {
      const server = {
        httpServer,
        environments: {
          client: {
            hot: {
              on(event: string, listener: (revision: number) => void) {
                if (event === "kirana:stylesheet") held = listener
              },
            },
            config: { server: { hmr: true } },
            moduleGraph: { getModulesByFile: () => undefined },
          },
        },
        ws: { send: vi.fn() },
        close: async () => {},
        watcher: { add() {}, on() {} },
      }
      ;(plugin.configureServer as Hook)(server)
      return server
    }
    const httpServer = new EventEmitter()
    const listening = open(httpServer)
    // In middleware mode there is no `httpServer`: closing the server forgets it.
    const middleware = open(null)
    held(-1)
    expect(listening.ws.send).toHaveBeenCalledTimes(1)
    expect(middleware.ws.send).toHaveBeenCalledTimes(1)
    httpServer.emit("close")
    held(-1)
    expect(listening.ws.send).toHaveBeenCalledTimes(1)
    expect(middleware.ws.send).toHaveBeenCalledTimes(2)
    await middleware.close()
    held(-1)
    expect(middleware.ws.send).toHaveBeenCalledTimes(2)
  })
})

describe("a changed kirana.config.*", () => {
  it("restarts the dev server, which opens a new Driver on it", async () => {
    type Hook = (this: unknown, ...args: unknown[]) => unknown
    // Vite's root is a folder of the package; the configuration is beside package.json, outside
    // what Vite watches.
    const root = app()
    const config = path.join(root, "kirana.config.json")
    writeFileSync(config, "{}")
    const [plugin] = kirana()
    ;(plugin.configResolved as Hook)({ root: path.join(root, "src") })
    const watcher = Object.assign(new EventEmitter(), { add: vi.fn() })
    const restart = vi.fn(async () => {})
    ;(plugin.configureServer as Hook)({
      httpServer: null,
      environments: { client: { hot: { on() {} } } },
      close: async () => {},
      watcher,
      restart,
    })
    expect(watcher.add).toHaveBeenCalledWith(config)
    // Another file, or the configuration saved unchanged: nothing to do.
    watcher.emit("all", "change", path.join(root, "src/main.ts"))
    watcher.emit("all", "change", config)
    expect(restart).not.toHaveBeenCalled()
    writeFileSync(config, '{ "names": { "prefix": "ds" } }')
    const later = new Date(Date.now() + 5000)
    utimesSync(config, later, later)
    watcher.emit("all", "change", config)
    expect(restart).toHaveBeenCalledTimes(1)
  })

  it("restarts the dev server when a configuration is created in its root", async () => {
    type Hook = (this: unknown, ...args: unknown[]) => unknown
    const root = app()
    const [plugin] = kirana()
    ;(plugin.configResolved as Hook)({ root })
    const watcher = Object.assign(new EventEmitter(), { add: vi.fn() })
    const restart = vi.fn(async () => {})
    ;(plugin.configureServer as Hook)({
      httpServer: null,
      environments: { client: { hot: { on() {} } } },
      close: async () => {},
      watcher,
      restart,
    })
    expect(watcher.add).not.toHaveBeenCalled()
    writeFileSync(path.join(root, "kirana.config.json"), "{}")
    watcher.emit("all", "add", path.join(root, "kirana.config.json"))
    expect(restart).toHaveBeenCalledTimes(1)
  })
})

describe("KRN-INT-008 listed libraries", () => {
  it("keeps them out of pre-bundling and server externals", async () => {
    type ConfigHook = (config: { root?: string }) => Promise<unknown>
    const root = app()
    writeFileSync(
      path.join(root, "kirana.config.json"),
      '{"libraries":["acme-ui"]}'
    )
    expect(await (kirana()[0].config as ConfigHook)({ root })).toEqual({
      // This package too: a page imports its `client` entry, which Vite then serves as it is.
      optimizeDeps: {
        exclude: [
          "@kirana-style/preset-scales",
          "acme-ui",
          "@kirana-style/vite",
        ],
      },
      ssr: { noExternal: ["@kirana-style/preset-scales", "acme-ui"] },
    })
    // Without libraries, Kirana's own preset still is one: an app that installs it compiles it.
    expect(await (kirana()[0].config as ConfigHook)({})).toEqual({
      optimizeDeps: {
        exclude: ["@kirana-style/preset-scales", "@kirana-style/vite"],
      },
      ssr: { noExternal: ["@kirana-style/preset-scales"] },
    })
  })

  it("keeps them out of every environment's pre-bundling, and names the runtime where Vite discovers dependencies", async () => {
    type ConfigHook = (config: { root?: string }) => Promise<unknown>
    type EnvironmentHook = (
      name: string,
      config: { optimizeDeps?: { noDiscovery?: boolean } }
    ) => Promise<unknown>
    const runtime = "@kirana-style/core/internal"
    const preset = "@kirana-style/preset-scales"
    const [plugin] = kirana()
    await (plugin.config as ConfigHook)({ root: app() })
    const environment = plugin.configEnvironment as EnvironmentHook
    // The client discovers dependencies; the top-level `optimizeDeps` already excludes libraries.
    expect(await environment("client", {})).toEqual({
      optimizeDeps: { include: [runtime] },
    })
    // A server environment in Node pre-bundles nothing unless told to, and bundles the libraries
    // rather than leave them to Node: Astro 7's `prerender` as much as `ssr`.
    for (const name of ["ssr", "prerender"])
      expect(await environment(name, {})).toEqual({
        optimizeDeps: { exclude: [preset] },
        resolve: { noExternal: [preset] },
      })
    // One that discovers dependencies, as Cloudflare's Worker environment does.
    expect(
      await environment("ssr", { optimizeDeps: { noDiscovery: false } })
    ).toEqual({
      optimizeDeps: { exclude: [preset], include: [runtime] },
      resolve: { noExternal: [preset] },
    })

    // A project that cannot resolve the runtime is never asked to pre-bundle it.
    const outside = mkdtempSync(path.join(tmpdir(), "kirana-vite-"))
    created.push(outside)
    const [bare] = kirana()
    await (bare.config as ConfigHook)({ root: outside })
    expect(
      await (bare.configEnvironment as EnvironmentHook)("client", {})
    ).toEqual({ optimizeDeps: {} })
  })

  it("reaches the environments a dev server resolves", async () => {
    const server = await createServer({
      root: app(),
      configFile: false,
      logLevel: "silent",
      plugins: [kirana()],
      environments: { ssr: { optimizeDeps: { noDiscovery: false } } },
      server: { middlewareMode: true, ws: false, watch: null },
    })
    try {
      const { client, ssr } = server.environments
      expect(client.config.optimizeDeps.include).toContain(
        "@kirana-style/core/internal"
      )
      expect(client.config.optimizeDeps.exclude).toContain(
        "@kirana-style/preset-scales"
      )
      expect(ssr.config.optimizeDeps.include).toContain(
        "@kirana-style/core/internal"
      )
      expect(ssr.config.optimizeDeps.exclude).toContain(
        "@kirana-style/preset-scales"
      )
    } finally {
      await server.close()
    }
  })
})

describe("KRN-INT-002 production build", () => {
  it("asks for source maps only where the build writes them", async () => {
    const asked = vi.spyOn(Driver.prototype, "transformAsync")
    const built = async (sourcemap: boolean) => {
      asked.mockClear()
      const output = (await build({
        root: app(),
        logLevel: "silent",
        configFile: false,
        plugins: [kirana()],
        build: { write: false, minify: false, sourcemap },
      })) as Rolldown.RolldownOutput
      return {
        asked: asked.mock.calls.map((call) => call[2]),
        maps: output.output.filter((file) => file.fileName.endsWith(".map")),
      }
    }
    // Vite's default writes none: none is built.
    const without = await built(false)
    expect(without.asked.length).toBeGreaterThan(0)
    expect(without.asked).toEqual(without.asked.map(() => ({ map: false })))
    expect(without.maps).toEqual([])
    const withMaps = await built(true)
    expect(withMaps.asked).toEqual(withMaps.asked.map(() => ({ map: true })))
    expect(withMaps.maps.length).toBeGreaterThan(0)
    asked.mockRestore()
  })

  it("writes the stylesheet's source map as build.sourcemap asks (KRN-OUT-012)", async () => {
    const buildWith = async (
      sourcemap: boolean | "inline" | "hidden",
      names?: "hashed"
    ) => {
      const root = app()
      // Another stylesheet before Kirana's, bundled into the same asset.
      writeFileSync(
        path.join(root, "src/before.css"),
        ".before { color: red }\n"
      )
      const main = path.join(root, "src/main.ts")
      writeFileSync(
        main,
        `import "./before.css"\n${readFileSync(main, "utf8")}`
      )
      const output = (await build({
        root,
        logLevel: "silent",
        configFile: false,
        plugins: [kirana({ names })],
        build: { write: false, minify: false, sourcemap, assetsInlineLimit: 0 },
      })) as Rolldown.RolldownOutput
      const css = output.output.find((file) =>
        file.fileName.endsWith(".css")
      ) as Rolldown.OutputAsset
      const map = output.output.find(
        (file) => file.fileName === `${css.fileName}.map`
      ) as Rolldown.OutputAsset | undefined
      return {
        main: readFileSync(main, "utf8"),
        name: css.fileName,
        css: String(css.source),
        map: map && JSON.parse(String(map.source)),
      }
    }
    /** Where each rule declaring `display` and `gap` maps to in `main.ts`, and where its key is. */
    const resolved = (
      output: { main: string; css: string },
      map: { mappings: string }
    ) => {
      const { main, css } = output
      const lines = decodeMappings(map.mappings)
      return ["display", "gap"].map((key) => {
        const at = css.indexOf(`${key}:`)
        const [line, column] = [
          css.slice(0, at).split("\n").length - 1,
          at - css.lastIndexOf("\n", at - 1) - 1,
        ]
        const segment = lines[line]!.find((found) => found[0] === column)!
        const keyAt = main.indexOf(`${key}:`)
        return {
          mapped: segment.slice(2, 4),
          key: [
            main.slice(0, keyAt).split("\n").length - 1,
            keyAt - main.lastIndexOf("\n", keyAt - 1) - 1,
          ],
        }
      })
    }
    const linked = await buildWith(true)
    const base = path.posix.basename(linked.name)
    // A file beside the stylesheet, linked from its end, its sources named from its folder.
    expect(linked.css.endsWith(`/*# sourceMappingURL=${base}.map */\n`)).toBe(
      true
    )
    expect(linked.map.file).toBe(base)
    expect(linked.map.sources).toEqual(["../../src/main.ts"])
    expect(linked.map.sourcesContent).toEqual([linked.main])
    for (const { mapped, key } of resolved(linked, linked.map))
      expect(mapped).toEqual(key)
    // The stylesheet bundled before Kirana's is unmapped: Vite writes no map of its own CSS.
    expect(linked.css.startsWith(".before { color: red }\n@layer kirana")).toBe(
      true
    )
    const lines = decodeMappings(linked.map.mappings)
    expect(lines[0]).toEqual([])
    expect(lines[1]![0]).toEqual([0])
    // `"hidden"`: the file, and no comment.
    const hidden = await buildWith("hidden")
    expect(hidden.name).toBe(linked.name)
    expect(hidden.css).not.toContain("sourceMappingURL")
    expect(hidden.map).toEqual(linked.map)
    // `"inline"`: the map in the comment, and no file.
    const inline = await buildWith("inline")
    expect(inline.map).toBeUndefined()
    const url = readMapComment(inline.css)!.url
    expect(readInlineMap(url)).toEqual(linked.map)
    // Hashed names map the same.
    const hashed = await buildWith(true, "hashed")
    for (const { mapped, key } of resolved(hashed, hashed.map))
      expect(mapped).toEqual(key)
    // Off, Vite's default: no map, no comment, and the same stylesheet.
    const off = await buildWith(false)
    expect(off.map).toBeUndefined()
    expect(off.css).not.toContain("sourceMappingURL")
    expect(off.name).toBe(linked.name)
    expect(readMapComment(linked.css)!.text).toBe(off.css.trimEnd())
  })

  // Run, not read: a list in a list and the same list written out must give an element one set of
  // classes, whatever the props are, under both kinds of names.
  it.each(["dense", "hashed"] as const)(
    "merges nested styles as the same styles in one list, with %s names",
    async (names) => {
      const root = app()
      const source = `import { css, props, recipe } from "@kirana-style/core"
const red = css({ color: "red", padding: "1px" })
const blue = css({ color: "blue" })
const hover = css({ color: { ":hover": "green" }, margin: "2px" })
const space = css({ padding: "3px" })
const given = css({ margin: "7px", color: "olive" })
const button = recipe({
  base: { color: "black", padding: "9px" },
  variants: {
    size: { sm: { padding: "4px" }, lg: { padding: "8px" } },
    tone: { quiet: { color: "gray" }, loud: { color: "teal" } },
  },
  defaultVariants: { size: "sm" },
})
export const pairs = [true, false].flatMap((on) =>
  (["sm", "lg"] as const).flatMap((size) =>
    [undefined, given].flatMap((sx) => [
      [props([[red, blue], [hover]]), props(red, blue, hover)],
      [props([[red, on && blue], hover]), props(red, on && blue, hover)],
      [
        props([[red, [on && blue, [space]]], on ? [hover, space] : null, sx]),
        props(red, on && blue, space, on && hover, on && space, sx),
      ],
      [
        props([[button({ size: "lg", tone: "quiet" })], blue]),
        props(button({ size: "lg", tone: "quiet" }), blue),
      ],
      [
        props([button({ size, tone: on ? "quiet" : "loud" }), [on && space]]),
        on
          ? props(button({ size, tone: "quiet" }), space)
          : props(button({ size, tone: "loud" })),
      ],
      [
        props([[button({ size }), on && blue], [red, !on && [hover, space]]]),
        props(button({ size }), on && blue, red, !on && hover, !on && space),
      ],
    ])
  )
)
`
      writeFileSync(path.join(root, "src/server.ts"), source)
      const built = (await build({
        root,
        logLevel: "silent",
        configFile: false,
        plugins: [kirana({ names })],
        ssr: { noExternal: true },
        build: { write: false, minify: false, ssr: "src/server.ts" },
      })) as Rolldown.RolldownOutput
      const { code } = built.output[0]
      const { pairs } = (await import(
        `data:text/javascript,${encodeURIComponent(code)}`
      )) as { pairs: { className: string }[][] }
      const classes = ({ className }: { className: string }) =>
        className.split(" ").sort()
      expect(pairs).toHaveLength(48)
      for (const [nested, flat] of pairs) {
        expect(classes(nested!)).toEqual(classes(flat!))
        expect(nested!.className).not.toBe("")
      }
    }
  )

  it("compiles modules and replaces the stylesheet placeholder", async () => {
    const root = app()
    const output = (await build({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      build: { write: false, minify: false, assetsInlineLimit: 0 },
    })) as Rolldown.RolldownOutput
    const css = output.output.find((file) =>
      file.fileName.endsWith(".css")
    ) as Rolldown.OutputAsset
    const js = output.output.find(
      (file) => file.type === "chunk"
    ) as Rolldown.OutputChunk
    expect(String(css.source)).toContain("@layer kirana")
    expect(String(css.source)).toContain("display:grid")
    expect(String(css.source)).not.toContain("kirana-placeholder")
    const html = output.output.find(
      (file) => file.fileName === "index.html"
    ) as Rolldown.OutputAsset
    expect(String(html.source)).toContain(css.fileName)
    expect(js.code).toContain("k5P_")
    expect(js.code).not.toContain('@kirana-style/core"')
  })

  it("names a chunk after the stylesheet it names, so no name holds two contents", async () => {
    const lazy = `import { css, cx } from "@kirana-style/core"
import { space } from "./tokens"
const note = css({ padding: space[4] })
export const show = () => {
  document.body.className = String(cx(note))
}
`
    const opens =
      'document.body.onclick = () => import("./lazy").then((module) => module.show())\n'
    const stylesheet = 'import "@kirana-style/core/stylesheet.css"\n'
    // Where the stylesheet is imported: as a URL the entry holds, by a lazily loaded module, whose
    // stylesheet the entry's preload list names, and by the entry, where only the page names it.
    const setups = {
      url: [
        `import href from "@kirana-style/core/stylesheet.css?url"\ndocument.body.dataset.href = href\n${opens}`,
        lazy,
      ],
      lazy: [opens, stylesheet + lazy],
      entry: [stylesheet + opens, lazy],
    }
    for (const [setup, [main, loaded]] of Object.entries(setups)) {
      const root = app()
      writeFileSync(path.join(root, "src/main.ts"), main!)
      writeFileSync(path.join(root, "src/lazy.ts"), loaded!)
      // One token's value changes, which only the stylesheet holds.
      const built = async (value: string) => {
        writeFileSync(
          path.join(root, "src/tokens.ts"),
          `import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { 4: "${value}" })\n`
        )
        const { output } = (await build({
          root,
          logLevel: "silent",
          configFile: false,
          plugins: [kirana()],
          build: { write: false },
        })) as Rolldown.RolldownOutput
        return new Map(
          output.map((file) => [
            file.fileName,
            file.type === "chunk" ? file.code : String(file.source),
          ])
        )
      }
      const before = await built("1rem")
      const after = await built("2rem")
      const [css, ...others] = [...after.keys()].filter((name) =>
        name.endsWith(".css")
      )
      expect(others, setup).toEqual([])
      expect(before.has(css!), setup).toBe(false)
      // The page is the one file whose name is not its content's.
      for (const [name, content] of after)
        if (name !== "index.html" && before.has(name))
          expect(before.get(name), `${setup}: ${name}`).toBe(content)
      const holders = [...after].filter(
        ([name, content]) =>
          name.endsWith(".js") && content.includes(path.posix.basename(css!))
      )
      expect(holders.length, setup).toBe(setup === "entry" ? 0 : 1)
      // The same build again gives the same names.
      expect([...(await built("2rem")).keys()], setup).toEqual([
        ...after.keys(),
      ])
    }
  })

  it("writes a runtime token whose module only compiled code read (D-086)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/glow.ts"),
      [
        'import { defineTokens } from "@kirana-style/core"',
        'export const size = defineTokens("size", { read: "2px", unused: "4px" }, { variable: true })',
        'export const glow = defineTokens("glow", { soft: "1px" }, { runtime: true })',
        "",
      ].join("\n")
    )
    // Nothing reads `size` once `css()` is compiled, and TypeScript without `verbatimModuleSyntax`
    // drops an import none of whose bindings is read: the import keeps only its loading, so
    // `./glow` is still compiled and its runtime token written.
    writeFileSync(path.join(root, "tsconfig.json"), "{}\n")
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport { css } from "@kirana-style/core"\nimport { size } from "./glow"\ndocument.body.className = css({ gap: size.read })\n'
    )
    const output = (await build({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      build: { write: false, minify: false },
    })) as Rolldown.RolldownOutput
    const css = String(
      (
        output.output.find((file) =>
          file.fileName.endsWith(".css")
        ) as Rolldown.OutputAsset
      ).source
    )
    expect(css).toContain("gap:var(--kv")
    // `size.read`, which a rule reads, and the runtime `glow.soft`; not `size.unused`.
    expect([...css.matchAll(/--kv[0-9A-Za-z]{1,4}:/g)]).toHaveLength(2)
  })

  it("builds as a build after a dev server in middleware mode closed (Astro's types)", async () => {
    const root = app()
    const options = {
      root,
      logLevel: "silent" as const,
      configFile: false as const,
      build: { write: false, minify: false, assetsInlineLimit: 0 },
    }
    const output = async (plugins: ReturnType<typeof kirana>) => {
      const built = (await build({
        ...options,
        plugins,
      })) as Rolldown.RolldownOutput
      return {
        css: String(
          (
            built.output.find((file) =>
              file.fileName.endsWith(".css")
            ) as Rolldown.OutputAsset
          ).source
        ),
        js: (
          built.output.find(
            (file) => file.type === "chunk"
          ) as Rolldown.OutputChunk
        ).code,
      }
    }
    const fresh = await output(kirana())
    const plugins = kirana()
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins,
      server: { middlewareMode: true, ws: false, watch: null },
    })
    await server.close()
    expect(await output(plugins)).toEqual(fresh)
  })

  it("gives the client and the server bundle the same dense names (D-084)", async () => {
    const root = app()
    // A relation's marker, a theme's class and a custom property's key take codes too.
    const shared = [
      'import { css, defineTheme, defineTokens, relation } from "@kirana-style/core"',
      'const group = relation("group")',
      'const tone = defineTokens("tone", { ink: "red" }, { variable: true })',
      'const dark = defineTheme(tone, { ink: "blue" })',
      'export const card = [dark, css(group.anchor, { display: "grid", color: { base: "red", ":hover": "blue" }, padding: "1rem", "--gap": "2px" }), css({ opacity: { [group.within(":hover")]: 0.5 } })]',
      "",
    ].join("\n")
    writeFileSync(path.join(root, "src/card.ts"), shared)
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport { card } from "./card"\ndocument.querySelector("#app")!.className = String(card)\n'
    )
    writeFileSync(
      path.join(root, "src/server.ts"),
      'import { card } from "./card"\nexport const render = () => `<div class="${String(card)}"></div>`\n'
    )
    const plugins = kirana({ names: "dense" })
    const options = {
      root,
      logLevel: "silent" as const,
      configFile: false as const,
      plugins,
    }
    const client = (await build({
      ...options,
      build: { write: false, minify: false, assetsInlineLimit: 0 },
    })) as Rolldown.RolldownOutput
    const server = (await build({
      ...options,
      build: { write: false, minify: false, ssr: "src/server.ts" },
    })) as Rolldown.RolldownOutput
    const css = String(
      (
        client.output.find((file) =>
          file.fileName.endsWith(".css")
        ) as Rolldown.OutputAsset
      ).source
    )
    const chunk = (output: Rolldown.RolldownOutput) =>
      (
        output.output.find(
          (file) => file.type === "chunk"
        ) as Rolldown.OutputChunk
      ).code
    const atoms = (code: string) =>
      [
        ...code.matchAll(
          /\bk[0-9A-Za-z]+(?:-[0-9A-Za-z]{1,3})*_[0-9A-Za-z]{1,2}\b/g
        ),
      ].map(([atom]) => atom)
    const fromClient = atoms(chunk(client))
    const fromServer = atoms(chunk(server))
    expect(fromServer.length).toBeGreaterThan(2)
    expect(fromServer).toEqual(fromClient)
    for (const atom of fromServer) expect(css).toContain("." + atom)
    expect(css).not.toMatch(/_[0-9A-Za-z]{4}\b/)
    const markers = (code: string) =>
      [...code.matchAll(/\bk[rt][0-9A-Za-z]{1,2}\b/g)].map(([name]) => name)
    expect(new Set(markers(chunk(server)))).toEqual(new Set(["kr0", "kt0"]))
    expect(markers(chunk(client))).toEqual(markers(chunk(server)))
    for (const name of markers(chunk(server))) expect(css).toContain("." + name)
    expect(fromServer.some((atom) => /^k[0-9A-Za-z]{3}_/.test(atom))).toBe(true)
    expect(css).not.toMatch(/\.k(?:[rt][0-9A-Za-z]{4}|[0-9A-Za-z]{5}[-_])/)
  })

  it("names tokens by one short code in the client, the server and every stylesheet (D-084)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/theme.ts"),
      [
        'import { defineTokens } from "@kirana-style/core"',
        'export const theme = defineTokens("theme", { ink: "red", paper: "white" }, { variable: true })',
        'export const brand = defineTokens("brand", { accent: "teal" }, { runtime: true })',
        "",
      ].join("\n")
    )
    writeFileSync(path.join(root, "src/extra.css"), ".extra{order:1}\n")
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport "./extra.css"\nimport { brand, theme } from "./theme"\ndocument.body.style.color = theme.ink\ndocument.body.style.borderColor = brand.accent\n'
    )
    writeFileSync(
      path.join(root, "src/server.ts"),
      'import { theme } from "./theme"\nexport const render = () => `<p style="color:${theme.ink}"></p>`\n'
    )
    const options = (names: "dense" | "hashed") => ({
      root,
      logLevel: "silent" as const,
      configFile: false as const,
      plugins: kirana({ names }),
    })
    const chunk = (output: Rolldown.RolldownOutput) =>
      (
        output.output.find(
          (file) => file.type === "chunk"
        ) as Rolldown.OutputChunk
      ).code
    const token = (code: string, key: string) =>
      new RegExp(`${key}"?:\\s*"var\\((--kv[0-9A-Za-z]{1,4})\\)"`).exec(
        code
      )?.[1]
    const client = { write: false, minify: false, assetsInlineLimit: 0 }
    // The token's full name, from a build that keeps hashed names; a stylesheet of the project's
    // own names it so.
    const ink = token(
      chunk(
        (await build({
          ...options("hashed"),
          build: client,
        })) as Rolldown.RolldownOutput
      ),
      "ink"
    )!
    expect(ink).toMatch(/^--kv[0-9A-Za-z]{4}$/)
    writeFileSync(
      path.join(root, "src/extra.css"),
      `.extra{color:var(${ink})}\n`
    )
    const dense = options("dense")
    const built = (await build({
      ...dense,
      build: client,
    })) as Rolldown.RolldownOutput
    const server = (await build({
      ...dense,
      build: { write: false, minify: false, ssr: "src/server.ts" },
    })) as Rolldown.RolldownOutput
    const css = String(
      (
        built.output.find((file) =>
          file.fileName.endsWith(".css")
        ) as Rolldown.OutputAsset
      ).source
    )
    const code = token(chunk(built), "ink")!
    expect(code).toMatch(/^--kv[0-9A-Za-z]{1,2}$/)
    expect(token(chunk(server), "ink")).toBe(code)
    expect(css).toContain(`${code}:red`)
    expect(css).toMatch(
      new RegExp(`\\.extra\\s*\\{\\s*color:\\s*var\\(${code}\\)`)
    )
    expect(css).not.toContain(ink)
    // A token code outside the build reads keeps its name.
    const accent = token(chunk(built), "accent")!
    expect(accent).toMatch(/^--kv[0-9A-Za-z]{4}$/)
    expect(css).toContain(`${accent}:teal`)
  })

  it("warns when the server build compiles styles the client's stylesheet, written first, lacks", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/card.ts"),
      'import { css } from "@kirana-style/core"\nexport const card = css({ display: "grid", padding: "1rem" })\n'
    )
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport { card } from "./card"\ndocument.querySelector("#app")!.className = String(card)\n'
    )
    // Styles only the server compiles, as SolidStart's server entry renders `<html>`: one module
    // whose styles the client's stylesheet already holds, and one whose it does not.
    writeFileSync(
      path.join(root, "src/same.ts"),
      'import { css } from "@kirana-style/core"\nexport const same = css({ display: "grid" })\n'
    )
    writeFileSync(
      path.join(root, "src/document.ts"),
      'import { css } from "@kirana-style/core"\nexport const htmlStyles = css({ color: "rebeccapurple" })\n'
    )
    const builds = async (server: string) => {
      const warnings: string[] = []
      const options = {
        root,
        logLevel: "warn" as const,
        configFile: false as const,
        customLogger: {
          info() {},
          warn: (message: string) => void warnings.push(message),
          warnOnce() {},
          error() {},
          clearScreen() {},
          hasErrorLogged: () => false,
          hasWarned: false,
        },
        plugins: kirana(),
      }
      writeFileSync(path.join(root, "src/server.ts"), server)
      await build({ ...options, build: { write: false } })
      await build({ ...options, build: { write: false, ssr: "src/server.ts" } })
      return warnings.filter((warning) => warning.includes("kirana:"))
    }
    expect(
      await builds(
        'import { same } from "./same"\nexport const render = () => String(same)\n'
      )
    ).toEqual([])
    const [warning, ...more] = await builds(
      'import { same } from "./same"\nimport { htmlStyles } from "./document"\nexport const render = () => String([same, htmlStyles])\n'
    )
    expect(more).toEqual([])
    expect(warning).toContain(
      "kirana: the client build wrote its stylesheet before these modules compiled, and it lacks some of the styles they use, so pages render those classes without rules: src/document.ts, src/same.ts. Import the modules those styles come from in one the client build compiles too, such as src/main.ts, which imports Kirana's stylesheet."
    )
  })

  it("names the files a late module's styles come from, and where the stylesheet is imported", async () => {
    const root = app()
    const write = (name: string, text: string) =>
      writeFileSync(path.join(root, name), text)
    write(
      "src/tokens.ts",
      'import { defineTokens } from "@kirana-style/core"\nexport const theme = defineTokens("theme", { ink: "black" }, { variable: true })\n'
    )
    // Themes only the server applies, as SolidStart's server entry puts one on `<body>`: a theme's
    // rule is written where it is applied, so the module that applies it is the late one.
    for (const [name, ink] of [
      ["brand", "navy"],
      ["one", "red"],
      ["two", "green"],
      ["three", "teal"],
    ])
      write(
        `src/${name}.ts`,
        `import { defineTheme } from "@kirana-style/core"\nimport { theme } from "./tokens"\nexport const ${name} = defineTheme(theme, { ink: "${ink}" })\n`
      )
    const styled =
      'import { css } from "@kirana-style/core"\nimport { theme } from "./tokens"\nexport const text = css({ color: theme.ink })\n'
    const applies = (...themes: string[]) =>
      `import { props } from "@kirana-style/core"\n${themes.map((name) => `import { ${name} } from "./${name}"\n`).join("")}export const render = () => props(${themes.join(", ")})\n`
    const builds = async (
      main: string,
      server: string,
      plugins = [kirana()] as NonNullable<
        Parameters<typeof build>[0]
      >["plugins"],
      client: { assetsInlineLimit?: number } = {}
    ) => {
      const warnings: string[] = []
      const options = {
        root,
        logLevel: "warn" as const,
        configFile: false as const,
        customLogger: {
          info() {},
          warn: (message: string) => void warnings.push(message),
          warnOnce() {},
          error() {},
          clearScreen() {},
          hasErrorLogged: () => false,
          hasWarned: false,
        },
        plugins,
      }
      write("src/main.ts", main)
      write("src/server.ts", server)
      await build({ ...options, build: { write: false, ...client } })
      await build({ ...options, build: { write: false, ssr: "src/server.ts" } })
      // Vite colours a warning where the run has colour: the words are what is checked.
      return warnings
        .map(stripVTControlCharacters)
        .filter((warning) => warning.includes("kirana:"))
        .map((warning) => warning.slice(warning.indexOf("without rules: ")))
    }
    const sheet = 'import "@kirana-style/core/stylesheet.css"\n'
    // The tokens' module the client compiled, so the stylesheet holds what comes from it: the
    // theme's is the one to import, in the module that imports the stylesheet.
    expect(await builds(`${sheet}${styled}`, applies("brand"))).toEqual([
      "without rules: src/server.ts (styles from src/brand.ts). Import the modules those styles come from in one the client build compiles too, such as src/main.ts, which imports Kirana's stylesheet.",
    ])
    // Three files are named and the rest counted; two modules import the stylesheet.
    write("src/other.ts", sheet)
    expect(
      await builds(
        `${sheet}import "./other"\n${styled}`,
        applies("brand", "one", "two", "three")
      )
    ).toEqual([
      "without rules: src/server.ts (styles from src/brand.ts, src/one.ts, src/three.ts and 1 more). Import the modules those styles come from in one the client build compiles too, such as src/main.ts, src/other.ts, which import Kirana's stylesheet.",
    ])
    // Linked by its address (`?url`, as TanStack Start's root route does, and a file where it is
    // not inlined): the module that asks for the address is named, not the stylesheet's own
    // request for itself.
    expect(
      await builds(
        `import href from "@kirana-style/core/stylesheet.css?url"\ndocument.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href }))\n${styled}`,
        applies("brand"),
        [kirana()],
        { assetsInlineLimit: 0 }
      )
    ).toEqual([
      "without rules: src/server.ts (styles from src/brand.ts). Import the modules those styles come from in one the client build compiles too, such as src/main.ts, which imports Kirana's stylesheet.",
    ])
    // Imported by a plugin's own module only, there is no module of the project to name.
    expect(
      await builds(`import "virtual:styles"\n${styled}`, applies("brand"), [
        kirana(),
        {
          name: "virtual-styles",
          resolveId: (id: string) =>
            id === "virtual:styles" ? "\0virtual:styles" : null,
          load: (id: string) => (id === "\0virtual:styles" ? sheet : null),
        },
      ])
    ).toEqual([
      "without rules: src/server.ts (styles from src/brand.ts). Import the modules those styles come from in one the client build compiles too, such as the one that imports Kirana's stylesheet.",
    ])
  })

  it("fails the build on error diagnostics and warns on warnings", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import { css } from "@kirana-style/core"\nexport const bad = css({ colour: "red", padding: "var(--x)" })\n'
    )
    const warn = vi.fn()
    await expect(
      build({
        root,
        logLevel: "silent",
        configFile: false,
        customLogger: {
          info() {},
          warn,
          warnOnce() {},
          error() {},
          clearScreen() {},
          hasErrorLogged: () => false,
          hasWarned: false,
        },
        plugins: [kirana({ reportInfo: true })],
        build: { write: false },
      })
    ).rejects.toThrow("unknown-property")
  })

  it("reports project diagnostics at the end of a build", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import { css, relation } from "@kirana-style/core"\nconst field = relation("field")\nexport const label = css({ opacity: { [field.within()]: 0.5 } })\n'
    )
    await expect(
      build({
        root,
        logLevel: "silent",
        configFile: false,
        plugins: [kirana()],
        build: { write: false },
      })
    ).rejects.toThrow("relation-without-anchor")
  })
})

describe("KRN-INT-009 development server", () => {
  it("prints a module's warnings once across environments, again after an edit", async () => {
    const root = app()
    const main = path.join(root, "src/main.ts")
    const source = (colour: string) =>
      `import { css } from "@kirana-style/core"\nexport const tied = css({ color: { "[data-a]": "red", "[data-b]": "${colour}" } })\n`
    writeFileSync(main, source("blue"))
    const warn = vi.fn()
    const server = await createServer({
      root,
      configFile: false,
      customLogger: {
        info() {},
        warn,
        warnOnce() {},
        error() {},
        clearScreen() {},
        hasErrorLogged: () => false,
        hasWarned: false,
      },
      plugins: [kirana()],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    const ambiguous = () =>
      warn.mock.calls.filter((call) =>
        String(call[0]).includes("ambiguous-precedence")
      ).length
    try {
      await server.environments.client.transformRequest("/src/main.ts")
      await server.environments.ssr.transformRequest("/src/main.ts")
      expect(ambiguous()).toBe(1)
      writeFileSync(main, source("green"))
      server.environments.ssr.moduleGraph.invalidateAll()
      await server.environments.ssr.transformRequest("/src/main.ts")
      expect(ambiguous()).toBe(2)
    } finally {
      await server.close()
    }
  })

  it("compiles a module a framework re-emits under a query", async () => {
    // TanStack Start's route splitting serves `route.tsx?tsr-split=component`;
    // a filter anchored on the extension would hand that chunk to the browser
    // with `css()` still in it, which then throws at runtime.
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import { css } from "@kirana-style/core"\nexport const box = css({ order: 3 })\n'
    )
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    try {
      const split = await server.environments.client.transformRequest(
        "/src/main.ts?tsr-split=component"
      )
      expect(split?.code).not.toContain("css({")
      expect(split?.code).toContain("export const box =")
      // `?raw` and `?url` ask for the file, not for a module: left alone.
      const raw =
        await server.environments.client.transformRequest("/src/main.ts?raw")
      expect(raw?.code).toContain("css({")
    } finally {
      await server.close()
    }
  })

  it("watches a component outside the root, as Vite watches a module it reads itself", async () => {
    // A workspace package's component imported by an app: outside the root, so Vite's watcher only
    // learns of it from whoever reads it, and the plugin reads components itself, in `load`.
    const directory = app()
    const root = path.join(directory, "app")
    cpSync(path.join(directory, "src"), path.join(root, "src"), {
      recursive: true,
    })
    writeFileSync(path.join(root, "package.json"), '{"name":"app"}')
    const card = path.join(directory, "shared", "Card.vue")
    mkdirSync(path.dirname(card), { recursive: true })
    writeFileSync(
      card,
      '<script setup lang="ts">\nimport { css } from "@kirana-style/core"\nconst box = css({ order: 4 })\n</script>\n\n<template><div :sx="box" /></template>\n'
    )
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana({ driver: { importModule: (url) => import(url) } })],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    try {
      const add = vi.spyOn(server.watcher, "add")
      const loaded = await server.environments.client.pluginContainer.load(card)
      expect(
        String(typeof loaded === "string" ? loaded : loaded?.code)
      ).toContain("__kirana_sfc")
      expect(add.mock.calls.flat()).toContain(card)
    } finally {
      await server.close()
    }
  })

  it("serves the live stylesheet with its source map where CSS source maps are on", async () => {
    const served = async (sourcemap: boolean) => {
      const root = app()
      const server = await createServer({
        root,
        logLevel: "silent",
        configFile: false,
        plugins: [kirana()],
        server: { middlewareMode: true, ws: false, watch: null },
        dev: { sourcemap: { css: sourcemap } },
      })
      try {
        const client = server.environments.client
        await client.transformRequest("/src/main.ts")
        const stylesheet = (await client.pluginContainer.resolveId(
          "@kirana-style/core/stylesheet.css",
          path.join(root, "src/main.ts")
        ))!.id
        const module = await client.transformRequest(stylesheet)
        const direct = await client.transformRequest(`${stylesheet}?direct`)
        const inline = await client.transformRequest(`${stylesheet}?inline`)
        return { root, module: module!.code, direct, inline: inline!.code }
      } finally {
        await server.close()
      }
    }
    const on = await served(true)
    // The `<style>` Vite injects ends with the map, inline.
    const inlined =
      /sourceMappingURL=data:application\/json;base64,([\w+/=]+)/.exec(
        on.module
      )![1]!
    const map = JSON.parse(Buffer.from(inlined, "base64").toString())
    expect(map.sources).toEqual(["src/main.ts"])
    expect(map.sourcesContent).toEqual([
      readFileSync(path.join(on.root, "src/main.ts"), "utf8"),
    ])
    // Each mapped place points at a key of `main.ts`'s style, not at `css(` or `sx`: the dev server
    // records where keys are written.
    const main = readFileSync(path.join(on.root, "src/main.ts"), "utf8")
    const keys = ["display", "gap"].map((key) => {
      const at = main.indexOf(`${key}:`)
      const line = main.slice(0, at).split("\n").length - 1
      return [line, at - main.lastIndexOf("\n", at - 1) - 1]
    })
    expect(originals(map.mappings)).toEqual(
      expect.arrayContaining(keys.map((key) => expect.arrayContaining(key)))
    )
    for (const original of originals(map.mappings))
      expect(keys).toContainEqual(original)
    // The text an update fetches carries it too; `?inline` is the stylesheet alone.
    expect(on.direct!.code).toContain("display: grid")
    expect(JSON.parse(JSON.stringify(on.direct!.map)).sources).toEqual([
      "src/main.ts",
    ])
    expect(on.inline).not.toContain("sourceMappingURL")
    // Off by default, as Vite leaves CSS source maps.
    const off = await served(false)
    expect(off.module).toContain("display: grid")
    expect(off.module).not.toContain("sourceMappingURL")
  })

  it("serves the live stylesheet and updates it through HMR", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    try {
      const client = server.environments.client
      const send = vi.spyOn(server.ws, "send")
      await client.transformRequest("/src/main.ts")
      await client.transformRequest("/src/plain.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const served = await client.pluginContainer.load(
        (await client.pluginContainer.resolveId(
          "@kirana-style/core/stylesheet.css",
          path.join(root, "src/main.ts")
        ))!.id
      )
      expect(
        String(typeof served === "string" ? served : served?.code)
      ).toContain("display: grid")
      await vi.waitFor(() => expect(send).toHaveBeenCalled())
      expect(JSON.stringify(send.mock.calls)).toContain("css-update")
      expect(stylesheet).toBeTruthy()

      // Once the stylesheet is a module the browser holds, an update reloads it rather than only
      // announcing it. Before that it is not in the graph, and there is nothing to reload.
      await client.transformRequest(stylesheet)
      const reload = vi
        .spyOn(client, "reloadModule")
        .mockResolvedValue(undefined)
      writeFileSync(
        path.join(root, "src/extra.ts"),
        'import { css } from "@kirana-style/core"\nexport const extra = css({ zIndex: 7 })\n'
      )
      await client.transformRequest("/src/extra.ts")
      await vi.waitFor(() => expect(reload).toHaveBeenCalled())
      reload.mockRestore()

      const tokens = path.join(root, "src/tokens.ts")
      writeFileSync(
        tokens,
        readFileSync(tokens, "utf8").replace("1rem", "2rem")
      )
      const modules = [
        ...(client.moduleGraph.getModulesByFile(
          path.join(root, "src/main.ts")
        ) ?? []),
      ]
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      const hook = plugin.hotUpdate as (
        this: unknown,
        options: unknown
      ) => Promise<unknown[] | undefined>
      await client.transformRequest("/src/tokens.ts")
      const extra = await hook.call(
        { environment: client },
        {
          file: tokens,
          modules: [],
          type: "update",
          timestamp: 0,
          read: () => "",
          server,
        }
      )
      expect(extra?.length).toBe(modules.length)
      const none = await hook.call(
        { environment: client },
        {
          file: path.join(root, "src/plain.ts"),
          modules: [],
          type: "update",
          timestamp: 0,
          read: () => "",
          server,
        }
      )
      expect(none).toBeUndefined()
      expect(PLACEHOLDER).toContain("kirana-placeholder")

      // Unrelated files and unchanged modules pass through.
      type Hook = {
        handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
      }
      const context = {
        environment: client,
        addWatchFile() {},
        warn() {},
        error(message: string) {
          throw new Error(message)
        },
      }
      const load = (plugin.load as Hook).handler
      const transform = (plugin.transform as Hook).handler
      expect(
        await load.call(context, path.join(root, "other/stylesheet.css"))
      ).toBeNull()
      expect(await load.call(context, `${stylesheet}?url`)).toBeNull()
      // `?inline` in development is the live stylesheet, as SvelteKit's server render inlines it.
      expect(await load.call(context, `${stylesheet}?inline`)).toContain(
        "@layer kirana"
      )
      expect(
        await transform.call(
          context,
          "// uses @kirana-style/ only in a comment\nexport const x = 1",
          path.join(root, "src/comment.ts")
        )
      ).toBeNull()
      // A burst of stylesheet changes schedules one update.
      const beforeBurst = send.mock.calls.length
      await transform.call(
        context,
        'import { css } from "@kirana-style/core"\nexport const a = css({ order: 1 })',
        path.join(root, "src/a.ts")
      )
      await transform.call(
        context,
        'import { css } from "@kirana-style/core"\nexport const b = css({ order: 2 })',
        path.join(root, "src/b.ts")
      )
      // An affected module that is not in the module graph adds nothing.
      await transform.call(
        context,
        'import { space } from "./tokens"\nimport { css } from "@kirana-style/core"\nexport const c = css({ gap: space[4] })',
        path.join(root, "src/c.ts")
      )
      const ghost = await hook.call(
        { environment: client },
        {
          file: tokens,
          modules: [],
          type: "update",
          timestamp: 0,
          read: () => "",
          server,
        }
      )
      expect(ghost?.length).toBe(modules.length)
      // The held update goes out at most `BURST` (250 ms) after the burst began. A timer started now
      // fires after it, so the update has been sent before the server closes, however fast the
      // machine ran the steps above.
      await new Promise((resolve) => setTimeout(resolve, 250))
      expect(send.mock.calls.length).toBeGreaterThan(beforeBurst)
      expect(JSON.stringify(send.mock.calls.at(-1))).toContain("css-update")
    } finally {
      await server.close()
    }
  })

  it("sends a stylesheet update before any module imported the stylesheet", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    try {
      const send = vi.spyOn(server.ws, "send")
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      const transform = (
        plugin.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler
      await transform.call(
        { addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const a = css({ order: 3 })',
        path.join(root, "src/a.ts")
      )
      await vi.waitFor(() => expect(send).toHaveBeenCalled())
    } finally {
      await server.close()
    }
  })

  it("discards a stylesheet read before a change while its transform runs, then updates it", async () => {
    const root = app()
    // Holds the stylesheet's transform after `load` has read it, as a busy server does, and says
    // when it is held: the stylesheet is read by then, however long the machine took. Vite also
    // transforms a module's imports ahead of their request, which would read the stylesheet a
    // second time, before or after the change below: only the request made here reads it.
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let reached = () => {}
    const read = new Promise<void>((resolve) => (reached = resolve))
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [
        kirana(),
        {
          name: "hold",
          async transform(_code, id) {
            if (!id.endsWith("stylesheet.css")) return
            reached()
            await held
          },
        },
      ],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const reload = vi.spyOn(client, "reloadModule")
      const request = client.transformRequest(stylesheet)
      // `load` has read the stylesheet, before the module below adds to it.
      await read
      const updates = vi.spyOn(server.ws, "send")
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      await (
        plugin.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler.call(
        { environment: client, addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const late = css({ order: 5 })',
        path.join(root, "src/late.ts")
      )
      // The change is pushed at once after a quiet moment, a little later inside a burst: the
      // transform is held until it is, as a slow one is.
      await vi.waitFor(() => expect(updates).toHaveBeenCalled())
      release()
      expect(String((await request)!.code)).not.toContain("order: 5")
      expect(
        client.moduleGraph.getModuleById(stylesheet)!.transformResult
      ).toBeNull()
      // Analysed now: the update reloads it, and a reload of the page reads the change.
      await vi.waitFor(() => expect(reload).toHaveBeenCalled())
      expect(
        String((await client.transformRequest(stylesheet))!.code)
      ).toContain("order: 5")
    } finally {
      await server.close()
    }
  })

  it("discards a stylesheet read before a change while its transform runs, with HMR off", async () => {
    const root = app()
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let reached = () => {}
    const read = new Promise<void>((resolve) => (reached = resolve))
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [
        kirana(),
        {
          name: "hold",
          async transform(_code, id) {
            if (!id.endsWith("stylesheet.css")) return
            reached()
            await held
          },
        },
      ],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        hmr: false,
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const request = client.transformRequest(stylesheet)
      // `load` has read the stylesheet, before the module below adds to it.
      await read
      const updates = vi.spyOn(server.ws, "send")
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      await (
        plugin.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler.call(
        { environment: client, addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const late = css({ order: 6 })',
        path.join(root, "src/late.ts")
      )
      // The change is pushed at once after a quiet moment, a little later inside a burst: the
      // transform is held until it is, as a slow one is.
      await vi.waitFor(() => expect(updates).toHaveBeenCalled())
      release()
      // The running transform ends with what it read, and Vite does not keep it.
      expect(String((await request)!.code)).not.toContain("order: 6")
      expect(
        client.moduleGraph.getModuleById(stylesheet)!.transformResult
      ).toBeNull()
      expect(
        String((await client.transformRequest(stylesheet))!.code)
      ).toContain("order: 6")
    } finally {
      await server.close()
    }
  })

  it("sends the stylesheet again to a page that ran an older one", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      // Nothing compiles in the background, so each revision below is one this test made.
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      // The module the page runs reports the revision of the stylesheet it holds, read afresh.
      const held = async () => {
        const module = client.moduleGraph.getModuleById(stylesheet)
        if (module) client.moduleGraph.invalidateModule(module)
        return Number(
          /import\.meta\.hot\.send\("kirana:stylesheet", (\d+)\)/.exec(
            String((await client.transformRequest(stylesheet))!.code)
          )![1]
        )
      }
      const first = await held()
      // The page's report reaches the listener the plugin registers on the client channel.
      const plugins = server.config.plugins
      const main = plugins.find((plugin) => plugin.name === "kirana")!
      const late = plugins.find((plugin) => plugin.name === "kirana:late")!
      let report: (held: number) => void = () => {}
      const environment = Object.create(client, {
        hot: {
          value: {
            on: (event: string, listener: typeof report) => {
              if (event === "kirana:stylesheet") report = listener
            },
          },
        },
      })
      ;(main.configureServer as (server: unknown) => void)(
        Object.create(server, {
          environments: { value: { client: environment } },
          httpServer: { value: null },
        })
      )
      const reload = vi
        .spyOn(client, "reloadModule")
        .mockResolvedValue(undefined)
      report(first)
      expect(reload).not.toHaveBeenCalled()
      // A module compiles after the page's stylesheet was served, and the update it sends is lost
      // on a page still loading: the page's report brings it again.
      await (
        main.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler.call(
        { environment: client, addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const late = css({ order: 6 })',
        path.join(root, "src/late.ts")
      )
      await vi.waitFor(() => expect(reload).toHaveBeenCalled())
      reload.mockClear()
      report(first)
      expect(reload).toHaveBeenCalled()
      reload.mockClear()
      report(await held())
      expect(reload).not.toHaveBeenCalled()
      // Another file of that name is not the stylesheet.
      const hooks = late as unknown as Record<
        "load" | "transform",
        { handler: (this: unknown, ...args: unknown[]) => unknown }
      >
      expect(
        hooks.load.handler.call({}, "/elsewhere/stylesheet.css")
      ).toBeNull()
      expect(
        hooks.transform.handler.call({}, "", "/elsewhere/stylesheet.css")
      ).toBeNull()
    } finally {
      await server.close()
    }
  })

  it("answers a request another plugin makes before its configureServer as a dev server", async () => {
    const root = app()
    const markDense = vi.spyOn(Driver.prototype, "markDense")
    let stylesheet = ""
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [
        // Its `configureServer` runs before Kirana's and compiles the stylesheet ahead of every page,
        // as a test runner warming its setup file up does.
        {
          name: "warm-up",
          enforce: "pre",
          async configureServer(devServer) {
            const client = devServer.environments.client
            stylesheet = (await client.pluginContainer.resolveId(
              "@kirana-style/core/stylesheet.css",
              path.join(root, "src/main.ts")
            ))!.id
            await client.transformRequest(stylesheet)
          },
        },
        kirana(),
      ],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        hmr: false,
        preTransformRequests: false,
      },
    })
    try {
      // What the warm-up compiled is what a page gets: the live stylesheet, which follows the
      // stylesheet's later revisions, in a session that keeps hashed names.
      const page = String(
        server.environments.client.moduleGraph.getModuleById(stylesheet)!
          .transformResult!.code
      )
      expect(page).not.toContain("kirana-placeholder")
      expect(page).toContain('import.meta.hot.on("kirana:stylesheet-revision"')
      expect(markDense).not.toHaveBeenCalled()
    } finally {
      markDense.mockRestore()
      await server.close()
    }
  })

  it("invalidates the stylesheet and sends its revision when HMR is off", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      // Vitest's browser mode turns HMR off: Vite reloads nothing and sends no update.
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        hmr: false,
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const page = String((await client.transformRequest(stylesheet))!.code)
      // The module the page runs follows the stylesheet; the CSS Vite serves under `?direct` is CSS.
      expect(page).toContain('import.meta.hot.on("kirana:stylesheet-revision"')
      const direct = `${stylesheet}?direct`
      expect(
        String((await client.transformRequest(direct))!.code)
      ).not.toContain("import.meta")
      const send = vi.spyOn(client.hot, "send")
      const reload = vi.spyOn(client, "reloadModule")
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      await (
        plugin.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler.call(
        { environment: client, addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const late = css({ order: 8 })',
        path.join(root, "src/late.ts")
      )
      await vi.waitFor(() =>
        expect(send).toHaveBeenCalledWith(
          "kirana:stylesheet-revision",
          expect.any(Number)
        )
      )
      expect(reload).not.toHaveBeenCalled()
      // Nothing cached from before the change is served: the page's fetch reads the new rule.
      for (const id of [stylesheet, direct]) {
        expect(client.moduleGraph.getModuleById(id)!.transformResult).toBeNull()
        expect(String((await client.transformRequest(id))!.code)).toContain(
          "order: 8"
        )
      }
      // The module that imports the stylesheet keeps its own: its code does not change with the
      // rules, and Vitest, which runs with HMR off, would compile it again.
      expect(
        client.moduleGraph.getModuleById(path.join(root, "src/main.ts"))!
          .transformResult
      ).not.toBeNull()
      // A stylesheet module `load` never saw reports revision 0, so the server sends it the current one.
      const late = server.config.plugins.find(
        (candidate) => candidate.name === "kirana:late"
      )!
      expect(
        (
          late.transform as {
            handler: (this: unknown, ...args: unknown[]) => unknown
          }
        ).handler.call(
          { environment: client },
          "__vite__updateStyle(__vite__id, __vite__css)",
          `${stylesheet}?unseen`
        )
      ).toContain('import.meta.hot.send("kirana:stylesheet", 0)')
    } finally {
      await server.close()
    }
  })

  it("has the page's stylesheet fetch itself again when told of a newer revision", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        hmr: false,
        preTransformRequests: false,
      },
    })
    let code: string
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      code = String((await client.transformRequest(stylesheet))!.code)
    } finally {
      await server.close()
    }
    // What the plugin appends, after Vite's own code, run against a page of fakes.
    onTestFinished(() => {
      delete (globalThis as unknown as Record<symbol, unknown>)[
        Symbol.for("kirana.stylesheet")
      ]
    })
    const start = code.indexOf("\nif (import.meta.hot) {\n  const sheet")
    expect(start).toBeGreaterThan(0)
    const held = Number(
      /import\.meta\.hot\.send\("kirana:stylesheet", (\d+)\)/.exec(code)![1]
    )
    const listeners: Array<(revision: number) => Promise<void>> = []
    const sent: unknown[][] = []
    const meta = {
      url: "http://localhost:5173/node_modules/@kirana-style/core/stylesheet.css?t=1",
      hot: {
        on: (_: string, listener: (typeof listeners)[number]) =>
          listeners.push(listener),
        send: (...args: unknown[]) => sent.push(args),
      },
    }
    const update = vi.fn()
    type Reply = { ok: boolean; text: () => Promise<string> }
    const replies: Array<(reply: Reply | Error) => void> = []
    const fetch = vi.fn(
      () =>
        new Promise<Reply>((resolve, reject) =>
          replies.push((reply) =>
            reply instanceof Error ? reject(reply) : resolve(reply)
          )
        )
    )
    const answer = (text: string, ok = true) =>
      replies.shift()!({ ok, text: async () => text })
    new Function(
      "meta",
      "__vite__updateStyle",
      "__vite__id",
      "__vite__css",
      "fetch",
      code.slice(start).replaceAll("import.meta", "meta")
    )(meta, update, "/stylesheet.css", ".a{}", fetch)
    const tell = listeners[0]!
    expect(sent).toEqual([["kirana:stylesheet", held]])

    // Not newer than what it holds: nothing to fetch.
    await tell(held)
    expect(fetch).not.toHaveBeenCalled()
    // Newer, but the same text: fetched from its own URL as CSS, and the page is not restyled.
    let told = tell(held + 1)
    expect(fetch).toHaveBeenCalledWith(
      new URL(
        "http://localhost:5173/node_modules/@kirana-style/core/stylesheet.css?direct"
      ),
      { cache: "no-cache" }
    )
    answer(".a{}")
    await told
    expect(update).not.toHaveBeenCalled()
    // Two in flight: the later answer wins, and the earlier one, arriving last, is dropped.
    const earlier = tell(held + 2)
    const later = tell(held + 3)
    replies.reverse()
    answer(".a{}.c{}")
    answer(".a{}.b{}")
    await Promise.all([earlier, later])
    expect(update.mock.calls).toEqual([["/stylesheet.css", ".a{}.c{}"]])
    // A failed fetch changes nothing, and the same revision told again is fetched again.
    for (const fail of [
      () => answer("Internal Server Error", false),
      () => replies.shift()!(new Error("offline")),
    ]) {
      told = tell(held + 4)
      fail()
      await told
    }
    expect(fetch).toHaveBeenCalledTimes(5)
    told = tell(held + 4)
    answer(".a{}.c{}.d{}")
    await told
    expect(update).toHaveBeenLastCalledWith("/stylesheet.css", ".a{}.c{}.d{}")
    expect(update).toHaveBeenCalledTimes(2)
  })

  it("ends a page's stylesheet with the revision it was read at, which the module reports and takes out", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      type Hook = {
        handler: (this: unknown, ...args: unknown[]) => unknown
      }
      const plugin = (name: string) =>
        server.config.plugins.find(
          (candidate) => candidate.name === name
        ) as unknown as Record<"load" | "transform", Hook>
      const context = {
        environment: client,
        addWatchFile() {},
        warn() {},
        error() {},
      }
      const read = async (id: string) =>
        String(await plugin("kirana").load.handler.call(context, id))
      const compile = (name: string, order: number) =>
        plugin("kirana").transform.handler.call(
          context,
          `import { css } from "@kirana-style/core"\nexport const ${name} = css({ order: ${order} })`,
          path.join(root, `src/${name}.ts`)
        )
      // What Vite's CSS plugin makes of a stylesheet's text, as far as the plugin reads it.
      const asModule = (text: string) =>
        `const __vite__css = ${JSON.stringify(text)}\n__vite__updateStyle(__vite__id, __vite__css)`
      const reported = (code: unknown) =>
        Number(
          /import\.meta\.hot\.send\("kirana:stylesheet", (\d+)\)/.exec(
            String(code)
          )![1]
        )
      const STAMPED = /\n\/\*!kirana:(\d+)\*\/$/

      // Only the text a page's module is made from: what a page fetches, or inlines, is the stylesheet.
      const first = await read(stylesheet)
      const at = Number(STAMPED.exec(first)![1])
      expect(await read(`${stylesheet}?direct`)).toBe(
        first.replace(STAMPED, "")
      )
      expect(await read(`${stylesheet}?inline`)).toBe(
        first.replace(STAMPED, "")
      )
      // The module a page runs holds the stylesheet without it, and reports that revision.
      const page = String((await client.transformRequest(stylesheet))!.code)
      expect(page).not.toContain("kirana:" + at)
      expect(page).toContain(JSON.stringify(first.replace(STAMPED, "")))
      expect(reported(page)).toBe(at)

      // A second request for the module loads after a change, while the first is still being
      // transformed: the first reports the revision of its own text, not the one noted last.
      plugin("kirana:late").load.handler.call(context, stylesheet)
      await compile("later", 7)
      plugin("kirana:late").load.handler.call(context, stylesheet)
      const second = await read(stylesheet)
      expect(Number(STAMPED.exec(second)![1])).toBe(at + 1)
      const late = plugin("kirana:late").transform
      const stale = late.handler.call(context, asModule(first), stylesheet)
      expect(reported(stale)).toBe(at)
      expect(stale).toContain(asModule(first.replace(STAMPED, "")))
      expect(
        reported(late.handler.call(context, asModule(second), stylesheet))
      ).toBe(at + 1)
      // Where a tool dropped the comment, the revision noted as the module loaded stands in.
      expect(
        reported(
          late.handler.call(
            context,
            asModule(first.replace(STAMPED, "")),
            stylesheet
          )
        )
      ).toBe(at + 1)
    } finally {
      await server.close()
    }
  })

  it("tells a page that asks the revision to wait for, and sends one behind it the update at once", async () => {
    for (const hmr of [true, false]) {
      const root = app()
      const server = await createServer({
        root,
        logLevel: "silent",
        configFile: false,
        plugins: [kirana()],
        server: {
          middlewareMode: true,
          ws: false,
          watch: null,
          ...(hmr ? {} : { hmr }),
          preTransformRequests: false,
        },
      })
      try {
        const client = server.environments.client
        await client.transformRequest("/src/main.ts")
        const stylesheet = (await client.pluginContainer.resolveId(
          "@kirana-style/core/stylesheet.css",
          path.join(root, "src/main.ts")
        ))!.id
        const held = Number(
          /import\.meta\.hot\.send\("kirana:stylesheet", (\d+)\)/.exec(
            String((await client.transformRequest(stylesheet))!.code)
          )![1]
        )
        const main = server.config.plugins.find(
          (plugin) => plugin.name === "kirana"
        )!
        // The page's ask reaches the listener the plugin registers on the client channel.
        type Page = { send: ReturnType<typeof vi.fn> }
        let ask: (
          asked: { id: number; held: number },
          page: Page
        ) => void = () => {}
        const told = vi.fn()
        const environment = Object.create(client, {
          hot: {
            value: {
              on: (event: string, listener: typeof ask) => {
                if (event === "kirana:stylesheet-ask") ask = listener
              },
              send: told,
            },
          },
        })
        ;(main.configureServer as (server: unknown) => void)(
          Object.create(server, {
            environments: { value: { client: environment } },
            httpServer: { value: null },
          })
        )
        const reload = vi
          .spyOn(client, "reloadModule")
          .mockResolvedValue(undefined)
        // Updates sent: the plugin serves this server twice, as Vite opened it and as set up here,
        // and reloads the module for each; only the one set up here has this channel.
        const sent = () =>
          hmr ? reload.mock.calls.length / 2 : told.mock.calls.length
        const page: Page = { send: vi.fn() }

        // A page that holds the current stylesheet is answered, and nothing is sent.
        ask({ id: 1, held }, page)
        expect(page.send.mock.calls).toEqual([
          ["kirana:stylesheet-answer", { id: 1, revision: held }],
        ])
        expect(sent()).toBe(0)

        // Two modules compile in one burst: the first update goes out, the second is held back.
        const compile = (name: string, order: number) =>
          (
            main.transform as {
              handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
            }
          ).handler.call(
            { environment: client, addWatchFile() {}, warn() {}, error() {} },
            `import { css } from "@kirana-style/core"\nexport const ${name} = css({ order: ${order} })`,
            path.join(root, `src/${name}.ts`)
          )
        await Promise.all([compile("one", 11), compile("two", 12)])
        const before = sent()
        // The page asks: the answer is the revision as it stands, and the update goes out now.
        ask({ id: 2, held }, page)
        expect(page.send).toHaveBeenLastCalledWith("kirana:stylesheet-answer", {
          id: 2,
          revision: held + 2,
        })
        expect(sent()).toBe(before + 1)
        if (!hmr)
          expect(told).toHaveBeenLastCalledWith(
            "kirana:stylesheet-revision",
            held + 2
          )
        // The burst's own update, which that one carried, does not follow.
        await new Promise((resolve) => setTimeout(resolve, 150))
        expect(sent()).toBe(before + 1)
        // A page that holds it by then is only answered.
        ask({ id: 3, held: held + 2 }, page)
        expect(page.send).toHaveBeenLastCalledWith("kirana:stylesheet-answer", {
          id: 3,
          revision: held + 2,
        })
        expect(sent()).toBe(before + 1)
      } finally {
        await server.close()
      }
    }
  })

  it("answers the page that asked over the channel a page opens", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: {
        host: "127.0.0.1",
        port: 0,
        watch: null,
        preTransformRequests: false,
      },
    })
    await server.listen()
    const { port } = server.httpServer!.address() as { port: number }
    // As Vite's client opens it.
    const socket = new WebSocket(
      `ws://127.0.0.1:${port}/?token=${server.config.webSocketToken}`,
      "vite-hmr"
    )
    try {
      const messages: unknown[] = []
      socket.addEventListener("message", (event) =>
        messages.push(JSON.parse(String(event.data)))
      )
      await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve)
        socket.addEventListener("error", reject)
      })
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const held = Number(
        /import\.meta\.hot\.send\("kirana:stylesheet", (\d+)\)/.exec(
          String((await client.transformRequest(stylesheet))!.code)
        )![1]
      )
      const custom = (event: string, data: unknown) => ({
        type: "custom",
        event,
        data,
      })
      socket.send(
        JSON.stringify(custom("kirana:stylesheet-ask", { id: 7, held }))
      )
      await vi.waitFor(() =>
        expect(messages).toContainEqual(
          custom("kirana:stylesheet-answer", { id: 7, revision: held })
        )
      )
    } finally {
      socket.close()
      await server.close()
    }
  })

  it("lets a page wait until it holds the styles the dev server has compiled", async () => {
    const SHEET = Symbol.for("kirana.stylesheet")
    const page = globalThis as unknown as Record<symbol, unknown>
    onTestFinished(() => {
      delete page[SHEET]
    })
    // Without the stylesheet module, in a build or before a script imported it, nothing to wait for.
    delete page[SHEET]
    await waitForStyles()

    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        hmr: false,
        preTransformRequests: false,
      },
    })
    // The stylesheet module's code for a stylesheet read at a revision.
    let moduleAt: (revision: number) => string
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const late = server.config.plugins.find(
        (plugin) => plugin.name === "kirana:late"
      )!
      const made = new Map<number, string>()
      for (const revision of [3, 5])
        made.set(
          revision,
          String(
            (
              late.transform as {
                handler: (this: unknown, ...args: unknown[]) => unknown
              }
            ).handler.call(
              { environment: client },
              `const __vite__css = ".a{}\\n/*!kirana:${revision}*/"\n__vite__updateStyle(__vite__id, __vite__css)`,
              stylesheet
            )
          )
        )
      moduleAt = (revision) => made.get(revision)!
    } finally {
      await server.close()
    }

    // The appended code, run against a page of fakes, as an instance of the module.
    type Reply = { ok: boolean; text: () => Promise<string> }
    const run = (revision: number) => {
      const code = moduleAt(revision)
      const listeners = new Map<string, (data: never) => unknown>()
      const sent: unknown[][] = []
      const replies: Array<(reply: Reply | Error) => void> = []
      const fetch = () =>
        new Promise<Reply>((resolve, reject) =>
          replies.push((reply) =>
            reply instanceof Error ? reject(reply) : resolve(reply)
          )
        )
      new Function(
        "meta",
        "__vite__updateStyle",
        "__vite__id",
        "__vite__css",
        "fetch",
        code
          .slice(code.indexOf("\nif (import.meta.hot) {"))
          .replaceAll("import.meta", "meta")
      )(
        {
          url: "http://localhost:5173/node_modules/@kirana-style/core/stylesheet.css",
          hot: {
            on: (event: string, listener: (data: never) => unknown) =>
              listeners.set(event, listener),
            send: (...args: unknown[]) => sent.push(args),
          },
        },
        () => {},
        "/stylesheet.css",
        ".a{}",
        fetch
      )
      return {
        sent,
        /** The server's update: the page fetches the stylesheet, which answers with `reply`. */
        async update(current: number, reply: string | Error = ".a{}") {
          const told = listeners.get("kirana:stylesheet-revision")!(
            current as never
          )
          replies.shift()!(
            reply instanceof Error
              ? reply
              : { ok: true, text: async () => reply }
          )
          await told
        },
        answer: (id: number, stands: number) =>
          listeners.get("kirana:stylesheet-answer")!({
            id,
            revision: stands,
          } as never),
      }
    }
    /** Whether a promise has settled, and how, once everything queued has run. */
    const state = async (promise: Promise<void>) => {
      let seen = "waiting"
      promise.then(
        () => (seen = "resolved"),
        () => (seen = "rejected")
      )
      await new Promise((resolve) => setTimeout(resolve))
      return seen
    }

    // With HMR off, one instance of the module follows the server.
    const sheet = run(3)
    expect(sheet.sent).toEqual([["kirana:stylesheet", 3]])
    // Each call asks the server, with the revision the page holds.
    const first = waitForStyles()
    expect(sheet.sent.at(-1)).toEqual([
      "kirana:stylesheet-ask",
      { id: 1, held: 3 },
    ])
    // An update the server sent before it read the ask settles nothing: the answer names the revision.
    await sheet.update(4, ".a{}.b{}")
    expect(await state(first)).toBe("waiting")
    sheet.answer(1, 4)
    expect(await state(first)).toBe("resolved")
    // Behind the answer, it waits for the stylesheet of that revision, however many are waiting.
    const second = waitForStyles()
    const third = waitForStyles()
    expect(sheet.sent.at(-1)).toEqual([
      "kirana:stylesheet-ask",
      { id: 3, held: 4 },
    ])
    sheet.answer(2, 6)
    sheet.answer(3, 5)
    expect(await state(second)).toBe("waiting")
    await sheet.update(5)
    expect(await state(third)).toBe("resolved")
    expect(await state(second)).toBe("waiting")
    await sheet.update(6)
    expect(await state(second)).toBe("resolved")
    // An answer nobody waits for changes nothing.
    sheet.answer(9, 1)
    // A stylesheet that cannot be fetched rejects those its revision would have settled, with the
    // reason; one waiting for a later revision waits on.
    const failed = waitForStyles()
    const later = waitForStyles()
    sheet.answer(4, 7)
    sheet.answer(5, 8)
    const offline = new Error("offline")
    await sheet.update(7, offline)
    await expect(failed).rejects.toThrow(
      "@kirana-style/vite: the dev server's stylesheet could not be fetched"
    )
    await expect(failed).rejects.toHaveProperty("cause", offline)
    expect(await state(later)).toBe("waiting")
    await sheet.update(8)
    expect(await state(later)).toBe("resolved")

    // With HMR on, an update runs the module again: the new instance holds the new text, and
    // settles what the old one was asked, before the answer or after it.
    delete page[SHEET]
    const old = run(3)
    const answered = waitForStyles()
    const unanswered = waitForStyles()
    old.answer(1, 5)
    expect(await state(answered)).toBe("waiting")
    const fresh = run(5)
    expect(await state(answered)).toBe("resolved")
    expect(await state(unanswered)).toBe("waiting")
    fresh.answer(2, 5)
    expect(await state(unanswered)).toBe("resolved")
    // The next call asks through the instance the page runs now.
    const next = waitForStyles()
    expect(old.sent).toHaveLength(3)
    expect(fresh.sent.at(-1)).toEqual([
      "kirana:stylesheet-ask",
      { id: 3, held: 5 },
    ])
    fresh.answer(3, 5)
    expect(await state(next)).toBe("resolved")
  })

  it("stops waiting for a stylesheet no browser asks for", async () => {
    const root = app()
    const server = await createServer({
      root,
      logLevel: "silent",
      configFile: false,
      plugins: [kirana()],
      server: {
        middlewareMode: true,
        ws: false,
        watch: null,
        // Otherwise serving main.ts transforms the stylesheet it imports, as a browser would ask for it.
        preTransformRequests: false,
      },
    })
    try {
      const client = server.environments.client
      await client.transformRequest("/src/main.ts")
      const stylesheet = (await client.pluginContainer.resolveId(
        "@kirana-style/core/stylesheet.css",
        path.join(root, "src/main.ts")
      ))!.id
      const module = client.moduleGraph.getModuleById(stylesheet)!
      const invalidate = vi.spyOn(client.moduleGraph, "invalidateModule")
      const tries = () =>
        invalidate.mock.calls.filter(([called]) => called === module).length
      const plugin = server.config.plugins.find(
        (candidate) => candidate.name === "kirana"
      )!
      await (
        plugin.transform as {
          handler: (this: unknown, ...args: unknown[]) => Promise<unknown>
        }
      ).handler.call(
        { environment: client, addWatchFile() {}, warn() {}, error() {} },
        'import { css } from "@kirana-style/core"\nexport const idle = css({ order: 6 })',
        path.join(root, "src/idle.ts")
      )
      // The first try and twenty more, `QUIET` apart, then none.
      await vi.waitFor(() => expect(tries()).toBe(21), { timeout: 5000 })
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(tries()).toBe(21)
    } finally {
      await server.close()
    }
  })
})
