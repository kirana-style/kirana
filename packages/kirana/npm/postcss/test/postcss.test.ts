import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import postcss from "postcss"
import { Driver } from "@kirana-style/compiler"
import { decodeMappings } from "@kirana-style/compiler/host"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import kirana, { Project, WATCHED, projectFor, sources } from "../src/index.ts"

const created: string[] = []
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

/** A project inside the workspace (so `@kirana-style/core` resolves), with `files` written into it. */
function project(files: Record<string, string>): string {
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

const CARD = `import { css } from "@kirana-style/core"
export const card = css({ color: "rgb(1, 2, 3)" })
export const Card = () => <p sx={card} />
`

async function run(root: string, css: string, options = {}) {
  return postcss([kirana({ root, ...options })]).process(css, {
    from: path.join(root, "app/globals.css"),
  })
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

describe("KRN-INT-010 PostCSS", () => {
  it("writes the project's stylesheet at the directive and asks to be run again on a change", async () => {
    const root = project({ "app/card.tsx": CARD, "kirana.config.json": "{}" })
    const result = await run(root, "body { margin: 0 }\n@kirana;\n")
    expect(result.css).toContain("body { margin: 0 }")
    expect(result.css).toContain("color: rgb(1, 2, 3)")
    expect(result.css).not.toContain("@kirana;")
    expect(result.messages).toContainEqual(
      expect.objectContaining({
        type: "dir-dependency",
        dir: root,
        glob: WATCHED,
      })
    )
    expect(result.messages).toContainEqual(
      expect.objectContaining({
        type: "dependency",
        file: path.join(root, "kirana.config.json"),
      })
    )
  })

  it("fills the stylesheet's own placeholder, and leaves other stylesheets alone", async () => {
    const root = project({ "card.tsx": CARD })
    const filled = await run(root, '.kirana-placeholder{--kirana:"stylesheet"}')
    expect(filled.css).toContain("color: rgb(1, 2, 3)")
    // Without a configuration file there is nothing else to watch.
    expect(
      filled.messages.filter((message) => message.type === "dependency")
    ).toEqual([])
    const other = await run(root, "a { color: red }")
    expect(other.css).toBe("a { color: red }")
    expect(other.messages).toEqual([])
  })

  it("compiles what changed since the last run, and forgets what was deleted", async () => {
    const root = project({ "card.tsx": CARD })
    // Off PostCSS's thread, every changed file at once.
    const compiled = offThread()
    const first = await run(root, "@kirana;")
    expect(first.css).toContain("rgb(1, 2, 3)")
    // An edit (with a new modification time) reaches the next run; untouched files are not read again.
    const file = path.join(root, "card.tsx")
    writeFileSync(file, CARD.replace("rgb(1, 2, 3)", "rgb(4, 5, 6)"))
    utimesSync(file, new Date(), new Date(Date.now() + 5000))
    const second = await run(root, "@kirana;")
    expect(second.css).toContain("rgb(4, 5, 6)")
    expect(second.css).not.toContain("rgb(1, 2, 3)")
    rmSync(file)
    const third = await run(root, "@kirana;")
    expect(third.css).not.toContain("rgb(4, 5, 6)")
    compiled()
  })

  it("carries the stylesheet's map into the one PostCSS writes when the host asks (KRN-OUT-012)", async () => {
    const root = project({ "src/card.tsx": CARD })
    const from = path.join(root, "app/globals.css")
    const input = ".before {\n  color: red;\n}\n@kirana;\n"
    // Compiled once without a map, as a dev server's first run may be.
    await run(root, "@kirana;")
    const result = await postcss([kirana({ root })]).process(input, {
      from,
      to: path.join(root, "dist/globals.css"),
      map: { inline: false, annotation: false },
    })
    const map = result.map.toJSON()
    // Named from the map's folder, each resolving to its file.
    const files = map.sources.map((name) => path.resolve(root, "dist", name))
    const card = files.indexOf(path.join(root, "src/card.tsx"))
    expect(card).toBeGreaterThan(-1)
    expect(map.sources[0]).toBe("../app/globals.css")
    expect(map.sourcesContent![card]).toBe(CARD)
    const lines = decodeMappings(map.mappings)
    const place = (text: string, at: number) => [
      text.slice(0, at).split("\n").length - 1,
      at - text.lastIndexOf("\n", at - 1) - 1,
    ]
    // The rule maps to the `color` key, recorded though the project compiled before the map was
    // asked for; the host's own rule to its file.
    const [line, column] = place(result.css, result.css.indexOf("color: rgb"))
    const segment = lines[line!]!.filter((found) => found[0]! <= column!).at(
      -1
    )!
    expect(segment.slice(1, 4)).toEqual([
      card,
      ...place(CARD, CARD.indexOf("color")),
    ])
    expect(lines[0]![0]!.slice(1, 4)).toEqual([0, 0, 0])
    // Without the host's `map`, the stylesheet as before, and no map.
    const plain = await run(root, input)
    expect(plain.css).toBe(result.css)
    expect(plain.map).toBeUndefined()
  })

  it("minifies in production or when asked", async () => {
    const root = project({ "card.tsx": CARD })
    const asked = await run(root, "@kirana;", { minify: true })
    expect(asked.css).toContain("color:rgb(1,2,3)")
    const environment = process.env.NODE_ENV
    process.env.NODE_ENV = "production"
    try {
      const production = await postcss([kirana({ root })]).process("@kirana;", {
        from: undefined,
      })
      expect(production.css).toContain("color:rgb(1,2,3)")
    } finally {
      process.env.NODE_ENV = environment
    }
  })

  it("keeps the engine's escape of a style end tag through its own parse (KRN-OUT-011)", async () => {
    const root = project({
      "note.tsx": `import { css } from "@kirana-style/core"\nexport const note = css({ content: '"</style><b>"', backgroundImage: "url(a</STYLE>.png)" })\n`,
    })
    for (const minify of [false, true]) {
      const { css } = await run(root, "@kirana;", { minify })
      expect(css).toContain('"<\\/style><b>"')
      expect(css).toContain("url(a<\\/STYLE>.png)")
      expect(css.toLowerCase()).not.toContain("</style")
    }
  })

  it("warns on the project's warnings and fails on its errors", async () => {
    const anchored = project({
      "a.tsx": `import { relation } from "@kirana-style/core"\nconst card = relation("card")\nexport const A = () => <div sx={card.anchor} />\n`,
    })
    const warned = await run(anchored, "@kirana;")
    expect(
      warned
        .warnings()
        .map((warning) => warning.text)
        .join("\n")
    ).toContain("anchored but never read")
    const unanchored = project({
      "b.tsx": `import { css, relation } from "@kirana-style/core"\nconst card = relation("card")\nexport const b = css({ color: { [card.within(":hover")]: "red" } })\nexport const B = () => <p sx={b} />\n`,
    })
    await expect(run(unanchored, "@kirana;")).rejects.toThrow(
      "its anchor is never applied"
    )
  })

  it("compiles the libraries a project compiles as its own", async () => {
    const root = project({
      "kirana.config.json": '{ "libraries": ["ui-kit"] }',
      "node_modules/ui-kit/package.json": '{"name":"ui-kit","type":"module"}',
      "node_modules/ui-kit/button.tsx": CARD.replace(
        "rgb(1, 2, 3)",
        "rgb(7, 8, 9)"
      ),
    })
    const result = await run(root, "@kirana;")
    expect(result.css).toContain("rgb(7, 8, 9)")
    expect(result.messages).toContainEqual(
      expect.objectContaining({
        type: "dir-dependency",
        dir: path.join(root, "node_modules/ui-kit"),
      })
    )
  })

  it("compiles Kirana's own preset when the project has it, and requires a listed library", () => {
    // Outside the repository, where neither resolves.
    const root = mkdtempSync(path.join(tmpdir(), "kirana-postcss-"))
    created.push(root)
    writeFileSync(path.join(root, "package.json"), "{}")
    const directories = (libraries: string[]) =>
      new Project(root).directories({ libraries } as never)
    expect(directories(["@kirana-style/preset-scales"])).toEqual([root])
    expect(() => directories(["ui-kit"])).toThrow(
      /"ui-kit" is in `libraries` but is not installed/
    )
  })

  it("compiles a listed library whose exports leave out its package.json", async () => {
    const root = project({
      "kirana.config.json": '{ "libraries": ["ui-kit"] }',
      "node_modules/ui-kit/package.json":
        '{"name":"ui-kit","type":"module","exports":{".":"./button.tsx"}}',
      "node_modules/ui-kit/button.tsx": CARD.replace(
        "rgb(1, 2, 3)",
        "rgb(7, 8, 9)"
      ),
    })
    expect((await run(root, "@kirana;")).css).toContain("rgb(7, 8, 9)")
  })

  it("opens a new Driver when the configuration changes, and after it failed to load", async () => {
    const root = project({
      "card.tsx": CARD,
      "kirana.config.json": "{ not json",
    })
    const config = path.join(root, "kirana.config.json")
    const edit = (text: string, seconds: number) => {
      writeFileSync(config, text)
      const later = new Date(Date.now() + seconds * 1000)
      utimesSync(config, later, later)
    }
    await expect(run(root, "@kirana;")).rejects.toThrow("kirana.config.json")
    edit("{}", 5)
    const first = await run(root, "@kirana;")
    expect(first.css).toMatch(/\.k[\w-]+ \{/)
    edit('{ "names": { "prefix": "ds" } }', 10)
    const second = await run(root, "@kirana;")
    expect(second.css).toMatch(/\.ds[\w-]+ \{/)
    expect(second.css).not.toMatch(/\.k[\w-]+ \{/)
    expect(second.css).toContain("rgb(1, 2, 3)")
  })

  it("finds sources without installed packages, build output, hidden folders or declarations", () => {
    const root = project({
      "src/a.ts": "",
      "src/b.d.ts": "",
      "src/c.css": "",
      "dist/d.js": "",
      ".next/e.js": "",
      "node_modules/f/g.js": "",
    })
    expect(sources(root).map((file) => path.relative(root, file))).toEqual([
      path.join("src", "a.ts"),
    ])
  })

  it("opens one project per root, at the working directory by default", async () => {
    const root = project({ "card.tsx": CARD })
    expect(projectFor(root)).toBe(projectFor(root))
    expect(new Project(root).root).toBe(root)
    // Workers (the coverage run) cannot chdir, so the working directory is stubbed.
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(root)
    try {
      const result = await postcss([kirana()]).process("@kirana;", {
        from: undefined,
      })
      expect(result.css).toContain("rgb(1, 2, 3)")
    } finally {
      cwd.mockRestore()
    }
  })
})
