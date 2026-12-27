/**
 * Font items (D-107): an item of type `font` names its family and the stylesheet that loads
 * it (`font.import`, a package it lists in `dependencies`). `ui add` imports that stylesheet once in
 * the app's entry, after Kirana's; a design system's axis names the font item each of its values
 * installs (`design.axes.<axis>.items`), which `ui init --preset` and `ui preset` add.
 */
import path from "node:path"

import { addImport } from "@kirana-style/compiler"

import type { Planned } from "./add.ts"
import {
  ANGULAR_JSON,
  angularApp,
  fontStyle,
  stylesLine,
  withStyles,
} from "./angular-cli.ts"
import { aliasDirectory } from "./project.ts"
import { parseReference } from "./read.ts"
import type { Design } from "./types.ts"

/** Kirana's stylesheet, as the app's entry imports it. */
export const STYLESHEET = "@kirana-style/core/stylesheet.css"

/**
 * The script that loads Kirana's stylesheet, where the design system's and the fonts' stylesheets
 * go after it: one that imports it, or a configuration that lists it in `css` (Nuxt's
 * `nuxt.config.ts`), which runs in Node and takes them in the same list instead.
 */
export function stylesheetEntry(
  scripts: readonly string[],
  read: (file: string) => string | undefined
): { file: string; listed: boolean } | undefined {
  const file = scripts.find((entry) => read(entry)!.includes(STYLESHEET))
  if (file === undefined) return undefined
  return { file, listed: LISTED.test(read(file)!) }
}

/**
 * Kirana's stylesheet as the directive `@kirana-style/postcss` replaces (`@kirana;`), in a
 * stylesheet of the project's own, such as Next.js's `globals.css`.
 */
export const DIRECTIVE = /^[ \t]*@kirana\b/m

/** An import for its effect alone, as a script loads a stylesheet (`import "./globals.css"`). */
const EFFECT_IMPORT = /^[ \t]*import[ \t]*(["'])([^"'\n]+)\1/gm

/**
 * The scripts that import a stylesheet holding the directive, by its path or through an alias
 * (`@/styles/globals.css`): every one, since an app can have several root layouts and each loads the
 * stylesheet for its own pages.
 */
function directiveEntries(
  scripts: readonly string[],
  read: (file: string) => string | undefined,
  root: string
): string[] {
  const relative = (file: string) =>
    path.relative(root, file).split(path.sep).join("/")
  const holds = (script: string, specifier: string) => {
    if (!specifier.endsWith(".css")) return false
    if (specifier.startsWith("."))
      return DIRECTIVE.test(
        read(path.posix.join(path.posix.dirname(script), specifier)) ?? ""
      )
    try {
      const file = aliasDirectory(root, specifier, (at) => read(relative(at)))
      return DIRECTIVE.test(read(relative(file)) ?? "")
    } catch {
      // No alias of the project's: a package's stylesheet.
      return false
    }
  }
  return scripts.filter((script) =>
    [...read(script)!.matchAll(EFFECT_IMPORT)].some((found) =>
      holds(script, found[2]!)
    )
  )
}

/** Kirana's stylesheet as an entry of a configuration's `css` list. */
const LISTED =
  /\bcss\s*:\s*\[[^\]]*(["'])@kirana-style\/core\/stylesheet\.css\1/

/** `text` loading `specifier` after Kirana's stylesheet: imported, or listed beside it in `css`. */
export function withStylesheet(
  text: string,
  specifier: string,
  listed: boolean
): string {
  if (!listed) return addImport(text, `import "${specifier}"`)
  return text.replace(
    LISTED,
    (entry, quote: string) => `${entry}, ${quote}${specifier}${quote}`
  )
}

/** The line reporting `withStylesheet`'s edit. */
export const loadsLine = (file: string, specifier: string, listed: boolean) =>
  `${file}: ${listed ? "css lists" : "imports"} ${specifier}`

/** The full reference of an item a design system names: a bare name is the design system's registry's. */
const qualified = (reference: string, namespace: string) =>
  reference.startsWith("@") ? reference : `${namespace}/${reference}`

/**
 * The items a design's values install, as full references, each once: for every axis that names
 * one for its value. `system` is the design system's own reference, whose registry a bare name is in.
 */
export function axisItems(
  design: Design,
  values: Readonly<Record<string, string>>,
  system: string
): string[] {
  const { namespace } = parseReference(system)
  const items = new Set<string>()
  for (const [axis, value] of Object.entries(values)) {
    const item = design.axes[axis]?.items?.[value]
    if (item !== undefined) items.add(qualified(item, namespace))
  }
  return [...items]
}

/** Every item any value of the design installs, as full references. */
export function allAxisItems(design: Design, system: string): string[] {
  const { namespace } = parseReference(system)
  return [
    ...new Set(
      Object.values(design.axes).flatMap((axis) =>
        Object.values(axis.items ?? {}).map((item) =>
          qualified(item, namespace)
        )
      )
    ),
  ]
}

/**
 * The imports of the planned font items' stylesheets, each once, in the script that imports
 * Kirana's stylesheet, or the stylesheet of the project's that holds it (`@kirana;`): the edited
 * texts by file, and a line for each. A project whose scripts import neither (an HTML page links it)
 * is told what to import, by hand. An Angular CLI app lists them in `angular.json`'s `styles`
 * instead, whose fonts its builder loads as files. `read` takes a path relative to `root`.
 */
export function importFonts(
  planned: readonly Pick<Planned, "key" | "item">[],
  scripts: readonly string[],
  read: (file: string) => string | undefined,
  root: string
): { edits: Map<string, string>; report: string[]; manual: string[] } {
  const edits = new Map<string, string>()
  const report: string[] = []
  const manual: string[] = []
  const fonts = planned.flatMap(({ item }) =>
    item.font === undefined ? [] : [item.font.import]
  )
  if (fonts.length === 0) return { edits, report, manual }
  const angular = angularApp(read)
  if (angular !== undefined) {
    const listed = withStyles(
      read(ANGULAR_JSON)!,
      angular,
      fonts.map((specifier) => fontStyle(specifier))
    )
    if (listed !== undefined) {
      edits.set(ANGULAR_JSON, listed.text)
      report.push(stylesLine(listed.added))
    }
    return { edits, report, manual }
  }
  const entry = stylesheetEntry(scripts, read)
  const entries =
    entry === undefined
      ? directiveEntries(scripts, read, root).map((file) => ({
          file,
          listed: false,
        }))
      : [entry]
  for (const specifier of fonts) {
    if (entries.length === 0)
      manual.push(`import "${specifier}" after Kirana's stylesheet`)
    for (const { file, listed } of entries) {
      const text = edits.get(file) ?? read(file)!
      if (text.includes(`"${specifier}"`) || text.includes(`'${specifier}'`))
        continue
      edits.set(file, withStylesheet(text, specifier, listed))
      report.push(loadsLine(file, specifier, listed))
    }
  }
  return { edits, report, manual }
}
