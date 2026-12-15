import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import {
  PLACEHOLDER,
  decodeMappings,
  readInlineMap,
  readMapComment,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import { Driver } from "@kirana-style/compiler"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import kirana from "../src/index.ts"
import type { PluginBuilder } from "../src/index.ts"

const created: string[] = []
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

/** A project next to the tests, so `@kirana-style/core` resolves from the workspace. */
function project(files: Record<string, string>) {
  const root = mkdtempSync(path.join(import.meta.dirname, ".app-"))
  created.push(root)
  writeFileSync(
    path.join(root, "package.json"),
    '{"name":"app","type":"module"}'
  )
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    writeFileSync(path.join(root, name), text)
  }
  return root
}

/** Runs the plugin's hooks the way `Bun.build` (or, `serve`, the dev server) would. */
function builder(
  minify = false,
  serve = false,
  sourcemap?: PluginBuilder["config"]["sourcemap"]
) {
  const loads: [RegExp, (args: { path: string }) => unknown][] = []
  const resolves: [RegExp, (args: { path: string }) => unknown][] = []
  let end: (result: { outputs: { path: string }[] }) => unknown = () => {}
  const build: PluginBuilder = {
    config: serve ? {} : { minify, entrypoints: ["src/main.tsx"], sourcemap },
    onResolve: (options, resolve) =>
      void resolves.push([options.filter, resolve]),
    onLoad: (options, load) => void loads.push([options.filter, load]),
    onEnd: (hook) => void (end = hook),
  }
  return {
    build,
    resolve: (specifier: string) =>
      resolves.find(([filter]) => filter.test(specifier))?.[1]({
        path: specifier,
      }) as { path: string } | undefined,
    load: async (file: string) => {
      for (const [filter, load] of loads) {
        if (!filter.test(file)) continue
        const answer = await load({ path: file })
        if (answer !== undefined) return answer
      }
      return undefined
    },
    end: (outputs: string[]) =>
      end({ outputs: outputs.map((file) => ({ path: file })) }),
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

describe("KRN-INT-003 Bun bundler", () => {
  it("compiles modules, falls through for the rest, and finishes the stylesheet", async () => {
    const root = project({
      "src/main.tsx":
        'import { css } from "@kirana-style/core"\nexport const App = () => <p sx={css({ display: "grid" })} />\n',
      "src/tokens.ts":
        'import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { 4: "1rem" })\n',
      "src/plain.js":
        "// @kirana-style/ in a comment only\nexport const x = 1\n",
      "src/other.js": "export const y = 2\n",
      "node_modules/lib/index.js": 'import "@kirana-style/core"\n',
      "dist/main.css": `a{}\n${PLACEHOLDER}\n`,
      "dist/other.css": "b{}\n",
    })
    const { build, load, end } = builder()
    kirana({ root }).setup(build)

    const main = (await load(path.join(root, "src/main.tsx"))) as {
      contents: string
      loader: string
    }
    expect(main.loader).toBe("tsx")
    expect(main.contents).toContain("k5P_")
    expect(
      ((await load(path.join(root, "src/tokens.ts"))) as { loader: string })
        .loader
    ).toBe("ts")
    expect(await load(path.join(root, "src/plain.js"))).toBeUndefined()
    expect(await load(path.join(root, "src/other.js"))).toBeUndefined()
    expect(
      await load(path.join(root, "node_modules/lib/index.js"))
    ).toBeUndefined()
    expect(await load(stylesheetPath(root))).toEqual({
      contents: PLACEHOLDER,
      loader: "css",
    })
    expect(await load(path.join(root, "src/stylesheet.css"))).toBeUndefined()

    await end([
      path.join(root, "dist/main.js"),
      path.join(root, "dist/main.css"),
      path.join(root, "dist/other.css"),
      path.join(root, "dist/missing.css"),
    ])
    const css = readFileSync(path.join(root, "dist/main.css"), "utf8")
    expect(css).toContain("display: grid;")
    expect(css).not.toContain("kirana-placeholder")
    expect(readFileSync(path.join(root, "dist/other.css"), "utf8")).toBe(
      "b{}\n"
    )
  })

  it.each([true, "linked", "external", "inline", "none"] as const)(
    "writes the stylesheet's map as Bun writes a script's (sourcemap %s, KRN-OUT-012)",
    async (sourcemap) => {
      const main =
        'import { css } from "@kirana-style/core"\nexport const App = () => <p sx={css({ display: "grid" })} />\n'
      const root = project({
        "src/main.tsx": main,
        "dist/main.css": `/* a.css */\n.a {\n  color: red;\n}\n${PLACEHOLDER}\n`,
        "dist/other.css": "b{}\n",
      })
      const { build, load, end } = builder(false, false, sourcemap)
      kirana({ root }).setup(build)
      await load(path.join(root, "src/main.tsx"))
      await end([
        path.join(root, "dist/main.css"),
        path.join(root, "dist/other.css"),
      ])
      const css = readFileSync(path.join(root, "dist/main.css"), "utf8")
      expect(css).toContain("display: grid;")
      expect(readFileSync(path.join(root, "dist/other.css"), "utf8")).toBe(
        "b{}\n"
      )
      const file = path.join(root, "dist/main.css.map")
      const written = existsSync(file)
      expect(written).toBe(sourcemap !== "inline" && sourcemap !== "none")
      const comment = readMapComment(css)
      if (sourcemap === "none" || sourcemap === "external") {
        expect(comment).toBeUndefined()
        if (sourcemap === "none") return
      }
      const map = written
        ? JSON.parse(readFileSync(file, "utf8"))
        : readInlineMap(comment!.url)
      if (sourcemap === true || sourcemap === "linked")
        expect(comment!.url).toBe("main.css.map")
      expect(map.file).toBe("main.css")
      expect(map.sources).toEqual(["../src/main.tsx"])
      // `display: grid` maps to its key; what Bun wrote before the stylesheet maps nowhere.
      const at = css.indexOf("display:")
      const line = css.slice(0, at).split("\n").length - 1
      const column = at - css.lastIndexOf("\n", at - 1) - 1
      const lines = decodeMappings(map.mappings)
      expect(lines.slice(0, 4)).toEqual([[], [], [], []])
      const segment = lines[line]!.filter((found) => found[0]! <= column).at(
        -1
      )!
      expect(segment.slice(2)).toEqual([
        1,
        main.indexOf("display") - main.indexOf("\n") - 1,
      ])
    }
  )

  it("minifies with the build, warns, and fails on errors", async () => {
    const root = project({
      "src/a.js":
        'import { css } from "@kirana-style/core"\nexport const a = css({ color: { "[data-a]": "red", "[data-b]": "blue" } })\n',
      "src/b.js":
        'import { css } from "@kirana-style/core"\nexport const b = css({ colour: "red" })\n',
      "dist/main.css": PLACEHOLDER,
    })
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { build, load, end } = builder(true)
    kirana({ root, reportInfo: true }).setup(build)
    expect(
      ((await load(path.join(root, "src/a.js"))) as { loader: string }).loader
    ).toBe("js")
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("ambiguous-precedence")
    )
    await expect(load(path.join(root, "src/b.js"))).rejects.toThrow(
      "unknown-property"
    )
    await end([path.join(root, "dist/main.css")])
    expect(readFileSync(path.join(root, "dist/main.css"), "utf8")).toContain(
      "{color:red}"
    )
    warn.mockRestore()
  })

  it("in the dev server, resolves the stylesheet to a live file it keeps current", async () => {
    const root = project({
      "src/a.js":
        'import { css } from "@kirana-style/core"\nexport const a = css({ order: 3 })\n',
    })
    const { build, resolve, load } = builder(false, true)
    kirana({ root, driver: { importModule: (url) => import(url) } }).setup(
      build
    )
    const live = resolve("@kirana-style/core/stylesheet.css")!.path
    expect(readFileSync(live, "utf8")).toBe("")
    expect(resolve("./other.css")).toBeUndefined()
    await load(path.join(root, "src/a.js"))
    expect(readFileSync(live, "utf8")).toContain("order: 3")
    // Unchanged styles leave the file alone.
    await load(path.join(root, "src/a.js"))
  })

  it("compiles modules off Bun's thread, and writes the live stylesheet in turn", async () => {
    const root = project({
      "src/a.js":
        'import { css } from "@kirana-style/core"\nexport const a = css({ order: 3 })\n',
      "src/b.js":
        'import { css } from "@kirana-style/core"\nexport const b = css({ order: 4 })\n',
    })
    const { build, resolve, load } = builder(false, true)
    kirana({ root, driver: { importModule: (url) => import(url) } }).setup(
      build
    )
    const live = resolve("@kirana-style/core/stylesheet.css")!.path
    const compiled = offThread()
    // Both change the stylesheet at once: the file ends with what both wrote.
    await Promise.all([
      load(path.join(root, "src/a.js")),
      load(path.join(root, "src/b.js")),
    ])
    compiled()
    const css = readFileSync(live, "utf8")
    expect(css).toContain("order: 3")
    expect(css).toContain("order: 4")
  })

  it("in the dev server, compiles a module again with the files it read as they are now", async () => {
    const root = project({
      // A module that a style reads and that holds no style itself, so Bun never asks for it.
      "src/sizes.js": 'export const wide = "10px"\n',
      "src/a.js":
        'import { css } from "@kirana-style/core"\nimport { wide } from "./sizes.js"\nexport const a = css({ width: wide })\n',
    })
    const { build, resolve, load } = builder(false, true)
    kirana({ root, driver: { importModule: (url) => import(url) } }).setup(
      build
    )
    const live = resolve("@kirana-style/core/stylesheet.css")!.path
    await load(path.join(root, "src/a.js"))
    expect(readFileSync(live, "utf8")).toContain("width: 10px")
    const sizes = path.join(root, "src/sizes.js")
    writeFileSync(sizes, 'export const wide = "20px"\n')
    const later = new Date(Date.now() + 5000)
    utimesSync(sizes, later, later)
    await load(path.join(root, "src/a.js"))
    const css = readFileSync(live, "utf8")
    expect(css).toContain("width: 20px")
    expect(css).not.toContain("width: 10px")
  })

  it("opens the Driver again after a configuration that failed to load is fixed", async () => {
    const root = project({
      "kirana.config.json": "{ not json",
      "src/a.js":
        'import { css } from "@kirana-style/core"\nexport const a = css({ order: 3 })\n',
    })
    const { build, load } = builder(false, true)
    kirana({ root }).setup(build)
    await expect(load(path.join(root, "src/a.js"))).rejects.toThrow(
      "kirana.config.json"
    )
    writeFileSync(path.join(root, "kirana.config.json"), "{}")
    expect(await load(path.join(root, "src/a.js"))).toMatchObject({
      loader: "js",
    })
  })

  it("defaults the root to the working directory", () => {
    const { build } = builder()
    expect(() => kirana().setup(build)).not.toThrow()
  })
})
