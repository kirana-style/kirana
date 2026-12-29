import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { readLockfile } from "../src/lockfile.ts"
import { version } from "../src/version.ts"
import type { Item, RegistryFile, Setup } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-init-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (
  where: string,
  type: RegistryFile["type"],
  content: string
): RegistryFile => ({ path: where, type, content, hash: hashOf(content) })

const SETUP: Setup = {
  config: { module: "@/registry/lib/kit/config", export: "kitConfig" },
  stylesheets: ["@/registry/ui/reset.css"],
  document: { module: "@/registry/lib/kit/document", export: "htmlStyles" },
}

/** A design system with its wiring, and the components a registry lists beside it. */
const kit = (setup: Setup | null = SETUP): Item => ({
  name: "kit",
  type: "design-system",
  version: "1.0.0",
  dependencies: { "@kirana-style/core": "0.3.2" },
  files: [
    file("kit/config.ts", "lib", "export const kitConfig = {}\n"),
    file("kit/document.ts", "lib", "export const htmlStyles = []\n"),
    file("reset.css", "ui", "@layer reset {}\n"),
  ],
  ...(setup === null ? {} : { setup }),
})
const INDEX = {
  items: [
    { name: "button", type: "component", version: "1.0.0" },
    { name: "kit", type: "design-system", version: "1.0.0" },
  ],
}

const VITE_TSCONFIG = JSON.stringify({
  files: [],
  references: [
    { path: "./tsconfig.app.json" },
    { path: "./tsconfig.node.json" },
  ],
})
const APP_TSCONFIG = `{
  "compilerOptions": {
    /* Bundler mode */
    "jsx": "react-jsx"
  },
  "include": ["src"]
}
`

/** A Vite + React app as its template writes it, with a registry `@acme` on disk. */
function vite(extra: Record<string, string> = {}, design: Item = kit()) {
  return project(viteFiles(extra, design))
}

/** The files of `vite`'s app. */
function viteFiles(
  extra: Record<string, string> = {},
  design: Item = kit()
): Record<string, string> {
  return {
    "package.json": JSON.stringify({
      type: "module",
      dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
      devDependencies: { vite: "^8.0.0", "@vitejs/plugin-react": "^6.0.0" },
    }),
    "vite.config.ts":
      "import react from '@vitejs/plugin-react'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [react()],\n})\n",
    "tsconfig.json": VITE_TSCONFIG,
    "tsconfig.app.json": APP_TSCONFIG,
    "tsconfig.node.json":
      '{ "compilerOptions": {}, "include": ["vite.config.ts"] }',
    "index.html":
      '<!doctype html>\n<html lang="en"><body><div id="root"></div></body></html>\n',
    "src/main.tsx":
      "import { StrictMode } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport App from './App.tsx'\n\ncreateRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)\n",
    "src/App.tsx": "export default function App() {\n  return null\n}\n",
    "acme/kit.json": JSON.stringify(design),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  }
}

/**
 * A Turborepo as shadcn/ui's monorepo template lays it out: `vite`'s app in `apps/web`, a
 * `packages/ui` package named `@workspace/ui` holding the registry `@acme`, the workspaces listed at
 * the root. `app` and `ui` add or leave out files of each.
 */
function turborepo(
  app: Record<string, string | undefined> = {},
  ui: Record<string, string | undefined> = {}
): { top: string; app: string; ui: string } {
  const {
    "acme/kit.json": design,
    "acme/index.json": index,
    ...web
  } = viteFiles()
  const top = project({
    "package.json": JSON.stringify({
      private: true,
      workspaces: ["apps/*", "packages/*"],
    }),
    ...Object.fromEntries(
      Object.entries({ ...web, ...app }).map(([name, text]) => [
        `apps/web/${name}`,
        text,
      ])
    ),
    ...Object.fromEntries(
      Object.entries({
        "package.json": JSON.stringify({
          name: "@workspace/ui",
          type: "module",
          dependencies: { react: "^19.0.0" },
        }),
        "acme/kit.json": design,
        "acme/index.json": index,
        ...ui,
      }).map(([name, text]) => [`packages/ui/${name}`, text])
    ),
  })
  return {
    top,
    app: path.join(top, "apps/web"),
    ui: path.join(top, "packages/ui"),
  }
}

/** A Next.js app: its layout renders `<html>`, and its tsconfig maps `@/*`. */
function next(extra: Record<string, string> = {}) {
  return project({
    "package.json": JSON.stringify({
      dependencies: {
        next: "^16.0.0",
        react: "^19.0.0",
        "react-dom": "^19.0.0",
      },
    }),
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }',
    "app/layout.tsx":
      'import "./globals.css"\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n',
    "app/globals.css": "",
    "acme/kit.json": JSON.stringify(kit()),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

/** Links the workspace's `@kirana-style/core`, as an install would, for a configuration that imports it. */
function withCore(directory: string): string {
  mkdirSync(path.join(directory, "node_modules/@kirana-style"), {
    recursive: true,
  })
  symlinkSync(
    path.resolve(import.meta.dirname, "../../core"),
    path.join(directory, "node_modules/@kirana-style/core"),
    "dir"
  )
  return directory
}

/** A project with these files; one given as undefined is left out of a fixture that has it. */
function project(files: Record<string, string | undefined>): string {
  const directory = mkdtempSync(path.join(root, "project-"))
  for (const [name, text] of Object.entries(files)) {
    if (text === undefined) continue
    mkdirSync(path.dirname(path.join(directory, name)), { recursive: true })
    writeFileSync(path.join(directory, name), text)
  }
  return directory
}

const ACME = "@acme=acme/{name}.json"

/** Node's own `import()`: the compiler's default loader needs a runtime that vitest's isolation hides. */
const load = (url: string) => import(url)

async function init(cwd: string, ...argv: string[]) {
  let text = ""
  const commands: string[] = []
  // The fixtures install nothing, so Kirana's check could not load their configuration; one test
  // below runs it on a project that has Kirana's core.
  const code = await main(
    ["init", "--no-check", ...argv],
    cwd,
    (chunk) => void (text += chunk),
    { run: (words) => (commands.push(words.join(" ")), 0), load }
  )
  return { code, text, commands }
}

const read = (cwd: string, name: string) =>
  readFileSync(path.join(cwd, name), "utf8")

describe("KRN-DX-029 kirana-style ui init", () => {
  it("installs the registry only where the project lacks it", async () => {
    const release = await version()
    const cwd = next({
      "package.json": JSON.stringify({
        dependencies: {
          next: "^16.0.0",
          react: "^19.0.0",
          "react-dom": "^19.0.0",
        },
        devDependencies: { "@kirana-style/registry": release },
      }),
    })
    const { code, text } = await init(cwd, "--registry", ACME, "--dry-run")
    expect(code).toBe(0)
    // Kirana's packages exactly at this release; Next.js's PostCSS as any other package.
    expect(text).toContain(
      `packages: npm install --save-exact -D kirana-style@${release} @kirana-style/next@${release} @kirana-style/postcss@${release}\npackages: npm install -D postcss\n`
    )
    expect(text).not.toContain("@kirana-style/registry@")
  })

  it("formats what it wrote and edited with the project's formatter, unless --no-format", async () => {
    const formatted = () =>
      vite({
        "package.json": JSON.stringify({
          type: "module",
          dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
          devDependencies: { vite: "^8.0.0", prettier: "^3.0.0" },
        }),
        "node_modules/prettier/package.json": "{}",
      })
    const { code, text, commands } = await init(formatted(), "--registry", ACME)
    expect(code).toBe(0)
    const prettier = commands.find((command) =>
      command.startsWith("npx prettier")
    )!
    // The design system's files and the ones init edited, as the project names them.
    expect(prettier.split(" ")).toEqual(
      expect.arrayContaining([
        "src/lib/kit/document.ts",
        "kirana.config.ts",
        "src/main.tsx",
      ])
    )
    expect(text).toMatch(
      /\nformat: npx prettier --write --ignore-unknown on \d+ file\(s\)\nkirana-style\.lock\.json/
    )
    const off = await init(formatted(), "--registry", ACME, "--no-format")
    expect(off.commands.some((command) => command.includes("prettier"))).toBe(
      false
    )
    expect(off.text).not.toContain("format:")
  })

  it("sets a Vite app up: Kirana, the aliases, the settings, the design system and its wiring", async () => {
    const release = await version()
    const cwd = vite()
    const { code, text, commands } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "kirana: config: create kirana.config.ts",
      "kirana: adapter: add @kirana-style/vite to vite.config.ts",
      "kirana: stylesheet: import the stylesheet in src/main.tsx",
      "kirana: types: create src/kirana.d.ts",
      "@acme/kit 1.0.0",
      "  + src/lib/kit/config.ts",
      "  + src/lib/kit/document.ts",
      "  + src/components/ui/reset.css",
      'setup: tsconfig.app.json: paths "@/*": ["./src/*"]',
      "setup: vite.config.ts: resolve: { tsconfigPaths: true }",
      'setup: kirana.config.ts: ui {"framework":"react","registries":{"@acme":"acme/{name}.json"}}',
      "setup: kirana.config.ts: spreads kitConfig (./src/lib/kit/config.ts)",
      "setup: src/main.tsx: imports @/components/ui/reset.css",
      "setup: src/main.tsx: sets <html>'s classes from htmlStyles",
      'setup: index.html: <meta name="color-scheme" content="light dark" />, the scheme before <html> has its classes',
      `packages: npm install --save-exact @kirana-style/core@${release}`,
      `packages: npm install --save-exact -D kirana-style@${release} @kirana-style/vite@${release} @kirana-style/registry@${release}`,
      "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
      "kirana-style.lock.json: 1 item(s) recorded",
      "",
    ])
    // Kirana's packages at this release, the registry among them, recorded exactly: the one the
    // design system names, the release it was built with (0.3.2), as well.
    expect(commands).toEqual([
      `npm install --save-exact @kirana-style/core@${release}`,
      `npm install --save-exact -D kirana-style@${release} @kirana-style/vite@${release} @kirana-style/registry@${release}`,
    ])
    expect(read(cwd, "kirana.config.ts")).toBe(
      [
        'import { defineConfig } from "@kirana-style/core/config"',
        'import { kitConfig } from "./src/lib/kit/config.ts"',
        "",
        "export default defineConfig({",
        "  ...kitConfig,",
        "  ui: {",
        '    "framework": "react",',
        '    "registries": {',
        '      "@acme": "acme/{name}.json"',
        "    }",
        "  },",
        "})",
        "",
      ].join("\n")
    )
    expect(read(cwd, "tsconfig.app.json")).toContain(
      '"compilerOptions": {\n    "paths": { "@/*": ["./src/*"] },'
    )
    expect(read(cwd, "vite.config.ts")).toContain(
      "resolve: { tsconfigPaths: true },"
    )
    const entry = read(cwd, "src/main.tsx")
    expect(entry).toContain("import '@/components/ui/reset.css'")
    expect(entry).toContain("import { htmlStyles } from '@/lib/kit/document'")
    expect(entry).toContain(
      "\n\ndocument.documentElement.className = props(htmlStyles).className ?? ''\n"
    )
    expect(Object.keys(readLockfile(cwd).items)).toEqual(["@acme/kit"])
  })

  it("sets <html>'s classes from the props Solid gives, its class", async () => {
    const cwd = vite({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "solid-js": "^1.9.0" },
        devDependencies: { vite: "^8.0.0", "vite-plugin-solid": "^2.11.0" },
      }),
      "src/main.tsx":
        "import { render } from 'solid-js/web'\n\nrender(() => <p />, document.getElementById('root')!)\n",
    })
    const { code } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(read(cwd, "src/main.tsx")).toContain(
      "\n\ndocument.documentElement.className = props(htmlStyles).class ?? ''\n"
    )
  })

  it("sets a Solid 2 app up: its JSX named in the configuration, sx typed", async () => {
    const cwd = vite({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "solid-js": "^2.0.3", "@solidjs/web": "^2.0.3" },
        devDependencies: { vite: "^8.0.0", "@solidjs/vite-plugin": "^3.0.1" },
      }),
      "vite.config.ts":
        "import solid from '@solidjs/vite-plugin'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [solid()],\n})\n",
      // As Vite's starter has it: Solid's JSX in tsconfig.app.json, which the compiler does not read.
      "tsconfig.app.json":
        '{\n  "compilerOptions": {\n    "jsx": "preserve",\n    "jsxImportSource": "@solidjs/web"\n  },\n  "include": ["src"]\n}\n',
      "src/main.tsx":
        "import { render } from '@solidjs/web'\n\nrender(() => <p />, document.getElementById('root')!)\n",
    })
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain("kirana: config: create kirana.config.ts\n")
    expect(read(cwd, "kirana.config.ts")).toContain('  jsx: "solid",\n')
    expect(read(cwd, "src/kirana.d.ts")).toBe(
      `/// <reference types="@kirana-style/core/solid" />\n`
    )
    expect(read(cwd, "src/main.tsx")).toContain(
      "\n\ndocument.documentElement.className = props(htmlStyles).class ?? ''\n"
    )
  })

  it("sets <html> up in an Astro layout, in its markup and its frontmatter", async () => {
    const cwd = project({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: {
          astro: "^7.0.0",
          "@astrojs/react": "^7.0.0",
          react: "^19.0.0",
        },
        devDependencies: { "@kirana-style/astro": "0.4.0" },
      }),
      "astro.config.mjs":
        'import react from "@astrojs/react"\nimport kirana from "@kirana-style/astro"\nimport { defineConfig } from "astro/config"\n\nexport default defineConfig({ integrations: [kirana(), react()] })\n',
      "tsconfig.json":
        '{\n  "extends": "astro/tsconfigs/strict",\n  "include": [".astro/types.d.ts", "**/*"],\n  "compilerOptions": {\n    "jsx": "react-jsx"\n  }\n}\n',
      "src/layouts/Layout.astro":
        '---\nimport "@kirana-style/core/stylesheet.css"\n\nconst { title } = Astro.props\n---\n\n<html lang="en">\n  <head><title>{title}</title></head>\n  <body><slot /></body>\n</html>\n',
      "src/pages/index.astro":
        '---\nimport Layout from "../layouts/Layout.astro"\n---\n\n<Layout title="Home" />\n',
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const { code, text } = await init(cwd, "--registry", ACME, "--pointer")
    expect(code).toBe(0)
    expect(text).toContain('"framework":"react"')
    expect(text).toContain(
      "setup: src/layouts/Layout.astro: imports @/components/ui/reset.css"
    )
    expect(text).toContain(
      "setup: src/layouts/Layout.astro: <html sx={htmlStyles}>"
    )
    expect(text).toContain(
      "setup: src/layouts/Layout.astro: <html data-pointer>"
    )
    expect(text).not.toContain("by hand")
    expect(read(cwd, "src/layouts/Layout.astro")).toBe(
      '---\nimport "@kirana-style/core/stylesheet.css"\nimport "@/components/ui/reset.css"\nimport { htmlStyles } from "@/lib/kit/document"\n\nconst { title } = Astro.props\n---\n\n<html data-pointer sx={htmlStyles} lang="en">\n  <head><title>{title}</title></head>\n  <body><slot /></body>\n</html>\n'
    )
    // A page that renders no <html> is left alone.
    expect(read(cwd, "src/pages/index.astro")).not.toContain("htmlStyles")
  })

  it("sets <html>'s attributes in the Blade view Inertia renders into, and its classes from the entry", async () => {
    const cwd = project({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@inertiajs/react": "^3.0.0", react: "^19.0.0" },
        devDependencies: { vite: "^8.0.0", "laravel-vite-plugin": "^3.0.0" },
      }),
      "composer.json": '{"require":{"laravel/framework":"^13"}}',
      "vite.config.ts":
        "import laravel from 'laravel-vite-plugin'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [laravel({ input: 'resources/js/app.tsx' })],\n})\n",
      "tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./resources/js/*"] } } }',
      "resources/views/app.blade.php":
        "<!DOCTYPE html>\n<html lang=\"{{ str_replace('_', '-', app()->getLocale()) }}\">\n  <head>@vite('resources/js/app.tsx')</head>\n  <body>@inertia</body>\n</html>\n",
      "resources/js/app.tsx":
        'import "@kirana-style/core/stylesheet.css"\nimport { createInertiaApp } from "@inertiajs/react"\n\ncreateInertiaApp({})\n',
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const { code, text } = await init(cwd, "--registry", ACME, "--rtl")
    expect(code).toBe(0)
    expect(text).toContain('"framework":"react"')
    expect(text).toContain(
      "setup: resources/js/app.tsx: sets <html>'s classes from htmlStyles"
    )
    expect(text).toContain(
      'setup: resources/views/app.blade.php: <html dir="rtl">'
    )
    expect(read(cwd, "resources/views/app.blade.php")).toContain(
      "<html dir=\"rtl\" lang=\"{{ str_replace('_', '-', app()->getLocale()) }}\">"
    )
    // The entry is also the server's, which has no document.
    expect(read(cwd, "resources/js/app.tsx")).toContain(
      'if (typeof document !== "undefined") {\n  document.documentElement.classList.add(\n    ...(props(htmlStyles).className ?? "").split(" ").filter(Boolean)\n  )\n}\n'
    )
    // The view is static to the scheme too: the entry sets the classes.
    expect(read(cwd, "resources/views/app.blade.php")).toContain(
      '<head><meta name="color-scheme" content="light dark" />@vite('
    )
  })

  it("sets a Laravel starter kit up: one plugins key, an entry the server can run, sx where tsconfig looks", async () => {
    const cwd = project({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@inertiajs/svelte": "^3.0.0", svelte: "^5.0.0" },
        devDependencies: { vite: "^8.0.0", "vite-plus": "^1.0.0" },
      }),
      "composer.json": '{"require":{"laravel/framework":"^13"}}',
      "vite.config.ts":
        "import inertia from '@inertiajs/vite';\nimport laravel from 'laravel-vite-plugin';\nimport { defineConfig, lazyPlugins } from 'vite-plus';\n\nexport default defineConfig({\n    plugins: lazyPlugins(() => [\n        laravel({ input: ['resources/js/app.ts'] }),\n        inertia(),\n    ]),\n});\n",
      "tsconfig.json":
        '{ "compilerOptions": { "noEmit": true, "paths": { "@/*": ["./resources/js/*"] } }, "include": ["resources/js/**/*.ts", "resources/js/**/*.svelte"] }',
      "resources/views/app.blade.php":
        "<!DOCTYPE html>\n<html @class(['dark' => true])>\n  <head></head>\n  <body><x-inertia::app /></body>\n</html>\n",
      "resources/js/app.ts":
        "import { createInertiaApp } from '@inertiajs/svelte';\n\nvoid createInertiaApp({});\n",
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).not.toContain("by hand")
    const config = read(cwd, "vite.config.ts")
    expect(config).toContain(
      "plugins: lazyPlugins(() => [\n        kirana(),\n        laravel("
    )
    expect(config.match(/plugins:/g)).toHaveLength(1)
    expect(text).toContain("kirana: types: create resources/js/kirana.d.ts\n")
    expect(read(cwd, "resources/js/kirana.d.ts")).toBe(
      `/// <reference types="@kirana-style/core/svelte" />\n`
    )
    // The server runs the entry too; the page keeps the classes its view wrote.
    expect(read(cwd, "resources/js/app.ts")).toContain(`
// Inertia runs this entry on the server too, which has no document.
if (typeof document !== 'undefined') {
  document.documentElement.classList.add(
    ...(props(htmlStyles).className ?? '').split(' ').filter(Boolean)
  )
}

void createInertiaApp({});
`)
    // Set up already: nothing is added again.
    const entry = read(cwd, "resources/js/app.ts")
    expect((await init(withCore(cwd), "--registry", ACME)).code).toBe(0)
    expect(read(cwd, "resources/js/app.ts")).toBe(entry)
    expect(read(cwd, "vite.config.ts")).toBe(config)
  })

  it("stops first in a server framework's app, whose templates take no component", async () => {
    const blade = (extra: Record<string, string> = {}) =>
      project({
        "package.json": '{ "private": true }',
        "composer.json": '{"require":{"laravel/framework":"^13"}}',
        "acme/kit.json": JSON.stringify(kit()),
        "acme/index.json": JSON.stringify(INDEX),
        ...extra,
      })
    const cwd = blade()
    const { code, text, commands } = await init(cwd, "--registry", ACME)
    expect(code).toBe(1)
    expect(text)
      .toBe(`kirana-style ui init: this Laravel app renders Blade templates, and a registry's components are React, Vue or Svelte code: nothing written
  to use them here, render your pages with Inertia first (@inertiajs/react, @inertiajs/vue3 or @inertiajs/svelte)
  to use Kirana itself in Blade: npx kirana-style init
`)
    expect(commands).toEqual([])
    expect(existsSync(path.join(cwd, "kirana.config.mjs"))).toBe(false)
    // A framework named is taken at its word: what stops it then is the alias.
    const named = await init(
      blade(),
      "--registry",
      ACME,
      "--framework",
      "react"
    )
    expect(named.text).toContain("no compilerOptions.paths entry")
  })

  it("puts the styles on <html> where a layout renders it, and follows the aliases the project has", async () => {
    const cwd = next()
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain("setup: app/layout.tsx: <html sx={htmlStyles}>")
    // Next.js takes Kirana's stylesheet as a PostCSS directive: the reset is imported beside it.
    expect(text).toContain(
      "setup: app/globals.css: imports ../components/ui/reset.css"
    )
    expect(read(cwd, "app/globals.css")).toMatch(
      /^@import "\.\.\/components\/ui\/reset\.css";\n@kirana;/
    )
    const layout = read(cwd, "app/layout.tsx")
    expect(layout).toContain('<html sx={htmlStyles} lang="en">')
    expect(layout).toContain('import { htmlStyles } from "@/lib/kit/document"')
    expect(read(cwd, "lib/kit/config.ts")).toBe("export const kitConfig = {}\n")

    // A JavaScript Next.js app, as `next-turbopack`'s template is: no tsconfig until `next` writes
    // one, so `init` writes Next.js's own, with the alias and the TypeScript the items need.
    const untyped = project({
      "package.json": JSON.stringify({
        dependencies: { next: "^16.0.0", react: "19", "react-dom": "19" },
        devDependencies: { "@types/react": "19" },
      }),
      "app/layout.jsx":
        'import "./globals.css"\n\nexport default function RootLayout({ children }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n',
      "app/globals.css": "",
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const typed = await init(untyped, "--registry", ACME)
    expect(typed.code).toBe(0)
    expect(typed.text).toContain("kirana: types: create kirana.d.ts")
    expect(typed.text).toContain(
      "setup: tsconfig.json: Next.js's compiler options, as `next` would write them"
    )
    expect(typed.text).toContain('setup: tsconfig.json: paths "@/*": ["./*"]')
    expect(typed.commands.at(-1)).toMatch(/ -D .*typescript @types\/node$/)
    const tsconfig = JSON.parse(read(untyped, "tsconfig.json")) as {
      compilerOptions: Record<string, unknown>
    }
    expect(tsconfig.compilerOptions).toMatchObject({
      paths: { "@/*": ["./*"] },
      noEmit: true,
      jsx: "react-jsx",
      plugins: [{ name: "next" }],
    })
    expect(read(untyped, "app/layout.jsx")).toContain(
      'import { htmlStyles } from "@/lib/kit/document"'
    )

    const tilde = vite({
      "tsconfig.app.json":
        '{ "compilerOptions": { "paths": { "#x": ["./x"], "~/*": ["./src/*"] } } }',
    })
    const result = await init(tilde, "--registry", ACME)
    expect(result.text).toContain("setup: ui.aliases follow tsconfig's ~/*")
    expect(read(tilde, "kirana.config.ts")).toContain('"ui": "~/components/ui"')
    expect(read(tilde, "src/main.tsx")).toContain("from '~/lib/kit/document'")
  })

  it("installs the font items a preset's values name, each stylesheet imported after Kirana's", async () => {
    const font = (name: string, family: string): Item => ({
      name: `font-${name}`,
      type: "font",
      version: "1.0.0",
      dependencies: { [`@fontsource-variable/${name}`]: "^5.2.0" },
      font: { family, import: `@fontsource-variable/${name}` },
    })
    const design = {
      axes: {
        font: {
          attribute: "data-font",
          values: ["inter", "lora"],
          items: { inter: "font-inter", lora: "font-lora" },
        },
        fontHeading: {
          attribute: "data-font-heading",
          values: ["inherit", "lora"],
          items: { lora: "font-lora" },
        },
      },
      presets: {
        k: [
          { axis: "font", values: ["inter", "lora"], bits: 1 },
          { axis: "fontHeading", values: ["inherit", "lora"], bits: 1 },
        ],
      },
    }
    const designed = { ...kit(), design }
    const fonts = {
      "acme/font-inter.json": JSON.stringify(font("inter", "'Inter Variable'")),
      "acme/font-lora.json": JSON.stringify(font("lora", "'Lora Variable'")),
    }
    // font inter, heading lora: 0 + 2; then lora for both: one item, once.
    const cwd = vite(fonts, designed)
    const { code, text, commands } = await init(
      cwd,
      "--registry",
      ACME,
      "--preset",
      "k2"
    )
    expect(code).toBe(0)
    expect(text).toContain("@acme/font-inter 1.0.0\n")
    expect(text).toContain("@acme/font-lora 1.0.0\n")
    expect(text).toContain(
      "setup: src/main.tsx: imports @fontsource-variable/inter\n"
    )
    expect(commands.join(" ")).toContain("@fontsource-variable/lora@^5.2.0")
    const entry = read(cwd, "src/main.tsx")
    expect(entry.indexOf("@kirana-style/core/stylesheet.css")).toBeLessThan(
      entry.indexOf("@fontsource-variable/inter")
    )
    expect(entry).toContain("import '@fontsource-variable/lora'")
    expect(Object.keys(readLockfile(cwd).items)).toEqual([
      "@acme/font-inter",
      "@acme/font-lora",
      "@acme/kit",
    ])
    const both = vite(fonts, designed)
    const once = await init(both, "--registry", ACME, "--preset", "k3")
    expect(once.text.match(/@acme\/font-lora 1\.0\.0/g)).toHaveLength(1)
    expect(read(both, "src/main.tsx").match(/fontsource/g)).toHaveLength(1)
    // Next.js: in the layout that imports the stylesheet `init` puts `@kirana;` in.
    const routed = next({
      ...fonts,
      "acme/kit.json": JSON.stringify(designed),
    })
    const layout = await init(routed, "--registry", ACME, "--preset", "k2")
    expect(layout.text).toContain(
      "setup: app/layout.tsx: imports @fontsource-variable/inter\n"
    )
    expect(layout.text).not.toContain("by hand: import")
    expect(read(routed, "app/layout.tsx")).toContain('import "./globals.css"\n')
    expect(read(routed, "app/layout.tsx")).toContain(
      'import "@fontsource-variable/inter"\nimport "@fontsource-variable/lora"\n'
    )
  })

  it("starts with a preset's design: the settings, <html>'s attributes and the flattened builds", async () => {
    const design = {
      axes: { style: { attribute: "data-style", values: ["nova", "vega"] } },
      flatten: "style",
      presets: {
        k: [
          { axis: "style", values: ["nova", "vega"], bits: 1 },
          { axis: "base", values: ["base"], bits: 1 },
          { axis: "iconLibrary", values: ["lucide", "hugeicons"], bits: 1 },
        ],
      },
    }
    const designed = { ...kit(), design }
    const cwd = vite({}, designed)
    // style vega, base base, hugeicons: 1 + 0 + 4.
    const { code, text } = await init(cwd, "--registry", ACME, "--preset", "k5")
    expect(code).toBe(0)
    expect(text).toContain('setup: index.html: <html data-style="vega">')
    expect(read(cwd, "index.html")).toContain(
      '<html data-style="vega" lang="en">'
    )
    expect(read(cwd, "kirana.config.ts")).toContain(
      '"iconLibrary": "hugeicons"'
    )
    expect(read(cwd, "kirana.config.ts")).toContain(
      '"design": {\n      "style": "vega"\n    }'
    )
    const layout = next({ "acme/kit.json": JSON.stringify(designed) })
    expect(
      (await init(layout, "--registry", ACME, "--preset", "k1")).text
    ).toContain('setup: app/layout.tsx: <html data-style="vega">')
    const twoLayouts = next({
      "acme/kit.json": JSON.stringify(designed),
      "app/other/layout.tsx": "export default () => <html><body /></html>\n",
    })
    expect(
      (await init(twoLayouts, "--registry", ACME, "--preset", "k1")).text
    ).toContain('by hand: set <html>\'s attributes: data-style="vega"')
    expect(
      (await init(vite({}, designed), "--registry", ACME, "--preset", "z1"))
        .text
    ).toBe("z1 is not a preset code of @acme/kit\n")
    expect(
      (await init(vite(), "--registry", ACME, "--preset", "k1")).text
    ).toBe("k1 is not a preset code of @acme/kit, which describes no design\n")
  })

  const ICONS = {
    axes: { style: { attribute: "data-style", values: ["nova", "vega"] } },
    presets: {
      k: [
        { axis: "style", values: ["nova", "vega"], bits: 1 },
        { axis: "iconLibrary", values: ["lucide", "hugeicons"], bits: 1 },
      ],
      n: [{ axis: "style", values: ["nova", "vega"], bits: 1 }],
    },
  }
  const RANGES = {
    "lucide-react": "^1.0.0",
    "@hugeicons/react": "^1.1.11",
    "@hugeicons/core-free-icons": "^4.5.1",
  }
  /** The icon packages among the commands `init` ran. */
  const iconsOf = (commands: string[]) =>
    commands
      .flatMap((command) => command.split(" "))
      .filter((word) => /lucide|hugeicons/.test(word))

  it("installs the icon library a preset names before a component draws from it, at the design system's ranges", async () => {
    const started = async (iconPackages: object, ...argv: string[]) =>
      init(
        vite({}, { ...kit(), design: { ...ICONS, ...iconPackages } }),
        "--registry",
        ACME,
        ...argv
      )
    const named = await started({ iconPackages: RANGES }, "--preset", "k2")
    expect(named.code).toBe(0)
    expect(named.text).toContain(
      "packages: npm install @hugeicons/core-free-icons@^4.5.1 @hugeicons/react@^1.1.11\n"
    )
    expect(iconsOf(named.commands)).toHaveLength(2)
    // Without ranges, at its newest release, as a component's icons are.
    expect(iconsOf((await started({}, "--preset", "k2")).commands)).toEqual([
      "@hugeicons/core-free-icons",
      "@hugeicons/react",
    ])
    // No preset, or one that names no library: the project's own, where the design system says
    // it draws icons by naming their packages.
    for (const argv of [[], ["--preset", "n1"]]) {
      expect(
        iconsOf((await started({ iconPackages: RANGES }, ...argv)).commands)
      ).toEqual(["lucide-react@^1.0.0"])
      expect(iconsOf((await started({}, ...argv)).commands)).toEqual([])
    }
  })

  it("installs no icon library twice, and none in a project of no framework it knows", async () => {
    const design = { ...ICONS, iconPackages: RANGES }
    const listed = vite(
      {
        "package.json": JSON.stringify({
          type: "module",
          dependencies: {
            react: "^19.0.0",
            "react-dom": "^19.0.0",
            "lucide-react": "0.500.0",
          },
          devDependencies: { vite: "^8.0.0", "@vitejs/plugin-react": "^6.0.0" },
        }),
      },
      { ...kit(), design }
    )
    expect(iconsOf((await init(listed, "--registry", ACME)).commands)).toEqual(
      []
    )
    const plain = vite(
      {
        "package.json": JSON.stringify({
          type: "module",
          devDependencies: { vite: "^8.0.0" },
        }),
      },
      { ...kit(), design }
    )
    const { code, commands } = await init(plain, "--registry", ACME)
    expect(code).toBe(0)
    expect(iconsOf(commands)).toEqual([])
  })

  it("stops where --framework or --base disagree with the preset's code, and takes them where they agree", async () => {
    const design = {
      axes: { style: { attribute: "data-style", values: ["nova"] } },
      presets: {
        k: [
          { axis: "framework", values: ["react", "vue"], bits: 1 },
          { axis: "base", values: ["base", "reka"], bits: 1 },
        ],
        b: [{ axis: "base", values: ["base", "aria"], bits: 1 }],
      },
    }
    const designed = { ...kit(), design }
    const tried = async (...argv: string[]) => {
      const cwd = vite({}, designed)
      const result = await init(cwd, "--registry", ACME, ...argv)
      return {
        ...result,
        config: existsSync(path.join(cwd, "kirana.config.ts")),
      }
    }
    // k0 is react/base: neither flag would be heard, nothing is written.
    expect(
      await tried("--framework", "vue", "--base", "reka", "--preset", "k0")
    ).toEqual({
      code: 2,
      text: "kirana-style ui init: the preset k0 gives react/base, and --framework vue --base reka disagree: nothing written; pass a preset for vue/reka, or drop --framework and --base\n",
      commands: [],
      config: false,
    })
    expect((await tried("--preset", "k0", "--framework", "vue")).text).toBe(
      "kirana-style ui init: the preset k0 gives react/base, and --framework vue disagrees: nothing written; pass a preset for vue/base, or drop --framework\n"
    )
    expect((await tried("--preset", "k0", "--base", "reka")).text).toBe(
      "kirana-style ui init: the preset k0 gives react/base, and --base reka disagrees: nothing written; pass a preset for react/reka, or drop --base\n"
    )
    // Flags that say what the code says, or what it leaves open, are taken.
    const agreeing = await tried(
      "--preset",
      "k0",
      "--framework",
      "react",
      "--base",
      "base"
    )
    expect(agreeing).toMatchObject({ code: 0, config: true })
    expect(agreeing.text).toContain('ui {"framework":"react","base":"base",')
    const open = await tried("--preset", "b1", "--framework", "react")
    expect(open.code).toBe(0)
    expect(open.text).toContain('ui {"framework":"react","base":"aria",')
    // The project is React by its packages: a preset or a flag for Vue is not recorded over them.
    expect(await tried("--preset", "k1")).toEqual({
      code: 2,
      text: "kirana-style ui init: the preset k1 gives vue, and this project's packages are react: nothing written; pass a preset for react\n",
      commands: [],
      config: false,
    })
    expect(await tried("--framework", "vue")).toEqual({
      code: 2,
      text: "kirana-style ui init: --framework vue gives vue, and this project's packages are react: nothing written; pass --framework react, or drop it\n",
      commands: [],
      config: false,
    })
  })

  it("keeps every design with --all-designs, saved as ui.allDesigns", async () => {
    const design = {
      axes: { style: { attribute: "data-style", values: ["nova", "vega"] } },
      flatten: "style",
      presets: { k: [{ axis: "style", values: ["nova", "vega"], bits: 1 }] },
    }
    const vega = "export const kitConfig = { vega: true }\n"
    const designed: Item = {
      ...kit(),
      design,
      flattened: {
        axis: "style",
        builds: {},
        axes: { style: { vega: [file("kit/config.ts", "lib", vega)] } },
      },
    }
    const flattened = vite({}, designed)
    expect(
      (await init(flattened, "--registry", ACME, "--preset", "k1")).code
    ).toBe(0)
    expect(read(flattened, "src/lib/kit/config.ts")).toBe(vega)
    const every = vite({}, designed)
    const { code, text } = await init(
      every,
      "--registry",
      ACME,
      "--preset",
      "k1",
      "--all-designs"
    )
    expect(code).toBe(0)
    expect(text).toContain('"allDesigns":true')
    expect(read(every, "kirana.config.ts")).toContain('"allDesigns": true')
    expect(read(every, "src/lib/kit/config.ts")).toBe(
      "export const kitConfig = {}\n"
    )
    expect(read(every, "index.html")).toContain('data-style="vega"')
  })

  it("lets a tsconfig that type-checks the configuration take its .ts import", async () => {
    const tsconfig = (text: string) => next({ "tsconfig.json": text })
    const emitsNothing = tsconfig(
      '{ "compilerOptions": { "noEmit": true, "paths": { "@/*": ["./*"] } }, "include": ["**/*.ts"] }'
    )
    expect((await init(emitsNothing, "--registry", ACME)).text).toContain(
      "setup: tsconfig.json: allowImportingTsExtensions, for kirana.config.mts's import"
    )
    expect(read(emitsNothing, "tsconfig.json")).toContain(
      '"allowImportingTsExtensions": true,'
    )
    const emits = tsconfig(
      '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }'
    )
    expect((await init(emits, "--registry", ACME)).text).toContain(
      'by hand: tsconfig.json type-checks kirana.config.mts, whose import ends in .ts: set "allowImportingTsExtensions": true there, or leave kirana.config.mts out of its include'
    )
    for (const text of [
      '{ "compilerOptions": { "paths": { "@/*": ["./*"] } }, "include": ["app"] }',
      '{ "compilerOptions": { "allowImportingTsExtensions": true, "paths": { "@/*": ["./*"] } } }',
    ]) {
      const left = tsconfig(text)
      expect((await init(left, "--registry", ACME)).text).not.toContain(
        "allowImportingTsExtensions"
      )
    }
  })

  it("writes --pointer and --rtl on <html> in the root document each template has", async () => {
    // A static app's index.html (Vite, Parcel, Bun, Ember, Analog).
    const static_ = vite()
    const both = await init(static_, "--registry", ACME, "--pointer", "--rtl")
    expect(both.code).toBe(0)
    expect(both.text).toContain(
      'setup: index.html: <html data-pointer dir="rtl">'
    )
    expect(read(static_, "index.html")).toContain(
      '<html dir="rtl" data-pointer lang="en">'
    )
    expect(both.text).toContain(
      // A project with no base: its library, by no name.
      "by hand: dir=\"rtl\" is on <html>: give your components' library the direction too, which it reads from a provider: wrap the app in the registry's DirectionProvider (kirana-style ui add direction)"
    )
    // A layout that renders <html> (Next.js, React Router, TanStack Start, SolidStart), beside the
    // design system's styles.
    const layout = next()
    const pointer = await init(layout, "--registry", ACME, "--pointer")
    expect(pointer.text).toContain("setup: app/layout.tsx: <html data-pointer>")
    expect(pointer.text).not.toContain("DirectionProvider")
    expect(read(layout, "app/layout.tsx")).toContain(
      '<html data-pointer sx={htmlStyles} lang="en">'
    )
    // The Angular CLI's src/index.html, and SvelteKit's src/app.html.
    for (const page of ["src/index.html", "src/app.html"]) {
      const cwd = vite({
        [page]: '<html lang="en">\n%sveltekit.body%</html>\n',
      })
      rmSync(path.join(cwd, "index.html"))
      expect((await init(cwd, "--registry", ACME, "--rtl")).text).toContain(
        `setup: ${page}: <html dir="rtl">`
      )
      expect(read(cwd, page)).toContain('<html dir="rtl" lang="en">')
    }
    // Already there, written another way: replaced, never doubled; --no-pointer takes it off.
    const set = next({
      "app/layout.tsx":
        "export default ({ children }) => <html dir='ltr' data-pointer={true}><body>{children}</body></html>\n",
    })
    expect(
      (await init(set, "--registry", ACME, "--rtl", "--no-pointer")).code
    ).toBe(0)
    expect(read(set, "app/layout.tsx")).toContain(
      '<html sx={htmlStyles} dir="rtl"><body>'
    )
    // No root document the CLI can write (Nuxt, Rails, a Blade view of Laravel's own), or two
    // layouts: said.
    const none = next({
      "app/other/layout.tsx": "export default () => <html><body /></html>\n",
    })
    expect(
      (await init(none, "--registry", ACME, "--pointer", "--rtl")).text
    ).toContain('by hand: set <html>\'s attributes: data-pointer dir="rtl"\n')
    const contradicting = await init(vite(), "--pointer", "--no-pointer")
    expect(contradicting).toMatchObject({
      code: 2,
      text: "kirana-style ui init: --pointer and --no-pointer contradict each other\n",
    })
    // Without either, <html> is left as it is.
    const plain = vite()
    expect((await init(plain, "--registry", ACME)).code).toBe(0)
    expect(read(plain, "index.html")).toContain('<html lang="en">')
  })

  it("with --rtl, installs the registry's direction provider and puts it around the app where the document is hydrated", async () => {
    // A registry that has the item, for the framework's one base.
    const provider =
      '"use client"\n\nexport { DirectionProvider, useDirection } from "@base-ui/react/direction-provider"\n'
    const registry = {
      "acme/direction.json": JSON.stringify({
        name: "direction",
        type: "component",
        version: "1.0.0",
        frameworks: {
          react: {
            base: {
              files: [file("direction.tsx", "ui", provider)],
              dependencies: { "@base-ui/react": "^1.0.0" },
            },
          },
        },
      }),
      "acme/index.json": JSON.stringify({
        items: [
          ...INDEX.items,
          {
            name: "direction",
            type: "component",
            version: "1.0.0",
            frameworks: { react: ["base"] },
          },
        ],
      }),
    }
    // Next.js hydrates the layout that renders <html>: the provider goes around <body>'s children.
    const layout = next(registry)
    const dry = await init(layout, "--registry", ACME, "--rtl", "--dry-run")
    const line =
      'setup: app/layout.tsx: <body>\'s children in <DirectionProvider direction="rtl">, from @/components/ui/direction\n'
    expect(dry.text).toContain(line)
    expect(read(layout, "app/layout.tsx")).not.toContain("DirectionProvider")
    const { code, text } = await init(layout, "--registry", ACME, "--rtl")
    expect(code).toBe(0)
    expect(text).toContain(
      "@acme/direction 1.0.0 · react/base\n  + components/ui/direction.tsx\n"
    )
    expect(text).toContain(line)
    expect(text).not.toContain("by hand: dir=")
    expect(text).toContain("npm install @base-ui/react@^1.0.0")
    expect(read(layout, "components/ui/direction.tsx")).toBe(provider)
    expect(read(layout, "app/layout.tsx")).toBe(
      'import "./globals.css"\nimport { htmlStyles } from "@/lib/kit/document"\nimport { DirectionProvider } from "@/components/ui/direction"\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html dir="rtl" sx={htmlStyles} lang="en">\n      <body><DirectionProvider direction="rtl">{children}</DirectionProvider></body>\n    </html>\n  )\n}\n'
    )
    expect(Object.keys(readLockfile(layout).items)).toEqual([
      "@acme/direction",
      "@acme/kit",
    ])
    // Around the app already, saying the other direction: set, in place; --no-rtl sets it back,
    // and the provider stays.
    const around = (direction: string) =>
      `import { DirectionProvider } from "@/components/ui/direction"\n\nexport default ({ children }) => <html><body><DirectionProvider direction="${direction}">{children}</DirectionProvider></body></html>\n`
    const set = next({ ...registry, "app/layout.tsx": around("ltr") })
    expect((await init(set, "--registry", ACME, "--rtl")).text).toContain(
      'setup: app/layout.tsx: <DirectionProvider direction="rtl">\n'
    )
    expect(read(set, "app/layout.tsx")).toContain(
      '<html dir="rtl" sx={htmlStyles}><body><DirectionProvider direction="rtl">{children}'
    )
    const back = next({ ...registry, "app/layout.tsx": around("rtl") })
    const off = await init(back, "--registry", ACME, "--no-rtl")
    expect(off.text).toContain(
      'setup: app/layout.tsx: <DirectionProvider direction="ltr">, which stays around the app\n'
    )
    expect(off.text).not.toContain("@acme/direction")
    expect(read(back, "app/layout.tsx")).toContain(
      '<html sx={htmlStyles}><body><DirectionProvider direction="ltr">{children}'
    )
    // A page a script fills (Vite): installed, and a step by hand that names the element and the
    // file; a project that renders the provider already is told nothing.
    const page = vite(registry)
    const manual = await init(page, "--registry", ACME, "--rtl")
    expect(manual.text).toContain(
      "@acme/direction 1.0.0 · react/base\n  + src/components/ui/direction.tsx\n"
    )
    expect(manual.text).toContain(
      'by hand: dir="rtl" is on <html>: give your components\' library the direction too, which it reads from a provider: wrap the app in <DirectionProvider direction="rtl">, with import { DirectionProvider } from "@/components/ui/direction" (installed at src/components/ui/direction.tsx)\n'
    )
    const rendered = vite({
      ...registry,
      "src/App.tsx":
        'import { DirectionProvider } from "@/components/ui/direction"\n\nexport default function App() {\n  return <DirectionProvider direction="rtl" />\n}\n',
    })
    expect(
      (await init(rendered, "--registry", ACME, "--rtl")).text
    ).not.toContain("by hand: dir=")
    // A page that loads the script a React app is mounted from (Vite's template): the provider
    // goes around what that script renders, and --no-rtl sets it back in place.
    const loads =
      '<!doctype html>\n<html lang="en"><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n'
    const mounted = vite({ ...registry, "index.html": loads })
    const entry = read(mounted, "src/main.tsx")
    const inScript =
      'setup: src/main.tsx: what it renders in <DirectionProvider direction="rtl">, from @/components/ui/direction\n'
    expect(
      (await init(mounted, "--registry", ACME, "--rtl", "--dry-run")).text
    ).toContain(inScript)
    expect(read(mounted, "src/main.tsx")).toBe(entry)
    const on = await init(mounted, "--registry", ACME, "--rtl")
    expect(on.code).toBe(0)
    expect(on.text).toContain(inScript)
    expect(on.text).not.toContain("by hand: dir=")
    const wrapped = read(mounted, "src/main.tsx")
    expect(wrapped).toBe(
      "import '@kirana-style/core/stylesheet.css'\nimport { StrictMode } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport App from './App.tsx'\nimport '@/components/ui/reset.css'\nimport { props } from '@kirana-style/core'\nimport { htmlStyles } from '@/lib/kit/document'\nimport { DirectionProvider } from '@/components/ui/direction'\n\ndocument.documentElement.className = props(htmlStyles).className ?? ''\n\ncreateRoot(document.getElementById('root')!).render(<StrictMode><DirectionProvider direction=\"rtl\"><App /></DirectionProvider></StrictMode>)\n"
    )
    const unmounted = vite({
      ...registry,
      "index.html": loads,
      "src/main.tsx": wrapped,
    })
    const left = await init(unmounted, "--registry", ACME, "--no-rtl")
    expect(left.text).toContain(
      'setup: src/main.tsx: <DirectionProvider direction="ltr">, which stays around the app\n'
    )
    expect(read(unmounted, "src/main.tsx")).toBe(
      wrapped.replace('direction="rtl"', 'direction="ltr"')
    )
    // A registry whose index cannot be read, the design system named, has no provider to install:
    // the step as it was.
    const unread = vite({ "acme/index.json": "{" })
    expect(
      (await init(unread, "--registry", ACME, "--design", "@acme/kit", "--rtl"))
        .text
    ).toContain(
      "wrap the app in the registry's DirectionProvider (kirana-style ui add direction)"
    )
  })

  it("names the design system with --design, and the framework and base with their flags", async () => {
    const cwd = vite({
      "acme/kit.json": JSON.stringify({
        ...kit(),
        frameworks: {
          react: { base: { files: [file("kit/react.ts", "lib", "x\n")] } },
        },
      }),
    })
    const { code, text } = await init(
      cwd,
      "--registry",
      ACME,
      "--design",
      "@acme/kit",
      "--framework",
      "react",
      "--base",
      "base"
    )
    expect(code).toBe(0)
    expect(text).toContain('ui {"framework":"react","base":"base",')
    expect(text).toContain("@acme/kit 1.0.0 · react/base")
    // Without a registry named anywhere, the design system is @kirana's: one in @acme is unknown.
    expect((await init(vite(), "--design", "@acme/kit")).text).toBe(
      "@acme is not a registry this project knows: @kirana (ui.registries in kirana.config)\n"
    )
    // A library folder above the configuration's: its module keeps its ../.
    const above = vite({
      "tsconfig.app.json": `{ "compilerOptions": { "paths": { "@/*": ["../${path.basename(mkdtempSync(path.join(root, "shared-")))}/*"] } } }`,
    })
    await init(above, "--registry", ACME)
    expect(read(above, "kirana.config.ts")).toMatch(
      /import \{ kitConfig \} from "\.\.\/shared-\w+\/lib\/kit\/config\.ts"/
    )
    // A design system without wiring, in an app whose entry quotes with double quotes.
    const plain = vite({
      "src/main.tsx":
        'import { createRoot } from "react-dom/client"\n\ncreateRoot(document.body)\n',
      "acme/bare.json": JSON.stringify({ ...kit(null), name: "bare" }),
    })
    const bare = await init(plain, "--registry", ACME, "--design", "bare")
    expect(bare.text).toContain("@acme/bare 1.0.0")
    expect(bare.text).not.toContain("by hand:")
    const doubled = vite({
      "src/main.tsx":
        'import { createRoot } from "react-dom/client"\n\ncreateRoot(document.body)\n',
    })
    await init(doubled, "--registry", ACME)
    expect(read(doubled, "src/main.tsx")).toContain(
      'props(htmlStyles).className ?? ""'
    )
    expect(
      (await init(vite(), "--registry", ACME, "--design", "../kit")).text
    ).toBe("../kit is not an item: @namespace/name, or a name for @kirana's\n")
  })

  it("writes the registry's default base for the framework to ui.base, unless one is given", async () => {
    const design: Item = {
      ...kit(),
      frameworks: {
        react: {
          base: { files: [file("kit/react.ts", "lib", "base\n")] },
          aria: { files: [file("kit/react.ts", "lib", "aria\n")] },
        },
      },
    }
    const index = JSON.stringify({
      defaultBase: { react: "aria" },
      items: [
        { name: "button", type: "component", version: "1.0.0" },
        {
          name: "kit",
          type: "design-system",
          version: "1.0.0",
          frameworks: { react: ["base", "aria"] },
        },
      ],
    })
    const cwd = vite({ "acme/index.json": index }, design)
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain("@acme/kit 1.0.0 · react/aria\n")
    expect(text).toContain("setup: ui.base aria, @acme's default for react\n")
    expect(read(cwd, "kirana.config.ts")).toContain('"base": "aria",')
    expect(read(cwd, "src/lib/kit/react.ts")).toBe("aria\n")
    // The design system named, read from its own registry's index.
    const named = await init(
      vite({ "acme/index.json": index }, design),
      "--registry",
      ACME,
      "--design",
      "kit"
    )
    expect(named.text).toContain("@acme/kit 1.0.0 · react/aria\n")
    // --base wins, and writes no default.
    const given = await init(
      vite({ "acme/index.json": index }, design),
      "--registry",
      ACME,
      "--base",
      "base"
    )
    expect(given.text).toContain("@acme/kit 1.0.0 · react/base\n")
    expect(given.text).not.toContain("default for")
    // A list of defaults: the first, on a framework whose runtimes nothing tells apart.
    const listed = vite(
      {
        "acme/index.json": index.replace('"aria"', '["base", "aria"]'),
      },
      design
    )
    expect((await init(listed, "--registry", ACME)).text).toContain(
      "setup: ui.base base, @acme's default for react\n"
    )
    expect(read(listed, "kirana.config.ts")).toContain('"base": "base",')
    // An index that names no default for the framework leaves ui.base unset.
    const none = await init(vite(), "--registry", ACME, "--dry-run")
    expect(none.text).toContain('ui {"framework":"react","registries"')
  })

  it("prints what it cannot do safely as steps by hand", async () => {
    // A JSON configuration takes the settings, but cannot import the design system's configuration.
    const json = vite({ "kirana.config.json": '{ "layers": {} }' })
    const fromJson = await init(json, "--registry", ACME)
    expect(fromJson.code).toBe(0)
    expect(fromJson.text).toContain(
      "by hand: kirana.config.json cannot import kitConfig: rename it kirana.config.ts and spread it into defineConfig"
    )
    expect(JSON.parse(read(json, "kirana.config.json")).ui).toEqual({
      framework: "react",
      registries: { "@acme": "acme/{name}.json" },
    })
    const plainConfig = vite({
      "kirana.config.ts": "const config = {}\nexport default config\n",
    })
    expect((await init(plainConfig, "--registry", ACME)).text).toContain(
      'by hand: kirana.config.ts: no defineConfig({ … }) to edit: add ui: {"framework":"react","registries":{"@acme":"acme/{name}.json"}} and ...kitConfig by hand'
    )
    // Nothing to add to a configuration without defineConfig, so nothing to do by hand.
    const settled = vite({
      "kirana.config.ts":
        'const config = { ui: { framework: "react", registries: { "@acme": "acme/{name}.json" } } }\nexport default config\n',
      "acme/kit.json": JSON.stringify(kit({})),
    })
    expect((await init(settled)).text).not.toContain("by hand:")
    // A JSON configuration with nothing to add.
    const jsonSettled = vite({
      "kirana.config.json":
        '{ "ui": { "framework": "react", "registries": { "@acme": "acme/{name}.json" } } }',
      "acme/kit.json": JSON.stringify(kit({})),
    })
    expect((await init(jsonSettled)).text).not.toContain("by hand:")
    const withUi = withCore(
      vite({
        "kirana.config.ts":
          'import { defineConfig } from "@kirana-style/core/config"\n\nexport default defineConfig({ ui: { registries: { "@acme": "acme/{name}.json" } } })\n',
      })
    )
    expect((await init(withUi)).text).toContain(
      'by hand: kirana.config.ts has ui already: set {"framework":"react"} in it'
    )
    // Into the config's own `resolve` (Analog's sets `mainFields` there).
    const resolved = vite({
      "vite.config.ts":
        "import { defineConfig } from 'vite'\n\nexport default defineConfig({ resolve: { alias: {} } })\n",
    })
    expect((await init(resolved, "--registry", ACME)).text).toContain(
      "setup: vite.config.ts: resolve: { tsconfigPaths: true }"
    )
    expect(read(resolved, "vite.config.ts")).toContain(
      "resolve: { tsconfigPaths: true, alias: {} }"
    )
    // A second `resolve` would replace the first.
    const shared = vite({
      "vite.config.ts":
        "export default defineConfig({ plugins: [], resolve })\n",
    })
    expect((await init(shared, "--registry", ACME)).text).toContain(
      "by hand: vite.config.ts: add resolve: { tsconfigPaths: true }"
    )
    const plain = vite({
      "vite.config.ts": "export default { plugins: [] }\n",
    })
    expect((await init(plain, "--registry", ACME)).text).toContain(
      "by hand: vite.config.ts: add resolve: { tsconfigPaths: true }, so Vite reads the aliases"
    )
    // Kirana's own setup cannot edit a Vite configuration without defineConfig.
    const plainVite = vite({ "vite.config.ts": "export default {}\n" })
    expect((await init(plainVite, "--registry", ACME)).text).toMatch(
      /by hand: kirana: adapter: /
    )
    const twoLayouts = next({
      "app/other/layout.tsx": "export default () => <html><body /></html>\n",
    })
    expect((await init(twoLayouts, "--registry", ACME)).text).toContain(
      'by hand: give <html> the design system\'s styles: <html sx={htmlStyles}>, with import { htmlStyles } from "@/lib/kit/document"'
    )
  })

  it("leaves what is set up already, and says what a project without an entry or a tsconfig needs", async () => {
    const cwd = withCore(vite())
    await init(cwd, "--registry", ACME)
    const again = await init(cwd, "--overwrite")
    expect(again.code).toBe(0)
    expect(again.text).toContain("  = src/lib/kit/config.ts")
    expect(again.text).not.toContain("setup:")
    expect(again.text).not.toContain("by hand:")
    // No tsconfig with compiler options, no script that imports Kirana's stylesheet.
    const bare = project({
      "package.json": JSON.stringify({ dependencies: { react: "19" } }),
      "tsconfig.json":
        '{ "references": [{ "path": "./missing.json" }, { "path": "./app" }] }',
      "app/tsconfig.json": "{}",
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    expect(await init(bare, "--registry", ACME)).toMatchObject({
      code: 1,
      text: '@/lib: no compilerOptions.paths entry in tsconfig.json maps it to a directory (for example "@/*": ["./src/*"])\n',
    })
    // Paths without a prefix to follow, or no tsconfig at all: placing the files says what to add.
    for (const tsconfig of [
      {
        "tsconfig.json":
          '{ "compilerOptions": { "paths": { "#x": ["./x"] } } }',
      },
      {},
    ] as Record<string, string>[])
      expect(
        (
          await init(
            project({
              // No framework to read: none is written.
              "package.json": "{}",
              "acme/kit.json": JSON.stringify(kit()),
              "acme/index.json": JSON.stringify(INDEX),
              ...tsconfig,
            }),
            "--registry",
            ACME
          )
        ).code
      ).toBe(1)
    // Kirana's stylesheet as a directive in a stylesheet at the root: the reset beside it, as ./.
    const rootCss = project({
      "package.json": JSON.stringify({ dependencies: { react: "19" } }),
      "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }',
      "styles.css": "@kirana;\n",
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    await init(rootCss, "--registry", ACME)
    expect(read(rootCss, "styles.css")).toBe(
      '@import "./components/ui/reset.css";\n@kirana;\n'
    )
    const noEntry = project({
      "package.json": JSON.stringify({ dependencies: { react: "19" } }),
      "tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      "acme/kit.json": JSON.stringify(kit()),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const { text } = await init(noEntry, "--registry", ACME)
    expect(text).toContain(
      'by hand: import "@/components/ui/reset.css" after Kirana\'s stylesheet'
    )
    expect(text).toContain("by hand: give <html> the design system's styles")
    const noSrc = project({
      "package.json": JSON.stringify({ dependencies: { vue: "3" } }),
      "tsconfig.json": '{ "compilerOptions": {} }',
      "acme/kit.json": JSON.stringify(kit({})),
      "acme/index.json": JSON.stringify(INDEX),
    })
    const vue = await init(noSrc, "--registry", ACME)
    expect(vue.text).toContain('setup: tsconfig.json: paths "@/*": ["./*"]')
    expect(existsSync(path.join(noSrc, "lib/kit/config.ts"))).toBe(true)
  })

  it("writes nothing on a dry run, and nothing over a file the project changed", async () => {
    const dry = vite()
    const result = await init(dry, "--registry", ACME, "--dry-run")
    expect(result.code).toBe(0)
    expect(result.text).toMatch(/dry run: nothing written\n$/)
    expect(result.commands).toEqual([])
    expect(existsSync(path.join(dry, "kirana.config.ts"))).toBe(false)
    const changed = vite({ "src/lib/kit/config.ts": "// mine\n" })
    const refused = await init(changed, "--registry", ACME)
    expect(refused.code).toBe(1)
    expect(refused.text).toContain("  ! src/lib/kit/config.ts")
    expect(existsSync(path.join(changed, "kirana.config.ts"))).toBe(false)
  })

  it("gives the project the file its design system says is its own, and leaves one it has", async () => {
    const brand = "export const brand = {}\n"
    const design = kit()
    design.files!.push({ ...file("brand.ts", "lib", brand), owner: "project" })
    const fresh = vite({}, design)
    const first = await init(fresh, "--registry", ACME)
    expect(first.code).toBe(0)
    expect(first.text).toContain("  + src/lib/brand.ts: yours from now on\n")
    expect(read(fresh, "src/lib/brand.ts")).toBe(brand)
    expect(
      Object.keys(readLockfile(fresh).items["@acme/kit"]!.files)
    ).not.toContain("src/lib/brand.ts")
    // A project that has one keeps it, with no --overwrite to ask for.
    const there = vite({ "src/lib/brand.ts": "// mine\n" }, design)
    const second = await init(there, "--registry", ACME)
    expect(second.code).toBe(0)
    expect(second.text).toContain(
      "  ~ src/lib/brand.ts: yours, left as it is\n"
    )
    expect(read(there, "src/lib/brand.ts")).toBe("// mine\n")
  })

  describe("a design system's scales", () => {
    const tokens = "@/registry/lib/kit/tokens"
    const scaled = (setup: Setup = SETUP, config = "{}"): Item => {
      const item = kit({
        ...setup,
        utilities: {
          scales: {
            fontSize: [
              { module: tokens, export: "text", arbitrary: "textOf" },
              { module: "@kirana-style/preset-scales", export: "fontSize" },
            ],
          },
        },
      })
      item.files = [
        file("kit/config.ts", "lib", `export const kitConfig = ${config}\n`),
        ...item.files!.slice(1),
        file("kit/tokens.ts", "lib", "export const text = {}\n"),
      ]
      return item
    }
    const SCALES = `"fontSize": [
        {
          "module": "@/lib/kit/tokens",
          "export": "text",
          "arbitrary": "textOf"
        },
        {
          "module": "@kirana-style/preset-scales",
          "export": "fontSize"
        }
      ]`
    const WANTED =
      'utilities: {"scales":{"fontSize":[{"module":"@/lib/kit/tokens","export":"text","arbitrary":"textOf"},{"module":"@kirana-style/preset-scales","export":"fontSize"}]}}'

    it("are what the project's utilities read, with the scales preset", async () => {
      const release = await version()
      const cwd = vite({}, scaled())
      const { code, text, commands } = await init(cwd, "--registry", ACME)
      expect(code).toBe(0)
      expect(text).toContain(
        "setup: kirana.config.ts: spreads kitConfig (./src/lib/kit/config.ts)\nsetup: kirana.config.ts: presets: [scales()], from @kirana-style/preset-scales/preset\nsetup: kirana.config.ts: Tailwind's utilities read fontSize from the design system\n"
      )
      const config = read(cwd, "kirana.config.ts")
      expect(config).toContain(
        'import scales from "@kirana-style/preset-scales/preset"\n'
      )
      expect(config).toContain(
        `  },\n  presets: [scales()],\n  utilities: {\n    "scales": {\n      ${SCALES}\n    }\n  },\n})\n`
      )
      expect(config.indexOf("...kitConfig")).toBeLessThan(config.indexOf("ui:"))
      expect(commands[0]).toBe(
        `npm install --save-exact @kirana-style/preset-scales@${release} @kirana-style/core@${release}`
      )
      // Once installed, a second run finds them, and asks for nothing.
      const installed = withCore(cwd)
      symlinkSync(
        path.resolve(import.meta.dirname, "../../preset-scales"),
        path.join(installed, "node_modules/@kirana-style/preset-scales"),
        "dir"
      )
      const again = await init(installed)
      expect(again.code, again.text).toBe(0)
      expect(again.text).not.toMatch(/presets|utilities/)
      expect(read(cwd, "kirana.config.ts")).toBe(config)
    })

    it("leave the presets and the utilities a project has, and the design's own presets", async () => {
      const configured = (entries: string) => ({
        "kirana.config.ts": `import { defineConfig } from "@kirana-style/core/config"\n\nexport default defineConfig({\n  ${entries},\n})\n`,
      })
      const preset = vite(configured("presets: []"), scaled())
      await init(preset, "--registry", ACME)
      expect(read(preset, "kirana.config.ts")).toContain("presets: [],")
      expect(read(preset, "kirana.config.ts")).toContain(SCALES)
      expect(read(preset, "kirana.config.ts")).not.toContain("scales()")

      const own = vite({}, scaled(SETUP, "{ presets: [kit()] }"))
      const { commands } = await init(own, "--registry", ACME)
      expect(read(own, "kirana.config.ts")).toContain(SCALES)
      expect(read(own, "kirana.config.ts")).not.toContain("presets")
      expect(commands.join()).not.toContain("preset-scales")

      const mine = "utilities: { scales: {} }"
      const utilities = vite(configured(mine), scaled())
      const { text } = await init(utilities, "--registry", ACME)
      expect(text).toContain(
        `by hand: kirana.config.ts has utilities already: add ${WANTED.slice("utilities: ".length)} to it\n`
      )
      expect(read(utilities, "kirana.config.ts")).toContain(mine)
    })

    it("are a step by hand in a configuration init cannot edit", async () => {
      const json = vite({ "kirana.config.json": "{}" }, scaled({}))
      expect((await init(json, "--registry", ACME)).text).toContain(
        `by hand: kirana.config.json cannot import the scales preset: rename it kirana.config.ts and add presets: [scales()] (import scales from "@kirana-style/preset-scales/preset") and ${WANTED}\n`
      )
      const opaque = vite(
        { "kirana.config.ts": "const shared = {}\nexport default shared\n" },
        scaled({})
      )
      expect((await init(opaque, "--registry", ACME)).text).toContain(
        ` and presets: [scales()] (import scales from "@kirana-style/preset-scales/preset") and ${WANTED} by hand\n`
      )
    })

    it("are read from the package in a workspace, by its app too", async () => {
      const { app, ui } = turborepo(
        {},
        { "acme/kit.json": JSON.stringify(scaled()) }
      )
      const { code, commands } = await init(
        app,
        "--workspace",
        "packages/ui",
        "--registry",
        ACME
      )
      expect(code).toBe(0)
      expect(read(ui, "kirana.config.ts")).toContain(
        '"module": "@workspace/ui/lib/kit/tokens"'
      )
      expect(read(app, "kirana.config.ts")).toContain(
        '"module": "@workspace/ui/lib/kit/tokens"'
      )
      expect(
        commands.filter((command) =>
          command.includes("@kirana-style/preset-scales@")
        )
      ).toHaveLength(2)
    })

    it("stop init where they name a file the item does not install", async () => {
      const item = scaled()
      item.files = item.files!.slice(0, 3)
      expect((await init(vite({}, item), "--registry", ACME)).text).toBe(
        "kit: setup.utilities names @/registry/lib/kit/tokens, which the item does not install\n"
      )
    })
  })

  it("stops on its options, the settings, a registry without a design system, or a setup it cannot follow", async () => {
    const cwd = vite()
    const fails = async (...argv: string[]) => (await init(cwd, ...argv)).text
    expect(await fails("--yes")).toBe(
      "kirana-style ui init: unknown option --yes\n"
    )
    expect(await fails("--framework", "jquery")).toBe(
      "kirana-style ui init: --framework is one of react, vue, svelte, solid, angular\n"
    )
    expect(await fails("--base", "Base UI")).toBe(
      "kirana-style ui init: --base is a lower-case name, such as base or aria\n"
    )
    expect(await fails("--registry", "acme=x")).toBe(
      "kirana-style ui init: --registry is @namespace=<template holding {name}>, not acme=x\n"
    )
    expect(await fails("button")).toBe(
      "kirana-style ui init takes no item: button\n"
    )
    const none = vite({ "acme/index.json": JSON.stringify({ items: [] }) })
    expect((await init(none, "--registry", ACME)).text).toBe(
      "@acme has no design-system item in its index: name one with --design\n"
    )
    const lost = vite(
      {},
      kit({ config: { module: "@/registry/lib/kit/gone", export: "x" } })
    )
    expect((await init(lost, "--registry", ACME)).text).toBe(
      "kit: setup.config names @/registry/lib/kit/gone, which the item does not install\n"
    )
    writeFileSync(
      path.join(cwd, "kirana.config.json"),
      '{ "ui": { "base": 5 } }'
    )
    const broken = await init(cwd)
    expect(broken.code).toBe(2)
    expect(broken.text).toMatch(/ui\/base must be a string\n$/)
  })

  it("checks what it wrote with Kirana, on a project that has Kirana's core", async () => {
    const cwd = withCore(vite({ ".cache/x.css": "", "dist/y.css": "" }))
    let text = ""
    const code = await main(
      ["init", "--registry", ACME],
      cwd,
      (chunk) => void (text += chunk),
      { run: () => 0, load }
    )
    expect(code).toBe(0)
    expect(text).toMatch(
      /check: kirana-style check on 2 file\(s\)\n0 diagnostic\(s\), 0 error\(s\)\n$/
    )
    // A design system whose own file Kirana rejects.
    const wrong = withCore(
      vite({
        "acme/kit.json": JSON.stringify({
          ...kit(),
          files: [
            ...kit().files!,
            file(
              "kit/wrong.ts",
              "lib",
              'import { css } from "@kirana-style/core"\nexport const a = css({ colour: "red" })\n'
            ),
          ],
        }),
      })
    )
    let rejected = ""
    expect(
      await main(
        ["init", "--registry", ACME],
        wrong,
        (chunk) => void (rejected += chunk),
        { run: () => 0, load }
      )
    ).toBe(1)
    expect(rejected).toContain("unknown-property")
    // A setup naming a stylesheet the item does not install, where Kirana's stylesheet is CSS.
    const lost = next({
      "acme/kit.json": JSON.stringify(
        kit({ stylesheets: ["@/registry/ui/gone.css"] })
      ),
      // Never searched for Kirana's stylesheet: hidden folders and installed packages.
      ".next/a.css": "@kirana;\n",
      "node_modules/x/b.css": "@kirana;\n",
    })
    expect((await init(lost, "--registry", ACME)).text).toBe(
      "kit: setup.stylesheets names @/registry/ui/gone.css, which the item does not install\n"
    )
    // The same where Kirana's stylesheet is listed in a configuration (Nuxt's css).
    const listed = nuxt({
      "acme/kit.json": JSON.stringify(
        kit({ stylesheets: ["@/registry/ui/gone.css"] })
      ),
    })
    expect((await init(listed, "--registry", ACME)).text).toContain(
      "kit: setup.stylesheets names @/registry/ui/gone.css, which the item does not install\n"
    )
  })

  it("keeps what it wrote when a package fails to install, without the lockfile", async () => {
    const cwd = vite()
    let text = ""
    const code = await main(
      ["init", "--registry", ACME],
      cwd,
      (chunk) => void (text += chunk),
      { run: () => 1, load }
    )
    expect(code).toBe(1)
    expect(text).toMatch(
      /failed: the files are written, the lockfile is not\n$/
    )
    expect(existsSync(path.join(cwd, "kirana.config.ts"))).toBe(true)
    expect(existsSync(path.join(cwd, "kirana-style.lock.json"))).toBe(false)
  })
})

/** React Router's example: its tsconfig compiles `app` and the root's scripts, not the root's folders. */
function reactRouter(extra: Record<string, string | undefined> = {}) {
  return project({
    "package.json": JSON.stringify({
      type: "module",
      dependencies: { react: "^19.0.0", "react-router": "^8.0.0" },
      devDependencies: { "@react-router/dev": "^8.0.0", vite: "^8.0.0" },
    }),
    "vite.config.ts":
      'import { reactRouter } from "@react-router/dev/vite"\nimport { defineConfig } from "vite"\n\nexport default defineConfig({\n  plugins: [reactRouter()],\n})\n',
    "tsconfig.json":
      '{\n  "include": ["app", "*.ts", ".react-router/types/**/*"],\n  "compilerOptions": { "noEmit": true }\n}\n',
    "app/root.tsx":
      'import "@kirana-style/core/stylesheet.css"\n\nexport function Layout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n',
    "acme/kit.json": JSON.stringify(kit()),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

/** Nuxt's example: no tsconfig until `nuxt prepare` writes `.nuxt`'s, and the stylesheet in `css`. */
function nuxt(extra: Record<string, string | undefined> = {}, source = "app/") {
  return project({
    "package.json": `${JSON.stringify(
      {
        type: "module",
        scripts: { build: "nuxt generate" },
        dependencies: { nuxt: "^4.5.0", vue: "^3.5.0" },
        devDependencies: { "@kirana-style/vite": "0.4.0" },
      },
      null,
      2
    )}\n`,
    "nuxt.config.ts":
      'import kirana from "@kirana-style/vite"\n\nexport default defineNuxtConfig({\n  css: ["@kirana-style/core/stylesheet.css"],\n  vite: { plugins: [kirana()] },\n})\n',
    [`${source}app.vue`]: "<template><p>Styled by Kirana.</p></template>\n",
    "acme/kit.json": JSON.stringify(kit()),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

/** SvelteKit 3's example: no tsconfig until `svelte-kit sync` writes `$app/tsconfig`. */
function svelteKit(
  extra: Record<string, string | undefined> = {},
  kitVersion = "^3.1.0"
) {
  return project({
    "package.json": `${JSON.stringify(
      {
        type: "module",
        scripts: { build: "vite build" },
        devDependencies: {
          "@sveltejs/kit": kitVersion,
          svelte: "^5.0.0",
          vite: "^8.0.0",
        },
      },
      null,
      "\t"
    )}\n`,
    "vite.config.ts":
      'import { sveltekit } from "@sveltejs/kit/vite"\nimport { defineConfig } from "vite"\n\nexport default defineConfig({\n  plugins: [sveltekit()],\n})\n',
    "src/routes/+layout.svelte":
      '<script lang="ts">\n  import "@kirana-style/core/stylesheet.css"\n</script>\n',
    "acme/kit.json": JSON.stringify(kit()),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

describe("ui init where the tsconfig compiles one folder, or the framework generates it", () => {
  it("maps @/* inside the include of React Router's tsconfig, to app/", async () => {
    const cwd = reactRouter()
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain("  + app/lib/kit/config.ts\n")
    expect(text).toContain(
      'setup: tsconfig.json: paths "@/*": ["./app/*"], inside its include\n'
    )
    expect(text).toContain("setup: app/root.tsx: <html sx={htmlStyles}>\n")
    expect(text).not.toContain("by hand:")
    expect(read(cwd, "tsconfig.json")).toContain(
      '"paths": { "@/*": ["./app/*"] },'
    )
    expect(read(cwd, "kirana.config.ts")).toContain(
      'import { kitConfig } from "./app/lib/kit/config.ts"'
    )
    // An `app` include names that is not there, and a `src` it leaves out: `src` is added to it.
    const left = reactRouter({
      "tsconfig.json":
        '{ "include": ["./app/", "src/*.ts"], "compilerOptions": {} }',
      "app/root.tsx": undefined,
      "src/main.ts": "",
    })
    const added = await init(left, "--registry", ACME)
    expect(added.text).toContain(
      'setup: tsconfig.json: paths "@/*": ["./src/*"]\nsetup: tsconfig.json: include takes src, where ui installs\n'
    )
    expect(read(left, "tsconfig.json")).toContain(
      '"include": ["./app/", "src/*.ts", "src"]'
    )
    // The root's folders, each once; an include with no entry to follow is said, not edited.
    const rootFolders = reactRouter({
      "tsconfig.json": '{ "include": ["*.ts"], "compilerOptions": {} }',
    })
    expect((await init(rootFolders, "--registry", ACME)).text).toContain(
      "setup: tsconfig.json: include takes components, lib, hooks, where ui installs\n"
    )
    const empty = reactRouter({
      "tsconfig.json": '{ "include": [], "compilerOptions": {} }',
    })
    expect((await init(empty, "--registry", ACME)).text).toContain(
      "by hand: tsconfig.json: add components, lib, hooks to its include, so TypeScript, Vite and Kirana compile what ui installs\n"
    )
  })

  it("adds the framework's component files to an include whose patterns take scripts only", async () => {
    // A folder in include takes only scripts, as TypeScript reads it: Vite would resolve no alias
    // in a .vue file there.
    const vue = vite({
      "package.json": JSON.stringify({
        dependencies: { vue: "^3.5.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "tsconfig.json": '{ "compilerOptions": {}, "include": ["src"] }',
    })
    const { text } = await init(vue, "--registry", ACME)
    expect(text).toContain(
      "setup: tsconfig.json: include takes src/**/*.vue, where ui installs\n"
    )
    expect(read(vue, "tsconfig.json")).toContain(
      '"include": ["src", "src/**/*.vue"]'
    )
    // At the root, after the last of several entries.
    const atRoot = project({
      "package.json": JSON.stringify({ dependencies: { vue: "3" } }),
      "tsconfig.json":
        '{ "compilerOptions": {}, "include": ["**/*.ts", "./types/"] }',
      "acme/kit.json": JSON.stringify(kit({})),
      "acme/index.json": JSON.stringify(INDEX),
    })
    expect((await init(atRoot, "--registry", ACME)).text).toContain(
      'setup: tsconfig.json: paths "@/*": ["./*"]\nsetup: tsconfig.json: include takes **/*.vue, where ui installs\n'
    )
    expect(read(atRoot, "tsconfig.json")).toContain(
      '"include": ["**/*.ts", "./types/", "**/*.vue"]'
    )
    // An include that names them already.
    const named = vite({
      "package.json": JSON.stringify({ dependencies: { svelte: "^5.0.0" } }),
      "tsconfig.json":
        '{ "compilerOptions": {}, "include": ["src/**/*.ts", "src/**/*.svelte"] }',
    })
    expect((await init(named, "--registry", ACME)).text).not.toContain(
      "include takes"
    )
  })

  it("gives Nuxt its starter's tsconfig, the script that writes .nuxt's, and its own @/*", async () => {
    const cwd = nuxt()
    const { code, text, commands } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "kirana: config: create kirana.config.ts",
      "kirana: types: create kirana.d.ts",
      "@acme/kit 1.0.0",
      "  + app/lib/kit/config.ts",
      "  + app/lib/kit/document.ts",
      "  + app/components/ui/reset.css",
      "setup: tsconfig.json: Nuxt's, referencing the tsconfigs nuxt prepare writes in .nuxt",
      "setup: package.json: scripts.postinstall nuxt prepare, as the starter has it",
      'setup: kirana.config.ts: ui {"framework":"vue","registries":{"@acme":"acme/{name}.json"}}',
      "setup: kirana.config.ts: spreads kitConfig (./app/lib/kit/config.ts)",
      "setup: nuxt.config.ts: css lists @/components/ui/reset.css",
      "setup: app/app.vue: <Html />, which Nuxt renders <html> from",
      'setup: app/app.vue: <Html :sx="htmlStyles">',
      // At the release of the Vite plugin the project lists.
      "packages: npm install --save-exact @kirana-style/core@0.4.0",
      "packages: npm install --save-exact -D kirana-style@0.4.0 @kirana-style/registry@0.4.0",
      "packages: npm run postinstall",
      "format: the project's package.json lists no formatter (vite-plus, @biomejs/biome, oxfmt, prettier) and no format script: the files stay as they were written",
      "kirana-style.lock.json: 1 item(s) recorded",
      "",
    ])
    // `npm install <package>` runs none of the project's scripts: init runs it after them.
    expect(commands.at(-1)).toBe("npm run postinstall")
    expect(JSON.parse(read(cwd, "tsconfig.json"))).toEqual({
      files: [],
      references: [
        { path: "./.nuxt/tsconfig.app.json" },
        { path: "./.nuxt/tsconfig.server.json" },
        { path: "./.nuxt/tsconfig.shared.json" },
        { path: "./.nuxt/tsconfig.node.json" },
      ],
    })
    expect(JSON.parse(read(cwd, "package.json"))).toMatchObject({
      scripts: { build: "nuxt generate", postinstall: "nuxt prepare" },
    })
    // The configuration runs in Node: the reset beside Kirana's stylesheet in `css`, nothing imported.
    expect(read(cwd, "nuxt.config.ts")).toBe(
      'import kirana from "@kirana-style/vite"\n\nexport default defineNuxtConfig({\n  css: ["@kirana-style/core/stylesheet.css", "@/components/ui/reset.css"],\n  vite: { plugins: [kirana()] },\n})\n'
    )
    expect(existsSync(path.join(cwd, ".nuxt"))).toBe(false)
  })

  it("follows Nuxt's source folder, what .nuxt holds once written, and a postinstall of the project's own", async () => {
    // Nuxt 3's layout, at the root, and the configuration's quotes.
    const flat = nuxt(
      {
        "nuxt.config.ts":
          "export default defineNuxtConfig({ css: ['@kirana-style/core/stylesheet.css'] })\n",
      },
      ""
    )
    const atRoot = await init(flat, "--registry", ACME)
    expect(atRoot.text).toContain("  + lib/kit/config.ts\n")
    expect(read(flat, "nuxt.config.ts")).toContain(
      "css: ['@kirana-style/core/stylesheet.css', '@/components/ui/reset.css']"
    )
    // Generated already, mapping `@/*` elsewhere: that is what counts, and nothing runs again.
    const prepared = nuxt({
      "tsconfig.json": NUXT_REFERENCES,
      ".nuxt/tsconfig.app.json":
        '{ "compilerOptions": { "paths": { "@/*": ["../app/source/*"] } } }',
      "package.json": JSON.stringify({
        scripts: { postinstall: "nuxt prepare && husky" },
        dependencies: { nuxt: "^4.5.0" },
      }),
    })
    const ready = await init(prepared, "--registry", ACME)
    expect(ready.text).toContain("  + app/source/lib/kit/config.ts\n")
    expect(ready.text).not.toContain("tsconfig.json: Nuxt's")
    expect(ready.text).not.toContain("package.json:")
    expect(ready.commands.some((command) => command.includes(" run "))).toBe(
      false
    )
    // A postinstall that does not prepare: said, and not run.
    const other = nuxt({
      "package.json": JSON.stringify({
        scripts: { postinstall: "husky" },
        dependencies: { nuxt: "^4.5.0" },
      }),
    })
    const mine = await init(other, "--registry", ACME)
    expect(mine.text).toContain(
      "by hand: package.json: scripts.postinstall does not run nuxt prepare: add it and run it, for the tsconfig the aliases are in\n"
    )
    expect(mine.commands.some((command) => command.includes(" run "))).toBe(
      false
    )
  })

  it("gives SvelteKit 3 its starter's tsconfig with @/*, the script that syncs, and Vite the paths", async () => {
    const cwd = svelteKit()
    const { code, text, commands } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain("  + src/lib/kit/config.ts\n")
    expect(text).toContain(
      [
        "setup: tsconfig.json: SvelteKit's, extending the $app/tsconfig svelte-kit sync writes",
        'setup: tsconfig.json: paths "@/*": ["./src/*"]',
        "setup: tsconfig.json: include takes src/**/*.svelte, where ui installs",
        "setup: vite.config.ts: resolve: { tsconfigPaths: true }",
        "setup: package.json: scripts.prepare svelte-kit sync || echo '', as the starter has it",
      ].join("\n")
    )
    expect(commands.at(-1)).toBe("npm run prepare")
    expect(JSON.parse(read(cwd, "tsconfig.json"))).toEqual({
      extends: "$app/tsconfig",
      compilerOptions: { paths: { "@/*": ["./src/*"] }, strict: true },
      include: ["src", "vite.config.ts", "src/**/*.svelte"],
    })
    // The project's own indentation, a tab.
    expect(read(cwd, "package.json")).toContain(
      '\n\t"scripts": {\n\t\t"build": "vite build",\n\t\t"prepare": "svelte-kit sync || echo \'\'"\n\t},'
    )
    // Any version without a major is the current one; Deno runs the script as a task; a package.json
    // on one line is written as npm writes one.
    const latest = svelteKit({
      "deno.lock": "{}",
      "package.json": JSON.stringify({
        devDependencies: { "@sveltejs/kit": "latest" },
      }),
    })
    const deno = await init(latest, "--registry", ACME)
    expect(deno.text).toContain("SvelteKit's, extending the $app/tsconfig")
    expect(deno.commands.at(-1)).toBe("deno task prepare")
    expect(read(latest, "package.json")).toBe(
      '{\n  "devDependencies": {\n    "@sveltejs/kit": "latest"\n  },\n  "scripts": {\n    "prepare": "svelte-kit sync || echo \'\'"\n  }\n}\n'
    )
    // SvelteKit 2 generates `.svelte-kit/tsconfig.json`, whose `$lib` a root `paths` would hide.
    const two = await init(svelteKit({}, "^2.20.0"), "--registry", ACME)
    expect(two).toMatchObject({
      code: 1,
      text: '@/lib: no compilerOptions.paths entry in tsconfig.json maps it to a directory (for example "@/*": ["./src/*"])\n',
    })
  })

  it("runs the generator after every install, which can remove what it wrote, and stops when it fails", async () => {
    const cwd = svelteKit()
    await init(cwd, "--registry", ACME)
    // The configuration as Node.js loads it: vitest's own loader would follow the tsconfig's
    // `extends`, which is not there yet.
    const configured = async () => ({
      default: {
        ui: {
          framework: "svelte",
          registries: { "@acme": "acme/{name}.json" },
        },
      },
    })
    // `ui add` installs what the stub left out, then writes `$app/tsconfig`, before its check.
    let text = ""
    const commands: string[] = []
    const add = () =>
      main(
        ["add", "@acme/kit", "--no-check", "--overwrite"],
        cwd,
        (chunk) => void (text += chunk),
        {
          run: (words) => (commands.push(words.join(" ")), 0),
          load: configured,
        }
      )
    expect(await add()).toBe(0)
    expect(commands).toEqual([
      `npm install --save-exact @kirana-style/core@${await version()}`,
      "npm run prepare",
    ])
    expect(text).toContain("packages: npm run prepare\n")
    // Once it is there, nothing runs.
    mkdirSync(path.join(cwd, "node_modules/$app"), { recursive: true })
    writeFileSync(path.join(cwd, "node_modules/$app/tsconfig.json"), "{}")
    commands.length = 0
    expect(await add()).toBe(0)
    expect(commands).toEqual([
      `npm install --save-exact @kirana-style/core@${await version()}`,
    ])
    let failed = ""
    expect(
      await main(
        ["init", "--registry", ACME],
        svelteKit(),
        (chunk) => void (failed += chunk),
        {
          run: (words) => (words.join(" ") === "npm run prepare" ? 1 : 0),
          load,
        }
      )
    ).toBe(1)
    expect(failed).toMatch(
      /npm run prepare failed: the files are written, the lockfile is not\n$/
    )
  })
})

/** SvelteKit's `src/app.html`: static, `<html>`'s attributes and nothing else. */
const APP_HTML =
  '<!doctype html>\n<html lang="en">\n  <head>%sveltekit.head%</head>\n  <body>%sveltekit.body%</body>\n</html>\n'

/** The server hook `init` writes into SvelteKit 3's `src/hooks.server.ts`. */
const HOOK = (specifier: string, handle = "@sveltejs/kit/hooks") =>
  [
    'import { props } from "@kirana-style/core"',
    `import type { Handle } from "${handle}"`,
    "",
    `import { htmlStyles } from "${specifier}"`,
    "",
    "/** `<html>`'s classes from the design system's styles: `src/app.html` is static. */",
    "export const handle: Handle = ({ event, resolve }) =>",
    "  resolve(event, {",
    "    transformPageChunk: ({ html }) =>",
    '      html.replace("<html", `<html class="${props(htmlStyles).className ?? ""}"`),',
    "  })",
    "",
  ].join("\n")

describe("ui init sets the document up on Nuxt and SvelteKit", () => {
  it("adds Nuxt's <Html> to app.vue where no component renders one, with the styles and the attributes", async () => {
    const cwd = nuxt()
    const { code, text } = await init(cwd, "--registry", ACME, "--pointer")
    expect(code).toBe(0)
    expect(text).toContain(
      [
        "setup: nuxt.config.ts: css lists @/components/ui/reset.css",
        "setup: app/app.vue: <Html />, which Nuxt renders <html> from",
        'setup: app/app.vue: <Html :sx="htmlStyles">',
        "setup: app/app.vue: <Html data-pointer>",
      ].join("\n")
    )
    expect(text).not.toContain("by hand")
    // A script for the import, as the template had none.
    expect(read(cwd, "app/app.vue")).toBe(
      '<script setup>\nimport { htmlStyles } from "@/lib/kit/document"\n</script>\n\n<template><Html data-pointer :sx="htmlStyles" /><p>Styled by Kirana.</p></template>\n'
    )
    // Nuxt 3's app.vue at the root, its script and its template's lines as they are.
    const flat = nuxt(
      {
        "app.vue":
          '<script setup lang="ts">\nimport { css } from "@kirana-style/core"\n\nconst a = css({})\n</script>\n\n<template>\n  <p :sx="a">x</p>\n</template>\n',
        "nuxt.config.ts":
          "export default defineNuxtConfig({ css: ['@kirana-style/core/stylesheet.css'] })\n",
      },
      "none/"
    )
    expect((await init(flat, "--registry", ACME)).text).toContain(
      'setup: app.vue: <Html :sx="htmlStyles">\n'
    )
    expect(read(flat, "app.vue")).toBe(
      '<script setup lang="ts">\nimport { css } from "@kirana-style/core"\nimport { htmlStyles } from "@/lib/kit/document"\n\nconst a = css({})\n</script>\n\n<template>\n  <Html :sx="htmlStyles" />\n  <p :sx="a">x</p>\n</template>\n'
    )
  })

  it("sets Nuxt's <Html> up where a component renders it, and says so where there is no app.vue to add it to", async () => {
    const layout =
      '<script setup lang="ts">\n// Renders <Html> for the document.\n</script>\n\n<template>\n  <Html lang="en">\n    <Body><slot /></Body>\n  </Html>\n</template>\n'
    const cwd = nuxt({ "app/layouts/default.vue": layout })
    const { code, text } = await init(cwd, "--registry", ACME, "--rtl")
    expect(code).toBe(0)
    expect(text).toContain(
      'setup: app/layouts/default.vue: <Html :sx="htmlStyles">\n'
    )
    expect(text).toContain('setup: app/layouts/default.vue: <Html dir="rtl">\n')
    expect(text).not.toContain("<Html />")
    expect(read(cwd, "app/layouts/default.vue")).toContain(
      '<script setup lang="ts">\nimport { htmlStyles } from "@/lib/kit/document"\n\n// Renders <Html> for the document.\n</script>\n\n<template>\n  <Html dir="rtl" :sx="htmlStyles" lang="en">'
    )
    expect(read(cwd, "app/app.vue")).toBe(
      "<template><p>Styled by Kirana.</p></template>\n"
    )
    // No app.vue (Nuxt's own, around pages), or one without a template: the two steps by hand.
    for (const app of [undefined, "<script setup>\n</script>\n"]) {
      const bare = nuxt({ "app/app.vue": app })
      const manual = await init(bare, "--registry", ACME, "--pointer")
      expect(manual.text).toContain(
        "by hand: give <html> the design system's styles"
      )
      expect(manual.text).toContain(
        "by hand: set <html>'s attributes: data-pointer\n"
      )
    }
    // Outside Nuxt, a component called Html is no document: index.html is.
    const vue = vite({
      "package.json": JSON.stringify({
        dependencies: { vue: "^3.5.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "src/App.vue": '<template><Html lang="en" /></template>\n',
    })
    expect((await init(vue, "--registry", ACME, "--pointer")).text).toContain(
      "setup: index.html: <html data-pointer>\n"
    )
    expect(read(vue, "src/App.vue")).toBe(
      '<template><Html lang="en" /></template>\n'
    )
  })

  it("imports the reset and the fonts in SvelteKit's +layout.svelte, and writes the hook that sets <html>'s classes", async () => {
    const font: Item = {
      name: "font-inter",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/inter": "^5.2.0" },
      font: {
        family: "'Inter Variable'",
        import: "@fontsource-variable/inter",
      },
    }
    const design = {
      axes: {
        font: {
          attribute: "data-font",
          values: ["inter"],
          items: { inter: "font-inter" },
        },
      },
      presets: { k: [{ axis: "font", values: ["inter"], bits: 1 }] },
    }
    const cwd = svelteKit({
      "src/app.html": APP_HTML,
      "acme/kit.json": JSON.stringify({ ...kit(), design }),
      "acme/font-inter.json": JSON.stringify(font),
    })
    const { code, text } = await init(
      cwd,
      "--registry",
      ACME,
      "--preset",
      "k0",
      "--pointer"
    )
    expect(code).toBe(0)
    expect(text).toContain(
      [
        "setup: src/routes/+layout.svelte: imports @/components/ui/reset.css",
        "setup: src/hooks.server.ts: sets <html>'s classes from htmlStyles",
        "setup: src/routes/+layout.svelte: imports @fontsource-variable/inter",
        'setup: src/app.html: <html data-font="inter" data-pointer>',
      ].join("\n")
    )
    expect(text).not.toContain("by hand")
    expect(read(cwd, "src/routes/+layout.svelte")).toBe(
      '<script lang="ts">\n  import "@kirana-style/core/stylesheet.css"\n  import "@/components/ui/reset.css"\n  import "@fontsource-variable/inter"\n</script>\n'
    )
    expect(read(cwd, "src/hooks.server.ts")).toBe(HOOK("@/lib/kit/document"))
    expect(read(cwd, "src/app.html")).toContain(
      '<html data-pointer data-font="inter" lang="en">'
    )
    // The hook there already: left as it is, and no root document, though it writes `<html `.
    const hooked = svelteKit({
      "src/app.html": APP_HTML,
      "src/hooks.server.ts": HOOK("@/lib/kit/document"),
    })
    const again = await init(hooked, "--registry", ACME, "--pointer")
    expect(again.text).not.toContain("by hand")
    expect(again.text).not.toContain("hooks.server.ts")
    expect(again.text).toContain("setup: src/app.html: <html data-pointer>")
  })

  it("adds to a SvelteKit hook the project has: its handle runs after the one that sets <html>'s classes", async () => {
    const own =
      'import type { Handle } from "@sveltejs/kit/hooks"\n\nexport const handle: Handle = ({ event, resolve }) => resolve(event)\n'
    const line =
      "setup: src/hooks.server.ts: sets <html>'s classes from htmlStyles, in a handle that runs before the project's own (sequence)\n"
    const cwd = svelteKit({
      "src/app.html": APP_HTML,
      "src/hooks.server.ts": own,
    })
    // A dry run says it and writes nothing.
    const dry = await init(cwd, "--registry", ACME, "--dry-run")
    expect(dry.text).toContain(line)
    expect(read(cwd, "src/hooks.server.ts")).toBe(own)
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain(line)
    expect(text).not.toContain("by hand")
    const written = [
      'import type { Handle } from "@sveltejs/kit/hooks"',
      'import { sequence } from "@sveltejs/kit/hooks"',
      'import { props } from "@kirana-style/core"',
      'import { htmlStyles } from "@/lib/kit/document"',
      "",
      "const appHandle: Handle = ({ event, resolve }) => resolve(event)",
      "",
      "/** `<html>`'s classes from the design system's styles: `src/app.html` is static. */",
      "const documentHandle: Handle = ({ event, resolve }) =>",
      "  resolve(event, {",
      "    transformPageChunk: ({ html }) =>",
      '      html.replace("<html", `<html class="${props(htmlStyles).className ?? ""}"`),',
      "  })",
      "",
      "export const handle = sequence(documentHandle, appHandle)",
      "",
    ].join("\n")
    expect(read(cwd, "src/hooks.server.ts")).toBe(written)
    // The hook as written is set up: `init` leaves it as it is.
    const done = svelteKit({
      "src/app.html": APP_HTML,
      "src/hooks.server.ts": written,
    })
    const again = await init(done, "--registry", ACME)
    expect(again.code).toBe(0)
    expect(again.text).not.toContain("hooks.server.ts")
    expect(read(done, "src/hooks.server.ts")).toBe(written)
    // A hook with no handle of its own gets the one a new hook has, a JavaScript one typed by a tag.
    const bare = svelteKit({
      "src/app.html": APP_HTML,
      "src/hooks.server.js": "export const init = async () => {}\n",
    })
    const added = await init(bare, "--registry", ACME)
    expect(added.text).toContain(
      "setup: src/hooks.server.js: sets <html>'s classes from htmlStyles\n"
    )
    expect(added.text).not.toContain("by hand")
    expect(read(bare, "src/hooks.server.js")).toBe(
      [
        'import { props } from "@kirana-style/core"',
        'import { htmlStyles } from "@/lib/kit/document"',
        "",
        "export const init = async () => {}",
        "",
        "/**",
        " * `<html>`'s classes from the design system's styles: `src/app.html` is static.",
        ' * @type {import("@sveltejs/kit/hooks").Handle}',
        " */",
        "export const handle = ({ event, resolve }) =>",
        "  resolve(event, {",
        "    transformPageChunk: ({ html }) =>",
        '      html.replace("<html", `<html class="${props(htmlStyles).className ?? ""}"`),',
        "  })",
        "",
      ].join("\n")
    )
  })

  it("leaves a SvelteKit hook that exports its handle another way to edit by hand, and imports SvelteKit 2's Handle from the kit", async () => {
    const own =
      'const handle = ({ event, resolve }) =>\n  resolve(event, { transformPageChunk: ({ html }) => html.replace("<html", `<html data-own="${1}"`) })\n\nexport { handle }\n'
    const cwd = svelteKit({
      "src/app.html": APP_HTML,
      "src/hooks.server.js": own,
    })
    const { code, text } = await init(cwd, "--registry", ACME, "--pointer")
    expect(code).toBe(0)
    expect(text).toContain(
      'by hand: src/hooks.server.js: give <html> the design system\'s styles in handle\'s transformPageChunk: html.replace("<html", `<html class="${props(htmlStyles).className ?? ""}"`), with import { props } from "@kirana-style/core" and import { htmlStyles } from "@/lib/kit/document"\n'
    )
    expect(text).toContain("setup: src/app.html: <html data-pointer>\n")
    expect(read(cwd, "src/hooks.server.js")).toBe(own)
    expect(existsSync(path.join(cwd, "src/hooks.server.ts"))).toBe(false)
    // SvelteKit 2, its tsconfig mapping the alias.
    const two = svelteKit(
      {
        "tsconfig.json":
          '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      },
      "^2.20.0"
    )
    expect((await init(two, "--registry", ACME)).code).toBe(0)
    expect(read(two, "src/hooks.server.ts")).toBe(
      HOOK("@/lib/kit/document", "@sveltejs/kit")
    )
    // A Svelte component that imports the stylesheet outside SvelteKit sets no classes on the server.
    const svelte = svelteKit({
      "package.json": JSON.stringify({
        dependencies: { svelte: "^5.0.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "tsconfig.json":
        '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    })
    const plain = await init(svelte, "--registry", ACME)
    expect(plain.text).toContain(
      "setup: src/routes/+layout.svelte: imports @/components/ui/reset.css\n"
    )
    expect(plain.text).toContain(
      "by hand: give <html> the design system's styles"
    )
  })

  it("adds the component files to a workspace's tsconfigs, the package's and the app's", async () => {
    const svelte = { svelte: "^5.0.0" }
    const top = project({
      "package.json": JSON.stringify({
        private: true,
        workspaces: ["apps/*", "packages/*"],
      }),
      "apps/web/package.json": JSON.stringify({
        type: "module",
        devDependencies: {
          "@sveltejs/kit": "^3.1.0",
          ...svelte,
          vite: "^8.0.0",
        },
      }),
      "apps/web/vite.config.ts":
        'import { sveltekit } from "@sveltejs/kit/vite"\nimport { defineConfig } from "vite"\n\nexport default defineConfig({\n  plugins: [sveltekit()],\n})\n',
      "apps/web/src/app.html": APP_HTML,
      "apps/web/src/routes/+layout.svelte":
        '<script lang="ts">\n  import "@kirana-style/core/stylesheet.css"\n</script>\n',
      "packages/ui/package.json": JSON.stringify({
        name: "@workspace/ui",
        type: "module",
        dependencies: svelte,
      }),
      "packages/ui/acme/kit.json": JSON.stringify(kit()),
      "packages/ui/acme/index.json": JSON.stringify(INDEX),
    })
    const app = path.join(top, "apps/web")
    const ui = path.join(top, "packages/ui")
    const { code, text } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(code).toBe(0)
    expect(text).toContain(
      "setup: tsconfig.json: include takes src/**/*.svelte, where ui installs\n"
    )
    expect(text).toContain(
      "setup: app: tsconfig.json: include takes src/**/*.svelte, whose components import the package's\n"
    )
    expect(text).toContain(
      "setup: app: src/routes/+layout.svelte: imports @workspace/ui/components/reset.css\n"
    )
    expect(text).toContain(
      "setup: app: src/hooks.server.ts: sets <html>'s classes from htmlStyles\n"
    )
    expect(text).not.toContain("by hand")
    expect(JSON.parse(read(ui, "tsconfig.json")).include).toEqual([
      "src",
      "src/**/*.svelte",
    ])
    expect(JSON.parse(read(app, "tsconfig.json")).include).toEqual([
      "src",
      "vite.config.ts",
      "src/**/*.svelte",
    ])
    expect(read(app, "src/hooks.server.ts")).toBe(
      HOOK("@workspace/ui/lib/kit/document")
    )
    // A Vue app at its folder's root without a tsconfig, which is said, and a package whose
    // include takes its components already.
    const vue = project({
      "package.json": JSON.stringify({
        private: true,
        workspaces: ["apps/*", "packages/*"],
      }),
      "apps/web/package.json": JSON.stringify({
        type: "module",
        dependencies: { vue: "^3.5.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "apps/web/index.html": '<html lang="en"></html>\n',
      "packages/ui/package.json": JSON.stringify({
        name: "@workspace/ui",
        type: "module",
        dependencies: { vue: "^3.5.0" },
      }),
      "packages/ui/tsconfig.json":
        '{ "compilerOptions": {}, "include": ["src/**/*.ts", "src/**/*.vue"] }',
      "packages/ui/acme/kit.json": JSON.stringify(kit()),
      "packages/ui/acme/index.json": JSON.stringify(INDEX),
    })
    const plain = await init(
      path.join(vue, "apps/web"),
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(plain.text).toContain(
      'by hand: app: tsconfig.json: add "@workspace/ui/*": ["../../packages/ui/src/*"] to compilerOptions.paths'
    )
    expect(plain.text).not.toContain("include takes")
  })
})

const NUXT_REFERENCES = JSON.stringify({
  files: [],
  references: [{ path: "./.nuxt/tsconfig.app.json" }],
})

describe("ui init in a workspace (D-129)", () => {
  it("names a stylesheet the package installs from the app's root in Nuxt's css, which resolves no alias", async () => {
    // Vite's files out: the app is Nuxt's.
    const none = Object.fromEntries(
      Object.keys(viteFiles()).map((name) => [name, undefined])
    )
    const { app } = turborepo({
      ...none,
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { nuxt: "^4.5.0", vue: "^3.5.0" },
        devDependencies: { "@kirana-style/vite": "0.4.0" },
      }),
      "nuxt.config.ts":
        'import kirana from "@kirana-style/vite"\n\nexport default defineNuxtConfig({\n  css: ["@kirana-style/core/stylesheet.css"],\n  vite: { plugins: [kirana()] },\n})\n',
      "tsconfig.json": NUXT_REFERENCES,
      "app/app.vue": "<template><p>Styled by Kirana.</p></template>\n",
    })
    const { code, text } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(code).toBe(0)
    expect(text).toContain(
      "setup: app: nuxt.config.ts: css lists ~~/../../packages/ui/src/components/reset.css\n"
    )
    expect(read(app, "nuxt.config.ts")).toContain(
      'css: ["@kirana-style/core/stylesheet.css", "~~/../../packages/ui/src/components/reset.css"]'
    )
  })

  it("installs the design's icon library in the package and in the app, whose pages draw icons too", async () => {
    const { app } = turborepo(
      {},
      {
        "acme/kit.json": JSON.stringify({
          ...kit(),
          design: {
            axes: { style: { attribute: "data-style", values: ["nova"] } },
            iconPackages: { "lucide-react": "^1.0.0" },
          },
        }),
      }
    )
    const { code, text } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(code).toBe(0)
    expect(text).toContain("\npackages: npm install lucide-react@^1.0.0\n")
    expect(text).toContain("\npackages: app: npm install lucide-react@^1.0.0\n")
  })

  it("makes the workspace's package the project with --workspace, the app wired to it (D-129)", async () => {
    const release = await version()
    const { app, ui } = turborepo()
    const { code, text, commands } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(code).toBe(0)
    expect(text.split("\n")).toEqual([
      "workspace: ui installs into ../../packages/ui (@workspace/ui), as ui.workspace names it",
      "kirana: config: create kirana.config.ts",
      "app: kirana: config: create kirana.config.ts",
      "app: kirana: adapter: add @kirana-style/vite to vite.config.ts",
      "app: kirana: stylesheet: import the stylesheet in src/main.tsx",
      "app: kirana: types: create src/kirana.d.ts",
      "@acme/kit 1.0.0",
      "  + src/lib/kit/config.ts",
      "  + src/lib/kit/document.ts",
      "  + src/components/reset.css",
      'setup: tsconfig.json: paths "@workspace/ui/*": ["./src/*"], its JSX as the app\'s',
      'setup: kirana.config.ts: ui {"framework":"react","aliases":{"ui":"@workspace/ui/components","lib":"@workspace/ui/lib","component":"@workspace/ui/components","hook":"@workspace/ui/hooks"},"registries":{"@acme":"acme/{name}.json"}}',
      "setup: kirana.config.ts: spreads kitConfig (./src/lib/kit/config.ts)",
      'setup: app: tsconfig.app.json: paths "@workspace/ui/*": ["../../packages/ui/src/*"]',
      "setup: app: vite.config.ts: resolve: { tsconfigPaths: true }",
      'setup: app: kirana.config.ts: ui {"workspace":"../../packages/ui"}',
      "setup: app: kirana.config.ts: spreads kitConfig (../../packages/ui/src/lib/kit/config.ts)",
      "setup: app: src/main.tsx: imports @workspace/ui/components/reset.css",
      "setup: app: src/main.tsx: sets <html>'s classes from htmlStyles",
      'setup: app: index.html: <meta name="color-scheme" content="light dark" />, the scheme before <html> has its classes',
      `packages: npm install --save-exact @kirana-style/core@${release}`,
      `packages: app: npm install --save-exact @kirana-style/core@${release}`,
      `packages: app: npm install --save-exact -D kirana-style@${release} @kirana-style/vite@${release} @kirana-style/registry@${release}`,
      "format: neither the package's, the app's nor the workspace's package.json lists a formatter (vite-plus, @biomejs/biome, oxfmt, prettier) or a format script: the files stay as they were written",
      "kirana-style.lock.json: 1 item(s) recorded",
      "",
    ])
    // The package's packages in the package, the app's in the app, at one core.
    expect(commands).toEqual([
      `npm install --save-exact @kirana-style/core@${release}`,
      `npm install --save-exact @kirana-style/core@${release}`,
      `npm install --save-exact -D kirana-style@${release} @kirana-style/vite@${release} @kirana-style/registry@${release}`,
    ])
    expect(read(ui, "kirana.config.ts")).toBe(
      [
        'import { defineConfig } from "@kirana-style/core/config"',
        'import { kitConfig } from "./src/lib/kit/config.ts"',
        "",
        "export default defineConfig({",
        "  ...kitConfig,",
        "  ui: {",
        '    "framework": "react",',
        '    "aliases": {',
        '      "ui": "@workspace/ui/components",',
        '      "lib": "@workspace/ui/lib",',
        '      "component": "@workspace/ui/components",',
        '      "hook": "@workspace/ui/hooks"',
        "    },",
        '    "registries": {',
        '      "@acme": "acme/{name}.json"',
        "    }",
        "  },",
        "})",
        "",
      ].join("\n")
    )
    expect(JSON.parse(read(ui, "tsconfig.json"))).toEqual({
      compilerOptions: {
        jsx: "react-jsx",
        paths: { "@workspace/ui/*": ["./src/*"] },
      },
      include: ["src"],
    })
    expect(read(app, "kirana.config.ts")).toBe(
      [
        'import { defineConfig } from "@kirana-style/core/config"',
        'import { kitConfig } from "../../packages/ui/src/lib/kit/config.ts"',
        "",
        "export default defineConfig({",
        "  ...kitConfig,",
        "  ui: {",
        '    "workspace": "../../packages/ui"',
        "  },",
        "})",
        "",
      ].join("\n")
    )
    expect(read(app, "tsconfig.app.json")).toContain(
      '"compilerOptions": {\n    "paths": { "@workspace/ui/*": ["../../packages/ui/src/*"] },'
    )
    const entry = read(app, "src/main.tsx")
    expect(entry).toContain("import '@workspace/ui/components/reset.css'")
    expect(entry).toContain(
      "import { htmlStyles } from '@workspace/ui/lib/kit/document'"
    )
    expect(Object.keys(readLockfile(ui).items)).toEqual(["@acme/kit"])
    expect(existsSync(path.join(app, "kirana-style.lock.json"))).toBe(false)

    // Run again, the app's ui.workspace names the package: nothing new for the app's configuration.
    const again = await init(app, "--registry", ACME, "--dry-run")
    expect(again.code).toBe(0)
    expect(again.text).toContain(
      "workspace: ui installs into ../../packages/ui (@workspace/ui)"
    )
    expect(again.text).not.toContain('app: kirana.config.ts: ui {"workspace"')
    expect(
      (await init(app, "--workspace", "packages/ui", "--dry-run")).code
    ).toBe(0)
  })

  it("installs a preset's fonts' packages in the app, which imports their stylesheets (D-129)", async () => {
    const release = await version()
    const font = (name: string): Item => ({
      name: `font-${name}`,
      type: "font",
      version: "1.0.0",
      dependencies: { [`@fontsource-variable/${name}`]: "^5.2.0" },
      font: {
        family: `'${name} Variable'`,
        import: `@fontsource-variable/${name}`,
      },
    })
    const design = {
      axes: {
        font: {
          attribute: "data-font",
          values: ["inter", "lora"],
          items: { inter: "font-inter", lora: "font-lora" },
        },
        fontHeading: {
          attribute: "data-font-heading",
          values: ["inherit", "lora"],
          items: { lora: "font-lora" },
        },
      },
      presets: {
        k: [
          { axis: "font", values: ["inter", "lora"], bits: 1 },
          { axis: "fontHeading", values: ["inherit", "lora"], bits: 1 },
        ],
      },
    }
    // The app lists Lora already, the package neither: only Inter is missing, and from the app.
    const { app, ui } = turborepo(
      {
        "package.json": JSON.stringify({
          type: "module",
          dependencies: {
            react: "^19.0.0",
            "react-dom": "^19.0.0",
            "@fontsource-variable/lora": "^5.2.0",
          },
          devDependencies: { vite: "^8.0.0", "@vitejs/plugin-react": "^6.0.0" },
        }),
      },
      {
        "acme/kit.json": JSON.stringify({ ...kit(), design }),
        "acme/font-inter.json": JSON.stringify(font("inter")),
        "acme/font-lora.json": JSON.stringify(font("lora")),
      }
    )
    let text = ""
    const ran: [string, string][] = []
    const code = await main(
      [
        "init",
        "--no-check",
        "--workspace",
        "packages/ui",
        "--registry",
        ACME,
        "--preset",
        "k2",
      ],
      app,
      (chunk) => void (text += chunk),
      { run: (words, cwd) => (ran.push([words.join(" "), cwd]), 0), load }
    )
    expect(code).toBe(0)
    expect(text).toContain(
      "setup: app: src/main.tsx: imports @fontsource-variable/inter\n"
    )
    expect(text).toContain(
      "packages: app: npm install @fontsource-variable/inter@^5.2.0\n"
    )
    expect(ran).toEqual([
      [`npm install --save-exact @kirana-style/core@${release}`, ui],
      [`npm install --save-exact @kirana-style/core@${release}`, app],
      [
        `npm install --save-exact -D kirana-style@${release} @kirana-style/vite@${release} @kirana-style/registry@${release}`,
        app,
      ],
      ["npm install @fontsource-variable/inter@^5.2.0", app],
    ])
    const entry = read(app, "src/main.tsx")
    expect(entry).toContain("import '@fontsource-variable/inter'")
    expect(entry).toContain("import '@fontsource-variable/lora'")
    // The items stay the package's, the fonts among them.
    expect(Object.keys(readLockfile(ui).items)).toEqual([
      "@acme/font-inter",
      "@acme/font-lora",
      "@acme/kit",
    ])
  })

  it("maps the package's aliases where each tsconfig has its paths, and makes the package's config a module's (D-129)", async () => {
    // A package with a tsconfig and paths of its own, an app whose tsconfig has paths, and Vite
    // reading them already.
    const { app, ui } = turborepo(
      {
        "tsconfig.json":
          '{ "compilerOptions": { "jsx": "react-jsx", "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }',
        "tsconfig.app.json": undefined,
        "vite.config.ts":
          "import { defineConfig } from 'vite'\n\nexport default defineConfig({ resolve: { tsconfigPaths: true } })\n",
      },
      {
        "package.json": JSON.stringify({ name: "@acme/ui" }),
        "tsconfig.json":
          '{ "compilerOptions": { "strict": true, "paths": {} }, "include": ["."] }',
      }
    )
    const { code, text } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME,
      "--dry-run"
    )
    expect(code).toBe(0)
    expect(text).toContain("kirana: config: create kirana.config.mts\n")
    expect(text).toContain(
      'setup: tsconfig.json: paths "@acme/ui/*": ["./src/*"]\n'
    )
    expect(text).toContain(
      'setup: app: tsconfig.json: paths "@acme/ui/*": ["../../packages/ui/src/*"]\n'
    )
    expect(text).not.toContain("tsconfigPaths")
    expect(existsSync(path.join(ui, "kirana.config.mts"))).toBe(false)

    // A package that maps its aliases already, and an app without a tsconfig, which is told.
    const mapped = turborepo(
      { "tsconfig.json": undefined, "tsconfig.app.json": undefined },
      {
        "package.json": JSON.stringify({
          name: "@workspace/ui",
          dependencies: { "@kirana-style/core": "0.3.2" },
        }),
        "tsconfig.json":
          '{ "compilerOptions": { "paths": { "@workspace/ui/*": ["./lib/*"] } } }',
      }
    )
    const told = await init(
      mapped.app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME,
      "--dry-run"
    )
    expect(told.code).toBe(0)
    expect(told.text).toContain("  + lib/components/reset.css\n")
    // The package lists the core already: nothing to install there.
    expect(told.text).not.toMatch(/^packages: npm/m)
    expect(told.text).not.toContain("setup: tsconfig.json")
    expect(told.text).toContain(
      'by hand: app: tsconfig.json: add "@workspace/ui/*": ["../../packages/ui/src/*"] to compilerOptions.paths, so the app resolves the package\'s files\n'
    )

    // A package with no tsconfig, beside an app with none either: no JSX options to take.
    const bare = turborepo({
      "tsconfig.json": undefined,
      "tsconfig.app.json": undefined,
    })
    const created = await init(
      bare.app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME
    )
    expect(created.code).toBe(0)
    expect(JSON.parse(read(bare.ui, "tsconfig.json"))).toEqual({
      compilerOptions: { paths: { "@workspace/ui/*": ["./src/*"] } },
      include: ["src"],
    })

    // A Solid app whose tsconfig references a folder's: the package takes its JSX import source.
    const solid = turborepo({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "solid-js": "^1.9.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "tsconfig.json": '{ "files": [], "references": [{ "path": "./web" }] }',
      "tsconfig.app.json": undefined,
      "web/tsconfig.json":
        '{ "compilerOptions": { "jsx": "preserve", "jsxImportSource": "solid-js" } }',
    })
    const sourced = await init(
      solid.app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME,
      "--dry-run"
    )
    expect(sourced.code).toBe(0)
    expect(sourced.text).toContain(
      'setup: app: web/tsconfig.json: paths "@workspace/ui/*": ["../../packages/ui/src/*"]\n'
    )

    // A Solid app whose tsconfig extends a base that names its JSX: the package takes the options
    // TypeScript reads, with what the tsconfig extends.
    const based = turborepo({
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "solid-js": "^1.9.0" },
        devDependencies: { vite: "^8.0.0" },
      }),
      "tsconfig.app.json":
        '{ "extends": "./tsconfig.solid", "compilerOptions": { "strict": true }, "include": ["src"] }',
      "tsconfig.solid.json":
        '{ "compilerOptions": { "jsx": "preserve", "jsxImportSource": "solid-js" } }',
    })
    expect(
      (await init(based.app, "--workspace", "packages/ui", "--registry", ACME))
        .code
    ).toBe(0)
    expect(JSON.parse(read(based.ui, "tsconfig.json"))).toEqual({
      compilerOptions: {
        jsx: "preserve",
        jsxImportSource: "solid-js",
        paths: { "@workspace/ui/*": ["./src/*"] },
      },
      include: ["src"],
    })
  })

  it("gives a JavaScript Next.js app in a workspace Next.js's tsconfig with the package's aliases", async () => {
    const { app } = turborepo({
      "package.json": JSON.stringify({
        dependencies: { next: "^16.0.0", react: "19", "react-dom": "19" },
      }),
      "vite.config.ts": undefined,
      "tsconfig.json": undefined,
      "tsconfig.app.json": undefined,
      "tsconfig.node.json": undefined,
      "index.html": undefined,
      "src/main.tsx": undefined,
      "src/App.tsx": undefined,
      "app/layout.jsx":
        'export default function RootLayout({ children }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n',
    })
    const { code, text } = await init(
      app,
      "--workspace",
      "packages/ui",
      "--registry",
      ACME,
      "--dry-run"
    )
    expect(code).toBe(0)
    expect(text).toContain(
      "setup: app: tsconfig.json: Next.js's compiler options, as `next` would write them\n"
    )
    expect(text).toContain(
      'setup: app: tsconfig.json: paths "@workspace/ui/*": ["../../packages/ui/src/*"]\n'
    )
    expect(text).toContain(
      "setup: app: app/layout.jsx: <html sx={htmlStyles}>\n"
    )
  })

  it("keeps what it wrote when the app's packages fail to install (D-129)", async () => {
    const { app, ui } = turborepo()
    let text = ""
    const code = await main(
      ["init", "--workspace", "packages/ui", "--registry", ACME],
      app,
      (chunk) => void (text += chunk),
      { run: (_, cwd) => (cwd === app ? 1 : 0), load }
    )
    expect(code).toBe(1)
    expect(text).toContain(
      "failed: the files are written, the lockfile is not\n"
    )
    expect(existsSync(path.join(ui, "src/lib/kit/config.ts"))).toBe(true)
    expect(existsSync(path.join(ui, "kirana-style.lock.json"))).toBe(false)
  })

  it("stops on a --workspace it cannot take (D-129)", async () => {
    const lone = vite()
    const outside = await init(lone, "--workspace", "packages/ui")
    expect(outside.code).toBe(2)
    expect(outside.text).toContain(
      "--workspace packages/ui needs a workspace: no package.json with workspaces, nor a pnpm-workspace.yaml"
    )
    const { top, app } = turborepo()
    const atTop = await init(top, "--workspace", "packages/ui")
    expect(atTop.code).toBe(2)
    expect(atTop.text).toContain(
      "--workspace runs in the app that imports the package (apps/web), not at the workspace's root"
    )
    const missing = await init(app, "--workspace", "packages/none")
    expect(missing.code).toBe(2)
    expect(missing.text).toContain(
      "packages/none/package.json: a workspace package needs its name"
    )
    expect(
      (await init(app, "--workspace", "packages/ui", "--registry", ACME)).code
    ).toBe(0)
    const other = await init(app, "--workspace", "packages/other")
    expect(other.code).toBe(2)
    expect(other.text).toContain(
      "kirana.config.ts: ui.workspace names packages/ui, not packages/other"
    )
    // pnpm's workspace file marks the root as well.
    const pnpm = turborepo({}, {})
    writeFileSync(path.join(pnpm.top, "package.json"), "{}")
    writeFileSync(
      path.join(pnpm.top, "pnpm-workspace.yaml"),
      "packages:\n  - apps/*\n  - packages/*\n"
    )
    expect(
      (
        await init(
          pnpm.app,
          "--workspace",
          "packages/ui",
          "--registry",
          ACME,
          "--dry-run"
        )
      ).code
    ).toBe(0)
  })

  it("checks what it wrote in the package with the package's configuration (D-129)", async () => {
    const { app, ui } = turborepo()
    withCore(ui)
    let text = ""
    const code = await main(
      ["init", "--workspace", "packages/ui", "--registry", ACME],
      app,
      (chunk) => void (text += chunk),
      { run: () => 0, load }
    )
    expect(text).toContain("check: kirana-style check on 2 file(s)\n")
    expect(text).toContain("0 diagnostic(s), 0 error(s)\n")
    expect(code).toBe(0)
  })
})

/** An Angular CLI app as `examples/angular-cli` has it, its builders Kirana's, with fonts in `@acme`. */
function angularCli(extra: Record<string, string | undefined> = {}) {
  const font: Item = {
    name: "font-inter",
    type: "font",
    version: "1.0.0",
    dependencies: { "@fontsource-variable/inter": "^5.2.0" },
    font: { family: "'Inter Variable'", import: "@fontsource-variable/inter" },
  }
  const design = {
    axes: {
      font: {
        attribute: "data-font",
        values: ["inter"],
        items: { inter: "font-inter" },
      },
    },
    presets: { k: [{ axis: "font", values: ["inter"], bits: 1 }] },
  }
  return project({
    "package.json": JSON.stringify({
      dependencies: {
        "@angular/core": "^22.2.1",
        "@kirana-style/angular": "0.4.1",
      },
      devDependencies: { "@angular/build": "^22.2.1" },
    }),
    "angular.json": ANGULAR_JSON,
    "tsconfig.json":
      '{\n  "compilerOptions": {\n    "strict": true,\n    "module": "preserve"\n  }\n}\n',
    "tsconfig.app.json":
      '{\n  "extends": "./tsconfig.json",\n  "files": ["src/main.ts"]\n}\n',
    "src/index.html": '<!doctype html>\n<html lang="en">\n</html>\n',
    "src/main.ts":
      'import { bootstrapApplication } from "@angular/platform-browser"\n\nimport { App } from "./app/app"\n\nbootstrapApplication(App)\n',
    "src/app/app.ts": "export class App {}\n",
    "acme/kit.json": JSON.stringify({ ...kit(), design }),
    "acme/font-inter.json": JSON.stringify(font),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

const ANGULAR_JSON = `{
  "$schema": "./node_modules/@angular/cli/lib/config/schema.json",
  "version": 1,
  "cli": { "analytics": false },
  "projects": {
    "app": {
      "projectType": "application",
      "sourceRoot": "src",
      "architect": {
        "build": {
          "builder": "@kirana-style/angular:application",
          "options": {
            "browser": "src/main.ts",
            "index": "src/index.html"
          },
          "configurations": {
            "production": { "outputHashing": "all" }
          }
        },
        "serve": { "builder": "@kirana-style/angular:dev-server" }
      }
    }
  }
}
`

describe("ui init on the Angular CLI", () => {
  it("lists the stylesheets and the fonts in angular.json, and sets <html>'s classes in a module the entry imports", async () => {
    const cwd = withCore(angularCli())
    const { code, text } = await init(cwd, "--registry", ACME, "--preset", "k0")
    expect(code).toBe(0)
    const setup = text.split("\n").filter((line) => line.startsWith("setup: "))
    expect(setup.slice(3)).toEqual([
      "setup: tsconfig.json: rewriteRelativeImportExtensions, for kirana.config.mts's import",
      "setup: angular.json: styles list .kirana/kirana.css, src/components/ui/reset.css",
      "setup: src/document.ts: sets <html>'s classes from htmlStyles",
      "setup: src/main.ts: imports ./document",
      'setup: src/index.html: <meta name="color-scheme" content="light dark" />, the scheme before <html> has its classes',
      "setup: angular.json: styles list @fontsource-variable/inter/index.css",
      'setup: src/index.html: <html data-font="inter">',
    ])
    expect(text).not.toContain("by hand: give <html>")
    expect(text).not.toContain("allowImportingTsExtensions")
    // Kirana's stylesheet first, then the reset by its path, then the font's stylesheet; the rest
    // of the file as it was.
    expect(read(cwd, "angular.json")).toBe(
      ANGULAR_JSON.replace(
        '"options": {\n',
        '"options": {\n            "styles": [\n              ".kirana/kirana.css",\n              "src/components/ui/reset.css",\n              "@fontsource-variable/inter/index.css"\n            ],\n'
      )
    )
    // The entry imports no stylesheet and calls no props(): it is not compiled.
    expect(read(cwd, "src/main.ts")).toBe(
      'import "./document"\nimport { bootstrapApplication } from "@angular/platform-browser"\n\nimport { App } from "./app/app"\n\nbootstrapApplication(App)\n'
    )
    expect(read(cwd, "src/document.ts")).toBe(
      [
        'import { props } from "@kirana-style/core"',
        "",
        'import { htmlStyles } from "@/lib/kit/document"',
        "",
        "/** `<html>`'s classes from the design system's styles: Angular's builder compiles no entry. */",
        'document.documentElement.className = props(htmlStyles).className ?? ""',
        "",
      ].join("\n")
    )
    expect(read(cwd, "tsconfig.json")).toContain(
      '"compilerOptions": {\n    "rewriteRelativeImportExtensions": true,\n'
    )
    // Run again: nothing more.
    const files = [
      "angular.json",
      "src/main.ts",
      "src/document.ts",
      "tsconfig.json",
    ]
    const before = files.map((name) => read(cwd, name))
    const again = await init(cwd, "--overwrite", "--preset", "k0")
    expect(again.code).toBe(0)
    expect(again.text).not.toContain("setup: angular.json")
    expect(again.text).not.toContain("setup: src/main.ts")
    expect(again.text).not.toContain("setup: src/document.ts")
    expect(again.text).not.toContain("setup: tsconfig.json")
    expect(again.text).not.toContain("by hand: give <html>")
    expect(files.map((name) => read(cwd, name))).toEqual(before)
  })

  it("adds to the styles an app lists, in the layout it has, and keeps Kirana's where it is", async () => {
    const listing = (styles: string) =>
      angularCli({
        "angular.json": ANGULAR_JSON.replace(
          '"index": "src/index.html"',
          `"index": "src/index.html",\n            "styles": ${styles}`
        ),
      })
    // ng new's src/styles.css, one to a line.
    const ngNew = listing('[\n              "src/styles.css"\n            ]')
    await init(ngNew, "--registry", ACME)
    expect(read(ngNew, "angular.json")).toContain(
      '"styles": [\n              "src/styles.css",\n              ".kirana/kirana.css",\n              "src/components/ui/reset.css"\n            ]\n'
    )
    // On one line, an entry as an object, and Kirana's listed already.
    const inline = listing(
      '[{ "input": "src/theme.css", "bundleName": "theme" }, ".kirana/kirana.css"]'
    )
    await init(inline, "--registry", ACME)
    expect(read(inline, "angular.json")).toContain(
      '"styles": [{"input":"src/theme.css","bundleName":"theme"}, ".kirana/kirana.css", "src/components/ui/reset.css"]\n'
    )
    // Options on one line, or none yet, with a comment and the targets' other name.
    const compact = angularCli({
      "angular.json": `{
  // The workspace.
  "projects": {
    "app": {
      "targets": {
        "build": { "builder": "@angular/build:application", "options": { "browser": "src/main.ts", "aot": true, "assets": [] } }
      }
    }
  }
}
`,
    })
    await init(compact, "--registry", ACME)
    expect(read(compact, "angular.json")).toContain(
      '"options": { "styles": [".kirana/kirana.css", "src/components/ui/reset.css"], "browser": "src/main.ts", "aot": true, "assets": [] }'
    )
    const empty = angularCli({
      "angular.json":
        '{ "projects": { "app": { "architect": { "build": { "builder": "@kirana-style/angular:application", "options": {} } } } } }\n',
    })
    const { text } = await init(empty, "--registry", ACME)
    expect(read(empty, "angular.json")).toContain(
      '"options": {"styles": [".kirana/kirana.css", "src/components/ui/reset.css"]}'
    )
    // No entry to import the module that sets <html>'s classes: said.
    expect(text).toContain(
      'by hand: give <html> the design system\'s styles: document.documentElement.className = props(htmlStyles).className ?? "" in a module the entry imports, with import { props } from "@kirana-style/core" and import { htmlStyles } from "@/lib/kit/document"\n'
    )
    expect(existsSync(path.join(empty, "document.ts"))).toBe(false)
  })

  it("keeps a src/document.ts of the project's own, and imports one that sets the classes", async () => {
    const own = angularCli({ "src/document.ts": "export const title = 1\n" })
    const { text } = await init(own, "--registry", ACME)
    expect(text).toContain("by hand: give <html> the design system's styles")
    expect(read(own, "src/document.ts")).toBe("export const title = 1\n")
    expect(read(own, "src/main.ts")).not.toContain("./document")
    // Written by an earlier run, the entry's import taken out since.
    const set = angularCli({
      "src/document.ts":
        "document.documentElement.className = props(htmlStyles).className\n",
    })
    const again = await init(set, "--registry", ACME)
    expect(again.text).toContain("setup: src/main.ts: imports ./document\n")
    expect(again.text).not.toContain("setup: src/document.ts")
  })

  it("leaves Analog, a workspace of several apps and a design system without stylesheets to the other ways", async () => {
    // Analog's angular.json builds with Vite: its entry is compiled, so it takes what Vite's does.
    const analog = angularCli({
      "angular.json": ANGULAR_JSON.replace(
        "@kirana-style/angular:application",
        "@analogjs/platform:vite"
      ),
      "src/main.ts":
        'import "@kirana-style/core/stylesheet.css"\nimport { bootstrapApplication } from "@angular/platform-browser"\n',
    })
    const viaVite = await init(analog, "--registry", ACME, "--preset", "k0")
    expect(viaVite.text).toContain(
      "setup: src/main.ts: imports @/components/ui/reset.css\n"
    )
    expect(viaVite.text).toContain(
      "setup: src/main.ts: imports @fontsource-variable/inter\n"
    )
    expect(read(analog, "angular.json")).not.toContain('"styles"')
    const two = JSON.parse(ANGULAR_JSON) as {
      projects: Record<string, unknown>
    }
    two.projects.other = two.projects.app
    // A library beside them, which builds nothing.
    two.projects.lib = { projectType: "library" }
    const several = angularCli({ "angular.json": JSON.stringify(two) })
    const { text } = await init(several, "--registry", ACME)
    expect(text).toContain(
      'by hand: import "@/components/ui/reset.css" after Kirana\'s stylesheet\n'
    )
    expect(read(several, "angular.json")).not.toContain('"styles"')
    // Nothing to list, and nothing for <html>: angular.json as it was.
    const bare = angularCli({
      "acme/kit.json": JSON.stringify(kit({ config: SETUP.config })),
    })
    expect((await init(bare, "--registry", ACME)).code).toBe(0)
    expect(read(bare, "angular.json")).toBe(ANGULAR_JSON)
    const lost = angularCli({
      "acme/kit.json": JSON.stringify(
        kit({ stylesheets: ["@/registry/ui/gone.css"] })
      ),
    })
    expect((await init(lost, "--registry", ACME)).text).toBe(
      "kit: setup.stylesheets names @/registry/ui/gone.css, which the item does not install\n"
    )
  })
})

describe("ui init gives a static page the colour scheme its script sets later", () => {
  const META = '<meta name="color-scheme" content="light dark" />'
  /** Vite's starter page, as `npm create vite` writes it. */
  const PAGE =
    '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <link rel="icon" type="image/svg+xml" href="/vite.svg" />\n    <title>app</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n'

  it("puts the scheme after the charset, beside the attributes `ui preset` writes, once", async () => {
    const cwd = vite({ "index.html": PAGE })
    const { code, text } = await init(cwd, "--registry", ACME, "--pointer")
    expect(code).toBe(0)
    expect(text).toContain(
      `setup: index.html: ${META}, the scheme before <html> has its classes\n`
    )
    expect(text).toContain("setup: index.html: <html data-pointer>\n")
    expect(read(cwd, "index.html")).toBe(
      PAGE.replace(
        '<meta charset="UTF-8" />\n',
        `<meta charset="UTF-8" />\n    ${META}\n`
      ).replace("<html", "<html data-pointer")
    )
    // Run again: not doubled.
    const again = await init(cwd, "--overwrite")
    expect(again.text).not.toContain("color-scheme")
    expect(read(cwd, "index.html").match(/color-scheme/g)).toHaveLength(1)
  })

  it("puts it first in <head> without a charset, else after <html>", async () => {
    const head = vite({
      "index.html": '<html lang="en">\n  <head>\n    <title>app</title>\n',
    })
    await init(head, "--registry", ACME)
    expect(read(head, "index.html")).toBe(
      `<html lang="en">\n  <head>\n    ${META}\n    <title>app</title>\n`
    )
    // `vite`'s page has no <head>: the tag opens it.
    const bare = vite()
    await init(bare, "--registry", ACME)
    expect(read(bare, "index.html")).toBe(
      `<!doctype html>\n<html lang="en">${META}<body><div id="root"></div></body></html>\n`
    )
  })

  it("keeps a scheme the page has, and gives one to an entry set up already", async () => {
    // As kirana-ui's dark mode guide writes it, with a script that sets it from the saved mode.
    const own = '<html>\n<head><meta content="dark" name=color-scheme></head>\n'
    const kept = vite({ "index.html": own })
    expect((await init(kept, "--registry", ACME)).text).not.toContain(
      "color-scheme"
    )
    expect(read(kept, "index.html")).toBe(own)
    const entry =
      "import { props } from '@kirana-style/core'\nimport { htmlStyles } from '@/lib/kit/document'\n\ndocument.documentElement.className = props(htmlStyles).className ?? ''\n"
    const set = vite({ "src/main.tsx": entry })
    const { text } = await init(set, "--registry", ACME)
    expect(text).not.toContain("setup: src/main.tsx: sets")
    expect(text).toContain(`setup: index.html: ${META}`)
    expect(
      read(set, "src/main.tsx").match(/props\(htmlStyles\)/g)
    ).toHaveLength(1)
  })

  it("says where no page has a <head> or an <html> to take it", async () => {
    const step = `by hand: put ${META} in your HTML page's <head>: <html> has no colour scheme until a script gives it its classes\n`
    const fragment = vite({ "index.html": '<div id="root"></div>\n' })
    expect((await init(fragment, "--registry", ACME)).text).toContain(step)
    expect(read(fragment, "index.html")).toBe('<div id="root"></div>\n')
    const none = vite()
    rmSync(path.join(none, "index.html"))
    expect((await init(none, "--registry", ACME)).text).toContain(step)
  })

  it("gives the Angular CLI's src/index.html the scheme its document module sets later", async () => {
    const cwd = withCore(angularCli())
    await init(cwd, "--registry", ACME)
    expect(read(cwd, "src/index.html")).toBe(
      `<!doctype html>\n<html lang="en">\n${META}\n</html>\n`
    )
  })
})

describe("ui init on the Angular CLI imports the document first", () => {
  it("imports ./document before the entry's modules, so <html> has its classes when they load", async () => {
    const cwd = withCore(angularCli())
    await init(cwd, "--registry", ACME)
    expect(read(cwd, "src/main.ts")).toBe(
      'import "./document"\nimport { bootstrapApplication } from "@angular/platform-browser"\n\nimport { App } from "./app/app"\n\nbootstrapApplication(App)\n'
    )
    // Run again: not moved, not doubled.
    const again = await init(cwd, "--overwrite")
    expect(again.text).not.toContain("setup: src/main.ts")
    expect(read(cwd, "src/main.ts").match(/\.\/document/g)).toHaveLength(1)
  })

  it("keeps the polyfills and stylesheets that open the entry before it, in the entry's style", async () => {
    const polyfilled = withCore(
      angularCli({
        "src/main.ts": [
          '/// <reference types="@angular/localize" />',
          "",
          "import '@angular/localize/init';",
          "import 'zone.js';",
          "import './styles.css';",
          "import { bootstrapApplication } from '@angular/platform-browser';",
          "import { App } from './app/app';",
          "",
          "bootstrapApplication(App);",
          "",
        ].join("\n"),
      })
    )
    await init(polyfilled, "--registry", ACME)
    expect(read(polyfilled, "src/main.ts")).toBe(
      [
        '/// <reference types="@angular/localize" />',
        "",
        "import '@angular/localize/init';",
        "import 'zone.js';",
        "import './styles.css';",
        "import './document';",
        "import { bootstrapApplication } from '@angular/platform-browser';",
        "import { App } from './app/app';",
        "",
        "bootstrapApplication(App);",
        "",
      ].join("\n")
    )
    // An entry that imports no module by name: after its last import.
    const bare = withCore(
      angularCli({ "src/main.ts": 'import "zone.js"\n\nconsole.log(1)\n' })
    )
    await init(bare, "--registry", ACME)
    expect(read(bare, "src/main.ts")).toBe(
      'import "zone.js"\nimport "./document"\n\nconsole.log(1)\n'
    )
  })

  it("leaves an entry that imports ./document already as it is, wherever it does", async () => {
    const entry =
      'import { bootstrapApplication } from "@angular/platform-browser"\n\nimport { App } from "./app/app"\nimport "./document"\n\nbootstrapApplication(App)\n'
    const cwd = withCore(angularCli({ "src/main.ts": entry }))
    const { text } = await init(cwd, "--registry", ACME)
    expect(text).not.toContain("setup: src/main.ts")
    expect(read(cwd, "src/main.ts")).toBe(entry)
  })
})

/** SolidStart's starter: `<html>` in the server's entry, the stylesheet in `src/app.tsx`. */
function solidStart(extra: Record<string, string | undefined> = {}) {
  return project({
    "package.json": JSON.stringify({
      type: "module",
      dependencies: {
        "@solidjs/start": "^2.0.6",
        "solid-js": "^1.9.0",
        vite: "^8.0.0",
      },
    }),
    "vite.config.ts":
      'import { solidStart } from "@solidjs/start/config"\nimport { defineConfig } from "vite"\n\nexport default defineConfig({\n  plugins: [solidStart()],\n})\n',
    "tsconfig.json":
      '{\n  "compilerOptions": {\n    "jsx": "preserve",\n    "jsxImportSource": "solid-js",\n    "paths": { "~/*": ["./src/*"] }\n  }\n}\n',
    "src/app.tsx":
      'import "@kirana-style/core/stylesheet.css"\nimport { Router } from "@solidjs/router"\n\nexport default function App() {\n  return <Router />\n}\n',
    "src/entry-server.tsx":
      '// @refresh reload\nimport { StartServer, createHandler } from "@solidjs/start/server"\n\nexport default createHandler(() => (\n  <StartServer\n    document={({ assets, children, scripts }) => (\n      <html lang="en">\n        <head>{assets}</head>\n        <body>{children}{scripts}</body>\n      </html>\n    )}\n  />\n))\n',
    "src/entry-client.tsx":
      '// @refresh reload\nimport { mount, StartClient } from "@solidjs/start/client"\n\nmount(() => <StartClient />, document.getElementById("app")!)\n',
    "acme/kit.json": JSON.stringify(kit()),
    "acme/index.json": JSON.stringify(INDEX),
    ...extra,
  })
}

describe("ui init on SolidStart, whose server entry renders <html>", () => {
  it("imports the document's styles where the client builds them", async () => {
    const cwd = solidStart()
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).toContain(
      "setup: src/entry-server.tsx: <html sx={htmlStyles}>\n"
    )
    expect(text).toContain(
      "setup: src/app.tsx: imports ~/lib/kit/document, so the client's stylesheet holds <html>'s styles\n"
    )
    expect(read(cwd, "src/app.tsx")).toBe(
      'import "@kirana-style/core/stylesheet.css"\nimport { Router } from "@solidjs/router"\nimport "~/components/ui/reset.css"\nimport "~/lib/kit/document"\n\nexport default function App() {\n  return <Router />\n}\n'
    )
    expect(read(cwd, "src/entry-server.tsx")).toContain(
      '<html sx={htmlStyles} lang="en">'
    )
    // Run again: the import is there once.
    const again = await init(cwd, "--registry", ACME)
    expect(again.text).not.toContain("src/app.tsx: imports ~/lib/kit/document")
    expect(
      read(cwd, "src/app.tsx").match(/import "~\/lib\/kit\/document"/g)
    ).toHaveLength(1)
  })

  it("leaves a document the stylesheet's own module renders as it was", async () => {
    // React Router's root module renders `<html>` and imports the stylesheet: both builds compile it.
    const cwd = reactRouter()
    const { text } = await init(cwd, "--registry", ACME)
    expect(text).not.toContain("so the client's stylesheet holds")
    expect(read(cwd, "app/root.tsx")).not.toContain(
      'import "@/lib/kit/document"'
    )
  })

  it("adds nothing where <html> takes styles of its own", async () => {
    // The server's `<html>` has another `sx`: init leaves it, and imports nothing.
    const entry =
      'import { StartServer, createHandler } from "@solidjs/start/server"\n\nexport default createHandler(() => <StartServer document={() => <html lang="en" sx={page}><body /></html>} />)\n'
    const cwd = solidStart({ "src/entry-server.tsx": entry })
    const { code, text } = await init(cwd, "--registry", ACME)
    expect(code).toBe(0)
    expect(text).not.toContain("so the client's stylesheet holds")
    expect(read(cwd, "src/app.tsx")).not.toContain('"~/lib/kit/document"')
  })
})

describe("ui init --workspace maps the package where the framework writes its tsconfigs", () => {
  const NUXT_CONFIG =
    'import kirana from "@kirana-style/vite"\n\nexport default defineNuxtConfig({\n  css: ["@kirana-style/core/stylesheet.css"],\n  vite: { plugins: [kirana()] },\n})\n'
  /** What `nuxt prepare` writes into `.nuxt`, before the package is mapped. */
  const PREPARED = JSON.stringify({
    compilerOptions: { paths: { "~/*": ["../app/*"], "@/*": ["../app/*"] } },
  })
  /**
   * A Nuxt app in the workspace, `.nuxt` written by its install; `config` its nuxt.config.ts,
   * `development` more of its development packages.
   */
  function nuxtApp(
    config = NUXT_CONFIG,
    development: Record<string, string> = {}
  ) {
    const none = Object.fromEntries(
      Object.keys(viteFiles()).map((name) => [name, undefined])
    )
    return turborepo({
      ...none,
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { nuxt: "^4.5.0", vue: "^3.5.0" },
        devDependencies: { "@kirana-style/vite": "0.4.0", ...development },
      }),
      "nuxt.config.ts": config,
      "tsconfig.json": NUXT_REFERENCES,
      ".nuxt/tsconfig.app.json": PREPARED,
      "app/app.vue": "<template><p>Styled by Kirana.</p></template>\n",
    }).app
  }
  const run = (app: string) =>
    init(app, "--workspace", "packages/ui", "--registry", ACME)
  /** The install that brings Node's types, which the alias's `node:url` needs. */
  const NODE_TYPES = "npm install -D @types/node"

  it("writes Nuxt's alias, which nuxt prepare puts in .nuxt's tsconfigs, and leaves .nuxt as it is", async () => {
    const app = nuxtApp()
    const { code, text, commands } = await run(app)
    expect(code).toBe(0)
    expect(text).toContain(
      'setup: app: nuxt.config.ts: alias "@workspace/ui": ../../packages/ui/src, which nuxt prepare writes into .nuxt\'s tsconfigs\n'
    )
    // Nuxt type-checks its configuration with no types, and neither Nuxt nor its starter brings
    // Node's: the app gets them for the import of node:url, as any other package.
    expect(text).toContain(`packages: app: ${NODE_TYPES}\n`)
    expect(commands.at(-1)).toBe(NODE_TYPES)
    expect(text).not.toContain(".nuxt/tsconfig.app.json: paths")
    expect(text).not.toContain("by hand")
    const config = read(app, "nuxt.config.ts")
    expect(config).toContain(
      'import kirana from "@kirana-style/vite"\nimport { fileURLToPath } from "node:url"\n'
    )
    expect(config).toContain(
      'export default defineNuxtConfig({\n  alias: { "@workspace/ui": fileURLToPath(new URL("../../packages/ui/src", import.meta.url)) },\n'
    )
    expect(read(app, ".nuxt/tsconfig.app.json")).toBe(PREPARED)
  })

  it("leaves an alias of the package's name as the template wrote it, and joins one Nuxt has", async () => {
    const mapped = NUXT_CONFIG.replace(
      "defineNuxtConfig({\n",
      'defineNuxtConfig({\n  alias: {\n    "@workspace/ui": new URL("../../packages/ui/src", import.meta.url).pathname,\n  },\n'
    )
    const kept = nuxtApp(mapped)
    const left = await run(kept)
    expect(left.text).not.toContain("nuxt.config.ts: alias")
    expect(left.commands).not.toContain(NODE_TYPES)
    expect(read(kept, "nuxt.config.ts")).toContain(
      'new URL("../../packages/ui/src", import.meta.url).pathname'
    )
    expect(read(kept, "nuxt.config.ts")).not.toContain("fileURLToPath")
    const other = nuxtApp(
      `import { fileURLToPath } from "node:url"\n${NUXT_CONFIG.replace(
        "defineNuxtConfig({\n",
        'defineNuxtConfig({\n  alias: { "#shared": "./shared" },\n'
      )}`
    )
    expect((await run(other)).code).toBe(0)
    const joined = read(other, "nuxt.config.ts")
    expect(joined).toContain(
      'alias: { "@workspace/ui": fileURLToPath(new URL("../../packages/ui/src", import.meta.url)), "#shared": "./shared" },'
    )
    expect(joined.match(/import \{ fileURLToPath \}/g)).toHaveLength(1)
  })

  it("brings Node's types only where neither the app nor the workspace's root lists them", async () => {
    // In any field of the app's package.json.
    const listed = nuxtApp(NUXT_CONFIG, { "@types/node": "^24.0.0" })
    const own = await run(listed)
    expect(own.code).toBe(0)
    expect(read(listed, "nuxt.config.ts")).toContain("fileURLToPath(new URL(")
    expect(own.commands).not.toContain(NODE_TYPES)
    // The workspace's root's, which every package of the workspace resolves.
    const rooted = nuxtApp()
    writeFileSync(
      path.join(rooted, "../../package.json"),
      JSON.stringify({
        private: true,
        workspaces: ["apps/*", "packages/*"],
        devDependencies: { "@types/node": "^24.0.0" },
      })
    )
    const hoisted = await run(rooted)
    expect(hoisted.code).toBe(0)
    expect(read(rooted, "nuxt.config.ts")).toContain("fileURLToPath(new URL(")
    expect(hoisted.commands).not.toContain(NODE_TYPES)
  })

  it("says where to write the alias in a configuration it cannot edit, with Node's types", async () => {
    const config =
      "const config = { css: [] }\n\nexport default defineNuxtConfig(config)\n"
    const app = nuxtApp(config)
    const { text, commands } = await run(app)
    const line =
      'by hand: app: nuxt.config.ts: add alias: { "@workspace/ui": fileURLToPath(new URL("../../packages/ui/src", import.meta.url)) }, with import { fileURLToPath } from "node:url", so Nuxt maps the package in the tsconfigs it writes'
    expect(text).toContain(
      `${line}, and @types/node to devDependencies, whose types nuxt typecheck needs for node:url\n`
    )
    // The step is by hand: so is the package it needs.
    expect(commands).not.toContain(NODE_TYPES)
    expect(read(app, ".nuxt/tsconfig.app.json")).toBe(PREPARED)
    // An app that lists them is told the alias alone.
    const typed = nuxtApp(config, { "@types/node": "^24.0.0" })
    expect((await run(typed)).text).toContain(`${line}\n`)
  })

  it("never writes into a tsconfig a framework generates, and says where the mapping goes", async () => {
    // SvelteKit 2: the root tsconfig extends what svelte-kit sync writes, $lib's paths in it.
    const generated = JSON.stringify({
      compilerOptions: {
        paths: { $lib: ["../src/lib"], "$lib/*": ["../src/lib/*"] },
      },
    })
    const { app } = turborepo({
      "tsconfig.json": JSON.stringify({
        extends: "./.svelte-kit/tsconfig.json",
        compilerOptions: { strict: true },
      }),
      ".svelte-kit/tsconfig.json": generated,
    })
    const { text } = await run(app)
    expect(text).toContain(
      'by hand: app: .svelte-kit/tsconfig.json: its framework writes it again, so map "@workspace/ui/*": ["../../packages/ui/src/*"] where the framework reads aliases (SvelteKit: kit.alias in svelte.config.js), not in it\n'
    )
    expect(read(app, ".svelte-kit/tsconfig.json")).toBe(generated)
  })
})
