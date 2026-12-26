/**
 * `--rtl` beyond `dir="rtl"` on `<html>` (KRN-DX-029, KRN-DX-032). The styles read `dir`; a
 * components' library reads its direction from a provider, which a registry that has one names
 * `direction` and exports as `DirectionProvider`. `init` and `preset` install that item and put
 * the provider around the app where the edit is known to be right, for a provider whose own module
 * shows that it takes `direction`: in a document written in JSX that its framework hydrates whole,
 * whose one `<body>` holds the app; or, where the document is a static page, in the one script it
 * loads, around what that script renders with React's `createRoot`. Anywhere else it stays a step
 * by hand that names the installed file and the element to write.
 */
import path from "node:path"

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

/**
 * The last character of the comment or string that starts at `at`, or `at` where none does. A quote
 * ends at its closing quote or, unless a template's, at the end of its line.
 */
function past(text: string, at: number): number {
  const char = text[at]!
  if (text.startsWith("//", at)) {
    const end = text.indexOf("\n", at)
    return end < 0 ? text.length : end
  }
  if (text.startsWith("/*", at)) {
    const end = text.indexOf("*/", at + 2)
    return end < 0 ? text.length : end + 1
  }
  if (char !== '"' && char !== "'" && char !== "`") return at
  let to = at + 1
  for (; to < text.length && text[to] !== char; to++)
    if (text[to] === "\\") to++
    else if (text[to] === "\n" && char !== "`") break
  return to
}

/**
 * Where a script's code has `needle` from `from`, outside its comments and strings, followed by a
 * character `after` matches when one is given; -1 for none.
 */
function codeAt(
  text: string,
  needle: string,
  from = 0,
  after?: RegExp
): number {
  for (let at = from; at < text.length; at++) {
    const skipped = past(text, at)
    if (skipped !== at) at = skipped
    else if (
      text.startsWith(needle, at) &&
      (after === undefined || after.test(text[at + needle.length] ?? ""))
    )
      return at
  }
  return -1
}

/** Where a script's code opens `tag` from `from`; -1 for none. */
const tagAt = (text: string, tag: string, from = 0) =>
  codeAt(text, tag, from, /[\s/>]/)

/**
 * Where the bracket that opens at `open` closes, past the comments, strings and brackets inside
 * it; -1 when it never closes.
 */
function bracketEnd(text: string, open: number): number {
  let depth = 0
  for (let at = open; at < text.length; at++) {
    at = past(text, at)
    const char = text[at]
    if (char === "(" || char === "[" || char === "{") depth++
    else if (char === ")" || char === "]" || char === "}") {
      depth--
      if (depth === 0) return at
    }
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

/** A script with the provider placed, and how: around the app, or set on the one there. */
type Edit = { text: string; edit: "wrapped" | "set" } | "there" | undefined

/**
 * `text` with the provider around what stands from `from` to `close`, given `direction`, and the
 * import it needs from `specifier`. A provider already there is the one: its literal `direction`
 * is set where it says the other one (`edit: "set"`), and it is left as it is (`"there"`) where it
 * says this one or takes it another way, which is the project's own. Left to right, nothing is
 * added. Undefined where that text is not the app (`holdsApp`), or the file names
 * `DirectionProvider` for something else.
 */
function provide(
  text: string,
  from: number,
  close: number,
  holdsApp: boolean,
  direction: "rtl" | "ltr",
  specifier: string
): Edit {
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
  if (!holdsApp || new RegExp(`\\b${PROVIDER}\\b`).test(text)) return undefined
  const opening = `<${PROVIDER} direction="${direction}">`
  const closing = `</${PROVIDER}>`
  // On lines of their own, the children one step further in, where the element holds them that way.
  const lines = /^[ \t]*\n([\s\S]*)\n([ \t]*)$/.exec(inner)
  // An element that opens its line: the provider takes its place, the element one step in.
  const alone = /(?:^|\n)([ \t]*)$/.exec(text.slice(0, from))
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
  } else if (alone !== null) {
    const indent = alone[1]!
    const step = indent.includes("\t") ? "\t" : "  "
    const deeper = inner
      .split("\n")
      .map((line, at) => `${at === 0 ? indent : ""}${step}${line}`)
      .join("\n")
    wrapped = `${opening}\n${deeper}\n${indent}${closing}`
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
 * A JSX document with the provider around what its `<body>` holds, as `provide` places it.
 *
 * Undefined where the edit cannot be known to be right: no `<body>` or several (a conditional's
 * branches), one that closes itself or never closes, one that holds neither the document's
 * children nor an outlet, or a file that names `DirectionProvider` for something else.
 */
export function withDirection(
  text: string,
  direction: "rtl" | "ltr",
  specifier: string
): Edit {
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
  return provide(
    text,
    from,
    close,
    APP.test(text.slice(from, close)),
    direction,
    specifier
  )
}

/** A script that mounts a React app in the browser alone: `createRoot` of `react-dom/client`. */
const MOUNTS = /\bfrom\s*["']react-dom\/client["']/

/** What React's `<StrictMode>` holds, when it is the whole of what is rendered. */
const STRICT =
  /^(<(?:React\.)?StrictMode\s*>)[\s\S]*(<\/(?:React\.)?StrictMode\s*>)$/

/**
 * A script that mounts a React app with the provider around what it renders, as `provide` places
 * it: inside `<StrictMode>` where that is the whole of it, else around the element.
 *
 * Undefined where the edit cannot be known to be right: a script that does not import
 * `react-dom/client`, or that hydrates what a server rendered (the server's render would have no
 * provider); no `.render(` or several; one whose argument is not one JSX element, or never closes;
 * an empty `<StrictMode>`; or a file that names `DirectionProvider` for something else.
 */
export function withMountedDirection(
  text: string,
  direction: "rtl" | "ltr",
  specifier: string
): Edit {
  const code = withoutComments(text)
  const call = codeAt(text, ".render(")
  if (
    !MOUNTS.test(code) ||
    /\bhydrateRoot\b/.test(code) ||
    call < 0 ||
    codeAt(text, ".render(", call + 1) >= 0
  )
    return undefined
  const open = call + ".render".length
  const end = bracketEnd(text, open)
  const argument =
    end < 0
      ? null
      : /^(\s*)(<[\s\S]*>)\s*,?\s*$/.exec(text.slice(open + 1, end))
  if (argument === null) return undefined
  const [, lead, element] = argument as unknown as [string, string, string]
  const at = open + 1 + lead.length
  const strict = STRICT.exec(element)
  const from = strict === null ? at : at + strict[1]!.length
  const close =
    strict === null
      ? at + element.length
      : at + element.length - strict[2]!.length
  return provide(
    text,
    from,
    close,
    text.slice(from, close).trim() !== "",
    direction,
    specifier
  )
}

/**
 * A page's opening `<script>` tags, those in a comment left out. One pass over the page, each
 * search going on from the last, so a page of unclosed comments or tags costs no more than its
 * length; a comment or a tag left open ends the page.
 */
function scriptTags(html: string): string[] {
  const tags: string[] = []
  let at = html.indexOf("<")
  while (at !== -1) {
    const comment = html.startsWith("<!--", at)
    const script = !comment && /^<script\b/i.test(html.slice(at, at + 8))
    let next = at + 1
    if (comment || script) {
      const close = comment
        ? html.indexOf("-->", at + 4)
        : html.indexOf(">", at)
      if (close === -1) break
      next = close + (comment ? 3 : 1)
      if (script) tags.push(html.slice(at, next))
    }
    at = html.indexOf("<", next)
  }
  return tags
}

/**
 * The script a static page mounts its app from: the one module script the page loads, where it is
 * a JSX file of the project (`textOf` reads one, by its path from the project). Undefined for a
 * document that is no HTML page, a page with no module script or several, and a script from
 * elsewhere or of another kind.
 */
export function mountOf(
  page: string,
  text: string,
  textOf: (file: string) => string | undefined
): { file: string; text: string } | undefined {
  if (!page.endsWith(".html")) return undefined
  const modules = scriptTags(text).filter((tag) =>
    /\stype=["']?module\b/i.test(tag)
  )
  const src =
    modules.length === 1
      ? /\ssrc=["']([^"':]+\.[jt]sx)["']/i.exec(modules[0]!)?.[1]
      : undefined
  if (src === undefined || src.startsWith("//")) return undefined
  // From the server's root, which is the page's folder, or beside the page.
  const file = path.posix.join(path.posix.dirname(page), src.replace(/^\//, ""))
  const found = textOf(file)
  return found === undefined ? undefined : { file, text: found }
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

/**
 * What the direction's part of a command leaves: a file of the project with its new text (the
 * document, or the script that mounts the app), a line to report, a step by hand.
 */
export type Given = {
  file?: string
  text?: string
  report?: string
  manual?: string
}

/**
 * The provider's part of `--rtl` and `--no-rtl`, for `init` and `preset` alike.
 *
 * Right to left, with the registry's provider installed (`provider`), where the provider takes
 * `direction`: around `<body>`'s children in `document`, where it is a JSX document of a framework
 * in `HYDRATES`; else around what `mount` renders, the script a static page loads (`mountOf`).
 * Anywhere else a step by hand that names the installed file and the element to write, with a
 * locale where the provider takes one, since which locale is the project's to say. Without a
 * provider the step is `fallback`, as it was before the registry had one to install. A project
 * whose scripts render the provider already (`rendered`) is told nothing.
 *
 * Left to right, a provider this command put around the app is set to `ltr` and stays: it is
 * installed, other modules may read it, and it then says what the page says.
 */
export function giveDirection(
  direction: "rtl" | "ltr",
  document: { file: string; text: string } | undefined,
  listed: Readonly<Record<string, string>>,
  provider: Provider | undefined,
  library: string,
  fallback: string,
  rendered: boolean,
  mount?: { file: string; text: string }
): Given {
  const jsx =
    document !== undefined &&
    /\.[cm]?[jt]sx?$/.test(document.file) &&
    !SERVER_ENTRY.test(document.file) &&
    HYDRATES.some((name) => name in listed)
  // Where the app is, and how the provider goes around it there.
  const place = jsx
    ? { ...document, wrap: withDirection, what: "<body>'s children" }
    : mount === undefined
      ? undefined
      : { ...mount, wrap: withMountedDirection, what: "what it renders" }
  if (direction === "ltr") {
    const set = place?.wrap(place.text, "ltr", "")
    return typeof set === "object"
      ? {
          file: place!.file,
          text: set.text,
          report: `${place!.file}: <${PROVIDER} direction="ltr">, which stays around the app`,
        }
      : {}
  }
  if (provider === undefined) return rendered ? {} : { manual: fallback }
  const edited =
    provider.takes === "direction"
      ? place?.wrap(place.text, "rtl", provider.specifier)
      : undefined
  if (typeof edited === "object")
    return {
      file: place!.file,
      text: edited.text,
      report:
        edited.edit === "set"
          ? `${place!.file}: <${PROVIDER} direction="rtl">`
          : `${place!.file}: ${place!.what} in <${PROVIDER} direction="rtl">, from ${provider.specifier}`,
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
