import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import { Driver } from "../src/index.ts"
import { loadNative } from "../src/native.ts"
import type * as Sfc from "../src/sfc.ts"

/** `moduleAnchors` as written, counted. */
const anchors = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock("../src/sfc.ts", async (original) => {
  const sfc = await original<typeof Sfc>()
  return {
    ...sfc,
    moduleAnchors: (id: string, code: string) => {
      anchors.calls.push(path.basename(id))
      return sfc.moduleAnchors(id, code)
    },
  }
})

const created: string[] = []
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

/** A project in a fresh folder: its files, by name. */
function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(import.meta.dirname, ".app-"))
  created.push(root)
  for (const [name, source] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    writeFileSync(path.join(root, name), source)
  }
  return root
}

/**
 * The engine, counting the modules it is asked for; `late` makes the next answer for a module say
 * the session's first epoch, as one that settles after later ones would.
 */
function counting() {
  const native = loadNative()
  const asked: string[] = []
  const late = new Set<string>()
  const engines: InstanceType<typeof native.Compiler>[] = []
  const behind = <T extends { began: number; ended: number }>(
    id: string,
    result: T
  ): T =>
    late.delete(path.basename(id)) ? { ...result, began: 0, ended: 0 } : result
  const binding = {
    ...native,
    Compiler: class extends native.Compiler {
      constructor(json: string) {
        super(json)
        engines.push(this)
      }
      override transform(id: string, code: string, map?: boolean | null) {
        asked.push(path.basename(id))
        return behind(id, super.transform(id, code, map))
      }
      override async transformManyAsync(
        modules: { id: string; code: string }[],
        map?: boolean | null
      ) {
        for (const module of modules) asked.push(path.basename(module.id))
        return super.transformManyAsync(modules, map)
      }
    },
  } as unknown as typeof native
  return {
    binding,
    late,
    /** The modules asked of the engine since the last call. */
    ask: () => asked.splice(0),
    /** The engine itself, asked behind the Driver's back. */
    engine: () => engines[0]!,
  }
}

const TOKENS = `import { defineTokens } from "@kirana-style/core"\nexport const space = defineTokens("space", { md: "1rem" })\n`
const READER = `import { css } from "@kirana-style/core"\nimport { space } from "./tokens"\nexport const a = css({ padding: space.md })\n`
const ALONE = `import { css } from "@kirana-style/core"\nexport const b = css({ color: "navy" })\n`
const OTHER = `import { css } from "@kirana-style/core"\nexport const c = css({ color: "teal" })\n`

/** A Driver reusing transforms over `a.tsx` (reads the tokens), `b.tsx` and `c.tsx` (read nothing). */
async function session() {
  const root = project({
    "package.json": '{"name":"app"}',
    "src/tokens.ts": TOKENS,
    "src/a.tsx": READER,
    "src/b.tsx": ALONE,
    "src/c.tsx": OTHER,
  })
  const engine = counting()
  const driver = await Driver.create({ root, native: engine.binding })
  driver.reuseTransforms()
  const at = (name: string) => path.join(root, "src", name)
  const sources: Record<string, string> = {
    "tokens.ts": TOKENS,
    "a.tsx": READER,
    "b.tsx": ALONE,
    "c.tsx": OTHER,
  }
  const transform = (name: string, options?: { map?: boolean }) =>
    driver.transform(at(name), sources[name]!, options)
  const transformAsync = (name: string, options?: { map?: boolean }) =>
    driver.transformAsync(at(name), sources[name]!, options)
  return { driver, engine, at, transform, transformAsync }
}

const STYLES = `import { css, relation } from "@kirana-style/core"\nconst menu = relation("menu")\nconst item = css({ color: { base: "black", [menu.within("[data-open]")]: "red" } })\n`
const COMPONENT = `${STYLES}@Component({\n  selector: "app-menu",\n  template: \`<ul [sx]="[menu.anchor, item]"><li [sx]="item">x</li></ul>\`,\n})\nexport class Menu {\n  protected readonly menu = menu\n  protected readonly item = item\n}\n`

describe("kept answers", () => {
  it("answer an unchanged module before its template is looked for", async () => {
    const root = mkdtempSync(path.join(import.meta.dirname, ".app-"))
    created.push(root)
    writeFileSync(
      path.join(root, "package.json"),
      '{"name":"app","type":"module"}'
    )
    writeFileSync(
      path.join(root, "kirana.config.json"),
      '{"externals":["@angular/"]}'
    )
    const driver = await Driver.create({
      root,
      importModule: (url: string) => import(url),
    })
    driver.reuseTransforms()
    const file = path.join(root, "menu.component.ts")

    const first = driver.transform(file, COMPONENT)
    expect(first.code).toContain("export class Menu")
    expect(first.code).not.toContain("kirana: the template's anchors")
    expect(anchors.calls.splice(0)).toEqual(["menu.component.ts"])
    // The same source again: the kept answer, with the template's anchors already cut, and no
    // scan of the module.
    expect(driver.transform(file, COMPONENT)).toEqual({
      ...first,
      cssChanged: false,
    })
    expect(await driver.transformAsync(file, COMPONENT)).toEqual({
      ...first,
      cssChanged: false,
    })
    expect(anchors.calls).toEqual([])
    // The anchor the template applies still counts.
    expect(
      driver
        .diagnostics()
        .filter((diagnostic) => diagnostic.name === "relation-without-anchor")
    ).toEqual([])
    // Another source is looked at again.
    const edited = `${COMPONENT}// edit\n`
    expect(driver.transform(file, edited).code).not.toContain(
      "kirana: the template's anchors"
    )
    expect(
      (await driver.transformAsync(file, `${edited}// again\n`)).code
    ).not.toContain("kirana: the template's anchors")
    expect(anchors.calls).toEqual(["menu.component.ts", "menu.component.ts"])
  })

  it("are kept across another module's compile, which moves no hash", async () => {
    const { engine, transform, transformAsync } = await session()
    const first = transform("a.tsx")
    transform("b.tsx")
    await Promise.all([transformAsync("c.tsx"), transformAsync("b.tsx")])
    // Compiled for the first time, `b` and `c` changed nothing `a` read: all three are answered.
    expect(transform("a.tsx")).toEqual({ ...first, cssChanged: false })
    transform("b.tsx")
    await transformAsync("c.tsx")
    expect(engine.ask()).toEqual(["a.tsx", "b.tsx", "c.tsx"])
  })

  it("are all dropped when a file the session knew changes", async () => {
    const { driver, engine, at, transform } = await session()
    transform("a.tsx")
    transform("b.tsx")
    // The tokens module from an editor's buffer: its hash, which `a` read, changes.
    driver.transform(at("tokens.ts"), `${TOKENS}// typing\n`)
    engine.ask()
    transform("b.tsx")
    // `a` reads the tokens from disk, whose hash changes back while it compiles: not kept either.
    transform("a.tsx")
    transform("a.tsx")
    transform("a.tsx")
    expect(engine.ask()).toEqual(["b.tsx", "a.tsx", "a.tsx"])
    // An answer that says an epoch before the latest is not kept, and drops nothing.
    transform("c.tsx")
    driver.transform(at("tokens.ts"), `${TOKENS}// typing again\n`)
    transform("b.tsx")
    engine.late.add("c.tsx")
    driver.transform(at("c.tsx"), `${OTHER}// edit\n`)
    transform("b.tsx")
    driver.transform(at("c.tsx"), `${OTHER}// edit\n`)
    expect(engine.ask()).toEqual([
      "c.tsx",
      "tokens.ts",
      "b.tsx",
      "c.tsx",
      "c.tsx",
    ])
  })

  it("are dropped for a saved file and the modules affected by it alone", async () => {
    const { driver, engine, at, transform } = await session()
    transform("a.tsx")
    transform("b.tsx")
    engine.ask()
    // Saved, its content the same: `a` read it, `b` did not.
    expect(driver.invalidate(at("tokens.ts"))).toEqual([at("a.tsx")])
    transform("a.tsx")
    transform("b.tsx")
    transform("a.tsx")
    expect(engine.ask()).toEqual(["a.tsx"])
    // A file created may be what an import names: every answer goes.
    expect(driver.invalidate(at("new.ts"))).toEqual([])
    transform("b.tsx")
    expect(engine.ask()).toEqual(["b.tsx"])
    // The engine moved on where the Driver did not see it: every answer goes.
    transform("c.tsx")
    engine.engine().transform(at("tokens.ts"), `${TOKENS}// typing\n`)
    driver.invalidate(at("a.tsx"))
    transform("c.tsx")
    expect(engine.ask()).toEqual(["c.tsx", "tokens.ts", "c.tsx"])
  })

  it("are not kept from two transforms of one module at once, nor from one an invalidation overtook", async () => {
    const { driver, engine, at, transform, transformAsync } = await session()
    // Which of the two the engine finished last is unknown.
    await Promise.all([
      transformAsync("b.tsx"),
      transformAsync("b.tsx", { map: false }),
    ])
    const pending = transformAsync("c.tsx")
    transform("c.tsx", { map: false })
    await pending
    await transformAsync("b.tsx")
    await transformAsync("b.tsx")
    transform("c.tsx", { map: false })
    transform("c.tsx", { map: false })
    expect(engine.ask().sort()).toEqual(
      ["b.tsx", "b.tsx", "b.tsx", "c.tsx", "c.tsx", "c.tsx"].sort()
    )
    // Invalidated while in flight: the transform may have read the file as it was.
    const overtaken = transformAsync("a.tsx")
    driver.invalidate(at("tokens.ts"))
    await overtaken
    transform("a.tsx")
    transform("a.tsx")
    expect(engine.ask()).toEqual(["a.tsx", "a.tsx"])
  })
})
