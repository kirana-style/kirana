import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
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

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-status-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (where: string, content: string): RegistryFile => ({
  path: where,
  type: "lib",
  content,
  hash: hashOf(content),
})

const item = (version: string, files: RegistryFile[]): Item => ({
  name: "util",
  type: "lib",
  version,
  files,
})

const V1 = item("1.0.0", [
  file("util/a.ts", "export const a = 1\n"),
  file("util/b.ts", "export const b = 1\n"),
])

/** A project with `@acme/util` installed at V1, and the registry then holding `next`. */
async function installed(next?: Item) {
  const cwd = mkdtempSync(path.join(root, "project-"))
  const write = (name: string, text: string) => {
    mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
    writeFileSync(path.join(cwd, name), text)
  }
  write("package.json", "{}")
  write(
    "tsconfig.json",
    '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }'
  )
  write(
    "kirana.config.json",
    '{ "ui": { "registries": { "@acme": "acme/{name}.json" } } }'
  )
  write("acme/util.json", JSON.stringify(V1))
  expect((await run(cwd, "add", "@acme/util", "--no-check")).code).toBe(0)
  if (next) write("acme/util.json", JSON.stringify(next))
  return { cwd, write }
}

async function run(cwd: string, ...argv: string[]) {
  let text = ""
  const code = await main(argv, cwd, (chunk) => void (text += chunk), {
    run: () => 0,
  })
  return { code, text }
}

describe("KRN-DX-030 kirana-style ui outdated and diff", () => {
  it("say every item is up to date, and the files as installed", async () => {
    const { cwd } = await installed()
    expect(await run(cwd, "outdated")).toEqual({
      code: 0,
      text: "1 item(s), all up to date\n",
    })
    expect(await run(cwd, "diff")).toEqual({
      code: 0,
      text: "1 item(s), no differences\n",
    })
    // The project's own edit, the registry unchanged: shown, and not outdated.
    writeFileSync(
      path.join(cwd, "src/lib/util/a.ts"),
      "export const a = 'mine'\n"
    )
    expect((await run(cwd, "diff")).text).toContain(
      "@acme/util: src/lib/util/a.ts: the project changed it\n"
    )
    expect((await run(cwd, "outdated")).code).toBe(0)
  })

  it("tell a registry's new version from a change under the same version", async () => {
    const changed = item("1.1.0", [
      file("util/a.ts", "export const a = 2\n"),
      file("util/c.ts", "export const c = 1\n"),
    ])
    const { cwd } = await installed(changed)
    expect(await run(cwd, "outdated")).toEqual({
      code: 1,
      text: "@acme/util 1.0.0 → 1.1.0 (3 file(s) changed)\n",
    })
    const { cwd: inPlace } = await installed({ ...changed, version: "1.0.0" })
    expect((await run(inPlace, "outdated", "@acme/util")).text).toBe(
      "@acme/util 1.0.0: 3 file(s) changed under the same version, which update refuses\n"
    )
  })

  it("count an item whose new version changes nothing here, and do not call it behind", async () => {
    // One document serves every framework and base, so its version moves for another's files.
    const versionOnly = await installed({ ...V1, version: "1.0.1" })
    expect(await run(versionOnly.cwd, "outdated")).toEqual({
      code: 0,
      text: "1 item(s), all up to date\n1 item(s) have a new version that changes nothing here; kirana-style ui update records it\n",
    })
    // A package the project does not list, or an item it has not installed, is something to update.
    const needsPackage = await installed({
      ...V1,
      version: "1.0.1",
      dependencies: { clsx: "^2.0.0" },
    })
    expect(await run(needsPackage.cwd, "outdated")).toEqual({
      code: 1,
      text: "@acme/util 1.0.0 → 1.0.1\n",
    })
    const needsItem = await installed({
      ...V1,
      version: "1.0.1",
      registryDependencies: ["other"],
    })
    expect(await run(needsItem.cwd, "outdated")).toEqual({
      code: 1,
      text: "@acme/util 1.0.0 → 1.0.1\n",
    })
  })

  it("show what the registry and the project changed, as lines", async () => {
    const changed = item("1.1.0", [
      file("util/a.ts", "export const a = 2\n"),
      file("util/c.ts", "export const c = 1\n"),
    ])
    const { cwd, write } = await installed(changed)
    write("src/lib/util/b.ts", "export const b = 'mine'\n")
    const { code, text } = await run(cwd, "diff")
    expect(code).toBe(0)
    expect(text).toContain(
      "@acme/util: src/lib/util/a.ts: the registry changed it\n--- src/lib/util/a.ts\n- export const a = 1\n+ export const a = 2\n"
    )
    expect(text).toContain(
      "@acme/util: src/lib/util/c.ts: the registry added it\n+++ src/lib/util/c.ts (new)\n+ export const c = 1\n+\n"
    )
    expect(text).toContain(
      "@acme/util: src/lib/util/b.ts: the registry removed it, the project changed it\n"
    )
    // A file of the project's own where the registry now adds one.
    write("src/lib/util/c.ts", "export const c = 'mine'\n")
    expect((await run(cwd, "diff")).text).toContain(
      "src/lib/util/c.ts: the registry added it, the project changed it\n"
    )
    unlinkSync(path.join(cwd, "src/lib/util/a.ts"))
    expect((await run(cwd, "diff")).text).toContain(
      "src/lib/util/a.ts: the registry changed it, the project removed it\n"
    )
  })

  it("read an item again for the framework and base it was installed with", async () => {
    const marked = (version: string, content: string): Item => ({
      name: "util",
      type: "component",
      version,
      frameworks: {
        react: {
          base: { files: [file("util/a.tsx", content)] },
          aria: { files: [file("util/a.tsx", "aria\n")] },
        },
      },
    })
    const cwd = mkdtempSync(path.join(root, "project-"))
    for (const [name, text] of Object.entries({
      "package.json": '{ "dependencies": { "react": "19" } }',
      "tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      "kirana.config.json":
        '{ "ui": { "base": "base", "registries": { "@acme": "acme/{name}.json" } } }',
      "acme/util.json": JSON.stringify(marked("1.0.0", "base\n")),
    })) {
      mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
      writeFileSync(path.join(cwd, name), text)
    }
    expect((await run(cwd, "add", "@acme/util", "--no-check")).code).toBe(0)
    writeFileSync(
      path.join(cwd, "acme/util.json"),
      JSON.stringify(marked("2.0.0", "base, again\n"))
    )
    expect((await run(cwd, "diff")).text).toContain("+ base, again\n")
  })

  it("name an item that is not installed or cannot be read, and stop on settings they cannot use", async () => {
    const { cwd, write } = await installed()
    expect(await run(cwd, "outdated", "@acme/other")).toEqual({
      code: 1,
      text: "@acme/other: is not installed (kirana-style.lock.json)\n",
    })
    write("acme/util.json", "{")
    expect((await run(cwd, "diff", "util")).code).toBe(1)
    expect((await run(cwd, "diff", "--all")).text).toBe(
      "kirana-style ui diff: unknown option --all\n"
    )
    expect((await run(cwd, "outdated", "--all")).code).toBe(2)
    write("kirana-style.lock.json", "{")
    for (const command of ["outdated", "diff"])
      expect((await run(cwd, command)).code).toBe(2)
    expect(readFileSync(path.join(cwd, "src/lib/util/a.ts"), "utf8")).toBe(
      "export const a = 1\n"
    )
  })
})

describe("outdated and diff on a file the project only reformatted", () => {
  it("read it as installed, and say so beside the registry's change", async () => {
    const { cwd, write } = await installed()
    write("src/lib/util/a.ts", "export const a = 1;")
    expect(await run(cwd, "diff")).toEqual({
      code: 0,
      text: "1 item(s), no differences\n",
    })
    expect((await run(cwd, "outdated")).code).toBe(0)
    const next = item("1.1.0", [
      file("util/a.ts", "export const a = 2\n"),
      file("util/b.ts", "export const b = 1\n"),
    ])
    write("acme/util.json", JSON.stringify(next))
    expect((await run(cwd, "diff")).text).toContain(
      "@acme/util: src/lib/util/a.ts: the registry changed it, the project reformatted it\n"
    )
    // Once `add` kept it, the lockfile records the project's text, and its code as installed.
    write("acme/util.json", JSON.stringify(V1))
    expect((await run(cwd, "add", "@acme/util", "--no-check")).text).toContain(
      "  ~ src/lib/util/a.ts\n"
    )
    expect(
      readLockfile(cwd).items["@acme/util"]!.files["src/lib/util/a.ts"]!.written
    ).toBe(hashOf("export const a = 1;"))
    expect((await run(cwd, "diff")).text).toBe("1 item(s), no differences\n")
  })

  it("read an older lockfile, without code hashes, through the file installing writes", async () => {
    const { cwd, write } = await installed()
    const lockfile = readLockfile(cwd)
    for (const entry of Object.values(lockfile.items["@acme/util"]!.files))
      delete entry.code
    writeLockfile(cwd, lockfile)
    write("src/lib/util/a.ts", "export const a = 1;")
    expect((await run(cwd, "diff")).text).toBe("1 item(s), no differences\n")
    // With the registry's file changed, what was written is not known: the project's reads as changed.
    write(
      "acme/util.json",
      JSON.stringify(
        item("1.1.0", [
          file("util/a.ts", "export const a = 2\n"),
          file("util/b.ts", "export const b = 1\n"),
        ])
      )
    )
    expect((await run(cwd, "diff")).text).toContain(
      "@acme/util: src/lib/util/a.ts: the registry changed it, the project changed it\n"
    )
  })
})

describe("KRN-DX-030 a command on installed items at a workspace's root", () => {
  /** A workspace: `packages/ui` with `@acme/util` installed, and an app for each name. */
  async function workspace(...apps: string[]) {
    const { cwd: ui, write } = await installed(
      item("1.1.0", [file("util/a.ts", "export const a = 2\n"), V1.files![1]!])
    )
    write("package.json", '{ "name": "@workspace/ui" }')
    // An app reads the package by its name, the package itself by its own alias.
    write(
      "tsconfig.json",
      '{ "compilerOptions": { "paths": { "@/*": ["./src/*"], "@workspace/ui/*": ["./src/*"] } } }'
    )
    const top = mkdtempSync(path.join(root, "workspace-"))
    mkdirSync(path.join(top, "packages"))
    renameSync(ui, path.join(top, "packages/ui"))
    writeFileSync(
      path.join(top, "package.json"),
      '{ "workspaces": ["apps/*", "packages/*"] }'
    )
    for (const app of apps) {
      mkdirSync(path.join(top, "apps", app), { recursive: true })
      writeFileSync(
        path.join(top, "apps", app, "kirana.config.json"),
        '{ "ui": { "workspace": "../../packages/ui" } }'
      )
      writeFileSync(path.join(top, "apps", app, "package.json"), "{}")
    }
    return top
  }
  const BEHIND = "@acme/util 1.0.0 → 1.1.0 (1 file(s) changed)\n"

  it("reads the one project below that has items installed, and names it", async () => {
    // Through its app, as the package alone, and for two apps that share it.
    for (const apps of [["web"], [], ["docs", "web"]]) {
      const top = await workspace(...apps)
      expect(await run(top, "outdated")).toEqual({
        code: 1,
        text: `in packages/ui\n${BEHIND}`,
      })
    }
  })

  it("runs from a root that lists kirana-style alone, with the package the app has", async () => {
    const top = await workspace("web")
    // As a package manager that does not hoist leaves it.
    const modules = path.join(top, "apps/web/node_modules/@kirana-style")
    mkdirSync(modules, { recursive: true })
    symlinkSync(
      path.join(import.meta.dirname, ".."),
      path.join(modules, "registry"),
      "junction"
    )
    const bin = path.join(import.meta.dirname, "../../cli/bin/kirana-style.ts")
    const ui = (...argv: string[]) => {
      const { status, stdout } = spawnSync(
        process.execPath,
        [bin, "ui", ...argv],
        { cwd: top, encoding: "utf8" }
      )
      return { code: status, text: stdout }
    }
    expect(ui("outdated")).toEqual({
      code: 1,
      text: `in packages/ui\n${BEHIND}`,
    })
    for (const [command, code] of [
      [["diff"], 0],
      [["update", "--dry-run"], 0],
      [["remove", "@acme/util", "--dry-run"], 0],
      // Nothing here has a design to change: the command says so, of the project below.
      [["preset", "k0"], 1],
    ] as const) {
      const ran = ui(...command)
      expect(ran.text).toMatch(/^in packages\/ui\n/)
      expect(ran.code).toBe(code)
    }
    // Any other command reads the folder it runs in.
    expect(ui("add", "@acme/util").text).toContain("run it in apps/web")
  })

  it("updates and compares that project too", async () => {
    const top = await workspace("web")
    expect((await run(top, "diff")).text).toMatch(
      /^in packages\/ui\n@acme\/util: src\/lib\/util\/a\.ts: the registry changed it\n/
    )
    expect((await run(top, "update", "--no-check")).code).toBe(0)
    expect(
      readFileSync(path.join(top, "packages/ui/src/lib/util/a.ts"), "utf8")
    ).toBe("export const a = 2\n")
    expect(await run(top, "outdated")).toEqual({
      code: 0,
      text: "in packages/ui\n1 item(s), all up to date\n",
    })
  })

  it("finds the package outside the folder it runs in, through the first of its apps", async () => {
    const top = await workspace("docs", "web")
    expect(await run(path.join(top, "apps"), "outdated")).toEqual({
      code: 1,
      text: BEHIND,
    })
  })

  it("stops where several projects below have items, and says where to run it", async () => {
    const top = await workspace("web")
    renameSync(
      path.join(await workspace(), "packages/ui"),
      path.join(top, "packages/kit")
    )
    expect(await run(top, "outdated")).toEqual({
      code: 2,
      text: "kirana-style ui outdated: 2 projects are under this folder (packages/kit, packages/ui): run it in one of them\n",
    })
  })

  it("loads no configuration that has nothing to do with installed items", async () => {
    const top = await workspace()
    mkdirSync(path.join(top, "examples/one"), { recursive: true })
    writeFileSync(path.join(top, "examples/one/kirana.config.json"), "{")
    expect((await run(top, "outdated")).text).toBe(`in packages/ui\n${BEHIND}`)
    writeFileSync(path.join(top, "packages/ui/kirana.config.json"), "{")
    const failed = await run(top, "outdated")
    expect(failed.code).toBe(2)
    expect(failed.text).toContain("packages/ui/kirana.config.json")
  })

  it("passes over an app whose package has no items installed", async () => {
    const top = await workspace("web")
    rmSync(path.join(top, "packages/ui/kirana-style.lock.json"))
    expect(await run(top, "outdated")).toEqual({
      code: 0,
      text: "0 item(s), all up to date\n",
    })
  })

  it("keeps to a folder that has a lockfile and no configuration", async () => {
    const top = await workspace()
    writeLockfile(top, { lockfileVersion: 1, items: {} })
    expect(await run(top, "outdated")).toEqual({
      code: 0,
      text: "0 item(s), all up to date\n",
    })
  })
})
