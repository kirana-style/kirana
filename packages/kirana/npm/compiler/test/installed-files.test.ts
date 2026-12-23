import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import { main } from "../src/index.ts"
import { hashOf, LOCKFILE, unchangedFiles } from "../src/installed-files.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-installed-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const IMPORT = 'import { css, firstThatWorks } from "@kirana-style/core"\n'
/** One info, `dynamic-bridged`. */
const info = (name: string) =>
  `${IMPORT}export const ${name} = (w: number) => css({ width: w })\n`
const WARNING = `${IMPORT}export const gap = css({ "--gap": firstThatWorks("1dvh", "1vh") })\n`
const ERROR = `${IMPORT}export const wrong = css({ colour: "red" })\n`
const UI = '{ "ui": { "base": "kirana" } }'
const NOTE = (count: number) =>
  `${count} info(s) in installed components not shown; --all-infos shows them\n`

/** A lockfile that records these files as installed with these texts, an item each; `code` for each. */
const lock = (files: Record<string, string>, code?: string) =>
  JSON.stringify({
    lockfileVersion: 1,
    items: Object.fromEntries(
      Object.entries(files).map(([file, text], index) => [
        `@acme/item-${index}`,
        {
          registry: "https://acme.dev/{name}.json",
          version: "1.0.0",
          files: {
            [file]: {
              source: hashOf(text),
              written: hashOf(text),
              ...(code === undefined ? {} : { code }),
            },
          },
        },
      ])
    ),
  })

/** A project of these files. */
function project(files: Record<string, string>): string {
  const cwd = mkdtempSync(path.join(root, "project-"))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
    writeFileSync(path.join(cwd, name), text)
  }
  return cwd
}

async function check(cwd: string, ...argv: string[]) {
  let text = ""
  const code = await main(
    ["check", ...argv],
    cwd,
    (chunk) => void (text += chunk)
  )
  return { code, text }
}

/** Two installed files with an info each, and one of the project's own. */
const FILES = {
  "kirana.config.json": UI,
  "src/ui/a.ts": info("a"),
  "src/ui/b.ts": info("b"),
  "src/own.ts": info("own"),
}
const LOCK = lock({ "src/ui/a.ts": info("a"), "src/ui/b.ts": info("b") })

describe("KRN-DX-008 kirana-style check on installed components", () => {
  it("counts the infos in unchanged installed files, and prints the project's own", async () => {
    const cwd = project({ ...FILES, [LOCKFILE]: LOCK })
    const { code, text } = await check(cwd)
    expect(code).toBe(0)
    expect(text).toContain("╭─[src/own.ts:2:")
    expect(text).not.toContain("src/ui/")
    expect(text.endsWith(`\n\n${NOTE(2)}3 diagnostic(s), 0 error(s)\n`)).toBe(
      true
    )
    expect(await check(cwd, "src", "--format", "human")).toEqual({ code, text })
    // A path outside the installed files, one of them alone, and the root by name.
    expect((await check(cwd, "src/own.ts")).text).not.toContain("not shown")
    expect((await check(cwd, "src/ui/a.ts")).text).toBe(
      `${NOTE(1)}1 diagnostic(s), 0 error(s)\n`
    )
    expect(await check(cwd, ".")).toEqual({ code, text })
    // Nothing of the project's own: the count and the summary alone.
    expect(await check(cwd, "src/ui")).toEqual({
      code: 0,
      text: `${NOTE(2)}2 diagnostic(s), 0 error(s)\n`,
    })
    // The configuration named by hand has the lockfile beside it too.
    expect(
      (await check(cwd, "src/ui", "--config", "kirana.config.json")).text
    ).toBe(`${NOTE(2)}2 diagnostic(s), 0 error(s)\n`)
  })

  it("prints every info under --all-infos, and in a format a tool reads", async () => {
    const plain = project(FILES)
    const cwd = project({ ...FILES, [LOCKFILE]: LOCK })
    const before = await check(plain)
    expect(before.text).toContain("3 diagnostic(s), 0 error(s)\n")
    expect(before.text).toContain("╭─[src/ui/a.ts:2:")
    expect(await check(cwd, "--all-infos")).toEqual(before)
    for (const format of ["json", "github"]) {
      const answer = await check(cwd, "--format", format)
      expect(answer).toEqual(await check(plain, "--format", format))
      expect(answer.text).toContain("src/ui/a.ts")
    }
  })

  it("prints the infos of an installed file the project edited", async () => {
    const cwd = project({
      ...FILES,
      "src/ui/b.ts": `${info("b")}export const ours = 1\n`,
      [LOCKFILE]: LOCK,
    })
    const { text } = await check(cwd, "src/ui")
    expect(text).toContain("╭─[src/ui/b.ts:2:")
    expect(text).not.toContain("src/ui/a.ts")
    expect(text).toContain(`\n${NOTE(1)}2 diagnostic(s), 0 error(s)\n`)
  })

  it("asks the project's registry package about a file whose text differs", async () => {
    const files = {
      ...FILES,
      "src/ui/a.ts": info("a").replaceAll('"', "'"),
      "src/ui/b.ts": info("b").replace("width", "height"),
      [LOCKFILE]: lock(
        { "src/ui/a.ts": info("a"), "src/ui/b.ts": info("b") },
        hashOf("code")
      ),
    }
    const registry = (exports: string) => ({
      "node_modules/@kirana-style/registry/package.json": `{ "name": "@kirana-style/registry", "type": "module", "exports": ${exports} }`,
      "node_modules/@kirana-style/registry/index.js": "",
      "node_modules/@kirana-style/registry/against-installed.js":
        'export const againstInstalled = (file) => file === "src/ui/a.ts" ? "reformatted" : "changed"\n',
    })
    const current = await check(
      project({
        ...files,
        ...registry(
          '{ ".": "./index.js", "./against-installed": "./against-installed.js" }'
        ),
      }),
      "src/ui"
    )
    expect(current.text).not.toContain("src/ui/a.ts")
    expect(current.text).toContain("╭─[src/ui/b.ts:2:")
    expect(current.text).toContain(`\n${NOTE(1)}2 diagnostic(s), 0 error(s)\n`)
    // An app that has the package, checking the shared one that holds the components.
    const workspace = project({
      ...Object.fromEntries(
        Object.entries(files).map(([name, text]) => [`ui/${name}`, text])
      ),
      ...Object.fromEntries(
        Object.entries(
          registry('{ "./against-installed": "./against-installed.js" }')
        ).map(([name, text]) => [`app/${name}`, text])
      ),
    })
    const shared = await check(path.join(workspace, "app"), "../ui/src/ui")
    expect(shared.text).toContain(NOTE(1))
    // Without the package, or with one too old to answer, both count as edited.
    for (const more of [{}, registry('{ ".": "./index.js" }')]) {
      const { code, text } = await check(
        project({ ...files, ...more }),
        "src/ui"
      )
      expect(code).toBe(0)
      expect(text).toContain("╭─[src/ui/a.ts:2:")
      expect(text).not.toContain("not shown")
    }
  })

  it("prints errors and warnings in installed files, and exits as before", async () => {
    const files = {
      "src/ui/a.ts": info("a"),
      "src/ui/warning.ts": WARNING,
    }
    const cwd = project({
      "kirana.config.json": UI,
      ...files,
      [LOCKFILE]: lock(files),
    })
    const warned = await check(cwd)
    expect(warned.code).toBe(0)
    expect(warned.text).toContain("╭─[src/ui/warning.ts:2:")
    expect(warned.text).toContain(
      `\n${NOTE(1)}2 diagnostic(s), 0 error(s), 1 warning(s)\n`
    )
    // An info is not a warning, shown or not.
    expect((await check(cwd, "--max-warnings", "1")).code).toBe(0)
    expect((await check(cwd, "--max-warnings", "0")).code).toBe(1)
    const broken = { ...files, "src/ui/wrong.ts": ERROR }
    const failed = await check(
      project({
        "kirana.config.json": UI,
        ...broken,
        [LOCKFILE]: lock(broken),
      })
    )
    expect(failed.code).toBe(1)
    expect(failed.text).toContain("╭─[src/ui/wrong.ts:2:")
    expect(failed.text).toContain(
      `\n${NOTE(1)}3 diagnostic(s), 1 error(s), 1 warning(s)\n`
    )
  })

  it("prints every info without a lockfile it can read, or without ui settings", async () => {
    const before = await check(project(FILES))
    expect(before.text).not.toContain("not shown")
    for (const text of ["{ not json", "null", '{ "items": { "@acme/a": 1 } }'])
      expect(await check(project({ ...FILES, [LOCKFILE]: text }))).toEqual(
        before
      )
    expect(
      await check(
        project({ ...FILES, "kirana.config.json": "{}", [LOCKFILE]: LOCK })
      )
    ).toEqual(before)
    const { "kirana.config.json": _, ...bare } = FILES
    expect(await check(project({ ...bare, [LOCKFILE]: LOCK }))).toEqual(before)
  })

  it("reads each group's own lockfile, and totals every diagnostic", async () => {
    const inside = (folder: string, files: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(files).map(([name, text]) => [`${folder}/${name}`, text])
      )
    const cwd = project({
      "package.json": '{"name":"workspace"}',
      ...inside("apps/web", FILES),
      ...inside("packages/ui", { ...FILES, [LOCKFILE]: LOCK }),
    })
    const { code, text } = await check(cwd)
    expect(code).toBe(0)
    // The app has the same names and no lockfile: its infos are its own.
    expect(text).toContain("╭─[apps/web/src/ui/a.ts:2:")
    expect(text).toContain("╭─[packages/ui/src/own.ts:2:")
    expect(text).not.toContain("packages/ui/src/ui/")
    expect(text.split(NOTE(2))).toHaveLength(2)
    expect(text).not.toContain("kirana-style counts")
    expect(
      text.endsWith(
        `\n${NOTE(2)}3 diagnostic(s), 0 error(s)\n6 diagnostic(s), 0 error(s) in 2 configurations\n`
      )
    ).toBe(true)
    const all = await check(cwd, "--all-infos")
    expect(all.text).toContain("╭─[packages/ui/src/ui/a.ts:2:")
    expect(all.text).not.toContain("not shown")
    expect(all.text).toMatch(
      /\n6 diagnostic\(s\), 0 error\(s\) in 2 configurations\n$/
    )
    const json = await check(cwd, "--format", "json")
    expect(JSON.parse(json.text)).toHaveLength(6)
  })

  it("documents --all-infos in the command's help", async () => {
    const { code, text } = await check(root, "--help")
    expect(code).toBe(0)
    expect(text).toContain("--all-infos")
    // What this package passes the engine is not for people.
    expect(text).not.toContain("--installed")
  })
})

describe("the installed files nobody edited", () => {
  const every = () => true
  const text = { "same.ts": "a", "laid-out.ts": "a ", "edited.ts": "b" }
  const recorded = { "same.ts": "a", "laid-out.ts": "a", "edited.ts": "a" }

  it("are those as written, and those the judge says were only reformatted", async () => {
    const cwd = project({
      ...text,
      [LOCKFILE]: lock({ ...recorded, "gone.ts": "a" }, hashOf("a")),
    })
    const judge = vi.fn(
      async () => (_: string, current: string) =>
        current.trim() === "a" ? ("reformatted" as const) : ("changed" as const)
    )
    expect(await unchangedFiles(cwd, every, judge)).toEqual([
      "same.ts",
      "laid-out.ts",
    ])
    // Loaded once, however many files differ.
    expect(judge).toHaveBeenCalledTimes(1)
    expect(await unchangedFiles(cwd, every, async () => undefined)).toEqual([
      "same.ts",
    ])
    expect(
      await unchangedFiles(path.join(cwd, "elsewhere"), every, judge)
    ).toEqual([])
  })

  it("load no judge when no wanted file differs, or none has a form to compare", async () => {
    const judge = vi.fn(async () => undefined)
    const cwd = project({ ...text, [LOCKFILE]: lock(recorded, hashOf("a")) })
    expect(
      await unchangedFiles(cwd, (file) => file === "same.ts", judge)
    ).toEqual(["same.ts"])
    const formless = project({ ...text, [LOCKFILE]: lock(recorded) })
    expect(await unchangedFiles(formless, every, judge)).toEqual(["same.ts"])
    expect(judge).not.toHaveBeenCalled()
  })
})
