import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { readLockfile, writeLockfile } from "../src/lockfile.ts"
import type { Item, RegistryFile } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-update-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (where: string, content: string): RegistryFile => ({
  path: where,
  type: "lib",
  content,
  hash: hashOf(content),
})

const util = (
  version: string,
  files: RegistryFile[],
  extra: Partial<Item> = {}
): Item => ({
  name: "util",
  type: "lib",
  version,
  files,
  ...extra,
})

const V1 = util("1.0.0", [
  file("util/a.ts", "export const a = 1\n"),
  file("util/b.ts", "export const b = 1\n"),
])
const V2 = util("2.0.0", [
  file("util/a.ts", "export const a = 2\n"),
  file("util/c.ts", "export const c = 1\n"),
])

/** A project with these items installed from `@acme`. */
async function installed(items: Item[] = [V1], add = ["@acme/util"]) {
  const cwd = mkdtempSync(path.join(root, "project-"))
  const write = (name: string, text: string) => {
    mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
    writeFileSync(path.join(cwd, name), text)
  }
  write("package.json", '{ "dependencies": { "react": "19" } }')
  write(
    "tsconfig.json",
    '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }'
  )
  write(
    "kirana.config.json",
    '{ "ui": { "base": "base", "registries": { "@acme": "acme/{name}.json" } } }'
  )
  for (const item of items)
    write(`acme/${item.name}.json`, JSON.stringify(item))
  expect((await run(cwd, "add", ...add, "--no-check")).code).toBe(0)
  const publish = (item: Item) =>
    write(`acme/${item.name}.json`, JSON.stringify(item))
  return { cwd, write, publish }
}

async function run(cwd: string, ...argv: string[]) {
  let text = ""
  const commands: string[] = []
  const code = await main(argv, cwd, (chunk) => void (text += chunk), {
    run: (words) => (commands.push(words.join(" ")), 0),
  })
  return { code, text, commands }
}

const read = (cwd: string, name: string) =>
  readFileSync(path.join(cwd, name), "utf8")
const exists = (cwd: string, name: string) => existsSync(path.join(cwd, name))

describe("KRN-DX-031 kirana-style ui update", () => {
  it("writes what the registry changed, adds and deletes its files, and records the new version", async () => {
    const { cwd, publish } = await installed()
    expect(await run(cwd, "update")).toMatchObject({
      code: 0,
      text: "1 item(s), all up to date\n",
    })
    publish(V2)
    const { code, text } = await run(cwd, "update")
    expect(code).toBe(0)
    expect(text).toBe(
      [
        "@acme/util 1.0.0 → 2.0.0",
        "  + src/lib/util/a.ts",
        "  + src/lib/util/c.ts",
        "  - src/lib/util/b.ts",
        "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
        "kirana-style.lock.json: 1 item(s) recorded",
        "check: kirana-style check on 2 file(s)",
        "0 diagnostic(s), 0 error(s)",
        "",
      ].join("\n")
    )
    expect(read(cwd, "src/lib/util/a.ts")).toBe("export const a = 2\n")
    expect(exists(cwd, "src/lib/util/b.ts")).toBe(false)
    const locked = readLockfile(cwd).items["@acme/util"]!
    expect(locked.version).toBe("2.0.0")
    expect(Object.keys(locked.files).sort()).toEqual([
      "src/lib/util/a.ts",
      "src/lib/util/c.ts",
    ])
    expect((await run(cwd, "outdated")).code).toBe(0)
  })

  it("records the version of an item whose new version changes nothing here, and writes nothing", async () => {
    const other: Item = {
      name: "other",
      type: "lib",
      version: "1.0.0",
      files: [file("other/o.ts", "export const o = 1\n")],
      // An item it needs that is installed, and a package the project lists: nothing to fetch.
      registryDependencies: ["util"],
      dependencies: { react: "^19.0.0" },
    }
    const { cwd, publish } = await installed([V1, other], ["@acme/other"])
    const before = read(cwd, "src/lib/other/o.ts")
    publish({ ...other, version: "1.0.1" })
    const same = "1 item(s) have a new version that changes nothing here\n"
    expect(await run(cwd, "update", "--dry-run")).toMatchObject({
      code: 0,
      text: `${same}dry run: nothing written\n`,
    })
    expect(readLockfile(cwd).items["@acme/other"]!.version).toBe("1.0.0")
    const locked = readLockfile(cwd).items["@acme/other"]!
    expect(await run(cwd, "update")).toMatchObject({
      code: 0,
      text: `${same}kirana-style.lock.json: 1 item(s) recorded\n`,
      commands: [],
    })
    expect(readLockfile(cwd).items["@acme/other"]).toEqual({
      ...locked,
      version: "1.0.1",
    })
    expect(read(cwd, "src/lib/other/o.ts")).toBe(before)
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 0,
      text: "2 item(s), all up to date\n",
    })

    // Beside an item that is behind: counted in `outdated`, recorded with the update.
    publish({ ...other, version: "1.0.2" })
    publish(V2)
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 1,
      text: `@acme/util 1.0.0 → 2.0.0 (3 file(s) changed)\n${same.trimEnd()}; kirana-style ui update records it\n`,
    })
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(text).toContain(`${same}@acme/util 1.0.0 → 2.0.0\n`)
    expect(text).toContain("kirana-style.lock.json: 2 item(s) recorded\n")
    expect(readLockfile(cwd).items["@acme/other"]!.version).toBe("1.0.2")
    expect(readLockfile(cwd).items["@acme/util"]!.version).toBe("2.0.0")
  })

  it("keeps what the project changed, and stops where both sides changed a file", async () => {
    const { cwd, write, publish } = await installed([
      util("1.0.0", [...V1.files!, file("util/d.ts", "export const d = 1\n")]),
    ])
    write("src/lib/util/a.ts", "export const a = 'mine'\n")
    write("src/lib/util/b.ts", "export const b = 'mine'\n")
    write("src/lib/util/d.ts", "export const d = 'mine'\n")
    publish(
      util("2.0.0", [
        file("util/a.ts", "export const a = 2\n"),
        file("util/d.ts", "export const d = 1\n"),
      ])
    )
    const stopped = await run(cwd, "update", "--no-check")
    expect(stopped.code).toBe(1)
    expect(stopped.text).toContain(
      "  ! src/lib/util/a.ts: you and the registry both changed it\n"
    )
    expect(stopped.text).toContain(
      "  ~ src/lib/util/b.ts: no longer the item's; yours, kept\n"
    )
    expect(stopped.text).toContain("  ~ src/lib/util/d.ts: yours, kept\n")
    expect(stopped.text).toMatch(
      /1 file\(s\) changed on both sides: nothing written; kirana-style ui diff shows them, --overwrite takes the registry's\n$/
    )
    expect(read(cwd, "src/lib/util/a.ts")).toBe("export const a = 'mine'\n")
    const taken = await run(cwd, "update", "--overwrite", "--no-check")
    expect(taken.code).toBe(0)
    expect(read(cwd, "src/lib/util/a.ts")).toBe("export const a = 2\n")
    expect(read(cwd, "src/lib/util/b.ts")).toBe("export const b = 'mine'\n")
    // The project's own edit, the registry's file unchanged: still recorded as installed.
    expect(
      readLockfile(cwd).items["@acme/util"]!.files["src/lib/util/d.ts"]
    ).toBeDefined()
  })

  it("installs the package an updated file draws its icons from at the design system's range", async () => {
    const kit: Item = {
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      design: {
        axes: { style: { attribute: "data-style", values: ["nova"] } },
        iconPackages: { "lucide-react": "^1.0.0" },
      },
    }
    const drawing = (version: string, content: string) =>
      util(version, [file("util/a.tsx", content)], {
        registryDependencies: ["kit"],
      })
    const { cwd, publish } = await installed([
      kit,
      drawing("1.0.0", "export const A = () => null\n"),
    ])
    publish(
      drawing(
        "2.0.0",
        'export const A = () => <IconPlaceholder lucide="XIcon" />\n'
      )
    )
    const { code, commands } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(commands).toEqual(["npm install lucide-react@^1.0.0"])
  })

  it("installs what an update newly needs, with its packages, and writes nothing on a dry run", async () => {
    const helper: Item = {
      name: "helper",
      type: "component",
      version: "1.0.0",
      frameworks: {
        react: {
          base: {
            files: [file("helper.ts", "export const helper = 1\n")],
            dependencies: { "left-pad": "^1.3.0" },
          },
        },
      },
    }
    const plain: Item = {
      name: "plain",
      type: "lib",
      version: "1.0.0",
      files: [file("plain.ts", "export {}\n")],
    }
    const { cwd, publish } = await installed()
    publish(helper)
    publish(plain)
    publish(
      util("2.0.0", V1.files!, { registryDependencies: ["helper", "plain"] })
    )
    const dry = await run(cwd, "update", "--dry-run")
    expect(dry.text).toContain(
      "@acme/helper 1.0.0: newly needed\n  + src/lib/helper.ts\n"
    )
    expect(dry.text).toContain("packages: npm install left-pad@^1.3.0\n")
    expect(dry.text).toMatch(/dry run: nothing written\n$/)
    expect(dry.commands).toEqual([])
    expect(exists(cwd, "src/lib/helper.ts")).toBe(false)
    const { code, commands } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(commands).toEqual(["npm install left-pad@^1.3.0"])
    expect(readLockfile(cwd).items["@acme/helper"]).toMatchObject({
      version: "1.0.0",
      framework: "react",
      base: "base",
    })
    // The helper, installed with its base, updates with its base's packages.
    publish({ ...helper, version: "1.1.0" })
    expect(
      (await run(cwd, "update", "@acme/helper", "--no-check")).commands
    ).toEqual(["npm install left-pad@^1.3.0"])
  })

  it("neither reads nor writes a file the item gave the project, and writes one a new version gives it", async () => {
    const owned = (where: string, content: string): RegistryFile => ({
      ...file(where, content),
      owner: "project",
    })
    const MINE = "src/lib/util/mine.ts"
    const A = file("util/a.ts", "export const a = 1\n")
    const { cwd, write, publish } = await installed([
      util("1.0.0", [A, owned("util/mine.ts", "export const mine = 1\n")]),
    ])
    expect(Object.keys(readLockfile(cwd).items["@acme/util"]!.files)).toEqual([
      "src/lib/util/a.ts",
    ])
    write(MINE, "export const mine = 'mine'\n")
    // A new version with other text for both: only the registry's own file is behind.
    const A2 = file("util/a.ts", "export const a = 2\n")
    publish(
      util("2.0.0", [A2, owned("util/mine.ts", "export const mine = 2\n")])
    )
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 1,
      text: "@acme/util 1.0.0 → 2.0.0 (1 file(s) changed)\n",
    })
    const diff = await run(cwd, "diff")
    expect(diff.text).toContain("src/lib/util/a.ts: the registry changed it")
    expect(diff.text).not.toContain("mine")
    const updated = await run(cwd, "update", "--no-check")
    expect(updated.text).toBe(
      [
        "@acme/util 1.0.0 → 2.0.0",
        "  + src/lib/util/a.ts",
        "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
        "kirana-style.lock.json: 1 item(s) recorded",
        "",
      ].join("\n")
    )
    expect(read(cwd, MINE)).toBe("export const mine = 'mine'\n")
    expect(Object.keys(readLockfile(cwd).items["@acme/util"]!.files)).toEqual([
      "src/lib/util/a.ts",
    ])

    // A version that changes nothing but gives the project a second file is a change here.
    publish(
      util("3.0.0", [
        A2,
        owned("util/mine.ts", "export const mine = 2\n"),
        owned("util/also.ts", "export const also = 1\n"),
      ])
    )
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 1,
      text: "@acme/util 2.0.0 → 3.0.0\n",
    })
    const given = await run(cwd, "update", "--no-check")
    expect(given.text).toContain(
      "@acme/util 2.0.0 → 3.0.0\n  + src/lib/util/also.ts: yours from now on\n"
    )
    expect(read(cwd, "src/lib/util/also.ts")).toBe("export const also = 1\n")
    expect(read(cwd, MINE)).toBe("export const mine = 'mine'\n")
    expect(readLockfile(cwd).items["@acme/util"]).toMatchObject({
      version: "3.0.0",
      files: { "src/lib/util/a.ts": {} },
    })
    expect(Object.keys(readLockfile(cwd).items["@acme/util"]!.files)).toEqual([
      "src/lib/util/a.ts",
    ])

    // One the project deleted is its own business: the item is not behind for it.
    unlinkSync(path.join(cwd, "src/lib/util/also.ts"))
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 0,
      text: "1 item(s), all up to date\n",
    })
    expect((await run(cwd, "update")).text).toBe("1 item(s), all up to date\n")
    expect(exists(cwd, "src/lib/util/also.ts")).toBe(false)
    // A new version that changes nothing else writes it again and records the version.
    publish(
      util("3.0.1", [
        A2,
        owned("util/mine.ts", "export const mine = 2\n"),
        owned("util/also.ts", "export const also = 2\n"),
      ])
    )
    expect((await run(cwd, "update", "--no-check")).text).toContain(
      "  + src/lib/util/also.ts: yours from now on\n"
    )
    expect(read(cwd, "src/lib/util/also.ts")).toBe("export const also = 2\n")

    // Removing the item leaves what is the project's.
    const removed = await run(cwd, "remove", "@acme/util")
    expect(removed.text).toBe(
      [
        "@acme/util",
        "  - src/lib/util/a.ts",
        "kirana-style.lock.json: 1 item(s) removed",
        "",
      ].join("\n")
    )
    expect(read(cwd, MINE)).toBe("export const mine = 'mine'\n")
    expect(exists(cwd, "src/lib/util/also.ts")).toBe(true)
  })

  it("forgets a file the registry had installed once a new version gives it to the project", async () => {
    const { cwd, write, publish } = await installed()
    expect(Object.keys(readLockfile(cwd).items["@acme/util"]!.files)).toEqual([
      "src/lib/util/a.ts",
      "src/lib/util/b.ts",
    ])
    write("src/lib/util/b.ts", "export const b = 'mine'\n")
    publish(
      util("2.0.0", [
        file("util/a.ts", "export const a = 1\n"),
        { ...file("util/b.ts", "export const b = 2\n"), owner: "project" },
      ])
    )
    // Nothing of the registry's own changed, but what the lockfile records of the file does.
    expect(await run(cwd, "outdated")).toMatchObject({
      code: 1,
      text: "@acme/util 1.0.0 → 2.0.0\n",
    })
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(text).toBe(
      "@acme/util 1.0.0 → 2.0.0\nkirana-style.lock.json: 1 item(s) recorded\n"
    )
    expect(read(cwd, "src/lib/util/b.ts")).toBe("export const b = 'mine'\n")
    expect(Object.keys(readLockfile(cwd).items["@acme/util"]!.files)).toEqual([
      "src/lib/util/a.ts",
    ])
    expect((await run(cwd, "outdated")).code).toBe(0)
  })

  it("gives the project the files of an item an update newly needs, and leaves one it has", async () => {
    const brand = (content: string): Item => ({
      name: "brand",
      type: "lib",
      version: "1.0.0",
      files: [
        file("brand/base.ts", "export const base = 1\n"),
        { ...file("brand/mine.ts", content), owner: "project" },
      ],
    })
    const needing = () =>
      util("2.0.0", V1.files!, { registryDependencies: ["brand"] })
    const fresh = await installed()
    fresh.publish(brand("export const mine = 1\n"))
    fresh.publish(needing())
    const written = await run(fresh.cwd, "update", "--no-check")
    expect(written.text).toContain(
      "@acme/brand 1.0.0: newly needed\n  + src/lib/brand/base.ts\n  + src/lib/brand/mine.ts: yours from now on\n"
    )
    expect(read(fresh.cwd, "src/lib/brand/mine.ts")).toBe(
      "export const mine = 1\n"
    )
    expect(
      Object.keys(readLockfile(fresh.cwd).items["@acme/brand"]!.files)
    ).toEqual(["src/lib/brand/base.ts"])

    const there = await installed()
    there.write("src/lib/brand/mine.ts", "export const mine = 'mine'\n")
    there.publish(brand("export const mine = 1\n"))
    there.publish(needing())
    const left = await run(there.cwd, "update", "--no-check")
    expect(left.text).toContain(
      "@acme/brand 1.0.0: newly needed\n  + src/lib/brand/base.ts\n  ~ src/lib/brand/mine.ts: yours, left as it is\n"
    )
    expect(read(there.cwd, "src/lib/brand/mine.ts")).toBe(
      "export const mine = 'mine'\n"
    )
    expect(
      Object.keys(readLockfile(there.cwd).items["@acme/brand"]!.files)
    ).toEqual(["src/lib/brand/base.ts"])
  })

  it("takes a font's packages as the app's, in a workspace (D-129)", async () => {
    const lora = (version: string, range: string): Item => ({
      name: "font-lora",
      type: "font",
      version,
      dependencies: { "@fontsource-variable/lora": range },
      font: { family: "'Lora Variable'", import: "@fontsource-variable/lora" },
    })
    const top = mkdtempSync(path.join(root, "workspace-"))
    const write = (name: string, text: string) => {
      mkdirSync(path.dirname(path.join(top, name)), { recursive: true })
      writeFileSync(path.join(top, name), text)
    }
    write("package.json", '{ "workspaces": ["apps/*", "packages/*"] }')
    write("apps/web/package.json", '{ "dependencies": { "react": "19" } }')
    write(
      "apps/web/kirana.config.json",
      '{ "ui": { "workspace": "../../packages/ui" } }'
    )
    write(
      "apps/web/src/main.ts",
      'import "@kirana-style/core/stylesheet.css"\n'
    )
    write(
      "packages/ui/package.json",
      '{ "name": "@workspace/ui", "dependencies": { "react": "19" } }'
    )
    write(
      "packages/ui/kirana.config.json",
      '{ "ui": { "base": "base", "registries": { "@acme": "acme/{name}.json" } } }'
    )
    write(
      "packages/ui/acme/font-lora.json",
      JSON.stringify(lora("1.0.0", "^5.2.0"))
    )
    const app = path.join(top, "apps/web")
    const ui = path.join(top, "packages/ui")
    expect((await run(app, "add", "@acme/font-lora", "--no-check")).code).toBe(
      0
    )
    write(
      "packages/ui/acme/font-lora.json",
      JSON.stringify(lora("1.1.0", "^5.3.0"))
    )
    // Missing from the app: installed there, not in the package.
    let ran: [string, string][] = []
    const options = {
      run: (words: readonly string[], where: string) => (
        ran.push([words.join(" "), where]),
        0
      ),
    }
    const update = () => main(["update", "--no-check"], app, () => {}, options)
    expect(await update()).toBe(0)
    expect(ran).toEqual([["npm install @fontsource-variable/lora@^5.3.0", app]])
    expect(readLockfile(ui).items["@acme/font-lora"]!.version).toBe("1.1.0")
    // Listed in the app: nothing to install, in the package or the app.
    write(
      "apps/web/package.json",
      '{ "dependencies": { "react": "19", "@fontsource-variable/lora": "^5.2.0" } }'
    )
    write(
      "packages/ui/acme/font-lora.json",
      JSON.stringify(lora("1.2.0", "^5.3.0"))
    )
    ran = []
    expect(await update()).toBe(0)
    expect(ran).toEqual([])
  })

  it("leaves a file the registry removed that the project had removed already", async () => {
    const { cwd, publish } = await installed()
    unlinkSync(path.join(cwd, "src/lib/util/b.ts"))
    publish(V2)
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(text).not.toContain("b.ts")
    expect(await run(cwd, "outdated", "nope")).toMatchObject({
      code: 1,
      text: "@kirana/nope: is not installed (kirana-style.lock.json)\n",
    })
  })

  it("refuses a change under the same version, and stops on what it cannot read, install or check", async () => {
    const { cwd, publish, write } = await installed()
    publish({ ...V2, version: "1.0.0" })
    const refused = await run(cwd, "update")
    expect(refused).toMatchObject({
      code: 1,
      text: "@acme/util 1.0.0: the registry changed its files without a new version; refused\n",
    })
    expect((await run(cwd, "update", "@acme/other")).code).toBe(1)
    publish(util("3.0.0", V1.files!, { registryDependencies: ["missing"] }))
    expect((await run(cwd, "update")).text).toMatch(/missing\.json/)
    publish(
      util("3.0.0", [
        file(
          "util/a.ts",
          'import { css } from "@kirana-style/core"\nexport const a = css({ colour: "red" })\n'
        ),
      ])
    )
    const unchecked = await run(cwd, "update")
    expect(unchecked.code).toBe(1)
    expect(unchecked.text).toContain("unknown-property")
    publish(util("4.0.0", V1.files!, { dependencies: { "left-pad": "1" } }))
    let text = ""
    expect(
      await main(
        ["update", "--no-check"],
        cwd,
        (chunk) => void (text += chunk),
        {
          run: () => 1,
        }
      )
    ).toBe(1)
    expect(text).toMatch(
      /failed: the files are written, the lockfile is not\n$/
    )
    expect((await run(cwd, "update", "--all")).code).toBe(2)
    write("kirana-style.lock.json", "{")
    expect((await run(cwd, "update")).code).toBe(2)
  })

  it("reports an item it cannot read beside the ones it updates", async () => {
    const other: Item = {
      ...V1,
      name: "other",
      files: [file("other.ts", "export {}\n")],
    }
    const { cwd, publish, write } = await installed(
      [V1, other],
      ["@acme/util", "@acme/other"]
    )
    publish(V2)
    write("acme/other.json", "{")
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(1)
    expect(text).toContain("@acme/util 1.0.0 → 2.0.0")
    expect(text).toMatch(/^@acme\/other: /m)
  })
})

describe("KRN-DX-031 kirana-style ui remove", () => {
  it("deletes the files left as installed, keeps the project's own edits, and forgets the item", async () => {
    const { cwd, write } = await installed()
    write("src/lib/util/b.ts", "export const b = 'mine'\n")
    const dry = await run(cwd, "remove", "util", "--dry-run")
    expect(dry.text).toMatch(/dry run: nothing removed\n$/)
    expect(exists(cwd, "src/lib/util/a.ts")).toBe(true)
    unlinkSync(path.join(cwd, "src/lib/util/a.ts"))
    write("src/lib/util/a.ts", "export const a = 1\n")
    const { code, text } = await run(cwd, "remove", "@acme/util")
    expect(code).toBe(0)
    expect(text).toBe(
      [
        "@acme/util",
        "  - src/lib/util/a.ts",
        "  ~ src/lib/util/b.ts: yours, kept",
        "kirana-style.lock.json: 1 item(s) removed",
        "",
      ].join("\n")
    )
    expect(exists(cwd, "src/lib/util/a.ts")).toBe(false)
    expect(read(cwd, "src/lib/util/b.ts")).toBe("export const b = 'mine'\n")
    expect(readLockfile(cwd).items).toEqual({})
  })

  it("skips a file the project removed already, and removes an item nothing needs beside one that needs another", async () => {
    const user: Item = {
      ...V1,
      name: "user",
      files: [file("user.ts", "export {}\n")],
      registryDependencies: ["util"],
    }
    const lone: Item = {
      ...V1,
      name: "lone",
      files: [file("lone.ts", "export {}\n")],
    }
    const { cwd } = await installed(
      [V1, user, lone],
      ["@acme/user", "@acme/lone"]
    )
    unlinkSync(path.join(cwd, "src/lib/lone.ts"))
    expect(await run(cwd, "remove", "lone")).toMatchObject({
      code: 0,
      text: "@acme/lone\nkirana-style.lock.json: 1 item(s) removed\n",
    })
  })

  it("refuses an item another installed item needs, or one not installed", async () => {
    const user: Item = {
      name: "user",
      type: "component",
      version: "1.0.0",
      frameworks: {
        react: {
          base: {
            files: [file("user.ts", "export {}\n")],
            registryDependencies: ["util"],
          },
        },
      },
    }
    const { cwd, write } = await installed([V1, user], ["@acme/user"])
    expect(await run(cwd, "remove", "util")).toMatchObject({
      code: 1,
      text: "@acme/user needs @acme/util\nnothing removed\n",
    })
    const full = await installed(
      [
        V1,
        {
          ...V1,
          name: "user2",
          files: [file("user2.ts", "export {}\n")],
          registryDependencies: ["@acme/util"],
        },
      ],
      ["@acme/user2"]
    )
    expect((await run(full.cwd, "remove", "util")).text).toBe(
      "@acme/user2 needs @acme/util\nnothing removed\n"
    )
    expect(await run(cwd, "remove", "@acme/nope")).toMatchObject({
      code: 1,
      text: "@acme/nope: not installed (kirana-style.lock.json)\n",
    })
    write("acme/user.json", "{")
    expect((await run(cwd, "remove", "util")).text).toMatch(/^@acme\/user: /)
    expect((await run(cwd, "remove")).code).toBe(2)
    expect((await run(cwd, "remove", "--force", "util")).code).toBe(2)
    write("kirana-style.lock.json", "{")
    expect((await run(cwd, "remove", "util")).code).toBe(2)
  })
})

describe("update and remove on files the project only reformatted", () => {
  it("writes the registry's change over a file the project only reformatted, and deletes one it removed", async () => {
    const { cwd, write, publish } = await installed([
      util("1.0.0", [...V1.files!, file("util/d.ts", "export const d = 1\n")]),
    ])
    write("src/lib/util/a.ts", "export const a = 1;\n")
    write("src/lib/util/b.ts", "export const b = 1;\n")
    write("src/lib/util/d.ts", "export const d = 1;\n")
    publish(
      util("2.0.0", [
        file("util/a.ts", "export const a = 2\n"),
        file("util/d.ts", "export const d = 1\n"),
      ])
    )
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(text).toBe(
      [
        "@acme/util 1.0.0 → 2.0.0",
        "  + src/lib/util/a.ts: reformatted only, so the registry's is written",
        "  - src/lib/util/b.ts",
        "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
        "kirana-style.lock.json: 1 item(s) recorded",
        "",
      ].join("\n")
    )
    expect(read(cwd, "src/lib/util/a.ts")).toBe("export const a = 2\n")
    expect(exists(cwd, "src/lib/util/b.ts")).toBe(false)
    expect(read(cwd, "src/lib/util/d.ts")).toBe("export const d = 1;\n")
  })

  it("still stops on a file both changed, and on one an older lockfile cannot tell", async () => {
    const { cwd, write, publish } = await installed()
    const lockfile = readLockfile(cwd)
    delete lockfile.items["@acme/util"]!.files["src/lib/util/a.ts"]!.code
    writeLockfile(cwd, lockfile)
    write("src/lib/util/a.ts", "export const a = 1;\n")
    write("src/lib/util/b.ts", "export const b = 'mine'\n")
    publish(V2)
    const { code, text } = await run(cwd, "update", "--no-check")
    expect(code).toBe(1)
    expect(text).toContain(
      "  ! src/lib/util/a.ts: you and the registry both changed it\n"
    )
    expect(text).toContain(
      "  ~ src/lib/util/b.ts: no longer the item's; yours, kept\n"
    )
  })

  it("removes a file the project only reformatted, and keeps one it changed", async () => {
    const { cwd, write } = await installed()
    write("src/lib/util/a.ts", "export const a = 1;")
    write("src/lib/util/b.ts", "export const b = 2\n")
    const { code, text } = await run(cwd, "remove", "util")
    expect(code).toBe(0)
    expect(text).toContain("  - src/lib/util/a.ts\n")
    expect(text).toContain("  ~ src/lib/util/b.ts: yours, kept\n")
    expect(exists(cwd, "src/lib/util/a.ts")).toBe(false)
  })
})

describe("kirana-style ui update runs the project's formatter on what it wrote", () => {
  /** `ui update` whose Prettier rewrites single quotes in the files it is given as double ones. */
  async function formatting(cwd: string, ...argv: string[]) {
    let text = ""
    const ran: string[] = []
    const exit = await main(
      ["update", ...argv],
      cwd,
      (chunk) => void (text += chunk),
      {
        run: (words, where, command = words.join(" ")) => {
          ran.push(command)
          if (command.includes("prettier"))
            for (const name of words.filter((word) => /\.\w+$/.test(word))) {
              const at = path.join(where, name)
              writeFileSync(at, readFileSync(at, "utf8").replaceAll("'", '"'))
            }
          return 0
        },
      }
    )
    return { code: exit, text, ran }
  }
  const quoted = util("2.0.0", [
    file("util/a.ts", "export const a = 'two'\n"),
    file("util/c.ts", "export const c = 'one'\n"),
  ])
  async function withPrettier() {
    const project = await installed()
    project.write(
      "package.json",
      JSON.stringify({
        dependencies: { react: "19" },
        devDependencies: { prettier: "^3" },
      })
    )
    project.write("node_modules/prettier/package.json", "{}")
    project.publish(quoted)
    return project
  }

  it("formats the files it wrote, before the lockfile records them", async () => {
    const { cwd } = await withPrettier()
    const { code, text, ran } = await formatting(cwd, "--no-check")
    expect(code).toBe(0)
    expect(ran).toContain(
      "npx prettier --write --ignore-unknown src/lib/util/a.ts src/lib/util/c.ts"
    )
    expect(text).toContain(
      "format: npx prettier --write --ignore-unknown on 2 file(s)\nkirana-style.lock.json: 1 item(s) recorded\n"
    )
    expect(read(cwd, "src/lib/util/a.ts")).toBe('export const a = "two"\n')
    expect(
      readLockfile(cwd).items["@acme/util"]!.files["src/lib/util/a.ts"]!.written
    ).toBe(hashOf('export const a = "two"\n'))
    // Laid out as the project has it, the files read as installed: nothing left to update.
    expect((await run(cwd, "outdated")).code).toBe(0)
  })

  it("runs no formatter with --no-format", async () => {
    const { cwd } = await withPrettier()
    const { code, ran } = await formatting(cwd, "--no-check", "--no-format")
    expect(code).toBe(0)
    expect(ran.some((command) => command.includes("prettier"))).toBe(false)
    expect(read(cwd, "src/lib/util/a.ts")).toBe("export const a = 'two'\n")
  })
})
