/**
 * Reading a host's configuration module well enough to edit it (D-066): which object literal is the
 * configuration, which keys it has, and where its plugin list opens. Comments and strings are set
 * aside first, so nothing written in one is taken for code. What is not in a shape these functions
 * know is `undefined`, and the step is left to a person.
 */

/** The end of the string or template literal that opens at `start`, past its closing quote. */
function literalEnd(text: string, start: number): number {
  const quote = text[start]
  for (let at = start + 1; at < text.length; at++) {
    if (text[at] === "\\") at++
    else if (text[at] === quote) return at + 1
    else if (quote === "`" && text.startsWith("${", at))
      at = holeEnd(text, at + 2) - 1
  }
  return text.length
}

/** The end of a template literal's `${…}` whose expression starts at `start`, past its `}`. */
function holeEnd(text: string, start: number): number {
  let depth = 0
  for (let at = start; at < text.length; at++) {
    const char = text[at]!
    if (`"'\``.includes(char)) at = literalEnd(text, at) - 1
    else if (char === "{") depth++
    else if (char === "}" && depth-- === 0) return at + 1
  }
  return text.length
}

/** The end of the regular expression that opens at `start`, past its flags, if its line closes it. */
function expressionEnd(text: string, start: number): number | undefined {
  let inClass = false
  for (let at = start + 1; at < text.length && text[at] !== "\n"; at++) {
    if (text[at] === "\\") at++
    else if (text[at] === "[") inClass = true
    else if (text[at] === "]") inClass = false
    else if (text[at] === "/" && !inClass)
      return at + 1 + /^\w*/.exec(text.slice(at + 1))![0].length
  }
  return undefined
}

/** The end of the comment, string or regular expression at `at`, or undefined for code. */
function skipped(text: string, at: number, code: string): number | undefined {
  if (`"'\``.includes(text[at]!)) return literalEnd(text, at)
  if (text[at] !== "/") return undefined
  if (text[at + 1] === "/" || text[at + 1] === "*") {
    const close = text[at + 1] === "/" ? "\n" : "*/"
    const end = text.indexOf(close, at + 2)
    if (end < 0) return text.length
    return close === "\n" ? end : end + close.length
  }
  // A slash after a value divides; anywhere else it opens a regular expression.
  const before = code.trimEnd()
  if (/[\w$)\]}"'`]$/.test(before) && !/\breturn$/.test(before))
    return undefined
  return expressionEnd(text, at)
}

/**
 * `text` with its comments, strings and regular expressions blanked, every other character and
 * every line where it was, so a position in one is the same position in the other. A string keeps
 * its first quote: it is a value, and may be a key.
 */
export function codeOf(text: string): string {
  let code = ""
  while (code.length < text.length) {
    const at = code.length
    const char = text[at]!
    const end = skipped(text, at, code)
    code +=
      end === undefined
        ? char
        : `${char === "/" ? " " : char}${text.slice(at + 1, end).replace(/[^\n]/g, " ")}`
  }
  return code
}

/** A property of an object literal: its name, where its value starts, and where the property ends. */
type Property = { name: string; value: number; end: number }

/** An object literal: its braces, its properties in order, and whether it spreads another object. */
type ObjectLiteral = {
  open: number
  close: number
  properties: Property[]
  spreads: boolean
}

/** The object literal that opens at `open`. A block reads as one too, with no property of a name. */
function objectAt(text: string, code: string, open: number): ObjectLiteral {
  const properties: Property[] = []
  let spreads = false
  const take = (start: number, end: number) => {
    const from = start + /^\s*/.exec(code.slice(start, end))![0].length
    if (code.startsWith("...", from)) spreads = true
    const key = /^["'`]?[\w$]*\s*(?::|$)/.exec(code.slice(from, end))
    const name = /^(["'`])([^]*?)\1|^[\w$]+/.exec(text.slice(from, end))
    if (key && name)
      properties.push({
        name: name[2] ?? name[0],
        value: from + key[0].length,
        end,
      })
  }
  let depth = 0
  let start = open + 1
  let at = start
  for (; at < code.length; at++) {
    const char = code[at]!
    if ("([{".includes(char)) depth++
    else if (")]}".includes(char)) {
      if (depth === 0) break
      depth--
    } else if (char === "," && depth === 0) {
      take(start, at)
      start = at + 1
    }
  }
  take(start, at)
  return { open, close: at, properties, spreads }
}

/** The last property named `key` of an object literal: the one that counts. */
const keyOf = (object: ObjectLiteral, key: string) =>
  object.properties.filter((property) => property.name === key).at(-1)

/**
 * The outermost object literals of a module: what it exports, returns or assigns, not the objects
 * inside them, such as another plugin's options.
 */
function outermost(text: string, code: string): ObjectLiteral[] {
  const found: ObjectLiteral[] = []
  for (let at = 0; at < code.length; at++) {
    // A block, a function's body and an import's names follow none of these.
    if (
      code[at] !== "{" ||
      !/(?:[(,[=:?&|]|\breturn|\bdefault)$/.test(code.slice(0, at).trimEnd())
    )
      continue
    const object = objectAt(text, code, at)
    found.push(object)
    at = object.close
  }
  return found
}

/** Vite+'s `lazyPlugins`, up to the body of the function it takes. */
const LAZY =
  /^lazyPlugins\s*\(\s*(?:async\s*)?(?:\(\s*\)\s*=>|function\s*(?:\w+\s*)?\(\s*\))\s*/

/**
 * Where a value's list opens, past its `[`: a list written out, or the one `lazyPlugins`' function
 * gives. Undefined when the value is anything else.
 */
function listStart(code: string, value: number): number | undefined {
  const at = value + /^\s*/.exec(code.slice(value))![0].length
  if (code[at] === "[") return at + 1
  const lazy = LAZY.exec(code.slice(at))
  if (!lazy) return undefined
  const body = at + lazy[0].length
  const returned = /^\(?\s*\[/.exec(code.slice(body))
  if (returned) return body + returned[0].length
  if (code[body] !== "{") return undefined
  const block = code.slice(body, objectAt(code, code, body).close)
  // One `return`, of a list: with more, which one runs is the project's to know.
  const list = /\breturn\s*\(?\s*\[/.exec(block)
  return list && block.match(/\breturn\b/g)!.length === 1
    ? body + list.index + list[0].length
    : undefined
}

/**
 * Where the module's one list under `key` opens, past its `[`. `"none"` when its configuration has
 * no such key; undefined when the key has another value (a variable, a call) or several
 * configurations have it.
 */
export function findList(
  text: string,
  key: string
): number | "none" | undefined {
  const code = codeOf(text)
  const keys = outermost(text, code).flatMap(
    (object) => keyOf(object, key) ?? []
  )
  if (keys.length === 0) return "none"
  return keys.length === 1 ? listStart(code, keys[0]!.value) : undefined
}

/**
 * Adds `property` as the first property of the object `opener` opens (`defineConfig({`). Undefined
 * when there is none, when it has one of `keys` already, in any form, since the later of two wins,
 * and when it spreads another object, which may bring one.
 */
export function addProperty(
  text: string,
  opener: RegExp,
  keys: readonly string[],
  property: string
): string | undefined {
  const code = codeOf(text)
  const match = opener.exec(code)
  if (!match) return undefined
  const at = match.index + match[0].length
  const object = objectAt(text, code, at - 1)
  if (object.spreads || keys.some((key) => keyOf(object, key))) return undefined
  const empty = /^\s*}/.test(code.slice(at))
  return `${text.slice(0, at)}${empty ? ` ${property} ` : `\n  ${property},`}${text.slice(at)}`
}

/** The names a module gives what it imports from `source`, and where the import is. */
function importedFrom(
  text: string,
  source: string
): { names: readonly string[]; start: number; end: number } | undefined {
  const module = source.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
  const found =
    new RegExp(`\\bimport\\s+([^;"']+?)\\s+from\\s*["']${module}["']`).exec(
      text
    ) ??
    new RegExp(
      `\\b(?:const|let|var)\\s+([^;"'=]+?)\\s*=\\s*require\\(\\s*["']${module}["']`
    ).exec(text)
  const names = found?.[1]!
    .replace(/[\w$*]+\s+as\s+|[\w$]+\s*:/g, "")
    .match(/[\w$]+/g)
  if (!found || !names) return undefined
  return { names, start: found.index, end: found.index + found[0].length }
}

/**
 * Why what a configuration imports from `source` never runs, though the import is there: nothing
 * uses it, or every use is in a property that a later one of the same name replaces, which no
 * bundler reports. Undefined when a use counts, or when nothing is imported by name.
 */
export function neverRuns(text: string, source: string): string | undefined {
  const code = codeOf(text)
  const imported = importedFrom(text, source)
  if (!imported) return undefined
  const { names, start, end } = imported
  // Not another object's property of that name (`a.kirana`), but a spread (`...kirana()`).
  const uses = [
    ...code.matchAll(
      new RegExp(
        `(?<![\\w$]|(?<!\\.\\.)\\.)(?:${names.map((name) => name.replaceAll("$", "\\$")).join("|")})(?![\\w$])`,
        "g"
      )
    ),
  ]
    .map((use) => use.index)
    .filter((at) => at < start || at >= end)
  if (uses.length === 0)
    return `${names[0]} is imported and never used, so Kirana never runs`
  const objects = [...code.matchAll(/\{/g)].map(({ index }) =>
    objectAt(text, code, index)
  )
  const replaced = uses.map((at) => {
    for (const { properties } of objects) {
      const own = properties.findIndex(
        (property) => at >= property.value && at < property.end
      )
      const { name } = properties[own] ?? {}
      if (properties.some((later, index) => index > own && later.name === name))
        return name
    }
    return undefined
  })
  return replaced.includes(undefined)
    ? undefined
    : `a second ${replaced[0]} key replaces the one with ${names[0]}, so Kirana never runs: keep one`
}
