import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { Driver } from "@kirana-style/compiler"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import transformer, { driverFor, sessionFor, transform } from "../src/index.ts"
import type { Asset } from "../src/index.ts"

const created: string[] = []
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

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

function asset(filePath: string, code: string) {
  const invalidated: string[] = []
  const written: string[] = []
  const fake: Asset = {
    filePath,
    getCode: async () => code,
    setCode: (next) => void written.push(next),
    invalidateOnFileChange: (file) => void invalidated.push(file),
  }
  return { fake, invalidated, written }
}

/** Writes a file with a modification time later than any before, whatever the file system's resolution. */
function edit(file: string, text: string) {
  writeFileSync(file, text)
  const later = new Date(Date.now() + 5000 + edits++ * 1000)
  utimesSync(file, later, later)
}
let edits = 0

const TOKENS = `import { defineTokens } from "@kirana-style/core"\nexport const color = defineTokens("color", { ink: "rgb(1, 2, 3)" })\n`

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

describe("D-070 Parcel", () => {
  it("compiles a script's styles in place and watches what they read", async () => {
    const root = project({
      "kirana.config.json": "{}",
      "src/tokens.ts": TOKENS,
    })
    const file = path.join(root, "src/card.tsx")
    const source = `import { css } from "@kirana-style/core"\nimport { color } from "./tokens"\nconst card = css({ color: color.ink })\nexport const Card = () => <div sx={card} />\n`
    const { fake, invalidated, written } = asset(file, source)
    const logger = { warn: vi.fn() }
    const compiled = offThread()
    expect(
      await transform({ asset: fake, options: { projectRoot: root }, logger })
    ).toEqual([fake])
    compiled()
    expect(written[0]).toContain("className")
    expect(invalidated).toContain(path.join(root, "kirana.config.json"))
    expect(invalidated).toContain(path.join(root, "src/tokens.ts"))
    expect(logger.warn).not.toHaveBeenCalled()
    expect(await driverFor(root)).toBe(await driverFor(root))
  })

  it("leaves other scripts alone, warns, and fails on errors", async () => {
    const root = project({})
    const logger = { warn: vi.fn() }
    const plain = asset(path.join(root, "a.ts"), "export const a = 1\n")
    await transform({
      asset: plain.fake,
      options: { projectRoot: root },
      logger,
    })
    expect(plain.written).toEqual([])
    // An unresolved import warns.
    const warned = asset(
      path.join(root, "b.ts"),
      `import { css } from "@kirana-style/core"\nimport { x } from "missing-package"\nexport const b = css({ color: x })\n`
    )
    await transform({
      asset: warned.fake,
      options: { projectRoot: root },
      logger,
    })
    expect(logger.warn).toHaveBeenCalledWith({
      message: expect.stringContaining("unresolved-import"),
    })
    const broken = asset(
      path.join(root, "c.ts"),
      `import { css } from "@kirana-style/core"\nexport const c = css({ colour: "red" })\n`
    )
    await expect(
      transform({ asset: broken.fake, options: { projectRoot: root }, logger })
    ).rejects.toThrow("unknown-property")
  })

  it("compiles a script again with the files it read as they are now", async () => {
    const root = project({
      // Read by the style, never compiled itself: Parcel asks only for the script again.
      "src/sizes.js": 'export const wide = "10px"\n',
    })
    const file = path.join(root, "src/card.tsx")
    const source = `import { css } from "@kirana-style/core"\nimport { wide } from "./sizes.js"\nexport const card = css({ width: wide })\n`
    const logger = { warn: vi.fn() }
    const run = () =>
      transform({
        asset: asset(file, source).fake,
        options: { projectRoot: root },
        logger,
      })
    await run()
    expect((await driverFor(root)).stylesheet(false)).toContain("width: 10px")
    edit(path.join(root, "src/sizes.js"), 'export const wide = "20px"\n')
    await run()
    const css = (await driverFor(root)).stylesheet(false)
    expect(css).toContain("width: 20px")
    expect(css).not.toContain("width: 10px")
  })

  it("opens a new Driver when the configuration changes, and after it failed to load", async () => {
    const root = project({ "kirana.config.json": "{ not json" })
    const config = path.join(root, "kirana.config.json")
    const card = asset(
      path.join(root, "card.ts"),
      `import { css } from "@kirana-style/core"\nexport const card = css({ order: 3 })\n`
    )
    const run = () =>
      transform({
        asset: card.fake,
        options: { projectRoot: root },
        logger: { warn: vi.fn() },
      })
    await expect(run()).rejects.toThrow("kirana.config.json")
    // Watched before the Driver opened, so fixing it runs the transform again.
    expect(card.invalidated).toEqual([config])
    edit(config, "{}")
    await run()
    const first = await driverFor(root)
    expect(card.written.at(-1)).toContain("k")
    edit(config, '{ "names": { "prefix": "ds" } }')
    await run()
    expect(await driverFor(root)).not.toBe(first)
    expect(card.written.at(-1)).toMatch(/"ds/)
    expect(sessionFor(root)).toBe(sessionFor(root))
  })

  it("is a Parcel transformer", () => {
    expect(transformer).toBeDefined()
  })
})
