/**
 * `kirana-style ui init` (KRN-DX-029, D-109): Kirana's own setup where the project lacks it, the `ui`
 * settings, the registry's design-system item and its `setup` wired in, and with a preset the font
 * items its values name. Every change is planned first, against files as the earlier changes
 * leave them; a change it cannot make safely is printed as a step to do by hand.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"

import {
  addImport,
  commandLine,
  compiles,
  findConfigAbove,
  readJsonc,
  installArgs,
  planInit,
  REGISTRY,
  runCommand,
} from "@kirana-style/compiler"
import type { PackageManager } from "@kirana-style/compiler"

import {
  checkWritten,
  defaultBase,
  designSystemsOf,
  formatWritten,
  iconRanges,
  indexReader,
  installPackages,
  isWritten,
  markUntouched,
  place,
  placedLine,
  placeOf,
  plan,
  record,
  refuses,
  splitPackages,
  writePlaced,
} from "./add.ts"
import type { Icons, Placed } from "./add.ts"
import {
  ANGULAR_JSON,
  angularApp,
  stylesLine,
  withDocumentImport,
  withStyles,
} from "./angular-cli.ts"
import type { AngularApp } from "./angular-cli.ts"
import { parseArgs } from "./command.ts"
import type { Options } from "./command.ts"
import {
  DIRECTION_ITEM,
  giveDirection,
  listsDirection,
  mountOf,
  providerOf,
} from "./direction.ts"
import {
  axisItems,
  DIRECTIVE,
  importFonts,
  loadsLine,
  stylesheetEntry,
  withStylesheet,
} from "./font.ts"
import { iconPackages } from "./icons.ts"
import { readLockfile, writeLockfile } from "./lockfile.ts"
import {
  aliasDirectory,
  documentSources,
  frameworkOf,
  generatorOf,
  onSolid2,
  pathsOf,
  readProject,
  svelteKitMajor,
  TEMPLATE_FILE,
  viteRoot,
} from "./project.ts"
import type { Generator, Project } from "./project.ts"
import { parseReference, read, RegistryError } from "./read.ts"
import { ALLOW_NEWER, isKirana, refusesNewer } from "./release.ts"
import {
  FRAMEWORKS,
  NAMESPACE_PATTERN,
  REFERENCE_PATTERN,
  TEMPLATE_OPTION,
} from "./schema.ts"
import { loadSettings } from "./settings.ts"
import type { Settings } from "./settings.ts"
import { HOOKS, hookOf, withDocument } from "./svelte-kit.ts"
import {
  attributeList,
  attributesOf,
  decodePreset,
  direction,
  findDocument,
  htmlAt,
  htmlTag,
  libraryOf,
  optionAttributes,
  rendersHtml,
  settingsOf,
  SWITCH_FLAGS,
  switchBase,
  withAttributes,
} from "./preset.ts"
import {
  baseRefusal,
  defaultBaseOn,
  fittingTemplate,
  neededRuntime,
  otherDefaults,
  runtimeKey,
  runtimeLabel,
  runtimeOf,
  templateFramework,
  templateRuntime,
} from "./runtime.ts"
import { startTemplate } from "./template.ts"
import type { Unpacked } from "./template.ts"
import type {
  Framework,
  IconLibrary,
  Index,
  Item,
  SetupScale,
} from "./types.ts"
import { version } from "./version.ts"
import {
  prepareWorkspace,
  tsconfigOf,
  vitePaths,
  workspaceLine,
  workspaceSettings,
} from "./workspace.ts"

/** Folders never searched for the project's own stylesheet. */
const SKIPPED = new Set(["node_modules", "dist", "build", "out", "coverage"])
const CONFIGS = [
  "kirana.config.ts",
  "kirana.config.mts",
  "kirana.config.js",
  "kirana.config.mjs",
  "kirana.config.json",
]

/** Files as the planned changes leave them, relative to the project's root. */
class Files {
  readonly changed = new Map<string, string>()
  readonly root: string
  /** Files a framework generates on its first run, as it will write them, until it has. */
  readonly generated: Readonly<Record<string, string>>

  constructor(root: string, generated: Readonly<Record<string, string>> = {}) {
    this.root = root
    this.generated = generated
  }

  read(file: string): string | undefined {
    const absolute = path.join(this.root, file)
    return (
      this.changed.get(file) ??
      (existsSync(absolute)
        ? readFileSync(absolute, "utf8")
        : this.generated[file])
    )
  }

  write(file: string, text: string): void {
    this.changed.set(file, text)
  }

  /** `read` for an absolute path, as the alias resolution asks. */
  readonly absolute = (file: string): string | undefined =>
    this.read(path.relative(this.root, file).split(path.sep).join("/"))

  /** The project's stylesheets, those only planned included, outside installed packages and output. */
  stylesheets(): string[] {
    const found = new Set<string>()
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue
        const file = path.join(directory, entry.name)
        if (entry.isDirectory()) walk(file)
        else if (entry.name.endsWith(".css"))
          found.add(path.relative(this.root, file).split(path.sep).join("/"))
      }
    }
    walk(this.root)
    for (const file of this.changed.keys())
      if (file.endsWith(".css")) found.add(file)
    return [...found].sort()
  }

  /**
   * The project's scripts and its Astro, Svelte and Vue components, those only planned included,
   * relative and with forward slashes: an Astro layout renders `<html>` and imports in its
   * frontmatter, SvelteKit's `+layout.svelte` imports Kirana's stylesheet, and a
   * Nuxt app's Vue component renders `<Html>`.
   */
  scripts(): string[] {
    const found = new Set(
      documentSources(this.root).map((file) =>
        path.relative(this.root, file).split(path.sep).join("/")
      )
    )
    for (const file of this.changed.keys())
      if (/\.[cm]?[jt]sx?$/.test(file) || TEMPLATE_FILE.test(file))
        found.add(file)
    return [...found].sort()
  }

  /** Every package the project lists, development ones included. */
  get listed(): Readonly<Record<string, string>> {
    return readProject(this.root).listed
  }

  /** Whether the project is a Nuxt app, whose Vue components render `<Html>` for `<html>`. */
  get nuxt(): boolean {
    return "nuxt" in this.listed
  }

  /** Whether the project's pages are Inertia's: its entry may also be the server's. */
  get inertia(): boolean {
    return Object.keys(this.listed).some((name) =>
      name.startsWith("@inertiajs/")
    )
  }

  /** The components that render the document's `<html>`, Nuxt's `<Html>` in a Nuxt app. */
  layouts(): string[] {
    const nuxt = this.nuxt
    return this.scripts().filter((file) =>
      rendersHtml(this.read(file)!, file, htmlTag(file, nuxt))
    )
  }
}

/** Whether a settings file has `ui` already: a JSON one's key, a script's `ui:`. */
function hasUi(file: string): boolean {
  const text = readFileSync(file, "utf8")
  return file.endsWith(".json")
    ? (JSON.parse(text) as { ui?: unknown }).ui !== undefined
    : /\bui\s*:/.test(text)
}

/** The `ui` settings written into the configuration: what the flags say. */
type Chosen = {
  framework?: Framework
  base?: string
  aliases?: Settings["aliases"]
  iconLibrary?: IconLibrary
  /** The design a `--preset` code gives (D-110). */
  design?: Record<string, string>
  /** `--all-designs`: every design kept, not the registry's builds for the design. */
  allDesigns?: true
  registries: Record<string, string>
}

/** Reads the flags into `Chosen`, or the message for exit 2. */
function chosenOf(
  values: Map<string, string[]>,
  allDesigns: boolean
): Chosen | string {
  const framework = values.get("--framework")?.at(-1)
  if (framework !== undefined && !FRAMEWORKS.includes(framework as Framework))
    return `kirana-style ui init: --framework is one of ${FRAMEWORKS.join(", ")}`
  const base = values.get("--base")?.at(-1)
  if (base !== undefined && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(base))
    return `kirana-style ui init: --base is a lower-case name, such as base or aria`
  const registries: Record<string, string> = {}
  for (const entry of values.get("--registry") ?? []) {
    const [namespace = "", template = ""] = entry.split(/=(.*)/s)
    if (!NAMESPACE_PATTERN.test(namespace) || !template.includes("{name}"))
      return `kirana-style ui init: --registry is @namespace=<template holding {name}>, not ${entry}`
    registries[namespace] = template
  }
  return {
    ...(framework === undefined ? {} : { framework: framework as Framework }),
    ...(base === undefined ? {} : { base }),
    ...(allDesigns ? { allDesigns } : {}),
    registries,
  }
}

/** Flags that disagree with the preset or the template they come with: exit 2. */
class Disagreement extends Error {}

/** A framework and a base as a message names them: `react/base`, or the one of them given. */
const pairOf = (given: Partial<Pick<Settings, "framework" | "base">>): string =>
  [given.framework, given.base].filter(Boolean).join("/")

/**
 * The settings a `--preset` code gives (D-110), read with the design system's own layouts. A
 * `--framework` or `--base` naming another framework or base than the code carries stops `init`:
 * the code would win over the flag without a word.
 */
function presetOf(
  code: string,
  design: string,
  item: Item,
  values: Map<string, string[]>
): ReturnType<typeof settingsOf> {
  const decoded = item.design && decodePreset(code, item.design)
  if (!decoded)
    throw new RegistryError(
      `${code} is not a preset code of ${design}${item.design ? "" : ", which describes no design"}`
    )
  const given = settingsOf(decoded, item.design!)
  const flags = {
    framework: values.get("--framework")?.at(-1) as Framework | undefined,
    base: values.get("--base")?.at(-1),
  }
  const disagreeing = (["framework", "base"] as const).filter(
    (key) =>
      flags[key] !== undefined &&
      given[key] !== undefined &&
      flags[key] !== given[key]
  )
  if (disagreeing.length > 0)
    throw new Disagreement(
      `kirana-style ui init: the preset ${code} gives ${pairOf(given)}, and ${disagreeing
        .map((key) => `--${key} ${flags[key]}`)
        .join(
          " "
        )} ${disagreeing.length > 1 ? "disagree" : "disagrees"}: nothing written; pass a preset for ${pairOf(
        {
          framework: flags.framework ?? given.framework,
          base: flags.base ?? given.base,
        }
      )}, or drop ${disagreeing.map((key) => `--${key}`).join(" and ")}`
    )
  return given
}

/** The settings with the flags over them, as they will read once the configuration is written. */
function withChosen(settings: Settings, chosen: Chosen): Settings {
  const registries = new Map(settings.registries)
  for (const [namespace, template] of Object.entries(chosen.registries))
    registries.set(namespace, { namespace, template, headers: {} })
  return {
    ...settings,
    registries,
    ...(chosen.framework === undefined ? {} : { framework: chosen.framework }),
    ...(chosen.base === undefined ? {} : { base: chosen.base }),
    ...(chosen.allDesigns ? { allDesigns: chosen.allDesigns } : {}),
  }
}

/** The design-system item: the one asked for, else the first of its type in the registry's index. */
async function designOf(
  asked: string | undefined,
  namespace: string,
  indexOf: (namespace: string) => Promise<Index>
): Promise<string> {
  if (asked !== undefined) {
    if (!REFERENCE_PATTERN.test(asked))
      throw new RegistryError(
        `${asked} is not an item: @namespace/name, or a name for @kirana's`
      )
    return asked.startsWith("@") ? asked : `${namespace}/${asked}`
  }
  const found = (await indexOf(namespace)).items.find(
    (entry) => entry.type === "design-system"
  )
  if (!found)
    throw new RegistryError(
      `${namespace} has no design-system item in its index: name one with --design`
    )
  return `${namespace}/${found.name}`
}

/** The registry named on the command line, else the one the configuration names, else @kirana. */
const namespaceOf = (chosen: Chosen, settings: Settings): string =>
  Object.keys(chosen.registries)[0] ??
  [...settings.registries.keys()].find((name) => name !== "@kirana") ??
  "@kirana"

/** Every base the index's entries list for the framework. */
const basesOf = (index: Index, framework: Framework): string[] =>
  index.items.flatMap((entry) => entry.frameworks?.[framework] ?? [])

/**
 * Refuses a template before it is written where the rest of the command asks for something else: a
 * `--framework` or `--base` the preset disagrees with, a framework that is not the template's, or
 * a base on another runtime than the template's. The design system and its
 * registry's index are read as `init` goes on to read them; the framework and base are the preset's,
 * else the flags', else the template's framework and the index's default base, of a list the first
 * that runs on the template's runtime. A template whose
 * framework or runtime nothing says, or a design system, an index or a preset that cannot be read,
 * leaves that check to what follows.
 */
async function vetTemplate(
  unpacked: Unpacked,
  values: Map<string, string[]>,
  chosen: Chosen,
  start: string,
  options: Options
): Promise<void> {
  const own = templateFramework(unpacked.listed, unpacked.entry)
  const preset = values.get("--preset")?.at(-1)
  if (own === undefined && preset === undefined && unpacked.items === undefined)
    return
  let home: string | undefined
  let index: Index | undefined
  let given: Partial<Pick<Settings, "framework" | "base">> = {}
  try {
    const settings = withChosen(await loadSettings(start, options.load), chosen)
    const indexOf = indexReader(settings, options)
    const design = await designOf(
      values.get("--design")?.at(-1),
      namespaceOf(chosen, settings),
      indexOf
    )
    if (preset !== undefined)
      given = presetOf(
        preset,
        design,
        (await read(design, settings, options)).document as Item,
        values
      )
    home = parseReference(design).namespace
    index = await indexOf(home)
  } catch (error) {
    if (error instanceof Disagreement) throw error
  }
  // The template's items in the design system's registry, each with code for the framework and base
  // `init` goes on with; an index that cannot be read leaves them to the plan.
  const items = (framework?: Framework, base?: string) => {
    if (index === undefined) return
    for (const item of unpacked.items ?? []) {
      const reference = item.startsWith("@") ? item : `${home}/${item}`
      const { namespace, name } = parseReference(reference)
      if (namespace !== home) continue
      const entry = index.items.find((listed) => listed.name === name)
      const bases =
        framework === undefined ? undefined : entry?.frameworks?.[framework]
      const missing =
        entry === undefined
          ? `which ${home}'s index does not list`
          : entry.frameworks !== undefined &&
              framework !== undefined &&
              (bases === undefined ||
                (base !== undefined && !bases.includes(base)))
            ? `which has no ${framework}${bases === undefined || base === undefined ? "" : `/${base}`} code`
            : undefined
      if (missing !== undefined)
        throw new RegistryError(
          `${unpacked.template}: kirana-template.items names ${reference}, ${missing}: nothing written`
        )
    }
  }
  if (own === undefined)
    return items(given.framework ?? chosen.framework, given.base ?? chosen.base)
  const framework = given.framework ?? chosen.framework ?? own
  // The template's runtime is its own framework's: only there can it choose among the defaults.
  const runsOn =
    framework === own
      ? templateRuntime(unpacked.listed, unpacked.entry)?.runtime
      : undefined
  const named = given.base ?? chosen.base
  const fallback =
    named === undefined && index !== undefined
      ? defaultBaseOn(index, framework, runsOn)
      : undefined
  const base = named ?? fallback?.base
  const needed =
    index && base !== undefined
      ? neededRuntime(index, framework, base)
      : undefined
  const fittingOn = (runtime: string) =>
    unpacked.index &&
    fittingTemplate(
      parseReference(unpacked.template).name,
      unpacked.index.templates,
      framework,
      runtime
    )
  // A Vue skeleton with React's components in `ui` is never what was asked for.
  if (framework !== own) {
    const fitting = fittingOn(needed ?? runtimeKey(framework))
    const fromPreset = given.framework !== undefined
    throw new Disagreement(
      `${unpacked.template} is a ${own} template, and ${fromPreset ? `the preset ${preset} gives` : "--framework says"} ${framework}: nothing written; start from ${
        fitting !== undefined
          ? `${unpacked.index!.namespace}/${fitting}`
          : `a ${framework} template`
      }, or ${fromPreset ? `pass a preset for ${own}` : "drop --framework"}`
    )
  }
  if (needed === undefined || runsOn === undefined || needed === runsOn)
    return items(framework, base)
  const fitting = fittingOn(needed)
  const label = runtimeLabel(framework, needed)
  const on = runtimeLabel(framework, runsOn)
  throw new RegistryError(
    `${unpacked.template} is on ${on}, and ${home}'s ${framework}/${base} base needs ${label}${otherDefaults(home!, fallback?.others ?? [], on)}: nothing written; ${
      fitting !== undefined
        ? `start from ${unpacked.index!.namespace}/${fitting}, on ${label}`
        : unpacked.index
          ? `no template ${unpacked.index.namespace} lists is on ${label}`
          : `start from a template on ${label}`
    }`
  )
}

/**
 * What Next.js requires of a `tsconfig.json`, and `noEmit`, which it suggests: a JavaScript app has
 * none until `next` writes one, and `ui` items are TypeScript. Next.js fills in the rest on
 * its first run. As `next` 16.3 checks them (`writeConfigurationDefaults`).
 */
const NEXT_TSCONFIG = `${JSON.stringify(
  {
    compilerOptions: {
      target: "ES2017",
      lib: ["dom", "dom.iterable", "esnext"],
      allowJs: true,
      skipLibCheck: true,
      noEmit: true,
      module: "esnext",
      esModuleInterop: true,
      moduleResolution: "bundler",
      resolveJsonModule: true,
      isolatedModules: true,
      jsx: "react-jsx",
      incremental: true,
      plugins: [{ name: "next" }],
    },
  },
  null,
  2
)}\n`

/** The packages Next.js needs to compile TypeScript, which it installs itself only outside CI. */
const NEXT_TYPESCRIPT = ["typescript", "@types/react", "@types/node"]

/** The `tsconfig.json` a project without one is given, and what the report says of it. */
type Starter = Pick<Generator, "tsconfig" | "about">

/** Next.js's, for a JavaScript app, which has none until `next` writes one. */
const NEXT_STARTER: Starter = {
  tsconfig: NEXT_TSCONFIG,
  about: "Next.js's compiler options, as `next` would write them",
}

/** The starter `tsconfig.json` for a project without one whose framework has one. */
function starterOf(
  root: string,
  listed: Readonly<Record<string, string>>,
  generator: Generator | undefined
): Starter | undefined {
  if (existsSync(path.join(root, "tsconfig.json"))) return undefined
  return "next" in listed ? NEXT_STARTER : generator
}

/**
 * The generator's script in package.json, as the framework's starter has it, so that an install
 * writes the tsconfig the aliases are in; `installPackages` runs it once the packages are in.
 */
function generatorScript(
  files: Files,
  generator: Generator,
  report: string[],
  manual: string[]
): void {
  const { name, command, runs } = generator.script
  const text = files.read("package.json")!
  const json = JSON.parse(text) as { scripts?: Record<string, string> }
  const existing = json.scripts?.[name]
  if (existing === undefined) {
    json.scripts = { ...json.scripts, [name]: command }
    const indent = /\n([ \t]+)"/.exec(text)?.[1] ?? "  "
    files.write("package.json", `${JSON.stringify(json, null, indent)}\n`)
    report.push(
      `package.json: scripts.${name} ${command}, as the starter has it`
    )
  } else if (!existing.includes(runs))
    manual.push(
      `package.json: scripts.${name} does not run ${runs}: add it and run it, for the tsconfig the aliases are in`
    )
}

/** The files a framework's components are in, which no `include` pattern without their extension takes. */
const COMPONENTS: Partial<Record<Framework, string>> = {
  vue: "vue",
  svelte: "svelte",
}

/**
 * The folder `@/*` maps to, and what to add to the tsconfig's `include` so that it compiles what
 * goes there: `src` when the project has one, else its root; but `app` where `include`
 * names it without either (React Router's, the folder its template's `~/*` maps). A folder `include`
 * leaves out is added to it, and so are the framework's component files where its patterns take
 * scripts only (every `.svelte` file under SvelteKit's `src`): Vite resolves no alias in a file
 * the tsconfig does not compile.
 */
function sourceOf(
  root: string,
  text: string,
  settings: Settings
): { folder: string; inside: boolean; include: string[] } {
  const base = existsSync(path.join(root, "src")) ? "src" : "."
  const { include } = readJsonc(text) as { include?: string[] }
  if (include === undefined) return { folder: base, inside: false, include: [] }
  const directories = (folder: string) =>
    Object.values(settings.aliases)
      .filter((alias) => alias!.startsWith("@/"))
      .map((alias) => path.posix.join(folder, alias!.slice(2)))
  const left = (patterns: readonly string[], folder: string, file: string) =>
    directories(folder).filter(
      (directory) => !compiles(patterns, `${directory}/${file}`)
    )
  const inside =
    left(include, base, "index.ts").length > 0 &&
    include.some((entry) => /^(\.\/)?app\/?$/.test(entry)) &&
    existsSync(path.join(root, "app"))
  const folder = inside ? "app" : base
  const added = [
    ...new Set(
      left(include, folder, "index.ts").map((directory) =>
        folder === "." ? directory.split("/")[0]! : folder
      )
    ),
  ]
  const component = COMPONENTS[settings.framework!]
  if (
    component !== undefined &&
    left([...include, ...added], folder, `index.${component}`).length > 0
  )
    added.push(`${folder === "." ? "" : `${folder}/`}**/*.${component}`)
  return { folder, inside, include: added }
}

/**
 * Aliases the project can resolve (D-108): `ui.aliases` as they are when its tsconfig maps them;
 * else following the prefix its `paths` already use (`~/*`, as TanStack Start's template has); else
 * `"@/*"` added to the tsconfig that holds its compiler options, inside what it compiles, with Vite
 * told to read it. A project without a tsconfig whose framework's starter has one gets that first
 * (Next.js's, Nuxt's and SvelteKit's).
 */
function prepareAliases(
  files: Files,
  settings: Settings,
  chosen: Chosen,
  report: string[],
  manual: string[],
  starter: Starter | undefined
): Settings {
  const root = files.root
  const planned = files.absolute
  if (starter) {
    files.write("tsconfig.json", starter.tsconfig)
    report.push(`tsconfig.json: ${starter.about}`)
  }
  try {
    // Every type but `page` has a default alias.
    aliasDirectory(root, settings.aliases.ui!, planned)
    return settings
  } catch {
    // Not mapped: below.
  }
  const found = pathsOf(path.join(root, "tsconfig.json"), planned)
  if (found) {
    const prefix = Object.keys(found.paths).find((key) => key.endsWith("/*"))
    if (prefix === undefined) return settings
    const aliases = Object.fromEntries(
      Object.entries(settings.aliases).map(([type, alias]) => [
        type,
        alias!.replace(/^@\//, prefix.slice(0, -1)),
      ])
    )
    chosen.aliases = aliases
    report.push(`ui.aliases follow tsconfig's ${prefix}`)
    return { ...settings, aliases }
  }
  const candidates = [
    "tsconfig.json",
    ...[
      ...(files.read("tsconfig.json") ?? "").matchAll(
        /"path"\s*:\s*"([^"]+)"/g
      ),
    ].map((match) => {
      const target = path.posix.normalize(match[1]!)
      return target.endsWith(".json") ? target : `${target}/tsconfig.json`
    }),
  ]
  const tsconfig = candidates.find((file) =>
    /"compilerOptions"\s*:\s*\{/.test(files.read(file) ?? "")
  )
  // None to edit: placing the files then stops, saying what to add.
  if (tsconfig === undefined) return settings
  const { folder, inside, include } = sourceOf(
    root,
    files.read(tsconfig)!,
    settings
  )
  const source = folder === "." ? "./*" : `./${folder}/*`
  files.write(
    tsconfig,
    files
      .read(tsconfig)!
      .replace(
        /"compilerOptions"\s*:\s*\{/,
        (open) => `${open}\n    "paths": { "@/*": ["${source}"] },`
      )
  )
  report.push(
    `${tsconfig}: paths "@/*": ["${source}"]${inside ? ", inside its include" : ""}`
  )
  extendInclude(files, tsconfig, include, UI_INSTALLS, report, manual)
  vitePaths(files, report, manual)
  return settings
}

/** Why a tsconfig's `include` takes more: the line reporting it, and the step by hand. */
type Why = { readonly where: string; readonly what: string }
const UI_INSTALLS: Why = {
  where: "where ui installs",
  what: "what ui installs",
}

/**
 * `include` added to a tsconfig's `include`, after its last entry, spaced as the entries are; a
 * step by hand where there is no entry to follow.
 */
function extendInclude(
  files: Files,
  tsconfig: string,
  include: readonly string[],
  why: Why,
  report: string[],
  manual: string[]
): void {
  if (include.length === 0) return
  const listed = include.join(", ")
  const last = /("include"\s*:\s*\[[^\]]*?)(\s*)("[^"]*")(\s*\])/
  const before = files.read(tsconfig)!
  if (last.test(before)) {
    files.write(
      tsconfig,
      before.replace(
        last,
        (_, open: string, space: string, entry: string, close: string) =>
          `${open}${space}${[entry, ...include.map((added) => `"${added}"`)].join(`,${space || " "}`)}${close}`
      )
    )
    report.push(`${tsconfig}: include takes ${listed}, ${why.where}`)
  } else
    manual.push(
      `${tsconfig}: add ${listed} to its include, so TypeScript, Vite and Kirana compile ${why.what}`
    )
}

/**
 * The framework's component files in the `include` of the tsconfigs a workspace's aliases are
 * mapped in, the package's (`src`, where ui installs) and the app's, as a single app's get them:
 * Vite resolves the package's aliases in no `.svelte` or `.vue` file a tsconfig leaves out.
 */
function workspaceComponents(
  framework: Framework | undefined,
  entries: readonly [Files, string, Why, Lines][]
): void {
  const component = COMPONENTS[framework!]
  if (component === undefined) return
  for (const [files, folder, why, { report, manual }] of entries) {
    const tsconfig = tsconfigOf(files)
    const { include } =
      tsconfig === undefined
        ? {}
        : (readJsonc(files.read(tsconfig)!) as { include?: string[] })
    const prefix = folder === "." ? "" : `${folder}/`
    if (
      include === undefined ||
      compiles(include, `${prefix}index.${component}`)
    )
      continue
    extendInclude(
      files,
      tsconfig!,
      [`${prefix}**/*.${component}`],
      why,
      report,
      manual
    )
  }
}

/**
 * The configuration imports the design system's with its `.ts` extension, as Node.js loads it; a
 * tsconfig that type-checks the configuration (Next.js's includes every `.ts` file) must allow that.
 * Allowed in place when it emits nothing, which the option requires; else a step by hand. The
 * Angular CLI's emits, and its build's tsconfig extends it, so `allowImportingTsExtensions` there
 * fails the build (TS5096): `rewriteRelativeImportExtensions` allows the import instead.
 */
function allowTsImports(
  files: Files,
  config: string,
  report: string[],
  manual: string[]
): void {
  // Placing the files found the aliases through it, so it is there.
  const text = files.read("tsconfig.json")!
  const tsconfig = readJsonc(text) as {
    include?: string[]
    compilerOptions?: {
      allowImportingTsExtensions?: boolean
      rewriteRelativeImportExtensions?: boolean
      noEmit?: boolean
    }
  }
  const includes =
    tsconfig.include === undefined ||
    tsconfig.include.some(
      (pattern) => pattern === config || /^(\*\*\/)?\*\.ts$/.test(pattern)
    )
  const options = tsconfig.compilerOptions
  if (
    !includes ||
    !options ||
    options.allowImportingTsExtensions ||
    options.rewriteRelativeImportExtensions
  )
    return
  const option = angularApp((file) => files.read(file))
    ? "rewriteRelativeImportExtensions"
    : "allowImportingTsExtensions"
  if (!options.noEmit && option === "allowImportingTsExtensions") {
    manual.push(
      `tsconfig.json type-checks ${config}, whose import ends in .ts: set "allowImportingTsExtensions": true there, or leave ${config} out of its include`
    )
    return
  }
  files.write(
    "tsconfig.json",
    text.replace(
      /"compilerOptions"\s*:\s*\{/,
      (open) => `${open}\n    "${option}": true,`
    )
  )
  report.push(`tsconfig.json: ${option}, for ${config}'s import`)
}

/**
 * The design's axes and the project options as attributes on `<html>`, in the root document
 * `findDocument` names (Nuxt's `<Html>`); a step by hand when there is none.
 */
function setAttributes(
  files: Files,
  attributes: Readonly<Record<string, string | undefined>>,
  report: string[],
  manual: string[]
): void {
  nuxtDocument(files, report)
  const document = findDocument(
    files.scripts(),
    (file) => files.read(file),
    files.nuxt,
    viteRoot(files.root)
  )
  const listed = attributeList(attributes)
  if (document === undefined) {
    manual.push(`set <html>'s attributes: ${listed}`)
    return
  }
  const tag = htmlTag(document, files.nuxt)
  files.write(
    document,
    withAttributes(files.read(document)!, attributes, document, tag)
  )
  report.push(`${document}: ${tag} ${listed}>`)
}

/**
 * Nuxt's `<Html>` where no component of a Nuxt app renders one: Nuxt writes the document
 * itself, taking `<html>`'s attributes and classes from the `<Html>` a component renders, which
 * renders nothing and may sit anywhere in a template. A self-closing one goes first in `app.vue`'s
 * template, at Nuxt 4's `app/` or Nuxt 3's root; nothing where there is no such template.
 */
function nuxtDocument(files: Files, report: string[]): void {
  if (!files.nuxt || files.layouts().length > 0) return
  const app = ["app/app.vue", "app.vue"].find(
    (file) => files.read(file) !== undefined
  )
  const text = app === undefined ? "" : files.read(app)!
  const open = /<template\b[^>]*>(\s*)/.exec(text)
  if (!open) return
  const at = open.index + open[0].length
  files.write(app!, `${text.slice(0, at)}<Html />${open[1]}${text.slice(at)}`)
  report.push(`${app}: <Html />, which Nuxt renders <html> from`)
}

/** What a setup entry names, among the files being installed. */
function installedOf(
  module: string,
  placed: readonly Placed[]
): Placed | undefined {
  const [, type, rest] = /^@\/registry\/([a-z]+)\/(.+)$/.exec(module)!
  return placed.find(
    (file) =>
      file.file.type === type &&
      placeOf(type!, file.file.path) === placeOf(type!, rest!)
  )
}

/** An empty string in the module's own quotes: single when its imports use only those. */
const quotes = (text: string) =>
  /(from|import)\s*'/.test(text) && !/(from|import)\s*"/.test(text)
    ? "''"
    : '""'

/** Whether the `<html>` element's own tag, opening at `start`, already has an `sx`. */
function htmlTakesSx(text: string, start: number): boolean {
  return /\bsx=/.test(text.slice(start, text.indexOf(">", start)))
}

/** The colour scheme a static page is painted in before a script gives `<html>` its classes. */
const SCHEME_META = '<meta name="color-scheme" content="light dark" />'

/**
 * `SCHEME_META` in the static page whose `<html>` a script gives its classes: until the
 * script has run, `<html>` has no `color-scheme`, so a reader on a dark system would see a white
 * first frame. Classes written into the page would not do: a dev server's stylesheets wait for the
 * script too. `light dark` is the design system's own scheme until the page picks one
 * (`data-mode`), every colour a `light-dark()` pair; once the classes are on `<html>`, its
 * `color-scheme` wins over the tag. After the charset, else first in `<head>`, else after
 * `<html>`; a step by hand where the page has none of them.
 */
function schemeMeta(files: Files, report: string[], manual: string[]): void {
  const page = findDocument(
    files.scripts(),
    (file) => files.read(file),
    files.nuxt,
    viteRoot(files.root)
  )
  const text = page === undefined ? "" : files.read(page)!
  if (/<meta\b[^>]*\bname=["']?color-scheme\b/i.test(text)) return
  const charset = /<meta\b[^>]*\bcharset\b[^>]*>/i.exec(text)?.index ?? -1
  const open = [charset, htmlAt(text, page, "<head"), htmlAt(text, page)].find(
    (at) => at >= 0
  )
  if (open === undefined) {
    manual.push(
      `put ${SCHEME_META} in your HTML page's <head>: <html> has no colour scheme until a script gives it its classes`
    )
    return
  }
  const at = text.indexOf(">", open) + 1
  // On a line of its own where the next tag is on one, else beside it.
  const space = /^\s*/.exec(text.slice(at))![0]
  files.write(
    page!,
    `${text.slice(0, at)}${space}${SCHEME_META}${text.slice(at)}`
  )
  report.push(
    `${page}: ${SCHEME_META}, the scheme before <html> has its classes`
  )
}

/** A JavaScript literal for the `ui` settings, indented as a property of the configuration. */
const literal = (value: unknown, indent = "") =>
  JSON.stringify(value, null, 2).replaceAll("\n", `\n${indent}`)

/** Where `init` reports what it plans, and what is left to do by hand. */
type Lines = { report: string[]; manual: string[] }

/**
 * The planned edits for the `ui` settings and the design system's `setup`, each a line to report;
 * what cannot be done safely goes to `manual`. In a workspace (D-129) the stylesheets and the
 * `<html>` styles go into the app, `app`. The packages the configuration then imports.
 */
function setUp(
  files: Files,
  chosen: Chosen,
  item: Item,
  placed: readonly Placed[],
  settings: Settings,
  report: string[],
  manual: string[],
  app: { files: Files } & Lines = { files, report, manual }
): string[] {
  const ui = {
    ...(chosen.framework === undefined ? {} : { framework: chosen.framework }),
    ...(chosen.base === undefined ? {} : { base: chosen.base }),
    ...(chosen.aliases === undefined ? {} : { aliases: chosen.aliases }),
    ...(chosen.iconLibrary === undefined
      ? {}
      : { iconLibrary: chosen.iconLibrary }),
    ...(chosen.design === undefined ? {} : { design: chosen.design }),
    ...(chosen.allDesigns ? { allDesigns: chosen.allDesigns } : {}),
    ...(Object.keys(chosen.registries).length > 0
      ? { registries: chosen.registries }
      : {}),
  }
  const packages = configure(files, ui, item, placed, settings, report, manual)
  wire(app.files, item, placed, settings, app.report, app.manual)
  return packages
}

/** An installed file's module, `@/registry/<type>/<path>`, by the project's alias for its type. */
function aliased(module: string, settings: Settings): string {
  const [, type, rest] = /^@\/registry\/([a-z]+)\/(.+)$/.exec(module)!
  return `${settings.aliases[type as keyof Settings["aliases"]]}/${rest}`
}

/** The package whose preset holds Tailwind's utilities, which a design system's scales are read by. */
const SCALES = "@kirana-style/preset-scales"
/** What a configuration takes from it, and where from. */
const PRESET = {
  entry: "presets: [scales()]",
  statement: `import scales from "${SCALES}/preset"`,
}

/** The design's scales as `utilities.scales` takes them: an installed file by the project's alias. */
function scalesOf(
  item: Item,
  placed: readonly Placed[],
  settings: Settings
): Record<string, SetupScale[]> | undefined {
  const scales = item.setup?.utilities?.scales
  if (scales === undefined) return undefined
  const named = (source: SetupScale): SetupScale => {
    if (!source.module.startsWith("@/registry/")) return source
    if (!installedOf(source.module, placed))
      throw new RegistryError(
        `${item.name}: setup.utilities names ${source.module}, which the item does not install`
      )
    return { ...source, module: aliased(source.module, settings) }
  }
  return Object.fromEntries(
    Object.entries(scales).map(([name, sources]) => [name, sources.map(named)])
  )
}

/**
 * The planned edits to the configuration: the `ui` settings, the spread of the design system's and
 * its scales for Tailwind's utilities. The packages the configuration then imports.
 */
function configure(
  files: Files,
  ui: Record<string, unknown>,
  item: Item,
  placed: readonly Placed[],
  settings: Settings,
  report: string[],
  manual: string[]
): string[] {
  // Kirana's own setup creates one when the project has none.
  const config = CONFIGS.find((name) => files.read(name) !== undefined)!
  const setup = item.setup ?? {}
  let text = files.read(config)!
  const packages: string[] = []
  const opener = /defineConfig\(\s*\{|export default \{/
  const scales = scalesOf(item, placed, settings)
  const utilities = `utilities: ${JSON.stringify({ scales })}`
  // Written before, by an earlier `init` or by hand.
  const reads =
    scales === undefined ||
    Object.values(scales)
      .flat()
      .every(
        ({ module, export: name }) =>
          text.includes(module) && text.includes(name)
      )
  // A JSON configuration takes the settings, but cannot import the design system's configuration.
  if (config.endsWith(".json")) {
    if (Object.keys(ui).length > 0) {
      const json = JSON.parse(text) as { ui?: Record<string, unknown> }
      json.ui = { ...ui, ...json.ui }
      files.write(config, `${literal(json)}\n`)
      report.push(`${config}: ui ${JSON.stringify(ui)}`)
    }
    if (setup.config)
      manual.push(
        `${config} cannot import ${setup.config.export}: rename it kirana.config.ts and spread it into defineConfig`
      )
    if (!reads)
      manual.push(
        `${config} cannot import the scales preset: rename it kirana.config.ts and add ${PRESET.entry} (${PRESET.statement}) and ${utilities}`
      )
  } else if (!opener.test(text)) {
    const wanted = [
      ...(Object.keys(ui).length > 0 ? [`ui: ${JSON.stringify(ui)}`] : []),
      ...(setup.config ? [`...${setup.config.export}`] : []),
      ...(reads ? [] : [`${PRESET.entry} (${PRESET.statement})`, utilities]),
    ]
    if (wanted.length > 0)
      manual.push(
        `${config}: no defineConfig({ … }) to edit: add ${wanted.join(" and ")} by hand`
      )
  } else {
    const entries: string[] = []
    if (Object.keys(ui).length > 0) {
      if (/\bui\s*:/.test(text))
        manual.push(`${config} has ui already: set ${JSON.stringify(ui)} in it`)
      else {
        entries.push(`ui: ${literal(ui, "  ")}`)
        report.push(`${config}: ui ${JSON.stringify(ui)}`)
      }
    }
    if (setup.config && !text.includes(`...${setup.config.export}`)) {
      const target = installedOf(setup.config.module, placed)
      if (!target)
        throw new RegistryError(
          `${item.name}: setup.config names ${setup.config.module}, which the item does not install`
        )
      const relative = path
        .relative(
          path.dirname(path.join(files.root, config)),
          target.destination
        )
        .split(path.sep)
        .join("/")
      // A module above the configuration's folder keeps its `../`.
      const specifier = relative.startsWith("../") ? relative : `./${relative}`
      // First, so what the project's configuration names itself wins.
      entries.unshift(`...${setup.config.export}`)
      text = addImport(
        text,
        `import { ${setup.config.export} } from "${specifier}"`
      )
      report.push(`${config}: spreads ${setup.config.export} (${specifier})`)
      // A workspace's app may have no tsconfig: its aliases are the package's (D-129).
      if (
        /\.[cm]?ts$/.test(config) &&
        files.read("tsconfig.json") !== undefined
      )
        allowTsImports(files, config, report, manual)
    }
    if (!reads) {
      if (/\butilities\s*:/.test(text))
        manual.push(
          `${config} has utilities already: add ${JSON.stringify({ scales })} to it`
        )
      else {
        // The project's own presets stay, and the design's, which its configuration spreads.
        const spread =
          setup.config && installedOf(setup.config.module, placed)?.content
        if (!/\bpresets\s*:/.test(`${text}${spread}`)) {
          entries.push(PRESET.entry)
          text = addImport(text, PRESET.statement)
          packages.push(SCALES)
          report.push(`${config}: ${PRESET.entry}, from ${SCALES}/preset`)
        }
        entries.push(`utilities: ${literal({ scales }, "  ")}`)
        report.push(
          `${config}: Tailwind's utilities read ${Object.keys(scales!).join(", ")} from the design system`
        )
      }
    }
    text = text.replace(
      opener,
      (open) => `${open}${entries.map((entry) => `\n  ${entry},`).join("")}`
    )
    // An empty `defineConfig({})` keeps its closing brace on a line of its own.
    files.write(config, text.replace(/,\}\)/, ",\n})"))
  }
  return packages
}

/**
 * A design system's stylesheet as a configuration's `css` list names it (Nuxt's): its alias, unless
 * the file is installed outside the app, into a workspace's package (D-129). Nuxt resolves the list
 * itself, without the alias Kirana's plugin resolves for scripts, and imports each entry from
 * `.nuxt/css.mjs`, where a relative path does not reach: such a file is named from the app's root,
 * `~~/`.
 */
function listedSpecifier(
  files: Files,
  config: string,
  alias: string,
  target: Placed
): string {
  const relative = path
    .relative(path.dirname(path.join(files.root, config)), target.destination)
    .split(path.sep)
    .join("/")
  return relative.startsWith("../") ? `~~/${relative}` : alias
}

/** The planned edits that load the design system's stylesheets and give `<html>` its styles. */
function wire(
  files: Files,
  item: Item,
  placed: readonly Placed[],
  settings: Settings,
  report: string[],
  manual: string[]
): void {
  const setup = item.setup ?? {}
  const angular = angularApp((file) => files.read(file))
  if (angular !== undefined) {
    wireAngular(
      files,
      item.name,
      setup,
      placed,
      angular,
      settings,
      report,
      manual
    )
    return
  }
  const scripts = files.scripts()
  const loader = stylesheetEntry(scripts, (file) => files.read(file))
  // A configuration that lists the stylesheet (Nuxt's) runs in Node: `<html>` is not its to set.
  const entry = loader?.listed ? undefined : loader?.file
  // Where Kirana's stylesheet is a PostCSS directive (`@kirana;`, as in Next.js's globals.css).
  const cssEntry =
    loader === undefined
      ? files.stylesheets().find((file) => DIRECTIVE.test(files.read(file)!))
      : undefined
  const installed = (stylesheet: string) => {
    const target = installedOf(stylesheet, placed)
    if (!target)
      throw new RegistryError(
        `${item.name}: setup.stylesheets names ${stylesheet}, which the item does not install`
      )
    return target
  }
  for (const stylesheet of setup.stylesheets ?? []) {
    if (loader !== undefined) {
      const { file, listed } = loader
      const specifier = listed
        ? listedSpecifier(
            files,
            file,
            aliased(stylesheet, settings),
            installed(stylesheet)
          )
        : aliased(stylesheet, settings)
      if (!files.read(file)!.includes(specifier)) {
        files.write(file, withStylesheet(files.read(file)!, specifier, listed))
        report.push(loadsLine(file, specifier, listed))
      }
    } else if (cssEntry !== undefined) {
      const target = installed(stylesheet)
      const relative = path
        .relative(
          path.dirname(path.join(files.root, cssEntry)),
          target.destination
        )
        .split(path.sep)
        .join("/")
      const imported = relative.startsWith("../") ? relative : `./${relative}`
      const css = files.read(cssEntry)!
      // CSS takes @import before every other rule.
      if (!css.includes(imported)) {
        files.write(cssEntry, `@import "${imported}";\n${css}`)
        report.push(`${cssEntry}: imports ${imported}`)
      }
    } else
      manual.push(
        `import "${aliased(stylesheet, settings)}" after Kirana's stylesheet`
      )
  }
  if (setup.document) {
    const { export: name } = setup.document
    const specifier = aliased(setup.document.module, settings)
    nuxtDocument(files, report)
    const documents = files.layouts()
    const html = documents.length === 1 ? documents[0]! : undefined
    const tag = html === undefined ? "<html" : htmlTag(html, files.nuxt)
    const start = html === undefined ? -1 : htmlAt(files.read(html)!, html, tag)
    // A server hook sets SvelteKit's classes: its `app.html` is static, and Svelte has no
    // `<svelte:html>`.
    const kit = files.listed["@sveltejs/kit"]
    const hook = HOOKS.find((file) => files.read(file) !== undefined)
    // A script entry sets them before the app renders; a component runs on the server too.
    const script = entry !== undefined && !TEMPLATE_FILE.test(entry)
    if (html !== undefined && !htmlTakesSx(files.read(html)!, start)) {
      // A Vue template binds it (Nuxt's `<Html>`), where JSX and Astro take an expression.
      const sx = html.endsWith(".vue") ? `:sx="${name}"` : `sx={${name}}`
      const text = files.read(html)!
      const at = start + tag.length
      const withSx = `${text.slice(0, at)} ${sx}${text.slice(at)}`
      // A Vue component without a script gets one for the import.
      const scripted =
        html.endsWith(".vue") && !/<script\b/i.test(withSx)
          ? `<script setup>\n</script>\n\n${withSx}`
          : withSx
      files.write(
        html,
        addImport(scripted, `import { ${name} } from "${specifier}"`)
      )
      report.push(`${html}: ${tag} ${sx}>`)
    } else if (html === undefined && documents.length === 0 && kit) {
      const major = svelteKitMajor(kit)
      if (hook === undefined) {
        files.write(HOOKS[0], hookOf(name, specifier, major))
        report.push(`${HOOKS[0]}: sets <html>'s classes from ${name}`)
      } else if (!files.read(hook)!.includes(`props(${name})`)) {
        // The project's own hook keeps its `handle`, which runs after the one that sets the classes.
        const hooked = withDocument(
          files.read(hook)!,
          hook.endsWith(".ts"),
          name,
          specifier,
          major
        )
        if (hooked === undefined)
          manual.push(
            `${hook}: give <html> the design system's styles in handle's transformPageChunk: html.replace("<html", \`<html class="\${props(${name}).className ?? ""}"\`), with import { props } from "@kirana-style/core" and import { ${name} } from "${specifier}"`
          )
        else {
          files.write(hook, hooked.text)
          report.push(
            `${hook}: sets <html>'s classes from ${name}${hooked.sequenced ? ", in a handle that runs before the project's own (sequence)" : ""}`
          )
        }
      }
    } else if (
      html === undefined &&
      documents.length === 0 &&
      script &&
      files.read(entry)!.includes(`props(${name})`)
    ) {
      // Set up already: the page may still lack the scheme.
      schemeMeta(files, report, manual)
    } else if (html === undefined && documents.length === 0 && script) {
      // A static index.html cannot take sx: the entry sets the classes before the app renders.
      const imported = addImport(
        addImport(
          files.read(entry)!,
          `import { props } from "@kirana-style/core"`
        ),
        `import { ${name} } from "${specifier}"`
      )
      const imports = [
        ...imported.matchAll(/^import\b[^;]*?["'][^"'\n]+["'];?[ \t]*$/gm),
      ]
      const end = imports.at(-1)!.index + imports.at(-1)![0].length
      // `props()` gives Solid `class`, as its JSX spells it, and every other framework `className`.
      const field = settings.framework === "solid" ? "class" : "className"
      const empty = quotes(imported)
      const classes = `props(${name}).${field} ?? ${empty}`
      const statement = files.inertia
        ? guarded(classes, empty[0]!)
        : `document.documentElement.className = ${classes}`
      files.write(
        entry,
        `${imported.slice(0, end)}\n\n${statement}${imported.slice(end)}`
      )
      report.push(`${entry}: sets <html>'s classes from ${name}`)
      schemeMeta(files, report, manual)
    } else
      manual.push(
        `give <html> the design system's styles: <html sx={${name}}>, with import { ${name} } from "${specifier}"`
      )
    // SolidStart renders `<html>` in its server entry, which only the server build compiles, and it
    // builds the client first: the client's stylesheet would be written without the document's
    // styles. The stylesheet's entry, which the client builds, imports them too.
    if (
      html !== undefined &&
      SERVER_ENTRY.test(html) &&
      entry !== undefined &&
      entry !== html &&
      files.read(html)!.includes(`sx={${name}}`) &&
      !files.read(entry)!.includes(`"${specifier}"`)
    ) {
      files.write(entry, addImport(files.read(entry)!, `import "${specifier}"`))
      report.push(
        `${entry}: imports ${specifier}, so the client's stylesheet holds <html>'s styles`
      )
    }
  }
}

/**
 * `<html>`'s classes in an Inertia app's entry, which `@inertiajs/vite` also builds for the server,
 * where there is no document; added to the ones the server's view wrote there (`dark`). `quote` is
 * the module's own.
 */
const guarded = (classes: string, quote: string): string =>
  `// Inertia runs this entry on the server too, which has no document.
if (typeof document !== ${quote}undefined${quote}) {
  document.documentElement.classList.add(
    ...(${classes}).split(${quote} ${quote}).filter(Boolean)
  )
}`

/** A server's entry, which renders the document and which only the server build compiles. */
const SERVER_ENTRY = /(?:^|\/)entry-server\.[cm]?[jt]sx?$/

/**
 * `wire` on the Angular CLI: the design system's stylesheets listed in `angular.json`'s
 * `styles` after Kirana's, by their paths in the project, since `styles` resolves no alias. Its
 * builders compile every module of the source folder but the entry (`main.ts`), which would call
 * the uncompiled `props()` on the compiled, string-typed handles; `src/index.html` is static. So
 * `<html>`'s classes are set in a module of their own beside the entry, which the entry imports
 * before the app's modules, and `src/index.html` says the scheme until it has.
 */
function wireAngular(
  files: Files,
  item: string,
  setup: NonNullable<Item["setup"]>,
  placed: readonly Placed[],
  angular: AngularApp,
  settings: Settings,
  report: string[],
  manual: string[]
): void {
  const stylesheets = (setup.stylesheets ?? []).map((stylesheet) => {
    const target = installedOf(stylesheet, placed)
    if (!target)
      throw new RegistryError(
        `${item}: setup.stylesheets names ${stylesheet}, which the item does not install`
      )
    return path
      .relative(files.root, target.destination)
      .split(path.sep)
      .join("/")
  })
  const listed =
    stylesheets.length === 0
      ? undefined
      : withStyles(files.read(ANGULAR_JSON)!, angular, stylesheets)
  if (listed !== undefined) {
    files.write(ANGULAR_JSON, listed.text)
    report.push(stylesLine(listed.added))
  }
  if (!setup.document) return
  const { export: name } = setup.document
  const specifier = aliased(setup.document.module, settings)
  const { entry } = angular
  const text = entry === undefined ? undefined : files.read(entry)
  const module = path.posix.join(path.posix.dirname(entry ?? ""), "document.ts")
  const existing = files.read(module)
  if (
    text === undefined ||
    (existing !== undefined && !existing.includes(`props(${name})`))
  ) {
    manual.push(
      `give <html> the design system's styles: document.documentElement.className = props(${name}).className ?? "" in a module the entry imports, with import { props } from "@kirana-style/core" and import { ${name} } from "${specifier}"`
    )
    return
  }
  if (existing === undefined) {
    files.write(
      module,
      `import { props } from "@kirana-style/core"

import { ${name} } from "${specifier}"

/** \`<html>\`'s classes from the design system's styles: Angular's builder compiles no entry. */
document.documentElement.className = props(${name}).className ?? ""
`
    )
    report.push(`${module}: sets <html>'s classes from ${name}`)
  }
  if (!/(["'])\.\/document\1/.test(text)) {
    files.write(entry!, withDocumentImport(text))
    report.push(`${entry}: imports ./document`)
  }
  schemeMeta(files, report, manual)
}

/**
 * `init`: plans Kirana's setup, the design system and its wiring, then writes it all, installs the
 * packages and records the lockfile. Exit 1 when a document cannot be read or the setup cannot be
 * planned, 2 for an unknown option, settings it cannot use, or flags that disagree with the preset or
 * the template.
 */
export async function runInit(
  args: readonly string[],
  start: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs(
    "init",
    args,
    [
      "--dry-run",
      "--overwrite",
      ALLOW_NEWER,
      "--no-check",
      "--no-format",
      "--pointer",
      "--no-pointer",
      "--rtl",
      "--no-rtl",
      "--all-designs",
    ],
    [
      "--framework",
      "--base",
      "--registry",
      "--design",
      "--template",
      "--preset",
      "--workspace",
      "--with",
    ]
  )
  const chosen =
    typeof parsed === "string"
      ? parsed
      : chosenOf(parsed.values, parsed.flags.has("--all-designs"))
  if (typeof parsed === "string" || typeof chosen === "string") {
    write(`${typeof parsed === "string" ? parsed : (chosen as string)}\n`)
    return 2
  }
  const asked = optionAttributes(parsed.flags)
  if (typeof asked === "string") {
    write(`kirana-style ui init: ${asked}\n`)
    return 2
  }
  // The project: where the command runs, or the template's new directory.
  let cwd = start
  // The registry's items a template's files import, added with the design system.
  let templateItems: readonly string[] = []
  const template = parsed.values.get("--template")?.at(-1)
  if (parsed.rest.length > (template === undefined ? 0 : 1)) {
    write(
      template === undefined
        ? `kirana-style ui init takes no item: ${parsed.rest.join(" ")}\n`
        : "kirana-style ui init --template takes one directory\n"
    )
    return 2
  }
  // A template's options: `--with ci,zed`, or `--with ci --with zed`.
  const withOptions = [
    ...new Set(
      (parsed.values.get("--with") ?? [])
        .flatMap((value) => value.split(","))
        .map((name) => name.trim())
        .filter((name) => name !== "")
    ),
  ]
  if (withOptions.length > 0 && template === undefined) {
    write(
      "kirana-style ui init: --with names a template's options, with --template\n"
    )
    return 2
  }
  const misnamed = withOptions.find((name) => !TEMPLATE_OPTION.test(name))
  if (misnamed !== undefined) {
    write(
      `kirana-style ui init: --with takes the names of a template's options, as ci or ci,zed, not ${misnamed}\n`
    )
    return 2
  }
  if (template !== undefined) {
    if (parsed.flags.has("--dry-run")) {
      write("kirana-style ui init: --dry-run cannot start from a template\n")
      return 2
    }
    try {
      ;({ directory: cwd, items: templateItems } = await startTemplate(
        template,
        parsed.rest[0],
        cwd,
        chosen.registries,
        write,
        options,
        (unpacked) =>
          vetTemplate(unpacked, parsed.values, chosen, start, options),
        // The flags `init` goes on with once a failed install is put right.
        [
          ...parsed.flags,
          ...[...parsed.values]
            .filter(
              ([option]) => option !== "--template" && option !== "--with"
            )
            .flatMap(([option, values]) =>
              values.flatMap((value) => [option, value])
            ),
        ],
        withOptions
      ))
    } catch (error) {
      write(`${(error as Error).message}\n`)
      return error instanceof Disagreement ? 2 : 1
    }
  }
  let settings: Settings
  let loaded: Settings
  try {
    loaded = await loadSettings(cwd, options.load)
    settings = withChosen(loaded, chosen)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 2
  }
  // Another base asked of a project set up already, with items installed: switched, every item
  // placed again for it, rather than left to an edit by hand that `ui add` then refuses.
  if (
    template === undefined &&
    chosen.base !== undefined &&
    chosen.base !== loaded.base &&
    loaded.file !== undefined &&
    hasUi(loaded.file) &&
    Object.keys(readLockfile(loaded.root).items).length > 0
  ) {
    const others = [
      ...[...parsed.flags].filter((flag) => !SWITCH_FLAGS.includes(flag)),
      ...[...parsed.values.keys()].filter((option) => option !== "--base"),
    ]
    if (others.length > 0) {
      write(
        `kirana-style ui init --base switches the base of a project set up already, with ${SWITCH_FLAGS.join(", ")} only: not ${others.join(", ")}\n`
      )
      return 2
    }
    return switchBase(chosen.base, parsed.flags, loaded, cwd, write, options)
  }
  const configFile = findConfigAbove(cwd)
  const app = configFile === undefined ? cwd : path.dirname(configFile)
  // `--workspace`, or the app's `ui.workspace`, makes a package of the workspace the project (D-129).
  const named = settings.app !== undefined
  try {
    settings = withChosen(
      await workspaceSettings(
        app,
        settings,
        parsed.values.get("--workspace")?.at(-1),
        options.load
      ),
      chosen
    )
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 2
  }
  const root = settings.app === undefined ? app : settings.root
  const project = readProject(root)
  const appProject = root === app ? project : readProject(app)
  if (settings.framework === undefined) {
    const detected = frameworkOf(appProject)
    if (detected !== undefined) {
      settings = { ...settings, framework: detected }
      chosen.framework = detected
    }
  }

  // Kirana's own setup, as `kirana-style init` plans it: the app's, which builds the package's files.
  const generator = generatorOf(app, appProject.listed)
  const starter = starterOf(app, appProject.listed, generator)
  const next = starter === NEXT_STARTER
  const kirana = planInit(app, { typescript: starter !== undefined })
  // A server framework's templates take no component: said before the aliases, which would stop this
  // at a tsconfig such an app has no use for.
  const server = SERVERS[kirana.project.framework]
  if (settings.framework === undefined && server !== undefined) {
    write(serverOnly(server, appProject.manager))
    return 1
  }
  const appFiles = new Files(app, generator?.generated)
  const files = root === app ? appFiles : new Files(root)
  const report: string[] = []
  const manual: string[] = []
  // In a workspace, what the app gets is reported apart, as the app's.
  const appLines: Lines =
    root === app ? { report, manual } : { report: [], manual: [] }
  // A workspace's package takes Kirana's configuration alone: the app builds its files (D-129).
  const packageSteps =
    root === app
      ? []
      : planInit(root, { typescript: true }).steps.filter(
          (entry) => entry.name === "config"
        )
  for (const [step, into, lines] of [
    ...kirana.steps.map((entry) => [entry, appFiles, appLines] as const),
    ...packageSteps.map((entry) => [entry, files, { report, manual }] as const),
  ]) {
    if (step.status === "change") {
      for (const change of step.changes) into.write(change.file, change.after)
      lines.report.push(`kirana: ${step.name}: ${step.detail}`)
    } else if (step.status === "manual")
      lines.manual.push(`kirana: ${step.name}: ${step.detail}`)
  }

  let placed: Placed[]
  let planned
  let lockfile
  let icons: Icons
  // What a workspace app's aliases need installed for development (Node's types for Nuxt's).
  let aliasDevelopment: string[] = []
  // What the configurations import: the app's, and in a workspace the package's.
  const imported: { own: string[]; app: string[] } = { own: [], app: [] }
  try {
    const namespace = namespaceOf(chosen, settings)
    const indexOf = indexReader(settings, options)
    const design = await designOf(
      parsed.values.get("--design")?.at(-1),
      namespace,
      indexOf
    )
    // A preset, read with the design system's own layouts before anything is placed for it, and
    // the font items its values name.
    const preset = parsed.values.get("--preset")?.at(-1)
    const fonts: string[] = []
    let requested: { framework: Framework; by: string } | undefined
    const flag = parsed.values.get("--framework")?.at(-1) as
      | Framework
      | undefined
    if (flag !== undefined)
      requested = { framework: flag, by: `--framework ${flag}` }
    if (preset !== undefined) {
      const item = (await read(design, settings, options)).document as Item
      const given = presetOf(preset, design, item, parsed.values)
      Object.assign(chosen, given)
      settings = { ...settings, ...given }
      fonts.push(...axisItems(item.design!, given.design, design))
      if (given.framework !== undefined)
        requested = { framework: given.framework, by: `the preset ${preset}` }
    }
    // The framework a preset or --framework names, held to the one the project's packages name:
    // recorded over them, the next `ui add` installs one framework's code into the other's
    // project. With no single framework in the packages, there is nothing to hold it to.
    const packaged = frameworkOf(appProject)
    if (
      requested !== undefined &&
      packaged !== undefined &&
      requested.framework !== packaged
    )
      throw new Disagreement(
        `kirana-style ui init: ${requested.by} gives ${requested.framework}, and this project's packages are ${packaged}: nothing written; ${preset === undefined ? `pass --framework ${packaged}, or drop it` : `pass a preset for ${packaged}`}`
      )
    // Without a base, the design system's registry's default for the framework, of a list the
    // first that runs on the project's runtime, written to ui.base so that the project keeps it
    // when the registry changes its default.
    let restOfDefaults: string[] = []
    if (settings.base === undefined && settings.framework !== undefined) {
      const home = parseReference(design).namespace
      const found = await defaultBase(
        indexOf,
        home,
        settings.framework,
        runtimeOf(project.listed, settings.framework)
      )
      if (found !== undefined) {
        const { base } = found
        restOfDefaults = found.others
        chosen.base = base
        settings = { ...settings, base }
        report.push(
          `ui.base ${base}, ${home}'s default for ${settings.framework}`
        )
      }
    }
    // A base on another runtime than the project's, where the project's packages say which.
    const runtime =
      settings.framework === undefined || settings.base === undefined
        ? undefined
        : runtimeOf(project.listed, settings.framework)
    if (runtime !== undefined) {
      const home = parseReference(design).namespace
      const framework = settings.framework!
      const refused = await indexOf(home).then(
        (index) =>
          baseRefusal(
            index,
            home,
            framework,
            settings.base!,
            runtime,
            basesOf(index, framework),
            restOfDefaults
          ),
        () => undefined
      )
      if (refused)
        throw new RegistryError(
          `${refused.message}: nothing written; ${refused.fits.length > 0 ? `take a base on ${runtime} (${refused.fits.join(", ")})` : `${home} has no ${framework} base on ${runtime}`}`
        )
    }
    if (root === app)
      settings = prepareAliases(
        files,
        settings,
        chosen,
        report,
        manual,
        starter
      )
    else {
      // The package's aliases, which start with its name, written to its `ui` (D-129).
      chosen.aliases ??= { ...settings.aliases }
      if (starter) {
        appFiles.write("tsconfig.json", starter.tsconfig)
        appLines.report.push(`tsconfig.json: ${starter.about}`)
      }
      aliasDevelopment = prepareWorkspace(
        files,
        appFiles,
        settings,
        report,
        manual,
        appLines.report,
        appLines.manual
      )
      workspaceComponents(settings.framework, [
        [files, "src", UI_INSTALLS, { report, manual }],
        [
          appFiles,
          existsSync(path.join(app, "src")) ? "src" : ".",
          {
            where: "whose components import the package's",
            what: "the components that import the package's",
          },
          appLines,
        ],
      ])
    }
    if (generator)
      generatorScript(appFiles, generator, appLines.report, appLines.manual)
    // A template's items after the design system, a bare name the design system's registry's.
    const home = parseReference(design).namespace
    const items = templateItems.map((item) =>
      item.startsWith("@") ? item : `${home}/${item}`
    )
    // Right to left, the registry's direction provider with the design system, where its index
    // lists one for the project: the components' library reads its direction from it.
    const provider = `${home}/${DIRECTION_ITEM}`
    const provided =
      asked.dir === "rtl" &&
      (await indexOf(home).then(
        (index) => listsDirection(index, settings.framework, settings.base),
        () => false
      ))
    planned = await plan(
      [design, ...fonts, ...items, ...(provided ? [provider] : [])],
      settings,
      project,
      options
    )
    placed = place(planned, settings, project, files.absolute)
    const system = planned.find((entry) => entry.key === design)!.item
    // The design's icon library, in the project before a file draws from it, as its fonts are: the
    // one the preset names, or the project's where the design system names its icon packages.
    icons = {
      ranges: iconRanges(planned.map((entry) => entry.item)),
      library:
        settings.framework !== undefined &&
        (chosen.iconLibrary !== undefined ||
          system.design?.iconPackages !== undefined)
          ? iconPackages(
              settings.framework,
              settings.iconLibrary,
              onSolid2(project)
            )
          : [],
    }
    if (root !== app && !named) {
      const workspace = path.relative(app, root).split(path.sep).join("/")
      imported.app = configure(
        appFiles,
        { workspace },
        system,
        placed,
        settings,
        appLines.report,
        appLines.manual
      )
    }
    imported.own = setUp(
      files,
      chosen,
      system,
      placed,
      settings,
      report,
      manual,
      {
        files: appFiles,
        ...appLines,
      }
    )
    const imports = importFonts(
      planned,
      appFiles.scripts(),
      (file) => appFiles.read(file),
      app
    )
    for (const [file, text] of imports.edits) appFiles.write(file, text)
    appLines.report.push(...imports.report)
    appLines.manual.push(...imports.manual)
    const attributes = {
      ...(chosen.design && system.design
        ? attributesOf(system.design, chosen.design)
        : {}),
      ...asked,
    }
    if (Object.keys(attributes).length > 0)
      setAttributes(appFiles, attributes, appLines.report, appLines.manual)
    if ("dir" in asked) {
      const installed = placed.filter((file) => file.item === provider)
      const document = findDocument(
        appFiles.scripts(),
        (file) => appFiles.read(file),
        appFiles.nuxt,
        viteRoot(app)
      )
      const page =
        document === undefined
          ? undefined
          : { file: document, text: appFiles.read(document)! }
      const given = giveDirection(
        asked.dir === "rtl" ? "rtl" : "ltr",
        page,
        appFiles.listed,
        provided ? providerOf(installed, settings.aliases) : undefined,
        libraryOf(settings.base),
        direction(settings.base),
        // A project that renders the provider already, outside the provider's own files.
        appFiles
          .scripts()
          .some(
            (file) =>
              !installed.some(
                (entry) => entry.destination === path.join(app, file)
              ) && /<DirectionProvider\b/.test(appFiles.read(file)!)
          ),
        page && mountOf(page.file, page.text, (file) => appFiles.read(file))
      )
      if (given.text !== undefined) appFiles.write(given.file!, given.text)
      if (given.report !== undefined) appLines.report.push(given.report)
      if (given.manual !== undefined) manual.push(given.manual)
    }
    lockfile = readLockfile(root)
    markUntouched(placed, lockfile)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return error instanceof Disagreement ? 2 : 1
  }
  if (root !== app) {
    report.push(...appLines.report.map((line) => `app: ${line}`))
    manual.push(...appLines.manual.map((line) => `app: ${line}`))
    write(workspaceLine(settings, cwd))
  }

  const own = (line: string) => /^(app: )?kirana: /.test(line)
  for (const line of report.filter(own)) write(`${line}\n`)
  for (const { key, item, framework, base } of planned) {
    write(
      `${key} ${item.version}${framework ? ` · ${framework}/${base}` : ""}\n`
    )
    for (const file of placed.filter((entry) => entry.item === key))
      write(placedLine(file))
  }
  for (const line of report.filter((entry) => !own(entry)))
    write(`setup: ${line}\n`)
  for (const line of manual) write(`by hand: ${line}\n`)
  // Kirana's own packages, this one among them so that `kirana-style ui` runs in the project,
  // recorded exactly as a template's are: at this release, unless the design system names
  // a version of one. Other packages (Next.js's PostCSS, the design system's) as they are named. In a
  // workspace the items' packages are the package's, with the core its files import, and Kirana's
  // own setup the app's, with the fonts' packages, since the app imports their stylesheets, and the
  // icon library's, since its pages draw icons too.
  const release = await version()
  const { own: versioned, app: appPackages } = splitPackages(
    planned,
    project,
    placed,
    appProject,
    icons
  )
  const development = [
    ...kirana.development,
    ...(REGISTRY in appProject.listed ? [] : [REGISTRY]),
    ...(next
      ? NEXT_TYPESCRIPT.filter((name) => !(name in appProject.listed))
      : []),
    ...aliasDevelopment,
  ]
  const unlisted = (names: readonly string[], { listed }: Project) =>
    names.filter((name) => !(name in listed))
  const commands =
    root === app
      ? installCommands(
          project.manager,
          release,
          [...kirana.dependencies, ...unlisted(imported.own, project)],
          development,
          versioned
        )
      : installCommands(
          project.manager,
          release,
          unlisted([CORE, ...imported.own], project),
          [],
          versioned
        )
  const appCommands =
    root === app
      ? []
      : installCommands(
          appProject.manager,
          release,
          [...kirana.dependencies, ...unlisted(imported.app, appProject)],
          development,
          appPackages,
          versioned
        )
  for (const command of commands) write(`packages: ${commandLine(command)}\n`)
  for (const command of appCommands)
    write(`packages: app: ${commandLine(command)}\n`)
  if (
    await refusesNewer(
      planned,
      placed.filter(isWritten),
      parsed.flags,
      [project, appProject],
      start,
      write
    )
  )
    return 1
  if (refuses(placed, parsed.flags.has("--overwrite"), write)) return 1
  if (parsed.flags.has("--dry-run")) {
    write("dry run: nothing written\n")
    return 0
  }
  for (const into of new Set([files, appFiles]))
    for (const [file, text] of into.changed) {
      mkdirSync(path.dirname(path.join(into.root, file)), { recursive: true })
      writeFileSync(path.join(into.root, file), text)
    }
  writePlaced(placed)
  if (!installPackages(commands, project, write, options)) return 1
  if (root !== app && !installPackages(appCommands, appProject, write, options))
    return 1
  if (!parsed.flags.has("--no-format"))
    formatWritten(
      placed,
      [...new Set([files, appFiles])].map((into) => ({
        root: into.root,
        files: into.changed.keys(),
      })),
      [project, appProject],
      write,
      options
    )
  record(lockfile, planned, placed)
  writeLockfile(root, lockfile)
  write(`kirana-style.lock.json: ${planned.length} item(s) recorded\n`)
  if (parsed.flags.has("--no-check")) return 0
  return (await checkWritten(placed, root, write, designSystemsOf(planned)))
    ? 0
    : 1
}

/** The server frameworks as a message names them, and what renders their pages. */
const SERVERS: Partial<Record<string, readonly [string, string]>> = {
  laravel: ["Laravel", "Blade"],
  symfony: ["Symfony", "Twig"],
  rails: ["Ruby on Rails", "ERB"],
  phoenix: ["Phoenix", "HEEx"],
  adonisjs: ["AdonisJS", "Edge"],
}

/** Why `init` stops in a server framework's app that lists no front-end framework. */
function serverOnly(
  [name, templates]: readonly [string, string],
  manager: PackageManager
): string {
  return `kirana-style ui init: this ${name} app renders ${templates} templates, and a registry's components are React, Vue or Svelte code: nothing written
  to use them here, render your pages with Inertia first (@inertiajs/react, @inertiajs/vue3 or @inertiajs/svelte)
  to use Kirana itself in ${templates}: ${runCommand(manager, "kirana-style init")}
`
}

/** The core a workspace package's files import (D-129). */
const CORE = "@kirana-style/core"

/**
 * The install commands: Kirana's packages at `release` unless `versions` names one (the design
 * system's), recorded exactly, then the others as named. `versioned` are the items' packages
 * installed here; `versions` defaults to them, and in a workspace's app is the package's.
 */
function installCommands(
  manager: PackageManager,
  release: string,
  dependencies: readonly string[],
  development: readonly string[],
  versioned: readonly string[],
  versions: readonly string[] = versioned
): string[][] {
  const named = (entry: string) => entry.replace(/(?<=.)@.*$/, "")
  const ours = (entry: string) => isKirana(named(entry))
  const at = (name: string) =>
    versions.find((entry) => named(entry) === name) ?? `${name}@${release}`
  const unnamed = (names: readonly string[]) =>
    names.filter((name) => !versioned.some((entry) => named(entry) === name))
  const pinned = (names: readonly string[]) =>
    unnamed(names.filter(ours)).map(at)
  const others = (names: readonly string[]) =>
    unnamed(names.filter((name) => !ours(name)))
  return [
    ...installArgs(
      manager,
      [...pinned(dependencies), ...versioned.filter(ours)],
      pinned(development),
      { exact: true }
    ),
    ...installArgs(
      manager,
      [...others(dependencies), ...versioned.filter((entry) => !ours(entry))],
      others(development)
    ),
  ]
}
