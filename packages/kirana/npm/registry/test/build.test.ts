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

import {
  INDEX_SCHEMA_URL,
  ITEM_SCHEMA_URL,
  buildRegistry,
  importsOf,
  installedFrom,
  packageOf,
  runBuild,
  sourcePlace,
  versionsFrom,
  withoutComments,
} from "../src/build.ts"
import type { SourceRegistry } from "../src/build.ts"
import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-build-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** A folder of sources: `{ "src/ui/x.tsx": "…" }` written under a new directory. */
function sources(name: string, files: Record<string, string>): string {
  const at = path.join(root, name)
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(at, file)), { recursive: true })
    writeFileSync(path.join(at, file), content)
  }
  return at
}

const ACME = {
  "package.json": JSON.stringify({
    dependencies: {
      "@base-ui/react": "^1.9.0",
      clsx: "^2.1.1",
      react: "^19.0.0",
      "@kirana-style/core": "0.3.7",
    },
  }),
  "src/lib/utils.ts":
    'import clsx from "clsx"\nexport const join = (...names: string[]) => clsx(names)\n',
  "src/ui/button.styles.ts":
    'import { css } from "@kirana-style/core"\nexport const button = css({ paddingInline: "12px" })\n',
  "src/ui/button.tsx": [
    'import { Button as Base } from "@base-ui/react/button"',
    'import { button } from "./button.styles"',
    'import { join } from "../lib/utils"',
    "export const Button = () => <Base data-x={join(String(button))} />",
    "",
  ].join("\r\n"),
  "src/ui/card.tsx":
    'import { Button } from "./button"\nexport const Card = () => <Button />\n',
}

const ACME_SOURCE: SourceRegistry = {
  name: "Acme",
  homepage: "https://acme.dev",
  items: [
    {
      name: "utils",
      type: "lib",
      version: "1.0.0",
      files: ["src/lib/utils.ts"],
    },
    {
      name: "button",
      type: "component",
      version: "1.0.0",
      title: "Button",
      description: "A button.",
      styles: ["src/ui/button.styles.ts"],
      frameworks: { react: { base: { files: ["./src/ui/button.tsx"] } } },
    },
    {
      name: "card",
      type: "component",
      version: "1.0.0",
      dependencies: {},
      frameworks: { react: { base: { files: ["src/ui/card.tsx"] } } },
    },
  ],
}

describe("KRN-DX-034 a source registry's imports", () => {
  it("reads every import but those in comments", () => {
    expect(
      importsOf(
        [
          'import a from "a"',
          "export { b } from 'b'",
          'import "./side.css"',
          'const c = await import("c")',
          '/* import x from "x" — it\'s commented */',
          '// import y from "y"',
          'const url = "https://example.com" // import z from "z"',
          'import type { T } from "t"',
        ].join("\n")
      )
    ).toEqual(["a", "b", "./side.css", "c", "t"])
  })

  it("drops comments in one pass, whatever the source holds", () => {
    expect(withoutComments('a /* x */ b // y\nc "https://x" // z')).toBe(
      'a  b \nc "https://x" '
    )
    expect(withoutComments("a // b /* c */\nd /* e // f */ g")).toBe("a \nd  g")
    expect(withoutComments("a /* open")).toBe("a ")
    expect(withoutComments("plain")).toBe("plain")
    // Inputs a backtracking pattern takes quadratic time on.
    for (const hostile of [
      `/*${"a/*".repeat(100_000)}`,
      `//${"9//".repeat(100_000)}`,
      "a://".repeat(100_000),
      `${"/**/".repeat(100_000)}//`,
    ]) {
      const started = performance.now()
      withoutComments(hostile)
      expect(performance.now() - started).toBeLessThan(500)
    }
  })

  it("reads imports in linear time, whatever the source holds", () => {
    expect(importsOf('const a = Array.from("x")\nimport("./b")')).toEqual([
      "./b",
    ])
    for (const hostile of [
      "export ".repeat(100_000),
      "import ".repeat(100_000),
      `from ${"from ".repeat(100_000)}`,
      `import (${" ".repeat(200_000)}`,
    ]) {
      const started = performance.now()
      importsOf(hostile)
      expect(performance.now() - started).toBeLessThan(500)
    }
  })

  it("names a specifier's package", () => {
    expect(packageOf("@base-ui/react/button")).toBe("@base-ui/react")
    expect(packageOf("clsx")).toBe("clsx")
    expect(packageOf("lucide-react/icons/x")).toBe("lucide-react")
  })
})

describe("KRN-DX-034 a source file's place", () => {
  it("takes its type from its deepest folder that names one", () => {
    expect(sourcePlace("src/ui/button.tsx")).toEqual({
      source: "src/ui/button.tsx",
      type: "ui",
      path: "button.tsx",
    })
    expect(sourcePlace("./src/components/ui/form/field.tsx")).toEqual({
      source: "src/components/ui/form/field.tsx",
      type: "ui",
      path: "form/field.tsx",
    })
    expect(sourcePlace("src\\hooks\\use-x.ts").type).toBe("hook")
    expect(sourcePlace("blocks/login/page.tsx")).toMatchObject({
      type: "component",
      path: "login/page.tsx",
    })
    expect(sourcePlace("src/pages/home.tsx").type).toBe("page")
  })

  it("keeps a type, path and target the source gives", () => {
    // A type no folder names: the file's name is its path.
    expect(sourcePlace({ source: "src/ui/x/kit.ts", type: "lib" })).toEqual({
      source: "src/ui/x/kit.ts",
      type: "lib",
      path: "kit.ts",
    })
    // A type a folder names: under that folder.
    expect(sourcePlace({ source: "lib/ui/thing.ts", type: "ui" }).path).toBe(
      "thing.ts"
    )
    expect(
      sourcePlace({
        source: "src/ui/button.tsx",
        path: "forms/button.tsx",
        target: "x",
      })
    ).toEqual({
      source: "src/ui/button.tsx",
      type: "ui",
      path: "forms/button.tsx",
      target: "x",
    })
    // Whose the file is once installed, where the source says.
    expect(
      sourcePlace({ source: "src/lib/brand.ts", owner: "project" })
    ).toEqual({
      source: "src/lib/brand.ts",
      type: "lib",
      path: "brand.ts",
      owner: "project",
    })
  })

  it("asks for a type where no folder gives one", () => {
    expect(() => sourcePlace("src/thing.ts")).toThrow(
      'src/thing.ts: no folder says its type (ui/, lib/, hooks/, components/, blocks/, pages/): give it a "type"'
    )
  })
})

describe("KRN-DX-034 buildRegistry", () => {
  it("builds each item and the index, imports written for an installed project", () => {
    const at = sources("acme", ACME)
    const built = buildRegistry(ACME_SOURCE, at)
    expect(built.problems).toEqual([])
    const [utils, button, card] = built.items
    expect(utils).toMatchObject({
      $schema: ITEM_SCHEMA_URL,
      name: "utils",
      dependencies: { clsx: "^2.1.1" },
      files: [{ path: "utils.ts", type: "lib" }],
    })
    expect(button!.styles![0]!.path).toBe("button.styles.ts")
    const react = button!.frameworks!.react!.base!
    expect(react.dependencies).toEqual({ "@base-ui/react": "^1.9.0" })
    expect(react.registryDependencies).toEqual(["utils"])
    const content = react.files[0]!.content
    expect(content).toContain('from "./button.styles"')
    expect(content).toContain('from "@/registry/lib/utils"')
    expect(content).not.toContain("\r\n")
    expect(react.files[0]!.hash).toBe(hashOf(content))
    // An empty `dependencies` is dropped; the item a file imports is a registry dependency.
    expect(card).not.toHaveProperty("dependencies")
    expect(card!.frameworks!.react!.base!.registryDependencies).toEqual([
      "button",
    ])
    expect(built.index).toEqual({
      $schema: INDEX_SCHEMA_URL,
      name: "Acme",
      homepage: "https://acme.dev",
      items: [
        { name: "utils", type: "lib", version: "1.0.0" },
        {
          name: "button",
          type: "component",
          title: "Button",
          description: "A button.",
          version: "1.0.0",
          frameworks: { react: ["base"] },
        },
        {
          name: "card",
          type: "component",
          version: "1.0.0",
          frameworks: { react: ["base"] },
        },
      ],
    })
  })

  it("writes the source's default base per framework into the index, checked", () => {
    const at = sources("defaults", ACME)
    const built = buildRegistry(
      { ...ACME_SOURCE, defaultBase: { react: "base" } },
      at
    )
    expect(built.problems).toEqual([])
    expect(built.index).toMatchObject({
      name: "Acme",
      defaultBase: { react: "base" },
    })
    expect(
      buildRegistry({ ...ACME_SOURCE, defaultBase: { react: "kirana" } }, at)
        .problems
    ).toEqual([
      "index: /defaultBase/react names kirana, which no item has for react",
    ])
    // A list in order of preference is written as it is, each name checked at its place.
    expect(
      buildRegistry({ ...ACME_SOURCE, defaultBase: { react: ["base"] } }, at)
        .index
    ).toMatchObject({ defaultBase: { react: ["base"] } })
    expect(
      buildRegistry(
        { ...ACME_SOURCE, defaultBase: { react: ["base", "kirana"] } },
        at
      ).problems
    ).toEqual([
      "index: /defaultBase/react/1 names kirana, which no item has for react",
    ])
    expect(
      buildRegistry(
        { ...ACME_SOURCE, defaultBase: { qwik: "base" } as never },
        at
      ).problems
    ).toEqual(["index: /defaultBase/qwik is not allowed here"])
  })

  it("writes the runtime the source's bases need into the index, checked", () => {
    const at = sources("runtimes", ACME)
    const requires = { react: { base: "react20" } }
    const built = buildRegistry({ ...ACME_SOURCE, requires }, at)
    expect(built.problems).toEqual([])
    expect(built.index).toMatchObject({ name: "Acme", requires })
    expect(buildRegistry(ACME_SOURCE, at).index).not.toHaveProperty("requires")
    expect(
      buildRegistry(
        {
          ...ACME_SOURCE,
          requires: { react: { aria: "react20", base: "React 20" } },
        },
        at
      ).problems
    ).toEqual([
      "index: /requires/react/base must match ^[a-z0-9]+(-[a-z0-9]+)*$",
    ])
    expect(
      buildRegistry(
        { ...ACME_SOURCE, requires: { react: { aria: "react20" } } },
        at
      ).problems
    ).toEqual([
      "index: /requires/react/aria is for aria, which no item has for react",
    ])
  })

  it("follows folders, extensions, aliases and the dependencies the source declares", () => {
    const at = sources("shapes", {
      "src/lib/format/index.ts": "export const format = 1\n",
      "src/lib/style.css": ".x {}\n",
      "src/ui/Button.vue": "<template><button /></template>\n",
      "src/ui/use.ts": [
        'import { format } from "../lib/format"',
        'import { format as again } from "../lib/format/index"',
        'import Button from "./Button.vue"',
        'import "../lib/style.css"',
        'import { join } from "@/registry/lib/format"',
        'import { other } from "@/components/other"',
        'import fs from "node:fs"',
        'import { ref } from "vue"',
        'import { x } from "pinned"',
        'import { y } from "framework-only"',
        'import { z } from "@kirana-style/core"',
        "export { format, again, Button, join, other, fs, ref, x, y, z }",
        "",
      ].join("\n"),
    })
    const built = buildRegistry(
      {
        items: [
          {
            name: "format",
            type: "lib",
            version: "1.0.0",
            files: ["src/lib/format/index.ts", "src/lib/style.css"],
          },
          {
            name: "use",
            type: "component",
            version: "1.0.0",
            dependencies: { pinned: "^1.0.0" },
            registryDependencies: ["format", "use"],
            frameworks: {
              vue: {
                ark: {
                  files: ["src/ui/use.ts", "src/ui/Button.vue"],
                  dependencies: { "framework-only": "^2.0.0" },
                  registryDependencies: ["format", "extra"],
                },
              },
            },
          },
        ],
      },
      at,
      () => undefined
    )
    expect(built.problems).toEqual([])
    const use = built.items[1]!
    expect(use.registryDependencies).toEqual(["format"])
    expect(use.dependencies).toEqual({ pinned: "^1.0.0" })
    const ark = use.frameworks!.vue!.ark!
    expect(ark.dependencies).toEqual({
      "framework-only": "^2.0.0",
      pinned: "^1.0.0",
    })
    expect(ark.registryDependencies).toEqual(["extra"])
    const content = ark.files[0]!.content
    expect(content).toContain('from "@/registry/lib/format"\n')
    expect(content).toContain('from "@/registry/lib/format/index"')
    expect(content).toContain('from "./Button.vue"')
    expect(content).toContain('import "@/registry/lib/style.css"')
  })

  it("never makes Solid 2's DOM runtime a dependency, as it never makes solid-js one", () => {
    const at = sources("solid2", {
      "src/ui/portal.tsx": [
        'import { createSignal } from "solid-js"',
        'import { Portal } from "@solidjs/web"',
        "export { createSignal, Portal }",
        "",
      ].join("\n"),
    })
    const built = buildRegistry(
      {
        items: [
          {
            name: "portal",
            type: "component",
            version: "1.0.0",
            frameworks: {
              solid: { uisdk: { files: ["src/ui/portal.tsx"] } },
            },
          },
        ],
      },
      at,
      () => undefined
    )
    expect(built.problems).toEqual([])
    expect(
      built.items[0]!.frameworks!.solid!.uisdk!.dependencies
    ).toBeUndefined()
  })

  it("takes a file two items list from the item that imports it, else the first", () => {
    const at = sources("shared", {
      "package.json": JSON.stringify({ dependencies: { clsx: "^2.1.1" } }),
      "src/lib/utils.ts": 'import clsx from "clsx"\nexport const join = clsx\n',
      "src/ui/a.tsx":
        'import { join } from "../lib/utils"\nexport const A = join\n',
    })
    const built = buildRegistry(
      {
        items: [
          {
            name: "utils",
            type: "lib",
            version: "1.0.0",
            files: ["src/lib/utils.ts"],
          },
          {
            name: "more",
            type: "lib",
            version: "1.0.0",
            files: ["src/lib/utils.ts"],
          },
          {
            name: "a",
            type: "component",
            version: "1.0.0",
            files: ["src/ui/a.tsx", "src/lib/utils.ts"],
          },
          {
            name: "b",
            type: "component",
            version: "1.0.0",
            files: ["src/ui/a.tsx"],
          },
        ],
      },
      at
    )
    expect(built.problems).toEqual([])
    expect(built.items[2]).not.toHaveProperty("registryDependencies")
    expect(built.items[3]!.registryDependencies).toEqual(["utils"])
  })

  it("writes which file is the project's own once installed, and takes no other owner", () => {
    const at = sources("owner", {
      "src/lib/root.ts":
        'import { brand } from "./brand"\nexport const root = brand\n',
      "src/lib/brand.ts": "export const brand = 1\n",
    })
    const source = (owner: string): SourceRegistry => ({
      items: [
        {
          name: "kit",
          type: "design-system",
          version: "1.0.0",
          files: [
            "src/lib/root.ts",
            { source: "src/lib/brand.ts", owner: owner as "project" },
          ],
        },
      ],
    })
    const built = buildRegistry(source("project"), at)
    expect(built.problems).toEqual([])
    const [theirs, mine] = built.items[0]!.files!
    expect(theirs).not.toHaveProperty("owner")
    expect(mine).toMatchObject({
      path: "brand.ts",
      type: "lib",
      owner: "project",
      content: "export const brand = 1\n",
    })
    expect(buildRegistry(source("registry"), at).problems).toEqual([
      "kit: /files/1/owner must be one of project",
    ])
  })

  it("writes the ranges a design system names for icon packages, and refuses a package no icon library has", () => {
    const at = sources("icon-packages", {
      "src/lib/root.ts": "export const root = 1\n",
    })
    const source = (iconPackages: Record<string, string>): SourceRegistry => ({
      items: [
        {
          name: "kit",
          type: "design-system",
          version: "1.0.0",
          files: ["src/lib/root.ts"],
          design: {
            axes: { style: { attribute: "data-style", values: ["nova"] } },
            iconPackages,
          },
        },
      ],
    })
    const built = buildRegistry(source({ "lucide-react": "^1.0.0" }), at)
    expect(built.problems).toEqual([])
    expect(built.items[0]!.design!.iconPackages).toEqual({
      "lucide-react": "^1.0.0",
    })
    expect(
      buildRegistry(source({ lucide: "^1.0.0" }), at).problems
    ).toMatchObject([
      expect.stringMatching(
        /^kit: \/design\/iconPackages\/lucide is no icon library's package: /
      ),
    ])
  })

  it("keeps a file's target, and a base that needs nothing has no lists", () => {
    const at = sources("target", {
      "src/ui/page.tsx": "export const Page = 1\n",
    })
    const built = buildRegistry(
      {
        items: [
          {
            name: "page",
            type: "block",
            version: "1.0.0",
            frameworks: {
              react: {
                base: {
                  files: [
                    {
                      source: "src/ui/page.tsx",
                      type: "file",
                      target: "app/page.tsx",
                    },
                  ],
                },
              },
            },
          },
        ],
      },
      at
    )
    expect(built.problems).toEqual([])
    expect(built.items[0]!.frameworks!.react!.base).toEqual({
      files: [
        expect.objectContaining({
          path: "page.tsx",
          type: "file",
          target: "app/page.tsx",
        }),
      ],
    })
  })

  it("says what stops the build", () => {
    const at = sources("broken", {
      "src/ui/x.tsx": [
        'import { y } from "./missing"',
        'import { z } from "@/registry/ui/nowhere"',
        'import unknown from "unversioned"',
        "export const X = 1",
        "",
      ].join("\n"),
    })
    const built = buildRegistry(
      {
        items: [
          { name: "index", type: "lib", version: "1.0.0" },
          {
            name: "x",
            type: "component",
            version: "1.0.0",
            files: ["src/ui/x.tsx"],
          },
          {
            name: "gone",
            type: "component",
            version: "1.0.0",
            frameworks: { react: { base: { files: ["src/ui/gone.tsx"] } } },
          },
          {
            name: "loose",
            type: "component",
            version: "1.0.0",
            files: ["src/loose.tsx"],
          },
          { name: "bad", type: "nothing", version: "1.0.0" } as never,
          { name: "nameless", type: "lib" } as never,
        ],
      },
      at,
      () => undefined
    )
    expect(built.problems).toEqual([
      "index: an item cannot be named index",
      expect.stringContaining("loose: src/loose.tsx: no folder says its type"),
      "x: src/ui/x.tsx: imports ./missing, which is not a file of the registry",
      "x: src/ui/x.tsx: imports @/registry/ui/nowhere, which no item provides",
      "x: src/ui/x.tsx: imports unversioned, which has no version: name it in the item's dependencies",
      "gone: src/ui/gone.tsx: not found",
      "gone: /frameworks/react/base/files must have at least 1 item",
      expect.stringMatching(/^bad: \/type /),
      "nameless: /version is required",
    ])
  })
})

/** Solid's two bases on two majors of `solid-sonner`: Ark UI on Solid 1, ui-sdk on Solid 2. */
const SOLID = {
  "package.json": JSON.stringify({
    dependencies: { clsx: "^2.1.1", "solid-sonner": "0.3.3" },
  }),
  "bases/solid-uisdk/package.json": JSON.stringify({
    dependencies: { "solid-sonner": "^1.0.0", "@ui-sdk/solid": "^0.4.0" },
  }),
  "src/lib/utils.ts": 'import clsx from "clsx"\nexport const join = clsx\n',
  "src/lib/toaster.ts": [
    'import clsx from "clsx"',
    'import { toast } from "solid-sonner"',
    "export const show = [clsx, toast]",
    "",
  ].join("\n"),
  "bases/solid-ark/ui/toast.tsx":
    'import { Toaster } from "solid-sonner"\nexport const Toast = Toaster\n',
  "bases/solid-uisdk/ui/toast.tsx": [
    'import { Toaster } from "solid-sonner"',
    'import { Portal } from "@ui-sdk/solid"',
    "export const Toast = [Toaster, Portal]",
    "",
  ].join("\n"),
}

const SOLID_SOURCE: SourceRegistry = {
  items: [
    {
      name: "toast",
      type: "component",
      version: "1.0.0",
      files: ["src/lib/utils.ts", "src/lib/toaster.ts"],
      frameworks: {
        solid: {
          ark: { files: ["bases/solid-ark/ui/toast.tsx"] },
          uisdk: { files: ["bases/solid-uisdk/ui/toast.tsx"] },
        },
      },
    },
  ],
}

describe("the icon placeholder in a source registry", () => {
  const PLACEHOLDER = {
    "src/lib/icons/icon-placeholder.tsx":
      "export const IconPlaceholder = () => null\nexport const ICONS = {}\n",
    "src/lib/icons/angular.ts": "export class IconPlaceholder {}\n",
  }
  const items = (more: SourceRegistry["items"]): SourceRegistry => ({
    items: [
      {
        name: "icon-placeholder",
        type: "lib",
        version: "1.0.0",
        files: [
          "src/lib/icons/icon-placeholder.tsx",
          "src/lib/icons/angular.ts",
        ],
      },
      ...more,
    ],
  })

  it("makes no item depend on the placeholder for its own import, which the installer drops", () => {
    const at = sources("placeholder-import", {
      ...PLACEHOLDER,
      "src/ui/close.tsx":
        'import { IconPlaceholder } from "../lib/icons/icon-placeholder"\nexport const C = () => <IconPlaceholder lucide="X" tabler="X" hugeicons="X" phosphor="X" remixicon="X" />\n',
      "src/ui/close.ts":
        'import { IconPlaceholder } from "@/registry/lib/icons/angular"\nexport const template = `<svg iconPlaceholder lucide="X" tabler="X" hugeicons="X" phosphor="X" remixicon="X"></svg>`\n',
      "src/ui/both.tsx":
        'import { ICONS, IconPlaceholder } from "../lib/icons/angular"\nexport const B = ICONS\n',
    })
    const built = buildRegistry(
      items([
        {
          name: "close",
          type: "component",
          version: "1.0.0",
          files: ["src/ui/close.tsx"],
        },
        {
          name: "close-ng",
          type: "component",
          version: "1.0.0",
          files: ["src/ui/close.ts"],
        },
        {
          name: "both",
          type: "component",
          version: "1.0.0",
          files: ["src/ui/both.tsx"],
        },
      ]),
      at
    )
    expect(built.problems).toEqual([])
    expect(built.items[1]).not.toHaveProperty("registryDependencies")
    expect(built.items[2]).not.toHaveProperty("registryDependencies")
    // A file that imports more from it needs it.
    expect(built.items[3]!.registryDependencies).toEqual(["icon-placeholder"])
  })

  it("reports each placeholder the installer cannot resolve, by source and line, unless the item keeps it", () => {
    const at = sources("placeholder-problems", {
      ...PLACEHOLDER,
      "src/ui/menu.tsx":
        'import { IconPlaceholder } from "../lib/icons/icon-placeholder"\n\nexport const M = () => <IconPlaceholder {...item.icon} />\n',
      "src/ui/x.tsx":
        'import { IconPlaceholder } from "../lib/icons/icon-placeholder"\nexport const X = () => <IconPlaceholder lucide="XIcon" />\n',
    })
    const built = buildRegistry(
      items([
        {
          name: "menu",
          type: "component",
          version: "1.0.0",
          files: ["src/ui/menu.tsx"],
        },
        {
          name: "kept",
          type: "component",
          version: "1.0.0",
          registryDependencies: ["icon-placeholder"],
          files: ["src/ui/menu.tsx"],
        },
        {
          name: "x",
          type: "component",
          version: "1.0.0",
          frameworks: {
            react: {
              base: {
                files: ["src/ui/x.tsx"],
                registryDependencies: ["icon-placeholder"],
              },
            },
          },
        },
      ]),
      at
    )
    expect(built.problems).toEqual([
      "menu: src/ui/menu.tsx:3: an <IconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder",
      "x: src/ui/x.tsx:2: an <IconPlaceholder> names no icon for tabler, hugeicons, phosphor, remixicon",
    ])
  })
})

describe("ranges per framework and base", () => {
  it("takes a base's range from its own package.json, else the registry's", () => {
    const built = buildRegistry(SOLID_SOURCE, sources("solid", SOLID))
    expect(built.problems).toEqual([])
    const toast = built.items[0]!
    // A range every base shares is the item's; one that differs is each base's.
    expect(toast.dependencies).toEqual({ clsx: "^2.1.1" })
    expect(toast.frameworks!.solid!.ark!.dependencies).toEqual({
      "solid-sonner": "0.3.3",
    })
    expect(toast.frameworks!.solid!.uisdk!.dependencies).toEqual({
      "@ui-sdk/solid": "^0.4.0",
      "solid-sonner": "^1.0.0",
    })
  })

  it("asks the range with the framework and base for a base's files, a name-only callback still serving", () => {
    const at = sources("solid-asked", SOLID)
    const asked: string[] = []
    const built = buildRegistry(SOLID_SOURCE, at, (name, combination) => {
      asked.push(
        combination === undefined
          ? name
          : `${name} ${combination.framework}/${combination.base}`
      )
      return "^1.0.0"
    })
    expect(built.problems).toEqual([])
    expect([...new Set(asked)].sort()).toEqual([
      "@ui-sdk/solid solid/uisdk",
      "clsx solid/ark",
      "clsx solid/uisdk",
      "solid-sonner solid/ark",
      "solid-sonner solid/uisdk",
    ])
    // One range everywhere: every package is the item's, and each base keeps what its files import.
    const toast = built.items[0]!
    expect(toast.dependencies).toEqual({
      clsx: "^1.0.0",
      "solid-sonner": "^1.0.0",
    })
    expect(toast.frameworks!.solid!.ark!.dependencies).toEqual({
      "solid-sonner": "^1.0.0",
    })
    const nameOnly = buildRegistry(SOLID_SOURCE, at, (name) =>
      name === "clsx" ? "^2.1.1" : "^0.3.0"
    )
    expect(nameOnly.problems).toEqual([])
    expect(nameOnly.items[0]!.dependencies).toEqual({
      clsx: "^2.1.1",
      "solid-sonner": "^0.3.0",
    })
  })

  it("keeps the range a base declares, and names the base a range is missing for", () => {
    const at = sources("solid-declared", SOLID)
    const declared = buildRegistry(
      {
        items: [
          {
            ...SOLID_SOURCE.items[0]!,
            frameworks: {
              solid: {
                ark: {
                  files: ["bases/solid-ark/ui/toast.tsx"],
                  dependencies: { "solid-sonner": "0.3.4" },
                },
                uisdk: { files: ["bases/solid-uisdk/ui/toast.tsx"] },
              },
            },
          },
        ],
      },
      at
    )
    expect(declared.problems).toEqual([])
    expect(declared.items[0]!.frameworks!.solid!.ark!.dependencies).toEqual({
      "solid-sonner": "0.3.4",
    })
    const missing = buildRegistry(SOLID_SOURCE, at, (name, combination) =>
      combination?.base === "uisdk" || name === "clsx" ? "^1.0.0" : undefined
    )
    expect(missing.problems).toEqual([
      "toast: bases/solid-ark/ui/toast.tsx: imports solid-sonner, which has no version: name it in the item's dependencies",
      "toast: src/lib/toaster.ts: imports solid-sonner, which has no version for solid/ark: name it in the item's dependencies",
    ])
  })
})

describe("KRN-DX-034 another registry's items, installed where the registry is written", () => {
  const SHADCN = {
    ui: "@/components/ui",
    lib: "@/lib",
    component: "@/components",
    hook: "@/hooks",
  }
  const locked = (items: Record<string, string[]>) =>
    JSON.stringify({
      lockfileVersion: 1,
      items: Object.fromEntries(
        Object.entries(items).map(([name, files]) => [
          name,
          {
            registry: "https://ui.kirana.style/r/{name}.json",
            version: "1.0.0",
            files: Object.fromEntries(
              files.map((file) => [
                file,
                { source: hashOf(file), written: hashOf(file) },
              ])
            ),
          },
        ])
      ),
    })
  const FRAME = {
    "package.json": JSON.stringify({ dependencies: { react: "^19.0.0" } }),
    "tsconfig.json": JSON.stringify({
      compilerOptions: { paths: { "@/*": ["./src/*"] } },
    }),
    "kirana-style.lock.json": locked({
      "@kirana/kbd": ["src/components/ui/kbd.tsx"],
      "@kirana/button": [
        "src/components/ui/button.tsx",
        "src/components/ui/button.styles.ts",
      ],
      "@kirana/kit": ["src/lib/kit/index.ts", "kirana.config.ts"],
      "@kirana/hero": ["src/components/hero.vue"],
    }),
    "src/components/toc.tsx": [
      'import { Kbd } from "@/components/ui/kbd"',
      'import { Button } from "./ui/button"',
      'import { kit } from "@/registry/lib/kit"',
      'import Hero from "@/components/hero.vue"',
      'import { site } from "@/components/site/header"',
      'import { toc } from "./ui/toc.styles"',
      "export const Toc = () => null",
      "",
    ].join("\n"),
    "src/components/ui/toc.styles.ts": [
      'import { css } from "@kirana-style/core"',
      'import { button } from "./button.styles"',
      "export const toc = css({ color: String(button) })",
      "",
    ].join("\n"),
  }
  const TOC: SourceRegistry = {
    items: [
      {
        name: "toc",
        type: "component",
        version: "1.0.0",
        styles: ["src/components/ui/toc.styles.ts"],
        files: ["src/components/toc.tsx"],
      },
    ],
  }

  it("places each installed file by the project's aliases, the deepest folder first", () => {
    const at = sources("installed", FRAME)
    const installed = installedFrom(at, SHADCN)!
    expect(installed.items.get("src/components/ui/kbd.tsx")).toBe("@kirana/kbd")
    expect(installed.folders).toEqual([
      { type: "ui", alias: "@/components/ui", prefix: "src/components/ui/" },
      { type: "component", alias: "@/components", prefix: "src/components/" },
      { type: "hook", alias: "@/hooks", prefix: "src/hooks/" },
      { type: "lib", alias: "@/lib", prefix: "src/lib/" },
    ])
  })

  it("reads nothing where nothing is installed, and skips an alias no tsconfig path maps", () => {
    expect(installedFrom(sources("none-installed", {}), SHADCN)).toBeUndefined()
    const at = sources("unmapped", {
      "tsconfig.json": JSON.stringify({
        compilerOptions: { paths: { "~/*": ["./*"] } },
      }),
      "kirana-style.lock.json": locked({ "@kirana/kbd": ["ui/kbd.tsx"] }),
    })
    // `~` is the root itself; `@/lib` is no path of this tsconfig.
    expect(installedFrom(at, { ui: "~", lib: "@/lib" })!.folders).toEqual([
      { type: "ui", alias: "~", prefix: "" },
    ])
  })

  it("writes an import of an installed file as the registry's own, and names its item in full", () => {
    const at = sources("frame", FRAME)
    const built = buildRegistry(
      TOC,
      at,
      versionsFrom(at),
      installedFrom(at, SHADCN)
    )
    expect(built.problems).toEqual([])
    const [toc] = built.items
    expect(toc!.registryDependencies).toEqual([
      "@kirana/button",
      "@kirana/hero",
      "@kirana/kbd",
      "@kirana/kit",
    ])
    expect(toc!.files![0]!.content.split("\n").slice(0, 6)).toEqual([
      // The project's alias, a relative path and the registry's own alias all name the place.
      'import { Kbd } from "@/registry/ui/kbd"',
      'import { Button } from "@/registry/ui/button"',
      'import { kit } from "@/registry/lib/kit"',
      // A specifier that names its extension keeps it.
      'import Hero from "@/registry/component/hero.vue"',
      // An alias for a file nothing installed is the project's own, left as written.
      'import { site } from "@/components/site/header"',
      'import { toc } from "@/registry/ui/toc.styles"',
    ])
    // A file of the same type and folder as the installed one is imported beside it.
    expect(toc!.styles![0]!.content).toContain(
      'import { button } from "./button.styles"'
    )
  })

  it("makes no item depend on another registry's placeholder, whose import installation drops", () => {
    const icon = (from: string, props: string) =>
      `import { IconPlaceholder } from "${from}"\nexport const Next = () => <IconPlaceholder ${props} />\n`
    const drawn =
      'lucide="ChevronRightIcon" tabler="IconChevronRight" hugeicons="ArrowRight01Icon" phosphor="CaretRightIcon" remixicon="RiArrowRightSLine"'
    const at = sources("foreign-placeholder", {
      "tsconfig.json": FRAME["tsconfig.json"],
      "kirana-style.lock.json": locked({
        "@kirana/icon-placeholder": ["src/lib/icons/icon-placeholder.tsx"],
      }),
      "src/lib/icons/icon-placeholder.tsx": "",
      "src/components/alias.tsx": icon("@/lib/icons/icon-placeholder", drawn),
      "src/components/beside.tsx": icon("../lib/icons/icon-placeholder", drawn),
      "src/components/spread.tsx": icon(
        "@/lib/icons/icon-placeholder",
        "{...icon}"
      ),
    })
    const build = (name: string, registryDependencies?: string[]) =>
      buildRegistry(
        {
          items: [
            {
              name,
              type: "component",
              version: "1.0.0",
              files: [`src/components/${name}.tsx`],
              ...(registryDependencies ? { registryDependencies } : {}),
            },
          ],
        },
        at,
        versionsFrom(at),
        installedFrom(at, SHADCN)
      )
    for (const name of ["alias", "beside"]) {
      const { items, problems } = build(name)
      expect(problems).toEqual([])
      expect(items[0]!.registryDependencies).toBeUndefined()
      expect(items[0]!.files![0]!.content).toContain(
        'from "@/registry/lib/icons/icon-placeholder"'
      )
    }
    // Icons named at run time: a problem, unless the item keeps the placeholder by naming its item.
    expect(build("spread").problems).toEqual([
      expect.stringMatching(
        /^spread: src\/components\/spread\.tsx:2: an <IconPlaceholder> names its icons at run time/
      ),
    ])
    const kept = build("spread", ["@kirana/icon-placeholder"])
    expect(kept.problems).toEqual([])
    expect(kept.items[0]!.registryDependencies).toEqual([
      "@kirana/icon-placeholder",
    ])
  })

  it("still refuses an import no item provides, here or installed", () => {
    const at = sources("frame-broken", {
      ...FRAME,
      "src/components/toc.tsx": [
        // Installed, but under no alias: no project could import it.
        'import config from "../../kirana.config"',
        'import { gone } from "@/registry/ui/gone"',
        // A type the project has no alias for.
        'import { page } from "@/registry/page/home"',
        "export const Toc = () => null",
        "",
      ].join("\n"),
    })
    const built = buildRegistry(
      {
        items: [
          {
            name: "toc",
            type: "component",
            version: "1.0.0",
            files: ["src/components/toc.tsx"],
          },
        ],
      },
      at,
      versionsFrom(at),
      installedFrom(at, SHADCN)
    )
    expect(built.problems).toEqual([
      "toc: src/components/toc.tsx: imports ../../kirana.config, which is not a file of the registry",
      "toc: src/components/toc.tsx: imports @/registry/ui/gone, which no item provides",
      "toc: src/components/toc.tsx: imports @/registry/page/home, which no item provides",
    ])
  })

  it("is read by ui build from the lockfile beside the source, and a lockfile it cannot read stops it", async () => {
    const run = async (cwd: string) => {
      let out = ""
      const code = await runBuild([], cwd, (text) => {
        out += text
      })
      return { code, out }
    }
    const at = sources("frame-cli", {
      ...FRAME,
      "registry.json": JSON.stringify(TOC),
    })
    expect(await run(at)).toEqual({
      code: 0,
      out: "build: 1 item(s) and the index in public/r\n",
    })
    const toc = JSON.parse(
      readFileSync(path.join(at, "public/r/toc.json"), "utf8")
    )
    expect(toc.registryDependencies).toContain("@kirana/kbd")
    const broken = sources("frame-cli-broken", {
      ...FRAME,
      "registry.json": JSON.stringify(TOC),
      "kirana-style.lock.json": "{",
    })
    const failed = await run(broken)
    expect(failed.code).toBe(1)
    expect(failed.out).toMatch(/^kirana-style\.lock\.json: not JSON: /)
    expect(existsSync(path.join(broken, "public/r"))).toBe(false)
  })
})

describe("KRN-DX-034 versionsFrom", () => {
  it("reads the registry's package.json, a catalog from the workspace above", () => {
    const workspace = sources("workspace", {
      "package.json": JSON.stringify({
        workspaces: { catalog: { clsx: "^2.1.1" } },
      }),
      "registry/package.json": JSON.stringify({
        devDependencies: { a: "^1.0.0", b: "^0.1.0" },
        peerDependencies: { b: "^1.0.0" },
        dependencies: { clsx: "catalog:", missing: "catalog:" },
      }),
    })
    const versions = versionsFrom(path.join(workspace, "registry"))
    expect(versions("a")).toBe("^1.0.0")
    expect(versions("b")).toBe("^1.0.0")
    expect(versions("clsx")).toBe("^2.1.1")
    expect(versions("missing")).toBeUndefined()
    expect(versions("absent")).toBeUndefined()
    const bun = sources("bun-catalog", {
      "package.json": JSON.stringify({
        catalog: { zod: "^4.0.0" },
        dependencies: { zod: "catalog:" },
      }),
    })
    expect(versionsFrom(bun)("zod")).toBe("^4.0.0")
  })

  it("reads a base's package.json first, else the registry's, and named catalogs", () => {
    const workspace = sources("workspace-bases", {
      "package.json": JSON.stringify({
        workspaces: {
          catalog: { "solid-js": "^1.9.0" },
          catalogs: { solid2: { "solid-js": "^2.0.0" } },
        },
      }),
      "registry/package.json": JSON.stringify({
        dependencies: { "solid-js": "catalog:", clsx: "^2.1.1" },
      }),
      "registry/bases/solid-uisdk/package.json": JSON.stringify({
        dependencies: { "solid-js": "catalog:solid2", gone: "catalog:other" },
      }),
    })
    const versions = versionsFrom(path.join(workspace, "registry"))
    const uisdk = { framework: "solid", base: "uisdk" } as const
    expect(versions("solid-js", uisdk)).toBe("^2.0.0")
    expect(versions("solid-js", uisdk)).toBe("^2.0.0")
    expect(versions("solid-js", { framework: "solid", base: "ark" })).toBe(
      "^1.9.0"
    )
    expect(versions("solid-js")).toBe("^1.9.0")
    expect(versions("clsx", uisdk)).toBe("^2.1.1")
    expect(versions("gone", uisdk)).toBeUndefined()
    // Named catalogs alone: the default one is empty.
    const named = sources("named-catalogs", {
      "package.json": JSON.stringify({
        catalogs: { one: { zod: "^4.0.0" } },
        dependencies: {
          zod: "catalog:one",
          clsx: "catalog:",
          a: "catalog:two",
        },
      }),
    })
    expect(versionsFrom(named)("zod")).toBe("^4.0.0")
    expect(versionsFrom(named)("clsx")).toBeUndefined()
    const only = sources("default-catalog", {
      "package.json": JSON.stringify({
        catalog: { zod: "^4.0.0" },
        dependencies: { zod: "catalog:x" },
      }),
    })
    expect(versionsFrom(only)("zod")).toBeUndefined()
  })

  it("writes a workspace: range as a package manager publishes it, at the linked package's version", () => {
    const linked = (version?: string) =>
      JSON.stringify({ name: "linked", ...(version ? { version } : {}) })
    const workspace = sources("workspace-ranges", {
      "node_modules/@acme/core/package.json": linked("0.3.1"),
      "node_modules/unversioned/package.json": linked(),
      "registry/node_modules/@acme/react/package.json": linked("0.4.0"),
      "registry/package.json": JSON.stringify({
        devDependencies: {
          "@acme/core": "workspace:*",
          "@acme/react": "workspace:^",
          ranged: "workspace:>=1.2.0 <2",
          unversioned: "workspace:*",
          unlinked: "workspace:~",
          aliased: "workspace:@acme/core@*",
          placed: "workspace:../packages/placed",
        },
      }),
      "registry/bases/solid-uisdk/package.json": JSON.stringify({
        dependencies: { "@acme/react": "workspace:~" },
      }),
      "registry/bases/solid-uisdk/node_modules/@acme/react/package.json":
        linked("0.5.0"),
    })
    const versions = versionsFrom(path.join(workspace, "registry"))
    // Linked where the registry is, or in a node_modules above it.
    expect(versions("@acme/core")).toBe("0.3.1")
    expect(versions("@acme/react")).toBe("^0.4.0")
    expect(versions("ranged")).toBe(">=1.2.0 <2")
    // A base's own link, and the registry's for a package it does not name.
    const uisdk = { framework: "solid", base: "uisdk" } as const
    expect(versions("@acme/react", uisdk)).toBe("~0.5.0")
    expect(versions("@acme/core", uisdk)).toBe("0.3.1")
    // Nothing to publish: `build` says the package has no version.
    for (const name of ["unversioned", "unlinked", "aliased", "placed"])
      expect(versions(name)).toBeUndefined()
  })

  it("reads nothing where there is no package.json, nor a catalog", () => {
    expect(versionsFrom(path.join(root, "nowhere"))("clsx")).toBeUndefined()
    const lone = sources("lone", {
      "package.json": JSON.stringify({ dependencies: { clsx: "catalog:" } }),
    })
    expect(versionsFrom(lone)("clsx")).toBeUndefined()
  })
})

describe("KRN-DX-034 kirana-style ui build", () => {
  const run = async (args: string[], cwd: string) => {
    let out = ""
    const code = await runBuild(args, cwd, (text) => {
      out += text
    })
    return { code, out }
  }

  it("writes each item and the index, to public/r by default", async () => {
    const at = sources("cli", {
      ...ACME,
      "registry.json": JSON.stringify(ACME_SOURCE),
    })
    expect(await run([], at)).toEqual({
      code: 0,
      out: "build: 3 item(s) and the index in public/r\n",
    })
    const index = JSON.parse(
      readFileSync(path.join(at, "public/r/index.json"), "utf8")
    )
    expect(index.items.map((item: { name: string }) => item.name)).toEqual([
      "utils",
      "button",
      "card",
    ])
    expect(existsSync(path.join(at, "public/r/card.json"))).toBe(true)
    expect((await run(["registry.json", "--out", "."], at)).out).toBe(
      "build: 3 item(s) and the index in .\n"
    )
    expect(existsSync(path.join(at, "button.json"))).toBe(true)
  })

  it("is reached through main, and writes the runtimes the source requires", async () => {
    const requires = { react: { base: "react20" } }
    const at = sources("main", {
      ...ACME,
      "registry.json": JSON.stringify({ ...ACME_SOURCE, requires }),
    })
    let out = ""
    const code = await main(["build", "--out", "dist/r"], at, (text) => {
      out += text
    })
    expect(code).toBe(0)
    expect(out).toBe("build: 3 item(s) and the index in dist/r\n")
    expect(
      JSON.parse(readFileSync(path.join(at, "dist/r/index.json"), "utf8"))
        .requires
    ).toEqual(requires)
  })

  it("writes nothing on a problem", async () => {
    const at = sources("cli-broken", {
      "registry.json": JSON.stringify({
        items: [
          { name: "x", type: "lib", version: "1.0.0", files: ["src/lib/x.ts"] },
        ],
      }),
    })
    expect(await run([], at)).toEqual({
      code: 1,
      out: "x: src/lib/x.ts: not found\nbuild: 1 problem(s), nothing written\n",
    })
    expect(existsSync(path.join(at, "public"))).toBe(false)
  })

  it("refuses a source it cannot read, or one with no items", async () => {
    const at = sources("cli-bad", {
      "registry.json": "{",
      "empty.json": "{}",
    })
    expect((await run([], at)).out).toMatch(/^registry\.json: /)
    expect((await run(["empty.json"], at)).out).toBe(
      "empty.json: lists no items\n"
    )
    // A directory has no relative name from itself: the path is written whole.
    const directory = await run(["."], at)
    expect(directory.code).toBe(1)
    expect(directory.out.startsWith(`${at}: `)).toBe(true)
  })

  it("exits 2 on a malformed command", async () => {
    expect(await run(["--outdir", "x"], root)).toEqual({
      code: 2,
      out: "kirana-style ui build: unknown option --outdir\n",
    })
    expect(await run(["a.json", "b.json"], root)).toEqual({
      code: 2,
      out: "kirana-style ui build takes one source registry\n",
    })
  })
})
