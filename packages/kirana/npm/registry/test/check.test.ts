import { describe, expect, it } from "vite-plus/test"

import { check, hashOf, kindOf } from "../src/check.ts"
import {
  INDEX_SCHEMA,
  ITEM_SCHEMA,
  LOCKFILE_SCHEMA,
  NAMESPACE_PATTERN,
  REFERENCE_PATTERN,
  TEMPLATES_SCHEMA,
} from "../src/schema.ts"
import type { Index, Item, Lockfile, RegistryFile } from "../src/types.ts"
import { validate } from "../src/validate.ts"

const file = (
  path: string,
  type: RegistryFile["type"],
  content: string,
  extra: Partial<RegistryFile> = {}
): RegistryFile => ({ path, type, content, hash: hashOf(content), ...extra })

/** An item with every field: kirana-ui's button, cut down. */
const button: Item = {
  $schema: "https://kirana.style/schema/registry-item.json",
  name: "button",
  type: "component",
  title: "Button",
  description: "A button, in every style.",
  version: "0.1.0",
  kirana: ">=0.3.3 <0.4.0",
  registryDependencies: ["separator", "@kirana/icon-placeholder"],
  dependencies: { lucide: "^1.0.0" },
  axes: ["style", "menuColor"],
  styles: [file("button.styles.ts", "ui", "export const button = {}\n")],
  frameworks: {
    react: {
      base: {
        files: [file("button.tsx", "ui", "export function Button() {}\n")],
        dependencies: { "@base-ui/react": "^1.9.0" },
      },
      aria: { files: [file("button.tsx", "ui", "// aria\n")] },
    },
    vue: {
      ark: { files: [file("button/Button.vue", "ui", "<template />\n")] },
    },
  },
  files: [
    file("kirana.css", "file", "/* reset */\n", { target: "src/kirana.css" }),
  ],
  meta: { slots: ["button"] },
}

describe("KRN-DX-024 the integrity hash", () => {
  it("is sha256- and the base64 SHA-256 of the content's UTF-8 bytes", () => {
    expect(hashOf("")).toBe(
      "sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU="
    )
    expect(hashOf("é")).not.toBe(hashOf("e"))
  })
})

describe("kindOf: which document it is", () => {
  it("reads $schema first, then the shape, and takes anything else for an item", () => {
    expect(kindOf(null)).toBe("item")
    expect(kindOf("text")).toBe("item")
    expect(
      kindOf({ $schema: "https://kirana.style/schema/lockfile.json" })
    ).toBe("lockfile")
    expect(kindOf({ lockfileVersion: 1, items: {} })).toBe("lockfile")
    expect(
      kindOf({ $schema: "https://kirana.style/schema/registry-index.json" })
    ).toBe("index")
    expect(kindOf({ items: [] })).toBe("index")
    expect(kindOf({ $schema: 1, name: "button" })).toBe("item")
  })
})

describe("KRN-DX-021 an item", () => {
  it("is valid with every field", () => {
    expect(check(button)).toEqual({ kind: "item", problems: [] })
  })

  it("needs only its name, type and version", () => {
    expect(
      check({ name: "utils", type: "lib", version: "1.0.0-rc.1+build.5" })
        .problems
    ).toEqual([])
  })

  it("reports schema problems by JSON pointer, and checks no hash until the shape is right", () => {
    const { problems } = check({
      name: "Button",
      type: "widget",
      version: "1",
      frameworks: { qwik: {}, react: {} },
      registryDependencies: ["@Acme/card"],
      styles: [
        { path: "../escape.ts", type: "ui", content: "", hash: "md5-x" },
      ],
    })
    // In document order.
    expect(problems.map((problem) => problem.pointer)).toEqual([
      "/name",
      "/type",
      "/version",
      "/frameworks/qwik",
      "/frameworks/react",
      "/registryDependencies/0",
      "/styles/0/path",
      "/styles/0/hash",
    ])
  })

  it("refuses a file whose hash does not match its content", () => {
    const tampered = structuredClone(button)
    tampered.frameworks!.react!.base!.files[0]!.content =
      "export const evil = 1\n"
    expect(check(tampered).problems).toEqual([
      {
        pointer: "/frameworks/react/base/files/0/hash",
        message: `does not match the content, whose hash is ${hashOf("export const evil = 1\n")}`,
      },
    ])
  })

  it("wants each axis build to replace a file the item installs, its hash checked", () => {
    const item: Item = {
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      files: [file("kit/palettes.ts", "lib", "every\n")],
      styles: [file("kit.styles.ts", "ui", "every\n")],
      flattened: {
        axis: "style",
        builds: {},
        axes: {
          baseColor: {
            stone: [file("kit/palettes.ts", "lib", "stone\n")],
            zinc: [
              file("kit/palettes.ts", "ui", "zinc\n"),
              file("kit/other.ts", "lib", "zinc\n"),
            ],
          },
          theme: {
            blue: [
              file("kit.styles.ts", "ui", "blue\n", { hash: hashOf("red\n") }),
            ],
          },
        },
      },
    }
    expect(check(item).problems).toEqual([
      {
        pointer: "/flattened/axes/baseColor/zinc/0",
        message: "replaces ui kit/palettes.ts, which the item does not install",
      },
      {
        pointer: "/flattened/axes/baseColor/zinc/1",
        message: "replaces lib kit/other.ts, which the item does not install",
      },
      {
        pointer: "/flattened/axes/theme/blue/0/hash",
        message: `does not match the content, whose hash is ${hashOf("blue\n")}`,
      },
    ])
  })

  it("takes axis builds alone, and axis and builds only together", () => {
    const item: Item = {
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      files: [file("kit/palettes.ts", "lib", "every\n")],
      flattened: {
        axes: {
          baseColor: { stone: [file("kit/palettes.ts", "lib", "stone\n")] },
        },
      },
    }
    expect(check(item).problems).toEqual([])
    expect(check({ ...item, flattened: { axis: "style" } }).problems).toEqual([
      { pointer: "/flattened/builds", message: "is required with axis" },
    ])
    expect(check({ ...item, flattened: { builds: {} } }).problems).toEqual([
      { pointer: "/flattened/axis", message: "is required with builds" },
    ])
    expect(check({ ...item, flattened: {} }).problems).toEqual([
      { pointer: "/flattened", message: "must have at least 1 entry" },
    ])
  })

  it("takes an empty build, and files built per base, alone or with an axis", () => {
    const item: Item = {
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      styles: [file("kit/states.ts", "lib", "every base\n")],
      flattened: {
        axis: "style",
        builds: { vega: { base: [], aria: [] } },
        bases: {
          base: [file("kit/kirana.ts", "lib", "base\n")],
          aria: [],
        },
        // A build of a file the item installs for one base alone.
        axes: {
          baseColor: { stone: [file("kit/kirana.ts", "lib", "stone\n")] },
        },
      },
    }
    expect(check(item).problems).toEqual([])
    const { axis: _, builds: __, ...alone } = item.flattened!
    expect(check({ ...item, flattened: alone }).problems).toEqual([])
    expect(
      check({ ...item, flattened: { bases: { "Not A Base": [] } } }).problems
    ).toEqual([
      {
        pointer: "/flattened/bases/Not A Base",
        message: "is not allowed here",
      },
    ])
    expect(
      check({
        ...item,
        flattened: {
          bases: {
            base: [
              file("kit/kirana.ts", "lib", "base\n", { hash: hashOf("x\n") }),
            ],
          },
        },
      }).problems
    ).toEqual([
      {
        pointer: "/flattened/bases/base/0/hash",
        message: `does not match the content, whose hash is ${hashOf("base\n")}`,
      },
    ])
  })

  it("takes a build and the files built per base for one framework's markup on a base", () => {
    const item: Item = {
      name: "kit",
      type: "lib",
      version: "1.0.0",
      styles: [file("kit/states.ts", "lib", "every base\n")],
      flattened: {
        axis: "style",
        builds: {
          vega: { "vue/kirana": [], kirana: [] },
        },
        bases: {
          "react/kirana": [
            file("kit/kirana.ts", "lib", "react\n", { hash: hashOf("x\n") }),
          ],
          kirana: [],
        },
      },
    }
    expect(check(item).problems).toEqual([
      {
        pointer: "/flattened/bases/react~1kirana/0/hash",
        message: `does not match the content, whose hash is ${hashOf("react\n")}`,
      },
    ])
    expect(
      check({
        ...item,
        flattened: { bases: { "qwik/kirana": [], "react/": [] } },
      }).problems
    ).toEqual([
      {
        pointer: "/flattened/bases/qwik~1kirana",
        message: "is not allowed here",
      },
      { pointer: "/flattened/bases/react~1", message: "is not allowed here" },
    ])
  })

  it("wants a target on a file of type file, and on no other", () => {
    const item: Item = {
      name: "setup",
      type: "lib",
      version: "1.0.0",
      files: [
        file("globals.css", "file", ""),
        file("utils.ts", "lib", "", { target: "src/utils.ts" }),
      ],
    }
    expect(check(item).problems).toEqual([
      {
        pointer: "/files/0/target",
        message: "is required for a file of type file",
      },
      {
        pointer: "/files/1/target",
        message:
          "is only for a file of type file; a lib installs under its alias",
      },
    ])
  })

  it("wants a font on a font item, on no other, from a package it lists, and axis items for its values", () => {
    const lora: Item = {
      name: "font-lora",
      type: "font",
      version: "1.0.0",
      dependencies: { "@fontsource-variable/lora": "^5.2.0" },
      font: {
        family: "'Lora Variable', serif",
        import: "@fontsource-variable/lora/wght.css",
      },
    }
    expect(check(lora).problems).toEqual([])
    expect(
      check({ ...lora, font: { ...lora.font!, import: "lora" } }).problems
    ).toEqual([
      {
        pointer: "/font/import",
        message: "is in lora, which dependencies does not list",
      },
    ])
    expect(
      check({ ...lora, font: { family: "x", import: "Not A Package" } })
        .problems
    ).toEqual([expect.objectContaining({ pointer: "/font/import" })])
    const { dependencies: __, ...unlisted } = lora
    expect(check(unlisted).problems).toEqual([
      expect.objectContaining({ pointer: "/font/import" }),
    ])
    const { font: _, ...bare } = lora
    expect(check(bare).problems).toEqual([
      { pointer: "/font", message: "is required for a font item" },
    ])
    expect(check({ ...lora, type: "lib" }).problems).toEqual([
      {
        pointer: "/font",
        message: "is only for a font item; this one is a lib",
      },
    ])
    const kit: Item = {
      name: "kit",
      type: "design-system",
      version: "1.0.0",
      design: {
        axes: {
          font: {
            attribute: "data-font",
            values: ["inter", "lora"],
            items: { lora: "font-lora", serif: "@fonts/font-serif" },
          },
        },
      },
    }
    expect(check(kit).problems).toEqual([
      {
        pointer: "/design/axes/font/items/serif",
        message:
          "names an item for serif, which is not one of the axis's values",
      },
    ])
  })
})

describe("an item's package names, ranges and paths, which reach a command line", () => {
  const item = (
    dependencies: Record<string, string>,
    files: RegistryFile[] = []
  ): Item => ({
    name: "card",
    type: "component",
    version: "1.0.0",
    dependencies,
    files,
  })
  const problems = (document: Item) => check(document).problems

  it("takes a name as npm takes a new one, and refuses any other, naming the character", () => {
    const names = [
      "react",
      "@base-ui/react",
      "@fontsource-variable/lora",
      "react-aria-components",
      "solid-sonner",
      "@kirana-ui/react",
      "date-fns",
      "lodash.debounce",
      "a_b~c",
      "3d",
      "x".repeat(214),
    ]
    expect(
      problems(item(Object.fromEntries(names.map((name) => [name, "1.0.0"]))))
    ).toEqual([])
    for (const character of [
      ";",
      "$",
      "`",
      "'",
      '"',
      " ",
      "&",
      "|",
      ">",
      "(",
      "\\",
      "\n",
      "A",
    ])
      expect(problems(item({ [`x${character}y`]: "1.0.0" }))).toEqual([
        {
          pointer: `/dependencies/x${character}y`,
          message: `its name must not hold ${JSON.stringify(character)}`,
        },
      ])
    // Characters it may hold, where it may not: a name starts with a letter or a digit, has one
    // scope, and is at most 214 characters.
    for (const name of [".x", "_x", "-x", "@x", "@a/b/c", "x".repeat(215), ""])
      expect(problems(item({ [name]: "1.0.0" }))[0]!.message).toMatch(
        /^its name must match \^/
      )
  })

  it("takes the ranges registries write, and refuses a character a shell reads beyond the range operators", () => {
    const ranges = [
      "^1.9.0",
      "1.0.0",
      "0.1.0-beta.3",
      "~1.2",
      ">=1.2.0 <2",
      "1.x || 2.x",
      "*",
      "latest",
      "workspace:*",
      "workspace:^",
      "catalog:",
      "catalog:solid2",
      "npm:typescript@6.0.3",
      "npm:@scope/name@^1",
      "1.0.0+build.5",
    ]
    expect(
      problems(
        item(
          Object.fromEntries(ranges.map((range, index) => [`p${index}`, range]))
        )
      )
    ).toEqual([])
    for (const character of [
      "$",
      "`",
      ";",
      "&",
      '"',
      "'",
      "\\",
      "(",
      ")",
      "!",
      "%",
      "#",
      "\n",
    ])
      expect(problems(item({ x: `1.0.0${character}` }))).toEqual([
        {
          pointer: "/dependencies/x",
          message: `must not hold ${JSON.stringify(character)}`,
        },
      ])
    expect(problems(item({ x: "" }))[0]!.message).toMatch(/^must match /)
  })

  it("takes the paths of route folders, and refuses a character a shell reads, an option, and a way out", () => {
    const paths = [
      "button.tsx",
      "kit/axes.ts",
      "button/Button.vue",
      "app/[slug]/page.tsx",
      "app/[[...slug]]/page.tsx",
      "app/(marketing)/layout.tsx",
      "routes/(app)/[id]/+layout.ts",
      "routes/+page.svelte",
      "app/@modal/default.tsx",
      "_components/a-b_c.d+e.ts",
    ]
    const at = (where: string, target?: string) =>
      file(
        where,
        target === undefined ? "ui" : "file",
        "x",
        target === undefined ? {} : { target }
      )
    expect(
      problems(
        item(
          {},
          paths.map((where) => at(where))
        )
      )
    ).toEqual([])
    expect(
      problems(
        item(
          {},
          paths.map((where) => at("x.ts", where))
        )
      )
    ).toEqual([])
    for (const character of [
      "$",
      "`",
      '"',
      "'",
      ";",
      " ",
      "&",
      "|",
      "<",
      "\\",
      "*",
      "?",
      "{",
      "%",
      "!",
      "=",
      "~",
      "#",
      "\n",
    ]) {
      expect(problems(item({}, [at(`a${character}b.ts`)]))).toEqual([
        {
          pointer: "/files/0/path",
          message: `must not hold ${JSON.stringify(character)}`,
        },
      ])
      expect(problems(item({}, [at("x.ts", `src/a${character}b.ts`)]))).toEqual(
        [
          {
            pointer: "/files/0/target",
            message: `must not hold ${JSON.stringify(character)}`,
          },
        ]
      )
    }
    for (const where of [
      "-x.ts",
      "--plugin",
      "/etc/x",
      "../x",
      "a/../../x",
      "a/..",
    ])
      expect(problems(item({}, [at(where)]))[0]).toMatchObject({
        pointer: "/files/0/path",
        message: expect.stringMatching(/^must match \^/),
      })
  })
})

describe("an item's icon placeholders", () => {
  const spread =
    'import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"\nexport const M = () => <IconPlaceholder {...item.icon} />\n'
  const item: Item = {
    name: "menu",
    type: "component",
    version: "1.0.0",
    files: [file("menu.tsx", "ui", spread)],
    frameworks: {
      react: {
        base: {
          files: [file("menu-base.tsx", "ui", spread)],
          registryDependencies: ["icon-placeholder"],
        },
      },
      vue: {
        ark: {
          files: [
            file(
              "Menu.vue",
              "ui",
              '<template>\n  <IconPlaceholder lucide="XIcon" />\n</template>\n'
            ),
          ],
        },
      },
    },
  }

  it("reports each one the installer cannot resolve, at its file's content and line", () => {
    expect(check(item).problems).toEqual([
      {
        pointer: "/files/0/content",
        message:
          "line 2: an <IconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder",
      },
      {
        pointer: "/frameworks/vue/ark/files/0/content",
        message:
          "line 2: an <IconPlaceholder> names no icon for tabler, hugeicons, phosphor, remixicon",
      },
    ])
  })

  it("lets an item keep them by depending on icon-placeholder, and leaves them out on request", () => {
    expect(
      check({ ...item, registryDependencies: ["@kit/icon-placeholder"] })
        .problems
    ).toHaveLength(1)
    expect(check({ ...item, name: "icon-placeholder" }).problems).toHaveLength(
      1
    )
    expect(check(item, { icons: false }).problems).toEqual([])
  })
})

describe("KRN-DX-022 an index", () => {
  it("lists items with their frameworks and bases", () => {
    const index: Index = {
      name: "Kirana UI",
      homepage: "https://ui.kirana.style",
      items: [
        {
          name: "button",
          type: "component",
          title: "Button",
          description: "A button.",
          version: "0.1.0",
          frameworks: { react: ["base", "aria"], vue: ["ark"] },
        },
      ],
    }
    expect(check(index)).toEqual({ kind: "index", problems: [] })
    expect(
      check({
        items: [
          {
            name: "x",
            type: "component",
            version: "0.1.0",
            frameworks: { react: [] },
          },
        ],
      }).problems
    ).toEqual([
      {
        pointer: "/items/0/frameworks/react",
        message: "must have at least 1 item",
      },
    ])
  })

  it("names a default base per framework, one an item lists for it", () => {
    const items: Index["items"] = [
      {
        name: "button",
        type: "component",
        version: "0.1.0",
        frameworks: { react: ["base", "kirana"], angular: ["kirana"] },
      },
      { name: "utils", type: "lib", version: "0.1.0" },
    ]
    expect(
      check({ defaultBase: { react: "kirana", angular: "kirana" }, items })
    ).toEqual({ kind: "index", problems: [] })
    expect(
      check({ defaultBase: { react: "aria", vue: "kirana" }, items }).problems
    ).toEqual([
      {
        pointer: "/defaultBase/react",
        message: "names aria, which no item has for react",
      },
      {
        pointer: "/defaultBase/vue",
        message: "names kirana, which no item has for vue",
      },
    ])
    // The schema first: a framework it does not know, a base that is not a name.
    expect(
      check({ defaultBase: { qwik: "kirana", react: "Kirana" }, items })
        .problems
    ).toEqual([
      { pointer: "/defaultBase/qwik", message: "is not allowed here" },
      expect.objectContaining({ pointer: "/defaultBase/react" }),
    ])
  })

  it("names the runtime bases need per framework, for bases an item lists", () => {
    const items: Index["items"] = [
      {
        name: "dialog",
        type: "component",
        version: "0.1.0",
        frameworks: { solid: ["ark", "uisdk"] },
      },
    ]
    expect(
      check({ requires: { solid: { uisdk: "solid2", ark: "solid1" } }, items })
    ).toEqual({ kind: "index", problems: [] })
    expect(
      check({
        requires: { solid: { kirana: "solid2" }, vue: { ark: "vue4" } },
        items,
      }).problems
    ).toEqual([
      {
        pointer: "/requires/solid/kirana",
        message: "is for kirana, which no item has for solid",
      },
      {
        pointer: "/requires/vue/ark",
        message: "is for ark, which no item has for vue",
      },
    ])
    // The schema first: a framework it does not know, a runtime that is not a name, none at all.
    expect(
      check({
        requires: { qwik: {}, solid: { uisdk: "Solid 2" }, react: {} },
        items,
      }).problems
    ).toEqual([
      { pointer: "/requires/qwik", message: "is not allowed here" },
      expect.objectContaining({ pointer: "/requires/solid/uisdk" }),
      expect.objectContaining({ pointer: "/requires/react" }),
    ])
  })
})

describe("a registry's templates", () => {
  it("names a template's framework and runtime, the runtime with its framework", () => {
    const entry = { name: "vite-solid2", file: "vite-solid2.tgz" }
    expect(
      validate(
        {
          templates: [
            { ...entry, framework: "solid", runtime: "solid2" },
            { ...entry, framework: "react" },
          ],
        },
        TEMPLATES_SCHEMA
      )
    ).toEqual([])
    expect(
      validate(
        {
          templates: [
            { ...entry, runtime: "solid2" },
            { ...entry, framework: "qwik", runtime: "Solid 2" },
          ],
        },
        TEMPLATES_SCHEMA
      )
    ).toEqual([
      {
        pointer: "/templates/0/framework",
        message: "is required with runtime",
      },
      expect.objectContaining({ pointer: "/templates/1/framework" }),
      expect.objectContaining({ pointer: "/templates/1/runtime" }),
    ])
  })
})

describe("KRN-DX-025 the lockfile", () => {
  it("records each item by its namespace and name, with both hashes of each file", () => {
    const lockfile: Lockfile = {
      lockfileVersion: 1,
      items: {
        "@kirana/button": {
          registry: "https://ui.kirana.style/r/{name}.json",
          version: "0.1.0",
          framework: "react",
          base: "base",
          design: "k0",
          files: {
            "src/components/ui/button.tsx": {
              source: hashOf("a"),
              written: hashOf("b"),
            },
          },
        },
      },
    }
    expect(check(lockfile)).toEqual({ kind: "lockfile", problems: [] })
    expect(
      check({
        lockfileVersion: 2,
        items: { button: { registry: "", version: "1.0.0", files: {} } },
      }).problems
    ).toEqual([
      { pointer: "/lockfileVersion", message: "must be 1" },
      { pointer: "/items/button", message: "is not allowed here" },
    ])
  })
})

describe("the schemas", () => {
  it("are JSON documents with their own ids, in the subset the checks read", () => {
    for (const schema of [ITEM_SCHEMA, INDEX_SCHEMA, LOCKFILE_SCHEMA]) {
      expect(JSON.parse(JSON.stringify(schema))).toEqual(schema)
      expect(schema.$id).toMatch(/^https:\/\/kirana\.style\/schema\/.+\.json$/)
    }
  })

  it("name namespaces and references as the commands read them", () => {
    expect(NAMESPACE_PATTERN.test("@acme")).toBe(true)
    expect(NAMESPACE_PATTERN.test("acme")).toBe(false)
    expect(REFERENCE_PATTERN.test("@acme/date-picker")).toBe(true)
    expect(REFERENCE_PATTERN.test("button")).toBe(true)
    expect(REFERENCE_PATTERN.test("@acme/")).toBe(false)
  })
})
