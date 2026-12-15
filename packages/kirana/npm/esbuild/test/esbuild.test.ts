import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import * as esbuild from "esbuild"
import { Driver } from "@kirana-style/compiler"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import {
  decodeMappings,
  readInlineMap,
  readMapComment,
} from "@kirana-style/compiler/host"
import type { RawSourceMap } from "@kirana-style/compiler/host"

import kirana from "../src/index.ts"

/**
 * Where the rules declaring `keys` in `css` map, by `map`, and where each key is in `main.tsx`: a
 * pair of `[source, line, column]` for each.
 */
function resolved(
  css: string,
  map: RawSourceMap,
  keys: string[],
  find: (key: string) => string,
  main = MAIN
) {
  const lines = decodeMappings(map.mappings)
  const place = (text: string, at: number) => [
    text.slice(0, at).split("\n").length - 1,
    at - text.lastIndexOf("\n", at - 1) - 1,
  ]
  return keys.map((key) => {
    const [line, column] = place(css, css.search(new RegExp(`${key}: ?[^;]`)))
    const segment = lines[line!]!.filter((found) => found[0]! <= column!).at(
      -1
    )!
    return {
      mapped: [map.sources[segment[1]!], ...segment.slice(2, 4)],
      key: ["../src/main.tsx", ...place(main, main.indexOf(find(key)))],
    }
  })
}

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

const MAIN = `import "@kirana-style/core/stylesheet.css"
import { css } from "@kirana-style/core"
import { space } from "./tokens.ts"
import { plain } from "./plain.js"
import { comment } from "./comment.js"

const card = css({ display: "grid", gap: space[4] })
document.body.className = String(card) + plain + comment
`
const FILES = {
  "src/main.tsx": MAIN,
  "src/tokens.ts":
    'import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { 4: "1rem" })\n',
  "src/plain.js": "export const plain = 1\n",
  "src/comment.js":
    "// @kirana-style/ in a comment only\nexport const comment = 2\n",
}

const options = (root: string) => ({
  entryPoints: [path.join(root, "src/main.tsx")],
  bundle: true,
  absWorkingDir: root,
  outdir: path.join(root, "out"),
  logLevel: "silent" as const,
  plugins: [
    kirana({ root, driver: { importModule: (url: string) => import(url) } }),
  ],
})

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

describe("KRN-INT-003 esbuild", () => {
  it("compiles modules and finishes the written stylesheet", async () => {
    const root = project(FILES)
    await esbuild.build({ ...options(root), minify: true })
    const css = readFileSync(path.join(root, "out/main.css"), "utf8")
    expect(css).toContain("display:grid")
    expect(css).toContain("gap:1rem")
    expect(css).not.toContain("kirana-placeholder")
    expect(readFileSync(path.join(root, "out/main.js"), "utf8")).toContain(
      "k5P_"
    )
  })

  it("compiles modules off esbuild's thread, so they compile in parallel", async () => {
    const root = project(FILES)
    const compiled = offThread()
    await esbuild.build(options(root))
    compiled()
  })

  it.each([true, "linked", "external", "both"] as const)(
    "splices the stylesheet's map into esbuild's (sourcemap %s, KRN-OUT-012)",
    async (sourcemap) => {
      const root = project({
        ...FILES,
        "src/main.tsx": `import "./before.css"\n${MAIN}`,
        "src/before.css": ".before {\n  color: red;\n}\n",
      })
      await esbuild.build({ ...options(root), sourcemap })
      const css = readFileSync(path.join(root, "out/main.css"), "utf8")
      const map = JSON.parse(
        readFileSync(path.join(root, "out/main.css.map"), "utf8")
      ) as RawSourceMap
      expect(css).not.toContain("kirana-placeholder")
      // esbuild's own sources, then the stylesheet's, named from the map's folder.
      expect(map.sources).toContain("../src/before.css")
      expect(map.sources).toContain("../src/main.tsx")
      for (const { mapped, key } of resolved(
        css,
        map,
        ["display", "gap"],
        (name) => `${name}:`,
        readFileSync(path.join(root, "src/main.tsx"), "utf8")
      ))
        expect(mapped).toEqual(key)
      // What esbuild mapped before the stylesheet still maps there.
      const before = css.indexOf(".before")
      const line = css.slice(0, before).split("\n").length - 1
      const segment = decodeMappings(map.mappings)[line]![0]!
      expect(map.sources[segment[1]!]).toBe("../src/before.css")
      expect(segment.slice(2, 4)).toEqual([0, 0])
      if (sourcemap === "external")
        expect(css).not.toContain("sourceMappingURL")
      if (sourcemap === "both")
        expect(readInlineMap(readMapComment(css)!.url)).toEqual(map)
    }
  )

  it("splices the stylesheet's map into esbuild's inline map, and in memory", async () => {
    const root = project(FILES)
    await esbuild.build({ ...options(root), sourcemap: "inline", minify: true })
    const css = readFileSync(path.join(root, "out/main.css"), "utf8")
    const map = readInlineMap(readMapComment(css)!.url)!
    for (const { mapped, key } of resolved(
      css,
      map,
      ["display", "gap"],
      (name) => `${name}:`
    ))
      expect(mapped).toEqual(key)
    const result = await esbuild.build({
      ...options(project(FILES)),
      sourcemap: true,
      write: false,
    })
    const file = (suffix: string) =>
      result.outputFiles.find((output) => output.path.endsWith(suffix))!
    expect(file("main.css").text).toContain("display: grid;")
    expect(file("main.css").text).toContain(
      "/*# sourceMappingURL=main.css.map */"
    )
    const memory = JSON.parse(file("main.css.map").text) as RawSourceMap
    for (const { mapped, key } of resolved(
      file("main.css").text,
      memory,
      ["display", "gap"],
      (name) => `${name}:`
    ))
      expect(mapped).toEqual(key)
    // In memory, inline, and beside a stylesheet without the placeholder, which stays as it is.
    for (const sourcemap of [false, "inline"] as const) {
      const other = project({ ...FILES, "src/plain.css": ".plain{}" })
      const built = await esbuild.build({
        ...options(other),
        entryPoints: [
          path.join(other, "src/main.tsx"),
          path.join(other, "src/plain.css"),
        ],
        sourcemap,
        write: false,
      })
      const text = (suffix: string) =>
        built.outputFiles.find((output) => output.path.endsWith(suffix))!.text
      expect(text("plain.css")).toContain(".plain")
      expect(text("main.css")).toContain("display: grid;")
      expect(readMapComment(text("main.css"))?.url.startsWith("data:")).toBe(
        sourcemap === "inline" ? true : undefined
      )
    }
    // Without `sourcemap`, the stylesheet as before.
    const off = await esbuild.build({
      ...options(project(FILES)),
      write: false,
    })
    expect(
      off.outputFiles.map((output) => output.path.endsWith(".map"))
    ).not.toContain(true)
    expect(
      off.outputFiles.find((output) => output.path.endsWith(".css"))!.text
    ).toBe(`${readMapComment(file("main.css").text)!.text}\n`)
  })

  it("finishes the stylesheet in memory when esbuild does not write", async () => {
    const root = project(FILES)
    const result = await esbuild.build({ ...options(root), write: false })
    const css = result.outputFiles.find((file) => file.path.endsWith(".css"))!
    expect(css.text).toContain("display: grid;")
    expect(new TextDecoder().decode(css.contents)).toBe(css.text)
  })

  it("warns and fails through esbuild's own messages, placed in the file, and leaves other packages alone", async () => {
    const root = project({
      ...FILES,
      "src/plain.js":
        'import { css } from "@kirana-style/core"\nexport const plain = css({ color: { "[data-a]": "red", "[data-b]": "blue" } })\n',
      "node_modules/lib/index.js":
        'import "@kirana-style/core"\nexport const lib = 1\n',
    })
    writeFileSync(
      path.join(root, "src/main.tsx"),
      MAIN + 'import { lib } from "lib"\nconsole.log(lib)\n'
    )
    // Nothing on the console: esbuild's `logLevel` decides what is printed.
    const warn = vi.spyOn(console, "warn")
    const { warnings } = await esbuild.build(options(root))
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
    expect(warnings).toEqual([
      expect.objectContaining({
        pluginName: "kirana",
        text: expect.stringContaining("(ambiguous-precedence)"),
        location: expect.objectContaining({
          file: path.join("src", "plain.js"),
          line: 2,
          lineText: expect.stringContaining("export const plain"),
        }),
      }),
    ])
    expect(warnings[0]!.location!.column).toBeGreaterThan(0)
    expect(warnings[0]!.notes.length).toBeGreaterThan(0)
    writeFileSync(
      path.join(root, "src/plain.js"),
      'import { css } from "@kirana-style/core"\nexport const plain = css({ colour: "red" })\n'
    )
    const failed = await esbuild.build(options(root)).catch((error) => error)
    expect(failed.errors).toEqual([
      expect.objectContaining({
        text: expect.stringContaining("(unknown-property)"),
        location: expect.objectContaining({
          file: path.join("src", "plain.js"),
        }),
      }),
    ])
  })

  it("reports the project's diagnostics through esbuild's messages at the end", async () => {
    const anchored = project({
      ...FILES,
      "src/plain.js":
        'import { relation } from "@kirana-style/core"\nconst card = relation("card")\nexport const plain = String(card.anchor)\n',
    })
    const { warnings } = await esbuild.build(options(anchored))
    expect(warnings.map((warning) => warning.text).join("\n")).toContain(
      "relation-unused"
    )
    const unanchored = project({
      ...FILES,
      "src/plain.js":
        'import { css, relation } from "@kirana-style/core"\nconst card = relation("card")\nexport const plain = String(css({ color: { [card.within(":hover")]: "red" } }))\n',
    })
    const failed = await esbuild
      .build(options(unanchored))
      .catch((error) => error)
    expect(failed.errors).toEqual([
      expect.objectContaining({
        text: expect.stringContaining("(relation-without-anchor)"),
      }),
    ])
  })

  it("rebuilds with the files a style read as they are now, and the configuration too", async () => {
    const root = project({
      ...FILES,
      "kirana.config.json": "{}",
      // A module that a style reads and that holds no style itself, so it is never compiled.
      "src/sizes.js": 'export const wide = "10px"\n',
      "src/main.tsx":
        MAIN +
        'import { wide } from "./sizes.js"\nexport const box = css({ width: wide })\n',
    })
    const context = await esbuild.context(options(root))
    const stylesheet = async () => {
      await context.rebuild()
      return readFileSync(path.join(root, "out/main.css"), "utf8")
    }
    const edit = (file: string, text: string) => {
      writeFileSync(path.join(root, file), text)
      // A later modification time than the first build's, whatever the file system's resolution.
      const later = new Date(Date.now() + 5000)
      utimesSync(path.join(root, file), later, later)
    }
    try {
      expect(await stylesheet()).toContain("width: 10px")
      edit("src/sizes.js", 'export const wide = "20px"\n')
      const second = await stylesheet()
      expect(second).toContain("width: 20px")
      expect(second).not.toContain("width: 10px")
      // A configuration that fails to load fails the build, and fixing it recovers the session.
      edit("kirana.config.json", "{ not json")
      await expect(context.rebuild()).rejects.toThrow("kirana.config.json")
      edit("kirana.config.json", '{ "names": { "prefix": "ds" } }')
      const third = await stylesheet()
      expect(third).toContain("width: 20px")
      expect(third).toMatch(/\.ds[\w-]+\{|\.ds[\w-]+ \{/)
      expect(third).not.toMatch(/\.k5P_/)
    } finally {
      await context.dispose()
    }
  })

  it("in watch and serve, loads the live stylesheet with its map, which esbuild carries", async () => {
    const root = project(FILES)
    const context = await esbuild.context({
      ...options(root),
      sourcemap: true,
    })
    try {
      await context.rebuild()
      await context.rebuild()
      const css = readFileSync(path.join(root, "out/main.css"), "utf8")
      const map = JSON.parse(
        readFileSync(path.join(root, "out/main.css.map"), "utf8")
      ) as RawSourceMap
      // The live stylesheet's own comment is not in the output: esbuild read it as its input's map.
      expect(css.match(/sourceMappingURL/g)).toHaveLength(1)
      for (const { mapped, key } of resolved(
        css,
        map,
        ["display", "gap"],
        (name) => `${name}:`
      ))
        expect(mapped).toEqual(key)
    } finally {
      await context.dispose()
    }
  })

  it("in watch and serve, reloads the entry with the live stylesheet", async () => {
    const root = project(FILES)
    const context = await esbuild.context(options(root))
    try {
      await context.rebuild()
      // The live file changed after the first build, so the second reloads the entry from it.
      await context.rebuild()
      const css = readFileSync(path.join(root, "out/main.css"), "utf8")
      expect(css).toContain("display: grid;")
      expect(css).not.toContain("kirana-placeholder")
    } finally {
      await context.dispose()
    }
  })

  it("resolves outputs from the working directory, and skips CSS without the placeholder", async () => {
    const root = project({ ...FILES, "src/plain.css": ".plain{}" })
    const { absWorkingDir: _, ...rest } = options(root)
    await esbuild.build({
      ...rest,
      entryPoints: [
        path.join(root, "src/main.tsx"),
        path.join(root, "src/plain.css"),
      ],
    })
    expect(readFileSync(path.join(root, "out/plain.css"), "utf8")).toContain(
      ".plain"
    )
    expect(readFileSync(path.join(root, "out/main.css"), "utf8")).toContain(
      "display: grid;"
    )
  })

  it("defaults the root to the working directory, and leaves other stylesheets alone", async () => {
    const root = project({
      ...FILES,
      "src/other/stylesheet.css": ".other{}",
    })
    writeFileSync(
      path.join(root, "src/main.tsx"),
      MAIN + 'import "./other/stylesheet.css"\n'
    )
    // No `root`: the working directory's `@kirana-style/core` is the same file the project imports.
    await esbuild.build({
      ...options(root),
      plugins: [
        kirana({ driver: { importModule: (url: string) => import(url) } }),
      ],
    })
    const css = readFileSync(path.join(root, "out/main.css"), "utf8")
    expect(css).toContain(".other")
    expect(css).toContain("display: grid;")
  })
})
