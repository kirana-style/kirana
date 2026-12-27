import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import { cmdWord, formatWritten, pathArgument, runProgram } from "../src/add.ts"
import { buildRegistry } from "../src/build.ts"
import { check, hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { ICON_DATA, LUCIDE_ANGULAR } from "../src/inline-icons.ts"
import { readLockfile, writeLockfile } from "../src/lockfile.ts"
import {
  aliasDirectory,
  formatterOf,
  frameworkOf,
  readProject,
} from "../src/project.ts"
import type { Project } from "../src/project.ts"
import type { Item, Locked, RegistryFile } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-add-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (
  where: string,
  type: RegistryFile["type"],
  content: string,
  target?: string
): RegistryFile => ({
  path: where,
  type,
  content,
  hash: hashOf(content),
  ...(target === undefined ? {} : { target }),
})

/** A design system, the React-only helper its markup imports, and a component on two bases. */
const KIT: Item = {
  name: "kit",
  type: "design-system",
  version: "1.0.0",
  dependencies: { "@kirana-style/core": "^0.3.2" },
  files: [
    file("kit/axes.ts", "lib", "export const axes = {}\n"),
    file("globals.css", "file", ":root {}\n", "app/globals.css"),
  ],
}
const SX: Item = {
  name: "sx",
  type: "lib",
  version: "1.0.0",
  frameworks: {
    react: { base: { files: [file("sx.ts", "lib", "export type Sx = {}\n")] } },
  },
}
const BUTTON: Item = {
  name: "button",
  type: "component",
  version: "1.2.0",
  registryDependencies: ["kit"],
  styles: [
    file(
      "button.styles.ts",
      "ui",
      'import { axes } from "@/registry/lib/kit/axes"\nexport const button = axes\n'
    ),
  ],
  frameworks: {
    react: {
      base: {
        files: [
          file(
            "button.tsx",
            "ui",
            "import { button } from \"@/registry/ui/button.styles\"\nimport type { Sx } from '@/registry/lib/sx'\nexport const Button = () => button\n"
          ),
        ],
        dependencies: { "@base-ui/react": "^1.9.0" },
        registryDependencies: ["sx"],
      },
      aria: {
        files: [file("button.tsx", "ui", "export const Button = 1\n")],
        dependencies: { "react-aria-components": "^1.22.1" },
      },
    },
    vue: { ark: { files: [file("button/Button.vue", "ui", "<template/>\n")] } },
  },
}

/** A project with a registry `@acme` on disk holding these items, and these settings. */
function project(
  ui: Record<string, unknown> = { base: "base" },
  items: Item[] = [KIT, SX, BUTTON],
  extra: Record<string, string> = {}
): string {
  const directory = mkdtempSync(path.join(root, "project-"))
  const files: Record<string, string> = {
    "package.json": JSON.stringify({
      dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
    }),
    "tsconfig.json":
      '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    "kirana.config.json": JSON.stringify({
      ui: { registries: { "@acme": "acme/{name}.json" }, ...ui },
    }),
    ...Object.fromEntries(
      items.map((item) => [`acme/${item.name}.json`, JSON.stringify(item)])
    ),
    ...extra,
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(directory, name)), { recursive: true })
    writeFileSync(path.join(directory, name), text)
  }
  return directory
}

/** `ui add` in `cwd`: the exit code, the output, and the commands run, alone and with where they ran. */
async function add(cwd: string, ...argv: string[]) {
  let text = ""
  const commands: string[] = []
  const ran: [string, string][] = []
  const code = await main(
    ["add", ...argv],
    cwd,
    (chunk) => void (text += chunk),
    {
      run: (words, where, command = words.join(" ")) => (
        commands.push(command),
        ran.push([command, where]),
        0
      ),
    }
  )
  return { code, text, commands, ran }
}

const read = (cwd: string, name: string) =>
  readFileSync(path.join(cwd, name), "utf8")

describe("the project's formatter, run on what was written", () => {
  const CORE = { react: "^19.0.0", "@kirana-style/core": "0.3.2" }
  /** A project whose package.json is `manifest`, with `installed` under its node_modules. */
  const formatted = (manifest: object, installed: string[] = []) =>
    project(undefined, undefined, {
      "package.json": JSON.stringify(manifest),
      ...Object.fromEntries(
        installed.map((name) => [`node_modules/${name}/package.json`, "{}"])
      ),
    })
  /** `ui add` whose formatter command rewrites its files as `format` says, and exits `status`. */
  async function addFormatting(
    cwd: string,
    format: (name: string, text: string) => string = (_, text) => text,
    status = 0,
    ...argv: string[]
  ) {
    let text = ""
    const ran: [string, string][] = []
    const code = await main(
      ["add", "@acme/button", ...argv],
      cwd,
      (chunk) => void (text += chunk),
      {
        run: (words, where, command = words.join(" ")) => {
          ran.push([command, where])
          if (!/prettier|format/.test(command)) return 0
          for (const name of words.filter((word) => /\.\w+$/.test(word))) {
            const at = path.join(where, name)
            writeFileSync(at, format(name, readFileSync(at, "utf8")))
          }
          return status
        },
      }
    )
    return { code, lines: text.split("\n"), ran }
  }

  it("runs the formatter the project lists on the files written, before the lockfile records them", async () => {
    const cwd = formatted(
      { devDependencies: { prettier: "^3" }, dependencies: CORE },
      ["prettier"]
    )
    // Prettier's quotes: the same code, laid out otherwise.
    const { code, lines, ran } = await addFormatting(cwd, (_, text) =>
      text.replaceAll("'", '"')
    )
    expect(code).toBe(0)
    const command = ran.find(([run]) => run.includes("prettier"))!
    expect(command).toEqual([
      "npx prettier --write --ignore-unknown src/lib/kit/axes.ts app/globals.css src/lib/sx.ts src/components/ui/button.styles.ts src/components/ui/button.tsx",
      cwd,
    ])
    const at = lines.indexOf(
      "format: npx prettier --write --ignore-unknown on 5 file(s)"
    )
    expect(at).toBeGreaterThan(-1)
    expect(lines[at + 1]).toBe("kirana-style.lock.json: 3 item(s) recorded")
    const button = read(cwd, "src/components/ui/button.tsx")
    expect(button).toContain('import type { Sx } from "@/lib/sx"')
    // Recorded as the project has it, so `ui add` reads it as installed, not as an edit.
    expect(
      readLockfile(cwd).items["@acme/button"]!.files[
        "src/components/ui/button.tsx"
      ]!.written
    ).toBe(hashOf(button))
  })

  it("hands the formatter a route file whose path starts with - as a path, not an option", async () => {
    const routes: Item = {
      name: "routes",
      type: "block",
      version: "1.0.0",
      files: [
        file("posts.$postId.tsx", "page", "export default 1\n"),
        file("{-$locale}/[id=integer]/~x.tsx", "page", "export default 2\n"),
        file("card.tsx", "file", "export default 3\n", "-components/card.tsx"),
      ],
    }
    const cwd = project({ aliases: { page: "@/routes" } }, [routes], {
      "package.json": JSON.stringify({
        devDependencies: { prettier: "^3" },
        dependencies: CORE,
      }),
      "node_modules/prettier/package.json": "{}",
    })
    let text = ""
    const ran: (readonly string[])[] = []
    const code = await main(
      ["add", "@acme/routes", "--no-check"],
      cwd,
      (chunk) => void (text += chunk),
      { run: (words) => (ran.push(words), 0) }
    )
    expect({ code, text }).toMatchObject({ code: 0 })
    expect(text).toContain("  + -components/card.tsx\n")
    expect(ran).toEqual([
      [
        "npx",
        "prettier",
        "--write",
        "--ignore-unknown",
        "src/routes/posts.$postId.tsx",
        "src/routes/{-$locale}/[id=integer]/~x.tsx",
        "./-components/card.tsx",
      ],
    ])
    expect(read(cwd, "-components/card.tsx")).toBe("export default 3\n")
    expect(Object.keys(readLockfile(cwd).items["@acme/routes"]!.files)).toEqual(
      [
        "-components/card.tsx",
        "src/routes/posts.$postId.tsx",
        "src/routes/{-$locale}/[id=integer]/~x.tsx",
      ]
    )
  })

  it("writes a relative path that starts with - as ./-…, and any other as it is", () => {
    expect(pathArgument("-components/card.tsx")).toBe("./-components/card.tsx")
    expect(pathArgument("--plugin")).toBe("./--plugin")
    expect(pathArgument("src/-components/card.tsx")).toBe(
      "src/-components/card.tsx"
    )
    expect(pathArgument("../app/src/main.tsx")).toBe("../app/src/main.tsx")
  })

  it("records a file the formatter changed beyond its layout as written, and goes on when it fails", async () => {
    const cwd = formatted(
      { devDependencies: { prettier: "^3" }, dependencies: CORE },
      ["prettier"]
    )
    const { code, lines } = await addFormatting(
      cwd,
      (name, text) =>
        name.endsWith("button.tsx") ? `${text}export {}\n` : text,
      1
    )
    expect(code).toBe(0)
    expect(lines).toContain(
      "format: npx prettier --write --ignore-unknown failed: the files stay as they were written"
    )
    expect(
      readLockfile(cwd).items["@acme/button"]!.files[
        "src/components/ui/button.tsx"
      ]!.written
    ).not.toBe(hashOf(read(cwd, "src/components/ui/button.tsx")))
  })

  it("runs the format script where the project lists no formatter, and nothing with --no-format", async () => {
    const script = formatted({ scripts: { format: "x" }, dependencies: CORE })
    const { lines, ran } = await addFormatting(script)
    expect(lines).toContain("format: npm run format")
    expect(ran).toContainEqual(["npm run format", script])
    const off = await addFormatting(
      formatted({ scripts: { format: "x" }, dependencies: CORE }),
      undefined,
      0,
      "--no-format"
    )
    expect(off.lines.some((line) => line.startsWith("format:"))).toBe(false)
    expect(off.ran.some(([run]) => run.includes("format"))).toBe(false)
  })

  it("names a formatter it lists but has not installed, rather than fetching it", async () => {
    const cwd = formatted({
      devDependencies: { prettier: "^3" },
      dependencies: CORE,
    })
    const { lines, ran } = await addFormatting(cwd)
    expect(lines).toContain(
      "format: npx prettier --write --ignore-unknown lays out what was written as the project's formatter does; ui add keeps a file that differs only in formatting"
    )
    expect(ran.some(([run]) => run.includes("prettier"))).toBe(false)
  })

  it("runs each formatter with the project's package manager", () => {
    const of = (
      manager: Project["manager"],
      listed: Record<string, string>,
      scripts?: Record<string, string>
    ) =>
      formatterOf({
        root: "/",
        manager,
        listed,
        packageJson: scripts === undefined ? {} : { scripts },
      })?.command.join(" ")
    expect(of("pnpm", {}, { format: "x" })).toBe("pnpm run format")
    expect(of("deno", {}, { format: "x" })).toBe("deno task format")
    // The formatter it lists comes before its script.
    expect(of("npm", { prettier: "^3" }, { format: "x" })).toBe(
      "npx prettier --write --ignore-unknown"
    )
    expect(of("bun", { "@biomejs/biome": "2", prettier: "^3" })).toBe(
      "bunx biome format --write --no-errors-on-unmatched --files-ignore-unknown=true"
    )
    expect(of("yarn", { oxfmt: "1" })).toBe(
      "yarn oxfmt --no-error-on-unmatched-pattern"
    )
    expect(of("pnpm", { "vite-plus": "1", oxfmt: "1" })).toBe(
      "pnpm exec vp fmt --no-error-on-unmatched-pattern"
    )
    expect(of("deno", { prettier: "^3" })).toBe(
      "deno run -A npm:prettier --write --ignore-unknown"
    )
    expect(of("npm", { react: "19" }, { lint: "x" })).toBeUndefined()
  })
})

describe("the formatter the workspace's root lists", () => {
  /** A workspace (`bun.lock` at its root) with these files and the registry in `into`, and `ui add` of `items` run in `files.cwd`. */
  async function inWorkspace(
    files: Record<string, string>,
    into: string,
    items = ["@acme/button"]
  ) {
    const top = mkdtempSync(path.join(root, "workspace-"))
    const published = [KIT, SX, BUTTON].map((item): [string, string] => [
      `${into}/acme/${item.name}.json`,
      JSON.stringify(item),
    ])
    for (const [name, text] of Object.entries({
      "bun.lock": "",
      ...Object.fromEntries(published),
      ...files,
    })) {
      mkdirSync(path.dirname(path.join(top, name)), { recursive: true })
      writeFileSync(path.join(top, name), text)
    }
    return { top, ...(await add(path.join(top, files.cwd!), ...items)) }
  }
  const PACKAGE = {
    "packages/ui/package.json": JSON.stringify({
      name: "@workspace/ui",
      dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
    }),
    "packages/ui/tsconfig.json":
      '{ "compilerOptions": { "paths": { "@workspace/ui/*": ["./src/*"] } } }',
    "packages/ui/kirana.config.json": JSON.stringify({
      ui: { registries: { "@acme": "acme/{name}.json" }, base: "base" },
    }),
  }

  it("runs the root's formatter, from the root, when neither the package nor the app lists one", async () => {
    const { top, code, text, ran } = await inWorkspace(
      {
        cwd: "apps/web",
        "package.json": JSON.stringify({
          workspaces: ["apps/*", "packages/*"],
          devDependencies: { "vite-plus": "^0.1.0" },
          scripts: { format: "vp fmt" },
        }),
        "node_modules/vite-plus/package.json": "{}",
        "apps/web/package.json": JSON.stringify({
          dependencies: { react: "^19.0.0" },
        }),
        "apps/web/kirana.config.json": JSON.stringify({
          ui: { workspace: "../../packages/ui" },
        }),
        ...PACKAGE,
      },
      "packages/ui"
    )
    expect(code).toBe(0)
    expect(text).toContain(
      "\nformat: bunx vp fmt --no-error-on-unmatched-pattern on 5 file(s)\n"
    )
    expect(ran).toContainEqual([
      "bunx vp fmt --no-error-on-unmatched-pattern packages/ui/src/lib/kit/axes.ts packages/ui/app/globals.css packages/ui/src/lib/sx.ts packages/ui/src/components/button.styles.ts packages/ui/src/components/button.tsx",
      top,
    ])
  })

  it("gives the formatter a file outside the folder it runs from by its absolute path", async () => {
    const LORA: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora",
      },
    }
    const workspace = (app: object, ui: object) => ({
      cwd: "apps/web",
      "package.json": JSON.stringify({ workspaces: ["apps/*", "packages/*"] }),
      "node_modules/vite-plus/package.json": "{}",
      "apps/web/package.json": JSON.stringify(app),
      "apps/web/kirana.config.json": JSON.stringify({
        ui: { workspace: "../../packages/ui" },
      }),
      "apps/web/src/main.ts": 'import "@kirana-style/core/stylesheet.css"\n',
      ...PACKAGE,
      "packages/ui/package.json": JSON.stringify({
        name: "@workspace/ui",
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
        ...ui,
      }),
      "packages/ui/acme/font-lora.json": JSON.stringify(LORA),
    })
    const VITE_PLUS = { devDependencies: { "vite-plus": "^1.12.0" } }
    const command = "bunx vp fmt --no-error-on-unmatched-pattern"
    // The app lists it: the package's files are outside, the script that imports the font is not.
    const inApp = await inWorkspace(workspace(VITE_PLUS, {}), "packages/ui", [
      "@acme/sx",
      "@acme/font-lora",
    ])
    expect(inApp.code).toBe(0)
    expect(inApp.ran).toContainEqual([
      `${command} ${path.join(inApp.top, "packages/ui/src/lib/sx.ts")} src/main.ts`,
      path.join(inApp.top, "apps/web"),
    ])
    // The package lists it: the other way round.
    const inPackage = await inWorkspace(
      workspace({}, VITE_PLUS),
      "packages/ui",
      ["@acme/sx", "@acme/font-lora"]
    )
    expect(inPackage.code).toBe(0)
    expect(inPackage.ran).toContainEqual([
      `${command} src/lib/sx.ts ${path.join(inPackage.top, "apps/web/src/main.ts")}`,
      path.join(inPackage.top, "packages/ui"),
    ])
  })

  it("splits a long list where a command would hold 50 files or 4,000 characters of paths", () => {
    const cwd = mkdtempSync(path.join(root, "long-"))
    const manifest = { devDependencies: { prettier: "^3" } }
    writeFileSync(path.join(cwd, "package.json"), JSON.stringify(manifest))
    mkdirSync(path.join(cwd, "node_modules/prettier"), { recursive: true })
    writeFileSync(path.join(cwd, "node_modules/prettier/package.json"), "{}")
    /** How many files each command takes, of `count` with names of `length` characters. */
    const split = (count: number, length: number) => {
      const files = Array.from({ length: count }, (_, index) =>
        `${index}`.padStart(length, "x")
      )
      const taken: string[][] = []
      formatWritten([], [{ root: cwd, files }], [readProject(cwd)], () => {}, {
        // `npx prettier --write --ignore-unknown`, then the files.
        run: (words) => {
          taken.push(words.slice(4))
          return 0
        },
      })
      expect(taken.flat()).toEqual(files)
      return taken.map((batch) => batch.length)
    }
    expect(split(50, 20)).toEqual([50])
    expect(split(101, 20)).toEqual([50, 50, 1])
    expect(split(50, 100)).toEqual([40, 10])
  })

  it("prefers the project's own formatter, and says when neither it nor the root lists one", async () => {
    const workspace = {
      cwd: "apps/web",
      "package.json": JSON.stringify({ workspaces: ["apps/*"] }),
      "apps/web/tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      "apps/web/kirana.config.json": JSON.stringify({
        ui: { registries: { "@acme": "acme/{name}.json" }, base: "base" },
      }),
    }
    const app = (manifest: object) =>
      JSON.stringify({
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
        ...manifest,
      })
    const own = await inWorkspace(
      {
        ...workspace,
        "package.json": JSON.stringify({
          workspaces: ["apps/*"],
          scripts: { format: "vp fmt" },
        }),
        "apps/web/package.json": app({ scripts: { format: "prettier ." } }),
      },
      "apps/web"
    )
    expect(own.ran).toContainEqual([
      "bun run format",
      path.join(own.top, "apps/web"),
    ])
    const none = await inWorkspace(
      { ...workspace, "apps/web/package.json": app({}) },
      "apps/web"
    )
    expect(none.code).toBe(0)
    expect(none.text).toContain(
      "\nformat: neither the project's nor the workspace's package.json lists a formatter (vite-plus, @biomejs/biome, oxfmt, prettier) or a format script: the files stay as they were written\n"
    )
  })
})

describe("KRN-DX-028 kirana-style ui add", () => {
  it("installs an item after the items it needs, at the project's aliases, and records them", async () => {
    const cwd = project()
    const { code, text, commands } = await add(cwd, "@acme/button")
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "@acme/kit 1.0.0",
      "  + src/lib/kit/axes.ts",
      "  + app/globals.css",
      "@acme/sx 1.0.0 · react/base",
      "  + src/lib/sx.ts",
      "@acme/button 1.2.0 · react/base",
      "  + src/components/ui/button.styles.ts",
      "  + src/components/ui/button.tsx",
      "packages: npm install @base-ui/react@^1.9.0",
      "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
      "kirana-style.lock.json: 3 item(s) recorded",
      "check: kirana-style check on 4 file(s)",
      "0 diagnostic(s), 0 error(s)",
      "",
    ])
    // The project already lists @kirana-style/core; the rest goes to its package manager.
    expect(commands).toEqual(["npm install @base-ui/react@^1.9.0"])
    expect(read(cwd, "src/components/ui/button.tsx")).toBe(
      "import { button } from \"@/components/ui/button.styles\"\nimport type { Sx } from '@/lib/sx'\nexport const Button = () => button\n"
    )
    expect(read(cwd, "src/components/ui/button.styles.ts")).toContain(
      'from "@/lib/kit/axes"'
    )
    const lockfile = readLockfile(cwd)
    expect(Object.keys(lockfile.items)).toEqual([
      "@acme/button",
      "@acme/kit",
      "@acme/sx",
    ])
    const button = lockfile.items["@acme/button"]!
    expect(button).toMatchObject({
      registry: "acme/{name}.json",
      version: "1.2.0",
      framework: "react",
      base: "base",
    })
    const styles = button.files["src/components/ui/button.styles.ts"]!
    expect(styles.source).toBe(BUTTON.styles![0]!.hash)
    expect(styles.written).toBe(
      hashOf(read(cwd, "src/components/ui/button.styles.ts"))
    )
    expect(lockfile.items["@acme/kit"]).not.toHaveProperty("framework")
  })

  it("leaves what is the same, and changes nothing a project edited unless told to", async () => {
    const cwd = project()
    await add(cwd, "@acme/button")
    const again = await add(cwd, "@acme/button")
    expect(again.code).toBe(0)
    expect(again.text).toContain("  = src/components/ui/button.tsx")
    writeFileSync(path.join(cwd, "src/lib/sx.ts"), "// mine\n")
    const refused = await add(cwd, "@acme/sx")
    expect(refused.code).toBe(1)
    expect(refused.text).toContain("  ! src/lib/sx.ts")
    expect(refused.text).toContain(
      "1 file(s) the project has would change beyond formatting (!): nothing written; --overwrite replaces them, --keep leaves them as they are"
    )
    expect(refused.commands).toEqual([])
    expect(read(cwd, "src/lib/sx.ts")).toBe("// mine\n")
    expect((await add(cwd, "@acme/sx", "--overwrite")).code).toBe(0)
    expect(read(cwd, "src/lib/sx.ts")).toBe("export type Sx = {}\n")
  })

  it("keeps a file the project only reformatted, and still stops on a real change", async () => {
    const cwd = project()
    await add(cwd, "@acme/button")
    // What a formatter leaves: single quotes, no semicolons, four spaces, trailing commas, wrapped.
    const reformatted = {
      "src/components/ui/button.tsx":
        "import { button } from '@/components/ui/button.styles';\nimport type {\n    Sx,\n} from \"@/lib/sx\";\n\nexport const Button = (\n) => button;\n",
      "src/lib/kit/axes.ts": "export const axes = {\n}",
      "app/globals.css": ":root {\n}\n",
    }
    for (const [name, text] of Object.entries(reformatted))
      writeFileSync(path.join(cwd, name), text)
    // Each named: an item only needed, installed as the registry has it, is not placed again.
    const all = ["@acme/button", "@acme/kit", "@acme/sx"]
    const again = await add(cwd, ...all)
    expect(again.code).toBe(0)
    expect(again.text).toContain("  ~ src/components/ui/button.tsx")
    expect(again.text).toContain("  ~ src/lib/kit/axes.ts")
    expect(again.text).toContain("  ~ app/globals.css")
    expect(again.text).toContain("  = src/lib/sx.ts")
    expect(again.text).toContain(
      "3 file(s) differ only in formatting (~): kept as the project has them"
    )
    for (const [name, text] of Object.entries(reformatted))
      expect(read(cwd, name)).toBe(text)
    // The lockfile records what the project has, so the next command reads them as installed.
    const kit = readLockfile(cwd).items["@acme/kit"]!.files
    expect(kit["src/lib/kit/axes.ts"]!.written).toBe(
      hashOf(reformatted["src/lib/kit/axes.ts"])
    )
    expect(kit["src/lib/kit/axes.ts"]!.code).toMatch(/^sha256-/)
    writeFileSync(
      path.join(cwd, "src/lib/kit/axes.ts"),
      "export const axes = { mine: 1 }\n"
    )
    const refused = await add(cwd, ...all)
    expect(refused.code).toBe(1)
    expect(refused.text).toContain("  ! src/lib/kit/axes.ts")
    expect(refused.text).toContain("  ~ src/components/ui/button.tsx")
    expect(refused.text).toContain(
      "1 file(s) the project has would change beyond formatting (!): nothing written; --overwrite replaces them, --keep leaves them as they are"
    )
    expect(read(cwd, "src/lib/kit/axes.ts")).toBe(
      "export const axes = { mine: 1 }\n"
    )
    // `--overwrite` replaces the changed file and keeps the reformatted ones.
    expect((await add(cwd, ...all, "--overwrite")).code).toBe(0)
    expect(read(cwd, "src/lib/kit/axes.ts")).toBe("export const axes = {}\n")
    expect(read(cwd, "src/components/ui/button.tsx")).toBe(
      reformatted["src/components/ui/button.tsx"]
    )
  })

  it("compares a kind of file it cannot read the code of byte for byte, and records no code hash", async () => {
    const notes: Item = {
      name: "notes",
      type: "lib",
      version: "1.0.0",
      files: [file("notes.md", "file", "# Notes\n", "docs/notes.md")],
    }
    const cwd = project({}, [notes])
    await add(cwd, "@acme/notes")
    const locked = readLockfile(cwd).items["@acme/notes"]!.files
    expect(locked["docs/notes.md"]).not.toHaveProperty("code")
    writeFileSync(path.join(cwd, "docs/notes.md"), "# Notes\n\n")
    const refused = await add(cwd, "@acme/notes")
    expect(refused.code).toBe(1)
    expect(refused.text).toContain("  ! docs/notes.md")
  })

  it("writes nothing on a dry run", async () => {
    const cwd = project()
    const { code, text, commands } = await add(cwd, "--dry-run", "@acme/button")
    expect(code).toBe(0)
    expect(text).toMatch(/dry run: nothing written\n$/)
    expect(commands).toEqual([])
    expect(() => read(cwd, "src/lib/sx.ts")).toThrow()
    expect(() => read(cwd, "kirana-style.lock.json")).toThrow()
  })

  it("takes the framework the project depends on, and its only base", async () => {
    const vue = project({}, [KIT, BUTTON], {
      "package.json": JSON.stringify({
        dependencies: { vue: "^3.5.0", "@kirana-style/core": "0.3.2" },
      }),
    })
    // Nothing to install, so the package manager's runner, left as it is, is never called.
    let text = ""
    const code = await main(["add", "@acme/button"], vue, (chunk) => {
      text += chunk
    })
    expect(code).toBe(0)
    expect(text).toContain("@acme/button 1.2.0 · vue/ark")
    expect(text).not.toContain("packages:")
    expect(read(vue, "src/components/ui/button/Button.vue")).toBe(
      "<template/>\n"
    )
    const aria = project({ framework: "react", base: "aria" }, [KIT, BUTTON])
    expect((await add(aria, "@acme/button")).text).toContain("· react/aria")
  })

  it("says what an item supports when the project cannot take it", async () => {
    const several = await add(project({}), "@acme/button")
    expect(several).toMatchObject({ code: 1, commands: [] })
    expect(several.text).toBe(
      "@acme/button has several react bases (base, aria): set ui.base in kirana.config\n"
    )
    expect((await add(project({ base: "radix" }), "@acme/button")).text).toBe(
      "@acme/button has no react markup for the base radix: it has base, aria\n"
    )
    expect(
      (await add(project({ framework: "svelte" }), "@acme/button")).text
    ).toBe(
      "@acme/button has no markup for svelte: it supports react (base, aria), vue (ark)\n"
    )
    const unknown = project({}, [KIT, BUTTON], {
      "package.json": JSON.stringify({
        dependencies: { react: "19", vue: "3" },
      }),
    })
    expect((await add(unknown, "@acme/button")).text).toBe(
      "@acme/button has markup for react (base, aria), vue (ark): set ui.framework in kirana.config\n"
    )
  })

  it("takes its registry's default base where an item has several and ui.base is unset", async () => {
    const MENU: Item = {
      name: "menu",
      type: "component",
      version: "1.2.0",
      frameworks: {
        react: {
          base: { files: [file("menu.tsx", "ui", "base\n")] },
          aria: { files: [file("menu.tsx", "ui", "aria\n")] },
        },
        vue: { ark: { files: [file("menu/Menu.vue", "ui", "<template/>\n")] } },
      },
    }
    /** `@acme`'s index with this default, listing the button's and the menu's bases. */
    const index = (defaultBase: Record<string, string>) => ({
      "acme/index.json": JSON.stringify({
        defaultBase,
        items: [BUTTON, MENU].map(({ name, type, version }) => ({
          name,
          type,
          version,
          frameworks: { react: ["base", "aria"], vue: ["ark"] },
        })),
      }),
    })
    const cwd = project({}, [KIT, BUTTON, MENU], index({ react: "aria" }))
    const taken = await add(cwd, "@acme/button", "@acme/menu", "--no-check")
    expect(taken.code).toBe(0)
    expect(taken.text).toContain("@acme/button 1.2.0 · react/aria\n")
    expect(taken.text).toContain("@acme/menu 1.2.0 · react/aria\n")
    expect(taken.commands).toEqual([
      "npm install react-aria-components@^1.22.1",
    ])
    expect(readLockfile(cwd).items["@acme/button"]).toMatchObject({
      framework: "react",
      base: "aria",
    })
    // ui.base wins over the default.
    const set = project({ base: "base" }, undefined, index({ react: "aria" }))
    expect((await add(set, "@acme/button")).text).toContain(
      "@acme/button 1.2.0 · react/base\n"
    )
    // A default for another framework leaves the choice to ui.base, as does an index that cannot
    // be used: this one names a base no item has.
    const unused: Record<string, string>[] = [
      { vue: "ark" },
      { react: "radix" },
    ]
    for (const defaultBase of unused)
      expect(
        (
          await add(
            project({}, [KIT, BUTTON], index(defaultBase)),
            "@acme/button"
          )
        ).text
      ).toBe(
        "@acme/button has several react bases (base, aria): set ui.base in kirana.config\n"
      )
    // A default the item does not have.
    const DIALOG: Item = {
      name: "dialog",
      type: "component",
      version: "1.0.0",
      frameworks: {
        react: { kirana: { files: [file("dialog.tsx", "ui", "x\n")] } },
      },
    }
    const lacking = project({}, [KIT, BUTTON, DIALOG], {
      "acme/index.json": JSON.stringify({
        defaultBase: { react: "kirana" },
        items: [{ ...DIALOG, frameworks: { react: ["kirana"] } }],
      }),
    })
    expect((await add(lacking, "@acme/button")).text).toBe(
      "@acme/button has several react bases (base, aria), and not kirana, @acme's default: set ui.base in kirana.config\n"
    )
  })

  it("installs a kirana base on every framework, with the package it names", async () => {
    const FRAMEWORKS = ["react", "vue", "svelte", "solid", "angular"] as const
    const EXTENSIONS = {
      react: "tsx",
      vue: "vue",
      svelte: "svelte",
      solid: "tsx",
      angular: "ts",
    }
    const DIALOG: Item = {
      name: "dialog",
      type: "component",
      version: "1.0.0",
      frameworks: Object.fromEntries(
        FRAMEWORKS.map((framework) => {
          const name = `dialog.${EXTENSIONS[framework]}`
          return [
            framework,
            {
              base: { files: [file(name, "ui", "base\n")] },
              kirana: {
                files: [file(name, "ui", `${framework}\n`)],
                dependencies: { [`@kirana-ui/${framework}`]: "^0.1.0" },
              },
            },
          ]
        })
      ),
    }
    const index = {
      defaultBase: Object.fromEntries(
        FRAMEWORKS.map((framework) => [framework, "kirana"])
      ),
      items: [
        {
          name: "dialog",
          type: "component",
          version: "1.0.0",
          frameworks: Object.fromEntries(
            FRAMEWORKS.map((framework) => [framework, ["base", "kirana"]])
          ),
        },
      ],
    }
    expect(check(DIALOG).problems).toEqual([])
    expect(check(index).problems).toEqual([])
    // Named by ui.base, or the registry's default.
    for (const framework of FRAMEWORKS)
      for (const cwd of [
        project({ framework, base: "kirana" }, [DIALOG]),
        project({ framework }, [DIALOG], {
          "acme/index.json": JSON.stringify(index),
        }),
      ]) {
        const { code, text, commands } = await add(
          cwd,
          "@acme/dialog",
          "--no-check"
        )
        expect(code).toBe(0)
        expect(text).toContain(`@acme/dialog 1.0.0 · ${framework}/kirana\n`)
        expect(commands).toEqual([`npm install @kirana-ui/${framework}@^0.1.0`])
        expect(
          read(cwd, `src/components/ui/dialog.${EXTENSIONS[framework]}`)
        ).toBe(`${framework}\n`)
      }
  })

  it("stops on what is not an item, an item no installed one provides for, or two at one place", async () => {
    const cwd = project()
    expect((await add(cwd, "../x")).text).toBe(
      "../x is not an item: @namespace/name, or a name for @kirana's\n"
    )
    writeFileSync(
      path.join(cwd, "acme/index.json"),
      JSON.stringify({ items: [] })
    )
    expect((await add(cwd, "@acme/index")).text).toBe(
      "@acme/index is an index, not an item\n"
    )
    const lonely: Item = {
      ...BUTTON,
      name: "lonely",
      registryDependencies: [],
      frameworks: undefined,
    }
    expect((await add(project({}, [lonely]), "@acme/lonely")).text).toBe(
      "@acme/lonely: button.styles.ts imports @/registry/lib/kit/axes, which no item being installed provides\n"
    )
    const odd: Item = {
      name: "odd",
      type: "lib",
      version: "1.0.0",
      files: [file("odd.ts", "lib", 'import x from "@/registry/file/x"\n')],
    }
    expect((await add(project({}, [odd]), "@acme/odd")).text).toBe(
      "@acme/odd: odd.ts imports @/registry/file/x, a type without an alias\n"
    )
    const twin: Item = { ...SX, name: "twin" }
    const both: Item = {
      name: "both",
      type: "lib",
      version: "1.0.0",
      registryDependencies: ["sx", "twin"],
    }
    expect(
      (await add(project({ base: "base" }, [SX, twin, both]), "@acme/both"))
        .text
    ).toBe("@acme/twin and @acme/sx both install src/lib/sx.ts\n")
    const page: Item = {
      name: "page",
      type: "block",
      version: "1.0.0",
      files: [file("home.tsx", "page", "export default 1\n")],
    }
    expect((await add(project({}, [page]), "@acme/page")).text).toBe(
      "@acme/page installs a page file: set ui.aliases.page in kirana.config\n"
    )
    const routed = project({ aliases: { page: "@/app" } }, [page])
    expect((await add(routed, "@acme/page")).code).toBe(0)
    expect(read(routed, "src/app/home.tsx")).toBe("export default 1\n")
  })

  it("needs an item, knows its options, and stops on settings or a lockfile it cannot use", async () => {
    const cwd = project()
    expect(await add(cwd)).toMatchObject({
      code: 2,
      text: "kirana-style ui add needs at least one item\n",
    })
    expect(await add(cwd, "--force", "x")).toMatchObject({
      code: 2,
      text: "kirana-style ui add: unknown option --force\n",
    })
    writeFileSync(path.join(cwd, "kirana-style.lock.json"), "{")
    expect((await add(cwd, "@acme/sx")).text).toMatch(
      /^kirana-style\.lock\.json: not JSON: /
    )
    writeFileSync(path.join(cwd, "kirana-style.lock.json"), "[]")
    expect((await add(cwd, "@acme/sx")).text).toBe(
      "kirana-style.lock.json: / must be an object\n"
    )
    writeFileSync(path.join(cwd, "kirana-style.lock.json"), '{"items":{}}')
    expect((await add(cwd, "@acme/sx")).text).toBe(
      "kirana-style.lock.json: /lockfileVersion is required\n"
    )
    writeFileSync(
      path.join(cwd, "kirana.config.json"),
      '{"ui":{"framework":"jquery"}}'
    )
    const broken = await add(cwd, "@acme/sx")
    expect(broken.code).toBe(2)
    expect(broken.text).toMatch(/ui\/framework must be one of/)
  })

  it("draws icons with the project's library, adding its package unless the project lists it", async () => {
    const icon: Item = {
      name: "chevron",
      type: "component",
      version: "1.0.0",
      files: [
        file(
          "chevron.tsx",
          "ui",
          'import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"\nexport const C = () => <IconPlaceholder lucide="ChevronDownIcon" hugeicons="ArrowDown01Icon" />\n'
        ),
      ],
    }
    const lucide = project({}, [icon])
    const drawn = await add(lucide, "@acme/chevron")
    expect(drawn.commands).toEqual(["npm install lucide-react"])
    expect(read(lucide, "src/components/ui/chevron.tsx")).toBe(
      'import { ChevronDownIcon } from "lucide-react"\n\nexport const C = () => <ChevronDownIcon />\n'
    )
    const huge = project({ iconLibrary: "hugeicons" }, [icon], {
      "package.json": JSON.stringify({
        dependencies: {
          react: "19",
          "@hugeicons/react": "1",
          "@hugeicons/core-free-icons": "4",
        },
      }),
    })
    const listed = await add(huge, "@acme/chevron")
    expect(listed.commands).toEqual([])
    expect(read(huge, "src/components/ui/chevron.tsx")).toContain(
      "<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />"
    )
  })

  it("installs an icon library's package at the range the design system names, left as it is or not", async () => {
    const icon = (name: string): Item => ({
      name,
      type: "component",
      version: "1.0.0",
      registryDependencies: ["kit"],
      files: [
        file(
          `${name}.tsx`,
          "ui",
          `export const C = () => <IconPlaceholder lucide="${name === "plain" ? "XIcon" : "CheckIcon"}" hugeicons="Tick02Icon" />\n`
        ),
      ],
    })
    const kit: Item = {
      ...KIT,
      design: {
        axes: { style: { attribute: "data-style", values: ["nova"] } },
        iconPackages: { "lucide-react": "^1.0.0" },
      },
    }
    const cwd = project({}, [kit, icon("check"), icon("plain")])
    expect((await add(cwd, "@acme/check")).commands).toEqual([
      "npm install lucide-react@^1.0.0",
    ])
    // The fixture's package manager installs nothing: still missing, the design system now left.
    const second = await add(cwd, "@acme/plain")
    expect(second.text).toContain("left as they are: @acme/kit\n")
    expect(second.commands).toEqual(["npm install lucide-react@^1.0.0"])
    // A package it names no range for is installed at its newest release.
    const other = project({ iconLibrary: "hugeicons" }, [kit, icon("check")])
    expect((await add(other, "@acme/check")).commands).toEqual([
      "npm install @hugeicons/core-free-icons @hugeicons/react",
    ])
  })

  it("draws an icon inline from its library's data where the framework has no package (KRN-DX-033)", async () => {
    const close: Item = {
      name: "close",
      type: "component",
      version: "1.0.0",
      frameworks: {
        solid: {
          ark: {
            files: [
              file(
                "close.tsx",
                "ui",
                'import { IconPlaceholder } from "./icon-placeholder"\nexport const C = () => <IconPlaceholder lucide="XIcon" remixicon="RiCloseLine" />\nexport const D = () => <IconPlaceholder lucide="XIcon" remixicon="RiCloseLine" />\n'
              ),
            ],
          },
        },
        react: { base: { files: [file("close.tsx", "ui", "export {}\n")] } },
      },
    }
    const solid = project(
      { framework: "solid", iconLibrary: "remixicon" },
      [close],
      {
        "package.json": JSON.stringify({ dependencies: { "solid-js": "1" } }),
      }
    )
    const seen: string[] = []
    let text = ""
    const code = await main(
      ["add", "@acme/close"],
      solid,
      (chunk) => void (text += chunk),
      {
        run: () => 0,
        fetch: (async (input: string | URL | Request) => {
          seen.push(String(input))
          return new Response(
            '<symbol viewBox="0 0 24 24" id="ri-close-line"><path d="M1 1"/></symbol>'
          )
        }) as typeof fetch,
      }
    )
    expect(code, text).toBe(0)
    // One read for the file's two placeholders, and no package to add.
    expect(seen).toHaveLength(1)
    // On Solid 2, Lucide's own package for it, not `lucide-solid`, whose peer is Solid 1.
    const solid2 = project({ framework: "solid" }, [close], {
      "package.json": JSON.stringify({
        dependencies: { "solid-js": "2", "@solidjs/web": "2" },
      }),
    })
    const drawn = await add(solid2, "@acme/close")
    expect(drawn.commands).toEqual(["npm install @lucide/solid"])
    expect(read(solid2, "src/components/ui/close.tsx")).toContain(
      'import { XIcon } from "@lucide/solid"'
    )
    const written = read(solid, "src/components/ui/close.tsx")
    expect(written).toMatch(/^\/\* Icons drawn from Remix Icon, /)
    expect(written).toContain(
      'export const C = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 1"/></svg>'
    )
    expect(written).not.toContain("icon-placeholder")
  })

  it("draws Angular's Lucide icons with @lucide/angular where it has them, inline where it does not, and a host inline", async () => {
    const card: Item = {
      name: "card",
      type: "component",
      version: "1.0.0",
      frameworks: {
        angular: {
          ng: {
            files: [
              file(
                "card.ts",
                "ui",
                'import { Component } from "@angular/core"\nimport { IconPlaceholder } from "@/registry/lib/icons/angular"\n@Component({\n  selector: "kui-card",\n  imports: [IconPlaceholder],\n  template: `<svg iconPlaceholder lucide="SearchIcon"></svg><svg iconPlaceholder lucide="SparkleIcon"></svg>`,\n})\nexport class Card {}\n'
              ),
              file(
                "spinner.ts",
                "ui",
                'import { Directive } from "@angular/core"\n@Directive({\n  selector: "svg[kuiSpinner]",\n  host: { iconPlaceholder: "", lucide: "Loader2Icon", role: "status" },\n})\nexport class Spinner {}\n'
              ),
            ],
          },
        },
      },
    }
    const angular = project({ framework: "angular" }, [card], {
      "package.json": JSON.stringify({
        dependencies: { "@angular/core": "21" },
      }),
    })
    const lucide = `https://cdn.jsdelivr.net/npm/${ICON_DATA.lucide}/icons/`
    const served: Record<string, string> = {
      [`https://cdn.jsdelivr.net/npm/${LUCIDE_ANGULAR}/types/lucide-angular.d.ts`]:
        'export declare class LucideSearch extends LucideIconBase {\n  static ɵcmp: i0.ɵɵComponentDeclaration<LucideSearch, "svg[lucideSearch]">;\n}\n',
      [`${lucide}sparkle.svg`]:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1" /></svg>',
      [`${lucide}loader-2.svg`]:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M2 2" /></svg>',
    }
    const seen: string[] = []
    const commands: string[] = []
    let text = ""
    const code = await main(
      ["add", "@acme/card", "--no-check"],
      angular,
      (chunk) => void (text += chunk),
      {
        run: (words) => (commands.push(words.join(" ")), 0),
        fetch: (async (input: string | URL | Request) => {
          seen.push(String(input))
          const body = served[String(input)]
          return new Response(body ?? "", { status: body ? 200 : 404 })
        }) as typeof fetch,
      }
    )
    expect(code, text).toBe(0)
    expect(seen.sort()).toEqual(Object.keys(served).sort())
    expect(commands).toEqual(["npm install @lucide/angular"])
    const written = read(angular, "src/components/ui/card.ts")
    expect(written).toMatch(/^\/\* Icons drawn from Lucide, /)
    expect(written).toContain('import { LucideSearch } from "@lucide/angular"')
    expect(written).toContain("imports: [LucideSearch]")
    expect(written).toContain(
      '<svg lucideSearch></svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1" /></svg>'
    )
    expect(read(angular, "src/components/ui/spinner.ts")).toContain(
      '@Component({\n  selector: "svg[kuiSpinner]",\n  host: { viewBox: "0 0 24 24", fill: "none", role: "status" },\n  template: `<svg:path d="M2 2" />`,\n})'
    )
  })

  it("keeps a placeholder named at run time only in an item that depends on icon-placeholder", async () => {
    const spread = file(
      "menu.tsx",
      "ui",
      'import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"\nexport const M = () => <IconPlaceholder {...item.icon} />\n'
    )
    const placeholder: Item = {
      name: "icon-placeholder",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "icons/icon-placeholder.tsx",
          "lib",
          "export const IconPlaceholder = () => null\n"
        ),
      ],
    }
    const loose: Item = {
      name: "menu",
      type: "component",
      version: "1.0.0",
      files: [spread],
    }
    const stopped = await add(project({}, [loose]), "@acme/menu", "--no-check")
    expect(stopped.code).toBe(1)
    expect(stopped.text).toContain(
      "@acme/menu: menu.tsx:2: an <IconPlaceholder> names its icons at run time: write each library's name on it"
    )
    for (const menu of [
      { ...loose, registryDependencies: ["icon-placeholder"] },
      {
        ...loose,
        files: undefined,
        frameworks: {
          react: {
            base: {
              files: [spread],
              registryDependencies: ["icon-placeholder"],
            },
          },
        },
      },
    ] as Item[]) {
      const keeps = project({}, [menu, placeholder])
      const kept = await add(keeps, "@acme/menu", "--no-check")
      expect(kept.code, kept.text).toBe(0)
      expect(read(keeps, "src/components/ui/menu.tsx")).toBe(
        spread.content.replace("@/registry/lib/", "@/lib/")
      )
    }
  })

  it("checks what it wrote with Kirana, unless told not to", async () => {
    const wrong: Item = {
      name: "wrong",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "wrong.ts",
          "lib",
          'import { css } from "@kirana-style/core"\nexport const a = css({ colour: "red" })\n'
        ),
        file("wrong.css", "lib", ".a {}\n"),
      ],
    }
    const checked = await add(project({}, [wrong]), "@acme/wrong")
    expect(checked.code).toBe(1)
    expect(checked.text).toContain(
      "unknown-property: colour is not a CSS property"
    )
    expect(checked.text).toMatch(
      /kirana-style check found errors in what was written \(above\)\n$/
    )
    const skipped = await add(project({}, [wrong]), "@acme/wrong", "--no-check")
    expect(skipped.code).toBe(0)
    expect(skipped.text).not.toContain("check:")
    // Nothing to check: a stylesheet alone.
    const sheet: Item = { ...wrong, name: "sheet", files: [wrong.files![1]!] }
    const plain = await add(project({}, [sheet]), "@acme/sheet")
    expect(plain.code).toBe(0)
    expect(plain.text).not.toContain("check:")
  })

  it("leaves out a design system's unread relations in its check, not another item's", async () => {
    const declaring = (name: string) =>
      `import { css, relation } from "@kirana-style/core"\nexport const ${name} = relation("${name}")\nexport const html = css(${name}.anchor, { color: "red" })\n`
    const deck: Item = {
      name: "deck",
      type: "design-system",
      version: "1.0.0",
      files: [file("deck/relation.ts", "lib", declaring("deck"))],
    }
    const orphan: Item = {
      name: "orphan",
      type: "lib",
      version: "1.0.0",
      files: [file("orphan/relation.ts", "lib", declaring("orphan"))],
    }
    const { code, text } = await add(
      project({}, [deck, orphan]),
      "@acme/deck",
      "@acme/orphan"
    )
    expect(code).toBe(0)
    // The design system's relation is read by items not installed yet; the other item's is a finding.
    expect(text).not.toContain('relation "deck"')
    expect(text).toContain(
      '  ⚠ KRN1402 relation-unused: relation "orphan" is anchored but never read\n'
    )
    expect(text).toContain("╭─[src/lib/orphan/relation.ts:2:")
    expect(text).toMatch(/1 diagnostic\(s\), 0 error\(s\), 1 warning\(s\)\n$/)
    expect(text).not.toContain("info(s)")
    // A relation read with no anchor points at the property that reads it.
    const reader: Item = {
      name: "reader",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "reader.ts",
          "lib",
          'import { css, relation } from "@kirana-style/core"\nconst field = relation("field")\nexport const x = css({ color: { [field.within(":hover")]: "red" } })\n'
        ),
      ],
    }
    const unanchored = await add(project({}, [reader]), "@acme/reader")
    expect(unanchored.code).toBe(1)
    expect(unanchored.text).toContain(
      '  × KRN1401 relation-without-anchor: relation "field" is read but its anchor is never applied\n'
    )
    expect(unanchored.text).toContain("╭─[src/lib/reader.ts:3:")
    // A diagnostic without a span names its file alone.
    const tokens = (name: string) =>
      file(
        `${name}.ts`,
        "lib",
        'import { defineTokens } from "@kirana-style/core"\nexport const theme = defineTokens("theme", { ink: "black" })\n'
      )
    const twice: Item = {
      name: "twice",
      type: "lib",
      version: "1.0.0",
      files: [tokens("one"), tokens("two")],
    }
    const collided = await add(project({}, [twice]), "@acme/twice")
    expect(collided.code).toBe(1)
    expect(collided.text).toMatch(
      /× KRN1502 token-namespace-collision: token namespace "theme" is also declared in \S+ \(src\/lib\/two\.ts\)\n/
    )
  })

  it("judges a relation whose other half is in a file it did not write by the whole project", async () => {
    // The item anchors `image` and `orphan` and reads `field`, which the project's own files read and
    // anchor; nothing reads `orphan`.
    const avatar: Item = {
      name: "avatar",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "avatar/relation.ts",
          "lib",
          'import { css, relation } from "@kirana-style/core"\nexport const image = relation("image")\nexport const orphan = relation("orphan")\nexport const root = css(image.anchor, orphan.anchor, { color: "red" })\n'
        ),
        file(
          "avatar/field.ts",
          "lib",
          'import { relation } from "@kirana-style/core"\nexport const field = relation("field")\n'
        ),
        file(
          "avatar/label.ts",
          "lib",
          'import { css } from "@kirana-style/core"\nimport { field } from "./field"\nexport const label = css({ color: { [field.within(":hover")]: "blue" } })\n'
        ),
      ],
    }
    const cwd = project({}, [avatar], {
      "src/lib/avatar/avatar.styles.ts":
        'import { css } from "@kirana-style/core"\nimport { image } from "./relation"\nimport { field } from "./field"\nexport const fallback = css(field.anchor, { color: { [image.within(":hover")]: "blue" } })\n',
    })
    const { code, text } = await add(cwd, "@acme/avatar")
    expect(code, text).toBe(0)
    expect(text).toContain(
      "check: kirana-style check on 3 file(s)\ncheck: a relation may be anchored or read in a file not written: kirana-style check on the project\n"
    )
    // `image` is read and `field` anchored in the project's own file; `orphan` is read nowhere.
    expect(text).not.toContain('relation "image"')
    expect(text).not.toContain('relation "field"')
    expect(text).toContain(
      '  ⚠ KRN1402 relation-unused: relation "orphan" is anchored but never read\n'
    )
    expect(text).toMatch(/\n1 diagnostic\(s\), 0 error\(s\), 1 warning\(s\)\n$/)
    // An update that rewrites only the anchoring file, the reader left as it was.
    const next: Item = {
      ...avatar,
      version: "1.1.0",
      files: [
        file(
          "avatar/relation.ts",
          "lib",
          'import { css, relation } from "@kirana-style/core"\nexport const image = relation("image")\nexport const root = css(image.anchor, { color: "blue" })\n'
        ),
        ...avatar.files!.slice(1),
      ],
    }
    writeFileSync(path.join(cwd, "acme/avatar.json"), JSON.stringify(next))
    let updated = ""
    const status = await main(
      ["update"],
      cwd,
      (chunk) => void (updated += chunk),
      { run: () => 0 }
    )
    expect(status, updated).toBe(0)
    expect(updated).toContain("check: kirana-style check on 1 file(s)\n")
    expect(updated).not.toContain("KRN1402")
    expect(updated).toMatch(/\n0 diagnostic\(s\), 0 error\(s\)\n$/)
  })

  it("prints errors and warnings in full and counts infos, with the command that shows them", async () => {
    const parent = (name: string) =>
      `import { css, select } from "@kirana-style/core"\nexport const ${name} = css({ [select.child("a")]: { color: { ":hover": "red" } } })\n`
    const mixed: Item = {
      name: "mixed",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "links.ts",
          "lib",
          `${parent("links")}export const more = css({ [select.child("b")]: { color: { ":hover": "blue" } } })\n`
        ),
        file(
          "orphan.ts",
          "lib",
          'import { css, relation } from "@kirana-style/core"\nexport const orphan = relation("orphan")\nexport const html = css(orphan.anchor, { color: "red" })\n'
        ),
        file("icons.ts", "lib", parent("icons")),
        file(
          "wrong.ts",
          "lib",
          'import { css } from "@kirana-style/core"\nexport const x = css({ colour: "red" })\n'
        ),
      ],
    }
    const { code, text } = await add(project({}, [mixed]), "@acme/mixed")
    expect(code).toBe(1)
    // The error and the warning in full, each with its frame.
    expect(text).toContain(
      "× KRN1201 unknown-property: colour is not a CSS property\n"
    )
    expect(text).toContain("╭─[src/lib/wrong.ts:2:")
    expect(text).toContain(
      '  ⚠ KRN1402 relation-unused: relation "orphan" is anchored but never read\n'
    )
    expect(text).toContain("╭─[src/lib/orphan.ts:2:")
    // The infos as one line, each file once, and no frame of theirs.
    expect(text).not.toContain("select-state-on-parent")
    expect(text).not.toContain("src/lib/links.ts:")
    // The infos are in files just written from the item: its author's, not counted.
    expect(text).not.toContain("info(s) not shown")
    expect(text).toContain("\n2 diagnostic(s), 1 error(s), 1 warning(s)\n")
    expect(text).toMatch(
      /kirana-style check found errors in what was written \(above\)\n$/
    )
    // Infos alone, in the item's file: nothing to look at.
    const notes: Item = { ...mixed, name: "notes", files: [mixed.files![2]!] }
    const quiet = await add(project({}, [notes]), "@acme/notes")
    expect(quiet.code).toBe(0)
    expect(quiet.text).toMatch(
      /check: kirana-style check on 1 file\(s\)\n0 diagnostic\(s\), 0 error\(s\)\n$/
    )
  })

  it("checks a file whose path starts with -, run from the project's root, as a path", async () => {
    const routes: Item = {
      name: "routes",
      type: "block",
      version: "1.0.0",
      files: [
        file(
          "card.tsx",
          "file",
          'import { css } from "@kirana-style/core"\nexport const x = css({ colour: "red" })\n',
          "-components/card.tsx"
        ),
      ],
    }
    const cwd = project({}, [routes])
    // From the root, the path reaches the engine as `-components/card.tsx`. The engine resolves it
    // against the process's own directory, so the command runs in a process started there.
    const bin = path.join(import.meta.dirname, "../bin/kirana-style-ui.ts")
    const { status, stdout } = spawnSync(
      process.execPath,
      [bin, "add", "@acme/routes"],
      { cwd, encoding: "utf8" }
    )
    expect(stdout).toContain("check: kirana-style check on 1 file(s)\n")
    expect(stdout).toContain("╭─[-components/card.tsx:2:")
    expect(stdout).toContain("\n1 diagnostic(s), 1 error(s)\n")
    expect(status).toBe(1)
  })

  it("counts an info in the project's own file, not in the files it just wrote", async () => {
    const group = (name: string) =>
      `import { defineTokens } from "@kirana-style/core"\nexport const ${name} = defineTokens("theme", { brand: "red" })\n`
    const theme: Item = {
      name: "theme",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "theme.ts",
          "lib",
          `${group("theme")}import { css } from "@kirana-style/core"\nimport { own } from "../../own/tokens"\nexport const box = css({ color: theme.brand, background: own.brand })\n`
        ),
      ],
    }
    // The project's own group of the same name, in a package of its own: the info is said there.
    const cwd = project({}, [theme], {
      "package.json": JSON.stringify({
        name: "app",
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
      }),
      "own/package.json": JSON.stringify({ name: "zz-own" }),
      "own/tokens.ts": group("own"),
    })
    const { code, text } = await add(cwd, "@acme/theme")
    expect(code).toBe(0)
    expect(text).toMatch(
      /\n1 info\(s\) not shown; kirana-style check own\/tokens\.ts shows them\n1 diagnostic\(s\), 0 error\(s\)\n$/
    )
  })

  it("leaves the infos of what it installed to the item's author in every later check, reformatted or not, until edited", async () => {
    const group = (name: string) =>
      `import { defineTokens } from "@kirana-style/core"\nexport const ${name} = defineTokens("theme", { brand: "red" })\n`
    const third: Item = {
      name: "third",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "third.ts",
          "lib",
          `${group("third")}import { css } from "@kirana-style/core"\nimport { own } from "../../own/tokens"\nexport const box = css({ color: third.brand, background: own.brand })\n`
        ),
      ],
    }
    const first: Item = {
      name: "first",
      type: "lib",
      version: "1.0.0",
      files: [file("tokens.ts", "file", group("own"), "own/tokens.ts")],
    }
    const second: Item = {
      name: "second",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "theme.ts",
          "lib",
          `${group("theme")}import { css } from "@kirana-style/core"\nimport { own } from "../../own/tokens"\nexport const box = css({ color: theme.brand, background: own.brand })\n`
        ),
      ],
    }
    const cwd = project({}, [first, second, third], {
      "own/package.json": JSON.stringify({ name: "zz-own" }),
    })
    // The command itself, in a process of its own: it loads the registry package as a project does.
    const checked = (...argv: string[]) => {
      const { status, stdout } = spawnSync(
        process.execPath,
        [
          path.join(import.meta.dirname, "../../cli/bin/kirana-style.ts"),
          "check",
          ...argv,
        ],
        { cwd, encoding: "utf8" }
      )
      return { code: status, text: stdout }
    }
    // The project's own registry package, which `check` asks about a reformatted file.
    mkdirSync(path.join(cwd, "node_modules/@kirana-style"), { recursive: true })
    symlinkSync(
      path.join(import.meta.dirname, ".."),
      path.join(cwd, "node_modules/@kirana-style/registry"),
      "junction"
    )
    await add(cwd, "@acme/first")
    // The info is in the first item's file, which this command did not write.
    const added = await add(cwd, "@acme/second")
    expect(added.code).toBe(0)
    expect(added.text).toMatch(/\n0 diagnostic\(s\), 0 error\(s\)\n$/)
    // The lockfile as this package writes it is the one the command line reads.
    const counted = {
      code: 0,
      text: "1 info(s) in installed components not shown; --all-infos shows them\n1 diagnostic(s), 0 error(s)\n",
    }
    expect(checked("src", "own")).toEqual(counted)
    // As a formatter lays it out: other quotes, semicolons, indentation and line breaks.
    const own = path.join(cwd, "own/tokens.ts")
    writeFileSync(
      own,
      "import { defineTokens } from '@kirana-style/core';\n\nexport const own = defineTokens('theme', {\n    brand: 'red',\n});\n"
    )
    expect(checked("src", "own")).toEqual(counted)
    // The installer judges it the same: nothing said of it.
    const later = await add(cwd, "@acme/third")
    expect(later.code).toBe(0)
    expect(later.text).toMatch(/\n0 diagnostic\(s\), 0 error\(s\)\n$/)
    rmSync(path.join(cwd, "src/lib/third.ts"))
    // With its code edited, the file is the project's own.
    writeFileSync(own, readFileSync(own, "utf8").replace("'red'", "'blue'"))
    const edited = checked("src", "own")
    expect(edited.text).toContain("token-namespace-shared")
    expect(edited).toEqual(checked("src", "own", "--all-infos"))
  })

  it("says so when the check cannot read the project's configuration", async () => {
    const cwd = project({}, [KIT], {
      "kirana.config.json": JSON.stringify({
        names: 5,
        ui: { registries: { "@acme": "acme/{name}.json" } },
      }),
    })
    const { code, text } = await add(cwd, "@acme/kit")
    expect(code).toBe(1)
    expect(text).toContain("invalid-config")
    expect(text).toMatch(
      /kirana-style check could not run on what was written \(above\)\n$/
    )
    expect(text).not.toContain("found errors in what was written")
    // A configuration file above the files written that does not load: the same, naming it.
    const broken = project({}, [KIT], {
      "src/kirana.config.ts": "export default {,}\n",
    })
    const loaded = await add(broken, "@acme/kit")
    expect(loaded.code).toBe(1)
    expect(loaded.text).toMatch(
      /× KRN1901 invalid-config: loading .*kirana\.config\.ts: [^\n]*\n[\s\S]*kirana-style check could not run on what was written \(above\)\n$/
    )
    expect(loaded.text).not.toContain("found errors in what was written")
  })

  it("reads a dependency named in full, and an item asked for twice once", async () => {
    const full: Item = { ...BUTTON, registryDependencies: ["@acme/kit"] }
    const cwd = project({ base: "aria" }, [KIT, full])
    const { code, text } = await add(cwd, "@acme/button", "@acme/kit")
    expect(code).toBe(0)
    expect(text.match(/^@acme\/kit /gm)).toHaveLength(1)
  })

  it("imports a font item's stylesheet once, after Kirana's, or says to", async () => {
    const LORA: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora",
      },
    }
    const entry =
      'import "@kirana-style/core/stylesheet.css"\nimport { App } from "./app"\n\nApp()\n'
    const cwd = project({}, [LORA], { "src/main.ts": entry })
    const dry = await add(cwd, "@acme/font-lora", "--dry-run")
    expect(dry.text).toContain(
      "font: src/main.ts: imports @fontsource-variable/lora\n"
    )
    expect(read(cwd, "src/main.ts")).toBe(entry)
    const { code, text, commands } = await add(cwd, "@acme/font-lora")
    expect(code).toBe(0)
    expect(text).toContain("@acme/font-lora 1.0.0\n")
    expect(commands).toEqual(["npm install @fontsource-variable/lora@^5.2.0"])
    expect(read(cwd, "src/main.ts")).toBe(
      'import "@kirana-style/core/stylesheet.css"\nimport { App } from "./app"\nimport "@fontsource-variable/lora"\n\nApp()\n'
    )
    expect(readLockfile(cwd).items["@acme/font-lora"]).toMatchObject({
      version: "1.0.0",
      files: {},
    })
    // Once: the entry has it now.
    expect((await add(cwd, "@acme/font-lora")).text).not.toContain("font: ")
    // No script imports Kirana's stylesheet, nor one that holds it.
    const none = project({}, [LORA], {
      "src/main.ts": 'import "./app.css"\nimport "katex/katex.min.css"\n',
      "src/app.css": "a { color: red }\n",
      "src/kirana.css": "@kirana;\n",
    })
    expect((await add(none, "@acme/font-lora")).text).toContain(
      `by hand: import "@fontsource-variable/lora" after Kirana's stylesheet\n`
    )
  })

  it("imports a font item's stylesheet in each script that imports the stylesheet holding @kirana;", async () => {
    const LORA: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora",
      },
    }
    const layout = (stylesheet: string) =>
      `import type { Metadata } from "next"\n\nimport "./missing.css"\nimport "@/styles/missing.css"\nimport "server-only"\nimport "${stylesheet}"\n\nexport default function Layout({ children }) {\n  return <html lang="en">{children}</html>\n}\n`
    // Two root layouts, as Next.js's route groups have them: by its path, and through the alias.
    const cwd = project({}, [LORA], {
      "src/styles/globals.css":
        '@import "./reset.css";\n/* Kirana */\n@kirana;\n',
      "src/app/(site)/layout.tsx": layout("../../styles/globals.css"),
      "src/app/(admin)/layout.tsx": layout("@/styles/globals.css"),
      "src/app/(site)/page.tsx": "export default () => null\n",
    })
    const { code, text } = await add(cwd, "@acme/font-lora")
    expect(code).toBe(0)
    expect(text).toContain(
      "font: src/app/(admin)/layout.tsx: imports @fontsource-variable/lora\nfont: src/app/(site)/layout.tsx: imports @fontsource-variable/lora\n"
    )
    expect(text).not.toContain("by hand")
    for (const [script, stylesheet] of [
      ["src/app/(site)/layout.tsx", "../../styles/globals.css"],
      ["src/app/(admin)/layout.tsx", "@/styles/globals.css"],
    ] as const)
      expect(read(cwd, script)).toBe(
        layout(stylesheet).replace(
          `"${stylesheet}"\n`,
          `"${stylesheet}"\nimport "@fontsource-variable/lora"\n`
        )
      )
    // Once: the layouts have it now.
    expect((await add(cwd, "@acme/font-lora")).text).not.toContain("font: ")
  })

  it("lists a font item's stylesheet in an Angular CLI app's angular.json, after Kirana's", async () => {
    const font = (name: string, specifier: string): Item => ({
      name: `font-${name}`,
      type: "font",
      version: "1.0.0",
      dependencies: { [`@fontsource-variable/${name}`]: "^5.2.0" },
      font: { family: name, import: specifier },
    })
    const entry =
      'import "@kirana-style/core/stylesheet.css"\nimport { App } from "./app"\n\nApp()\n'
    const angular = `{
  "projects": {
    "app": {
      "architect": {
        "build": {
          "builder": "@kirana-style/angular:application",
          "options": {
            "browser": "src/main.ts"
          }
        }
      }
    }
  }
}
`
    const cwd = project(
      {},
      [
        font("lora", "@fontsource-variable/lora"),
        font("inter", "@fontsource-variable/inter/wght-italic.css"),
      ],
      { "src/main.ts": entry, "angular.json": angular }
    )
    const { code, text } = await add(cwd, "@acme/font-lora")
    expect(code).toBe(0)
    expect(text).toContain(
      "font: angular.json: styles list .kirana/kirana.css, @fontsource-variable/lora/index.css\n"
    )
    // A stylesheet named in full is listed as it is.
    expect((await add(cwd, "@acme/font-inter")).text).toContain(
      "font: angular.json: styles list @fontsource-variable/inter/wght-italic.css\n"
    )
    expect(read(cwd, "src/main.ts")).toBe(entry)
    expect(read(cwd, "angular.json")).toContain(
      '"options": {\n            "styles": [\n              ".kirana/kirana.css",\n              "@fontsource-variable/lora/index.css",\n              "@fontsource-variable/inter/wght-italic.css"\n            ],\n            "browser": "src/main.ts"\n'
    )
    // Once: angular.json lists it now.
    expect((await add(cwd, "@acme/font-lora")).text).not.toContain("font: ")
  })

  it("imports a font item's stylesheet in SvelteKit's +layout.svelte, its script", async () => {
    const LORA: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora",
      },
    }
    const cwd = project({}, [LORA], {
      "src/routes/+layout.svelte":
        '<script lang="ts">\n  import "@kirana-style/core/stylesheet.css"\n\n  let { children } = $props()\n</script>\n\n{@render children()}\n',
    })
    const { code, text } = await add(cwd, "@acme/font-lora")
    expect(code).toBe(0)
    expect(text).toContain(
      "font: src/routes/+layout.svelte: imports @fontsource-variable/lora\n"
    )
    expect(text).not.toContain("by hand")
    expect(read(cwd, "src/routes/+layout.svelte")).toBe(
      '<script lang="ts">\n  import "@kirana-style/core/stylesheet.css"\n  import "@fontsource-variable/lora"\n\n  let { children } = $props()\n</script>\n\n{@render children()}\n'
    )
  })

  it("installs from the app into the package its ui.workspace names, imported by the package's name (D-129)", async () => {
    const LORA: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora",
      },
    }
    // A Turborepo as shadcn/ui's monorepo template lays it out: the app imports `@workspace/ui`.
    const top = mkdtempSync(path.join(root, "workspace-"))
    const files: Record<string, string> = {
      "package.json": JSON.stringify({
        private: true,
        workspaces: ["apps/*", "packages/*"],
      }),
      "apps/web/package.json": JSON.stringify({
        dependencies: { react: "^19.0.0" },
      }),
      "apps/web/kirana.config.json": JSON.stringify({
        ui: { workspace: "../../packages/ui" },
      }),
      "apps/web/src/main.tsx":
        'import "@kirana-style/core/stylesheet.css"\nimport { App } from "./app"\n\nApp()\n',
      "packages/ui/package.json": JSON.stringify({
        name: "@workspace/ui",
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
      }),
      "packages/ui/tsconfig.json":
        '{ "compilerOptions": { "paths": { "@workspace/ui/*": ["./src/*"] } } }',
      "packages/ui/kirana.config.json": JSON.stringify({
        ui: { registries: { "@acme": "acme/{name}.json" }, base: "base" },
      }),
      ...Object.fromEntries(
        [KIT, SX, BUTTON, LORA].map((item) => [
          `packages/ui/acme/${item.name}.json`,
          JSON.stringify(item),
        ])
      ),
    }
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(top, name)), { recursive: true })
      writeFileSync(path.join(top, name), text)
    }
    const app = path.join(top, "apps/web")
    const ui = path.join(top, "packages/ui")
    const { code, text, ran } = await add(
      app,
      "@acme/button",
      "@acme/font-lora"
    )
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "workspace: ui installs into ../../packages/ui (@workspace/ui), as ui.workspace names it",
      "@acme/kit 1.0.0",
      "  + src/lib/kit/axes.ts",
      "  + app/globals.css",
      "@acme/sx 1.0.0 · react/base",
      "  + src/lib/sx.ts",
      "@acme/button 1.2.0 · react/base",
      "  + src/components/button.styles.ts",
      "  + src/components/button.tsx",
      "@acme/font-lora 1.0.0",
      "font: src/main.tsx: imports @fontsource-variable/lora",
      "packages: npm install @base-ui/react@^1.9.0",
      "packages: app: npm install @fontsource-variable/lora@^5.2.0",
      "format: neither the package's, the app's nor the workspace's package.json lists a formatter (vite-plus, @biomejs/biome, oxfmt, prettier) or a format script: the files stay as they were written",
      "kirana-style.lock.json: 4 item(s) recorded",
      "check: kirana-style check on 4 file(s)",
      "0 diagnostic(s), 0 error(s)",
      "",
    ])
    // In the package, as `@workspace/ui/…`; its packages and lockfile there, the font and its
    // package in the app, which imports it.
    expect(ran).toEqual([
      ["npm install @base-ui/react@^1.9.0", ui],
      ["npm install @fontsource-variable/lora@^5.2.0", app],
    ])
    expect(read(ui, "src/components/button.tsx")).toBe(
      "import { button } from \"@workspace/ui/components/button.styles\"\nimport type { Sx } from '@workspace/ui/lib/sx'\nexport const Button = () => button\n"
    )
    expect(read(ui, "src/components/button.styles.ts")).toContain(
      'from "@workspace/ui/lib/kit/axes"'
    )
    expect(Object.keys(readLockfile(ui).items)).toHaveLength(4)
    expect(readLockfile(app).items).toEqual({})
    expect(read(app, "src/main.tsx")).toContain(
      'import "@fontsource-variable/lora"\n'
    )

    // The app's install failing stops it before the lockfile, as the package's does.
    let failed = ""
    const exit = await main(
      ["add", "@acme/font-lora", "--no-check"],
      app,
      (chunk) => void (failed += chunk),
      { run: (_, where) => (where === app ? 1 : 0) }
    )
    expect(exit).toBe(1)
    expect(failed).toContain(
      "npm install @fontsource-variable/lora@^5.2.0 failed: the files are written, the lockfile is not\n"
    )
    // What the app lists is what counts, whatever the package lists: nothing left to install.
    writeFileSync(
      path.join(app, "package.json"),
      JSON.stringify({
        dependencies: {
          react: "^19.0.0",
          "@fontsource-variable/lora": "^5.2.0",
        },
      })
    )
    expect((await add(app, "@acme/font-lora", "--no-check")).ran).toEqual([])
  })

  it("stops on a ui.workspace it cannot follow (D-129)", async () => {
    const top = mkdtempSync(path.join(root, "workspace-"))
    const at = (directory: string, files: Record<string, string>) => {
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(top, directory, name)), {
          recursive: true,
        })
        writeFileSync(path.join(top, directory, name), text)
      }
      return path.join(top, directory)
    }
    const config = (ui: Record<string, unknown>) =>
      JSON.stringify({ ui: { workspace: "../ui", ...ui } })
    const without = at("bare", { "kirana.config.json": config({}) })
    at("ui", { "package.json": JSON.stringify({ name: "@workspace/ui" }) })
    const bare = await add(without, "@acme/button")
    expect(bare.code).toBe(2)
    expect(bare.text).toContain(
      "ui.workspace names ../ui, which has no kirana.config: kirana-style ui init --workspace sets it up"
    )
    const both = await add(
      at("both", { "kirana.config.json": config({ base: "base" }) }),
      "@acme/button"
    )
    expect(both.text).toContain(
      "ui.workspace names the package ui installs into: set base in its configuration instead"
    )
    at("ui", {
      "kirana.config.json": JSON.stringify({ ui: { workspace: "../x" } }),
    })
    const chained = await add(
      at("chained", { "kirana.config.json": config({}) }),
      "@acme/button"
    )
    expect(chained.text).toContain(
      "ui.workspace in the package ui installs into: only the app names it"
    )
    at("unnamed", { "package.json": "{}" })
    const unnamed = await add(
      at("app", {
        "kirana.config.json": JSON.stringify({
          ui: { workspace: "../unnamed" },
        }),
      }),
      "@acme/button"
    )
    expect(unnamed.text).toContain(
      "a workspace package needs its name, which its aliases start with"
    )
  })

  it("installs the range the project's base takes, and an item built before still installs", async () => {
    // Built by `ui build` from two Solid bases on two majors of `solid-sonner`.
    const source = mkdtempSync(path.join(root, "solid-source-"))
    const sources: Record<string, string> = {
      "package.json": JSON.stringify({
        dependencies: { clsx: "^2.1.1", "solid-sonner": "0.3.3" },
      }),
      "bases/solid-uisdk/package.json": JSON.stringify({
        dependencies: { "solid-sonner": "^1.0.0" },
      }),
      "src/lib/toaster.ts":
        'import clsx from "clsx"\nimport { toast } from "solid-sonner"\nexport const show = [clsx, toast]\n',
      "bases/solid-ark/ui/toast.tsx": "export const Toast = 1\n",
      "bases/solid-uisdk/ui/toast.tsx": "export const Toast = 2\n",
    }
    for (const [name, text] of Object.entries(sources)) {
      mkdirSync(path.dirname(path.join(source, name)), { recursive: true })
      writeFileSync(path.join(source, name), text)
    }
    const built = buildRegistry(
      {
        items: [
          {
            name: "toast",
            type: "component",
            version: "1.0.0",
            files: ["src/lib/toaster.ts"],
            frameworks: {
              solid: {
                ark: { files: ["bases/solid-ark/ui/toast.tsx"] },
                uisdk: { files: ["bases/solid-uisdk/ui/toast.tsx"] },
              },
            },
          },
        ],
      },
      source
    )
    expect(built.problems).toEqual([])
    const solid = {
      "package.json": JSON.stringify({
        dependencies: { "solid-js": "^1.9.0", "@kirana-style/core": "0.3.2" },
      }),
    }
    for (const [base, range] of [
      ["ark", "0.3.3"],
      ["uisdk", "^1.0.0"],
    ]) {
      const cwd = project({ framework: "solid", base }, built.items, solid)
      const { code, commands } = await add(cwd, "@acme/toast", "--no-check")
      expect(code).toBe(0)
      expect(commands).toEqual([
        `npm install clsx@^2.1.1 solid-sonner@${range}`,
      ])
    }
    // One range for every base, at the item, as `ui build` wrote it before.
    const before: Item = {
      ...built.items[0]!,
      dependencies: { clsx: "^2.1.1", "solid-sonner": "0.3.3" },
      frameworks: {
        solid: {
          ark: { files: built.items[0]!.frameworks!.solid!.ark!.files },
          uisdk: { files: built.items[0]!.frameworks!.solid!.uisdk!.files },
        },
      },
    }
    expect(check(before).problems).toEqual([])
    const cwd = project({ framework: "solid", base: "uisdk" }, [before], solid)
    const { code, commands } = await add(cwd, "@acme/toast", "--no-check")
    expect(code).toBe(0)
    expect(commands).toEqual(["npm install clsx@^2.1.1 solid-sonner@0.3.3"])
  })

  it("runs the package manager without a shell, a signal or a missing program as a failure", () => {
    const node = process.execPath
    expect(runProgram([node, "-e", "process.exit(3)"], root)).toBe(3)
    expect(
      runProgram([node, "-e", "process.kill(process.pid, 'SIGKILL')"], root)
    ).toBe(1)
    const said: string[] = []
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((text) => (said.push(String(text)), true))
    expect(runProgram(["kirana-no-such-program"], root)).toBe(1)
    stderr.mockRestore()
    expect(said.join("")).toMatch(/^kirana-no-such-program: .*ENOENT/)
  })

  it("passes a name or a path as one argument, which no shell reads", () => {
    const at = mkdtempSync(path.join(root, "argv-"))
    const proof = path.join(at, "proof")
    const hostile = `x$(touch ${proof})\`touch ${proof}\`;touch ${proof}`
    const received = path.join(at, "received.json")
    const script = `require("fs").writeFileSync(${JSON.stringify(received)}, JSON.stringify(process.argv.slice(1)))`
    expect(runProgram([process.execPath, "-e", script, hostile], at)).toBe(0)
    expect(JSON.parse(readFileSync(received, "utf8"))).toEqual([hostile])
    expect(existsSync(proof)).toBe(false)
  })

  it("runs a .cmd shim on Windows through cmd.exe, each argument quoted and escaped", () => {
    const calls: unknown[][] = []
    const spawn = ((...args: unknown[]) => (
      calls.push(args),
      { status: 0 }
    )) as unknown as typeof spawnSync
    const command = ["npm", "install", "@base-ui/react@^1.9.0", "a@>=1 <2 || 3"]
    expect(runProgram(command, root, "win32", spawn)).toBe(0)
    expect(calls).toEqual([
      [
        'npm ^"install^" ^"@base-ui/react@^^1.9.0^" ^"a@^>=1^ ^<2^ ^|^|^ 3^"',
        { cwd: root, shell: true, stdio: "inherit" },
      ],
    ])
    expect(runProgram(["npm"], root, "linux", spawn)).toBe(0)
    expect(calls[1]).toEqual(["npm", [], { cwd: root, stdio: "inherit" }])
    // A formatter on route files: each path one quoted word, `./` before a leading `-`.
    const format = ["npx", "prettier", "--write", "routes/$id.tsx"]
    expect(
      runProgram([...format, "./-components/a=b~c.tsx"], root, "win32", spawn)
    ).toBe(0)
    expect(calls[2]![0]).toBe(
      'npx ^"prettier^" ^"--write^" ^"routes/$id.tsx^" ^"./-components/a=b~c.tsx^"'
    )
  })

  it("writes a word for cmd.exe as the program's parser reads it back", () => {
    expect(cmdWord("plain")).toBe('^"plain^"')
    // A quote is escaped for the program, the backslashes before it doubled; so are the ones
    // before the closing quote, and no others.
    expect(cmdWord('a\\"b')).toBe('^"a\\\\\\^"b^"')
    expect(cmdWord("a\\b\\")).toBe('^"a\\b\\\\^"')
    expect(cmdWord("%PATH%!x!&(y)")).toBe('^"^%PATH^%^!x^!^&^(y^)^"')
    // The characters of route files: cmd.exe reads none of `$ = ~ { } @ + -` (cross-spawn leaves
    // them too), so they stay as they are inside the quotes; brackets and parentheses are escaped.
    for (const character of ["$", "=", "~", "{", "}", "@", "+", "-", "."])
      expect(cmdWord(`a${character}b`)).toBe(`^"a${character}b^"`)
    expect(cmdWord("src/routes/{-$locale}/[id=integer]/~x.tsx")).toBe(
      '^"src/routes/{-$locale}/^[id=integer^]/~x.tsx^"'
    )
    expect(cmdWord("app/@modal/(..)photo/+page.tsx")).toBe(
      '^"app/@modal/^(..^)photo/+page.tsx^"'
    )
    expect(cmdWord("./-components/card.tsx")).toBe('^"./-components/card.tsx^"')
    // A long run of backslashes no quote follows is copied as it is, read once.
    const run = "\\".repeat(20_000)
    expect(cmdWord(`${run}x`)).toBe(`^"${run}x^"`)
  })

  it("refuses an item whose package name, range or path holds a character a shell reads, before anything runs", async () => {
    const card = (
      dependencies: Record<string, string>,
      where = "card.tsx"
    ): Item => ({
      name: "card",
      type: "component",
      version: "1.0.0",
      dependencies,
      files: [file(where, "ui", "export const Card = 1\n")],
    })
    const refused = async (item: Item) => {
      const cwd = project({ base: "base" }, [item])
      const result = await add(cwd, "@acme/card", "--no-check")
      expect(result).toMatchObject({ code: 1, commands: [] })
      expect(existsSync(path.join(cwd, "src/components/ui"))).toBe(false)
      return result.text.replace(`${pathToFileURL(cwd).href}/`, "")
    }
    expect(await refused(card({ "x$(touch proof)": "1.0.0" }))).toBe(
      'acme/card.json: /dependencies/x$(touch proof) its name must not hold "$"\n'
    )
    expect(await refused(card({ "left-pad": "1.0.0; touch proof" }))).toBe(
      'acme/card.json: /dependencies/left-pad must not hold ";"\n'
    )
    expect(await refused(card({}, "card-`touch proof`.tsx"))).toBe(
      'acme/card.json: /files/0/path must not hold "`"\n'
    )
  })

  it("installs a range with spaces and operators as one argument, and prints it quoted", async () => {
    const item: Item = {
      name: "card",
      type: "component",
      version: "1.0.0",
      dependencies: {
        "left-pad": ">=1.2.0 <2",
        "@scope/x.y_z": "npm:other@^1",
      },
      files: [file("(group)/[slug]/+page.tsx", "ui", "export {}\n")],
    }
    const cwd = project({ base: "base" }, [item])
    let text = ""
    const ran: (readonly string[])[] = []
    const code = await main(
      ["add", "@acme/card", "--no-check"],
      cwd,
      (chunk) => void (text += chunk),
      { run: (words) => (ran.push(words), 0) }
    )
    expect(code).toBe(0)
    expect(ran).toEqual([
      ["npm", "install", "@scope/x.y_z@npm:other@^1", "left-pad@>=1.2.0 <2"],
    ])
    expect(text).toContain(
      "\npackages: npm install @scope/x.y_z@npm:other@^1 'left-pad@>=1.2.0 <2'\n"
    )
    expect(
      existsSync(path.join(cwd, "src/components/ui/(group)/[slug]/+page.tsx"))
    ).toBe(true)
  })

  it("keeps the files when a package fails to install, and says the lockfile is not written", async () => {
    const cwd = project()
    let text = ""
    const code = await main(
      ["add", "@acme/button"],
      cwd,
      (chunk) => void (text += chunk),
      { run: () => 1 }
    )
    expect(code).toBe(1)
    expect(text).toMatch(
      /npm install @base-ui\/react@\^1\.9\.0 failed: the files are written, the lockfile is not\n$/
    )
    expect(read(cwd, "src/lib/sx.ts")).toBe("export type Sx = {}\n")
    expect(() => read(cwd, "kirana-style.lock.json")).toThrow()
  })
})

describe("D-108 where an alias points", () => {
  const write = (files: Record<string, string>) => {
    const directory = mkdtempSync(path.join(root, "tsconfig-"))
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(directory, name)), { recursive: true })
      writeFileSync(path.join(directory, name), text)
    }
    return directory
  }

  it("reads tsconfig.json's paths, the closest match, from baseUrl", () => {
    const cwd = write({
      "tsconfig.json": `{
        // comments are allowed
        "compilerOptions": {
          "baseUrl": "./app",
          "paths": { "@/*": ["./*"], "@/ui": ["./design/ui"], "~/*": ["./x/*"], "#": [] },
        },
      }`,
    })
    expect(aliasDirectory(cwd, "@/components/ui")).toBe(
      path.join(cwd, "app/components/ui")
    )
    expect(aliasDirectory(cwd, "@/ui")).toBe(path.join(cwd, "app/design/ui"))
    expect(() => aliasDirectory(cwd, "lib")).toThrow(
      'lib: no compilerOptions.paths entry in tsconfig.json maps it to a directory (for example "@/*": ["./src/*"])'
    )
  })

  it("follows extends, then references, as Vite's and Next.js's templates split them", () => {
    const extended = write({
      "tsconfig.json": '{ "extends": "./tsconfig.base.json" }',
      "tsconfig.base.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    })
    expect(aliasDirectory(extended, "@/lib")).toBe(
      path.join(extended, "src/lib")
    )
    // A package, a path without `.json`, an array whose last entry wins, as TypeScript reads them.
    const packaged = write({
      "tsconfig.json":
        '{ "extends": ["@workspace/tsconfig/app", "./tsconfig.base"] }',
      "tsconfig.base.json": "{}",
      "node_modules/@workspace/tsconfig/app.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    })
    expect(aliasDirectory(packaged, "@/lib")).toBe(
      path.join(packaged, "node_modules/@workspace/tsconfig/src/lib")
    )
    const later = write({
      "tsconfig.json": '{ "extends": ["./first", "./second.json"] }',
      "first.json": '{ "compilerOptions": { "paths": { "@/*": ["./a/*"] } } }',
      "second.json": '{ "compilerOptions": { "paths": { "@/*": ["./b/*"] } } }',
    })
    expect(aliasDirectory(later, "@/lib")).toBe(path.join(later, "b/lib"))
    const referenced = write({
      "tsconfig.json":
        '{ "extends": "@tsconfig/strictest", "references": [{ "path": "./tsconfig.node.json" }, { "path": "./app" }, {}] }',
      "tsconfig.node.json": '{ "references": [{ "path": "./tsconfig.json" }] }',
      "app/tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["../src/*"] } } }',
    })
    expect(aliasDirectory(referenced, "@/lib")).toBe(
      path.join(referenced, "src/lib")
    )
    expect(() => aliasDirectory(write({}), "@/lib")).toThrow(
      "no compilerOptions"
    )
  })

  it("names the framework only when the project depends on exactly one", () => {
    const of = (dependencies: Record<string, string>) =>
      frameworkOf(
        readProject(write({ "package.json": JSON.stringify({ dependencies }) }))
      )
    expect(of({ "solid-js": "1" })).toBe("solid")
    expect(of({ "@angular/core": "20", svelte: "5" })).toBeUndefined()
    expect(of({})).toBeUndefined()
    // An adapter that installs the framework as its peer names it, beside the framework or not:
    // Astro's islands, Inertia's client, TanStack Start on Solid.
    expect(of({ astro: "7", "@astrojs/react": "7", react: "19" })).toBe("react")
    expect(of({ "@inertiajs/react": "3" })).toBe("react")
    expect(of({ "@tanstack/solid-start": "1" })).toBe("solid")
    // Solid 2's DOM runtime, whose peer is `solid-js`.
    expect(of({ "@solidjs/web": "2" })).toBe("solid")
    expect(of({ "@astrojs/vue": "6", "@astrojs/svelte": "8" })).toBeUndefined()
  })
})

describe("KRN-DX-025 the lockfile, written", () => {
  it("sorts its items and their files", () => {
    const cwd = mkdtempSync(path.join(root, "lock-"))
    const entry = (files: string[]) => ({
      registry: "r/{name}.json",
      version: "1.0.0",
      files: Object.fromEntries(
        files.map((name) => [name, { source: hashOf(""), written: hashOf("") }])
      ),
    })
    writeLockfile(cwd, {
      lockfileVersion: 1,
      items: { "@b/y": entry(["z.ts", "a.ts"]), "@a/x": entry([]) },
    })
    const text = readFileSync(path.join(cwd, "kirana-style.lock.json"), "utf8")
    expect(text.indexOf("@a/x")).toBeLessThan(text.indexOf("@b/y"))
    expect(text.indexOf('"a.ts"')).toBeLessThan(text.indexOf('"z.ts"'))
    expect(readLockfile(cwd).items["@b/y"]!.version).toBe("1.0.0")
  })
})

describe("ui add checks the runtime a base needs", () => {
  /** A Solid component on Ark UI, Kirana UI and ui-sdk, which alone needs Solid 2. */
  const DIALOG: Item = {
    name: "dialog",
    type: "component",
    version: "1.0.0",
    frameworks: {
      solid: Object.fromEntries(
        ["ark", "kirana", "uisdk"].map((base) => [
          base,
          { files: [file("dialog.tsx", "ui", `${base}\n`)] },
        ])
      ),
    },
  }
  /** `@acme`'s index, naming what ui-sdk needs unless `requires` is given (none for `null`). */
  const index = (
    requires: Record<string, unknown> | null = { solid: { uisdk: "solid2" } }
  ) =>
    JSON.stringify({
      ...(requires === null ? {} : { requires }),
      items: [
        {
          name: "dialog",
          type: "component",
          version: "1.0.0",
          frameworks: { solid: ["ark", "kirana", "uisdk"], react: ["aria"] },
        },
      ],
    })
  const SOLID1 = { "solid-js": "^1.9.9" }
  const SOLID2 = { "solid-js": "^2.0.3", "@solidjs/web": "^2.0.3" }
  /** A Solid project on these packages, with this base, adding the dialog from `@acme`. */
  const adding = async (
    base: string,
    dependencies: Record<string, string>,
    requires?: Record<string, unknown> | null
  ) => {
    const cwd = project({ base }, [DIALOG], {
      "package.json": JSON.stringify({ dependencies }),
      "acme/index.json": index(requires),
    })
    return { cwd, ...(await add(cwd, "@acme/dialog", "--no-check")) }
  }

  it("refuses a base on another runtime than the project's, before writing", async () => {
    const solid1 = await adding("uisdk", SOLID1)
    expect(solid1).toMatchObject({
      code: 1,
      text: "@acme/dialog: @acme's solid/uisdk base needs solid2, and the project is on solid1: set ui.base to a base on solid1 (ark, kirana)\n",
      commands: [],
    })
    expect(existsSync(path.join(solid1.cwd, "src/components/ui"))).toBe(false)
    // The reverse: a Solid 2 project, on a base the index leaves on Solid 1.
    expect((await adding("ark", SOLID2)).text).toBe(
      "@acme/dialog: @acme's solid/ark base needs solid1, and the project is on solid2: set ui.base to a base on solid2 (uisdk)\n"
    )
    // A Solid 2 project on a range of solid-js alone, and an item with no base for it.
    expect(
      (
        await adding(
          "ark",
          { "solid-js": "2.0.3" },
          { solid: { uisdk: "solid2", kirana: "solid2", ark: "solid1" } }
        )
      ).text
    ).toBe(
      "@acme/dialog: @acme's solid/ark base needs solid1, and the project is on solid2: set ui.base to a base on solid2 (kirana, uisdk)\n"
    )
    expect(
      (
        await adding("uisdk", SOLID1, {
          solid: { uisdk: "solid2", ark: "solid2", kirana: "solid2" },
        })
      ).text
    ).toBe(
      "@acme/dialog: @acme's solid/uisdk base needs solid2, and the project is on solid1: it has no solid base on solid1\n"
    )
  })

  it("takes the first of its registry's default bases that runs on the project's runtime", async () => {
    /** A Solid project on these packages that names no base, adding the dialog from `@acme`. */
    const defaulting = async (
      defaultBase: string | string[],
      dependencies: Record<string, string>,
      requires: Record<string, unknown> | null = { solid: { uisdk: "solid2" } }
    ) => {
      const cwd = project({}, [DIALOG], {
        "package.json": JSON.stringify({ dependencies }),
        "acme/index.json": JSON.stringify({
          ...JSON.parse(index(requires)),
          defaultBase: { solid: defaultBase },
        }),
      })
      return (await add(cwd, "@acme/dialog", "--no-check")).text
    }
    const list = ["uisdk", "ark"]
    expect(await defaulting(list, SOLID2)).toContain(
      "@acme/dialog 1.0.0 · solid/uisdk\n"
    )
    expect(await defaulting(list, SOLID1)).toContain(
      "@acme/dialog 1.0.0 · solid/ark\n"
    )
    // Nothing is refused where the packages or the index do not say: the first.
    expect(await defaulting(list, { "solid-js": "catalog:" })).toContain(
      "@acme/dialog 1.0.0 · solid/uisdk\n"
    )
    expect(await defaulting(list, SOLID1, null)).toContain(
      "@acme/dialog 1.0.0 · solid/uisdk\n"
    )
    // One name is one choice, refused as a named base is.
    expect(await defaulting("uisdk", SOLID1)).toBe(
      "@acme/dialog: @acme's solid/uisdk base needs solid2, and the project is on solid1: set ui.base to a base on solid1 (ark, kirana)\n"
    )
    // No base of the list runs: the first is refused, and the others named.
    expect(
      await defaulting(["uisdk", "kirana"], SOLID1, {
        solid: { uisdk: "solid2", kirana: "solid2" },
      })
    ).toBe(
      "@acme/dialog: @acme's solid/uisdk base needs solid2, and the project is on solid1 (no other default of @acme's runs on solid1: kirana): set ui.base to a base on solid1 (ark)\n"
    )
  })

  it("installs a base on the project's runtime, and checks nothing the index or the project does not say", async () => {
    const passes = async (...args: Parameters<typeof adding>) => {
      const { code, text } = await adding(...args)
      expect([args, code]).toEqual([args, 0])
      expect(text).toContain(`@acme/dialog 1.0.0 · solid/${args[0]}\n`)
    }
    await passes("uisdk", SOLID2)
    await passes("ark", SOLID1)
    // An index without `requires`, or without it for the framework.
    await passes("uisdk", SOLID1, null)
    await passes("uisdk", SOLID1, { react: { aria: "react20" } })
    // A range without a number does not say which Solid.
    await passes("uisdk", { "solid-js": "catalog:" })
  })
})

describe("D-107 a file an item gives the project as its own", () => {
  const owned = (
    where: string,
    type: RegistryFile["type"],
    content: string
  ): RegistryFile => ({ ...file(where, type, content), owner: "project" })
  const ROOT =
    'import { brand } from "@/registry/lib/brand"\nexport const root = brand\n'
  const BRAND = "export const brand = 1\n"
  const MINE = "export const brand = 2\n"
  const PLACE = "src/lib/brand.ts"
  /** A design system whose `root.ts` reads the brand it gives the project. */
  const theme = (version = "1.0.0", brand = BRAND): Item => ({
    name: "theme",
    type: "design-system",
    version,
    files: [
      file("theme/root.ts", "lib", ROOT),
      owned("brand.ts", "lib", brand),
    ],
  })

  it("writes it where the project has none, lays it out, and records nothing of it", async () => {
    const cwd = project(undefined, [theme()], {
      "package.json": JSON.stringify({
        devDependencies: { prettier: "^3" },
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
      }),
      "node_modules/prettier/package.json": "{}",
    })
    const { code, text, commands } = await add(cwd, "@acme/theme")
    expect(code).toBe(0)
    expect(text).toContain(
      "@acme/theme 1.0.0\n  + src/lib/theme/root.ts\n  + src/lib/brand.ts: yours from now on\n"
    )
    expect(read(cwd, PLACE)).toBe(BRAND)
    expect(read(cwd, "src/lib/theme/root.ts")).toBe(
      'import { brand } from "@/lib/brand"\nexport const root = brand\n'
    )
    // The project's formatter lays it out with the rest, the once it is written.
    expect(commands).toEqual([
      "npx prettier --write --ignore-unknown src/lib/theme/root.ts src/lib/brand.ts",
    ])
    expect(Object.keys(readLockfile(cwd).items["@acme/theme"]!.files)).toEqual([
      "src/lib/theme/root.ts",
    ])
    // A dry run names it and writes nothing.
    const dry = project(undefined, [theme()])
    expect((await add(dry, "@acme/theme", "--dry-run")).text).toContain(
      "  + src/lib/brand.ts: yours from now on\n"
    )
    expect(existsSync(path.join(dry, PLACE))).toBe(false)
  })

  it("leaves the one the project has, whatever it holds and whatever the command is told", async () => {
    const cwd = project(undefined, [theme()], { [PLACE]: MINE })
    for (const flags of [[], ["--overwrite"], ["--keep"]]) {
      const { code, text, commands } = await add(cwd, "@acme/theme", ...flags)
      expect(code).toBe(0)
      expect(text).toContain("  ~ src/lib/brand.ts: yours, left as it is\n")
      expect(text).not.toContain("would change beyond formatting")
      expect(text).not.toContain("are kept")
      // Nothing to lay out the second time: the registry's file is as it was written.
      expect(commands).toEqual([])
      expect(read(cwd, PLACE)).toBe(MINE)
      expect(
        Object.keys(readLockfile(cwd).items["@acme/theme"]!.files)
      ).toEqual(["src/lib/theme/root.ts"])
    }
    // A new version of the item, with other text for it: still the project's.
    writeFileSync(
      path.join(cwd, "acme/theme.json"),
      JSON.stringify(theme("1.1.0", "export const brand = 3\n"))
    )
    expect((await add(cwd, "@acme/theme")).code).toBe(0)
    expect(read(cwd, PLACE)).toBe(MINE)
    // Deleted, it is written again, as the registry has it now.
    rmSync(path.join(cwd, PLACE))
    expect((await add(cwd, "@acme/theme")).text).toContain(
      "  + src/lib/brand.ts: yours from now on\n"
    )
    expect(read(cwd, PLACE)).toBe("export const brand = 3\n")
  })

  it("provides what another item imports, and asks for none of the packages its registry text draws from", async () => {
    // A component that reads the project's brand, which draws an icon in the registry's text.
    const icons: Item = {
      name: "icons",
      type: "lib",
      version: "1.0.0",
      files: [
        owned(
          "brand.tsx",
          "lib",
          'import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"\nexport const Brand = () => <IconPlaceholder lucide="ChevronDownIcon" />\n'
        ),
      ],
    }
    const badge: Item = {
      name: "badge",
      type: "component",
      version: "1.0.0",
      registryDependencies: ["icons"],
      styles: [
        file(
          "badge.styles.ts",
          "ui",
          'import { Brand } from "@/registry/lib/brand"\nexport const badge = Brand\n'
        ),
      ],
    }
    const fresh = project({}, [icons, badge])
    const first = await add(fresh, "@acme/badge")
    expect(first.code).toBe(0)
    expect(first.commands).toEqual(["npm install lucide-react"])
    expect(read(fresh, "src/components/ui/badge.styles.ts")).toContain(
      'from "@/lib/brand"'
    )
    // With a brand of its own there before: the import is provided, the registry's icons are not its.
    const there = project({}, [icons, badge], {
      "src/lib/brand.tsx": "export const Brand = () => null\n",
    })
    const second = await add(there, "@acme/badge")
    expect(second.code).toBe(0)
    expect(second.text).toContain(
      "  ~ src/lib/brand.tsx: yours, left as it is\n"
    )
    expect(second.commands).toEqual([])
    expect(read(there, "src/lib/brand.tsx")).toBe(
      "export const Brand = () => null\n"
    )
  })

  it("counts an info in it as the project's own, from the run that writes it", async () => {
    const bridged = (name: string) =>
      `import { css } from "@kirana-style/core"\nexport const ${name} = (width: string) => css({ width })\n`
    const sized: Item = {
      name: "sized",
      type: "lib",
      version: "1.0.0",
      files: [
        file("sized/theirs.ts", "lib", bridged("theirs")),
        owned("sized/mine.ts", "lib", bridged("mine")),
      ],
    }
    const cwd = project({}, [sized])
    const { code, text } = await add(cwd, "@acme/sized")
    expect(code).toBe(0)
    expect(text).toMatch(
      /\n1 info\(s\) not shown; kirana-style check src\/lib\/sized\/mine\.ts shows them\n1 diagnostic\(s\), 0 error\(s\)\n$/
    )
  })

  it("stays the project's in the build of it a design installs", async () => {
    const styled: Item = {
      name: "styled",
      type: "lib",
      version: "1.0.0",
      styles: [
        owned("styled.styles.ts", "ui", "written\n"),
        file("other.styles.ts", "ui", "other\n"),
      ],
      flattened: {
        axes: {
          color: {
            stone: [
              file("styled.styles.ts", "ui", "stone\n"),
              file("other.styles.ts", "ui", "other stone\n"),
            ],
          },
        },
      },
    }
    const cwd = project({ design: { color: "stone" } }, [styled])
    const first = await add(cwd, "@acme/styled", "--no-check")
    expect(first.text).toContain(
      "  + src/components/ui/styled.styles.ts: yours from now on\n  + src/components/ui/other.styles.ts\n"
    )
    expect(read(cwd, "src/components/ui/styled.styles.ts")).toBe("stone\n")
    expect(Object.keys(readLockfile(cwd).items["@acme/styled"]!.files)).toEqual(
      ["src/components/ui/other.styles.ts"]
    )
    writeFileSync(
      path.join(cwd, "src/components/ui/styled.styles.ts"),
      "mine\n"
    )
    expect((await add(cwd, "@acme/styled", "--no-check")).text).toContain(
      "  ~ src/components/ui/styled.styles.ts: yours, left as it is\n"
    )
    expect(read(cwd, "src/components/ui/styled.styles.ts")).toBe("mine\n")
  })

  it("is a value the item schema knows, and no other", () => {
    const item = theme()
    expect(check(item).problems).toEqual([])
    expect(
      check({
        ...item,
        files: [{ ...item.files![1]!, owner: "registry" }],
      }).problems
    ).toEqual([
      { pointer: "/files/0/owner", message: "must be one of project" },
    ])
  })
})

describe("D-142 ui add beside what the project changed", () => {
  /** A second component on the design system and the helper `BUTTON` is on. */
  const CARD: Item = {
    name: "card",
    type: "component",
    version: "1.0.0",
    registryDependencies: ["kit"],
    styles: [
      file(
        "card.styles.ts",
        "ui",
        'import { axes } from "@/registry/lib/kit/axes"\nexport const card = axes\n'
      ),
    ],
    frameworks: {
      react: {
        base: {
          files: [
            file(
              "card.tsx",
              "ui",
              "import type { Sx } from '@/registry/lib/sx'\nexport const Card = 1\n"
            ),
          ],
          registryDependencies: ["sx"],
        },
      },
    },
  }
  const MINE = "export const axes = { mine: 1 }\n"
  const AXES = "src/lib/kit/axes.ts"
  const NO_FORMATTER =
    "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written"

  /** A project with `BUTTON` installed, whose design system's file the project then changed. */
  async function themed() {
    const cwd = project(undefined, [KIT, SX, BUTTON, CARD])
    expect((await add(cwd, "@acme/button")).code).toBe(0)
    writeFileSync(path.join(cwd, AXES), MINE)
    return cwd
  }
  /** `@acme/kit` published again: its version, and the two files' content. */
  const publishKit = (
    cwd: string,
    version: string,
    axes: string,
    css = ":root {}\n"
  ) =>
    writeFileSync(
      path.join(cwd, "acme/kit.json"),
      JSON.stringify({
        ...KIT,
        version,
        files: [
          file("kit/axes.ts", "lib", axes),
          file("globals.css", "file", css, "app/globals.css"),
        ],
      })
    )
  /** `kirana-style ui <argv…>` in `cwd`: the exit code and the output. */
  async function ui(cwd: string, ...argv: string[]) {
    let text = ""
    const code = await main(argv, cwd, (chunk) => void (text += chunk), {
      run: () => 0,
    })
    return { code, text }
  }

  it("leaves an item the named ones need as it is, where its registry has nothing new for it", async () => {
    const cwd = await themed()
    const before = readLockfile(cwd)
    const { code, text, commands } = await add(cwd, "@acme/card")
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "installed as the registry has them, left as they are: @acme/kit, @acme/sx",
      "@acme/card 1.0.0 · react/base",
      "  + src/components/ui/card.styles.ts",
      "  + src/components/ui/card.tsx",
      NO_FORMATTER,
      "kirana-style.lock.json: 1 item(s) recorded",
      "check: kirana-style check on 2 file(s)",
      "0 diagnostic(s), 0 error(s)",
      "",
    ])
    expect(commands).toEqual([])
    expect(read(cwd, AXES)).toBe(MINE)
    // What the new files import is what the items left provide.
    expect(read(cwd, "src/components/ui/card.styles.ts")).toContain(
      'from "@/lib/kit/axes"'
    )
    expect(read(cwd, "src/components/ui/card.tsx")).toContain("'@/lib/sx'")
    const after = readLockfile(cwd)
    expect(Object.keys(after.items)).toEqual([
      "@acme/button",
      "@acme/card",
      "@acme/kit",
      "@acme/sx",
    ])
    expect(after.items["@acme/kit"]).toEqual(before.items["@acme/kit"])
    expect(after.items["@acme/sx"]).toEqual(before.items["@acme/sx"])
    // The project's change is still what `diff` shows.
    expect((await ui(cwd, "diff")).text).toContain(
      `@acme/kit: ${AXES}: the project changed it\n`
    )
  })

  it("places an installed item again when it is named", async () => {
    const cwd = await themed()
    const refused = await add(cwd, "@acme/card", "@acme/kit")
    expect(refused.code).toBe(1)
    expect(refused.text).toContain(
      "installed as the registry has them, left as they are: @acme/sx\n"
    )
    expect(refused.text).toContain(`@acme/kit 1.0.0\n  ! ${AXES}\n`)
    expect(read(cwd, AXES)).toBe(MINE)
    expect(existsSync(path.join(cwd, "src/components/ui/card.tsx"))).toBe(false)
  })

  it.each<[string, (locked: Locked) => void]>([
    ["registry", (locked) => (locked.registry = "elsewhere/{name}.json")],
    ["version", (locked) => (locked.version = "0.9.0")],
    ["framework", (locked) => (locked.framework = "vue")],
    ["base", (locked) => (locked.base = "aria")],
    ["design", (locked) => (locked.design = "style=vega")],
  ])(
    "places an installed item again, named as updated, when the lockfile records another %s than installing it now gives",
    async (which, change) => {
      const cwd = await themed()
      const lockfile = readLockfile(cwd)
      change(lockfile.items["@acme/sx"]!)
      writeLockfile(cwd, lockfile)
      // The version it is installed at too, where that is what changed.
      const versions = `${which === "version" ? "0.9.0 → " : ""}1.0.0`
      const { code, text } = await add(cwd, "@acme/card")
      expect(code).toBe(0)
      expect(text).toContain(
        `installed as the registry has them, left as they are: @acme/kit\ninstalled, not as the registry has them now, updated: @acme/sx\n@acme/sx ${versions} · react/base\n  = src/lib/sx.ts\n`
      )
      const { files: _files, ...recorded } =
        readLockfile(cwd).items["@acme/sx"]!
      expect(recorded).toEqual({
        registry: "acme/{name}.json",
        version: "1.0.0",
        framework: "react",
        base: "base",
      })
    }
  )

  it("stops on a file the project changed in a new version of an item only needed, and names both ways out", async () => {
    const cwd = await themed()
    publishKit(cwd, "1.1.0", "export const axes = { next: 1 }\n")
    const refused = await add(cwd, "@acme/card")
    expect(refused.code).toBe(1)
    expect(refused.text).toContain(
      "installed as the registry has them, left as they are: @acme/sx\n"
    )
    expect(refused.text).toContain(
      `installed, not as the registry has them now, updated: @acme/kit\n@acme/kit 1.0.0 → 1.1.0\n  ! ${AXES}\n  = app/globals.css\n`
    )
    expect(refused.text).toMatch(
      /\n1 file\(s\) the project has would change beyond formatting \(!\): nothing written; --overwrite replaces them, --keep leaves them as they are\n$/
    )
    expect(existsSync(path.join(cwd, "src/components/ui/card.tsx"))).toBe(false)
  })

  it("names the installed items it updates before the ones it adds, and how to update them first", async () => {
    const cwd = project(undefined, [KIT, SX, BUTTON, CARD])
    expect((await add(cwd, "@acme/button")).code).toBe(0)
    const installed = read(cwd, AXES)
    publishKit(cwd, "1.1.0", "export const axes = { next: 1 }\n")
    const items = [
      "installed as the registry has them, left as they are: @acme/sx",
      "installed, not as the registry has them now, updated: @acme/kit",
      "@acme/kit 1.0.0 → 1.1.0",
      `  + ${AXES}: updated`,
      "  = app/globals.css",
      "@acme/card 1.0.0 · react/base",
      "  + src/components/ui/card.styles.ts",
      "  + src/components/ui/card.tsx",
    ]
    const dry = await add(cwd, "@acme/card", "--dry-run")
    expect(dry.code).toBe(0)
    expect(dry.text.split("\n")).toEqual([
      ...items,
      "to update what is installed first, on its own: kirana-style ui update @acme/kit",
      "dry run: nothing written",
      "",
    ])
    expect(read(cwd, AXES)).toBe(installed)
    // What that command would do.
    expect((await ui(cwd, "update", "@acme/kit", "--dry-run")).text).toContain(
      `@acme/kit 1.0.0 → 1.1.0\n  + ${AXES}\n`
    )

    const { code, text } = await add(cwd, "@acme/card")
    expect(code).toBe(0)
    expect(text.split("\n").slice(0, items.length)).toEqual(items)
    expect(text).not.toContain("to update what is installed first")
    expect(read(cwd, AXES)).toBe("export const axes = { next: 1 }\n")
    expect(readLockfile(cwd).items["@acme/kit"]!.version).toBe("1.1.0")
  })

  it("shows the version a named item is installed at, asked for and so not named as updated", async () => {
    const cwd = project(undefined, [KIT, SX, BUTTON, CARD])
    expect((await add(cwd, "@acme/kit")).code).toBe(0)
    publishKit(cwd, "1.1.0", "export const axes = { next: 1 }\n")
    const { code, text } = await add(cwd, "@acme/kit", "--dry-run")
    expect(code).toBe(0)
    expect(text).toBe(
      `@acme/kit 1.0.0 → 1.1.0\n  + ${AXES}: updated\n  = app/globals.css\ndry run: nothing written\n`
    )
  })

  it("--keep keeps each file the project changed and writes the rest, recorded as the registry's file the project then changed", async () => {
    const cwd = await themed()
    const next = "export const axes = { next: 1 }\n"
    publishKit(cwd, "1.1.0", next)
    const dry = await add(cwd, "@acme/card", "--keep", "--dry-run")
    expect(dry.code).toBe(0)
    expect(dry.text).toContain(`  ~ ${AXES}: yours, kept\n`)
    expect(dry.text).toMatch(
      /\n1 file\(s\) the project changed \(~\) are kept: kirana-style ui diff shows them against the registry's\nto update what is installed first, on its own: kirana-style ui update @acme\/kit\ndry run: nothing written\n$/
    )
    expect(existsSync(path.join(cwd, "src/components/ui/card.tsx"))).toBe(false)
    expect(readLockfile(cwd).items["@acme/kit"]!.version).toBe("1.0.0")

    const kept = await add(cwd, "@acme/card", "--keep")
    expect(kept.code).toBe(0)
    expect(kept.text.split("\n")).toEqual([
      "installed as the registry has them, left as they are: @acme/sx",
      "installed, not as the registry has them now, updated: @acme/kit",
      "@acme/kit 1.0.0 → 1.1.0",
      `  ~ ${AXES}: yours, kept`,
      "  = app/globals.css",
      "@acme/card 1.0.0 · react/base",
      "  + src/components/ui/card.styles.ts",
      "  + src/components/ui/card.tsx",
      "1 file(s) the project changed (~) are kept: kirana-style ui diff shows them against the registry's",
      NO_FORMATTER,
      "kirana-style.lock.json: 2 item(s) recorded",
      "check: kirana-style check on 3 file(s)",
      "0 diagnostic(s), 0 error(s)",
      "",
    ])
    expect(read(cwd, AXES)).toBe(MINE)
    expect(read(cwd, "src/components/ui/card.tsx")).toContain("Card")
    const kit = readLockfile(cwd).items["@acme/kit"]!
    expect(kit.version).toBe("1.1.0")
    // What installing it would have written, so the project's text reads as its change to it.
    expect(kit.files[AXES]).toEqual({
      source: hashOf(next),
      written: hashOf(next),
      code: expect.stringMatching(/^sha256-/),
    })

    // Its later life is an installed file's the project edited: `diff` shows it,
    expect((await ui(cwd, "diff")).text).toContain(
      `@acme/kit: ${AXES}: the project changed it\n--- ${AXES}\n- export const axes = { mine: 1 }\n+ export const axes = { next: 1 }\n`
    )
    // `update` stops where the registry changes it again,
    publishKit(cwd, "1.2.0", "export const axes = { later: 1 }\n")
    const both = await ui(cwd, "update", "--no-check")
    expect(both.code).toBe(1)
    expect(both.text).toContain(
      `  ! ${AXES}: you and the registry both changed it\n`
    )
    expect(read(cwd, AXES)).toBe(MINE)
    // and keeps it where the registry changes another file of the item.
    publishKit(cwd, "1.3.0", next, ":root { color: red }\n")
    const other = await ui(cwd, "update", "--no-check")
    expect(other.code).toBe(0)
    expect(other.text).toContain(
      `@acme/kit 1.1.0 → 1.3.0\n  ~ ${AXES}: yours, kept\n  + app/globals.css\n`
    )
    expect(read(cwd, AXES)).toBe(MINE)
    expect(read(cwd, "app/globals.css")).toBe(":root { color: red }\n")
  })

  it("--keep keeps a file the project had before the item, not one it left as installed, and the formatter leaves it", async () => {
    const pair = (a: string): Item => ({
      name: "pair",
      type: "lib",
      version: "1.0.0",
      files: [
        file("pair/a.ts", "lib", a),
        file("pair/b.ts", "lib", "export const b = 1\n"),
      ],
    })
    const own = "export const b = 'mine'\n"
    const cwd = project({}, [pair("export const a = 1\n")], {
      "package.json": JSON.stringify({
        devDependencies: { prettier: "^3" },
        dependencies: { react: "^19.0.0" },
      }),
      "node_modules/prettier/package.json": "{}",
      "src/lib/pair/b.ts": own,
    })
    const refused = await add(cwd, "@acme/pair")
    expect(refused.code).toBe(1)
    expect(refused.text).toContain("  ! src/lib/pair/b.ts\n")
    expect(await add(cwd, "@acme/pair", "--keep", "--overwrite")).toMatchObject(
      {
        code: 2,
        text: "kirana-style ui add: --keep and --overwrite both decide a file the project changed: pass one\n",
      }
    )
    expect(existsSync(path.join(cwd, "src/lib/pair/a.ts"))).toBe(false)

    const kept = await add(cwd, "@acme/pair", "--keep", "--no-check")
    expect(kept.code).toBe(0)
    expect(kept.text.split("\n")).toEqual([
      "@acme/pair 1.0.0",
      "  + src/lib/pair/a.ts",
      "  ~ src/lib/pair/b.ts: yours, kept",
      "1 file(s) the project changed (~) are kept: kirana-style ui diff shows them against the registry's",
      "format: npx prettier --write --ignore-unknown on 1 file(s)",
      "kirana-style.lock.json: 1 item(s) recorded",
      "",
    ])
    // The formatter is given what was written, not the project's own file.
    expect(kept.commands).toEqual([
      "npx prettier --write --ignore-unknown src/lib/pair/a.ts",
    ])
    expect(read(cwd, "src/lib/pair/b.ts")).toBe(own)
    expect(readLockfile(cwd).items["@acme/pair"]!.files).toEqual({
      "src/lib/pair/a.ts": {
        source: hashOf("export const a = 1\n"),
        written: hashOf("export const a = 1\n"),
        code: expect.stringMatching(/^sha256-/),
      },
      "src/lib/pair/b.ts": {
        source: hashOf("export const b = 1\n"),
        written: hashOf("export const b = 1\n"),
        code: expect.stringMatching(/^sha256-/),
      },
    })

    // A file the project left as installed is not its change: the registry's is written.
    writeFileSync(
      path.join(cwd, "acme/pair.json"),
      JSON.stringify(pair("export const a = 2\n"))
    )
    const again = await add(cwd, "@acme/pair", "--keep", "--no-check")
    expect(again.code).toBe(0)
    expect(again.text).toContain(
      "@acme/pair 1.0.0\n  + src/lib/pair/a.ts: updated\n  ~ src/lib/pair/b.ts: yours, kept\n"
    )
    expect(read(cwd, "src/lib/pair/a.ts")).toBe("export const a = 2\n")
    expect(read(cwd, "src/lib/pair/b.ts")).toBe(own)

    // `remove` deletes what was installed and leaves the project's.
    const removed = await ui(cwd, "remove", "@acme/pair")
    expect(removed.code).toBe(0)
    expect(removed.text).toContain(
      "  - src/lib/pair/a.ts\n  ~ src/lib/pair/b.ts: yours, kept\n"
    )
    expect(read(cwd, "src/lib/pair/b.ts")).toBe(own)
  })

  it("counts an info in a file --keep kept as the project's own, and none in a file it wrote", async () => {
    const group = (name: string, value: string) =>
      `import { defineTokens } from "@kirana-style/core"\nexport const ${name} = defineTokens("theme", { brand: "${value}" })\n`
    const theme: Item = {
      name: "theme",
      type: "lib",
      version: "1.0.0",
      files: [
        file(
          "theme.ts",
          "lib",
          `${group("theme", "red")}import { css } from "@kirana-style/core"\nimport { own } from "../../own/tokens"\nexport const box = css({ color: theme.brand, background: own.brand })\n`
        ),
        // In a package of its own, where the group of the same name is said.
        file("tokens.ts", "file", group("own", "red"), "own/tokens.ts"),
      ],
    }
    const manifests = {
      "package.json": JSON.stringify({
        name: "app",
        dependencies: { react: "^19.0.0", "@kirana-style/core": "0.3.2" },
      }),
      "own/package.json": JSON.stringify({ name: "zz-own" }),
    }
    const written = await add(project({}, [theme], manifests), "@acme/theme")
    expect(written.code).toBe(0)
    expect(written.text).toMatch(/\n0 diagnostic\(s\), 0 error\(s\)\n$/)
    const cwd = project({}, [theme], {
      ...manifests,
      "own/tokens.ts": group("own", "blue"),
    })
    const kept = await add(cwd, "@acme/theme", "--keep")
    expect(kept.code).toBe(0)
    expect(kept.text).toContain("  ~ own/tokens.ts: yours, kept\n")
    expect(kept.text).toMatch(
      /\n1 info\(s\) not shown; kirana-style check own\/tokens\.ts shows them\n1 diagnostic\(s\), 0 error\(s\)\n$/
    )
  })

  it("leaves out the unread relations of a design system left as it is, as of one it wrote", async () => {
    const deck: Item = {
      name: "deck",
      type: "design-system",
      version: "1.0.0",
      files: [
        file(
          "deck/relation.ts",
          "lib",
          'import { css, relation } from "@kirana-style/core"\nexport const deck = relation("deck")\nexport const html = css(deck.anchor, { color: "red" })\n'
        ),
      ],
    }
    const panel: Item = {
      name: "panel",
      type: "lib",
      version: "1.0.0",
      registryDependencies: ["deck"],
      files: [
        file(
          "panel.ts",
          "lib",
          'import { css } from "@kirana-style/core"\nimport { html } from "@/registry/lib/deck/relation"\nexport const panel = css(html, { color: "blue" })\n'
        ),
      ],
    }
    const cwd = project({}, [deck, panel])
    expect((await add(cwd, "@acme/deck")).code).toBe(0)
    const { code, text } = await add(cwd, "@acme/panel")
    expect(code).toBe(0)
    expect(text).toContain(
      "installed as the registry has them, left as they are: @acme/deck\n"
    )
    expect(text).not.toContain('relation "deck"')
    expect(text).toMatch(
      /\ncheck: kirana-style check on 1 file\(s\)\n0 diagnostic\(s\), 0 error\(s\)\n$/
    )
  })

  it("refuses a new item at the place of one left as it is", async () => {
    const clash: Item = {
      name: "clash",
      type: "lib",
      version: "1.0.0",
      registryDependencies: ["kit"],
      files: [file("kit/axes.ts", "lib", "export const axes = 0\n")],
    }
    const cwd = project(undefined, [KIT, SX, BUTTON, clash])
    expect((await add(cwd, "@acme/button")).code).toBe(0)
    expect(await add(cwd, "@acme/clash")).toMatchObject({
      code: 1,
      text: "@acme/clash and @acme/kit both install src/lib/kit/axes.ts\n",
    })
  })
})
