/**
 * `--rtl` beyond `dir="rtl"` on `<html>` (KRN-DX-029, KRN-DX-032). The styles read `dir`; a
 * components' library reads its direction from a provider, which a registry that has one names
 * `direction` and exports as `DirectionProvider`. `init` and `preset` install that item and put
 * the provider around the app where the edit is known to be right: in a document written in JSX
 * that its framework hydrates whole, whose one `<body>` holds the app, for a provider whose own
 * module shows that it takes `direction`. Anywhere else it stays a step by hand that names the
 * installed file and the element to write.
 */
import { addImport } from "@kirana-style/compiler"

import { placeOf } from "./add.ts"
import type { Placed } from "./add.ts"
import type { Settings } from "./settings.ts"
import type { Framework, Index } from "./types.ts"

/** The item a registry gives its direction provider, as the step by hand has always named it. */
export const DIRECTION_ITEM = "direction"

/** The component that item exports, whatever its library calls its own. */
const PROVIDER = "DirectionProvider"

/**
 * Whether a registry's index lists the direction item for the project: for its framework and base,
 * or for every framework when the item names none. Without a base, only where the framework has
 * one to take.
 */
export function listsDirection(
  index: Index,
  framework: Framework | undefined,
  base: string | undefined
): boolean {
  const entry = index.items.find((item) => item.name === DIRECTION_ITEM)
  if (entry === undefined) return false
  if (entry.frameworks === undefined) return true
  const bases = entry.frameworks[framework!] ?? []
  return base === undefined ? bases.length === 1 : bases.includes(base)
}

/** How a provider takes the direction: as `direction="rtl"`, or from a locale it is given. */
type Takes = "direction" | "locale"

/** The installed provider: how a module imports it, where it is, and what it takes when known. */
export type Provider = {
  specifier: string
  installed: string
  takes: Takes | undefined
}

/**
 * The libraries whose own `DirectionProvider` takes `direction`: Kirana Primitives' and Base UI's.
 * A module that exports another library's under that name says nothing of its props.
 */
const TAKES_DIRECTION =
  /^@kirana-ui\/[a-z]+\/direction$|^@base-ui(?:-components)?\/react\/direction-provider$/

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")

/** The prop a module's own component declares: an optional `direction`, else an optional `locale`. */
const declared = (code: string): Takes | undefined =>
  /\bdirection\?\s*:/.test(code)
    ? "direction"
    : /\blocale\?\s*:/.test(code)
      ? "locale"
      : undefined

/**
 * What a provider's module shows of how it takes the direction, never a guess. A module that
 * exports a library's provider from the library says it by the library: one known to take
 * `direction`, or a locale's provider under the registry's name (Ark UI's `LocaleProvider`). A
 * module that exports it from a file beside it says it by that file (`beside` reads it), and one
 * that declares the component by the prop it declares. Undefined for anything else.
 */
export function takesOf(
  source: string,
  beside: (specifier: string) => string | undefined = () => undefined
): Takes | undefined {
  const code = withoutComments(source)
  for (const [, names, from] of code.matchAll(
    /export\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g
  )) {
    const named = names!
      .split(",")
      .map((name) => name.trim().split(/\s+as\s+/))
      .find((parts) => parts.at(-1) === PROVIDER)
    if (named === undefined) continue
    if (from!.startsWith(".")) {
      const file = beside(from!)
      return file === undefined ? undefined : declared(withoutComments(file))
    }
    if (/locale|i18n/i.test(named[0]!)) return "locale"
    return named.length === 1 && TAKES_DIRECTION.test(from!)
      ? "direction"
      : undefined
  }
  return declared(code)
}

/** A module that exports the provider: declared in it, or passed on from another. */
const EXPORTS = new RegExp(
  `export\\s+(?:function|const|class)\\s+${PROVIDER}\\b|export\\s*\\{[^}]*\\b${PROVIDER}\\b[^}]*\\}`
)

/**
 * The provider among an item's placed files: the script that exports `DirectionProvider`, as a
 * module of the project imports it (its type's alias and its place, a folder for its `index`).
 * Undefined when no script of the item exports it, or its type has no alias.
 */
export function providerOf(
  placed: readonly Placed[],
  aliases: Settings["aliases"]
): Provider | undefined {
  const scripts = placed.filter((entry) =>
    /\.[cm]?[jt]sx?$/.test(entry.file.path)
  )
  const found = scripts.find((entry) =>
    EXPORTS.test(withoutComments(entry.content))
  )
  const alias =
    found === undefined
      ? undefined
      : aliases[found.file.type as keyof Settings["aliases"]]
  if (found === undefined || alias === undefined) return undefined
  const [, ...place] = placeOf(found.file.type, found.file.path).split("/")
  if (place.at(-1) === "index") place.pop()
  const folder = found.file.path.split("/").slice(0, -1)
  return {
    specifier: [alias, ...place].join("/"),
    installed: found.relative,
    takes: takesOf(found.content, (specifier) => {
      const wanted = [...folder, ...specifier.split("/")]
        .filter((part) => part !== ".")
        .join("/")
      return placed.find(
        (entry) =>
          entry.file.path === wanted || entry.file.path.startsWith(`${wanted}.`)
      )?.content
    }),
  }
}

/** Where a script's code opens `tag` from `from`, outside its comments and strings; -1 for none. */
function tagAt(text: string, tag: string, from = 0): number {
  for (let at = from; at < text.length; at++) {
    const char = text[at]!
    if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at)
      at = end < 0 ? text.length : end
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2)
      at = end < 0 ? text.length : end + 1
    } else if (char === '"' || char === "'" || char === "`") {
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

/**
 * Where the tag that opens at `start` ends, past the braces and quotes of its attributes (an arrow
 * in a handler has a `>` of its own); -1 when it never ends.
 */
function tagEnd(text: string, start: number): number {
  let depth = 0
  for (let at = start + 1; at < text.length; at++) {
    const char = text[at]!
    if (char === '"' || char === "'" || char === "`") {
      for (at++; at < text.length && text[at] !== char; at++)
        if (text[at] === "\\") at++
    } else if (char === "{") depth++
    else if (char === "}") depth--
    else if (char === ">" && depth === 0) return at
  }
  return -1
}

/** What `<body>` holds when it holds the app: the document's children, or a router's outlet. */
const APP = /\{\s*(?:props\.)?children\s*\}|<Outlet\b/

/** The direction a provider was given as a literal, the only form this command reads or sets. */
const LITERAL = /(\sdirection=)(["'])(rtl|ltr)\2/

/**
 * A JSX document with the provider around what its `<body>` holds, given `direction`, and the
 * import it needs from `specifier`. A provider already in `<body>` is the one: its literal
 * `direction` is set where it says the other one (`edit: "set"`), and it is left as it is
 * (`"there"`) where it says this one or takes it another way, which is the project's own. Left to
 * right, nothing is added.
 *
 * Undefined where the edit cannot be known to be right: no `<body>` or several (a conditional's
 * branches), one that closes itself or never closes, one that holds neither the document's
 * children nor an outlet, or a file that names `DirectionProvider` for something else.
 */
export function withDirection(
  text: string,
  direction: "rtl" | "ltr",
  specifier: string
): { text: string; edit: "wrapped" | "set" } | "there" | undefined {
  const open = tagAt(text, "<body")
  const end = open < 0 ? -1 : tagEnd(text, open)
  // One that closes itself has no closing tag, unless another opens after it.
  const close = end < 0 ? -1 : tagAt(text, "</body", end)
  if (
    close < 0 ||
    tagAt(text, "<body", end) >= 0 ||
    tagAt(text, "</body", close + 1) >= 0
  )
    return undefined
  const from = end + 1
  const inner = text.slice(from, close)
  const provider = tagAt(inner, `<${PROVIDER}`)
  if (provider >= 0) {
    const stop = tagEnd(inner, provider)
    const opening = stop < 0 ? "" : inner.slice(provider, stop)
    const literal = LITERAL.exec(opening)
    if (literal === null || literal[3] === direction) return "there"
    const at = from + provider + literal.index
    return {
      text: `${text.slice(0, at)}${literal[1]}${literal[2]}${direction}${literal[2]}${text.slice(at + literal[0].length)}`,
      edit: "set",
    }
  }
  if (direction === "ltr") return "there"
  if (!APP.test(inner) || new RegExp(`\\b${PROVIDER}\\b`).test(text))
    return undefined
  const opening = `<${PROVIDER} direction="${direction}">`
  const closing = `</${PROVIDER}>`
  // On lines of their own, the children one step further in, where `<body>` holds them that way.
  const lines = /^[ \t]*\n([\s\S]*)\n([ \t]*)$/.exec(inner)
  let wrapped = `${opening}${inner}${closing}`
  if (lines !== null) {
    const [, children, outer] = lines as unknown as [string, string, string]
    const indents = children
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => /^[ \t]*/.exec(line)![0])
    const indent = indents.reduce((least, next) =>
      next.length < least.length ? next : least
    )
    const step =
      indent.startsWith(outer) && indent.length > outer.length
        ? indent.slice(outer.length)
        : "  "
    const deeper = children
      .split("\n")
      .map((line) => (line.trim() === "" ? line : `${step}${line}`))
      .join("\n")
    wrapped = `\n${indent}${opening}\n${deeper}\n${indent}${closing}\n${outer}`
  }
  return {
    text: addImport(
      `${text.slice(0, from)}${wrapped}${text.slice(close)}`,
      `import { ${PROVIDER} } from "${specifier}"`
    ),
    edit: "wrapped",
  }
}

/**
 * The frameworks that hydrate the document their root component renders, so that a provider
 * around `<body>`'s children is around the app in the browser too: Next.js (and vinext), TanStack
 * Start, React Router and Remix. A document only a server renders (SolidStart's server entry,
 * Gatsby's `html.js`, an Astro layout) gives the browser's app no provider.
 */
const HYDRATES = [
  "next",
  "vinext",
  "@tanstack/react-start",
  "@tanstack/solid-start",
  "@react-router/dev",
  "@remix-run/react",
]

/** A server's entry, which only the server renders. */
const SERVER_ENTRY = /(?:^|\/)entry[-.]server\.[cm]?[jt]sx?$/

/** What the direction's part of a command leaves: an edited document, a line to report, a step by hand. */
export type Given = { text?: string; report?: string; manual?: string }

/**
 * The provider's part of `--rtl` and `--no-rtl`, for `init` and `preset` alike.
 *
 * Right to left, with the registry's provider installed (`provider`): around `<body>`'s children
 * in `document`, where it is a JSX document of a framework in `HYDRATES` and the provider takes
 * `direction`; else a step by hand that names the installed file and the element to write, with a
 * locale where the provider takes one, since which locale is the project's to say. Without a
 * provider the step is `fallback`, as it was before the registry had one to install. A project
 * whose scripts render the provider already (`rendered`) is told nothing.
 *
 * Left to right, a provider this command put around `<body>` is set to `ltr` and stays: it is
 * installed, other modules may read it, and it then says what the page says.
 */
export function giveDirection(
  direction: "rtl" | "ltr",
  document: { file: string; text: string } | undefined,
  listed: Readonly<Record<string, string>>,
  provider: Provider | undefined,
  library: string,
  fallback: string,
  rendered: boolean
): Given {
  const jsx =
    document !== undefined &&
    /\.[cm]?[jt]sx?$/.test(document.file) &&
    !SERVER_ENTRY.test(document.file) &&
    HYDRATES.some((name) => name in listed)
  if (direction === "ltr") {
    const set = jsx ? withDirection(document.text, "ltr", "") : undefined
    return typeof set === "object"
      ? {
          text: set.text,
          report: `${document!.file}: <${PROVIDER} direction="ltr">, which stays around the app`,
        }
      : {}
  }
  if (provider === undefined) return rendered ? {} : { manual: fallback }
  const edited =
    jsx && provider.takes === "direction"
      ? withDirection(document.text, "rtl", provider.specifier)
      : undefined
  if (typeof edited === "object")
    return {
      text: edited.text,
      report:
        edited.edit === "set"
          ? `${document!.file}: <${PROVIDER} direction="rtl">`
          : `${document!.file}: <body>'s children in <${PROVIDER} direction="rtl">, from ${provider.specifier}`,
    }
  if (edited === "there" || rendered) return {}
  const element =
    provider.takes === "direction"
      ? `<${PROVIDER} direction="rtl">`
      : provider.takes === "locale"
        ? `<${PROVIDER} locale="…">, with a right-to-left locale of yours (ar, he, fa)`
        : `its ${PROVIDER}, given the direction as it takes it`
  return {
    manual: `dir="rtl" is on <html>: give ${library} the direction too, which it reads from a provider: wrap the app in ${element}, with import { ${PROVIDER} } from "${provider.specifier}" (installed at ${provider.installed})`,
  }
}
