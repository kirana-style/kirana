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

import kirana from "../src/index.ts"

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
