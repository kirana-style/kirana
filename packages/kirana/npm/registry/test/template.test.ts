import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { gzipSync } from "node:zlib"

import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { TEMPLATES_SCHEMA } from "../src/schema.ts"
import {
  fetchExample,
  runningManager,
  startTemplate,
  substitute,
  untar,
  writeExample,
} from "../src/template.ts"
import type { Unpacked } from "../src/template.ts"
import { validate } from "../src/validate.ts"
import { version } from "../src/version.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-template-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** One tar header: the fields `untar` reads, the rest zero. */
function header(name: string, size: number, type: string, prefix = "") {
  const block = new Uint8Array(512)
  const put = (text: string, at: number) =>
    block.set(new TextEncoder().encode(text), at)
  put(name, 0)
  put(size.toString(8).padStart(11, "0"), 124)
  put(type, 156)
  put(prefix, 345)
  return block
}

/** A tar archive as GitHub writes one: a pax global header, a directory, files, one long path. */
function tarball(
  files: Record<string, string>,
  top = "kirana-0.3.2"
): Uint8Array {
  const blocks: Uint8Array[] = []
  const add = (block: Uint8Array, body = new Uint8Array()) => {
    blocks.push(block, body, new Uint8Array((512 - (body.length % 512)) % 512))
  }
  add(header("pax_global_header", 0, "g"))
  add(header(`${top}/`, 0, "5"))
  for (const [name, text] of Object.entries(files)) {
    const body = new TextEncoder().encode(text)
    const full = `${top}/${name}`
    if (full.length > 100) {
      const record = `path=${full}\n`
      const line = `${record.length + 3} ${record}`
      add(header("PaxHeader", line.length, "x"), new TextEncoder().encode(line))
      add(header(full.slice(0, 100), body.length, "0"), body)
    } else if (name.endsWith("prefixed.txt")) {
      const cut = full.lastIndexOf("/")
      add(
        header(full.slice(cut + 1), body.length, "0", full.slice(0, cut)),
        body
      )
    } else add(header(full, body.length, "0"), body)
  }
  blocks.push(new Uint8Array(1024))
  const archive = new Uint8Array(
    blocks.reduce((sum, block) => sum + block.length, 0)
  )
  let at = 0
  for (const block of blocks) {
    archive.set(block, at)
    at += block.length
  }
  return archive
}

const EXAMPLE = "packages/kirana/examples/vite-react/"
const PACKAGE = JSON.stringify({
  name: "kirana-example-vite-react",
  type: "module",
  "kirana-example": { edit: "src/main.tsx" },
  dependencies: { "@kirana-style/core": "0.1.0", react: "^19.0.0" },
  devDependencies: {
    "@kirana-style/vite": "0.1.0",
    "kirana-style": "0.1.0",
    vite: "^8.0.0",
  },
})
const LONG = `src/${"deep/".repeat(20)}file.ts`
const SOURCE = {
  [`${EXAMPLE}package.json`]: PACKAGE,
  [`${EXAMPLE}src/main.tsx`]: "createRoot(document.body)\n",
  [`${EXAMPLE}${LONG}`]: "export {}\n",
  [`${EXAMPLE}src/prefixed.txt`]: "via prefix\n",
  "packages/kirana/examples/next-turbopack/package.json": "{}",
  "README.md": "Kirana\n",
}

/** A fetch that serves the archive at the release's URL, and what it was asked for. */
function serving(archive: Uint8Array) {
  const asked: string[] = []
  const fetch = (async (url: string) => {
    asked.push(String(url))
    return new Response(gzipSync(archive))
  }) as unknown as typeof globalThis.fetch
  return { fetch, asked }
}

describe("KRN-DX-029 a project from one of Kirana's examples", () => {
  it("reads a tar archive's files, long paths and prefixed ones included", () => {
    const files = untar(tarball(SOURCE))
    expect(
      new TextDecoder().decode(files.get(`kirana-0.3.2/${EXAMPLE}${LONG}`))
    ).toBe("export {}\n")
    expect(files.has(`kirana-0.3.2/${EXAMPLE}src/prefixed.txt`)).toBe(true)
    expect(files.has("kirana-0.3.2/")).toBe(false)
    expect(untar(new Uint8Array(100)).size).toBe(0)
  })

  it("fetches the release's source once and keeps the example's files", async () => {
    const { fetch, asked } = serving(tarball(SOURCE))
    const files = await fetchExample("vite-react", "0.3.2", { fetch })
    expect(asked).toEqual([
      "https://codeload.github.com/kirana-style/kirana/tar.gz/refs/tags/v0.3.2",
    ])
    expect([...files.keys()].sort()).toEqual(
      ["package.json", LONG, "src/main.tsx", "src/prefixed.txt"].sort()
    )
    await expect(fetchExample("astro", "0.3.2", { fetch })).rejects.toThrow(
      "astro is not one of Kirana 0.3.2's examples (packages/kirana/examples/ in its repository)"
    )
    // Node's own fetch when none is given.
    const original = globalThis.fetch
    globalThis.fetch = fetch
    try {
      expect((await fetchExample("vite-react", "0.3.2")).size).toBe(4)
    } finally {
      globalThis.fetch = original
    }
    const down = (async () => {
      throw new Error("offline")
    }) as unknown as typeof globalThis.fetch
    await expect(
      fetchExample("vite-react", "0.3.2", { fetch: down })
    ).rejects.toThrow(
      "https://codeload.github.com/kirana-style/kirana/tar.gz/refs/tags/v0.3.2: could not be fetched: offline"
    )
    const missing = (async () =>
      new Response("", { status: 404 })) as unknown as typeof globalThis.fetch
    await expect(
      fetchExample("vite-react", "9.9.9", { fetch: missing })
    ).rejects.toThrow("v9.9.9: answered 404")
  })

  it("writes it under the directory's name with this release's versions, into an empty directory only", async () => {
    const { fetch } = serving(tarball(SOURCE))
    const directory = path.join(root, "my-app")
    writeExample(
      await fetchExample("vite-react", "0.4.0", { fetch }),
      directory,
      "0.4.0"
    )
    const manifest = JSON.parse(
      readFileSync(path.join(directory, "package.json"), "utf8")
    )
    expect(manifest).toEqual({
      name: "my-app",
      type: "module",
      dependencies: { "@kirana-style/core": "0.4.0", react: "^19.0.0" },
      devDependencies: {
        "@kirana-style/vite": "0.4.0",
        "kirana-style": "0.4.0",
        vite: "^8.0.0",
      },
    })
    expect(readFileSync(path.join(directory, "src/main.tsx"), "utf8")).toBe(
      "createRoot(document.body)\n"
    )
    expect(() => writeExample(new Map(), directory, "0.4.0")).toThrow(
      `${directory} is not empty (it holds package.json, src): name a new directory`
    )
    const bare = path.join(root, "bare")
    writeExample(
      new Map([["package.json", new TextEncoder().encode("{}")]]),
      bare,
      "0.4.0"
    )
    expect(
      JSON.parse(readFileSync(path.join(bare, "package.json"), "utf8"))
    ).toEqual({
      name: "bare",
    })
  })

  it("starts kirana-style ui init from it, in a new directory", async () => {
    const release = await version()
    const source = {
      ...SOURCE,
      [`${EXAMPLE}tsconfig.json`]:
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      [`${EXAMPLE}index.html`]: '<html lang="en"><body></body></html>\n',
    }
    const { fetch, asked } = serving(tarball(source))
    const registry = path.join(root, "registry")
    mkdirSync(registry, { recursive: true })
    const content = "export const kit = {}\n"
    writeFileSync(
      path.join(registry, "kit.json"),
      JSON.stringify({
        name: "kit",
        type: "design-system",
        version: "1.0.0",
        files: [
          { path: "kit/kit.ts", type: "lib", content, hash: hashOf(content) },
        ],
      })
    )
    const cwd = mkdtempSync(path.join(root, "projects-"))
    let text = ""
    const code = await main(
      [
        "init",
        "--template",
        "vite-react",
        "app",
        "--registry",
        `@acme=${registry}/{name}.json`,
        "--design",
        "@acme/kit",
        "--pointer",
        "--no-check",
      ],
      cwd,
      (chunk) => void (text += chunk),
      { fetch, run: () => 0, load: (url) => import(url) }
    )
    expect(code).toBe(0)
    expect(asked).toEqual([
      `https://codeload.github.com/kirana-style/kirana/tar.gz/refs/tags/v${release}`,
    ])
    expect(text.split("\n")[0]).toBe(
      `template: Kirana ${release}'s vite-react in ${path.join(cwd, "app")}`
    )
    expect(existsSync(path.join(cwd, "app/src/lib/kit/kit.ts"))).toBe(true)
    expect(existsSync(path.join(cwd, "app/kirana-style.lock.json"))).toBe(true)
    // The template's own root document takes the project options.
    expect(readFileSync(path.join(cwd, "app/index.html"), "utf8")).toBe(
      '<html data-pointer lang="en"><body></body></html>\n'
    )
  })

  it("takes one directory, no dry run, and says when the example cannot be had", async () => {
    const run = async (...argv: string[]) => {
      let text = ""
      const code = await main(
        ["init", ...argv],
        root,
        (chunk) => void (text += chunk),
        {
          fetch: (async () =>
            new Response("", { status: 500 })) as unknown as typeof fetch,
        }
      )
      return { code, text }
    }
    expect(await run("--template", "vite-react", "a", "b")).toEqual({
      code: 2,
      text: "kirana-style ui init --template takes one directory\n",
    })
    expect(await run("--template", "vite-react", "--dry-run")).toEqual({
      code: 2,
      text: "kirana-style ui init: --dry-run cannot start from a template\n",
    })
    const failed = await run("--template", "vite-react")
    expect(failed.code).toBe(1)
    expect(failed.text).toMatch(/answered 500\n$/)
  })
})

/** A template's archive, gzipped: its files under one top folder, as kirana-ui packs them. */
const packed = (files: Record<string, string>, top = "shop") =>
  gzipSync(tarball(files, top))

/** A Turborepo around `apps/web`, which asks for the package manager and names its app. */
const TURBO = {
  "package.json": JSON.stringify({
    name: "my-app",
    private: true,
    packageManager: "{packageManager}",
    workspaces: ["apps/*"],
    "kirana-template": { project: "apps/web" },
    devDependencies: { turbo: "^2.11.10" },
  }),
  "turbo.json": "{}\n",
  "apps/web/package.json": JSON.stringify({
    name: "web",
    type: "module",
    dependencies: { react: "^19.3.0", "@kirana-style/core": "0.4.0" },
    devDependencies: { vite: "^8.3.0" },
  }),
  "apps/web/tsconfig.json":
    '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
  "apps/web/index.html": '<html lang="en"><body></body></html>\n',
  "apps/web/src/main.tsx": "createRoot(document.body)\n",
}
/** One app, which names no package manager. */
const SINGLE = {
  "package.json": JSON.stringify({ name: "single", private: true }),
  "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
  "src/main.tsx": "export {}\n",
}

const PNPM = {
  npm_config_user_agent: "pnpm/9.12.0 npm/? node/v24.0.0 linux x64",
}
const BUN = { npm_config_user_agent: "bun/1.3.1 npm/? node/v24.3.0 linux x64" }

/**
 * A registry on disk with a design system (`kit`) and `templates/index.json` beside its items: the
 * Turborepo packed once per package manager, the single app once.
 */
function templateRegistry(): string {
  const registry = mkdtempSync(path.join(root, "registry-"))
  const content = "export const kit = {}\n"
  writeFileSync(
    path.join(registry, "kit.json"),
    JSON.stringify({
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      files: [
        { path: "kit/kit.ts", type: "lib", content, hash: hashOf(content) },
      ],
    })
  )
  mkdirSync(path.join(registry, "templates"))
  const write = (name: string, body: Uint8Array | string) =>
    writeFileSync(path.join(registry, "templates", name), body)
  write(
    "index.json",
    JSON.stringify({
      $schema: "https://kirana.style/schema/registry-templates.json",
      templates: [
        {
          name: "vite-react--turbo--oxlint",
          title: "Vite in a Turborepo",
          files: {
            npm: "vite-react--turbo--oxlint.npm.tgz",
            pnpm: "vite-react--turbo--oxlint.pnpm.tgz",
            deno: "vite-react--turbo--oxlint.deno.tgz",
          },
          meta: { monorepo: "turbo" },
        },
        { name: "single", file: "single.tgz" },
        { name: "bare", files: { bun: "bare.tgz" } },
      ],
    })
  )
  write("vite-react--turbo--oxlint.npm.tgz", packed(TURBO))
  write("vite-react--turbo--oxlint.pnpm.tgz", packed(TURBO))
  write("vite-react--turbo--oxlint.deno.tgz", packed(TURBO))
  write("single.tgz", packed(SINGLE))
  return registry
}

/**
 * `init` in a new folder of `root`, with what it printed and every command it ran; `modules` is the
 * `node_modules/.modules.yaml` a pnpm install leaves.
 */
async function initIn(
  argv: string[],
  options: {
    env?: Record<string, string>
    fetch?: typeof fetch
    fails?: true
    modules?: string
    /** Writes into the folder before `init` runs. */
    prepare?: (cwd: string) => void
  }
) {
  const cwd = mkdtempSync(path.join(root, "projects-"))
  options.prepare?.(cwd)
  const ran: [string, string][] = []
  let text = ""
  const code = await main(
    ["init", ...argv],
    cwd,
    (chunk) => void (text += chunk),
    {
      env: options.env ?? {},
      ...(options.fetch ? { fetch: options.fetch } : {}),
      load: (url) => import(url),
      run: (words, where, command = words.join(" ")) => {
        ran.push([command, path.relative(cwd, where)])
        // The install writes the lockfile the package manager is then read from.
        if (command === "pnpm install") {
          writeFileSync(path.join(where, "pnpm-lock.yaml"), "")
          if (options.modules !== undefined) {
            mkdirSync(path.join(where, "node_modules"))
            writeFileSync(
              path.join(where, "node_modules/.modules.yaml"),
              options.modules
            )
          }
        }
        if (command === "deno install")
          writeFileSync(path.join(where, "deno.lock"), "{}\n")
        return options.fails ? 1 : 0
      },
    }
  )
  return { code, text, ran, cwd }
}

describe("KRN-DX-029 a project from a registry's template, or an archive's URL", () => {
  it("finds @namespace/name in templates/index.json beside the registry's index, and starts init in the app it names", async () => {
    const registry = templateRegistry()
    const { code, text, ran, cwd } = await initIn(
      [
        "--template",
        "@acme/vite-react--turbo--oxlint",
        "my-app",
        "--registry",
        `@acme=${registry}/{name}.json`,
        "--design",
        "@acme/kit",
        "--pointer",
        "--rtl",
        "--no-check",
      ],
      { env: PNPM }
    )
    expect(code).toBe(0)
    const app = path.join(cwd, "my-app")
    expect(text.split("\n").slice(0, 4)).toEqual([
      `template: @acme/vite-react--turbo--oxlint from ${pathToFileURL(registry).href}/templates/vite-react--turbo--oxlint.pnpm.tgz in ${app}`,
      "packages: pnpm install",
      "template: init goes on in apps/web",
      expect.stringMatching(/^kirana: /),
    ])
    // The workspace installs first, at its root; init's packages go into the app, with pnpm.
    expect(ran[0]).toEqual(["pnpm install", "my-app"])
    expect(ran.slice(1).length).toBeGreaterThan(0)
    for (const [command, where] of ran.slice(1)) {
      expect(command).toMatch(/^pnpm /)
      expect(where).toBe(path.join("my-app", "apps/web"))
    }
    expect(
      JSON.parse(readFileSync(path.join(app, "package.json"), "utf8"))
    ).toEqual({
      name: "my-app",
      private: true,
      packageManager: "pnpm@9.12.0",
      workspaces: ["apps/*"],
      devDependencies: { turbo: "^2.11.10" },
    })
    expect(existsSync(path.join(app, "turbo.json"))).toBe(true)
    expect(existsSync(path.join(app, "apps/web/src/lib/kit/kit.ts"))).toBe(true)
    expect(existsSync(path.join(app, "apps/web/kirana-style.lock.json"))).toBe(
      true
    )
    expect(existsSync(path.join(app, "kirana-style.lock.json"))).toBe(false)
    expect(readFileSync(path.join(app, "apps/web/index.html"), "utf8")).toBe(
      '<html dir="rtl" data-pointer lang="en"><body></body></html>\n'
    )
  })

  it("reads @kirana's templates beside its index on the web, and names the directory after the template", async () => {
    const asked: [string, string | undefined][] = []
    const fetch = (async (url: URL, init: RequestInit) => {
      asked.push([
        String(url),
        (init.headers as Record<string, string>).authorization,
      ])
      return String(url).endsWith("/templates/index.json")
        ? Response.json({
            templates: [{ name: "single", file: "../files/single.tgz" }],
          })
        : new Response(packed(SINGLE))
    }) as unknown as typeof globalThis.fetch
    const { code, text, ran, cwd } = await initIn(
      ["--template", "@kirana/single"],
      { env: BUN, fetch, fails: true }
    )
    expect(asked).toEqual([
      ["https://ui.kirana.style/r/templates/index.json", undefined],
      ["https://ui.kirana.style/r/files/single.tgz", undefined],
    ])
    expect(code).toBe(1)
    // No packageManager asked for: the one running init installs it.
    expect(ran).toEqual([["bun install", "single"]])
    expect(text).toBe(
      `template: @kirana/single from https://ui.kirana.style/r/files/single.tgz in ${path.join(cwd, "single")}\n` +
        "packages: bun install\n" +
        `bun install failed: the template is in ${path.join(cwd, "single")}, Kirana is not set up in it\n` +
        // What to run to go on, by the runner that started it.
        `to go on: cd ${path.join(cwd, "single")} && bun install && bunx @kirana-style/registry@${await version()} init\n`
    )
    expect(
      JSON.parse(readFileSync(path.join(cwd, "single/package.json"), "utf8"))
    ).toEqual({ name: "single", private: true })
  })

  it("unpacks a template's archive by URL or path, named after its file", async () => {
    const fetch = (async () =>
      new Response(
        packed({
          ...SINGLE,
          "package.json": JSON.stringify({
            name: "x",
            packageManager: "yarn@4.18.1",
          }),
        })
      )) as unknown as typeof globalThis.fetch
    const url = "https://templates.acme.dev/shop.tar.gz"
    const byUrl = await initIn(["--template", url], {
      env: PNPM,
      fetch,
      fails: true,
    })
    expect(byUrl.text.split("\n").slice(0, 2)).toEqual([
      `template: ${url} in ${path.join(byUrl.cwd, "shop")}`,
      // The package manager the template names over the one running init.
      "packages: yarn install",
    ])
    const archive = path.join(root, "local.tgz")
    writeFileSync(archive, packed(SINGLE))
    const byPath = await initIn(["--template", archive, "here"], {
      fails: true,
    })
    expect(byPath.text.split("\n").slice(0, 2)).toEqual([
      `template: ${archive} from ${pathToFileURL(archive).href} in ${path.join(byPath.cwd, "here")}`,
      // Nothing says which package manager: npm, as for any project without a lockfile.
      "packages: npm install",
    ])
    // Nothing says which runner started it either: npx goes on.
    expect(byPath.text.split("\n")[3]).toBe(
      `to go on: cd ${path.join(byPath.cwd, "here")} && npm install && npx @kirana-style/registry@${await version()} init`
    )
  })

  it("takes the archive for the package manager running init, else the template's one archive", async () => {
    const registry = templateRegistry()
    const flags = ["--registry", `@acme=${registry}/{name}.json`]
    const npm = await initIn(
      ["--template", "@acme/vite-react--turbo--oxlint", ...flags],
      { env: { npm_config_user_agent: "npm/12.2.2 node/v24.0.0" }, fails: true }
    )
    expect(npm.text.split("\n")[0]).toMatch(/oxlint\.npm\.tgz in /)
    expect(
      JSON.parse(
        readFileSync(
          path.join(npm.cwd, "vite-react--turbo--oxlint/package.json"),
          "utf8"
        )
      ).packageManager
    ).toBe("npm@12.2.2")
    const yarn = await initIn(
      ["--template", "@acme/vite-react--turbo--oxlint", ...flags],
      { env: { npm_config_user_agent: "yarn/4.18.1 npm/? node/v24.0.0" } }
    )
    expect(yarn).toMatchObject({
      code: 1,
      text: `@acme/vite-react--turbo--oxlint has no archive for yarn: ${pathToFileURL(registry).href}/templates/index.json has one for npm, pnpm, deno\n`,
    })
    // Installed, init goes on in the template's root.
    const single = await initIn(
      ["--template", "@acme/single", ...flags, "--design", "@acme/kit"],
      { env: PNPM }
    )
    expect(single.text.split("\n")[0]).toMatch(/single\.tgz in /)
    expect(single.ran[0]).toEqual(["pnpm install", "single"])
    expect(
      existsSync(path.join(single.cwd, "single/kirana-style.lock.json"))
    ).toBe(true)
    // Run by something that does not say what it is, a template asking for its package manager stops.
    const unknown = await initIn(
      ["--template", "@acme/vite-react--turbo--oxlint", ...flags],
      {}
    )
    expect(unknown.code).toBe(1)
    expect(unknown.text).toBe(
      `${pathToFileURL(registry).href}/templates/vite-react--turbo--oxlint.npm.tgz: names the package manager running kirana-style ({packageManager}), which says nothing of itself: run it with npx, pnpm dlx, yarn dlx, bunx or deno run -A npm:\n`
    )
    expect(
      existsSync(path.join(unknown.cwd, "vite-react--turbo--oxlint"))
    ).toBe(false)
  })

  it("says when a template is not in the index, the index is not one, or the name is not a template's", async () => {
    const registry = templateRegistry()
    const flags = ["--registry", `@acme=${registry}/{name}.json`]
    const index = `${pathToFileURL(registry).href}/templates/index.json`
    expect(
      await initIn(["--template", "@acme/astro", ...flags], { env: PNPM })
    ).toMatchObject({
      code: 1,
      text: `@acme/astro is not one of the 3 templates ${index} lists\n`,
    })
    expect(
      await initIn(["--template", "@acme/bare", ...flags], { env: PNPM })
    ).toMatchObject({
      code: 1,
      text: `@acme/bare has no archive for pnpm: ${index} has one for bun\n`,
    })
    expect(
      await initIn(["--template", "@nobody/shop"], { env: PNPM })
    ).toMatchObject({
      code: 1,
      text: "@nobody is not a registry this project knows: @kirana (ui.registries in kirana.config)\n",
    })
    expect(await initIn(["--template", "@acme"], {})).toMatchObject({
      code: 1,
      text: "@acme: a registry's template is @namespace/name\n",
    })
    writeFileSync(
      path.join(registry, "templates/index.json"),
      JSON.stringify({ templates: [{ name: "Shop", file: "" }], extra: true })
    )
    expect(
      (await initIn(["--template", "@acme/shop", ...flags], {})).text
    ).toBe(
      [
        `${index}: /templates/0/name must match ^[a-z0-9]+(-{1,2}[a-z0-9]+)*$`,
        `${index}: /templates/0/file must have at least 1 character`,
        `${index}: /extra is not allowed here`,
        "",
      ].join("\n")
    )
    writeFileSync(path.join(registry, "templates/index.json"), "[]")
    expect(
      (await initIn(["--template", "@acme/shop", ...flags], {})).text
    ).toBe(`${index}: / must be an object\n`)
  })

  it("refuses an archive that is not one, writes outside the project, or lacks the project it names", async () => {
    const answering = (body: Uint8Array) =>
      (async () =>
        new Response(Buffer.from(body))) as unknown as typeof globalThis.fetch
    const url = "https://templates.acme.dev/shop.tgz"
    const tried = async (body: Uint8Array) =>
      (await initIn(["--template", url], { env: PNPM, fetch: answering(body) }))
        .text
    expect(
      (await initIn(["--template", "http://acme.dev/shop.tgz"], {})).text
    ).toBe(
      "http://acme.dev/shop.tgz: only https, or http from this machine, can be fetched\n"
    )
    // The environment's user agent when none is given.
    let text = ""
    expect(
      await main(
        ["init", "--template", url],
        root,
        (chunk) => void (text += chunk),
        {
          fetch: (async () =>
            new Response("", { status: 500 })) as unknown as typeof fetch,
        }
      )
    ).toBe(1)
    expect(text).toBe(`${url}: answered 500\n`)
    expect(await tried(new TextEncoder().encode("<html>"))).toBe(
      `${url}: is not a gzipped tar archive\n`
    )
    expect(await tried(packed({ ...SINGLE, "../escape.txt": "x" }))).toBe(
      `${url}: holds ../escape.txt, a path outside the project\n`
    )
    // Files beside the top folder are left out, as giget leaves them.
    const body = new Uint8Array(512)
    body.set(new TextEncoder().encode("{}"))
    const loose = gzipSync(
      Buffer.concat([header("package.json", 2, "0"), body, tarball({})])
    )
    expect(await tried(loose)).toBe(
      `${url}: holds no file under a top folder\n`
    )
    expect(await tried(packed({ "src/main.tsx": "" }))).toBe(
      `${url}: has no package.json at its root\n`
    )
    expect(await tried(packed({ "package.json": "{" }))).toMatch(
      new RegExp(
        `^${url.replaceAll(".", "\\.")}: its package\\.json is not JSON: `
      )
    )
    for (const project of ["apps/api", 7])
      expect(
        await tried(
          packed({
            ...TURBO,
            "package.json": JSON.stringify({ "kirana-template": { project } }),
          })
        )
      ).toBe(
        `${url}: kirana-template.project in its package.json is ${JSON.stringify(project)}, not a folder of it with a package.json\n`
      )
  })
})

/** A Solid app as a registry's template packs it: on Solid 1, or on Solid 2 with `@solidjs/web`. */
const solidApp = (solid2: boolean) => ({
  "package.json": JSON.stringify({
    name: "app",
    private: true,
    dependencies: solid2
      ? { "solid-js": "^2.0.3", "@solidjs/web": "^2.0.3" }
      : { "solid-js": "^1.9.9" },
  }),
  "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
  "src/index.tsx": "export {}\n",
})

/** A Vue app as a registry's template packs it. */
const vueApp = {
  ...solidApp(false),
  "package.json": JSON.stringify({ dependencies: { vue: "^3.5.0" } }),
}

/**
 * A registry whose Solid on ui-sdk base needs Solid 2: a design system whose preset `p0`
 * gives solid/ark and `p2` solid/uisdk, and `k0` react/base and `k3` vue/reka, an index
 * naming ark the default (or `defaultBase`, none for false) and, unless `requires` is false, what
 * uisdk needs (or `requires`), and templates on both Solids, React and Vue. `templates` replaces the
 * templates' entries.
 */
function runtimeRegistry(
  options: {
    requires?: false | Record<string, Record<string, string>>
    defaultBase?: false | string | string[]
    templates?: Record<string, unknown>[]
  } = {}
): string {
  const registry = mkdtempSync(path.join(root, "runtimes-"))
  const content = "export const kit = {}\n"
  writeFileSync(
    path.join(registry, "kit.json"),
    JSON.stringify({
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      files: [
        { path: "kit/kit.ts", type: "lib", content, hash: hashOf(content) },
      ],
      design: {
        axes: { style: { attribute: "data-style", values: ["nova"] } },
        presets: {
          p: [
            { axis: "framework", values: ["solid"], bits: 1 },
            { axis: "base", values: ["ark", "uisdk"], bits: 1 },
          ],
          k: [
            { axis: "framework", values: ["react", "vue"], bits: 1 },
            { axis: "base", values: ["base", "reka"], bits: 1 },
          ],
        },
      },
    })
  )
  writeFileSync(
    path.join(registry, "index.json"),
    JSON.stringify({
      ...(options.defaultBase === false
        ? {}
        : { defaultBase: { solid: options.defaultBase ?? "ark" } }),
      ...(options.requires === false
        ? {}
        : { requires: options.requires ?? { solid: { uisdk: "solid2" } } }),
      items: [
        { name: "kit", type: "design-system", version: "1.0.0" },
        {
          name: "button",
          type: "component",
          version: "1.0.0",
          frameworks: { solid: ["ark", "uisdk"] },
        },
      ],
    })
  )
  mkdirSync(path.join(registry, "templates"))
  const write = (name: string, body: Uint8Array | string) =>
    writeFileSync(path.join(registry, "templates", name), body)
  write(
    "index.json",
    JSON.stringify({
      $schema: "https://kirana.style/schema/registry-templates.json",
      templates: options.templates ?? [
        { name: "vite-react--none", framework: "react", file: "react.tgz" },
        { name: "vite-vue--none", framework: "vue", file: "vue.tgz" },
        { name: "vite-solid--turbo", framework: "solid", file: "solid.tgz" },
        { name: "vite-solid--none", framework: "solid", file: "solid.tgz" },
        {
          name: "vite-solid2--turbo",
          framework: "solid",
          runtime: "solid2",
          file: "solid2.tgz",
        },
        {
          name: "vite-solid2--none",
          framework: "solid",
          runtime: "solid2",
          file: "solid2.tgz",
        },
      ],
    })
  )
  write(
    "react.tgz",
    packed({
      ...solidApp(false),
      "package.json": JSON.stringify({ dependencies: { react: "^19.3.0" } }),
    })
  )
  write("vue.tgz", packed(vueApp))
  write("solid.tgz", packed(solidApp(false)))
  write("solid2.tgz", packed(solidApp(true)))
  return registry
}

/** The user agent `deno run -A npm:…` sets, as Deno 2.9.8 writes it. */
const DENO = {
  npm_config_user_agent: "deno/2.9.8 npm/? deno/2.9.8 linux x86_64",
}

describe("ui init --template runs under Deno, and a failed install says how to go on", () => {
  it("reads Deno from its user agent, else from Deno itself, the user agent first", () => {
    expect(runningManager(DENO, undefined)).toEqual({
      name: "deno",
      version: "2.9.8",
    })
    const deno = { version: { deno: "2.9.9" } }
    expect(runningManager({}, deno)).toEqual({ name: "deno", version: "2.9.9" })
    expect(runningManager(BUN, deno)).toEqual({ name: "bun", version: "1.3.1" })
    expect(runningManager({}, undefined)).toBeUndefined()
    // Under Node.js, which has no Deno: the user agent alone.
    expect(runningManager({})).toBeUndefined()
  })

  it("takes the template's archive for Deno, names it the package manager and installs with it", async () => {
    const registry = templateRegistry()
    const { code, text, ran, cwd } = await initIn(
      [
        "--template",
        "@acme/vite-react--turbo--oxlint",
        "my-app",
        "--registry",
        `@acme=${registry}/{name}.json`,
        "--design",
        "@acme/kit",
        "--no-check",
      ],
      { env: DENO }
    )
    expect(code).toBe(0)
    const app = path.join(cwd, "my-app")
    expect(text.split("\n").slice(0, 3)).toEqual([
      `template: @acme/vite-react--turbo--oxlint from ${pathToFileURL(registry).href}/templates/vite-react--turbo--oxlint.deno.tgz in ${app}`,
      "packages: deno install",
      "template: init goes on in apps/web",
    ])
    expect(
      JSON.parse(readFileSync(path.join(app, "package.json"), "utf8"))
        .packageManager
    ).toBe("deno@2.9.8")
    expect(ran[0]).toEqual(["deno install", "my-app"])
    // Kirana's packages go into the app with Deno too, as npm: specifiers.
    expect(ran.slice(1).length).toBeGreaterThan(0)
    for (const [command] of ran.slice(1))
      expect(command).toMatch(/^deno add .*npm:@kirana-style\//)
  })

  it("installs a template that names no package manager with Deno when Deno runs init without a user agent", async () => {
    vi.stubGlobal("Deno", { version: { deno: "2.9.8" } })
    try {
      const registry = templateRegistry()
      const { code, ran } = await initIn(
        [
          "--template",
          "@acme/single",
          "--registry",
          `@acme=${registry}/{name}.json`,
          "--design",
          "@acme/kit",
          "--no-check",
        ],
        {}
      )
      expect(code).toBe(0)
      expect(ran[0]).toEqual(["deno install", "single"])
      // The lockfile `deno install` writes says Deno to what follows.
      for (const [command] of ran.slice(1)) expect(command).toMatch(/^deno /)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("says what to run to go on, with the same flags, and pnpm approve-builds where pnpm ignored builds", async () => {
    const registry = templateRegistry()
    const flags = [
      "--registry",
      `@acme=${registry}/{name}.json`,
      "--design",
      "@acme/kit",
      "--pointer",
    ]
    const run = (modules?: string) =>
      initIn(
        ["--template", "@acme/vite-react--turbo--oxlint", "my app", ...flags],
        {
          env: PNPM,
          fails: true,
          ...(modules === undefined ? {} : { modules }),
        }
      )
    const release = await version()
    const goOn = (cwd: string, approve: boolean) =>
      `to go on: cd '${path.join(cwd, "my app")}' && ${approve ? "pnpm approve-builds && " : ""}pnpm install && cd apps/web && pnpm dlx @kirana-style/registry@${release} init --pointer --registry @acme=${registry}/{name}.json --design @acme/kit`
    // pnpm 11 stops at build scripts nobody approved, and lists them where approve-builds reads them,
    // in the JSON pnpm writes to `.modules.yaml`.
    const ignored = await run(
      JSON.stringify({
        ignoredBuilds: ["esbuild@0.27.0", "sharp@0.34.5"],
        layoutVersion: 5,
      })
    )
    expect(ignored.code).toBe(1)
    expect(ignored.ran).toEqual([["pnpm install", "my app"]])
    expect(ignored.text.split("\n").slice(2)).toEqual([
      `pnpm install failed: the template is in ${path.join(ignored.cwd, "my app")}, Kirana is not set up in it`,
      "pnpm ignored build scripts nobody approved: pnpm approve-builds picks those that may run",
      goOn(ignored.cwd, true),
      "",
    ])
    // Another failure, with no modules file, none ignored, or one pnpm did not write: the install again.
    for (const modules of [
      undefined,
      JSON.stringify({ ignoredBuilds: [], layoutVersion: 5 }),
      "not: [json\n",
    ]) {
      const failed = await run(modules)
      expect(failed.text.split("\n").slice(3)).toEqual([
        goOn(failed.cwd, false),
        "",
      ])
    }
  })
})

describe("ui init --template in a cloned repository", () => {
  /** `init --template <archive> app` in a folder `prepare` filled first. */
  const into = async (
    files: Record<string, string>,
    prepare: (app: string) => void
  ) => {
    const archive = path.join(
      mkdtempSync(path.join(root, "archives-")),
      "shop.tgz"
    )
    writeFileSync(archive, packed(files))
    return initIn(["--template", archive, "app"], {
      env: PNPM,
      fails: true,
      prepare: (cwd) => {
        mkdirSync(path.join(cwd, "app"))
        prepare(path.join(cwd, "app"))
      },
    })
  }

  it("writes the template beside a clone's .git and an agent's folder, its README titled by {name}", async () => {
    const started = await into(
      { ...SINGLE, "README.md": "# {name}\n" },
      (app) => {
        mkdirSync(path.join(app, ".git"))
        writeFileSync(path.join(app, ".git/HEAD"), "ref: refs/heads/main\n")
        mkdirSync(path.join(app, ".claude"))
        writeFileSync(path.join(app, ".claude/settings.json"), "{}")
      }
    )
    const app = path.join(started.cwd, "app")
    expect(readFileSync(path.join(app, "README.md"), "utf8")).toBe("# app\n")
    expect(readFileSync(path.join(app, ".git/HEAD"), "utf8")).toBe(
      "ref: refs/heads/main\n"
    )
    expect(existsSync(path.join(app, ".claude/settings.json"))).toBe(true)
  })

  it("stops on anything else, and on a kept folder the template writes into, naming them", async () => {
    const own = await into(SINGLE, (app) => {
      mkdirSync(path.join(app, ".git"))
      writeFileSync(path.join(app, "notes.md"), "mine\n")
    })
    expect(own.code).toBe(1)
    expect(own.text).toContain(
      "is not empty (it holds notes.md): name a new directory"
    )
    const editor = await into(
      { ...SINGLE, ".vscode/settings.json": "{}" },
      (app) => {
        mkdirSync(path.join(app, ".vscode"))
        writeFileSync(path.join(app, ".vscode/settings.json"), "{ mine }")
      }
    )
    expect(editor.code).toBe(1)
    expect(editor.text).toContain("is not empty (it holds .vscode)")
    expect(
      readFileSync(path.join(editor.cwd, "app/.vscode/settings.json"), "utf8")
    ).toBe("{ mine }")
  })
})

describe("ui init --template writes a template's commands in the package manager's words", () => {
  const README = [
    "{manager} install",
    "{run} dev",
    "{exec} kirana-style ui add button",
    "{dlx} giget",
    "then {run}",
    "{packageManager} and {other} stay",
  ].join("\n")

  it("names the project in {name}, as its package.json is named", () => {
    expect(substitute("# {name}\n{run} dev in {name}", "npm", "shop")).toBe(
      "# shop\nnpm run dev in shop"
    )
    // Without a name, the placeholder stays.
    expect(substitute("# {name}", "npm")).toBe("# {name}")
  })

  it("names each package manager's script, binary and package runner", () => {
    expect(substitute(README, "pnpm").split("\n")).toEqual([
      "pnpm install",
      "pnpm dev",
      "pnpm exec kirana-style ui add button",
      "pnpm dlx giget",
      // A placeholder with no space after it gives the command alone.
      "then pnpm",
      "{packageManager} and {other} stay",
    ])
    expect(substitute(README, "deno").split("\n").slice(0, 5)).toEqual([
      "deno install",
      "deno task dev",
      "deno run -A npm:kirana-style ui add button",
      "deno run -A npm:giget",
      "then deno task",
    ])
    expect(
      (["npm", "yarn", "bun"] as const).map((manager) =>
        substitute("{run} dev, {exec} x, {dlx} y", manager)
      )
    ).toEqual([
      "npm run dev, npx x, npx y",
      "yarn dev, yarn x, yarn dlx y",
      "bun run dev, bunx x, bunx y",
    ])
  })

  it("fills the root README, or the files the template lists, from the package manager installing it", async () => {
    const start = async (
      files: Record<string, string>,
      env: Record<string, string> = PNPM
    ) => {
      const archive = path.join(
        mkdtempSync(path.join(root, "archives-")),
        "shop.tgz"
      )
      writeFileSync(archive, packed(files))
      const started = await initIn(["--template", archive, "app"], {
        env,
        fails: true,
        // No registry is named, so a React app's template is checked against the default one's
        // index: unreachable here, which leaves the check to what follows.
        fetch: () => Promise.reject(new TypeError("fetch failed")),
      })
      return {
        ...started,
        read: (name: string) =>
          readFileSync(path.join(started.cwd, "app", name), "utf8"),
      }
    }
    const root_ = await start({ ...TURBO, "README.md": README })
    expect(root_.read("README.md").split("\n").slice(0, 2)).toEqual([
      "pnpm install",
      "pnpm dev",
    ])
    // The package manager the template names, over the one running init.
    const named = await start({
      ...SINGLE,
      "package.json": JSON.stringify({
        name: "x",
        packageManager: "bun@1.3.1",
      }),
      "README.md": "{run} dev\n",
    })
    expect(named.read("README.md")).toBe("bun run dev\n")
    // Listed files only: the root README stays as written.
    const listed = await start({
      ...TURBO,
      "package.json": JSON.stringify({
        packageManager: "{packageManager}",
        "kirana-template": {
          project: "apps/web",
          substitute: ["apps/web/README.md"],
        },
      }),
      "README.md": "{run} dev\n",
      "apps/web/README.md": "{exec} kirana-style ui add button\n",
    })
    expect(listed.read("README.md")).toBe("{run} dev\n")
    expect(listed.read("apps/web/README.md")).toBe(
      "pnpm exec kirana-style ui add button\n"
    )
    // No README: nothing to fill, and the install goes on.
    const bare = await start(SINGLE)
    expect(existsSync(path.join(bare.cwd, "app", "README.md"))).toBe(false)
    expect(bare.text).toContain("packages: pnpm install\n")
  })

  it("refuses a substitute that is not a list of the template's files", async () => {
    for (const listed of ["README.md", ["docs/README.md"], [7]]) {
      const archive = path.join(
        mkdtempSync(path.join(root, "archives-")),
        "shop.tgz"
      )
      writeFileSync(
        archive,
        packed({
          ...SINGLE,
          "package.json": JSON.stringify({
            "kirana-template": { substitute: listed },
          }),
          "README.md": "",
        })
      )
      const { code, text } = await initIn(["--template", archive], {})
      expect(code).toBe(1)
      expect(text).toBe(
        `${pathToFileURL(archive).href}: kirana-template.substitute in its package.json is ${JSON.stringify(listed)}, not a list of its files\n`
      )
    }
  })
})

describe("ui init --template checks the runtime the base needs", () => {
  /** `init --template` from the registry, and whether anything was written or run. */
  const fromTemplate = async (registry: string, ...argv: string[]) => {
    const result = await initIn(
      [...argv, "--registry", `@acme=${registry}/{name}.json`, "--no-check"],
      { env: PNPM }
    )
    return { ...result, written: readdirSync(result.cwd) }
  }
  /** `init` from the registry in a Solid app already there, on Solid 1 or 2, and what it wrote. */
  const initInApp =
    (registry: string) =>
    async (solid2: boolean, ...argv: string[]) => {
      const cwd = mkdtempSync(path.join(root, "solid-app-"))
      for (const [name, text] of Object.entries(solidApp(solid2))) {
        mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
        writeFileSync(path.join(cwd, name), text)
      }
      let text = ""
      const code = await main(
        [
          "init",
          ...argv,
          "--registry",
          `@acme=${registry}/{name}.json`,
          "--no-check",
        ],
        cwd,
        (chunk) => void (text += chunk),
        { env: {}, load: (url) => import(url), run: () => 0 }
      )
      return { code, text, written: readdirSync(cwd).sort() }
    }

  it("refuses a template on another runtime than the base needs, naming the one that fits, before writing", async () => {
    const registry = runtimeRegistry()
    // Solid on ui-sdk, from a preset, on a Solid 1 template.
    const uisdk = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-solid--none",
      "--preset",
      "p2"
    )
    expect(uisdk).toMatchObject({
      code: 1,
      text: "@acme/vite-solid--none is on solid1, and @acme's solid/uisdk base needs solid2: nothing written; start from @acme/vite-solid2--none, on solid2\n",
      ran: [],
      written: [],
    })
    // The reverse: Ark UI, the registry's default base, on the Solid 2 template; the closest name wins.
    const ark = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-solid2--turbo"
    )
    expect(ark).toMatchObject({
      code: 1,
      text: "@acme/vite-solid2--turbo is on solid2, and @acme's solid/ark base needs solid1: nothing written; start from @acme/vite-solid--turbo, on solid1\n",
      written: [],
    })
    // A base named by its flag over the default.
    expect(
      (
        await fromTemplate(
          registry,
          "--template",
          "@acme/vite-solid--none",
          "--base",
          "uisdk"
        )
      ).text
    ).toBe(
      "@acme/vite-solid--none is on solid1, and @acme's solid/uisdk base needs solid2: nothing written; start from @acme/vite-solid2--none, on solid2\n"
    )
  })

  it("takes the first of the registry's default bases that runs on the template's runtime", async () => {
    const registry = runtimeRegistry({ defaultBase: ["uisdk", "ark"] })
    for (const [template, base] of [
      ["@acme/vite-solid2--none", "uisdk"],
      ["@acme/vite-solid--none", "ark"],
    ] as const) {
      const { code, text } = await fromTemplate(
        registry,
        "--template",
        template,
        "app"
      )
      expect([template, code]).toEqual([template, 0])
      expect(text).toContain(`ui.base ${base}, @acme's default for solid\n`)
    }
    // No base of the list runs on the template: the first is refused, and the others named.
    const solid2 = runtimeRegistry({
      defaultBase: ["uisdk", "ark"],
      requires: { solid: { uisdk: "solid2", ark: "solid2" } },
    })
    expect(
      await fromTemplate(solid2, "--template", "@acme/vite-solid--none")
    ).toMatchObject({
      code: 1,
      text: "@acme/vite-solid--none is on solid1, and @acme's solid/uisdk base needs solid2 (no other default of @acme's runs on solid1: ark): nothing written; start from @acme/vite-solid2--none, on solid2\n",
      written: [],
    })
  })

  it("refuses a --framework or --base the preset disagrees with, before writing", async () => {
    const registry = runtimeRegistry()
    // k0 is React on Base UI: the flags would lose to it without a word.
    const both = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-vue--none",
      "my-app",
      "--framework",
      "vue",
      "--base",
      "reka",
      "--preset",
      "k0"
    )
    expect(both).toMatchObject({
      code: 2,
      text: "kirana-style ui init: the preset k0 gives react/base, and --framework vue --base reka disagree: nothing written; pass a preset for vue/reka, or drop --framework and --base\n",
      ran: [],
      written: [],
    })
    // A template whose framework nothing says is still held to the preset its flags disagree with.
    const archive = path.join(root, "single-app.tgz")
    writeFileSync(archive, packed(SINGLE))
    expect(
      await fromTemplate(
        registry,
        "--template",
        archive,
        "--preset",
        "k3",
        "--base",
        "base"
      )
    ).toMatchObject({
      code: 2,
      text: "kirana-style ui init: the preset k3 gives vue/reka, and --base base disagrees: nothing written; pass a preset for vue/base, or drop --base\n",
      written: [],
    })
    // Flags that agree with the preset, or name what it leaves open, are taken.
    const agreeing = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-vue--none",
      "app",
      "--framework",
      "vue",
      "--preset",
      "k3"
    )
    expect(agreeing.code).toBe(0)
    expect(agreeing.text).toContain('ui {"framework":"vue","base":"reka",')
    expect(
      (await fromTemplate(registry, "--template", archive, "--preset", "k3"))
        .code
    ).toBe(0)
  })

  it("refuses a template of another framework than the preset or --framework gives, before writing", async () => {
    const registry = runtimeRegistry()
    // The one that fits is named, on the runtime the preset's base needs.
    expect(
      await fromTemplate(
        registry,
        "--template",
        "@acme/vite-vue--none",
        "--preset",
        "k0"
      )
    ).toMatchObject({
      code: 2,
      text: "@acme/vite-vue--none is a vue template, and the preset k0 gives react: nothing written; start from @acme/vite-react--none, or pass a preset for vue\n",
      ran: [],
      written: [],
    })
    expect(
      (
        await fromTemplate(
          registry,
          "--template",
          "@acme/vite-react--none",
          "--preset",
          "p2"
        )
      ).text
    ).toBe(
      "@acme/vite-react--none is a react template, and the preset p2 gives solid: nothing written; start from @acme/vite-solid2--none, or pass a preset for react\n"
    )
    expect(
      await fromTemplate(
        registry,
        "--template",
        "@acme/vite-vue--none",
        "--framework",
        "react"
      )
    ).toMatchObject({
      code: 2,
      text: "@acme/vite-vue--none is a vue template, and --framework says react: nothing written; start from @acme/vite-react--none, or drop --framework\n",
      written: [],
    })
    // An archive by its path, told from its packages, has no index to name one from.
    const archive = path.join(root, "vue-app.tgz")
    writeFileSync(archive, packed(vueApp))
    expect(
      await fromTemplate(
        registry,
        "--template",
        archive,
        "--design",
        "@acme/kit",
        "--framework",
        "svelte"
      )
    ).toMatchObject({
      code: 2,
      text: `${archive} is a vue template, and --framework says svelte: nothing written; start from a svelte template, or drop --framework\n`,
      written: [],
    })
  })

  it("refuses, in a project of its own, a base on another runtime than the project's", async () => {
    const registry = runtimeRegistry()
    const inApp = initInApp(registry)
    expect(await inApp(false, "--preset", "p2")).toEqual({
      code: 1,
      text: "@acme's solid/uisdk base needs solid2, and the project is on solid1: nothing written; take a base on solid1 (ark)\n",
      written: ["package.json", "src", "tsconfig.json"],
    })
    expect((await inApp(true)).text).toBe(
      "@acme's solid/ark base needs solid1, and the project is on solid2: nothing written; take a base on solid2 (uisdk)\n"
    )
    expect((await inApp(true, "--preset", "p2")).code).toBe(0)
    // An index that cannot be read names no runtime.
    const index = readFileSync(path.join(registry, "index.json"), "utf8")
    rmSync(path.join(registry, "index.json"))
    expect(
      (
        await inApp(
          false,
          "--design",
          "@acme/kit",
          "--framework",
          "solid",
          "--base",
          "uisdk"
        )
      ).code
    ).toBe(0)
    writeFileSync(path.join(registry, "index.json"), index)
    // A base the index lists for no runtime the project is on.
    writeFileSync(
      path.join(registry, "index.json"),
      JSON.stringify({
        requires: { solid: { uisdk: "solid2", ark: "solid2" } },
        items: [
          { name: "kit", type: "design-system", version: "1.0.0" },
          {
            name: "dialog",
            type: "component",
            version: "1.0.0",
            frameworks: { solid: ["ark", "uisdk"] },
          },
        ],
      })
    )
    expect((await inApp(false, "--base", "ark")).text).toBe(
      "@acme's solid/ark base needs solid2, and the project is on solid1: nothing written; @acme has no solid base on solid1\n"
    )
  })

  it("takes, in a project of its own, the first of the registry's default bases that runs on it", async () => {
    const inApp = initInApp(runtimeRegistry({ defaultBase: ["uisdk", "ark"] }))
    const solid1 = await inApp(false)
    expect(solid1.code).toBe(0)
    expect(solid1.text).toContain(
      "setup: ui.base ark, @acme's default for solid\n"
    )
    expect((await inApp(true)).text).toContain(
      "setup: ui.base uisdk, @acme's default for solid\n"
    )
    // No base of the list runs on the project: the first is refused, and the others named.
    const none = initInApp(
      runtimeRegistry({
        defaultBase: ["uisdk", "ark"],
        requires: { solid: { uisdk: "solid2", ark: "solid2" } },
      })
    )
    expect(await none(false)).toEqual({
      code: 1,
      text: "@acme's solid/uisdk base needs solid2, and the project is on solid1 (no other default of @acme's runs on solid1: ark): nothing written; @acme has no solid base on solid1\n",
      written: ["package.json", "src", "tsconfig.json"],
    })
  })

  it("reads an example's packages before writing it, none where it has no package.json", async () => {
    const seen: Unpacked[] = []
    const vet = async (unpacked: Unpacked) => {
      seen.push(unpacked)
      throw new Error("refused")
    }
    const { fetch } = serving(
      tarball({
        [`${EXAMPLE}package.json`]: PACKAGE,
        "packages/kirana/examples/bare/README.md": "Bare\n",
      })
    )
    const start = mkdtempSync(path.join(root, "vetted-"))
    for (const example of ["vite-react", "bare"])
      await expect(
        startTemplate(example, undefined, start, {}, () => {}, { fetch }, vet)
      ).rejects.toThrow("refused")
    expect(seen).toEqual([
      {
        template: "vite-react",
        listed: {
          "@kirana-style/core": "0.1.0",
          react: "^19.0.0",
          "@kirana-style/vite": "0.1.0",
          "kirana-style": "0.1.0",
          vite: "^8.0.0",
        },
      },
      { template: "bare", listed: {} },
    ])
    expect(readdirSync(start)).toEqual([])
  })

  it("tells an archive's runtime from its packages, and says when no template it lists fits", async () => {
    const registry = runtimeRegistry({
      templates: [
        { name: "vite-solid", file: "solid.tgz" },
        { name: "vite-react", framework: "react", file: "solid.tgz" },
      ],
    })
    // An entry that names no framework: its archive's packages say Solid 1.
    expect(
      (
        await fromTemplate(
          registry,
          "--template",
          "@acme/vite-solid",
          "--preset",
          "p2"
        )
      ).text
    ).toBe(
      "@acme/vite-solid is on solid1, and @acme's solid/uisdk base needs solid2: nothing written; no template @acme lists is on solid2\n"
    )
    // An archive by its path has no index to name one from.
    const archive = path.join(root, "solid2-app.tgz")
    writeFileSync(archive, packed(solidApp(true)))
    const byPath = await fromTemplate(
      registry,
      "--template",
      archive,
      "--design",
      "@acme/kit"
    )
    expect(byPath).toMatchObject({
      code: 1,
      text: `${archive} is on solid2, and @acme's solid/ark base needs solid1: nothing written; start from a template on solid1\n`,
      written: [],
    })
  })

  it("starts from a template on the runtime the base needs, and from any template where the index names none", async () => {
    const registry = runtimeRegistry()
    for (const [template, preset] of [
      ["@acme/vite-solid2--none", "p2"],
      ["@acme/vite-solid--none", "p0"],
    ] as const) {
      const { code, text, cwd } = await fromTemplate(
        registry,
        "--template",
        template,
        "--preset",
        preset,
        "app"
      )
      expect([template, code]).toEqual([template, 0])
      expect(text).toContain(`template: ${template} from `)
      expect(existsSync(path.join(cwd, "app/src/lib/kit/kit.ts"))).toBe(true)
    }
    // No base yet is left to what follows.
    expect(
      (
        await fromTemplate(
          runtimeRegistry({ defaultBase: false }),
          "--template",
          "@acme/vite-solid2--none"
        )
      ).code
    ).toBe(0)
    // Without `requires`, no base needs a runtime: ui-sdk goes on the Solid 1 template.
    const before = runtimeRegistry({ requires: false })
    const { code, text } = await fromTemplate(
      before,
      "--template",
      "@acme/vite-solid--none",
      "--preset",
      "p2"
    )
    expect(code).toBe(0)
    expect(text).toContain("@acme/kit 1.0.0\n")
    // An index that cannot be read leaves the check to what follows.
    rmSync(path.join(before, "index.json"))
    expect(
      (
        await fromTemplate(
          before,
          "--template",
          "@acme/vite-solid2--none",
          "--design",
          "@acme/kit"
        )
      ).code
    ).toBe(0)
  })
})

describe("ui init --template adds the items a template's files import", () => {
  /** A registry file's entry: its content and the hash the lockfile checks. */
  const entry = (file: string, type: string, content: string) => ({
    path: file,
    type,
    content,
    hash: hashOf(content),
  })

  /**
   * `runtimeRegistry` with a Button for Solid on Ark UI and ui-sdk, a `note` for any framework and a
   * `react-only` item, and three templates that ask for `items`: a Solid app, an app whose framework
   * nothing says, and the Solid app again as an archive beside the registry.
   */
  function itemsRegistry(items: unknown): string {
    const registry = runtimeRegistry({
      templates: [
        { name: "vite-solid--items", framework: "solid", file: "items.tgz" },
        { name: "bare--items", file: "bare-items.tgz" },
      ],
    })
    const button = "export const Button = () => null\n"
    const note = "export const note = 1\n"
    writeFileSync(
      path.join(registry, "button.json"),
      JSON.stringify({
        name: "button",
        type: "component",
        version: "1.0.0",
        frameworks: {
          solid: {
            ark: { files: [entry("button.tsx", "ui", button)] },
            uisdk: { files: [entry("button.tsx", "ui", button)] },
          },
        },
      })
    )
    writeFileSync(
      path.join(registry, "note.json"),
      JSON.stringify({
        name: "note",
        type: "lib",
        version: "1.0.0",
        files: [entry("note.ts", "lib", note)],
      })
    )
    const index = JSON.parse(
      readFileSync(path.join(registry, "index.json"), "utf8")
    )
    index.items.push(
      { name: "note", type: "lib", version: "1.0.0" },
      {
        name: "react-only",
        type: "component",
        version: "1.0.0",
        frameworks: { react: ["base"] },
      }
    )
    writeFileSync(path.join(registry, "index.json"), JSON.stringify(index))
    const asking = (dependencies: Record<string, string>) =>
      packed({
        ...solidApp(false),
        "package.json": JSON.stringify({
          name: "app",
          private: true,
          dependencies,
          "kirana-template": { items },
        }),
      })
    writeFileSync(
      path.join(registry, "templates/items.tgz"),
      asking({ "solid-js": "^1.9.9" })
    )
    writeFileSync(path.join(registry, "templates/bare-items.tgz"), asking({}))
    return registry
  }

  /** `init --template` from the registry, and what was written. */
  const fromTemplate = async (registry: string, ...argv: string[]) => {
    const result = await initIn(
      [...argv, "--registry", `@acme=${registry}/{name}.json`, "--no-check"],
      { env: PNPM }
    )
    return { ...result, written: readdirSync(result.cwd) }
  }

  it("installs them with the design system, a bare name the template's registry's, and records them", async () => {
    const registry = itemsRegistry(["button", "@acme/note"])
    const { code, text, cwd } = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-solid--items",
      "app"
    )
    expect([code, text]).toEqual([0, expect.any(String)])
    expect(text).toContain("@acme/kit 1.0.0\n")
    expect(text).toContain("@acme/button 1.0.0 · solid/ark\n")
    expect(text).toContain("@acme/note 1.0.0\n")
    const lock = readFileSync(
      path.join(cwd, "app/kirana-style.lock.json"),
      "utf8"
    )
    expect(lock).toContain('"@acme/button"')
    expect(lock).toContain('"@acme/note"')
    // An archive's bare names are the design system's registry's.
    const archive = await fromTemplate(
      registry,
      "--template",
      path.join(registry, "templates/items.tgz"),
      "--design",
      "@acme/kit",
      "app"
    )
    expect(archive.code).toBe(0)
    expect(archive.text).toContain("@acme/button 1.0.0 · solid/ark\n")
  })

  it("refuses an item the registry does not list, or lists without code for the framework and base, before writing", async () => {
    const refused = async (items: unknown, ...argv: string[]) => {
      const { code, text, ran, written } = await fromTemplate(
        itemsRegistry(items),
        "--template",
        "@acme/vite-solid--items",
        ...argv
      )
      expect({ ran, written }).toEqual({ ran: [], written: [] })
      return [code, text]
    }
    // Another registry's item is read by the plan; this one's is held to its index.
    expect(await refused(["@other/x", "missing"])).toEqual([
      1,
      "@acme/vite-solid--items: kirana-template.items names @acme/missing, which @acme's index does not list: nothing written\n",
    ])
    expect(await refused(["react-only"])).toEqual([
      1,
      "@acme/vite-solid--items: kirana-template.items names @acme/react-only, which has no solid code: nothing written\n",
    ])
    expect(await refused(["button"], "--base", "base")).toEqual([
      1,
      "@acme/vite-solid--items: kirana-template.items names @acme/button, which has no solid/base code: nothing written\n",
    ])
    // A template whose framework nothing says is held to the one asked for, or only to the index.
    const bare = async (items: unknown, ...argv: string[]) =>
      (
        await fromTemplate(
          itemsRegistry(items),
          "--template",
          "@acme/bare--items",
          ...argv
        )
      ).text
    expect(await bare(["missing"])).toBe(
      "@acme/bare--items: kirana-template.items names @acme/missing, which @acme's index does not list: nothing written\n"
    )
    expect(await bare(["react-only"], "--framework", "solid")).toBe(
      "@acme/bare--items: kirana-template.items names @acme/react-only, which has no solid code: nothing written\n"
    )
    expect(await bare(["button"], "--framework", "solid")).not.toContain(
      "kirana-template.items"
    )
    expect(await bare(["button"])).not.toContain("kirana-template.items")
  })

  it("leaves an item to the plan where the index cannot be read, and refuses items that are not a list of items", async () => {
    const registry = itemsRegistry(["missing"])
    rmSync(path.join(registry, "index.json"))
    const unread = await fromTemplate(
      registry,
      "--template",
      "@acme/vite-solid--items",
      "--design",
      "@acme/kit"
    )
    expect(unread.code).toBe(1)
    expect(unread.text).toMatch(/missing\.json: ENOENT/)
    for (const items of ["button", ["button", 3], ["not an item"]]) {
      const { code, text, written } = await fromTemplate(
        itemsRegistry(items),
        "--template",
        "@acme/vite-solid--items"
      )
      expect([code, written]).toEqual([1, []])
      expect(text).toMatch(
        `kirana-template.items in its package.json is ${JSON.stringify(items)}, not a list of items\n`
      )
    }
  })
})

describe("ui init --template --with writes the files of a template's options", () => {
  /** A single app whose archive declares a CI workflow and an editor's settings as options. */
  const OPTIONAL = {
    ...SINGLE,
    "package.json": JSON.stringify({
      name: "single",
      private: true,
      "kirana-template": {
        options: {
          ci: {
            title: "CI",
            description: "Runs the project's checks on every push",
            files: [".github/workflows/ci.yml", ".editorconfig"],
          },
          zed: { title: "Zed", files: [".zed/settings.json", ".editorconfig"] },
        },
      },
    }),
    ".github/workflows/ci.yml":
      "steps:\n  - run: {manager} install\n  - run: {run} check\n",
    ".zed/settings.json": '{ "format_on_save": "on" }\n',
    ".editorconfig": "root = true\n",
  }

  const archiveOf = (files: Record<string, string>) => {
    const archive = path.join(
      mkdtempSync(path.join(root, "archives-")),
      "shop.tgz"
    )
    writeFileSync(archive, packed(files))
    return archive
  }

  const start = async (
    withs: string[],
    files: Record<string, string> = OPTIONAL
  ) => {
    const archive = archiveOf(files)
    const started = await initIn(["--template", archive, "app", ...withs], {
      env: PNPM,
      fails: true,
    })
    const at = (name: string) => path.join(started.cwd, "app", name)
    return {
      ...started,
      archive,
      has: (name: string) => existsSync(at(name)),
      read: (name: string) => readFileSync(at(name), "utf8"),
    }
  }

  it("leaves out every option's files unless --with names it", async () => {
    const none = await start([])
    expect(none.has("src/main.tsx")).toBe(true)
    expect(none.has(".github")).toBe(false)
    expect(none.has(".zed")).toBe(false)
    expect(none.has(".editorconfig")).toBe(false)
    expect(none.read("package.json")).not.toContain("kirana-template")
    expect(none.text).not.toContain("template: with")
  })

  it("writes an option's files, its commands in the installing package manager's words", async () => {
    const ci = await start(["--with", "ci"])
    expect(ci.read(".github/workflows/ci.yml")).toBe(
      "steps:\n  - run: pnpm install\n  - run: pnpm check\n"
    )
    // A file two options write comes with either.
    expect(ci.read(".editorconfig")).toBe("root = true\n")
    expect(ci.has(".zed")).toBe(false)
    expect(ci.text).toContain(
      "template: with ci, .github/workflows/ci.yml, .editorconfig\n"
    )
    // The line that goes on after a failed install runs init without the template, or its options.
    expect(ci.text).toMatch(/to go on: .* init$/m)
    expect(ci.text).not.toMatch(/to go on: .*--with/)
  })

  it("takes several options, by commas or repeated, once each", async () => {
    for (const withs of [
      ["--with", "ci,zed"],
      ["--with", "ci", "--with", " zed ,ci"],
    ]) {
      const both = await start(withs)
      expect(both.has(".github/workflows/ci.yml")).toBe(true)
      expect(both.read(".zed/settings.json")).toBe(
        '{ "format_on_save": "on" }\n'
      )
      expect(both.text.match(/template: with /g)).toHaveLength(2)
    }
  })

  it("refuses an option the template does not declare, before anything is written", async () => {
    const unknown = await start(["--with", "ci,vercel"])
    expect(unknown.code).toBe(1)
    expect(unknown.text).toBe(
      `${pathToFileURL(unknown.archive).href}: has no option vercel: its options are ci, zed\n`
    )
    expect(unknown.has("")).toBe(false)
    const none = await start(["--with", "ci"], SINGLE)
    expect(none.code).toBe(1)
    expect(none.text).toBe(
      `${pathToFileURL(none.archive).href}: has no option ci: it declares none\n`
    )
  })

  it("refuses options that are not options by name, each with a title and the template's files", async () => {
    for (const options of [
      ["ci"],
      { CI: { title: "CI", files: ["src/main.tsx"] } },
      { ci: { files: ["src/main.tsx"] } },
      { ci: { title: "", files: ["src/main.tsx"] } },
      { ci: { title: "CI", description: 1, files: ["src/main.tsx"] } },
      { ci: { title: "CI", files: [] } },
      { ci: { title: "CI", files: [".github/workflows/ci.yml"] } },
      { ci: { title: "CI", files: ["src/main.tsx"], default: true } },
      { ci: "CI" },
    ]) {
      const refused = await start([], {
        ...SINGLE,
        "package.json": JSON.stringify({ "kirana-template": { options } }),
      })
      expect(refused.code).toBe(1)
      expect(refused.text).toBe(
        `${pathToFileURL(refused.archive).href}: kirana-template.options in its package.json is ${JSON.stringify(options)}, not options by name, each with a title and the files of the template it writes\n`
      )
    }
  })

  it("needs --template, and takes only options' names", async () => {
    const alone = await initIn(["--with", "ci"], {})
    expect(alone.code).toBe(2)
    expect(alone.text).toBe(
      "kirana-style ui init: --with names a template's options, with --template\n"
    )
    const misnamed = await start(["--with", "ci,Zed Settings"])
    expect(misnamed.code).toBe(2)
    expect(misnamed.text).toBe(
      "kirana-style ui init: --with takes the names of a template's options, as ci or ci,zed, not Zed Settings\n"
    )
    // Nothing to ask for: an empty --with is no option.
    const empty = await start(["--with", ","])
    expect(empty.has(".github")).toBe(false)
  })

  it("says Kirana's examples have no options, before fetching one", async () => {
    const fetch = vi.fn()
    const example = await initIn(["--template", "vite-react", "--with", "ci"], {
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    expect(example.code).toBe(1)
    expect(example.text).toBe(
      "vite-react: Kirana's examples have no options, so nothing takes --with ci\n"
    )
    expect(fetch).not.toHaveBeenCalled()
  })

  it("lets a registry's index list a template's options for a picker", () => {
    const index = (options: unknown) => ({
      templates: [{ name: "vite-react", file: "vite-react.tgz", options }],
    })
    expect(
      validate(
        index({
          ci: { title: "CI", description: "Runs the checks" },
          zed: { title: "Zed" },
        }),
        TEMPLATES_SCHEMA
      )
    ).toEqual([])
    expect(
      validate(
        index({ CI: { title: "CI" }, zed: { files: [] } }),
        TEMPLATES_SCHEMA
      ).map(({ pointer }) => pointer)
    ).toEqual([
      "/templates/0/options/CI",
      "/templates/0/options/zed/title",
      "/templates/0/options/zed/files",
    ])
  })
})
