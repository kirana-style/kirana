/**
 * The component registry's documents as JSON Schema (draft 2020-12): an item, a registry's index and
 * a project's lockfile (KRN-DX-021 – KRN-DX-025, D-107). Other tools and editors check documents with
 * them; this package checks them with its own reading of the same objects (`validate.ts`), so the
 * format has one definition. They keep to the keywords `validate.ts` reads.
 */

/** A schema: a JSON Schema object, in the subset `validate.ts` implements. */
export type Schema = {
  $id?: string | undefined
  $schema?: string | undefined
  $ref?: string | undefined
  $defs?: Record<string, Schema> | undefined
  title?: string | undefined
  description?: string | undefined
  type?: "object" | "array" | "string" | "integer" | "boolean" | undefined
  properties?: Record<string, Schema> | undefined
  patternProperties?: Record<string, Schema> | undefined
  propertyNames?: Schema | undefined
  additionalProperties?: false | Schema | undefined
  required?: readonly string[] | undefined
  /** Each property's companions: when it is present, they must be too. */
  dependentRequired?: Readonly<Record<string, readonly string[]>> | undefined
  minProperties?: number | undefined
  items?: Schema | undefined
  minItems?: number | undefined
  /** No item of the array is written twice. */
  uniqueItems?: true | undefined
  enum?: readonly string[] | undefined
  const?: string | number | undefined
  pattern?: string | undefined
  minLength?: number | undefined
  anyOf?: readonly Schema[] | undefined
}

const DIALECT = "https://json-schema.org/draft/2020-12/schema"
const BASE = "https://kirana.style/schema"

/** A lower-case, hyphenated name: an item's, a base's, a namespace's after its `@`. */
const NAME = "[a-z0-9]+(-[a-z0-9]+)*"
/** The name of a module's export. */
const IDENTIFIER = "^[A-Za-z_$][\\w$]*$"
/**
 * The characters a path's segment holds: those of the routers' file names, Next's `[slug]`,
 * `(group)` and `@slot`, SvelteKit's `+page` and `[id=matcher]`, React Router's and TanStack
 * Router's `$id` and TanStack's `{-$locale}` and `-components`. No program `ui add` starts reads
 * them through a shell but cmd.exe, which `cmdWord` quotes them for; the characters it cannot keep
 * whole (`"`, `%`, `!`) are left out with the rest.
 */
const PATH_CHARACTERS = "A-Za-z0-9@._+()\\[\\]{}$=~-"
/** A segment, which does not end in a dot: Windows drops one, and `.` and `..` are not files. */
const SEGMENT = `[${PATH_CHARACTERS}]*[${PATH_CHARACTERS.replace(".", "")}]`
/** A word as any case writes it, for a pattern, which has no flags. */
const anyCase = (word: string) =>
  word.replace(/[a-z]/g, (letter) => `[${letter.toUpperCase()}${letter}]`)
/** The names Windows keeps for its devices, with any extension: `nul.tsx` is the device too. */
const DEVICE = `(${[
  ...["con", "prn", "aux", "nul", "conin$", "conout$", "clock$"].map(anyCase),
  `${anyCase("com")}[0-9]`,
  `${anyCase("lpt")}[0-9]`,
]
  .join("|")
  .replaceAll("$", "\\$")})(\\.[^/]*)?(/|$)`
/**
 * The folders whose files run with nobody looking, in any case, as macOS and Windows fold it: in
 * `.git` (its `config` and `hooks`, at the root or in a folder of its own) on the next git command,
 * and in `node_modules` in place of a package's code for every module beside it. Neither shows in
 * the diff a person reviews.
 */
const UNSEEN = `(${anyCase("\\.git")}|${anyCase("node_modules")})(/|$)`
/**
 * A path inside the project: relative, segment by segment (`SEGMENT`, so never above where it
 * starts), naming no Windows device or short name (`~1`), and never into `UNSEEN`'s folders. It does
 * not start with `~`, a home folder to a person reading it. One that starts with `-` reaches a
 * program as `./-…`.
 */
const RELATIVE_PATH = `^(?!~)(?!.*~[0-9])(?!(.*/)?${DEVICE})(?!(.*/)?${UNSEEN})${SEGMENT}(/${SEGMENT})*$`
/**
 * An npm package's name as npm takes a new one (validate-npm-package-name): an optional scope, lower
 * case, at most 214 characters, starting with a letter or a digit.
 */
const PACKAGE_NAME =
  "^(?=.{1,214}$)(@[a-z0-9][a-z0-9._~-]*/)?[a-z0-9][a-z0-9._~-]*$"
/**
 * A version range: a semver range (`^1.2.0`, `>=1 <2 || 3.x`), a tag, or a protocol's
 * (`workspace:*`, `catalog:`, `npm:other@^1`), with no character a shell reads but the range
 * operators, which `ui add` passes as one argument.
 */
const RANGE = "^[A-Za-z0-9.+^~*:@/<>=| -]+$"

/**
 * The characters each pattern above is built of: a value that fails one is told the first
 * character it holds outside them (`validate.ts`).
 */
export const CHARACTERS: ReadonlyMap<string, RegExp> = new Map([
  [RELATIVE_PATH, new RegExp(`[/${PATH_CHARACTERS}]`)],
  [PACKAGE_NAME, /[a-z0-9@/._~-]/],
  [RANGE, /[A-Za-z0-9.+^~*:@/<>=| -]/],
])

/**
 * What a value that holds only a pattern's characters is told when it still fails it: the first
 * reason it matches, else the pattern (`validate.ts`).
 */
export const REASONS: ReadonlyMap<
  string,
  readonly (readonly [RegExp, string])[]
> = new Map([
  [
    RELATIVE_PATH,
    [
      [/^\//, "must be relative, not start with /"],
      [/(^|\/)(\/|$)/, "must not have an empty segment"],
      [/\.(\/|$)/, "must not have a segment ending in a dot, such as . or .."],
      [/^~/, "must not start with ~"],
      [/~[0-9]/, "must not hold ~ before a digit, a Windows short name"],
      [new RegExp(`(^|/)${DEVICE}`), "must not name a Windows device"],
      [
        new RegExp(`(^|/)${UNSEEN}`),
        "must not reach into .git or node_modules, whose files run unseen",
      ],
    ],
  ],
])

/** The frameworks an item can carry markup for. */
export const FRAMEWORKS = [
  "react",
  "vue",
  "svelte",
  "solid",
  "angular",
] as const

/** A base's key in a flattening: its name, or `<framework>/<base>` for one framework's markup on it. */
const BASE_KEY = `((${FRAMEWORKS.join("|")})/)?${NAME}`

/** A flattening's files for a base, or the key beside it of the base whose files they are. */
const BASE_KEYS: Record<string, Schema> = {
  [`^${BASE_KEY}$`]: {
    anyOf: [
      { type: "array", items: { $ref: "#/$defs/file" } },
      { type: "string", pattern: `^${BASE_KEY}$` },
    ],
  },
}

export const ITEM_TYPES = [
  "component",
  "block",
  "chart",
  "lib",
  "hook",
  "font",
  "design-system",
] as const
/** Where a file installs: under the project's alias for its type, or a `file` at its own `target`. */
export const FILE_TYPES = [
  "ui",
  "component",
  "lib",
  "hook",
  "page",
  "file",
] as const

/**
 * A framework's runtime: a major only some templates and bases run on, by the name the
 * registry gives it. Kirana tells Solid's apart in a project (`runtime.ts`).
 */
const RUNTIME: Schema = {
  type: "string",
  description:
    "A framework's runtime, a major only some templates and bases run on, by the name the registry gives it: `solid2`. Kirana tells Solid's apart in a project: `solid2` where it lists `@solidjs/web` or `solid-js` from 2 on, else `solid1`, Solid's default.",
  pattern: `^${NAME}$`,
}

const definitions: Record<string, Schema> = {
  name: { type: "string", pattern: `^${NAME}$` },
  installed: {
    type: "string",
    description:
      "An installed file, as its imports name it: `@/registry/<type>/<path>`.",
    pattern: "^@/registry/(ui|lib|component|hook|page)/.+$",
  },
  export: {
    type: "object",
    required: ["module", "export"],
    properties: {
      module: { $ref: "#/$defs/installed" },
      export: { type: "string", pattern: IDENTIFIER },
    },
    additionalProperties: false,
  },
  scale: {
    type: "object",
    required: ["module", "export"],
    properties: {
      module: {
        description:
          "An installed file (`@/registry/<type>/<path>`), or a package's module.",
        anyOf: [
          { $ref: "#/$defs/installed" },
          {
            type: "string",
            pattern: "^(@[a-z0-9~-][\\w.~-]*/)?[a-z0-9~-][\\w.~-]*(/.+)?$",
          },
        ],
      },
      export: { type: "string", pattern: IDENTIFIER },
      arbitrary: {
        type: "string",
        description:
          'The export of `module` a value in brackets goes through: `text-[0.8rem]` is `fontSizeOf("0.8rem")`.',
        pattern: IDENTIFIER,
      },
    },
    additionalProperties: false,
  },
  reference: {
    type: "string",
    description: "An item: `name` in the same registry, or `@namespace/name`.",
    pattern: `^(@${NAME}/)?${NAME}$`,
  },
  version: {
    type: "string",
    description: "A semantic version.",
    pattern: "^\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?(\\+[0-9A-Za-z.-]+)?$",
  },
  hash: {
    type: "string",
    description:
      "`sha256-` and the base64 SHA-256 of the content's UTF-8 bytes, as subresource integrity writes it.",
    pattern: "^sha256-[A-Za-z0-9+/]{43}=$",
  },
  packages: {
    type: "object",
    description:
      "npm packages, by name, and the version ranges the item was built with.",
    propertyNames: { pattern: PACKAGE_NAME },
    additionalProperties: { type: "string", pattern: RANGE },
  },
  file: {
    type: "object",
    required: ["path", "type", "content", "hash"],
    properties: {
      path: {
        type: "string",
        description:
          "Relative to the place `type` names: `button.tsx` under the `ui` alias.",
        pattern: RELATIVE_PATH,
      },
      type: { type: "string", enum: FILE_TYPES },
      target: {
        type: "string",
        description: "A `file`'s place in the project, relative to its root.",
        pattern: RELATIVE_PATH,
      },
      owner: {
        type: "string",
        description:
          "`project`: a file that is the project's own once written, such as its theme. It is written where the project has no file at its place and left as it is where it has one, and the lockfile does not record it.",
        enum: ["project"],
      },
      content: { type: "string" },
      hash: { $ref: "#/$defs/hash" },
    },
    additionalProperties: false,
  },
  files: { type: "array", items: { $ref: "#/$defs/file" } },
  specifier: {
    type: "string",
    description:
      "An npm package, or a module in one: `@fontsource-variable/lora`, `pkg/file.css`.",
    pattern:
      "^(@[a-z0-9][a-z0-9._~-]*/)?[a-z0-9][a-z0-9._~-]*(/[A-Za-z0-9._~-]+)*$",
  },
  values: {
    type: "array",
    minItems: 1,
    items: { type: "string", minLength: 1 },
  },
  base: {
    type: "object",
    required: ["files"],
    properties: {
      files: { type: "array", minItems: 1, items: { $ref: "#/$defs/file" } },
      dependencies: { $ref: "#/$defs/packages" },
      registryDependencies: {
        type: "array",
        description: "Items only this base needs, beside the item's own.",
        items: { $ref: "#/$defs/reference" },
      },
    },
    additionalProperties: false,
  },
  framework: {
    type: "object",
    description:
      "The framework's bases, by name: `base`, `aria`, `ark` … A base may be the name of another written out beside it, whose markup it is.",
    minProperties: 1,
    patternProperties: {
      [`^${NAME}$`]: {
        anyOf: [
          { $ref: "#/$defs/base" },
          { type: "string", pattern: `^${NAME}$` },
        ],
      },
    },
    additionalProperties: false,
  },
}

/**
 * What a reader must know every key of (D-147): one a release does not know may say where or how the
 * file is written.
 */
export const CLOSED: ReadonlySet<Schema> = new Set([definitions.file!])

/** One item, as `ui add` installs it (KRN-DX-021). */
export const ITEM_SCHEMA: Schema = {
  $schema: DIALECT,
  $id: `${BASE}/registry-item.json`,
  title: "Kirana registry item",
  type: "object",
  required: ["name", "type", "version"],
  properties: {
    $schema: { type: "string" },
    name: { $ref: "#/$defs/name" },
    type: { type: "string", enum: ITEM_TYPES },
    title: { type: "string" },
    description: { type: "string" },
    version: { $ref: "#/$defs/version" },
    kirana: {
      type: "string",
      description:
        "The Kirana versions the item's files compile on, as a range: `ui add` stops before it writes them in a project on an earlier one than it starts at.",
      minLength: 1,
    },
    registryDependencies: {
      type: "array",
      items: { $ref: "#/$defs/reference" },
    },
    dependencies: { $ref: "#/$defs/packages" },
    axes: {
      type: "array",
      description:
        "The design axes its styles read, which installation flattens.",
      items: { type: "string", pattern: "^[a-z][A-Za-z0-9]*$" },
    },
    styles: { $ref: "#/$defs/files" },
    frameworks: {
      type: "object",
      properties: Object.fromEntries(
        FRAMEWORKS.map((framework) => [
          framework,
          { $ref: "#/$defs/framework" },
        ])
      ),
      additionalProperties: false,
    },
    files: { $ref: "#/$defs/files" },
    font: {
      type: "object",
      description:
        "A font item's family and stylesheet: `ui add` imports the stylesheet in the app's entry.",
      required: ["family", "import"],
      properties: {
        family: {
          type: "string",
          description:
            "The stack a design's tokens write: `'Lora Variable', serif`.",
          minLength: 1,
        },
        import: {
          $ref: "#/$defs/specifier",
          description:
            "The stylesheet that loads the family, from a package in `dependencies`.",
        },
      },
      additionalProperties: false,
    },
    design: {
      type: "object",
      description:
        "A design system's axes and preset layouts: what `ui preset` reads.",
      required: ["axes"],
      properties: {
        axes: {
          type: "object",
          description:
            "Each axis by name: the attribute on <html> it is written to, and its values, the first the default.",
          minProperties: 1,
          patternProperties: {
            "^[A-Za-z][A-Za-z0-9]*$": {
              type: "object",
              required: ["attribute", "values"],
              properties: {
                attribute: { type: "string", pattern: "^data-[a-z0-9-]+$" },
                values: { $ref: "#/$defs/values" },
                items: {
                  type: "object",
                  description:
                    "The item each value installs, by value: a font item per family.",
                  patternProperties: {
                    "^.+$": { $ref: "#/$defs/reference" },
                  },
                  additionalProperties: false,
                },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
        flatten: {
          type: "string",
          description: "The axis registries flatten style modules for.",
          minLength: 1,
        },
        iconPackages: {
          $ref: "#/$defs/packages",
          description:
            "The range each icon library's package is installed at (`lucide-react`, `@lucide/vue`), its newest release where none is named. With it, `ui init` installs the project's library without a preset too.",
        },
        presets: {
          type: "object",
          description:
            "Preset layouts by the letter a code starts with: fields from bit 0, each an axis, its values and its bits.",
          patternProperties: {
            "^[a-z]$": {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                required: ["axis", "values", "bits"],
                properties: {
                  axis: { type: "string", minLength: 1 },
                  values: { $ref: "#/$defs/values" },
                  bits: { type: "integer" },
                },
                additionalProperties: false,
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    flattened: {
      type: "object",
      description:
        "Its style modules flattened for each value of `axis` and each base, in place of `styles`; with `bases`, the files built for each base alone; with `axes`, the files that read one other axis alone, built for each of its values. `axis` and `builds` come together, and `bases` and `axes` can stand alone.",
      minProperties: 1,
      dependentRequired: { axis: ["builds"], builds: ["axis"] },
      properties: {
        axis: { type: "string", minLength: 1 },
        builds: {
          type: "object",
          description:
            "For each value of `axis`, each base's build, in place of `styles`: an empty build installs nothing there. A key `<framework>/<base>` holds the build for that framework's markup on the base, taken before the base's own. A build may be another base's key beside it, whose files it is.",
          patternProperties: {
            "^.+$": {
              type: "object",
              patternProperties: BASE_KEYS,
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
        bases: {
          type: "object",
          description:
            "The files built for each base alone, for a project that keeps one design: with `axis`, installed beside the build for the project's value and base; without, in place of `styles`, where an empty list installs nothing. A key `<framework>/<base>` holds the files for that framework's markup on the base, taken before the base's own. A base's files may be another's key beside it, whose files they are.",
          patternProperties: BASE_KEYS,
          additionalProperties: false,
        },
        axes: {
          type: "object",
          description:
            "For each axis, each value's build of the files that read that axis alone: a build replaces the item's file of the same type and path.",
          patternProperties: {
            "^[A-Za-z][A-Za-z0-9]*$": {
              type: "object",
              patternProperties: {
                "^.+$": {
                  type: "array",
                  minItems: 1,
                  items: { $ref: "#/$defs/file" },
                },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    setup: {
      type: "object",
      description:
        "A design system's wiring: what `ui init` adds to a project once the item is installed.",
      properties: {
        config: {
          $ref: "#/$defs/export",
          description: "The configuration a project spreads into its own.",
        },
        stylesheets: {
          type: "array",
          description: "Stylesheets the app imports, after Kirana's.",
          items: { $ref: "#/$defs/installed" },
        },
        document: {
          $ref: "#/$defs/export",
          description: "The styles `<html>` takes.",
        },
        utilities: {
          type: "object",
          description:
            "The design's scales for Tailwind's utilities (`text-sm`, `bg-primary`), which string `sx` and `migrate tailwind` read: written to the project's `utilities`, with the scales preset when it has none.",
          required: ["scales"],
          properties: {
            scales: {
              type: "object",
              description:
                "Each scale's sources, searched in order. A scale named here replaces the preset's, so list the preset's too to keep its keys.",
              minProperties: 1,
              patternProperties: {
                [IDENTIFIER]: {
                  type: "array",
                  minItems: 1,
                  items: { $ref: "#/$defs/scale" },
                },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    meta: { type: "object" },
  },
  additionalProperties: false,
  $defs: definitions,
}

/** A registry's index: the item named `index`, which lists every item (KRN-DX-022). */
export const INDEX_SCHEMA: Schema = {
  $schema: DIALECT,
  $id: `${BASE}/registry-index.json`,
  title: "Kirana registry index",
  type: "object",
  required: ["items"],
  properties: {
    $schema: { type: "string" },
    name: { type: "string" },
    homepage: { type: "string" },
    defaultBase: {
      type: "object",
      description:
        'The base each framework takes, by framework: `ui add` installs it from an item with several bases when the project sets no `ui.base`, and `ui init` writes it to `ui.base`. A name, or a list in order of preference (`{ "solid": ["kirana", "ark"] }`), of which a project takes the first that runs on its runtime (`requires`). Each is a base an item lists for that framework.',
      properties: Object.fromEntries(
        FRAMEWORKS.map((framework) => [
          framework,
          {
            anyOf: [
              { $ref: "#/$defs/name" },
              {
                type: "array",
                minItems: 1,
                uniqueItems: true,
                items: { $ref: "#/$defs/name" },
              },
            ],
          },
        ])
      ),
      additionalProperties: false,
    },
    requires: {
      type: "object",
      description:
        'The runtime each base needs, by framework, then base: `{ "solid": { "uisdk": "solid2" } }`. A base of a framework named here that is not listed needs the framework\'s default runtime; a framework not named here is not checked. `ui init --template` refuses a template on another runtime, naming one on the runtime needed, and `ui add` a project on another. Each base is one an item lists for that framework.',
      properties: Object.fromEntries(
        FRAMEWORKS.map((framework) => [
          framework,
          {
            type: "object",
            minProperties: 1,
            patternProperties: {
              [`^${NAME}$`]: RUNTIME,
            },
            additionalProperties: false,
          },
        ])
      ),
      additionalProperties: false,
    },
    items: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "type", "version"],
        properties: {
          name: { $ref: "#/$defs/name" },
          type: { type: "string", enum: ITEM_TYPES },
          title: { type: "string" },
          description: { type: "string" },
          version: { $ref: "#/$defs/version" },
          frameworks: {
            type: "object",
            properties: Object.fromEntries(
              FRAMEWORKS.map((framework) => [
                framework,
                { type: "array", minItems: 1, items: { $ref: "#/$defs/name" } },
              ])
            ),
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
  $defs: definitions,
}

/** What a project installed: `kirana-style.lock.json` (KRN-DX-025). */
export const LOCKFILE_SCHEMA: Schema = {
  $schema: DIALECT,
  $id: `${BASE}/lockfile.json`,
  title: "Kirana lockfile",
  type: "object",
  required: ["lockfileVersion", "items"],
  properties: {
    $schema: { type: "string" },
    lockfileVersion: { const: 1 },
    items: {
      type: "object",
      patternProperties: {
        [`^@${NAME}/${NAME}$`]: {
          type: "object",
          required: ["registry", "version", "files"],
          properties: {
            registry: {
              type: "string",
              description: "The registry's URL template the item came from.",
              minLength: 1,
            },
            version: { $ref: "#/$defs/version" },
            framework: { type: "string", enum: FRAMEWORKS },
            base: { $ref: "#/$defs/name" },
            design: {
              type: "string",
              description: "The preset code the item was flattened for.",
              minLength: 1,
            },
            files: {
              type: "object",
              description: "Each installed file, by its path in the project.",
              patternProperties: {
                "^.+$": {
                  type: "object",
                  required: ["source", "written"],
                  properties: {
                    source: { $ref: "#/$defs/hash" },
                    written: { $ref: "#/$defs/hash" },
                    code: {
                      $ref: "#/$defs/hash",
                      description:
                        "The hash of its code with formatting set aside, so that a file the project only reformatted is told from one it changed.",
                    },
                  },
                  additionalProperties: false,
                },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
  $defs: definitions,
}

/** A template's name: an item's, with the double hyphens that join its parts (`vite-react--turbo`). */
const TEMPLATE_NAME = "[a-z0-9]+(-{1,2}[a-z0-9]+)*"

/** A template option's name, as `init --template … --with <name>` asks for it. */
export const TEMPLATE_OPTION = new RegExp(`^${NAME}$`)

/** The package managers a `package.json`'s `packageManager` names, a template's archive is for. */
export const TEMPLATE_MANAGERS = ["npm", "pnpm", "yarn", "bun", "deno"] as const

/** A registry's project templates: `templates/index.json`, beside its index (KRN-DX-029). */
export const TEMPLATES_SCHEMA: Schema = {
  $schema: DIALECT,
  $id: `${BASE}/registry-templates.json`,
  title: "Kirana registry templates",
  description:
    "The projects `kirana-style ui init --template @namespace/name` starts from: each a gzipped tar archive, its files under one top folder.",
  type: "object",
  required: ["templates"],
  properties: {
    $schema: { type: "string" },
    templates: {
      type: "array",
      items: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", pattern: `^${TEMPLATE_NAME}$` },
          title: { type: "string" },
          description: { type: "string" },
          framework: {
            type: "string",
            description:
              "The framework its app is on: `ui init --template` names a template of the framework on the runtime a base needs when this one is on another.",
            enum: FRAMEWORKS,
          },
          runtime: {
            ...RUNTIME,
            description:
              "The framework's runtime it is on, as the registry index's `requires` names it: `solid2`; none for the framework's default. Needs `framework`.",
          },
          file: {
            type: "string",
            description:
              "The archive, relative to this document: for every package manager, or for those `files` does not name.",
            minLength: 1,
          },
          files: {
            type: "object",
            description:
              "An archive for each package manager, relative to this document; `init` takes the one it runs under.",
            minProperties: 1,
            properties: Object.fromEntries(
              TEMPLATE_MANAGERS.map((manager) => [
                manager,
                { type: "string", minLength: 1 },
              ])
            ),
            additionalProperties: false,
          },
          options: {
            type: "object",
            description:
              "The options its archive declares in `kirana-template.options`, which `init --template … --with <name>` writes: listed here so a picker can offer them without reading the archive.",
            patternProperties: {
              [TEMPLATE_OPTION.source]: {
                type: "object",
                required: ["title"],
                properties: {
                  title: { type: "string", minLength: 1 },
                  description: { type: "string" },
                },
                additionalProperties: false,
              },
            },
            additionalProperties: false,
          },
          meta: { type: "object" },
        },
        dependentRequired: { runtime: ["framework"] },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
}

/** The icon libraries an `<IconPlaceholder>` names an icon for, as shadcn/ui's are. */
export const ICON_LIBRARIES = [
  "lucide",
  "tabler",
  "hugeicons",
  "phosphor",
  "remixicon",
] as const

/** The file types a project has an alias for: every type but `file`, which names its own target. */
export const ALIASED_TYPES = ["ui", "lib", "component", "hook", "page"] as const

/**
 * `ui` in `kirana.config.*`, as the commands read it (KRN-DX-022, KRN-DX-026, KRN-DX-028); a key it
 * does not name passes.
 */
export const SETTINGS_SCHEMA: Schema = {
  $schema: DIALECT,
  $id: `${BASE}/settings.json`,
  title: "Kirana ui settings",
  type: "object",
  properties: {
    framework: {
      type: "string",
      description: "The framework whose markup `ui add` installs.",
      enum: FRAMEWORKS,
    },
    base: {
      type: "string",
      description:
        "The base whose markup `ui add` installs: `base`, `aria`, `ark` …",
      pattern: `^${NAME}$`,
    },
    iconLibrary: {
      type: "string",
      description: "The library `ui add` draws each `<IconPlaceholder>` with.",
      enum: ICON_LIBRARIES,
    },
    allDesigns: {
      type: "boolean",
      description:
        "Install style modules and design files as written, every design kept, instead of the registry's builds for `design`.",
    },
    design: {
      type: "object",
      description:
        "The design system's axis values the project uses, which `ui preset` writes.",
      patternProperties: {
        "^[A-Za-z][A-Za-z0-9]*$": { type: "string", minLength: 1 },
      },
      additionalProperties: false,
    },
    aliases: {
      type: "object",
      description:
        "The import specifier for each file type, which the project's tsconfig.json maps to a directory.",
      properties: Object.fromEntries(
        ALIASED_TYPES.map((type) => [type, { type: "string", minLength: 1 }])
      ),
      additionalProperties: false,
    },
    workspace: {
      type: "string",
      description:
        "The workspace package `ui` installs into, from this configuration's directory (`../../packages/ui`): its own configuration holds the other `ui` settings.",
      minLength: 1,
    },
    registries: {
      type: "object",
      description:
        "Registries by namespace: a URL template holding {name}, or { url, headers }.",
      patternProperties: { [`^@${NAME}$`]: { $ref: "#/$defs/registry" } },
      additionalProperties: false,
    },
  },
  $defs: {
    template: {
      type: "string",
      description:
        "A URL, a path or a file: URL holding {name}, the item's name.",
      pattern: "\\{name\\}",
    },
    registry: {
      anyOf: [
        { $ref: "#/$defs/template" },
        {
          type: "object",
          required: ["url"],
          properties: {
            url: { $ref: "#/$defs/template" },
            headers: {
              type: "object",
              description:
                "HTTP headers, each value able to read the environment as ${NAME}.",
              patternProperties: {
                "^[!#$%&'*+.^_`|~0-9A-Za-z-]+$": { type: "string" },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      ],
    },
  },
}

/** A namespace as `ui.registries` names it: `@acme`. */
export const NAMESPACE_PATTERN = new RegExp(`^@${NAME}$`)
/** An item as a command names it: `button`, or `@acme/card`. */
export const REFERENCE_PATTERN = new RegExp(`^(@${NAME}/)?${NAME}$`)
/** A registry's template as `ui init --template` names it: `@acme/vite-react--turbo`. */
export const TEMPLATE_REFERENCE_PATTERN = new RegExp(
  `^@${NAME}/${TEMPLATE_NAME}$`
)
