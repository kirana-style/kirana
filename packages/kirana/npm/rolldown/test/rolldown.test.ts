import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { rolldown, watch } from "rolldown"
import type { OutputAsset, OutputChunk } from "rolldown"
import { Driver } from "@kirana-style/compiler"
import {
  decodeMappings,
  readInlineMap,
  readMapComment,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import kirana, { createKirana } from "../src/index.ts"
import type { KiranaRolldownOptions } from "../src/index.ts"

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

async function bundle(
  root: string,
  fileName?: string,
  names?: KiranaRolldownOptions["names"],
  sourcemap: boolean | "inline" | "hidden" = true
) {
  const build = await rolldown({
    input: path.join(root, "src/main.ts"),
    cwd: root,
    logLevel: "silent",
    plugins: [kirana({ root, fileName, names })],
  })
  return (await build.generate({ dir: "dist", sourcemap })).output
}

describe("KRN-INT-002 Rolldown on its own", () => {
  it("compiles modules and emits the stylesheet it names", async () => {
    const output = await bundle(app())
    const js = output.find((file) => file.type === "chunk") as OutputChunk
    const css = output.find(
      (file) => file.fileName === "kirana.css"
    ) as OutputAsset
    expect(js.code).toContain("k5P_")
    expect(js.code).not.toContain('@kirana-style/core"')
    expect(String(css.source)).toContain("@layer kirana")
    expect(String(css.source)).toContain("display:grid")
    expect(String(css.source)).not.toContain("kirana-placeholder")
  })

  it("writes the stylesheet's source map as output.sourcemap asks (KRN-OUT-012)", async () => {
    const built = async (sourcemap: boolean | "inline" | "hidden") => {
      const root = app()
      const output = await bundle(root, "styles/app.css", undefined, sourcemap)
      const css = output.find(
        (file) => file.fileName === "styles/app.css"
      ) as OutputAsset
      const map = output.find(
        (file) => file.fileName === "styles/app.css.map"
      ) as OutputAsset | undefined
      return {
        main: readFileSync(path.join(root, "src/main.ts"), "utf8"),
        css: String(css.source),
        map: map && JSON.parse(String(map.source)),
      }
    }
    const linked = await built(true)
    // A file beside the stylesheet, linked from its end, its sources named from its folder.
    expect(linked.css.endsWith("/*# sourceMappingURL=app.css.map */\n")).toBe(
      true
    )
    expect(linked.map.file).toBe("app.css")
    expect(linked.map.sources).toEqual(["../../src/main.ts"])
    expect(linked.map.sourcesContent).toEqual([linked.main])
    // Each rule maps to the key that wrote it: every output asked for maps before the build.
    const lines = decodeMappings(linked.map.mappings)
    for (const key of ["display", "gap"]) {
      const at = linked.css.indexOf(`${key}:`)
      const segment = lines[0]!.find((found) => found[0] === at)!
      const keyAt = linked.main.indexOf(`${key}:`)
      expect(segment.slice(2)).toEqual([
        linked.main.slice(0, keyAt).split("\n").length - 1,
        keyAt - linked.main.lastIndexOf("\n", keyAt - 1) - 1,
      ])
    }
    const hidden = await built("hidden")
    expect(hidden.css).not.toContain("sourceMappingURL")
    expect(hidden.map).toEqual(linked.map)
    const inline = await built("inline")
    expect(inline.map).toBeUndefined()
    expect(readInlineMap(readMapComment(inline.css)!.url)).toEqual(linked.map)
    // An output `file`: the stylesheet is written in its folder.
    const root = app()
    const build = await rolldown({
      input: path.join(root, "src/main.ts"),
      cwd: root,
      logLevel: "silent",
      plugins: [kirana({ root })],
    })
    const { output } = await build.generate({
      file: "dist/out/main.js",
      sourcemap: true,
    })
    const single = output.find(
      (file) => file.fileName === "kirana.css.map"
    ) as OutputAsset
    expect(JSON.parse(String(single.source)).sources).toEqual([
      "../../src/main.ts",
    ])
    // Off: the stylesheet alone, as before.
    const off = await built(false)
    expect(off.map).toBeUndefined()
    expect(off.css).toBe(readMapComment(linked.css)!.text)
  })

  it("writes the stylesheet under a chosen name, which the import yields", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import href from "@kirana-style/core/stylesheet.css"\nexport { href }\n'
    )
    const output = await bundle(root, "styles/app.css")
    const js = output.find((file) => file.type === "chunk") as OutputChunk
    expect(js.code).toContain('"styles/app.css"')
    expect(output.some((file) => file.fileName === "styles/app.css")).toBe(true)
  })

  it("drops a recipe table whose every call resolved at build time", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      [
        'import { css, recipe } from "@kirana-style/core"',
        "const button = recipe({",
        '  base: css({ display: "flex" }),',
        '  variants: { tone: { solid: css({ color: "red" }), ghost: css({ color: "blue" }) } },',
        "})",
        'export const solid = button({ tone: "solid" })',
        "",
      ].join("\n")
    )
    const output = await bundle(root)
    const js = output.find((file) => file.type === "chunk") as OutputChunk
    const css = output.find(
      (file) => file.fileName === "kirana.css"
    ) as OutputAsset
    const ghost = /\.(k50_\w+)\{color:blue\}/.exec(String(css.source))?.[1]
    expect(ghost).toBeDefined()
    expect(js.code).toContain("k5P_")
    expect(js.code).not.toContain(ghost)
    expect(js.code).not.toContain("recipe")
    expect(js.code).not.toContain("runtime")
  })

  it("gives a production build dense names, the same in its chunks and its stylesheet (D-084)", async () => {
    const source = [
      'import "@kirana-style/core/stylesheet.css"',
      'import { css, cx, defineTheme, defineTokens, recipe, relation } from "@kirana-style/core"',
      // A relation's marker, a theme's class and a custom property's key take codes too.
      'const group = relation("group")',
      'const ink = defineTokens("ink", { main: "red" }, { variable: true })',
      'export const dark = defineTheme(ink, { main: "blue" })',
      'export const label = css({ opacity: { [group.within(":hover")]: 0.5 }, "--gap": "2px" })',
      "const box = css(group.anchor, {",
      '  display: "grid",',
      '  color: { base: "red", ":hover": "blue", "@media (width >= 48rem)": "green" },',
      '  padding: "1rem",',
      "})",
      "const tone = recipe({",
      '  base: css({ borderStyle: "solid" }),',
      '  variants: { tone: { a: css({ color: { ":hover": "red" } }), b: css({ color: "blue" }) } },',
      "})",
      "export const pick = (name: 'a' | 'b') => tone({ tone: name })",
      // A chunk of its own with no class names in it.
      'export const later = () => import("./plain.ts")',
      "export const merged = (wide: boolean) => cx(box, wide && css({ paddingTop: 0, color: { ':hover': null } }))",
      "",
    ].join("\n")
    const build = async (
      names: KiranaRolldownOptions["names"],
      sourcemap = true
    ) => {
      const root = app()
      writeFileSync(path.join(root, "src/main.ts"), source)
      writeFileSync(path.join(root, "src/plain.ts"), "export const plain = 1\n")
      const output = await bundle(root, undefined, names, sourcemap)
      const chunks = output.filter((file) => file.type === "chunk")
      expect(chunks).toHaveLength(2)
      const js = chunks.find((chunk) => chunk.isEntry) as OutputChunk
      const css = output.find(
        (file) => file.fileName === "kirana.css"
      ) as OutputAsset
      return { js, css: String(css.source) }
    }
    const hashed = await build("hashed")
    const dense = await build("dense")
    // Dense is what a production build writes unless told otherwise.
    const unset = await build(undefined)
    expect(unset.css).toBe(dense.css)
    expect(unset.js.code).toBe(dense.js.code)
    const hash =
      /\bk[0-9A-Za-z]+(?:-[0-9A-Za-z]{3})?-[0-9A-Za-z]{4}_|_[0-9A-Za-z]{4}\b/
    expect(hashed.css).toMatch(hash)
    expect(dense.css).not.toMatch(hash)
    expect(dense.js.code).not.toMatch(hash)
    expect(dense.css.length).toBeLessThan(hashed.css.length)
    // The same rules in the same order: only names changed.
    const rules = (css: string) =>
      css.replace(/\.k[^{,:]*/g, ".k").replace(/--kv[0-9A-Za-z]+/g, "--kv")
    expect(rules(dense.css)).toBe(rules(hashed.css))
    // Every atom a chunk names has its rule.
    const atoms = [
      ...dense.js.code.matchAll(
        /\bk[0-9A-Za-z]+(?:-[0-9A-Za-z]{1,3})*_[0-9A-Za-z]{1,2}\b/g
      ),
    ]
    expect(atoms.length).toBeGreaterThan(5)
    for (const [atom] of atoms) expect(dense.css).toContain("." + atom)
    const markers = (code: string) =>
      [...code.matchAll(/\bk[rt][0-9A-Za-z]{1,4}\b/g)].map(([name]) => name)
    expect(new Set(markers(dense.js.code))).toEqual(new Set(["kr0", "kt0"]))
    for (const name of markers(dense.js.code))
      expect(dense.css).toContain("." + name)
    expect(markers(hashed.js.code).every((name) => name.length === 6)).toBe(
      true
    )
    expect(atoms.some(([atom]) => /^k[0-9A-Za-z]{3}_/.test(atom))).toBe(true)
    expect(hashed.css).toMatch(/\.k[0-9A-Za-z]{5}_/)
    expect(dense.css).not.toMatch(
      /\.k(?:[rt][0-9A-Za-z]{4}|[0-9A-Za-z]{5}[-_])/
    )
    // The renaming is in the chunk's source map.
    expect(
      dense.js.map?.sources.some((file) => file?.endsWith("main.ts"))
    ).toBe(true)
    // A build that writes no maps gets the same names, and the renaming builds none.
    const renaming = vi.spyOn(Driver.prototype, "dense")
    const unmapped = await build("dense", false)
    // One call per chunk, each asking for no map.
    expect(renaming.mock.calls.map((call) => call[2])).toEqual([false, false])
    renaming.mockRestore()
    // Rolldown 1.3.3 hashes a chunk's map into its file name, so the lazy chunk's name differs.
    const chunkNames = (code: string) =>
      code.replace(/plain-[\w-]+\.js/g, "plain.js")
    expect(chunkNames(unmapped.js.code)).toBe(
      chunkNames(dense.js.code.replace(/\n\/\/# sourceMappingURL=.*$/, ""))
    )
    expect(unmapped.js.map).toBeNull()
  })

  it("writes the variable tokens the bundle uses, and runtime ones (D-086)", async () => {
    const tokens = [
      'import { defineTokens } from "@kirana-style/core"',
      'export const size = defineTokens("size", { read: "2px", unused: "4px" }, { variable: true })',
      'export const glow = defineTokens("glow", { soft: "1px" }, { runtime: true })',
      "",
    ].join("\n")
    const build = async (main: string) => {
      const root = app()
      // TypeScript without `verbatimModuleSyntax`, whose transform drops an import none of whose
      // bindings is read.
      writeFileSync(path.join(root, "tsconfig.json"), "{}\n")
      writeFileSync(path.join(root, "src/tokens.ts"), tokens)
      writeFileSync(path.join(root, "src/main.ts"), main)
      const output = await bundle(root)
      const js = output.find((file) => file.type === "chunk") as OutputChunk
      const css = String(
        (output.find((file) => file.fileName === "kirana.css") as OutputAsset)
          .source
      )
      return { js: js.code, css }
    }
    const declared = (css: string) =>
      [...css.matchAll(/(--kv[0-9A-Za-z]{1,4}):/g)].map(([, name]) => name)

    // Compiled code reads one token at build time; nothing reads the group at runtime.
    const compiled = await build(
      'import "@kirana-style/core/stylesheet.css"\nimport { css } from "@kirana-style/core"\nimport { size } from "./tokens.ts"\nexport const box = css({ gap: size.read })\n'
    )
    expect(compiled.css).toContain("gap:var(--kv")
    // `size.read`, which a rule reads, and the runtime `glow.soft`; not `size.unused`.
    expect(declared(compiled.css)).toHaveLength(2)

    // A plain module reads the group at runtime: the bundle keeps its tokens, and so does the CSS.
    const runtime = await build(
      'import "@kirana-style/core/stylesheet.css"\nimport { size } from "./tokens.ts"\ndocument.body.style.gap = size.unused\n'
    )
    const named = runtime.js.match(/--kv[0-9A-Za-z]{1,4}/g)
    expect(named).not.toBeNull()
    for (const name of named!) expect(declared(runtime.css)).toContain(name)
    expect(declared(runtime.css)).toHaveLength(3)
  })

  it("keeps a token another file of the bundle names, which follows its code (D-086, D-084)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/tokens.ts"),
      'import { defineTokens } from "@kirana-style/core"\nexport const size = defineTokens("size", { other: "6px" }, { variable: true })\n'
    )
    // The token's full name, from a build that keeps hashed names and reads it at runtime.
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport { size } from "./tokens.ts"\ndocument.body.style.gap = size.other\n'
    )
    const [variable] = (await bundle(root, undefined, "hashed"))
      .filter((file) => file.type === "chunk")
      .flatMap(
        (chunk) =>
          (chunk as OutputChunk).code.match(/--kv[0-9A-Za-z]{4}/g) ?? []
      )
    expect(variable).toBeDefined()
    // Now no chunk reads it, but files other plugins add to the bundle name it in full: one under a
    // name its plugin chose, one under a name of its content.
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport "./tokens.ts"\n'
    )
    const other = (files: object[]) => ({
      name: "other-stylesheets",
      renderStart(this: { emitFile: (file: object) => string }) {
        for (const file of files) this.emitFile({ type: "asset", ...file })
      },
    })
    const build = async (files: object[]) => {
      const built = await rolldown({
        input: path.join(root, "src/main.ts"),
        cwd: root,
        logLevel: "silent",
        plugins: [kirana({ root }), other(files)],
      })
      return (await built.generate({ dir: "dist" })).output
    }
    const output = await build([
      { fileName: "other.css", source: `.x{gap:var(${variable})}` },
      { name: "hashed.css", source: `.y{gap:var(${variable})}` },
      { name: "plain.css", source: ".z{gap:0}" },
      { name: "image.png", source: new Uint8Array([137, 80, 78, 71]) },
    ])
    const source = (name: string | RegExp) =>
      String(
        (
          output.find((file) =>
            typeof name === "string"
              ? file.fileName === name
              : name.test(file.fileName)
          ) as OutputAsset
        ).source
      )
    const css = source("kirana.css")
    const [, code] = /\.x\{gap:var\((--kv[0-9A-Za-z]{1,2})\)\}/.exec(
      source("other.css")
    )!
    expect(css).toContain(`${code}:6px`)
    expect(css).not.toContain(variable)
    // The one named by its content takes the name of what it now holds; the one naming no
    // definition is left as it was.
    const hashed = output.find((file) =>
      /^assets\/hashed-[\w-]{8}\.css$/.test(file.fileName)
    ) as OutputAsset
    expect(String(hashed.source)).toBe(`.y{gap:var(${code})}`)
    expect(
      output.filter((file) => file.fileName.includes("hashed"))
    ).toHaveLength(1)
    expect(source(/^assets\/plain-/)).toBe(".z{gap:0}")
    expect(
      output.some((file) => file.fileName.startsWith("assets/image-"))
    ).toBe(true)
    // Any other file named by its content cannot follow: the build says how to keep the name.
    await expect(
      build([{ name: "sizes.json", source: `["${variable}"]` }])
    ).rejects.toThrow(/sizes-[\w-]{8}\.json names definitions.*runtime: true/)
    // One under a name its plugin chose follows in place.
    const json = await build([
      { fileName: "sizes.json", source: `["${variable}"]` },
    ])
    expect(
      String(
        (json.find((file) => file.fileName === "sizes.json") as OutputAsset)
          .source
      )
    ).toMatch(/^\["--kv[0-9A-Za-z]{1,2}"\]$/)
  })

  it("has another file of the bundle follow a relation marker's code, as it does a token's (D-084)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport { css, relation } from "@kirana-style/core"\nconst group = relation("group")\nexport const anchor = css(group.anchor, { display: "grid" })\nexport const reader = css({ opacity: { [group.within()]: 0.5 } })\n'
    )
    const [marker] = (await bundle(root, undefined, "hashed"))
      .filter((file) => file.type === "chunk")
      .flatMap(
        (chunk) => (chunk as OutputChunk).code.match(/kr[0-9A-Za-z]{4}/g) ?? []
      )
    expect(marker).toBeDefined()
    // A page another plugin adds, written by hand with the marker's full name.
    const pages = (file: object) => ({
      name: "pages",
      renderStart(this: { emitFile: (file: object) => string }) {
        this.emitFile({ type: "asset", ...file })
      },
    })
    const build = async (file: object) => {
      const built = await rolldown({
        input: path.join(root, "src/main.ts"),
        cwd: root,
        logLevel: "silent",
        plugins: [kirana({ root }), pages(file)],
      })
      return (await built.generate({ dir: "dist" })).output
    }
    const page = `<div class="${marker}"><p></p></div>`
    const output = await build({ fileName: "page.html", source: page })
    const html = String(
      (output.find((file) => file.fileName === "page.html") as OutputAsset)
        .source
    )
    const css = String(
      (output.find((file) => file.fileName === "kirana.css") as OutputAsset)
        .source
    )
    expect(html).toBe('<div class="kr0"><p></p></div>')
    expect(css).toContain(".kr0 ")
    expect(css).not.toContain(marker)
    // Named by its content, it cannot follow: the build stops.
    await expect(build({ name: "page.html", source: page })).rejects.toThrow(
      /page-[\w-]{8}\.html names definitions/
    )
  })

  it("forgets a token a rebuild no longer names (D-086)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/tokens.ts"),
      'import { defineTokens } from "@kirana-style/core"\nexport const size = defineTokens("size", { other: "6px" }, { variable: true })\n'
    )
    // One plugin, built again as a watch build rebuilds it.
    const plugin = kirana({ root })
    const run = async (main: string) => {
      writeFileSync(path.join(root, "src/main.ts"), main)
      const built = await rolldown({
        input: path.join(root, "src/main.ts"),
        cwd: root,
        logLevel: "silent",
        plugins: [plugin],
      })
      const { output } = await built.generate({ dir: "dist" })
      return String(
        (output.find((file) => file.fileName === "kirana.css") as OutputAsset)
          .source
      )
    }
    const declared = (css: string) => css.match(/--kv[0-9A-Za-z]{1,4}:6px/g)
    const reads =
      'import "@kirana-style/core/stylesheet.css"\nimport { size } from "./tokens.ts"\ndocument.body.style.gap = size.other\n'
    expect(declared(await run(reads))).toHaveLength(1)
    // The edit drops the only read: the next stylesheet leaves the token out.
    expect(
      declared(
        await run(
          'import "@kirana-style/core/stylesheet.css"\nimport "./tokens.ts"\n'
        )
      )
    ).toBeNull()
  })

  it("fails a later build that reads a token the stylesheet left out (D-086)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/tokens.ts"),
      'import { defineTokens } from "@kirana-style/core"\nexport const size = defineTokens("size", { unused: "4px" }, { variable: true })\n'
    )
    writeFileSync(
      path.join(root, "src/main.ts"),
      // Compiled, but nothing reads it at runtime: the bundler drops its token object.
      'import "@kirana-style/core/stylesheet.css"\nimport "./tokens.ts"\n'
    )
    writeFileSync(
      path.join(root, "src/server.ts"),
      'import { size } from "./tokens.ts"\nexport const render = () => `<p style="gap:${size.unused}"></p>`\n'
    )
    // One plugin for both builds, as Vite shares it between the client and the server.
    const plugin = kirana({ root })
    const run = async (input: string) => {
      const built = await rolldown({
        input: path.join(root, input),
        cwd: root,
        logLevel: "silent",
        plugins: [plugin],
      })
      return built.generate({ dir: "dist" })
    }
    const client = await run("src/main.ts")
    const css = String(
      (
        client.output.find(
          (file) => file.fileName === "kirana.css"
        ) as OutputAsset
      ).source
    )
    expect(css).not.toMatch(/--kv[0-9A-Za-z]{4}:4px/)
    await expect(run("src/server.ts")).rejects.toThrow(
      /size\.unused \(--kv[0-9A-Za-z]{4}\).*runtime: true/
    )
  })

  it("writes the keyframes the bundle uses, not a library's other animations (D-094)", async () => {
    const motion = [
      'import { defineTokens, keyframes } from "@kirana-style/core"',
      'export const space = defineTokens("space", { 1: "4px" })',
      "export const fade = keyframes({ to: { opacity: 0 } })",
      'export const spin = keyframes({ to: { rotate: "1turn" } })',
      "",
    ].join("\n")
    const build = async (main: string) => {
      const root = app()
      writeFileSync(path.join(root, "src/motion.ts"), motion)
      writeFileSync(path.join(root, "src/main.ts"), main)
      const output = await bundle(root)
      return String(
        (output.find((file) => file.fileName === "kirana.css") as OutputAsset)
          .source
      )
    }
    const declared = (css: string) =>
      css.match(/@keyframes kf[0-9A-Za-z]{1,4}/g) ?? []

    // A scale from the module, and none of its animations: no keyframes ship.
    const scaleOnly = await build(
      'import "@kirana-style/core/stylesheet.css"\nimport { css } from "@kirana-style/core"\nimport { space } from "./motion.ts"\nexport const box = css({ gap: space[1] })\n'
    )
    expect(declared(scaleOnly)).toHaveLength(0)

    // A rule reads one, and code names the other at runtime: both ship.
    const used = await build(
      'import "@kirana-style/core/stylesheet.css"\nimport { css } from "@kirana-style/core"\nimport { fade, spin } from "./motion.ts"\nexport const box = css({ animationName: fade })\ndocument.body.style.animationName = spin\n'
    )
    expect(declared(used)).toHaveLength(2)
  })

  it("fails a later build that names keyframes the stylesheet left out (D-094)", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/motion.ts"),
      'import { keyframes } from "@kirana-style/core"\nexport const spin = keyframes({ to: { rotate: "1turn" } })\n'
    )
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import "@kirana-style/core/stylesheet.css"\nimport "./motion.ts"\n'
    )
    writeFileSync(
      path.join(root, "src/server.ts"),
      'import { spin } from "./motion.ts"\nexport const render = () => `<p style="animation-name:${spin}"></p>`\n'
    )
    const plugin = kirana({ root })
    const run = async (input: string) => {
      const built = await rolldown({
        input: path.join(root, input),
        cwd: root,
        logLevel: "silent",
        plugins: [plugin],
      })
      return built.generate({ dir: "dist" })
    }
    const client = await run("src/main.ts")
    const css = String(
      (
        client.output.find(
          (file) => file.fileName === "kirana.css"
        ) as OutputAsset
      ).source
    )
    expect(css).not.toContain("@keyframes")
    await expect(run("src/server.ts")).rejects.toThrow(
      /names keyframes the stylesheet left out: kf[0-9A-Za-z]{4}.*animationName/
    )
  })

  it("keeps hashed names for a class map unless dense ones are asked for", async () => {
    const root = app()
    const build = await rolldown({
      input: path.join(root, "src/main.ts"),
      cwd: root,
      logLevel: "silent",
      plugins: [
        kirana({
          root,
          config: {
            classes: { modules: ["src/tokens.ts"], out: "classes.json" },
          },
        }),
      ],
    })
    const output = (await build.generate({ dir: "dist" })).output
    const css = output.find(
      (file) => file.fileName === "kirana.css"
    ) as OutputAsset
    // A hashed name keeps its 4-character value segment.
    expect(String(css.source)).toMatch(/\.k[0-9A-Za-z]+_[0-9A-Za-z]{4}\{/)
  })

  it("refuses dense names with a class map", async () => {
    const root = app()
    const build = rolldown({
      input: path.join(root, "src/main.ts"),
      cwd: root,
      logLevel: "silent",
      plugins: [
        kirana({
          root,
          names: "dense",
          config: {
            classes: { modules: ["src/tokens.ts"], out: "classes.json" },
          },
        }),
      ],
    })
    await expect(
      build.then((built) => built.generate({ dir: "dist" }))
    ).rejects.toThrow("cannot be used with a class map")
  })

  it("fails the build on error diagnostics", async () => {
    const root = app()
    writeFileSync(
      path.join(root, "src/main.ts"),
      'import { css } from "@kirana-style/core"\nexport const bad = css({ colour: "red" })\n'
    )
    await expect(bundle(root)).rejects.toThrow("unknown-property")
  })

  it("compiles every module with a new Driver once kirana.config.* changes in watch mode", async () => {
    const root = app()
    const config = path.join(root, "kirana.config.json")
    writeFileSync(config, "{}")
    const watcher = watch({
      input: path.join(root, "src/main.ts"),
      cwd: root,
      logLevel: "silent",
      plugins: [kirana({ root })],
      output: { dir: path.join(root, "dist") },
      watch: { buildDelay: 50 },
    })
    let ended = () => {}
    watcher.on("event", (event) => {
      if (event.code === "BUNDLE_END") void event.result.close()
      if (event.code === "END") ended()
    })
    const built = () => new Promise<void>((resolve) => (ended = resolve))
    const read = (file: string) =>
      readFileSync(path.join(root, "dist", file), "utf8")
    try {
      await built()
      expect(read("kirana.css")).toMatch(/\.k5P_/)
      const rebuilt = built()
      writeFileSync(config, '{ "names": { "prefix": "ds" } }')
      const later = new Date(Date.now() + 5000)
      utimesSync(config, later, later)
      await rebuilt
      expect(read("kirana.css")).toMatch(/\.ds5P_/)
      expect(read("kirana.css")).not.toMatch(/\.k5P_/)
      expect(read("main.js")).toContain("ds5P_")
    } finally {
      await watcher.close()
    }
  }, 20_000)

  it("forwards watch changes to the Driver and defaults the root", async () => {
    const { plugin, session, state } = createKirana()
    expect(state.root).toBe(process.cwd())
    const driver = await session()
    const invalidate = driver.invalidate.bind(driver)
    const seen: string[] = []
    driver.invalidate = (file) => (seen.push(file), invalidate(file))
    await plugin.watchChange("/project/src/tokens.ts")
    expect(seen).toEqual(["/project/src/tokens.ts"])
  })
})

describe("components and the stylesheet asset, hook by hook", () => {
  type Hook = (this: unknown, ...args: unknown[]) => Promise<unknown>
  const context = {
    addWatchFile: () => {},
    warn: () => {},
    error: (message: string) => {
      throw new Error(message)
    },
    emitFile: () => "",
  }

  it("registers the files a module read only when something watches them", async () => {
    const root = app()
    const main = path.join(root, "src/main.ts")
    const code = readFileSync(main, "utf8")
    const watched = async (
      development: boolean,
      meta: { watchMode?: boolean } | undefined
    ) => {
      const { plugin } = createKirana(
        { root },
        { development: () => development }
      )
      const files: string[] = []
      const transform = plugin.transform as unknown as {
        handler: (this: unknown, code: string, id: string) => Promise<unknown>
      }
      await transform.handler.call(
        { ...context, meta, addWatchFile: (file: string) => files.push(file) },
        code,
        main
      )
      return files.map((file) => path.basename(file))
    }
    // A one-off build: nothing will watch them.
    expect(await watched(false, { watchMode: false })).toEqual([])
    // A watch build, a dev server, and a host that does not say: the token module is watched.
    expect(await watched(false, { watchMode: true })).toEqual(["tokens.ts"])
    expect(await watched(true, { watchMode: false })).toEqual(["tokens.ts"])
    expect(await watched(false, undefined)).toEqual(["tokens.ts"])
  })

  it("leaves chunks alone while a dev server runs", async () => {
    const { plugin } = createKirana(
      { root: app() },
      { development: () => true }
    )
    expect(
      await (plugin.renderChunk as Hook).call(context, "x", {
        fileName: "a.js",
      })
    ).toBeNull()
  })

  it("compiles each module once a session, in a build, a watch build and a dev server", async () => {
    for (const development of [false, true]) {
      const { plugin, session } = createKirana(
        { root: app() },
        { development: () => development }
      )
      const driver = await session()
      let reused = 0
      driver.reuseTransforms = () => {
        reused++
      }
      await (plugin.buildStart as Hook).call(context)
      expect(reused).toBe(1)
    }
  })

  it("gives the engine's freed memory back when a build ends, and when a dev server stops (D-123)", async () => {
    for (const development of [false, true]) {
      const { plugin, session } = createKirana(
        { root: app() },
        { development: () => development }
      )
      const driver = await session()
      let released = 0
      driver.releaseMemory = () => {
        released++
      }
      await (plugin.buildEnd as Hook).call(context)
      expect(released).toBe(1)
    }
  })

  it("compiles a component as it is read", async () => {
    const root = app()
    const changed: string[] = []
    const { plugin } = createKirana(
      { root, driver: { importModule: (url) => import(url) } },
      { cssChanged: () => changed.push("css") }
    )
    const load = (plugin.load.handler as Hook).bind(context)
    const card = path.join(root, "src/Card.svelte")
    writeFileSync(
      card,
      '<script>\nimport { css } from "@kirana-style/core"\nimport { space } from "./tokens.ts"\nconst card = css({ display: "grid", gap: space[4] })\n</script>\n<p sx={card}>t</p>\n'
    )
    const compiled = (await load(card)) as { code: string; map: string }
    expect(compiled.code).toContain("__kirana_attrs([card]")
    expect(compiled.map).toContain("Card.svelte")
    expect(changed).toEqual(["css"])
    const plain = path.join(root, "src/Plain.svelte")
    writeFileSync(plain, "<p>t</p>\n")
    expect(await load(plain)).toBeNull()
    expect(await load("/app/node_modules/lib/Card.vue")).toBeNull()
    const transform = (plugin.transform.handler as Hook).bind(context)
    expect(
      await transform(
        'import { css } from "@kirana-style/core"',
        "/app/node_modules/lib/a.js"
      )
    ).toBeNull()
    expect(changed).toEqual(["css"])
    // A one-off build watches nothing; a watch build, the component and the files it read.
    const watchedBy = async (meta: { watchMode: boolean }) => {
      const files: string[] = []
      await (plugin.load.handler as Hook).call(
        {
          ...context,
          meta,
          addWatchFile: (file: string) => files.push(path.basename(file)),
        },
        card
      )
      return files
    }
    expect(await watchedBy({ watchMode: false })).toEqual([])
    expect(await watchedBy({ watchMode: true })).toEqual([
      "Card.svelte",
      "tokens.ts",
    ])
  })

  it("builds a source map only for a module whose build writes one (and always on a dev server)", async () => {
    const asked = vi.spyOn(Driver.prototype, "transformAsync")
    const dev = vi.spyOn(Driver.prototype, "transform")
    const component = vi.spyOn(Driver.prototype, "transformComponent")
    const source =
      'import { css } from "@kirana-style/core"\nexport const a = css({ color: "red" })\n'
    const card =
      '<script>\nimport { css } from "@kirana-style/core"\nconst card = css({ color: "red" })\n</script>\n<p sx={card}>t</p>\n'
    const compiled = async (host: object) => {
      const root = app()
      writeFileSync(path.join(root, "src/Card.svelte"), card)
      const { plugin } = createKirana(
        { root, driver: { importModule: (url) => import(url) } },
        host
      )
      const transform = (plugin.transform.handler as Hook).bind(context)
      const load = (plugin.load.handler as Hook).bind(context)
      return {
        module: (await transform(source, path.join(root, "src/a.ts"))) as {
          map?: string
        },
        component: (await load(path.join(root, "src/Card.svelte"))) as {
          map?: string
        },
      }
    }
    for (const [host, expected] of [
      [{}, true],
      [{ sourcemaps: () => false }, false],
      [{ sourcemaps: () => true }, true],
    ] as const) {
      const result = await compiled(host)
      expect(asked.mock.lastCall![2]).toEqual({ map: expected })
      expect(component.mock.lastCall![2]).toEqual({ map: expected })
      expect(Boolean(result.module.map)).toBe(expected)
      expect(Boolean(result.component.map)).toBe(expected)
    }
    await compiled({ development: () => true, sourcemaps: () => false })
    // The module's, then the component's block, which is compiled without one either way.
    expect(dev.mock.calls.slice(-2).map((call) => call[2])).toEqual([
      { map: true },
      { map: false },
    ])
    expect(component.mock.lastCall![2]).toEqual({ map: true })
    asked.mockRestore()
    dev.mockRestore()
    component.mockRestore()
  })

  it("writes the tokens every environment names, and starts one's again when it rebuilds (D-086)", async () => {
    const root = app()
    const tokens = path.join(root, "src/tokens.ts")
    const source =
      'import { defineTokens } from "@kirana-style/core"\nexport const size = defineTokens("size", { other: "6px" }, { variable: true })\n'
    writeFileSync(tokens, source)
    const { plugin } = createKirana({ root })
    const emitted: string[] = []
    const inside = (name: string) => ({
      ...context,
      environment: { name },
      emitFile: (file: { source: string }) => emitted.push(file.source),
    })
    const [client, ssr] = [inside("client"), inside("ssr")]
    const compiled = (await (plugin.transform.handler as Hook).call(
      client,
      source,
      tokens
    )) as { code: string }
    const [variable] = compiled.code.match(/--kv[0-9A-Za-z]{4}/)!
    const stylesheet = async () => {
      await (plugin.generateBundle.handler as Hook).call(client, {}, {})
      return emitted.at(-1)
    }
    // The server's bundle names the token, by the code it now has (D-084); the client's
    // stylesheet, written after it, keeps it under that code.
    await (plugin.buildStart as Hook).call(ssr)
    const chunk = (await (plugin.renderChunk as Hook).call(
      ssr,
      `gap("${variable}")`,
      { fileName: "server.js" },
      {}
    )) as { code: string }
    const [, code] = /^gap\("(--kv[0-9A-Za-z]{1,2})"\)$/.exec(chunk.code)!
    await (plugin.buildStart as Hook).call(client)
    expect(await stylesheet()).toContain(`${code}:6px`)
    // The server builds again and names it no more.
    await (plugin.buildStart as Hook).call(ssr)
    expect(await stylesheet()).not.toContain(":6px")
  })

  it("gives definitions their codes before any chunk is renamed, the same in every environment (D-084)", async () => {
    const root = app()
    const motion = path.join(root, "src/motion.ts")
    const source = [
      'import { counterStyle, css, defineTokens, keyframes } from "@kirana-style/core"',
      'export const size = defineTokens("size", { read: "2px", held: "3px" }, { variable: true })',
      'export const glow = defineTokens("glow", { soft: "5px" }, { runtime: true })',
      "export const fade = keyframes({ to: { opacity: 0 } })",
      'export const ticks = counterStyle({ system: "cyclic", symbols: \'"*"\', suffix: \'" "\' })',
      "export const box = css({ gap: size.read, marginTop: size.read, paddingTop: size.held, animationName: fade, listStyleType: ticks })",
      "",
    ].join("\n")
    writeFileSync(motion, source)
    const { plugin } = createKirana({ root })
    const emitted: string[] = []
    const inside = (name: string) => ({
      ...context,
      environment: { name },
      emitFile: (file: { source: string }) => emitted.push(file.source),
    })
    const [client, ssr] = [inside("client"), inside("ssr")]
    await (plugin.buildStart as Hook).call(client)
    const compiled = (await (plugin.transform.handler as Hook).call(
      client,
      source,
      motion
    )) as { code: string }
    const [read, held, soft] = [
      ...new Set(compiled.code.match(/--kv[0-9A-Za-z]{4}/g)),
    ].sort((a, b) => compiled.code.indexOf(a) - compiled.code.indexOf(b))
    // A chunk rendered before the stylesheet is finished already names the definitions by their
    // codes, the token code outside the build reads in full.
    const chunk = (await (plugin.renderChunk as Hook).call(
      client,
      compiled.code,
      { fileName: "motion.js" },
      {}
    )) as { code: string }
    for (const name of [
      '"var(--kv0)"',
      '"var(--kv1)"',
      `"var(${soft})"`,
      '"kf0"',
      '"kc0"',
    ])
      expect(chunk.code).toContain(name)
    await (plugin.generateBundle.handler as Hook).call(client, {}, {})
    const css = emitted.at(-1)!
    for (const text of [
      "gap:var(--kv0)",
      "--kv0:2px",
      "padding-top:var(--kv1)",
      "--kv1:3px",
      `${soft}:5px`,
      "animation-name:kf0",
      "list-style-type:kc0",
    ])
      expect(css).toContain(text)
    expect(css).not.toContain(read!)
    expect(css).not.toContain(held!)
    expect(css).toMatch(/@keyframes kf0\{/)
    expect(css).toMatch(/@counter-style kc0\{/)
    // A chunk another environment writes later names them by the same codes, with or without a
    // source map.
    for (const sourcemap of [false, true]) {
      const late = (await (plugin.renderChunk as Hook).call(
        ssr,
        `gap("${read}", "${held}", "${soft}")`,
        { fileName: "late.js" },
        { sourcemap }
      )) as { code: string }
      expect(late.code).toBe(`gap("--kv0", "--kv1", "${soft}")`)
    }
  })

  it("fills the stylesheet in place when something else renames it", async () => {
    const { plugin, filled } = createKirana(
      { root: app() },
      { bundlesCss: true, renames: false }
    )
    const assets: Record<
      string,
      { type: string; fileName: string; source?: string }
    > = {
      "index.abcdefgh.css": {
        type: "asset",
        fileName: "_astro/index.abcdefgh.css",
        source: '.kirana-placeholder{--kirana:"stylesheet"}',
      },
    }
    await (plugin.generateBundle.handler as Hook).call(context, {}, assets)
    expect(assets["index.abcdefgh.css"]!.source).toContain("@layer kirana")
    expect([...filled]).toEqual(["_astro/index.abcdefgh.css"])
  })

  it("fills the stylesheet in place with its map when something else renames it", async () => {
    const root = app()
    const { plugin, filled } = createKirana(
      { root },
      { bundlesCss: true, renames: false }
    )
    const emitted: { fileName: string; source: string }[] = []
    const assets: Record<
      string,
      { type: string; fileName: string; source?: string }
    > = {
      "index.abcdefgh.css": {
        type: "asset",
        fileName: "_astro/index.abcdefgh.css",
        source: '.kirana-placeholder{--kirana:"stylesheet"}',
      },
    }
    await (plugin.generateBundle.handler as Hook).call(
      {
        ...context,
        emitFile: (file: { fileName: string; source: string }) =>
          emitted.push(file),
      },
      // Neither `dir` nor `file`: the stylesheet is in the working directory.
      { sourcemap: true },
      assets
    )
    expect(assets["index.abcdefgh.css"]!.source).toMatch(
      /@layer kirana[^]*\/\*# sourceMappingURL=index\.abcdefgh\.css\.map \*\/\n$/
    )
    expect([...filled]).toEqual(["_astro/index.abcdefgh.css"])
    expect(emitted.map((file) => file.fileName)).toEqual([
      "_astro/index.abcdefgh.css.map",
    ])
    expect(JSON.parse(emitted[0]!.source).file).toBe("index.abcdefgh.css")
  })

  it("adds the stylesheet's hash to the hash of a chunk that holds its module", async () => {
    const hashed = async (
      wide: string,
      names: KiranaRolldownOptions["names"],
      host: Parameters<typeof createKirana>[1] = { bundlesCss: true }
    ) => {
      const root = app()
      const main = path.join(root, "src/main.ts")
      const source = readFileSync(main, "utf8")
      writeFileSync(
        path.join(root, "src/tokens.ts"),
        `import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { 4: "${wide}" }, { variable: true })\n`
      )
      const { plugin } = createKirana({ root, names }, host)
      const holds = { moduleIds: [main, `${stylesheetPath(root)}?url`] }
      // No chunk is rendered yet, as on a dev server, which renders none.
      expect(plugin.augmentChunkHash.call(context, holds)).toBeUndefined()
      await (plugin.buildStart as Hook).call(context)
      const compiled = (await (plugin.transform.handler as Hook).call(
        context,
        source,
        main
      )) as { code: string }
      await (plugin.renderChunk as Hook).call(
        context,
        compiled.code,
        { fileName: "main.js" },
        {}
      )
      // A chunk without the stylesheet's module is named by its own code alone.
      expect(
        plugin.augmentChunkHash.call(context, { moduleIds: [main] })
      ).toBeUndefined()
      return plugin.augmentChunkHash.call(context, holds)
    }
    for (const names of ["dense", "hashed"] as const) {
      const narrow = await hashed("1rem", names)
      expect(narrow).toMatch(/^[\w-]{8}$/)
      // The same stylesheet, the same hash; another value of one token, another.
      expect(await hashed("1rem", names)).toBe(narrow)
      expect(await hashed("2rem", names)).not.toBe(narrow)
    }
    expect(await hashed("1rem", "dense")).not.toBe(
      await hashed("1rem", "hashed")
    )
    // Rolldown alone writes the stylesheet under a name the project chose: nothing to follow.
    expect(await hashed("1rem", "dense", {})).toBeUndefined()
  })

  it("renames the filled stylesheet everywhere it is named", async () => {
    const { plugin } = createKirana({ root: app() }, { bundlesCss: true })
    const emitted: { fileName: string }[] = []
    const other = new Set(["other.css"])
    const imported = new Set(["assets/index-AbC12345.css"])
    const assets: Record<string, Record<string, unknown>> = {
      css: {
        type: "asset",
        fileName: "assets/index-AbC12345.css",
        source: '.kirana-placeholder{--kirana:"stylesheet"}',
      },
      manifest: {
        type: "asset",
        fileName: "manifest.json",
        source: '["index-AbC12345.css"]',
      },
      binary: { type: "asset", fileName: "a.png", source: new Uint8Array([1]) },
      main: {
        type: "chunk",
        code: "",
        viteMetadata: { importedCss: imported },
      },
      side: { type: "chunk", code: "", viteMetadata: { importedCss: other } },
      bare: { type: "chunk", code: "" },
    }
    await (plugin.generateBundle.handler as Hook).call(
      {
        ...context,
        emitFile: (file: { fileName: string }) => emitted.push(file),
      },
      {},
      assets
    )
    const name = emitted[0]!.fileName
    expect(name).toMatch(/^assets\/index-[\w-]{8}\.css$/)
    expect(assets.manifest!.source).toBe(`["${path.posix.basename(name)}"]`)
    expect([...imported]).toEqual([name])
    expect([...other]).toEqual(["other.css"])
  })
})
