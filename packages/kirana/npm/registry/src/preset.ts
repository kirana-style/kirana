/**
 * `kirana-style ui preset <code>` (KRN-DX-032, D-110): a project's design changed in one command.
 * The code is read with the installed design system's own layouts; the design goes to `ui.design`,
 * its axes to attributes on `<html>`, and every installed item is placed again as `update` writes
 * it. The font items the new values name are installed, and the packages of the icon library the
 * code names; a font no value names any more, and a library's package no file imports, are named for
 * the project to remove.
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"

import {
  appOf,
  checkWritten,
  chooseBase,
  formatWritten,
  iconRanges,
  indexReader,
  installBoth,
  isWritten,
  packageCommands,
  place,
  placedLine,
  plan,
  record,
  sayReformatted,
  scriptsOf,
  writeCommands,
  writeEdits,
  writePlaced,
} from "./add.ts"
import type { Placed, Planned } from "./add.ts"
import { importsOf, packageOf } from "./build.ts"
import { failureLine, parseArgs } from "./command.ts"
import type { Options } from "./command.ts"
import {
  DIRECTION_ITEM,
  giveDirection,
  listsDirection,
  mountOf,
  providerOf,
} from "./direction.ts"
import { allAxisItems, axisItems, importFonts } from "./font.ts"
import { iconPackages } from "./icons.ts"
import { readLockfile, writeLockfile } from "./lockfile.ts"
import {
  frameworkOf,
  onSolid2,
  readProject,
  TEMPLATE_FILE,
  viteRoot,
} from "./project.ts"
import type { Project } from "./project.ts"
import { parseReference, read } from "./read.ts"
import { ALLOW_NEWER, refusesNewer } from "./release.ts"
import { FRAMEWORKS, ICON_LIBRARIES } from "./schema.ts"
import type { Settings } from "./settings.ts"
import { installedProject, statusOf } from "./status.ts"
import type { Design, Framework, IconLibrary, Item } from "./types.ts"
import { reconcile, recordStatuses } from "./update.ts"

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

/**
 * The values a code holds, by axis, read with the layout its first letter names: the rest is a
 * base-62 number holding one index per field from bit 0, and an index past a list's end reads as
 * its first value. Undefined when no layout reads it.
 */
export function decodePreset(
  code: string,
  design: Design
): Record<string, string> | undefined {
  const layout = design.presets?.[code[0] ?? ""]
  const digits = code.slice(1)
  if (!layout || !/^[0-9A-Za-z]+$/.test(digits)) return undefined
  let value = 0
  for (const digit of digits) value = value * 62 + BASE62.indexOf(digit)
  const values: Record<string, string> = {}
  let offset = 0
  // Division rather than shifts: JavaScript's bitwise operators truncate to 32 bits.
  for (const field of layout) {
    const index = Math.floor(value / 2 ** offset) % 2 ** field.bits
    values[field.axis] = field.values[index] ?? field.values[0]!
    offset += field.bits
  }
  return values
}

/** The settings a decoded preset gives: its design axes, and the framework, base and icon library it names. */
export function settingsOf(
  values: Readonly<Record<string, string>>,
  design: Design
): Pick<Settings, "design"> &
  Partial<Pick<Settings, "framework" | "base" | "iconLibrary">> {
  const { framework, base, iconLibrary } = values
  return {
    design: Object.fromEntries(
      Object.entries(values).filter(([axis]) => axis in design.axes)
    ),
    ...(FRAMEWORKS.includes(framework as Framework)
      ? { framework: framework as Framework }
      : {}),
    ...(base === undefined ? {} : { base }),
    ...(ICON_LIBRARIES.includes(iconLibrary as IconLibrary)
      ? { iconLibrary: iconLibrary as IconLibrary }
      : {}),
  }
}

/** Nuxt's `<Html>`, which a Vue component of a Nuxt app renders for the document's `<html>`. */
const NUXT_HTML = "<Html"

/** The tag that opens the root document in `file`: Nuxt's `<Html>` in a Nuxt app's Vue component, else `<html`. */
export const htmlTag = (file: string, nuxt: boolean): string =>
  nuxt && file.endsWith(".vue") ? NUXT_HTML : "<html"

/** An Astro component's frontmatter. */
const FRONTMATTER = /^---[ \t]*\r?\n(?:.*\r?\n)*?---[ \t]*(?:\r?\n|$)/

/** A static page: Vite's `index.html`, SvelteKit's `app.html`, a Blade view. */
const PAGE_FILE = /\.(?:html|php)$/

/**
 * Where `file` opens `tag`, `<html>` unless it is Nuxt's `<Html>`; -1 where it renders none. The
 * element, not a mention: in a script, outside comments (a design system's own module may describe
 * what `<html>` takes) and strings (a SvelteKit server hook rewrites `<html` in the rendered
 * page); in a page or a `TEMPLATE_FILE`, in its markup, outside its scripts, its frontmatter and
 * its comments.
 */
export function htmlAt(text: string, file = "", tag = "<html"): number {
  const markup = TEMPLATE_FILE.test(file) || PAGE_FILE.test(file)
  let at = TEMPLATE_FILE.test(file)
    ? (FRONTMATTER.exec(text)?.[0].length ?? 0)
    : 0
  // Tags are matched in any case: `<SCRIPT>` is a script too.
  const lower = text.toLowerCase()
  for (; at < text.length; at++) {
    const char = text[at]!
    if (!markup && text.startsWith("//", at)) {
      const end = text.indexOf("\n", at)
      at = end < 0 ? text.length : end
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2)
      at = end < 0 ? text.length : end + 1
    } else if (markup && text.startsWith("<!--", at)) {
      const end = text.indexOf("-->", at + 4)
      at = end < 0 ? text.length : end + 2
    } else if (
      markup &&
      lower.startsWith("<script", at) &&
      /[\s>]/.test(text[at + "<script".length] ?? "")
    ) {
      const end = lower.indexOf("</script", at)
      at = end < 0 ? text.length : end
    } else if (!markup && (char === '"' || char === "'" || char === "`")) {
      // A quote ends at its closing quote or, unless a template's, at the end of its line.
      for (at++; at < text.length && text[at] !== char; at++)
        if (text[at] === "\\") at++
        else if (text[at] === "\n" && char !== "`") break
    } else if (
      text.startsWith(tag, at) &&
      /[\s/>]/.test(text[at + tag.length] ?? "")
    )
      return at
  }
  return -1
}

/** Whether `file` renders `tag`: `htmlAt` finds it. */
export const rendersHtml = (text: string, file = "", tag = "<html"): boolean =>
  htmlAt(text, file, tag) >= 0

/** The index of the first character from `at` that is neither space nor a comment. */
function skipTrivia(text: string, at: number): number {
  for (;;) {
    while (at < text.length && /\s/.test(text[at]!)) at++
    if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at)
      at = end < 0 ? text.length : end
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2)
      at = end < 0 ? text.length : end + 2
    } else return at
  }
}

/**
 * The index after the value that starts at `start`, at the depth it starts: the `,` or closing
 * bracket that ends it (the bracket alone without `commas`), past strings, comments and brackets.
 */
function valueEnd(text: string, start: number, commas = true): number {
  let depth = 0
  for (let at = start; at < text.length; at++) {
    const char = text[at]!
    // A value's own comment ends it, as its comma does: `b: 1 // the default`.
    const comment = text.startsWith("//", at) || text.startsWith("/*", at)
    if (comment && commas && depth === 0) return at
    if (char === '"' || char === "'" || char === "`") {
      for (at++; at < text.length && text[at] !== char; at++)
        if (text[at] === "\\") at++
    } else if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at)
      at = end < 0 ? text.length : end
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2)
      at = end < 0 ? text.length : end + 1
    } else if (char === "{" || char === "[" || char === "(") depth++
    else if (char === "}" || char === "]" || char === ")") {
      if (depth === 0) return at
      depth--
    } else if (commas && char === "," && depth === 0) return at
  }
  return text.length
}

/**
 * The `ui` object of a configuration module with these keys set: a key it has gets its value
 * replaced, one it lacks is added first; everything else is left as written. Undefined when the
 * module has no `ui: {`.
 */
export function setUi(
  text: string,
  values: Readonly<Record<string, unknown>>
): string | undefined {
  const opener = /(["']?)ui\1\s*:\s*\{/.exec(text)
  if (!opener) return undefined
  const open = opener.index + opener[0].length
  // The object's own closing brace, past its commas.
  const close = valueEnd(text, open, false)
  let body = text.slice(open, close)
  const literal = (value: unknown) =>
    JSON.stringify(value, null, 2).replaceAll("\n", "\n    ")
  for (const [key, value] of Object.entries(values)) {
    // The key at the object's own depth: after its `{` or a `,`, never inside a nested value.
    let found: { start: number; end: number } | undefined
    for (let at = skipTrivia(body, 0); at < body.length;) {
      const property = new RegExp(`^(["']?)${key}\\1\\s*:\\s*`).exec(
        body.slice(at)
      )
      const end = valueEnd(body, at + (property?.[0].length ?? 0))
      if (property) {
        // The value alone, without the space before what ends it.
        let last = end
        while (/\s/.test(body[last - 1]!)) last--
        found = { start: at + property[0].length, end: last }
        break
      }
      at = skipTrivia(body, end + 1)
    }
    body = found
      ? `${body.slice(0, found.start)}${literal(value)}${body.slice(found.end)}`
      : `\n    ${key}: ${literal(value)},${body}`
  }
  return `${text.slice(0, open)}${body}${text.slice(close)}`
}

/**
 * `<html …>` with these attributes set, each replaced where the tag has it (bare, quoted or as a JSX
 * expression) and added where it does not; an empty value is written bare, an undefined one removed.
 * The element is where `htmlAt` finds it in `file`, opened by `tag`: Nuxt's `<Html`.
 */
export function withAttributes(
  text: string,
  attributes: Readonly<Record<string, string | undefined>>,
  file = "",
  tag = "<html"
): string {
  const start = htmlAt(text, file, tag)
  const end = text.indexOf(">", start)
  let opening = text.slice(start, end)
  for (const [name, value] of Object.entries(attributes)) {
    const written = value === "" ? name : `${name}="${value}"`
    const found = new RegExp(
      `\\s${name}(?:=(?:"[^"]*"|'[^']*'|\\{[^}]*\\}))?(?=[\\s/]|$)`
    ).exec(opening)
    if (found)
      opening = `${opening.slice(0, found.index)}${value === undefined ? "" : ` ${written}`}${opening.slice(found.index + found[0].length)}`
    else if (value !== undefined)
      opening = `${tag} ${written}${opening.slice(tag.length)}`
  }
  return `${text.slice(0, start)}${opening}${text.slice(end)}`
}

/** Attributes as a command prints them: as `withAttributes` writes them, and `without` the removed. */
export const attributeList = (
  attributes: Readonly<Record<string, string | undefined>>
) =>
  Object.entries(attributes)
    .map(([name, value]) =>
      value === undefined
        ? `without ${name}`
        : value === ""
          ? name
          : `${name}="${value}"`
    )
    .join(" ")

/**
 * The static pages that hold `<html>` where no script renders it: a Vite app's, then the Angular
 * CLI's, then SvelteKit's template, then the Blade view Inertia renders every page into on
 * Laravel.
 */
const PAGES = [
  "index.html",
  "src/index.html",
  "src/app.html",
  "resources/views/app.blade.php",
]

/**
 * The root document, relative to the project: the one script or component that renders `<html>` (a
 * layout; in a Nuxt app, the Vue component that renders `<Html>`), else the first of
 * `PAGES` the project has, in `folder` when Vite's `root` names one; undefined when there
 * is neither, or several layouts.
 */
export function findDocument(
  scripts: readonly string[],
  textOf: (file: string) => string | undefined,
  nuxt = false,
  folder = ""
): string | undefined {
  const layouts = scripts.filter((file) =>
    rendersHtml(textOf(file)!, file, htmlTag(file, nuxt))
  )
  if (layouts.length > 0) return layouts.length === 1 ? layouts[0] : undefined
  return PAGES.map((page) => path.posix.join(folder, page)).find(
    (page) => textOf(page) !== undefined
  )
}

/** `findDocument` on the files on disk, as an absolute path, and the tag that opens it there. */
export function documentOf(
  root: string
): { file: string; tag: string } | undefined {
  const nuxt = "nuxt" in readProject(root).listed
  const found = findDocument(
    scriptsOf(root),
    (file) => {
      const absolute = path.join(root, file)
      return existsSync(absolute) ? readFileSync(absolute, "utf8") : undefined
    },
    nuxt,
    viteRoot(root)
  )
  return found === undefined
    ? undefined
    : { file: path.join(root, found), tag: htmlTag(found, nuxt) }
}

/** The attribute the registry's reset reads to give enabled buttons `cursor: pointer`. */
const POINTER = "data-pointer"

/**
 * The project options on `<html>`, as shadcn/ui spells them: `--pointer` and `--rtl` set
 * them, `--no-pointer` and `--no-rtl` take them off. The `ui` settings do not keep them: Kirana's
 * components use logical properties, so no later command rewrites anything for them, and `<html>`
 * stays the one place that says what the project has. The message for exit 2 when both of a pair
 * are given.
 */
export function optionAttributes(
  flags: ReadonlySet<string>
): Record<string, string | undefined> | string {
  const attributes: Record<string, string | undefined> = {}
  for (const [option, name, value] of [
    ["pointer", POINTER, ""],
    ["rtl", "dir", "rtl"],
  ] as const) {
    const on = flags.has(`--${option}`)
    const off = flags.has(`--no-${option}`)
    if (on && off) return `--${option} and --no-${option} contradict each other`
    if (on) attributes[name] = value
    else if (off) attributes[name] = undefined
  }
  return attributes
}

/** Each base's headless library, as a step by hand names it. */
const LIBRARIES: Readonly<Record<string, string>> = {
  kirana: "Kirana Primitives",
  base: "Base UI",
  aria: "React Aria",
  ark: "Ark UI",
  reka: "Reka UI",
  bits: "Bits UI",
  uisdk: "ui-sdk",
  ng: "NG Primitives",
}

/** A base's headless library as a step by hand names it, by no name for a base it does not know. */
export const libraryOf = (base: string | undefined) =>
  LIBRARIES[base ?? ""] ?? "your components' library"

/**
 * Where a component library reads direction from rather than `dir`, and the registry has no
 * `direction` item for the project to install (`direction.ts` writes the step where it has): a
 * step by hand that names the project's base. Every base of Kirana UI's registry has its
 * provider as that item, a `DirectionProvider` whatever the library calls it (React Aria's
 * `I18nProvider`, Ark UI's `LocaleProvider`).
 */
export const direction = (base: string | undefined) =>
  `dir="rtl" is on <html>: give ${libraryOf(base)} the direction too, which it reads from a provider: wrap the app in the registry's DirectionProvider (kirana-style ui add direction)`

/** The design's axes as `<html>` attributes. */
export const attributesOf = (
  design: Design,
  values: Readonly<Record<string, string>>
) =>
  Object.fromEntries(
    Object.entries(values).map(([axis, value]) => [
      design.axes[axis]!.attribute,
      value,
    ])
  )

/**
 * The settings file `file` with `values` set in its `ui`: a JSON one rewritten, a script's `ui: { … }`
 * edited in place (`setUi`); undefined for a script with no `ui` object.
 */
function withUi(
  file: string,
  values: Readonly<Record<string, unknown>>
): string | undefined {
  const text = readFileSync(file, "utf8")
  if (!file.endsWith(".json")) return setUi(text, values)
  const json = JSON.parse(text) as { ui?: Record<string, unknown> }
  return `${JSON.stringify({ ...json, ui: { ...json.ui, ...values } }, null, 2)}\n`
}

/** What `init --base` takes beside the base when it switches a project's. */
export const SWITCH_FLAGS = [
  "--dry-run",
  "--overwrite",
  ALLOW_NEWER,
  "--no-check",
  "--no-format",
]

/**
 * `init --base <base>` in a project set up already, with items installed: `ui.base` set and
 * every installed item placed again for the base, as `preset` places them. A file the project left
 * as written (or only reformatted) takes the base's; one it changed stops it, nothing written,
 * unless `flags` has `--overwrite`. The base's packages are installed and the lockfile records each
 * item's base; the packages only the old base needed are named for the project to remove.
 */
export async function switchBase(
  base: string,
  flags: ReadonlySet<string>,
  settings: Settings,
  cwd: string,
  write: (text: string) => void,
  options: Options
): Promise<number> {
  const project = readProject(settings.root)
  const lockfile = readLockfile(project.root)
  const next: Settings = { ...settings, base }
  write(`base: ${base}, every installed item placed again for it\n`)
  const { statuses, failures } = await statusOf(
    [],
    next,
    project,
    lockfile,
    options,
    (key, item, locked) =>
      item.frameworks
        ? chooseBase(key, item, settings.framework ?? locked.framework, base)
        : {}
  )
  for (const failure of failures) write(failureLine(failure))
  if (failures.length > 0) return 1
  const { writes, deletes, conflicts } = reconcile(
    statuses.filter((status) =>
      status.files.some((file) => file.registry !== "same" || file.restyled)
    ),
    project.root,
    flags.has("--overwrite"),
    (status) =>
      write(
        `${status.key}${status.planned.framework ? ` · ${status.planned.framework}/${status.planned.base}` : ""}\n`
      ),
    write
  )
  // The settings file exists: `init` switches only a project whose settings have `ui`.
  const configFile = settings.file!
  const config = withUi(configFile, { base })
  if (config === undefined) {
    write(
      `${configFile}: no ui: { … } to set the base in; set ui.base by hand\n`
    )
    return 1
  }
  write(
    `settings: ${path.relative(project.root, configFile)}: ui ${JSON.stringify({ base })}\n`
  )
  // The packages the old base needed and no item on the new one does.
  const needed = new Set(
    statuses.flatMap((status) => Object.keys(status.planned.packages))
  )
  const unused = [
    ...new Set(
      statuses.flatMap(({ item, locked }) =>
        Object.keys(
          (locked.framework === undefined
            ? undefined
            : item.frameworks?.[locked.framework]?.[locked.base!]
                ?.dependencies) ?? {}
        ).filter((name) => !needed.has(name) && name in project.listed)
      )
    ),
  ].sort()
  if (unused.length > 0)
    write(
      `unused: ${unused.join(", ")}, which no item on the ${base} base needs: remove with the project's package manager\n`
    )
  const appProject = appOf(settings, project)
  const commands = await packageCommands(
    statuses.map((status) => status.planned),
    project,
    writes,
    appProject,
    { ranges: iconRanges(statuses.map((status) => status.item)) }
  )
  writeCommands(commands, write)
  if (
    await refusesNewer(
      statuses,
      writes,
      flags,
      [project, appProject],
      cwd,
      write
    )
  )
    return 1
  if (conflicts.length > 0) {
    write(
      `${conflicts.length} file(s) you changed would change: nothing written; --overwrite replaces them\n`
    )
    return 1
  }
  if (flags.has("--dry-run")) {
    write("dry run: nothing written\n")
    return 0
  }
  writeFileSync(configFile, config)
  writePlaced(writes)
  for (const file of deletes) unlinkSync(file)
  if (!installBoth(commands, project, appProject, write, options)) return 1
  if (!flags.has("--no-format"))
    formatWritten(
      writes,
      [{ root: path.dirname(configFile), files: [path.basename(configFile)] }],
      [project, appProject],
      write,
      options
    )
  recordStatuses(lockfile, statuses, writes)
  writeLockfile(project.root, lockfile)
  write(`kirana-style.lock.json: ${statuses.length} item(s) recorded\n`)
  if (flags.has("--no-check")) return 0
  return (await checkWritten(writes, project.root, write)) ? 0 : 1
}

/**
 * Those of `packages` a project lists that nothing imports: neither a file about to be written
 * (`written`, their texts) nor a script of the projects but those `replaced`.
 */
function unimported(
  packages: readonly string[],
  projects: readonly Project[],
  written: readonly string[],
  replaced: ReadonlySet<string>
): string[] {
  const listed = packages.filter((name) =>
    projects.some((project) => name in project.listed)
  )
  if (listed.length === 0) return []
  const kept = projects
    .flatMap(({ root }) => scriptsOf(root).map((file) => path.join(root, file)))
    .filter((file) => !replaced.has(file))
    .map((file) => readFileSync(file, "utf8"))
  const imported = new Set(
    [...written, ...kept].flatMap((text) => importsOf(text).map(packageOf))
  )
  return listed.filter((name) => !imported.has(name)).sort()
}

/** `preset <code>`. */
export async function runPreset(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const parsed = parseArgs("preset", args, [
    "--dry-run",
    "--overwrite",
    ALLOW_NEWER,
    "--no-check",
    "--no-format",
    "--pointer",
    "--no-pointer",
    "--rtl",
    "--no-rtl",
  ])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  const asked = optionAttributes(parsed.flags)
  if (typeof asked === "string") {
    write(`kirana-style ui preset: ${asked}\n`)
    return 2
  }
  if (parsed.rest.length !== 1) {
    write("kirana-style ui preset takes one code\n")
    return 2
  }
  const code = parsed.rest[0]!
  const found = await installedProject("preset", cwd, write, options)
  if (found === undefined) return 2
  const { settings, project, lockfile } = found

  // The installed design system, as its registry has it now.
  let system: { key: string; item: Item } | undefined
  try {
    for (const key of Object.keys(lockfile.items)) {
      const item = (await read(key, settings, options)).document as Item
      if (item.type === "design-system" && item.design) {
        system = { key, item }
        break
      }
    }
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 1
  }
  if (!system) {
    write(
      "no design system with a design is installed: kirana-style ui init installs one\n"
    )
    return 1
  }
  const design = system.item.design!
  const values = decodePreset(code, design)
  if (!values) {
    write(
      `${code} is not a preset code of ${system.key}, whose layouts start with ${Object.keys(design.presets ?? {}).join(", ") || "nothing"}\n`
    )
    return 1
  }
  const chosen = settingsOf(values, design)
  // A code for another framework than the project's would place every item again for it, in a
  // project whose code is the other framework's. The project's framework is its
  // `ui.framework`, else the one its packages name; with neither, nothing to hold the code to.
  const own = settings.framework ?? frameworkOf(project)
  if (
    chosen.framework !== undefined &&
    own !== undefined &&
    chosen.framework !== own
  ) {
    write(
      `kirana-style ui preset: the preset ${code} gives ${chosen.framework}, and this project is ${own} (${settings.framework === undefined ? "its packages" : "ui.framework"}): nothing changed; pass a preset for ${own}\n`
    )
    return 2
  }
  const next: Settings = { ...settings, ...chosen }
  const framework = chosen.framework ?? settings.framework
  write(
    `${code}: ${Object.entries(chosen.design)
      .map(([axis, value]) => `${axis} ${value}`)
      .join(", ")}${chosen.base ? `, base ${chosen.base}` : ""}\n`
  )

  // Every installed item, placed again for the new design and base.
  const { statuses, failures } = await statusOf(
    [],
    next,
    project,
    lockfile,
    options,
    (key, item, locked) => {
      if (!item.frameworks) return {}
      const target = framework ?? locked.framework
      // Without `ui.base`, the base it was installed with on that framework, which may have been
      // its registry's default.
      const kept = target === locked.framework ? locked.base : undefined
      return chooseBase(key, item, target, next.base ?? kept)
    }
  )
  for (const failure of failures) write(failureLine(failure))
  if (failures.length > 0) return 1
  const { writes, deletes, conflicts } = reconcile(
    statuses.filter((status) =>
      status.files.some((file) => file.registry !== "same" || file.restyled)
    ),
    project.root,
    parsed.flags.has("--overwrite"),
    (status) =>
      write(
        `${status.key}${status.planned.design ? ` · ${status.planned.design}` : ""}${status.planned.framework ? ` · ${status.planned.framework}/${status.planned.base}` : ""}\n`
      ),
    write
  )

  // The font items the new values name that are not installed, placed as `add` places them; and,
  // right to left, the registry's direction provider, where its index lists one for the project.
  const wanted = axisItems(design, chosen.design, system.key)
  const home = parseReference(system.key).namespace
  const provider = `${home}/${DIRECTION_ITEM}`
  let added: Planned[]
  let fonts: Placed[]
  let installed: Placed[] = []
  try {
    const provided =
      asked.dir === "rtl" &&
      (await indexReader(
        next,
        options
      )(home).then(
        (index) => listsDirection(index, chosen.framework ?? own, next.base),
        () => false
      ))
    added = await plan(
      [...wanted, ...(provided ? [provider] : [])].filter(
        (key) => lockfile.items[key] === undefined
      ),
      next,
      project,
      options
    )
    fonts = place(added, next, project)
    // Installed before, it is placed again only to read where it is and what it takes.
    if (provided)
      installed = (
        lockfile.items[provider] === undefined
          ? fonts
          : place(await plan([provider], next, project, options), next, project)
      ).filter((file) => file.item === provider)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 1
  }
  for (const { key, item } of added) {
    write(`${key} ${item.version}\n`)
    for (const file of fonts.filter((entry) => entry.item === key))
      write(placedLine(file))
  }
  // The fonts, their packages and the document are the app's: in a workspace, not the package's
  // (D-129).
  const appProject = appOf(settings, project)
  const app = appProject.root
  // A file the app lacks reads as none: an Angular CLI app is told apart by its angular.json.
  const readApp = (file: string) => {
    const absolute = path.join(app, file)
    return existsSync(absolute) ? readFileSync(absolute, "utf8") : undefined
  }
  const imports = importFonts(added, scriptsOf(app), readApp, app)
  for (const line of imports.report) write(`font: ${line}\n`)
  for (const line of imports.manual) write(`by hand: ${line}\n`)
  for (const key of allAxisItems(design, system.key))
    if (lockfile.items[key] !== undefined && !wanted.includes(key))
      write(
        `unused: ${key}, which no value names now: kirana-style ui remove ${key}\n`
      )
  sayReformatted(fonts, write)
  if (!parsed.flags.has("--overwrite"))
    conflicts.push(
      ...fonts
        .filter((file) => file.state === "differs")
        .map((file) => file.relative)
    )

  // The settings and the document.
  const configFile = settings.file
  if (configFile === undefined) {
    write(
      "no kirana.config to write the design to: kirana-style ui init makes one\n"
    )
    return 1
  }
  const ui = {
    design: chosen.design,
    ...(chosen.framework === undefined ? {} : { framework: chosen.framework }),
    ...(chosen.base === undefined ? {} : { base: chosen.base }),
    ...(chosen.iconLibrary === undefined
      ? {}
      : { iconLibrary: chosen.iconLibrary }),
  }
  const config = withUi(configFile, ui)
  if (config === undefined) {
    write(
      `${configFile}: no ui: { … } to set the design in; set ui.design by hand\n`
    )
    return 1
  }
  write(
    `settings: ${path.relative(project.root, configFile)}: ui ${JSON.stringify(ui)}\n`
  )
  const document = documentOf(app)
  const attributes = { ...attributesOf(design, chosen.design), ...asked }
  if (document)
    write(
      `document: ${path.relative(app, document.file)}: ${document.tag}> ${attributeList(attributes)}\n`
    )
  else
    write(
      `by hand: set <html>'s attributes, as no layout or HTML page renders it: ${attributeList(attributes)}\n`
    )
  // The document, or the script that mounts the app, can be the one that takes a font's import: each
  // edit is made on the text the import left.
  const readEdited = (file: string) => imports.edits.get(file) ?? readApp(file)
  const documentFile =
    document && path.relative(app, document.file).split(path.sep).join("/")
  let page = documentFile === undefined ? undefined : readEdited(documentFile)
  // The script that mounts the app, where the provider goes around what it renders.
  let mount: { file: string; text: string } | undefined
  if ("dir" in asked) {
    const root =
      documentFile === undefined
        ? undefined
        : { file: documentFile, text: page! }
    const given = giveDirection(
      asked.dir === "rtl" ? "rtl" : "ltr",
      root,
      appProject.listed,
      installed.length > 0 ? providerOf(installed, next.aliases) : undefined,
      libraryOf(next.base),
      direction(next.base),
      // A project that renders the provider already, outside the provider's own files.
      scriptsOf(app).some(
        (file) =>
          !installed.some(
            (entry) => entry.destination === path.join(app, file)
          ) &&
          /<DirectionProvider\b/.test(
            readFileSync(path.join(app, file), "utf8")
          )
      ),
      root && mountOf(root.file, root.text, readEdited)
    )
    if (given.text !== undefined) {
      if (given.file === root!.file) page = given.text
      else mount = { file: given.file!, text: given.text }
    }
    if (given.report !== undefined) write(`document: ${given.report}\n`)
    if (given.manual !== undefined) write(`by hand: ${given.manual}\n`)
  }

  // The code's icon library, in the project before a file draws from it, as its fonts are; and the
  // one it takes the place of, where nothing the project has imports it any more.
  const target = chosen.framework ?? own
  const drawn = (library: IconLibrary | undefined) =>
    library === undefined || target === undefined
      ? []
      : iconPackages(target, library, onSolid2(project))
  const library = drawn(chosen.iconLibrary)
  const unused = unimported(
    chosen.iconLibrary === undefined
      ? []
      : drawn(settings.iconLibrary).filter((name) => !library.includes(name)),
    [...new Set([project, appProject])],
    [...writes, ...fonts].map((file) => file.content),
    new Set([...writes.map((file) => file.destination), ...deletes])
  )
  if (unused.length > 0)
    write(
      `unused: ${unused.join(", ")}, which no file imports now: remove with the project's package manager\n`
    )
  const commands = await packageCommands(
    added,
    project,
    [...writes, ...fonts],
    appProject,
    { ranges: iconRanges([system.item]), library }
  )
  writeCommands(commands, write)
  if (
    await refusesNewer(
      [...statuses, ...added],
      [...writes, ...fonts.filter(isWritten)],
      parsed.flags,
      [project, appProject],
      cwd,
      write
    )
  )
    return 1
  if (conflicts.length > 0) {
    write(
      `${conflicts.length} file(s) you changed would change: nothing written; --overwrite replaces them\n`
    )
    return 1
  }
  if (parsed.flags.has("--dry-run")) {
    write("dry run: nothing written\n")
    return 0
  }
  writeFileSync(configFile, config)
  writeEdits(app, imports.edits)
  if (document)
    writeFileSync(
      document.file,
      withAttributes(page!, attributes, document.file, document.tag)
    )
  if (mount) writeFileSync(path.join(app, mount.file), mount.text)
  writePlaced(writes)
  writePlaced(fonts)
  for (const file of deletes) unlinkSync(file)
  if (!installBoth(commands, project, appProject, write, options)) return 1
  // What it wrote laid out as the project's formatter does, as `add` lays it out: the
  // items' files, the settings it set and the app's files it edited, before the lockfile records them.
  if (!parsed.flags.has("--no-format"))
    formatWritten(
      [...writes, ...fonts],
      [
        { root: path.dirname(configFile), files: [path.basename(configFile)] },
        {
          root: app,
          files: [
            ...(document ? [path.relative(app, document.file)] : []),
            ...(mount ? [mount.file] : []),
            ...imports.edits.keys(),
          ],
        },
      ],
      [project, appProject],
      write,
      options
    )
  recordStatuses(lockfile, statuses, writes)
  record(lockfile, added, fonts)
  writeLockfile(project.root, lockfile)
  write(
    `kirana-style.lock.json: ${statuses.length + added.length} item(s) recorded\n`
  )
  if (parsed.flags.has("--no-check")) return 0
  return (await checkWritten([...writes, ...fonts], project.root, write))
    ? 0
    : 1
}
