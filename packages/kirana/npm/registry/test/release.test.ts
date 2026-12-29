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

import { afterAll, describe, expect, it } from "vite-plus/test"

import { hashOf, main } from "../src/index.ts"
import type { Item } from "../src/index.ts"
import { isLater, startOf, version } from "../src/version.ts"
import { membersOf } from "../src/workspace.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-release-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const own = await version()

/** A module of `lib`, built for the Kirana releases `kirana` names, if any. */
const lib = (
  name: string,
  kirana?: string,
  content = "export const a = 1\n",
  more: Partial<Item> = {}
): Item => ({
  name,
  type: "lib",
  version: "1.0.0",
  ...(kirana === undefined ? {} : { kirana }),
  files: [{ path: `${name}.ts`, type: "lib", content, hash: hashOf(content) }],
  ...more,
})

const OLD = { "@kirana-style/core": own }
const OLD_DEV = { "kirana-style": own, "@kirana-style/vite": `^${own}` }

/** The files of a project that installs from `@acme`, a registry in the folder `acme`. */
const files = (
  packageJson: object = { dependencies: OLD, devDependencies: OLD_DEV }
): Record<string, unknown> => ({
  "package.json": packageJson,
  "tsconfig.json": { compilerOptions: { paths: { "@/*": ["./src/*"] } } },
  "kirana.config.json": { ui: { registries: { "@acme": "acme/{name}.json" } } },
})

/** Writes files, as JSON unless they are text, from a folder of its own. */
function folder(contents: Record<string, unknown>): string {
  const cwd = mkdtempSync(path.join(root, "project-"))
  for (const [name, content] of Object.entries(contents)) {
    const at = path.join(cwd, name)
    mkdirSync(path.dirname(at), { recursive: true })
    writeFileSync(
      at,
      typeof content === "string" ? content : JSON.stringify(content)
    )
  }
  return cwd
}

/** The registry in `cwd` publishes these items. */
function publish(cwd: string, ...items: Item[]): void {
  mkdirSync(path.join(cwd, "acme"), { recursive: true })
  for (const item of items)
    writeFileSync(
      path.join(cwd, "acme", `${item.name}.json`),
      JSON.stringify(item)
    )
}

/** `ui <argv…>` in `cwd`, its commands not run: the exit code, the output's lines, the commands. */
async function ui(cwd: string, ...argv: string[]) {
  let text = ""
  const commands: string[] = []
  const code = await main(argv, cwd, (chunk) => void (text += chunk), {
    run: (words) => (commands.push(words.join(" ")), 0),
  })
  return { code, lines: text.split("\n").slice(0, -1), commands }
}

const needs = (release: string, ...keys: string[]) =>
  `built for Kirana ${release} or later, and this project has ${own}: ${keys.join(", ")}`
const REFUSED = "nothing written; --allow-newer writes them all the same"
const first = (commands: string) => `to update Kirana first: ${commands}`

describe("KRN-DX-038 the release a range starts at", () => {
  it("is its first version, an upper bound aside, and none where it names none", () => {
    for (const [range, start] of [
      ["0.5.0", "0.5.0"],
      ["^1.2.3", "1.2.3"],
      [">=0.4.12", "0.4.12"],
      [">= 0.4.12 <0.6", "0.4.12"],
      ["<0.6 >=0.4.12", "0.4.12"],
      ["0.4.1 - 0.5.0", "0.4.1"],
      ["^0.5", "0.5.0"],
      ["1.x", "1.0.0"],
      ["<0.4.0 || >=0.4.12", "0.4.12"],
      ["< 1.0 0.4.12", "0.4.12"],
      ["<=0.4.11-beta.2 ^0.5.0", "0.5.0"],
      ["0.5.0-beta.1", "0.5.0-beta.1"],
      ["<10.5.0", undefined],
      ["<=1.0.0", undefined],
      ["latest", undefined],
      ["*", undefined],
      ["", undefined],
      ["workspace:^1.0.0", undefined],
      ["catalog:react19", undefined],
    ] as const)
      expect([range, startOf(range)]).toEqual([range, start])
  })

  it("is later than another part by part, as numbers", () => {
    for (const [range, than] of [
      ["0.4.13", "0.4.12"],
      ["0.4.10", "0.4.9"],
      ["^0.5", "^0.4.12"],
      [">=1.0.0", "0.99.99"],
    ] as const) {
      expect(isLater(range, than)).toBe(true)
      expect(isLater(than, range)).toBe(false)
    }
    for (const [range, than] of [
      ["0.4.12", "0.4.12"],
      ["0.5.0-beta.1", "0.5.0"],
      ["next", "0.4.12"],
      ["99.0.0", "latest"],
      ["<99.0.0", "0.4.12"],
    ] as const)
      expect(isLater(range, than)).toBe(false)
  })
})

describe("KRN-DX-038 an item built for a later Kirana than the project's", () => {
  it("stops add before it writes, names each release, and gives the update", async () => {
    const cwd = folder(files())
    publish(
      cwd,
      lib("kit", "99.1.0"),
      lib("sx", "^99.2"),
      lib("old", ">=99.0.1"),
      lib("plain"),
      lib("card", "99.1.0", undefined, {
        registryDependencies: ["kit", "sx", "old", "plain"],
      })
    )
    const update = first(
      "npm install --save-exact @kirana-style/core@99.2.0 && npm install --save-exact -D kirana-style@99.2.0 @kirana-style/vite@99.2.0"
    )
    for (const more of [[], ["--dry-run"], ["--overwrite"]]) {
      const { code, lines, commands } = await ui(
        cwd,
        "add",
        "@acme/card",
        ...more
      )
      expect(code).toBe(1)
      expect(lines.slice(-5)).toEqual([
        needs("99.1.0", "@acme/kit", "@acme/card"),
        needs("99.2.0", "@acme/sx"),
        needs("99.0.1", "@acme/old"),
        REFUSED,
        update,
      ])
      expect(commands).toEqual([])
      expect(existsSync(path.join(cwd, "src"))).toBe(false)
      expect(existsSync(path.join(cwd, "kirana-style.lock.json"))).toBe(false)
    }

    const { code, lines } = await ui(
      cwd,
      "add",
      "@acme/card",
      "--allow-newer",
      "--no-check"
    )
    expect(code).toBe(0)
    expect(lines).toContain(needs("99.1.0", "@acme/kit", "@acme/card"))
    expect(lines).not.toContain(REFUSED)
    expect(existsSync(path.join(cwd, "src/lib/card.ts"))).toBe(true)
  })

  it("is an item it writes: not one left as installed, one placed as it is, or one for this release", async () => {
    const cwd = folder(files())
    publish(
      cwd,
      lib("kit", "99.0.0"),
      lib("card", `>=0.4.0 <99`, undefined, { registryDependencies: ["kit"] }),
      lib("own", own)
    )
    const forced = await ui(cwd, "add", "@acme/kit", "--allow-newer")
    expect(forced.code).toBe(0)
    // Needed and installed as its registry has it; then named, its file already the registry's.
    for (const names of [["@acme/card", "@acme/own"], ["@acme/kit"]]) {
      const { code, lines } = await ui(cwd, "add", ...names, "--no-check")
      expect(code).toBe(0)
      expect(lines.join("\n")).not.toContain("built for Kirana")
    }
  })

  it("compares with what the project has installed, where a later command runs", async () => {
    const cwd = folder({
      ...files({
        dependencies: { "@kirana-style/core": "^0.0.1" },
        devDependencies: {
          "kirana-style": "^0.0.1",
          "@kirana-style/vite": own,
        },
      }),
      "node_modules/@kirana-style/core/package.json": { version: "0.0.2" },
      "node_modules/kirana-style/package.json": { version: "0.0.1" },
    })
    publish(cwd, lib("kit", own), lib("old", "0.0.1"))
    const { code, lines } = await ui(cwd, "add", "@acme/kit")
    expect(code).toBe(1)
    expect(lines.slice(-3)).toEqual([
      `built for Kirana ${own} or later, and this project has 0.0.1: @acme/kit`,
      REFUSED,
      first(
        `npm install --save-exact @kirana-style/core@${own} && npm install --save-exact -D kirana-style@${own}`
      ),
    ])
    expect((await ui(cwd, "add", "@acme/old", "--no-check")).code).toBe(0)
  })

  it("stops update, for an item it changes and for one newly needed", async () => {
    const cwd = folder(files({}))
    publish(cwd, lib("kit"), lib("sx"))
    expect((await ui(cwd, "add", "@acme/kit", "@acme/sx")).code).toBe(0)
    publish(
      cwd,
      lib("kit", "99.0.0", "export const a = 2\n", {
        version: "1.1.0",
        registryDependencies: ["new"],
      }),
      lib("new", "99.0.0"),
      // Nothing of it changes here: its version alone is recorded.
      lib("sx", "99.0.0", undefined, { version: "1.1.0" })
    )
    const { code, lines } = await ui(cwd, "update")
    expect(code).toBe(1)
    expect(lines.slice(-3)).toEqual([
      needs("99.0.0", "@acme/kit", "@acme/new"),
      REFUSED,
      // The project lists none of Kirana's packages, so the command itself is what is behind.
      first("run it with @kirana-style/registry@99.0.0"),
    ])
    const kit = path.join(cwd, "src/lib/kit.ts")
    expect(readFileSync(kit, "utf8")).toBe("export const a = 1\n")
    expect((await ui(cwd, "update", "--allow-newer", "--no-check")).code).toBe(
      0
    )
    expect(readFileSync(kit, "utf8")).toBe("export const a = 2\n")
  })

  it("stops init, with a design system of a later release", async () => {
    const cwd = folder({
      ...files({ dependencies: { react: "^19.0.0" } }),
      "kirana.config.json": { ui: {} },
    })
    publish(cwd, lib("kit", "99.0.0", undefined, { type: "design-system" }))
    const argv = [
      "init",
      "--registry",
      "@acme=acme/{name}.json",
      "--design",
      "@acme/kit",
      "--no-check",
    ]
    const before = readFileSync(path.join(cwd, "kirana.config.json"), "utf8")
    const { code, lines } = await ui(cwd, ...argv)
    expect(code).toBe(1)
    expect(lines.slice(-3)).toEqual([
      needs("99.0.0", "@acme/kit"),
      REFUSED,
      first("run it with @kirana-style/registry@99.0.0"),
    ])
    expect(readFileSync(path.join(cwd, "kirana.config.json"), "utf8")).toBe(
      before
    )
    expect((await ui(cwd, ...argv, "--allow-newer")).code).toBe(0)
  })
})

describe("KRN-DX-028 the packages of Kirana's an item brings", () => {
  const STATES = "@kirana-style/states"
  /** An item that needs a package of Kirana's, at the release its registry was built with. */
  const kit = (built: string, more: Partial<Item> = {}) =>
    lib("kit", ">=0.0.1", undefined, {
      dependencies: { [STATES]: built, nanoid: "^5.0.0" },
      ...more,
    })
  const installs = (release: string) => [
    `npm install --save-exact ${STATES}@${release}`,
    "npm install nanoid@^5.0.0",
  ]

  it("are installed at the project's release, exactly, and the others as named", async () => {
    for (const [packageJson, installed, release] of [
      // At this one, whether the registry was built with a later release or an earlier one.
      [{ dependencies: OLD }, own, own],
      [{ dependencies: OLD }, undefined, own],
      // At an earlier one the project has installed, whatever it lists.
      [{ dependencies: OLD }, "0.0.1", "0.0.1"],
      // Not installed: at the one it lists, where that is one version.
      [{ dependencies: { "@kirana-style/core": "0.0.2" } }, undefined, "0.0.2"],
      [{ dependencies: { "@kirana-style/core": "^0.0.2" } }, undefined, own],
      [{ dependencies: { "@kirana-style/core": "catalog:" } }, undefined, own],
      [{}, undefined, own],
    ] as const)
      for (const built of ["99.0.0", "0.0.1", "^0.0.1"]) {
        const cwd = folder({
          ...files(packageJson),
          ...(installed === undefined
            ? {}
            : {
                "node_modules/@kirana-style/core/package.json": {
                  version: installed,
                },
              }),
        })
        publish(cwd, kit(built))
        const { code, lines, commands } = await ui(
          cwd,
          "add",
          "@acme/kit",
          "--no-check"
        )
        expect(code).toBe(0)
        expect(commands).toEqual(installs(release))
        expect(lines.filter((line) => line.startsWith("packages:"))).toEqual(
          installs(release).map((line) => `packages: ${line}`)
        )
      }
  })

  it("are left where the project lists them, whatever release it lists", async () => {
    const cwd = folder(files({ dependencies: { [STATES]: "0.0.1" } }))
    publish(cwd, kit("99.0.0"))
    const { commands } = await ui(cwd, "add", "@acme/kit", "--no-check")
    expect(commands).toEqual(["npm install nanoid@^5.0.0"])
  })

  it("are at it in an update that newly needs one", async () => {
    const cwd = folder(
      files({ dependencies: { "@kirana-style/core": "0.0.2" } })
    )
    publish(cwd, lib("kit", ">=0.0.1"))
    expect((await ui(cwd, "add", "@acme/kit", "--no-check")).commands).toEqual(
      []
    )
    publish(cwd, kit("99.0.0", { version: "1.1.0" }))
    const { code, commands } = await ui(cwd, "update", "--no-check")
    expect(code).toBe(0)
    expect(commands).toEqual(installs("0.0.2"))
  })

  it("are at it in init, with the ones of its own it adds", async () => {
    const cwd = folder({
      ...files({
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.0.2" },
      }),
      "kirana.config.json": { ui: {} },
    })
    publish(cwd, kit("99.0.0", { type: "design-system" }))
    const { code, commands } = await ui(
      cwd,
      "init",
      "--registry",
      "@acme=acme/{name}.json",
      "--design",
      "@acme/kit",
      "--no-check"
    )
    expect(code).toBe(0)
    expect(commands).toEqual([
      `npm install --save-exact ${STATES}@0.0.2`,
      "npm install --save-exact -D kirana-style@0.0.2 @kirana-style/registry@0.0.2",
      "npm install nanoid@^5.0.0",
    ])
  })
})

describe("KRN-DX-038 the update of a workspace", () => {
  /** A workspace whose app installs into `packages/ui`, each package.json as given. */
  function workspace(top: object, web: object, kit: object): string {
    const cwd = folder({
      "package.json": { private: true, workspaces: ["apps/*"], ...top },
      "bun.lock": "",
      "apps/web/package.json": web,
      "apps/web/kirana.config.json": {
        ui: { workspace: "../../packages/ui" },
      },
      ...Object.fromEntries(
        Object.entries(files({ name: "@workspace/ui", ...kit })).map(
          ([name, content]) => [`packages/ui/${name}`, content]
        )
      ),
      "packages/ui/tsconfig.json": {
        compilerOptions: {
          paths: { "@workspace/ui/*": ["./src/*"], "@/*": ["./src/*"] },
        },
      },
    })
    publish(path.join(cwd, "packages/ui"), lib("kit", "99.0.0"))
    return path.join(cwd, "apps/web")
  }

  it("is each package.json's that lists an earlier one, and ends where it starts", async () => {
    const app = workspace(
      { devDependencies: { "kirana-style": own } },
      { devDependencies: { ...OLD_DEV, react: "^19.0.0" } },
      { dependencies: OLD }
    )
    const { code, lines } = await ui(app, "add", "@acme/kit")
    expect(code).toBe(1)
    expect(lines.at(-1)).toBe(
      first(
        "cd ../.. && bun add --exact -d kirana-style@99.0.0 && cd packages/ui && bun add --exact @kirana-style/core@99.0.0 && cd ../../apps/web && bun add --exact -d kirana-style@99.0.0 @kirana-style/vite@99.0.0"
      )
    )
  })

  it("is another app's too, which compiles the same package", async () => {
    const app = workspace(
      { workspaces: { packages: ["apps/*", "packages/*"] } },
      { devDependencies: { "kirana-style": own } },
      { dependencies: OLD }
    )
    const top = path.join(app, "../..")
    for (const [name, packageJson] of [
      ["apps/admin", { devDependencies: { "@kirana-style/vite": own } }],
      ["apps/docs", { devDependencies: { "@kirana-style/vite": "99.0.0" } }],
      ["apps/plain", { dependencies: { react: "^19.0.0" } }],
      ["tools/old", { devDependencies: OLD_DEV }],
    ] as const) {
      mkdirSync(path.join(top, name), { recursive: true })
      writeFileSync(
        path.join(top, name, "package.json"),
        JSON.stringify(packageJson)
      )
    }
    expect((await ui(app, "add", "@acme/kit")).lines.at(-1)).toBe(
      first(
        "cd ../admin && bun add --exact -d @kirana-style/vite@99.0.0 && cd ../../packages/ui && bun add --exact @kirana-style/core@99.0.0 && cd ../../apps/web && bun add --exact -d kirana-style@99.0.0"
      )
    )
    // From the package's own folder, it ends there.
    expect(
      (await ui(path.join(top, "packages/ui"), "add", "@acme/kit")).lines.at(-1)
    ).toBe(
      first(
        "cd ../../apps/admin && bun add --exact -d @kirana-style/vite@99.0.0 && cd ../web && bun add --exact -d kirana-style@99.0.0 && cd ../../packages/ui && bun add --exact @kirana-style/core@99.0.0"
      )
    )
  })

  it("names what a catalog sets, to change by hand", async () => {
    const catalog = workspace(
      { devDependencies: { "kirana-style": "catalog:" } },
      { devDependencies: { "kirana-style": "catalog:" } },
      { dependencies: { "@kirana-style/core": "catalog:kirana" } }
    )
    expect((await ui(catalog, "add", "@acme/kit")).lines.at(-1)).toBe(
      first(
        "@kirana-style/core, kirana-style at 99.0.0 in the workspace's catalog, by hand"
      )
    )
    const mixed = workspace(
      {},
      { devDependencies: { "kirana-style": own } },
      { dependencies: { "@kirana-style/core": "catalog:" } }
    )
    expect((await ui(mixed, "add", "@acme/kit")).lines.at(-1)).toBe(
      first(
        "bun add --exact -d kirana-style@99.0.0; @kirana-style/core at 99.0.0 in the workspace's catalog, by hand"
      )
    )
  })
})

describe("KRN-DX-038 the packages of a workspace", () => {
  /** The packages found under a root with these files, among the same folders each time. */
  const members = (top: Record<string, unknown>) => {
    const cwd = folder({
      ...Object.fromEntries(
        [
          "apps/web",
          "apps/web/e2e",
          "apps/web/node_modules/dep",
          "apps/api-v1.0",
          "apps/.hidden",
          "libs/build",
          "libs/web-kit",
          "site",
        ].map((name) => [`${name}/package.json`, {}])
      ),
      "apps/notes/readme.md": "no package\n",
      ...top,
    })
    return membersOf(cwd).map(
      (directory) =>
        path.relative(cwd, directory).split(path.sep).join("/") || "."
    )
  }
  const listed = (...workspaces: string[]) =>
    members({ "package.json": { workspaces } })

  it("are those package.json's patterns name, without what one leaves out", () => {
    expect(listed("site", "./libs/*/", "gone", "gone/*")).toEqual([
      "libs/build",
      "libs/web-kit",
      "site",
    ])
    expect(listed("apps/*", "apps/web")).toEqual(["apps/api-v1.0", "apps/web"])
    expect(listed("apps/**", "!apps/api-*")).toEqual([
      "apps/web",
      "apps/web/e2e",
    ])
    expect(listed("{apps,libs}/web*")).toEqual(["apps/web", "libs/web-kit"])
    expect(listed("apps/api-v1.*", "libs/{web", "apps/we{b")).toEqual([
      "apps/api-v1.0",
    ])
    expect(members({ "package.json": { workspaces: {} } })).toEqual([])
    expect(members({ "package.json": {} })).toEqual([])
  })

  it("are those pnpm-workspace.yaml lists, however it writes them", () => {
    const yaml = (text: string) =>
      members({
        "package.json": { workspaces: ["site"] },
        "pnpm-workspace.yaml": text,
      })
    expect(
      yaml(
        [
          "# apps/web",
          "catalog:",
          "  react: ^19.0.0",
          "packages:",
          "  # the apps",
          '  - "apps/*" # but one',
          "  - '!apps/api-v1.0'",
          "",
          "  - libs/web-kit",
          "  - .",
          "onlyBuiltDependencies:",
          "  - site",
          "",
        ].join("\n")
      )
    ).toEqual([".", "apps/web", "libs/web-kit"])
    expect(yaml("packages:\r\n- site\r\n- libs/*\r\n")).toEqual([
      "libs/build",
      "libs/web-kit",
      "site",
    ])
    expect(yaml('packages: ["apps/web", site]\n')).toEqual(["apps/web", "site"])
    expect(yaml("nodeLinker: hoisted\n")).toEqual([])
  })
})
