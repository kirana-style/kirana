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

import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { readLockfile } from "../src/lockfile.ts"
import { documentSources, viteRoot } from "../src/project.ts"
import {
  attributeList,
  decodePreset,
  direction,
  documentOf,
  htmlAt,
  optionAttributes,
  rendersHtml,
  setUi,
  settingsOf,
  withAttributes,
} from "../src/preset.ts"
import type { Design, Item, RegistryFile } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-preset-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (
  where: string,
  content: string,
  type: RegistryFile["type"] = "ui"
): RegistryFile => ({ path: where, type, content, hash: hashOf(content) })

/** Two styles, two colours; a layout `k` of every field the installer reads, and one it ignores. */
const DESIGN: Design = {
  axes: {
    style: { attribute: "data-style", values: ["nova", "vega"] },
    color: { attribute: "data-color", values: ["neutral", "stone"] },
  },
  flatten: "style",
  presets: {
    k: [
      { axis: "style", values: ["nova", "vega"], bits: 2 },
      { axis: "color", values: ["neutral", "stone"], bits: 2 },
      { axis: "base", values: ["base", "aria", "radix"], bits: 2 },
      { axis: "framework", values: ["react", "jquery"], bits: 2 },
      { axis: "iconLibrary", values: ["lucide", "hugeicons"], bits: 1 },
      { axis: "unknown", values: ["x"], bits: 1 },
    ],
  },
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
/** A `k` code from field indexes, as a design system's site writes one. */
function code(
  style: number,
  color: number,
  base = 0,
  framework = 0,
  icons = 0
): string {
  let value = style + color * 4 + base * 16 + framework * 64 + icons * 256
  let digits = ""
  do {
    digits = BASE62[value % 62] + digits
    value = Math.floor(value / 62)
  } while (value > 0)
  return `k${digits}`
}

const KIT: Item = {
  name: "kit",
  type: "design-system",
  version: "1.0.0",
  design: DESIGN,
  files: [file("kit/tokens.ts", "export const tokens = {}\n", "lib")],
}

/** A component flattened for each style and base, its markup per base, an icon in it. */
const build = (style: string, base: string) => [
  file("button.styles.ts", `export const button = "${style} ${base}"\n`),
]
const BUTTON: Item = {
  name: "button",
  type: "component",
  version: "1.0.0",
  registryDependencies: ["kit", "shared"],
  styles: [file("button.styles.ts", 'export const button = "every style"\n')],
  flattened: {
    axis: "style",
    builds: {
      nova: { base: build("nova", "base"), aria: build("nova", "aria") },
      vega: { base: build("vega", "base"), aria: build("vega", "aria") },
    },
  },
  frameworks: {
    react: {
      base: {
        files: [
          file(
            "button.tsx",
            '<IconPlaceholder lucide="CheckIcon" hugeicons="Tick02Icon" />\n'
          ),
        ],
      },
      aria: { files: [file("button-aria.tsx", "aria\n")] },
    },
  },
}
/** Style modules alone, flattened for every base: the project's base decides. */
const SHARED: Item = {
  name: "shared",
  type: "lib",
  version: "1.0.0",
  styles: [file("shared.styles.ts", "every\n")],
  flattened: {
    axis: "style",
    builds: { vega: { base: [file("shared.styles.ts", "vega base\n")] } },
  },
}

/** A project with the kit and the button installed from `@acme`, with these settings. */
async function installed(
  ui: Record<string, unknown> = { base: "base" },
  extra: Record<string, string> = {}
) {
  const cwd = mkdtempSync(path.join(root, "project-"))
  const files: Record<string, string> = {
    "package.json":
      '{ "dependencies": { "react": "19", "lucide-react": "1" } }',
    "tsconfig.json":
      '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    "index.html": '<!doctype html>\n<html lang="en"><body></body></html>\n',
    "kirana.config.json": JSON.stringify({
      ui: { registries: { "@acme": "acme/{name}.json" }, ...ui },
    }),
    "acme/kit.json": JSON.stringify(KIT),
    "acme/button.json": JSON.stringify(BUTTON),
    "acme/shared.json": JSON.stringify(SHARED),
    ...extra,
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
    writeFileSync(path.join(cwd, name), text)
  }
  expect((await run(cwd, "add", "@acme/button", "--no-check")).code).toBe(0)
  return cwd
}

/** `ui <argv…>` in `cwd`: the exit code, the output, and the commands run, alone and with where. */
async function run(cwd: string, ...argv: string[]) {
  let text = ""
  const commands: string[] = []
  const ran: [string, string][] = []
  const exit = await main(argv, cwd, (chunk) => void (text += chunk), {
    run: (words, where, command = words.join(" ")) => (
      commands.push(command),
      ran.push([command, where]),
      0
    ),
  })
  return { code: exit, text, commands, ran }
}

const read = (cwd: string, name: string) =>
  readFileSync(path.join(cwd, name), "utf8")

describe("D-110 a design system's preset codes", () => {
  it("decode with the layout their first letter names, an index past a list reading as its first", () => {
    expect(decodePreset(code(1, 1, 1, 0, 1), DESIGN)).toEqual({
      style: "vega",
      color: "stone",
      base: "aria",
      framework: "react",
      iconLibrary: "hugeicons",
      unknown: "x",
    })
    expect(decodePreset("k3", DESIGN)!.style).toBe("nova")
    expect(decodePreset("b0", DESIGN)).toBeUndefined()
    expect(decodePreset("k", DESIGN)).toBeUndefined()
    expect(decodePreset("k-1", DESIGN)).toBeUndefined()
    expect(decodePreset("", { axes: DESIGN.axes })).toBeUndefined()
    expect(decodePreset("", DESIGN)).toBeUndefined()
  })

  it("give the design's axes, and the framework, base and icon library they name", () => {
    expect(
      settingsOf(decodePreset(code(1, 1, 1, 0, 1), DESIGN)!, DESIGN)
    ).toEqual({
      design: { style: "vega", color: "stone" },
      framework: "react",
      base: "aria",
      iconLibrary: "hugeicons",
    })
    expect(
      settingsOf({ framework: "jquery", iconLibrary: "emoji" }, DESIGN)
    ).toEqual({ design: {} })
  })
})

describe("D-110 the settings and the document a preset writes", () => {
  it("set ui's keys in a configuration module, leaving the rest as written", () => {
    const text = `export default defineConfig({
  ...kitConfig,
  ui: {
    "registries": { "@acme": "acme/{name}.json", "design": "a string, not the key" },
    // a comment, }
    base: 'base', // the base
    note: \`a { template }\`,
  },
})
`
    const set = setUi(text, { base: "aria", design: { style: "vega" } })!
    expect(set).toContain('base: "aria", // the base')
    expect(set).toContain('ui: {\n    design: {\n      "style": "vega"\n    },')
    expect(set).toContain('"design": "a string, not the key"')
    expect(set).toContain("note: `a { template }`")
    expect(
      setUi(
        'ui: { /* first */ framework: "react", other: { a: 1 /* } */ }, /* last */ }',
        {
          framework: "vue",
          other: 2,
        }
      )
    ).toBe('ui: { /* first */ framework: "vue", other: 2, /* last */ }')
    expect(setUi("ui: { a: 1 /* unclosed", { b: 1 })).toContain("b: 1,")
    expect(setUi("ui: { a: 1 } // the end", { a: 2 })).toBe(
      "ui: { a: 2 } // the end"
    )
    expect(setUi('ui: { a: "x \\" y", b: 1 // to the end', { b: 2 })).toBe(
      'ui: { a: "x \\" y", b: 2 // to the end'
    )
    expect(setUi("ui: { // unclosed", { a: 1 })).toContain("a: 1,")
    expect(setUi("ui: { /* unclosed", { a: 1 })).toContain("a: 1,")
    expect(setUi("export default {}", { base: "aria" })).toBeUndefined()
    expect(setUi("ui: { base: 'base'", { base: "aria" })).toBe(
      'ui: { base: "aria"'
    )
  })

  it("set <html>'s attributes, replacing the ones it has", () => {
    expect(
      withAttributes(
        '<html sx={htmlStyles} data-style="nova" lang="en">\n<body />',
        { "data-style": "vega", "data-color": "stone" }
      )
    ).toBe(
      '<html data-color="stone" sx={htmlStyles} data-style="vega" lang="en">\n<body />'
    )
  })

  it("set the project options on <html>, in whatever form the tag has them", () => {
    expect(
      withAttributes("<html lang='en'>", { "data-pointer": "", dir: "rtl" })
    ).toBe("<html dir=\"rtl\" data-pointer lang='en'>")
    // Bare, single-quoted, a JSX expression: replaced in place, never doubled.
    expect(
      withAttributes("<html data-pointer dir='ltr' lang=\"en\">", {
        "data-pointer": "",
        dir: "rtl",
      })
    ).toBe('<html data-pointer dir="rtl" lang="en">')
    expect(
      withAttributes("<html data-pointer={true} dir={dir}>", {
        "data-pointer": undefined,
        dir: undefined,
      })
    ).toBe("<html>")
    // A longer name that starts the same is another attribute; taking off one it lacks changes nothing.
    expect(
      withAttributes('<html dirname="x" />', {
        dir: undefined,
        "data-pointer": "",
      })
    ).toBe('<html data-pointer dirname="x" />')
    expect(
      attributeList({
        "data-style": "vega",
        "data-pointer": "",
        dir: undefined,
      })
    ).toBe('data-style="vega" data-pointer without dir')
    expect(optionAttributes(new Set(["--pointer", "--no-rtl"]))).toEqual({
      "data-pointer": "",
      dir: undefined,
    })
    expect(optionAttributes(new Set())).toEqual({})
    expect(direction("kirana")).toBe(
      'dir="rtl" is on <html>: give Kirana Primitives the direction too, which it reads from a provider: wrap the app in the registry\'s DirectionProvider (kirana-style ui add direction)'
    )
    expect(direction("aria")).toContain("give React Aria the direction")
    expect(direction("ng")).toContain("give NG Primitives the direction")
    // A base this release does not know, or none: the library by no name.
    expect(direction("other")).toContain(
      "give your components' library the direction"
    )
    expect(optionAttributes(new Set(["--rtl", "--no-rtl"]))).toBe(
      "--rtl and --no-rtl contradict each other"
    )
  })

  it("find the document: a layout that renders <html>, else index.html", () => {
    const at = (files: Record<string, string>) => {
      const cwd = mkdtempSync(path.join(root, "document-"))
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
        writeFileSync(path.join(cwd, name), text)
      }
      const found = documentOf(cwd)
      return found && path.relative(cwd, found.file)
    }
    expect(at({ "app/layout.tsx": "<html>", "index.html": "<html>" })).toBe(
      path.join("app", "layout.tsx")
    )
    expect(at({ "index.html": "<html>" })).toBe("index.html")
    // A module that only mentions <html> in its comments renders none.
    expect(
      at({
        "app/layout.tsx": "<html>",
        "lib/kit/document.ts":
          "/** What `<html>` takes. */\n// on <html>\nexport const a = 1",
      })
    ).toBe(path.join("app", "layout.tsx"))
    expect(rendersHtml("// <html> to the end")).toBe(false)
    expect(rendersHtml("/* <html> unclosed")).toBe(false)
    expect(at({ "a.tsx": "<html>", "b.tsx": "<html>" })).toBeUndefined()
    expect(at({})).toBeUndefined()
    // The Angular CLI's page, then SvelteKit's, where the root has no index.html.
    expect(at({ "src/index.html": "<html>", "src/app.html": "<html>" })).toBe(
      path.join("src", "index.html")
    )
    expect(at({ "src/app.html": "<html>" })).toBe(path.join("src", "app.html"))
    expect(at({ "index.html": "<html>", "src/app.html": "<html>" })).toBe(
      "index.html"
    )
    // An Astro layout, among its components; the Blade view Inertia renders every page into.
    expect(
      at({
        "src/layouts/Layout.astro":
          '---\nconst a = 1\n---\n<html lang="en"></html>',
        "src/pages/index.astro": "---\n---\n<Layout />",
        "src/components/Probe.tsx": "export const Probe = () => <p />",
        "node_modules/x/Layout.astro": "<html></html>",
      })
    ).toBe(path.join("src", "layouts", "Layout.astro"))
    expect(
      at({
        "resources/views/app.blade.php": "<html>@inertia</html>",
        "resources/js/app.tsx": "createInertiaApp({})",
      })
    ).toBe(path.join("resources", "views", "app.blade.php"))
  })

  it("find the element, not a mention in a string, a script or a comment", () => {
    // SvelteKit's server hook writes `<html ` in its strings: no document.
    expect(
      rendersHtml(
        'html.replace("<html", `<html class="${c}"`)\nconst a = \'it\\\'s <html >\''
      )
    ).toBe(false)
    expect(rendersHtml("const a = `\n<html >\n`\n<html")).toBe(false)
    // A quote that is not closed on its line ends there; JSX's element after it is found.
    expect(htmlAt("const a = \"don't\n<html lang='en'>")).toBe(17)
    // In a component's markup, past its frontmatter, its scripts and its comments.
    expect(
      rendersHtml(
        '---\nconst a = "<html >"\n---\n<p>Don\'t</p>',
        "Layout.astro"
      )
    ).toBe(false)
    const svelte =
      '<script>\n  const a = "<html >"\n</script>\n<!-- <html> -->\n<html lang="en">'
    expect(htmlAt(svelte, "+layout.svelte")).toBe(svelte.indexOf("<html lang"))
    expect(rendersHtml("<script>\n<html>", "a.svelte")).toBe(false)
    // A script in capitals is a script too.
    expect(rendersHtml("<SCRIPT>\n<html>\n</SCRIPT>", "a.svelte")).toBe(false)
    // `<scripts>` is another tag, and a page may end in the middle of one.
    expect(rendersHtml("<scripts>\n<html>", "a.svelte")).toBe(true)
    expect(rendersHtml("<p />\n<script", "a.svelte")).toBe(false)
    expect(rendersHtml("<!-- <html>", "index.html")).toBe(false)
    expect(rendersHtml("{/* <html> */}<p />", "a.astro")).toBe(false)
    // Nuxt's <Html>, self-closing, in a Vue component of a Nuxt app only.
    expect(
      rendersHtml("<template><Html/></template>", "app.vue", "<Html")
    ).toBe(true)
    expect(rendersHtml("<template><Html/></template>", "app.vue")).toBe(false)
    expect(
      withAttributes(
        '<script setup>\n// <Html> for the document\n</script>\n<template>\n  <Html lang="en" />\n</template>',
        { "data-pointer": "" },
        "app.vue",
        "<Html"
      )
    ).toBe(
      '<script setup>\n// <Html> for the document\n</script>\n<template>\n  <Html data-pointer lang="en" />\n</template>'
    )
    const at = (files: Record<string, string>) => {
      const cwd = mkdtempSync(path.join(root, "document-"))
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
        writeFileSync(path.join(cwd, name), text)
      }
      const found = documentOf(cwd)
      return found && { ...found, file: path.relative(cwd, found.file) }
    }
    const nuxt = '{ "dependencies": { "nuxt": "^4.5.0" } }'
    expect(
      at({
        "package.json": nuxt,
        "app/app.vue": '<template>\n  <Html lang="en" />\n</template>\n',
        "app/components/Probe.vue": "<template><p /></template>\n",
      })
    ).toEqual({ file: path.join("app", "app.vue"), tag: "<Html" })
    expect(
      at({
        "app/app.vue": "<template><Html /></template>\n",
        "index.html": "<html>",
      })
    ).toEqual({ file: "index.html", tag: "<html" })
  })
})

describe("D-110 kirana-style ui add takes the registry's flattening", () => {
  it("for the project's design and base, and the modules as written for a design it did not build", async () => {
    const cwd = await installed({ base: "base", design: { style: "vega" } })
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "vega base"\n'
    )
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe("vega base\n")
    const locked = readLockfile(cwd).items
    expect(locked["@acme/button"]!.design).toBe("style=vega")
    expect(locked["@acme/kit"]!.design).toBeUndefined()
    const unbuilt = await installed({ base: "base", design: { style: "maia" } })
    expect(read(unbuilt, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "every style"\n'
    )
    // A design, but no base for an item without markup: as written.
    const baseless = await installed(
      { framework: "react", design: { style: "vega" } },
      {
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: undefined,
        }),
      }
    )
    expect(read(baseless, "src/components/ui/shared.styles.ts")).toBe("every\n")
  })
})

/**
 * The kit with its tokens built for each colour but one, and no style builds; shared's
 * styles for a colour too.
 */
const KIT_BY_COLOR: Item = {
  ...KIT,
  flattened: {
    axes: {
      color: {
        stone: [file("kit/tokens.ts", "export const stone = {}\n", "lib")],
      },
    },
  },
}
const SHARED_BY_COLOR: Item = {
  ...SHARED,
  flattened: {
    ...SHARED.flattened!,
    axes: { color: { stone: [file("shared.styles.ts", "stone\n")] } },
  },
}

describe("kirana-style ui add flattens every axis the registry built for, or none", () => {
  it("takes each axis's build for the project's value, and the files as written for another", async () => {
    const byColor = {
      "acme/kit.json": JSON.stringify(KIT_BY_COLOR),
      "acme/shared.json": JSON.stringify(SHARED_BY_COLOR),
    }
    const cwd = await installed(
      { base: "base", design: { style: "vega", color: "stone" } },
      byColor
    )
    expect(read(cwd, "src/lib/kit/tokens.ts")).toBe("export const stone = {}\n")
    // The colour's build replaces the style's, which is a build of the same file.
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe("stone\n")
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "vega base"\n'
    )
    const locked = readLockfile(cwd).items
    expect(locked["@acme/kit"]!.design).toBe("color=stone")
    expect(locked["@acme/shared"]!.design).toBe("style=vega, color=stone")
    // A colour the registry did not build, or none: as written.
    const neutral = await run(cwd, "preset", code(1, 0), "--no-check")
    expect(neutral.code).toBe(0)
    expect(read(cwd, "src/lib/kit/tokens.ts")).toBe(
      "export const tokens = {}\n"
    )
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe("vega base\n")
    const styleOnly = await installed(
      { base: "base", design: { style: "vega" } },
      byColor
    )
    expect(read(styleOnly, "src/lib/kit/tokens.ts")).toBe(
      "export const tokens = {}\n"
    )
  })

  it("keeps every design with ui.allDesigns: no build, the files as written", async () => {
    const cwd = await installed(
      {
        base: "base",
        design: { style: "vega", color: "stone" },
        allDesigns: true,
      },
      {
        "acme/kit.json": JSON.stringify(KIT_BY_COLOR),
        "acme/shared.json": JSON.stringify(SHARED_BY_COLOR),
      }
    )
    expect(read(cwd, "src/lib/kit/tokens.ts")).toBe(
      "export const tokens = {}\n"
    )
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "every style"\n'
    )
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe("every\n")
    const locked = readLockfile(cwd).items
    expect(locked["@acme/button"]!.design).toBeUndefined()
    expect(locked["@acme/shared"]!.design).toBeUndefined()
    // A preset then writes the design and the attributes, and keeps every file as it is.
    const preset = await run(cwd, "preset", code(1, 0), "--no-check")
    expect(preset.code).toBe(0)
    expect(preset.text).not.toContain("  + ")
    expect(read(cwd, "index.html")).toContain('data-color="neutral"')
  })
})

/**
 * The kit with a module naming every base and every base's states, which only a project keeping
 * every design reads, and a module built for each base alone.
 */
const KIT_BY_BASE: Item = {
  ...KIT,
  styles: [
    file("kit/kirana.ts", "every base\n", "lib"),
    file("kit/states.ts", "every state\n", "lib"),
  ],
  flattened: {
    bases: { base: [file("kit/kirana.ts", "base\n", "lib")], aria: [] },
  },
}
/** The same, flattened for the style too: an empty build for one base, a file for the other. */
const KIT_BY_STYLE: Item = {
  ...KIT_BY_BASE,
  flattened: {
    axis: "style",
    builds: {
      vega: { base: [], aria: [file("kit/aria.ts", "vega aria\n", "lib")] },
    },
    bases: { base: [file("kit/kirana.ts", "base\n", "lib")] },
  },
}

describe("kirana-style ui add takes an empty build and the files built per base", () => {
  const exists = (cwd: string, name: string) => existsSync(path.join(cwd, name))

  it("installs the base's files in place of the styles when the item flattens for no axis", async () => {
    const kit = { "acme/kit.json": JSON.stringify(KIT_BY_BASE) }
    const cwd = await installed({ base: "base" }, kit)
    expect(read(cwd, "src/lib/kit/kirana.ts")).toBe("base\n")
    expect(exists(cwd, "src/lib/kit/states.ts")).toBe(false)
    expect(read(cwd, "src/lib/kit/tokens.ts")).toBe(
      "export const tokens = {}\n"
    )
    expect(readLockfile(cwd).items["@acme/kit"]!.design).toBe("base=base")
    // An empty list installs nothing in place of the styles.
    const aria = await installed({ base: "aria" }, kit)
    expect(exists(aria, "src/lib/kit/kirana.ts")).toBe(false)
    expect(exists(aria, "src/lib/kit/states.ts")).toBe(false)
    expect(readLockfile(aria).items["@acme/kit"]!.design).toBe("base=aria")
    // No base: the styles as written.
    const baseless = await installed(
      { framework: "react" },
      {
        ...kit,
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: undefined,
        }),
      }
    )
    expect(read(baseless, "src/lib/kit/kirana.ts")).toBe("every base\n")
    expect(read(baseless, "src/lib/kit/states.ts")).toBe("every state\n")
    expect(readLockfile(baseless).items["@acme/kit"]!.design).toBeUndefined()
  })

  it("installs them beside the style's build, which may be empty, and neither for a style it did not build", async () => {
    const kit = { "acme/kit.json": JSON.stringify(KIT_BY_STYLE) }
    const cwd = await installed(
      { base: "base", design: { style: "vega" } },
      kit
    )
    expect(read(cwd, "src/lib/kit/kirana.ts")).toBe("base\n")
    expect(exists(cwd, "src/lib/kit/states.ts")).toBe(false)
    expect(readLockfile(cwd).items["@acme/kit"]!.design).toBe(
      "style=vega, base=base"
    )
    // A build and no list for the base: the build alone.
    const aria = await installed(
      { base: "aria", design: { style: "vega" } },
      kit
    )
    expect(read(aria, "src/lib/kit/aria.ts")).toBe("vega aria\n")
    expect(exists(aria, "src/lib/kit/kirana.ts")).toBe(false)
    expect(readLockfile(aria).items["@acme/kit"]!.design).toBe("style=vega")
    // A style the registry did not build: the styles as written, the base's files with them not.
    const preset = await run(cwd, "preset", code(0, 0), "--no-check")
    expect(preset.code).toBe(0)
    expect(preset.text).toContain("  + src/lib/kit/states.ts\n")
    expect(read(cwd, "src/lib/kit/kirana.ts")).toBe("every base\n")
    expect(readLockfile(cwd).items["@acme/kit"]!.design).toBeUndefined()
  })

  it("installs the styles as written with ui.allDesigns", async () => {
    for (const kit of [KIT_BY_BASE, KIT_BY_STYLE]) {
      const cwd = await installed(
        { base: "base", design: { style: "vega" }, allDesigns: true },
        { "acme/kit.json": JSON.stringify(kit) }
      )
      expect(read(cwd, "src/lib/kit/kirana.ts")).toBe("every base\n")
      expect(read(cwd, "src/lib/kit/states.ts")).toBe("every state\n")
      expect(readLockfile(cwd).items["@acme/kit"]!.design).toBeUndefined()
    }
  })
})

/**
 * Style modules built for each framework's markup on a base as well as for the base: React's
 * parts on `base` read handles of their own.
 */
const SHARED_BY_FRAMEWORK: Item = {
  ...SHARED,
  flattened: {
    axis: "style",
    builds: {
      vega: {
        "react/base": [file("shared.styles.ts", "vega react base\n")],
        base: [file("shared.styles.ts", "vega base\n")],
      },
    },
    bases: {
      "react/base": [file("shared.base.ts", "react base\n")],
      base: [file("shared.base.ts", "base\n")],
    },
  },
}

describe("kirana-style ui add takes the build written for the project's framework on its base", () => {
  const shared = { "acme/shared.json": JSON.stringify(SHARED_BY_FRAMEWORK) }

  it("before the base's own, on React", async () => {
    const cwd = await installed(
      { base: "base", design: { style: "vega" } },
      shared
    )
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe(
      "vega react base\n"
    )
    expect(read(cwd, "src/components/ui/shared.base.ts")).toBe("react base\n")
    expect(readLockfile(cwd).items["@acme/shared"]!.design).toBe(
      "style=vega, base=react/base"
    )
  })

  it("and the base's own on a framework the registry built none for", async () => {
    const cwd = await installed(
      { framework: "vue", base: "base", design: { style: "vega" } },
      {
        ...shared,
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: undefined,
        }),
      }
    )
    expect(read(cwd, "src/components/ui/shared.styles.ts")).toBe("vega base\n")
    expect(read(cwd, "src/components/ui/shared.base.ts")).toBe("base\n")
    expect(readLockfile(cwd).items["@acme/shared"]!.design).toBe(
      "style=vega, base=base"
    )
  })
})

describe("KRN-DX-032 kirana-style ui preset", () => {
  it("stops at an item built for a later Kirana, before it writes, unless --allow-newer", async () => {
    const cwd = await installed()
    expect((await run(cwd, "preset", code(1, 0), "--no-check")).code).toBe(0)
    // Another colour changes no file of the button's: what it is built for is not asked.
    writeFileSync(
      path.join(cwd, "acme/button.json"),
      JSON.stringify({ ...BUTTON, kirana: "99.0.0" })
    )
    const colour = await run(cwd, "preset", code(1, 1), "--no-check")
    expect(colour.code).toBe(0)
    expect(colour.text).not.toContain("built for Kirana")
    const before = read(cwd, "kirana.config.json")
    const stopped = await run(cwd, "preset", code(0, 1))
    expect(stopped.code).toBe(1)
    expect(stopped.text).toMatch(
      /\nbuilt for Kirana 99\.0\.0 or later, and this project has [\d.]+: @acme\/button\nnothing written; --allow-newer writes them all the same\nto update Kirana first: .+\n$/
    )
    expect(stopped.commands).toEqual([])
    expect(read(cwd, "kirana.config.json")).toBe(before)
    const forced = await run(
      cwd,
      "preset",
      code(0, 1),
      "--allow-newer",
      "--no-check"
    )
    expect(forced.code).toBe(0)
    expect(read(cwd, "kirana.config.json")).not.toBe(before)
  })

  it("writes the design, sets <html>'s attributes, and places every item again", async () => {
    const cwd = await installed()
    const vegaAria = code(1, 1, 1, 0, 1)
    const { code: exit, text, commands } = await run(cwd, "preset", vegaAria)
    expect(exit).toBe(0)
    expect(text).toContain(`${vegaAria}: style vega, color stone, base aria\n`)
    expect(text).toContain("@acme/button · style=vega · react/aria\n")
    expect(text).toContain("  + src/components/ui/button.styles.ts\n")
    expect(text).toContain("  + src/components/ui/button-aria.tsx\n")
    expect(text).toContain("  - src/components/ui/button.tsx\n")
    expect(text).toContain(
      'document: index.html: <html> data-style="vega" data-color="stone"\n'
    )
    expect(text).toContain("check: kirana-style check on")
    // No file of the new base draws an icon: the code's library is installed all the same, and the
    // one the last base's button drew from is named.
    expect(commands).toEqual([
      "npm install @hugeicons/core-free-icons @hugeicons/react",
    ])
    expect(text).toContain(
      "unused: lucide-react, which no file imports now: remove with the project's package manager\n"
    )
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "vega aria"\n'
    )
    expect(read(cwd, "index.html")).toContain(
      '<html data-color="stone" data-style="vega" lang="en">'
    )
    const config = JSON.parse(read(cwd, "kirana.config.json"))
    expect(config.ui).toMatchObject({
      base: "aria",
      framework: "react",
      iconLibrary: "hugeicons",
      design: { style: "vega", color: "stone" },
    })
    expect(readLockfile(cwd).items["@acme/button"]).toMatchObject({
      base: "aria",
      design: "style=vega",
    })
    // The same code again changes nothing.
    const again = await run(cwd, "preset", vegaAria, "--no-check")
    expect(again.text).not.toContain("  + ")
  })

  it("installs the font a code's value names, and leaves one no value names for remove", async () => {
    const font = (name: string, files: RegistryFile[] = []): Item => ({
      name: `font-${name}`,
      type: "font",
      version: "1.0.0",
      dependencies: { [`@fontsource/${name}`]: "^5.0.0" },
      font: { family: name, import: `@fontsource/${name}` },
      files,
    })
    const values = ["inter", "lora", "serif", "gone"]
    const fonted: Item = {
      ...KIT,
      design: {
        ...DESIGN,
        axes: {
          ...DESIGN.axes,
          font: {
            attribute: "data-font",
            values,
            items: {
              inter: "font-inter",
              lora: "@acme/font-lora",
              serif: "font-serif",
              gone: "font-gone",
            },
          },
        },
        // style from bit 0, font from bit 1: f0 inter, f2 lora, f4 serif, f6 gone.
        presets: {
          f: [
            { axis: "style", values: ["nova", "vega"], bits: 1 },
            { axis: "font", values, bits: 2 },
          ],
        },
      },
    }
    const cwd = await installed(
      { base: "base" },
      {
        "acme/kit.json": JSON.stringify(fonted),
        "acme/font-inter.json": JSON.stringify(font("inter")),
        "acme/font-lora.json": JSON.stringify(font("lora")),
        "acme/font-serif.json": JSON.stringify(
          font("serif", [
            {
              ...file("serif.css", "@font-face {}\n", "file"),
              target: "src/serif.css",
            },
          ])
        ),
        "src/main.ts": 'import "@kirana-style/core/stylesheet.css"\n',
        "src/serif.css": "/* mine */\n",
      }
    )
    const inter = await run(cwd, "preset", "f0", "--no-check")
    expect(inter.code).toBe(0)
    expect(inter.text).toContain("@acme/font-inter 1.0.0\n")
    expect(inter.text).toContain(
      "font: src/main.ts: imports @fontsource/inter\n"
    )
    expect(inter.commands).toEqual(["npm install @fontsource/inter@^5.0.0"])
    expect(read(cwd, "src/main.ts")).toContain('import "@fontsource/inter"')
    expect(readLockfile(cwd).items["@acme/font-inter"]).toBeDefined()
    const lora = await run(cwd, "preset", "f2", "--no-check")
    expect(lora.text).toContain("@acme/font-lora 1.0.0\n")
    expect(lora.text).toContain(
      "unused: @acme/font-inter, which no value names now: kirana-style ui remove @acme/font-inter\n"
    )
    // The four installed, and the one added.
    expect(lora.text).toContain("kirana-style.lock.json: 5 item(s) recorded\n")
    // A file the project has stops it, unless --overwrite; an item the registry lacks stops it too.
    const serif = await run(cwd, "preset", "f4", "--no-check")
    expect(serif.code).toBe(1)
    expect(serif.text).not.toContain("built for Kirana")
    expect(serif.text).toContain("  ! src/serif.css\n")
    expect(read(cwd, "src/serif.css")).toBe("/* mine */\n")
    // An item the code newly names is asked which Kirana it is built for, as an installed one is.
    const at = path.join(cwd, "acme/font-serif.json")
    const published = readFileSync(at, "utf8")
    writeFileSync(
      at,
      JSON.stringify({ ...JSON.parse(published), kirana: "99.0.0" })
    )
    const newer = await run(cwd, "preset", "f4", "--overwrite")
    expect(newer.code).toBe(1)
    expect(newer.text).toContain(": @acme/font-serif\nnothing written;")
    writeFileSync(at, published)
    const overwritten = await run(cwd, "preset", "f4", "--overwrite")
    expect(overwritten.code).toBe(0)
    expect(read(cwd, "src/serif.css")).toBe("@font-face {}\n")
    const gone = await run(cwd, "preset", "f6", "--no-check")
    expect(gone.code).toBe(1)
    expect(gone.text).toContain("acme/font-gone.json")
    // No script imports Kirana's stylesheet: the import is a step by hand.
    const bare = await installed(
      { base: "base" },
      {
        "acme/kit.json": JSON.stringify(fonted),
        "acme/font-inter.json": JSON.stringify(font("inter")),
      }
    )
    expect((await run(bare, "preset", "f0", "--no-check")).text).toContain(
      `by hand: import "@fontsource/inter" after Kirana's stylesheet\n`
    )
    // One file loads the stylesheet and renders <html>, or mounts the app: it gets every edit.
    const fonts = {
      "acme/kit.json": JSON.stringify(fonted),
      "acme/font-inter.json": JSON.stringify(font("inter")),
    }
    const layout = (stylesheet: string) =>
      `import "${stylesheet}"\n\nexport default function Root({ children }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n`
    const edited = (stylesheet: string) =>
      layout(stylesheet)
        .replace("\n\n", '\nimport "@fontsource/inter"\n\n')
        .replace("<html", '<html data-font="inter" data-style="nova"')
    const routed = await installed(
      { base: "base" },
      {
        ...fonts,
        "app/root.tsx": layout("@kirana-style/core/stylesheet.css"),
      }
    )
    expect((await run(routed, "preset", "f0", "--no-check")).code).toBe(0)
    expect(read(routed, "app/root.tsx")).toBe(
      edited("@kirana-style/core/stylesheet.css")
    )
    const directive = await installed(
      { base: "base" },
      {
        ...fonts,
        "app/globals.css": "@kirana;\n",
        "app/layout.tsx": layout("./globals.css"),
      }
    )
    const next = await run(directive, "preset", "f0", "--no-check")
    expect(next.text).toContain(
      "font: app/layout.tsx: imports @fontsource/inter\n"
    )
    expect(next.text).not.toContain("by hand")
    expect(read(directive, "app/layout.tsx")).toBe(edited("./globals.css"))
    const provider = {
      name: "direction",
      type: "component",
      version: "1.0.0",
    }
    const mounted = await installed(
      { base: "base" },
      {
        ...fonts,
        "acme/direction.json": JSON.stringify({
          ...provider,
          frameworks: {
            react: {
              base: {
                files: [
                  file(
                    "direction.tsx",
                    'export function DirectionProvider(props: { direction?: "ltr" | "rtl" }) {\n  return null\n}\n'
                  ),
                ],
              },
            },
          },
        }),
        "acme/index.json": JSON.stringify({
          items: [{ ...provider, frameworks: { react: ["base"] } }],
        }),
        "index.html":
          '<!doctype html>\n<html lang="en"><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
        "src/main.tsx":
          'import "@kirana-style/core/stylesheet.css"\nimport { createRoot } from "react-dom/client"\nimport App from "./app"\n\ncreateRoot(document.getElementById("root")!).render(<App />)\n',
      }
    )
    expect(
      (await run(mounted, "preset", "f0", "--rtl", "--no-check")).code
    ).toBe(0)
    const entry = read(mounted, "src/main.tsx")
    expect(entry).toContain('import "@fontsource/inter"\n')
    expect(entry).toContain('<DirectionProvider direction="rtl">')
  })

  it("sets the design in the workspace's package, the font, its package and <html> in the app (D-129)", async () => {
    const fonted: Item = {
      ...KIT,
      design: {
        ...DESIGN,
        axes: {
          ...DESIGN.axes,
          font: {
            attribute: "data-font",
            values: ["inter"],
            items: { inter: "font-inter" },
          },
        },
        presets: {
          f: [
            { axis: "style", values: ["nova", "vega"], bits: 1 },
            { axis: "font", values: ["inter"], bits: 1 },
          ],
          k: DESIGN.presets!.k!,
        },
      },
    }
    const inter: Item = {
      name: "font-inter",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource/inter": "^5.0.0" },
      font: { family: "inter", import: "@fontsource/inter" },
    }
    const top = mkdtempSync(path.join(root, "workspace-"))
    const files: Record<string, string> = {
      "package.json": '{ "workspaces": ["apps/*", "packages/*"] }',
      "apps/web/package.json": '{ "dependencies": { "react": "19" } }',
      "apps/web/kirana.config.json":
        '{ "ui": { "workspace": "../../packages/ui" } }',
      "apps/web/index.html":
        '<!doctype html>\n<html lang="en"><body></body></html>\n',
      "apps/web/src/main.ts": 'import "@kirana-style/core/stylesheet.css"\n',
      "packages/ui/package.json":
        '{ "name": "@workspace/ui", "dependencies": { "react": "19", "lucide-react": "1" } }',
      "packages/ui/tsconfig.json":
        '{ "compilerOptions": { "paths": { "@workspace/ui/*": ["./src/*"] } } }',
      "packages/ui/kirana.config.json": JSON.stringify({
        ui: { registries: { "@acme": "acme/{name}.json" }, base: "base" },
      }),
      "packages/ui/acme/kit.json": JSON.stringify(fonted),
      "packages/ui/acme/button.json": JSON.stringify(BUTTON),
      "packages/ui/acme/shared.json": JSON.stringify(SHARED),
      "packages/ui/acme/font-inter.json": JSON.stringify(inter),
    }
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(top, name)), { recursive: true })
      writeFileSync(path.join(top, name), text)
    }
    const app = path.join(top, "apps/web")
    const ui = path.join(top, "packages/ui")
    expect((await run(app, "add", "@acme/button", "--no-check")).code).toBe(0)
    const {
      code: exit,
      text,
      ran,
    } = await run(app, "preset", "f1", "--no-check")
    expect(exit).toBe(0)
    expect(text).toContain("font: src/main.ts: imports @fontsource/inter\n")
    // The font's package in the app, which imports it, not in the package.
    expect(text).toContain(
      "packages: app: npm install @fontsource/inter@^5.0.0\n"
    )
    expect(ran).toEqual([["npm install @fontsource/inter@^5.0.0", app]])
    expect(text).toContain(
      'document: index.html: <html> data-style="vega" data-font="inter"\n'
    )
    expect(read(app, "src/main.ts")).toContain('import "@fontsource/inter"')
    expect(read(app, "index.html")).toContain('data-style="vega"')
    expect(JSON.parse(read(ui, "kirana.config.json")).ui.design).toEqual({
      style: "vega",
      font: "inter",
    })
    expect(read(app, "kirana.config.json")).not.toContain("design")
    expect(readLockfile(ui).items["@acme/font-inter"]).toBeDefined()
    // An icon library is both's: the package's components draw from it, and the app's pages.
    const icons = await run(app, "preset", code(1, 0, 0, 0, 1), "--no-check")
    const hugeicons = "npm install @hugeicons/core-free-icons @hugeicons/react"
    expect(icons.text).toContain(
      `packages: ${hugeicons}\npackages: app: ${hugeicons}\n`
    )
    expect(icons.ran).toEqual([
      [hugeicons, ui],
      [hugeicons, app],
    ])
    expect(icons.text).toContain("unused: lucide-react, which no file imports")
  })

  it("redraws icons with the library a code names, adding its packages", async () => {
    const cwd = await installed()
    const { commands } = await run(
      cwd,
      "preset",
      code(0, 0, 0, 0, 1),
      "--no-check"
    )
    expect(commands).toEqual([
      "npm install @hugeicons/core-free-icons @hugeicons/react",
    ])
    expect(read(cwd, "src/components/ui/button.tsx")).toContain(
      "<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />"
    )
  })

  const huge = code(0, 0, 0, 0, 1)
  const KIT_RANGES: Item = {
    ...KIT,
    design: {
      ...DESIGN,
      iconPackages: {
        "lucide-react": "^1.0.0",
        "@hugeicons/react": "^1.1.11",
        "@hugeicons/core-free-icons": "^4.5.1",
      },
    },
  }

  it("installs the code's icon library at the design system's ranges, and names the last one only where no file imports it", async () => {
    const own = "src/app.tsx"
    const cwd = await installed(undefined, {
      "acme/kit.json": JSON.stringify(KIT_RANGES),
      [own]: 'import { XIcon } from "lucide-react"\n',
    })
    const changed = await run(cwd, "preset", huge, "--no-check")
    expect(changed.commands).toEqual([
      "npm install @hugeicons/core-free-icons@^4.5.1 @hugeicons/react@^1.1.11",
    ])
    // The project draws an icon of its own from it.
    expect(changed.text).not.toContain("unused:")
    const same = await run(cwd, "preset", huge, "--dry-run")
    expect(same.text).not.toContain("unused:")
    // Nor where a file it writes imports it by name.
    const direct = await installed(undefined, {
      "acme/button.json": JSON.stringify({
        ...BUTTON,
        frameworks: {
          react: {
            ...BUTTON.frameworks!.react,
            aria: {
              files: [
                file(
                  "button-aria.tsx",
                  'import { XIcon } from "lucide-react"\n'
                ),
              ],
            },
          },
        },
      }),
    })
    const named = await run(direct, "preset", code(0, 0, 1, 0, 1), "--no-check")
    expect(named.text).toContain("  + src/components/ui/button-aria.tsx\n")
    expect(named.text).not.toContain("unused:")
    // Back again: neither of Hugeicons' packages is listed, so there is none to remove.
    const back = await run(cwd, "preset", code(0, 0), "--no-check")
    expect(back.commands).toEqual([])
    expect(back.text).not.toContain("unused:")
    // Listed, both are named.
    writeFileSync(
      path.join(cwd, "package.json"),
      '{ "dependencies": { "react": "19", "lucide-react": "1", "@hugeicons/react": "1", "@hugeicons/core-free-icons": "4" } }'
    )
    await run(cwd, "preset", huge, "--no-check")
    expect((await run(cwd, "preset", code(0, 0), "--no-check")).text).toContain(
      "unused: @hugeicons/core-free-icons, @hugeicons/react, which no file imports now: remove with the project's package manager\n"
    )
  })

  it("installs no icon library for a code that names none, one drawn inline, or no known framework", async () => {
    const solid = await installed(
      { framework: "solid", base: "base" },
      {
        "package.json":
          '{ "dependencies": { "solid-js": "1", "lucide-solid": "1" } }',
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: undefined,
        }),
        "acme/kit.json": JSON.stringify({
          ...KIT,
          design: {
            ...DESIGN,
            presets: {
              s: [
                { axis: "style", values: ["nova", "vega"], bits: 1 },
                {
                  axis: "iconLibrary",
                  values: ["lucide", "hugeicons"],
                  bits: 1,
                },
              ],
              n: [{ axis: "style", values: ["nova", "vega"], bits: 1 }],
            },
          },
        }),
      }
    )
    const none = await run(solid, "preset", "n1", "--no-check")
    expect(none.code).toBe(0)
    expect(none.commands).toEqual([])
    expect(none.text).not.toContain("unused:")
    // Hugeicons has no package for Solid: its icons are inline.
    const inline = await run(solid, "preset", "s2", "--no-check")
    expect(inline.commands).toEqual([])
    expect(inline.text).toContain("unused: lucide-solid, which no file imports")
    const unknown = await installed(
      { base: "base" },
      {
        "package.json": "{}",
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: undefined,
        }),
        "acme/kit.json": JSON.stringify({
          ...KIT,
          design: {
            ...DESIGN,
            presets: {
              i: [
                {
                  axis: "iconLibrary",
                  values: ["lucide", "hugeicons"],
                  bits: 1,
                },
              ],
            },
          },
        }),
      }
    )
    const plain = await run(unknown, "preset", "i1", "--no-check")
    expect(plain.code).toBe(0)
    expect(plain.commands).toEqual([])
  })

  it("stops at a file the project changed, writes nothing on a dry run, and sets a TypeScript configuration", async () => {
    const cwd = await installed()
    rmSync(path.join(cwd, "kirana.config.json"))
    writeFileSync(
      path.join(cwd, "kirana.config.mjs"),
      'export default { ui: { base: "base", registries: { "@acme": "acme/{name}.json" } } }\n'
    )
    writeFileSync(
      path.join(cwd, "src/components/ui/button.styles.ts"),
      "mine\n"
    )
    const vega = code(1, 0)
    let text = ""
    const exit = await main(
      ["preset", vega],
      cwd,
      (chunk) => void (text += chunk),
      {
        run: () => 0,
        load: (url) => import(url),
      }
    )
    expect(exit).toBe(1)
    expect(text).toContain(
      "  ! src/components/ui/button.styles.ts: you and the registry both changed it\n"
    )
    expect(text).toMatch(
      /1 file\(s\) you changed would change: nothing written; --overwrite replaces them\n$/
    )
    const dry = await main(
      ["preset", vega, "--overwrite", "--dry-run"],
      cwd,
      () => {},
      { run: () => 0, load: (url) => import(url) }
    )
    expect(dry).toBe(0)
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe("mine\n")
    expect(
      await main(["preset", vega, "--overwrite", "--no-check"], cwd, () => {}, {
        run: () => 0,
        load: (url) => import(url),
      })
    ).toBe(0)
    expect(read(cwd, "kirana.config.mjs")).toContain(
      'design: {\n      "style": "vega",'
    )
  })

  it("keeps the framework the project has, and a layout without a base or framework sets neither", async () => {
    const cwd = await installed()
    // Field `framework` decodes as jquery, which no project is: the installed framework stays.
    const { code: exit } = await run(
      cwd,
      "preset",
      code(1, 0, 0, 1),
      "--no-check"
    )
    expect(exit).toBe(0)
    expect(JSON.parse(read(cwd, "kirana.config.json")).ui).not.toHaveProperty(
      "framework"
    )
    const styleOnly = await installed(
      { base: "base" },
      {
        "acme/kit.json": JSON.stringify({
          ...KIT,
          design: {
            ...DESIGN,
            presets: {
              s: [{ axis: "style", values: ["nova", "vega"], bits: 1 }],
            },
          },
        }),
      }
    )
    const { text } = await run(styleOnly, "preset", "s1", "--no-check")
    expect(text).toContain("s1: style vega\n")
    expect(JSON.parse(read(styleOnly, "kirana.config.json")).ui).toEqual({
      registries: { "@acme": "acme/{name}.json" },
      base: "base",
      design: { style: "vega" },
    })
  })

  it("keeps the base each item was installed with when the project sets none", async () => {
    // Installed on the registry's default base, with no ui.base.
    const cwd = await installed(
      {},
      {
        "acme/kit.json": JSON.stringify({
          ...KIT,
          design: {
            ...DESIGN,
            presets: {
              s: [
                { axis: "style", values: ["nova", "vega"], bits: 1 },
                { axis: "framework", values: ["react", "vue"], bits: 1 },
              ],
            },
          },
        }),
        "acme/button.json": JSON.stringify({
          ...BUTTON,
          frameworks: {
            ...BUTTON.frameworks,
            vue: { ark: { files: [file("Button.vue", "<template/>\n")] } },
          },
        }),
        "acme/index.json": JSON.stringify({
          defaultBase: { react: "aria" },
          items: [
            {
              name: "button",
              type: "component",
              version: "1.0.0",
              frameworks: { react: ["base", "aria"], vue: ["ark"] },
            },
          ],
        }),
      }
    )
    expect(readLockfile(cwd).items["@acme/button"]!.base).toBe("aria")
    const { code: exit, text } = await run(cwd, "preset", "s1", "--no-check")
    expect(exit).toBe(0)
    expect(text).toContain("@acme/button · style=vega · react/aria\n")
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      'export const button = "vega aria"\n'
    )
    expect(readLockfile(cwd).items["@acme/button"]!.base).toBe("aria")
    // s1 wrote ui.framework react: a code for Vue is refused, and by the packages alone
    // once ui.framework is gone.
    const config = read(cwd, "kirana.config.json")
    expect(JSON.parse(config).ui.framework).toBe("react")
    expect(await run(cwd, "preset", "s3", "--no-check")).toMatchObject({
      code: 2,
      text: "kirana-style ui preset: the preset s3 gives vue, and this project is react (ui.framework): nothing changed; pass a preset for react\n",
    })
    expect(read(cwd, "kirana.config.json")).toBe(config)
    const { framework: _, ...ui } = JSON.parse(config).ui
    writeFileSync(path.join(cwd, "kirana.config.json"), JSON.stringify({ ui }))
    expect(await run(cwd, "preset", "s3", "--no-check")).toMatchObject({
      code: 2,
      text: "kirana-style ui preset: the preset s3 gives vue, and this project is react (its packages): nothing changed; pass a preset for react\n",
    })
    // With no framework in its packages either, the code's is taken, with that framework's only
    // base rather than the one installed for React.
    writeFileSync(
      path.join(cwd, "package.json"),
      '{ "dependencies": { "lucide-react": "1" } }'
    )
    const vue = await run(cwd, "preset", "s3", "--no-check", "--overwrite")
    expect(vue.code).toBe(0)
    expect(readLockfile(cwd).items["@acme/button"]).toMatchObject({
      framework: "vue",
      base: "ark",
    })
  })

  it("holds a code to the project's ui.framework, over what its packages say", async () => {
    const vueKit = {
      "acme/kit.json": JSON.stringify({
        ...KIT,
        design: {
          ...DESIGN,
          presets: {
            s: [
              { axis: "style", values: ["nova", "vega"], bits: 1 },
              { axis: "framework", values: ["react", "vue"], bits: 1 },
            ],
          },
        },
      }),
    }
    const cwd = await installed({ base: "base", framework: "react" }, vueKit)
    expect(await run(cwd, "preset", "s2", "--no-check")).toMatchObject({
      code: 2,
      text: "kirana-style ui preset: the preset s2 gives vue, and this project is react (ui.framework): nothing changed; pass a preset for react\n",
    })
    expect((await run(cwd, "preset", "s1", "--no-check")).code).toBe(0)
  })

  it("checks what it wrote", async () => {
    const wrong = {
      ...BUTTON,
      flattened: {
        axis: "style",
        builds: {
          vega: {
            base: [
              file(
                "button.styles.ts",
                'import { css } from "@kirana-style/core"\nexport const button = css({ colour: "red" })\n'
              ),
            ],
          },
        },
      },
    }
    const cwd = await installed(
      { base: "base" },
      { "acme/button.json": JSON.stringify(wrong) }
    )
    const { code: exit, text } = await run(cwd, "preset", code(1, 0))
    expect(exit).toBe(1)
    expect(text).toContain("unknown-property")
  })

  it("sets --pointer and --rtl on <html> once, takes them off, and says where it cannot", async () => {
    const cwd = await installed()
    const on = await run(
      cwd,
      "preset",
      code(1, 0),
      "--pointer",
      "--rtl",
      "--no-check"
    )
    expect(on.code).toBe(0)
    expect(on.text).toContain(
      'document: index.html: <html> data-style="vega" data-color="neutral" data-pointer dir="rtl"\n'
    )
    expect(on.text).toContain(
      // The project's base, by name.
      'by hand: dir="rtl" is on <html>: give Base UI the direction too, which it reads from a provider'
    )
    const document =
      '<html dir="rtl" data-pointer data-color="neutral" data-style="vega" lang="en">'
    expect(read(cwd, "index.html")).toContain(document)
    // Already set: the same document again.
    await run(cwd, "preset", code(1, 0), "--pointer", "--rtl", "--no-check")
    expect(read(cwd, "index.html")).toContain(document)
    // A code alone leaves them as they are.
    await run(cwd, "preset", code(1, 0), "--no-check")
    expect(read(cwd, "index.html")).toContain(document)
    const off = await run(
      cwd,
      "preset",
      code(1, 0),
      "--no-pointer",
      "--no-rtl",
      "--no-check"
    )
    expect(off.text).toContain(
      'document: index.html: <html> data-style="vega" data-color="neutral" without data-pointer without dir\n'
    )
    expect(off.text).not.toContain("DirectionProvider")
    expect(read(cwd, "index.html")).toContain(
      '<html data-color="neutral" data-style="vega" lang="en">'
    )
    // No <html> to write to: the step by hand names every attribute.
    rmSync(path.join(cwd, "index.html"))
    const missing = await run(
      cwd,
      "preset",
      code(1, 0),
      "--pointer",
      "--no-check"
    )
    expect(missing.code).toBe(0)
    expect(missing.text).toContain(
      'by hand: set <html>\'s attributes, as no layout or HTML page renders it: data-style="vega" data-color="neutral" data-pointer\n'
    )
    expect(
      await run(cwd, "preset", code(1, 0), "--pointer", "--no-pointer")
    ).toMatchObject({
      code: 2,
      text: "kirana-style ui preset: --pointer and --no-pointer contradict each other\n",
    })
  })

  it("with --rtl, installs the registry's direction provider and puts it around the app, as init does", async () => {
    const provider =
      'export function DirectionProvider(props: { direction?: "ltr" | "rtl" }) {\n  return null\n}\n'
    const registry = {
      "acme/direction.json": JSON.stringify({
        name: "direction",
        type: "component",
        version: "1.0.0",
        frameworks: {
          react: { base: { files: [file("direction.tsx", provider)] } },
        },
      }),
      "acme/index.json": JSON.stringify({
        items: [
          { name: "kit", type: "design-system", version: "1.0.0" },
          {
            name: "direction",
            type: "component",
            version: "1.0.0",
            frameworks: { react: ["base"] },
          },
        ],
      }),
    }
    // A layout Next.js hydrates: installed, and around <body>'s children.
    const layout =
      'export default function RootLayout({ children }) {\n  return (\n    <html lang="en">\n      <body>\n        {children}\n      </body>\n    </html>\n  )\n}\n'
    const cwd = await installed(
      { base: "base" },
      {
        ...registry,
        "package.json":
          '{ "dependencies": { "react": "19", "lucide-react": "1", "next": "16" } }',
        "app/layout.tsx": layout,
      }
    )
    const dry = await run(cwd, "preset", code(1, 0), "--rtl", "--dry-run")
    const line =
      'document: app/layout.tsx: <body>\'s children in <DirectionProvider direction="rtl">, from @/components/ui/direction\n'
    expect(dry.text).toContain(line)
    expect(read(cwd, "app/layout.tsx")).toBe(layout)
    const on = await run(cwd, "preset", code(1, 0), "--rtl", "--no-check")
    expect(on.code).toBe(0)
    expect(on.text).toContain(
      "@acme/direction 1.0.0\n  + src/components/ui/direction.tsx\n"
    )
    expect(on.text).toContain(line)
    expect(on.text).not.toContain("by hand: dir=")
    expect(read(cwd, "src/components/ui/direction.tsx")).toBe(provider)
    expect(read(cwd, "app/layout.tsx")).toBe(
      'import { DirectionProvider } from "@/components/ui/direction"\n\nexport default function RootLayout({ children }) {\n  return (\n    <html dir="rtl" data-color="neutral" data-style="vega" lang="en">\n      <body>\n        <DirectionProvider direction="rtl">\n          {children}\n        </DirectionProvider>\n      </body>\n    </html>\n  )\n}\n'
    )
    expect(readLockfile(cwd).items["@acme/direction"]).toBeDefined()
    // Again: installed and around the app already, so nothing more of it.
    const again = await run(cwd, "preset", code(1, 0), "--rtl", "--no-check")
    expect(again.text).not.toContain("@acme/direction")
    expect(again.text).not.toContain("DirectionProvider")
    // Left to right again: the provider stays, saying so.
    const off = await run(cwd, "preset", code(1, 0), "--no-rtl", "--no-check")
    expect(off.text).toContain(
      'document: app/layout.tsx: <DirectionProvider direction="ltr">, which stays around the app\n'
    )
    expect(read(cwd, "app/layout.tsx")).toContain(
      '<html data-color="neutral" data-style="vega" lang="en">\n      <body>\n        <DirectionProvider direction="ltr">'
    )
    // And back, the provider installed before: set in place.
    expect(
      (await run(cwd, "preset", code(1, 0), "--rtl", "--no-check")).text
    ).toContain(
      'document: app/layout.tsx: <DirectionProvider direction="rtl">\n'
    )

    // A page a script fills: installed, and a step by hand that names the element and the file,
    // each time until a script of the project renders the provider.
    const page = await installed({ base: "base" }, registry)
    const manual =
      'by hand: dir="rtl" is on <html>: give Base UI the direction too, which it reads from a provider: wrap the app in <DirectionProvider direction="rtl">, with import { DirectionProvider } from "@/components/ui/direction" (installed at src/components/ui/direction.tsx)\n'
    const first = await run(page, "preset", code(1, 0), "--rtl", "--no-check")
    expect(first.text).toContain("@acme/direction 1.0.0\n")
    expect(first.text).toContain(manual)
    // A code that names no framework the installer knows: the project's own.
    const second = await run(
      page,
      "preset",
      code(1, 0, 0, 1),
      "--rtl",
      "--no-check"
    )
    expect(second.text).not.toContain("@acme/direction 1.0.0\n")
    expect(second.text).toContain(manual)
    // No document at all: the same step.
    const pageless = await installed({ base: "base" }, registry)
    rmSync(path.join(pageless, "index.html"))
    expect(
      (await run(pageless, "preset", code(1, 0), "--rtl", "--no-check")).text
    ).toContain(manual)
    mkdirSync(path.join(page, "src"), { recursive: true })
    writeFileSync(
      path.join(page, "src/main.tsx"),
      'render(<DirectionProvider direction="rtl"><App /></DirectionProvider>)\n'
    )
    expect(
      (await run(page, "preset", code(1, 0), "--rtl", "--no-check")).text
    ).not.toContain("by hand: dir=")

    // A page that loads the script a React app is mounted from: the provider goes around what
    // that script renders, written with the page and set back in place by --no-rtl.
    const entry =
      'import { createRoot } from "react-dom/client"\nimport App from "./App.tsx"\n\ncreateRoot(document.getElementById("root")!).render(\n  <App />,\n)\n'
    const mounted = await installed(
      { base: "base" },
      {
        ...registry,
        "index.html":
          '<!doctype html>\n<html lang="en"><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
        "src/main.tsx": entry,
      }
    )
    const inScript =
      'document: src/main.tsx: what it renders in <DirectionProvider direction="rtl">, from @/components/ui/direction\n'
    expect(
      (await run(mounted, "preset", code(1, 0), "--rtl", "--dry-run")).text
    ).toContain(inScript)
    expect(read(mounted, "src/main.tsx")).toBe(entry)
    const wrapped = await run(mounted, "preset", code(1, 0), "--rtl")
    expect(wrapped.text).toContain(inScript)
    expect(wrapped.text).not.toContain("by hand: dir=")
    expect(read(mounted, "src/main.tsx")).toBe(
      'import { createRoot } from "react-dom/client"\nimport App from "./App.tsx"\nimport { DirectionProvider } from "@/components/ui/direction"\n\ncreateRoot(document.getElementById("root")!).render(\n  <DirectionProvider direction="rtl">\n    <App />\n  </DirectionProvider>,\n)\n'
    )
    expect(read(mounted, "index.html")).toContain('<html dir="rtl"')
    const back = await run(mounted, "preset", code(1, 0), "--no-rtl")
    expect(back.text).toContain(
      'document: src/main.tsx: <DirectionProvider direction="ltr">, which stays around the app\n'
    )
    expect(read(mounted, "src/main.tsx")).toContain(
      '<DirectionProvider direction="ltr">\n    <App />'
    )
    // A page that names a script the project does not have: the step by hand.
    const gone = await installed(
      { base: "base" },
      {
        ...registry,
        "index.html":
          '<!doctype html>\n<html lang="en"><body><script type="module" src="/src/gone.tsx"></script></body></html>\n',
      }
    )
    expect(
      (await run(gone, "preset", code(1, 0), "--rtl", "--no-check")).text
    ).toContain(manual)
  })

  it("says what it cannot do", async () => {
    const cwd = await installed()
    const fails = async (...argv: string[]) => await run(cwd, "preset", ...argv)
    expect(await fails()).toMatchObject({
      code: 2,
      text: "kirana-style ui preset takes one code\n",
    })
    expect((await fails("--all", "k0")).code).toBe(2)
    expect(await fails("z0")).toMatchObject({
      code: 1,
      text: "z0 is not a preset code of @acme/kit, whose layouts start with k\n",
    })
    expect(await fails(code(0, 0, 2))).toMatchObject({ code: 1 })
    // A code whose base no item has: named, nothing written.
    expect((await fails(code(0, 0, 2))).text).toContain(
      "@acme/button has no react markup for the base radix"
    )
    const noLayouts = await installed(
      { base: "base" },
      {
        "acme/kit.json": JSON.stringify({
          ...KIT,
          design: { axes: DESIGN.axes },
        }),
      }
    )
    expect((await run(noLayouts, "preset", "k0")).text).toBe(
      "k0 is not a preset code of @acme/kit, whose layouts start with nothing\n"
    )
    const noSystem = await installed(
      { base: "base" },
      {
        "acme/kit.json": JSON.stringify({ ...KIT, design: undefined }),
      }
    )
    expect((await run(noSystem, "preset", "k0")).text).toBe(
      "no design system with a design is installed: kirana-style ui init installs one\n"
    )
    writeFileSync(path.join(cwd, "acme/kit.json"), "{")
    expect((await run(cwd, "preset", "k0")).code).toBe(1)
    writeFileSync(path.join(cwd, "kirana-style.lock.json"), "{")
    expect((await run(cwd, "preset", "k0")).code).toBe(2)
  })

  it("sets the attributes on Nuxt's <Html>, where a component renders it", async () => {
    const cwd = await installed(
      { base: "base" },
      {
        "package.json":
          '{ "dependencies": { "react": "19", "lucide-react": "1", "nuxt": "4" } }',
        "app.vue":
          '<script setup>\n// <Html> is the document.\n</script>\n\n<template>\n  <Html :sx="htmlStyles" lang="en" />\n</template>\n',
      }
    )
    const { code: exit, text } = await run(
      cwd,
      "preset",
      code(1, 0),
      "--no-check"
    )
    expect(exit).toBe(0)
    expect(text).toContain(
      'document: app.vue: <Html> data-style="vega" data-color="neutral"\n'
    )
    expect(read(cwd, "app.vue")).toContain(
      '// <Html> is the document.\n</script>\n\n<template>\n  <Html data-color="neutral" data-style="vega" :sx="htmlStyles" lang="en" />'
    )
    expect(read(cwd, "index.html")).toContain('<html lang="en">')
  })

  it("says what is left to do by hand, and stops where the settings cannot be written or packages installed", async () => {
    const cwd = await installed()
    rmSync(path.join(cwd, "index.html"))
    expect((await run(cwd, "preset", code(1, 0), "--no-check")).text).toContain(
      'by hand: set <html>\'s attributes, as no layout or HTML page renders it: data-style="vega" data-color="neutral"\n'
    )
    const plain = await installed()
    rmSync(path.join(plain, "kirana.config.json"))
    writeFileSync(
      path.join(plain, "kirana.config.mjs"),
      'const registries = { "@acme": "acme/{name}.json" }\nexport default { ["ui"]: { registries } }\n'
    )
    let text = ""
    expect(
      await main(["preset", "k0"], plain, (chunk) => void (text += chunk), {
        run: () => 0,
        load: (url) => import(url),
      })
    ).toBe(1)
    expect(text).toMatch(
      /kirana\.config\.mjs: no ui: \{ … \} to set the design in; set ui\.design by hand\n$/
    )
    const failing = await installed()
    let output = ""
    expect(
      await main(
        ["preset", code(0, 0, 0, 0, 1)],
        failing,
        (chunk) => void (output += chunk),
        {
          run: () => 1,
        }
      )
    ).toBe(1)
    expect(output).toMatch(
      /failed: the files are written, the lockfile is not\n$/
    )
  })

  it("reads @kirana's design system with no configuration, and needs one to write the design to", async () => {
    const cwd = mkdtempSync(path.join(root, "bare-"))
    writeFileSync(path.join(cwd, "package.json"), "{}")
    writeFileSync(
      path.join(cwd, "tsconfig.json"),
      '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }'
    )
    const served: Record<string, unknown> = { kit: KIT }
    const fetch = (async (url: string) =>
      new Response(
        JSON.stringify(
          served[String(url).split("/").pop()!.replace(".json", "")]
        )
      )) as unknown as typeof globalThis.fetch
    writeFileSync(
      path.join(cwd, "kirana-style.lock.json"),
      JSON.stringify({
        lockfileVersion: 1,
        items: {
          "@kirana/kit": { registry: "x", version: "1.0.0", files: {} },
        },
      })
    )
    let text = ""
    expect(
      await main(["preset", "k0"], cwd, (chunk) => void (text += chunk), {
        fetch,
      })
    ).toBe(1)
    expect(text).toMatch(
      /no kirana\.config to write the design to: kirana-style ui init makes one\n$/
    )
  })
})

describe("kirana-style ui preset runs the project's formatter on what it wrote", () => {
  /** `ui preset` whose Prettier rewrites single quotes in the files it is given as double ones. */
  async function formatting(cwd: string, ...argv: string[]) {
    let text = ""
    const ran: string[] = []
    const exit = await main(
      ["preset", ...argv],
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
  const PRETTIER = {
    "package.json": JSON.stringify({
      dependencies: { react: "19", "lucide-react": "1" },
      devDependencies: { prettier: "^3" },
    }),
    "node_modules/prettier/package.json": "{}",
  }
  /** The button built with single quotes, as a registry's installer may lay a file out. */
  const QUOTED: Item = {
    ...BUTTON,
    flattened: {
      axis: "style",
      builds: {
        nova: {
          base: [file("button.styles.ts", "export const button = 'nova'\n")],
        },
        vega: {
          base: [file("button.styles.ts", "export const button = 'vega'\n")],
        },
      },
    },
  }

  it("formats the files, the settings and the document it wrote, before the lockfile records them", async () => {
    const cwd = await installed(
      { base: "base" },
      { ...PRETTIER, "acme/button.json": JSON.stringify(QUOTED) }
    )
    const { code: exit, text, ran } = await formatting(cwd, code(1, 1))
    expect(exit).toBe(0)
    const prettier = ran.find((command) => command.includes("prettier"))!
    expect(prettier.split(" ")).toEqual(
      expect.arrayContaining([
        "src/components/ui/button.styles.ts",
        "kirana.config.json",
        "index.html",
      ])
    )
    expect(text).toMatch(
      /\nformat: npx prettier --write --ignore-unknown on \d+ file\(s\)\nkirana-style\.lock\.json/
    )
    const styles = read(cwd, "src/components/ui/button.styles.ts")
    expect(styles).toBe('export const button = "vega"\n')
    // Recorded as the formatter left it, so the next preset or update reads it as installed.
    expect(
      readLockfile(cwd).items["@acme/button"]!.files[
        "src/components/ui/button.styles.ts"
      ]!.written
    ).toBe(hashOf(styles))
  })

  it("runs no formatter with --no-format", async () => {
    const cwd = await installed(
      { base: "base" },
      { ...PRETTIER, "acme/button.json": JSON.stringify(QUOTED) }
    )
    const {
      code: exit,
      text,
      ran,
    } = await formatting(cwd, code(1, 1), "--no-format")
    expect(exit).toBe(0)
    expect(ran.some((command) => command.includes("prettier"))).toBe(false)
    expect(text).not.toContain("format:")
    expect(read(cwd, "src/components/ui/button.styles.ts")).toBe(
      "export const button = 'vega'\n"
    )
  })
})

/** The button on each base at one path, with packages of its own and one both need. */
const SWITCHED: Item = {
  ...BUTTON,
  frameworks: {
    react: {
      base: {
        files: [file("button.tsx", "export const Button = 'base'\n")],
        dependencies: {
          "@base-ui/react": "^1.0.0",
          shared: "^1.0.0",
          "never-listed": "^1.0.0",
        },
      },
      aria: {
        files: [file("button.tsx", "export const Button = 'aria'\n")],
        dependencies: { "react-aria-components": "^1.0.0", shared: "^1.0.0" },
      },
    },
  },
}

/** `ui init <argv…>` in `cwd`, its install commands answering `install`. */
async function init(cwd: string, argv: string[], install = 0) {
  let text = ""
  const commands: string[] = []
  const exit = await main(
    ["init", ...argv],
    cwd,
    (chunk) => void (text += chunk),
    {
      run: (words) => (commands.push(words.join(" ")), install),
      load: (url) => import(url),
    }
  )
  return { code: exit, text, commands }
}

describe("kirana-style ui init --base switches the base of a project set up already", () => {
  const BUTTON_FILE = "src/components/ui/button.tsx"
  const switched = (ui: Record<string, unknown> = { base: "base" }) =>
    installed(ui, { "acme/button.json": JSON.stringify(SWITCHED) })

  it("sets ui.base and places every item again for it, the files left as written replaced", async () => {
    const cwd = await installed()
    const { code: exit, text } = await init(cwd, [
      "--base",
      "aria",
      "--no-check",
    ])
    expect(exit).toBe(0)
    expect(text).toContain(
      "base: aria, every installed item placed again for it\n"
    )
    expect(text).toContain("@acme/button · react/aria\n")
    expect(text).toContain("  + src/components/ui/button-aria.tsx\n")
    expect(text).toContain("  - src/components/ui/button.tsx\n")
    expect(text).toContain('settings: kirana.config.json: ui {"base":"aria"}\n')
    expect(existsSync(path.join(cwd, BUTTON_FILE))).toBe(false)
    expect(JSON.parse(read(cwd, "kirana.config.json")).ui.base).toBe("aria")
    expect(readLockfile(cwd).items["@acme/button"]).toMatchObject({
      base: "aria",
    })
    // The same base again is init as before, not a switch.
    expect(
      (await init(cwd, ["--base", "aria", "--no-check"])).text
    ).not.toContain("every installed item placed again")
  })

  it("installs the new base's packages and names those only the old one needed", async () => {
    const cwd = await installed(
      { base: "base", framework: "react" },
      {
        "acme/button.json": JSON.stringify(SWITCHED),
        "package.json": JSON.stringify({
          dependencies: {
            react: "19",
            "lucide-react": "1",
            "@base-ui/react": "1",
            shared: "1",
          },
        }),
      }
    )
    const { code: exit, text, commands } = await init(cwd, ["--base", "aria"])
    expect(exit).toBe(0)
    expect(text).toContain(`  + ${BUTTON_FILE}\n`)
    expect(read(cwd, BUTTON_FILE)).toBe("export const Button = 'aria'\n")
    expect(text).toContain(
      "unused: @base-ui/react, which no item on the aria base needs: remove with the project's package manager\n"
    )
    expect(
      commands.some((command) =>
        command.includes("react-aria-components@^1.0.0")
      )
    ).toBe(true)
    expect(text).toContain("check: kirana-style check on")
  })

  it("gives the project the files the new base says are its own, and leaves those it has", async () => {
    const owned = (where: string, content: string): RegistryFile => ({
      ...file(where, content),
      owner: "project",
    })
    const item: Item = {
      ...SWITCHED,
      frameworks: {
        react: {
          base: {
            files: [
              file("button.tsx", "export const Button = 'base'\n"),
              owned("button.slots.tsx", "export const slots = 'base'\n"),
            ],
          },
          aria: {
            files: [
              file("button.tsx", "export const Button = 'aria'\n"),
              owned("button.slots.tsx", "export const slots = 'aria'\n"),
              owned("button.own.tsx", "export const own = 'aria'\n"),
            ],
          },
        },
      },
    }
    const cwd = await installed(
      { base: "base" },
      { "acme/button.json": JSON.stringify(item) }
    )
    const SLOTS = "src/components/ui/button.slots.tsx"
    const OWN = "src/components/ui/button.own.tsx"
    expect(read(cwd, SLOTS)).toBe("export const slots = 'base'\n")
    const { code: exit, text } = await init(cwd, [
      "--base",
      "aria",
      "--no-check",
    ])
    expect(exit).toBe(0)
    // The one it has is its own whatever the base; the one only the new base gives is written.
    expect(text).toContain(
      `  + ${BUTTON_FILE}\n  + ${OWN}: yours from now on\n`
    )
    expect(text).not.toContain(SLOTS)
    expect(read(cwd, SLOTS)).toBe("export const slots = 'base'\n")
    expect(read(cwd, OWN)).toBe("export const own = 'aria'\n")
    const recorded = Object.keys(readLockfile(cwd).items["@acme/button"]!.files)
    expect(recorded).toContain(BUTTON_FILE)
    expect(recorded).not.toContain(SLOTS)
    expect(recorded).not.toContain(OWN)
  })

  it("stops at a file the project changed, unless --overwrite, and writes nothing with --dry-run", async () => {
    const cwd = await switched()
    writeFileSync(path.join(cwd, BUTTON_FILE), "mine\n")
    const stopped = await init(cwd, ["--base", "aria"])
    expect(stopped.code).toBe(1)
    expect(stopped.text).toContain(
      `  ! ${BUTTON_FILE}: you and the registry both changed it\n`
    )
    expect(stopped.text).toMatch(
      /1 file\(s\) you changed would change: nothing written; --overwrite replaces them\n$/
    )
    expect(JSON.parse(read(cwd, "kirana.config.json")).ui.base).toBe("base")
    const dry = await init(cwd, ["--base", "aria", "--overwrite", "--dry-run"])
    expect(dry.code).toBe(0)
    expect(dry.text).toMatch(/dry run: nothing written\n$/)
    expect(read(cwd, BUTTON_FILE)).toBe("mine\n")
    const forced = await init(cwd, [
      "--base",
      "aria",
      "--overwrite",
      "--no-check",
      "--no-format",
    ])
    expect(forced.code).toBe(0)
    expect(forced.text).not.toContain("format:")
    expect(read(cwd, BUTTON_FILE)).toBe("export const Button = 'aria'\n")
  })

  it("stops when the packages cannot be installed, and when the check finds an error", async () => {
    const cwd = await switched()
    const failed = await init(cwd, ["--base", "aria"], 1)
    expect(failed.code).toBe(1)
    expect(readLockfile(cwd).items["@acme/button"]!.base).toBe("base")
    const wrong: Item = {
      ...SWITCHED,
      frameworks: {
        react: {
          base: SWITCHED.frameworks!.react!.base!,
          aria: {
            files: [
              file(
                "button.tsx",
                'import { css } from "@kirana-style/core"\nexport const button = css({ colour: "red" })\n'
              ),
            ],
          },
        },
      },
    }
    const checked = await installed(
      { base: "base" },
      { "acme/button.json": JSON.stringify(wrong) }
    )
    const { code: exit, text } = await init(checked, ["--base", "aria"])
    expect(exit).toBe(1)
    expect(text).toContain("unknown-property")
  })

  it("says an item it cannot read, and a ui it cannot set the base in", async () => {
    const cwd = await installed()
    rmSync(path.join(cwd, "acme/shared.json"))
    const unread = await init(cwd, ["--base", "aria"])
    expect(unread.code).toBe(1)
    expect(unread.text).toContain("@acme/shared")
    const shared = await installed()
    rmSync(path.join(shared, "kirana.config.json"))
    writeFileSync(
      path.join(shared, "kirana.config.ts"),
      'const shared = { base: "base", registries: { "@acme": "acme/{name}.json" } }\nexport default { ui: shared }\n'
    )
    const { code: exit, text } = await init(shared, ["--base", "aria"])
    expect(exit).toBe(1)
    expect(text).toContain(
      "no ui: { … } to set the base in; set ui.base by hand\n"
    )
  })

  it("places again an item without frameworks whose files are built for each base", async () => {
    const perBase: Item = {
      ...SHARED,
      flattened: {
        axis: "style",
        builds: {
          nova: {
            base: [file("shared.styles.ts", "nova base\n")],
            aria: [file("shared.styles.ts", "nova aria\n")],
          },
        },
      },
    }
    const cwd = await installed(
      { base: "base", design: { style: "nova", color: "neutral" } },
      { "acme/shared.json": JSON.stringify(perBase) }
    )
    const { code: exit, text } = await init(cwd, [
      "--base",
      "aria",
      "--no-check",
    ])
    expect(exit).toBe(0)
    expect(text).toContain(
      "\n@acme/shared\n  + src/components/ui/shared.styles.ts\n"
    )
  })

  it("stops at an item built for a later Kirana, before it sets the base, unless --allow-newer", async () => {
    const cwd = await switched()
    writeFileSync(
      path.join(cwd, "acme/button.json"),
      JSON.stringify({ ...SWITCHED, kirana: "99.0.0" })
    )
    const stopped = await init(cwd, ["--base", "aria"])
    expect(stopped.code).toBe(1)
    expect(stopped.text).toMatch(
      /\nbuilt for Kirana 99\.0\.0 or later, and this project has [\d.]+: @acme\/button\nnothing written; --allow-newer writes them all the same\nto update Kirana first: .+\n$/
    )
    expect(JSON.parse(read(cwd, "kirana.config.json")).ui.base).toBe("base")
    const forced = await init(cwd, [
      "--base",
      "aria",
      "--allow-newer",
      "--no-check",
    ])
    expect(forced.code).toBe(0)
    expect(read(cwd, BUTTON_FILE)).toBe("export const Button = 'aria'\n")
  })

  it("takes only the flags a switch reads", async () => {
    const cwd = await installed()
    expect(
      await init(cwd, ["--base", "aria", "--pointer", "--preset", "x"])
    ).toMatchObject({
      code: 2,
      text: "kirana-style ui init --base switches the base of a project set up already, with --dry-run, --overwrite, --allow-newer, --no-check, --no-format only: not --pointer, --preset\n",
    })
  })
})

describe("kirana-style ui add replaces a file the project left as installed", () => {
  it("writes the registry's over a file as written, and stops at one the project changed", async () => {
    const cwd = await installed(
      { base: "base" },
      { "acme/button.json": JSON.stringify(SWITCHED) }
    )
    const config = path.join(cwd, "kirana.config.json")
    const setBase = (base: string) => {
      const json = JSON.parse(readFileSync(config, "utf8"))
      json.ui.base = base
      writeFileSync(config, JSON.stringify(json))
    }
    // The base set by hand, not through `init --base`.
    setBase("aria")
    const replaced = await run(cwd, "add", "@acme/button", "--no-check")
    expect(replaced.code).toBe(0)
    expect(replaced.text).toContain(
      "  + src/components/ui/button.tsx: updated\n"
    )
    expect(read(cwd, "src/components/ui/button.tsx")).toBe(
      "export const Button = 'aria'\n"
    )
    setBase("base")
    writeFileSync(path.join(cwd, "src/components/ui/button.tsx"), "mine\n")
    const stopped = await run(cwd, "add", "@acme/button", "--no-check")
    expect(stopped.code).toBe(1)
    expect(stopped.text).toContain("  ! src/components/ui/button.tsx\n")
  })
})

describe("the document and the stylesheet's entry under Vite's root", () => {
  /** A repository with a Vite app in `viewer` and a Remotion composition beside it. */
  const repository = (config: string | undefined) => {
    const cwd = mkdtempSync(path.join(root, "vite-root-"))
    const files: Record<string, string> = {
      "package.json": "{}",
      "viewer/index.html":
        '<!doctype html>\n<html lang="en"><body></body></html>\n',
      "viewer/src/main.tsx": 'import "@kirana-style/core/kirana.css"\n',
      "video/src/root.tsx":
        'import "@kirana-style/core/kirana.css"\nexport const Root = () => <html><body /></html>\n',
      ...(config === undefined ? {} : { "vite.config.ts": config }),
    }
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true })
      writeFileSync(path.join(cwd, name), text)
    }
    return cwd
  }

  it("reads the folder Vite's root names", () => {
    expect(viteRoot(repository(undefined))).toBeUndefined()
    expect(viteRoot(repository('export default { root: "./viewer/" }\n'))).toBe(
      "viewer"
    )
    for (const config of [
      "export default { root: viewer }\n",
      'export default { root: "." }\n',
      'export default { root: "missing" }\n',
      "export default {}\n",
    ])
      expect(viteRoot(repository(config))).toBeUndefined()
  })

  it("looks for the document and the entry in that folder alone", () => {
    const cwd = repository('export default defineConfig({ root: "viewer" })\n')
    expect(
      documentSources(cwd)
        .map((found) => path.relative(cwd, found).split(path.sep).join("/"))
        .sort()
    ).toEqual(["viewer/src/main.tsx"])
    expect(documentOf(cwd)).toEqual({
      file: path.join(cwd, "viewer/index.html"),
      tag: "<html",
    })
    // Without the root, the composition's <html> passes for the document.
    const plain = repository(undefined)
    expect(documentOf(plain)?.file).toBe(path.join(plain, "video/src/root.tsx"))
  })
})
