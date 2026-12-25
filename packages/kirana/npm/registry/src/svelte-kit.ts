/**
 * SvelteKit's server hook, where `ui init` gives `<html>` the design system's classes: `src/app.html`
 * is static and Svelte has no `<svelte:html>`, so a `handle` rewrites `<html` in every page it
 * renders, prerendered ones included. A project without a hook gets one. A hook the project has
 * keeps its `handle` as it is written, under a local name, and runs it after the one that sets the
 * classes, through SvelteKit's `sequence()`.
 */
import { addImport } from "@kirana-style/compiler"

/** SvelteKit's server hooks, where a project has them: the one `init` writes first. */
export const HOOKS = ["src/hooks.server.ts", "src/hooks.server.js"] as const

/** Where `Handle` is typed: `@sveltejs/kit/hooks` from SvelteKit 3, `@sveltejs/kit` before. */
const typesOf = (major: number) =>
  major < 3 ? "@sveltejs/kit" : "@sveltejs/kit/hooks"

/** Where `sequence()` is, in every SvelteKit. */
const SEQUENCE = "@sveltejs/kit/hooks"

const CORE = "@kirana-style/core"

/** What the handle is for, above it. */
const ABOUT =
  "`<html>`'s classes from the design system's styles: `src/app.html` is static."

/** The handle that sets `<html>`'s classes, from its `=` on, with the file's `quote`. */
const handleOf = (name: string, quote: string) =>
  `({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace(${quote}<html${quote}, \`<html class="\${props(${name}).className ?? ${quote}${quote}}"\`),
  })`

/** The hook `init` writes where the project has none. */
export const hookOf = (name: string, specifier: string, major: number) =>
  `import { props } from "${CORE}"
import type { Handle } from "${typesOf(major)}"

import { ${name} } from "${specifier}"

/** ${ABOUT} */
export const handle: Handle = ${handleOf(name, '"')}
`

/**
 * `text` with the comments that start a line blanked, place for place: a `//` line, and a block
 * from its `/*` to its end. A name left in it is code, or text in a string.
 */
const codeOf = (text: string) =>
  text.replace(/^[ \t]*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/gm, (comment) =>
    comment.replace(/[^\n]/g, " ")
  )

/** The project's `handle` where it is declared and exported in one statement, up to its name. */
const DECLARED =
  /^export[ \t]+(?:(const)[ \t]+handle(?=[ \t]*[:=])|(?:async[ \t]+)?function[ \t]+handle(?=[ \t]*[(<]))/gm

/**
 * Whether the `const` whose name ends at `from` declares that one binding: no comma outside
 * brackets before the statement ends, at a `;` or at a line that starts a new one. Taking `export`
 * off a statement that declares more would take it off the others too.
 */
function declaresOne(code: string, from: number): boolean {
  let depth = 0
  for (let at = from; at < code.length; at++) {
    const char = code[at]!
    if ("([{".includes(char)) depth++
    else if (")]}".includes(char)) {
      // A bracket in a string or a pattern: the count cannot be trusted.
      if (--depth < 0) return false
    } else if (depth === 0 && char === ",") return false
    else if (
      depth === 0 &&
      (char === ";" || (char === "\n" && /\S/.test(code[at + 1] ?? "")))
    )
      return true
  }
  return true
}

/** `text` as a pattern reads it, character for character. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")

/** Whether `text` holds `name` as a whole word. */
const names = (text: string, name: string) =>
  new RegExp(`(?<![\\w$])${literal(name)}(?![\\w$])`).test(text)

/** The first of `candidates` the file does not use. */
const free = (text: string, candidates: readonly string[]) =>
  candidates.find((name) => !names(text, name))

/** Whether `code` imports `name` in a list of names, from `module` or, with none given, any. */
const imports = (code: string, name: string, module?: string) =>
  new RegExp(
    `^import\\s+(?:type\\s+)?\\{[^}]*(?<![\\w$])${literal(name)}(?![\\w$])[^}]*\\}\\s*from\\s*["']${module === undefined ? "[^\"']+" : literal(module)}["']`,
    "m"
  ).test(code)

/**
 * `text` importing the type `name` from `module`: among the names of an `import type { … }` from it
 * that is on one line, as a person adds one, else on a line of its own.
 */
function importType(text: string, name: string, module: string): string {
  const listed = new RegExp(
    `^(import\\s+type\\s*\\{[^}\\n]*[\\w$])(\\s*,?\\s*\\}\\s*from\\s*["']${literal(module)}["'])`,
    "m"
  )
  return listed.test(text)
    ? text.replace(listed, `$1, ${name}$2`)
    : addImport(text, `import type { ${name} } from "${module}"`)
}

/** A hook edited to set `<html>`'s classes, and whether the project's own `handle` runs after. */
export type Hooked = { text: string; sequenced: boolean }

/**
 * `text`, a server hook the project has, setting `<html>`'s classes too. A `handle` declared and
 * exported in one statement (`export const handle …`, `export function handle(`, `async` or not)
 * becomes a local binding, byte for byte otherwise, and the file ends with a handle that sets the
 * classes and `export const handle = sequence(…)` of the two. A hook with no `handle` gets the one
 * a new hook has. `typed` is a TypeScript file's: a JavaScript one takes its type from a JSDoc tag.
 *
 * Undefined where that cannot be known to be right, which is then a step by hand: `handle` exported
 * another way (a list, a re-export, `let`, a declaration of several names) or named anywhere else
 * in the file, a name this needs that the file gives another meaning, or no local name left.
 */
export function withDocument(
  text: string,
  typed: boolean,
  name: string,
  specifier: string,
  major: number
): Hooked | undefined {
  const code = codeOf(text)
  const declared = [...code.matchAll(DECLARED)]
  const [found] = declared
  // The declaration's own `handle` apart, the name is nowhere: nothing reads the export this moves.
  const named = code.match(/(?<![\w$])handle(?![\w$])/g)?.length ?? 0
  if (declared.length > 1 || named > declared.length) return undefined
  // A re-export or a default export may be the hook under another spelling.
  if (/^export\s*(?:\*|default\b)/m.test(code)) return undefined
  const end = found === undefined ? 0 : found.index + found[0].length
  if (found?.[1] !== undefined && !declaresOne(code, end)) return undefined
  const theirs = free(text, ["appHandle", "projectHandle", "ownHandle"])
  const ours = free(text, ["documentHandle", "htmlHandle", "designHandle"])
  if (theirs === undefined || ours === undefined) return undefined
  const needs: (readonly [string, string])[] = [
    ...(found === undefined ? [] : [["sequence", SEQUENCE] as const]),
    ["props", CORE],
    [name, specifier],
  ]
  // A name the file has that is not this import is another binding, which a second would clash with.
  const taken = (wanted: string, module?: string) =>
    names(code, wanted) && !imports(code, wanted, module)
  if (
    needs.some(([wanted, module]) => taken(wanted, module)) ||
    (typed && taken("Handle"))
  )
    return undefined
  const quote = /["']/.exec(code)?.[0] ?? '"'
  const semicolon = /;[ \t]*$/m.test(code) ? ";" : ""
  const types = typesOf(major)
  const moved =
    found === undefined
      ? text
      : `${text.slice(0, found.index)}${found[0]
          .replace(/^export[ \t]+/, "")
          .replace(/handle$/, theirs)}${text.slice(end)}`
  let edited = moved
  if (typed && !imports(code, "Handle"))
    edited = importType(edited, "Handle", types)
  for (const [wanted, module] of needs)
    edited = addImport(edited, `import { ${wanted} } from "${module}"`)
  const about = typed
    ? `/** ${ABOUT} */`
    : `/**\n * ${ABOUT}\n * @type {import(${quote}${types}${quote}).Handle}\n */`
  const annotation = typed ? ": Handle" : ""
  const handle = `${handleOf(name, quote)}${semicolon}`
  const added =
    found === undefined
      ? `${about}\nexport const handle${annotation} = ${handle}\n`
      : `${about}\nconst ${ours}${annotation} = ${handle}\n\nexport const handle = sequence(${ours}, ${theirs})${semicolon}\n`
  return {
    text: `${edited}${edited.endsWith("\n") ? "" : "\n"}\n${added}`,
    sequenced: found !== undefined,
  }
}
