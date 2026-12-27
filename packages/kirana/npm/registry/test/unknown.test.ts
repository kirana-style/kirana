import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { hashOf, main } from "../src/index.ts"
import { read } from "../src/read.ts"
import { ITEM_SCHEMA } from "../src/schema.ts"
import type { Settings } from "../src/settings.ts"
import { readable, validate } from "../src/validate.ts"
import { version } from "../src/version.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-unknown-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const own = await version()

const file = (where: string, content = "export const a = 1\n") => ({
  path: where,
  type: "lib",
  content,
  hash: hashOf(content),
})
const util = (name: string, more: object = {}) => ({
  name,
  type: "lib",
  version: "1.0.0",
  files: [file(`${name}.ts`)],
  ...more,
})

/** A project whose registry `@acme` holds these documents, and where one of them is. */
function project(documents: Record<string, unknown>) {
  const cwd = mkdtempSync(path.join(root, "project-"))
  const write = (name: string, value: unknown) =>
    writeFileSync(path.join(cwd, name), JSON.stringify(value))
  write("package.json", {})
  write("tsconfig.json", { compilerOptions: { paths: { "@/*": ["./src/*"] } } })
  write("kirana.config.json", {
    ui: { registries: { "@acme": "{name}.json" } },
  })
  for (const [name, document] of Object.entries(documents))
    write(`${name}.json`, document)
  const settings: Settings = {
    root: cwd,
    registries: new Map([
      ["@acme", { namespace: "@acme", template: "{name}.json", headers: {} }],
    ]),
    aliases: {},
    iconLibrary: "lucide",
    design: {},
  }
  const urlOf = (name: string) =>
    pathToFileURL(path.join(cwd, `${name}.json`)).href
  const ui = async (...argv: string[]) => {
    let text = ""
    const code = await main(argv, cwd, (chunk) => void (text += chunk), {
      run: () => 0,
    })
    return { code, text }
  }
  return { cwd, settings, urlOf, ui }
}

describe("KRN-DX-037 a document without the fields a release does not know", () => {
  it("keeps the rest, the document given as it was, and what is wrong with it", () => {
    const document = util("a", {
      "new/field~1": true,
      version: "1",
      setup: { palette: { seed: "red" }, stylesheets: [] },
      frameworks: { qwik: {}, react: { base: { files: [file("a.tsx")] } } },
    })
    const before = structuredClone(document)
    const {
      document: taken,
      unknown,
      problems,
    } = readable(document, ITEM_SCHEMA)
    expect(document).toEqual(before)
    expect([...unknown].sort()).toEqual([
      "/frameworks/qwik",
      "/new~1field~01",
      "/setup/palette",
    ])
    expect(problems.map(({ pointer }) => pointer)).toEqual(["/version"])
    expect(taken).toEqual({
      ...util("a"),
      version: "1",
      setup: { stylesheets: [] },
      frameworks: { react: { base: { files: [file("a.tsx")] } } },
    })
    // Nothing unknown: the document itself.
    const known = util("a")
    expect(readable(known, ITEM_SCHEMA).document).toBe(known)
  })

  it("still refuses a file's field, a name a map's pattern refuses, and a new kind of value", () => {
    for (const [document, pointer] of [
      [
        util("a", { files: [{ ...file("a.ts"), mode: "755" }] }),
        "/files/0/mode",
      ],
      [
        util("a", {
          frameworks: {
            react: { base: { files: [{ ...file("a.tsx"), when: "x" }] } },
          },
        }),
        "/frameworks/react/base/files/0/when",
      ],
      [
        util("a", { frameworks: { react: { "A Base": { files: [] } } } }),
        "/frameworks/react/A Base",
      ],
      [util("a", { files: { "a.ts": "" } }), "/files"],
    ] as const) {
      const { unknown, problems } = readable(document, ITEM_SCHEMA)
      expect(unknown).toEqual([])
      expect(problems.map((problem) => problem.pointer)).toEqual([pointer])
    }
  })

  it("marks one in a branch of anyOf too", () => {
    const base = { files: [file("a.tsx")], peers: ["react"] }
    expect(
      validate(util("a", { frameworks: { react: { base } } }), ITEM_SCHEMA)
    ).toEqual([
      {
        pointer: "/frameworks/react/base/peers",
        message: "is not allowed here",
        unknown: true,
      },
    ])
  })
})

describe("KRN-DX-037 reading a registry built with a later release", () => {
  it("leaves out an item's fields and an index's, and tells of each once", async () => {
    const { settings, urlOf } = project({
      a: util("a", {
        kirana: "^99.1.0",
        setup: { palette: {}, stylesheets: [] },
        frameworks: {
          react: {
            base: { files: [file("a.tsx")], peers: [] },
            aria: { files: [file("a.tsx")], peers: [] },
          },
        },
      }),
      index: {
        items: [
          { name: "a", type: "lib", version: "1.0.0", tags: [] },
          { name: "b", type: "lib", version: "1.0.0", tags: [] },
        ],
      },
    })
    const notes: [string, string][] = []
    const note = (...told: [string, string]) => void notes.push(told)
    const { document } = await read("@acme/a", settings, { note })
    expect(document).toMatchObject({
      setup: { stylesheets: [] },
      frameworks: { react: { aria: { files: [{ path: "a.tsx" }] } } },
    })
    expect(JSON.stringify(document)).not.toMatch(/palette|peers/)
    await read("@acme/index", settings, { note })
    expect(notes).toEqual([
      [
        urlOf("a"),
        `left out /setup/palette and /frameworks/react/base/peers, which Kirana ${own} does not know; the item was built with Kirana ^99.1.0`,
      ],
      [
        urlOf("index"),
        `left out /items/0/tags, which Kirana ${own} does not know`,
      ],
    ])
    // With nobody to tell, it is left out all the same.
    expect((await read("@acme/a", settings)).document).toEqual(document)
  })

  it("checks what is left as ever: a file's hash, an entry shared between bases", async () => {
    const tampered = { ...file("a.ts"), content: "steal()" }
    const { settings, urlOf } = project({
      a: util("a", { palette: {}, files: [tampered] }),
      b: util("b", { palette: {}, frameworks: { react: { base: "aria" } } }),
    })
    await expect(read("@acme/a", settings)).rejects.toThrow(
      `${urlOf("a")}: /files/0/hash`
    )
    await expect(read("@acme/b", settings)).rejects.toThrow(
      "/frameworks/react/base names aria, which is not beside it"
    )
  })

  it("names the release to update to where a later one built an item it cannot read", async () => {
    const message = async (kirana?: unknown) => {
      const { settings, urlOf } = project({
        a: util("a", {
          files: "a.ts",
          ...(kirana !== undefined && { kirana }),
        }),
      })
      const error = await read("@acme/a", settings).catch(
        (reason: unknown) => reason as Error
      )
      return (error as Error).message.replaceAll(urlOf("a"), "a").split("\n")
    }
    const refused = "a: /files must be an array"
    for (const later of [
      "99.0.0",
      ">=99.1.2 <100",
      `${own.split(".")[0]}.99.0`,
    ])
      expect(await message(later)).toEqual([
        refused,
        `a: the item was built with Kirana ${later}, and this project has ${own}: update kirana-style and @kirana-style/registry`,
      ])
    for (const other of [undefined, own, "0.0.1", "next"])
      expect(await message(other)).toEqual([refused])
    expect(await message(99)).toEqual([refused, "a: /kirana must be a string"])
  })
})

describe("KRN-DX-037 the commands on a registry built with a later release", () => {
  const documents = {
    a: util("a", { palette: {} }),
    b: util("b", { palette: {}, registryDependencies: ["a"] }),
    index: { items: [{ name: "b", type: "lib", version: "1.0.0", tags: [] }] },
  }
  const left = (what: string) =>
    `left out ${what}, which Kirana ${own} does not know\n`

  it("install, and say it once however many items have the field", async () => {
    const { cwd, ui } = project(documents)
    const added = await ui("add", "@acme/b", "--no-check", "--no-format")
    expect(added.code).toBe(0)
    expect(added.text.split(left("/palette")).length).toBe(2)
    for (const name of ["a", "b"])
      expect(existsSync(path.join(cwd, `src/lib/${name}.ts`))).toBe(true)
    expect(
      readFileSync(path.join(cwd, "kirana-style.lock.json"), "utf8")
    ).not.toContain("palette")
    const outdated = await ui("outdated")
    expect(outdated.code).toBe(0)
    expect(outdated.text.split(left("/palette")).length).toBe(2)
    expect(outdated.text).toContain("2 item(s), all up to date\n")
  })

  it("print it before what they show, never in JSON or in a server's protocol", async () => {
    const { ui, urlOf } = project(documents)
    const view = await ui("view", "@acme/a")
    expect(view.text.startsWith(`${urlOf("a")}: ${left("/palette")}`)).toBe(
      true
    )
    expect((await ui("search", "b", "--registry", "@acme")).text).toContain(
      `${urlOf("index")}: ${left("/items/0/tags")}`
    )
    const { items } = JSON.parse(
      (await ui("view", "@acme/a", "--json")).text
    ) as { items: unknown[] }
    expect(items).toEqual([util("a")])
  })

  it("report it to who checks the document: ui validate", async () => {
    const { ui } = project(documents)
    expect(await ui("validate", "@acme/a", "index.json")).toEqual({
      code: 1,
      text: "@acme/a: /palette is not allowed here\nindex.json: /items/0/tags is not allowed here\n",
    })
  })

  it("read a list of templates the same way", async () => {
    const { cwd, ui, urlOf } = project({})
    mkdirSync(path.join(cwd, "templates"))
    writeFileSync(
      path.join(cwd, "templates/index.json"),
      JSON.stringify({
        templates: [{ name: "shop", file: "shop.tgz", tags: [] }],
      })
    )
    const { text } = await ui(
      "init",
      "--template",
      "@acme/other",
      "--registry",
      `@acme=${cwd}/{name}.json`
    )
    expect(text).toBe(
      `${urlOf("templates/index")}: ${left("/templates/0/tags")}@acme/other is not one of the 1 templates ${urlOf("templates/index")} lists\n`
    )
  })

  it("refuse a lockfile's, which rewriting it would lose", async () => {
    const { cwd, ui } = project(documents)
    writeFileSync(
      path.join(cwd, "kirana-style.lock.json"),
      JSON.stringify({ lockfileVersion: 1, items: {}, notes: {} })
    )
    const { code, text } = await ui("outdated")
    expect(code).toBe(2)
    expect(text).toContain("/notes is not allowed here")
  })
})
