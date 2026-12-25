import { describe, expect, it } from "vite-plus/test"

import { hookOf, withDocument } from "../src/svelte-kit.ts"

const SPECIFIER = "@/lib/kit/document"

/** `withDocument` for the design system's `htmlStyles`. */
const hooked = (text: string, typed = true, major = 3) =>
  withDocument(text, typed, "htmlStyles", SPECIFIER, major)

/** The handle that sets `<html>`'s classes, from its `=` on, as a file with `quote` gets it. */
const sets = (quote = '"', semicolon = "") =>
  [
    "({ event, resolve }) =>",
    "  resolve(event, {",
    "    transformPageChunk: ({ html }) =>",
    `      html.replace(${quote}<html${quote}, \`<html class="\${props(htmlStyles).className ?? ${quote}${quote}}"\`),`,
    `  })${semicolon}`,
  ].join("\n")

const ABOUT =
  "/** `<html>`'s classes from the design system's styles: `src/app.html` is static. */"

/** The same above a JavaScript file's handle, which takes its type from a tag. */
const TAGGED = (module: string) =>
  [
    "/**",
    " * `<html>`'s classes from the design system's styles: `src/app.html` is static.",
    ` * @type {import("${module}").Handle}`,
    " */",
  ].join("\n")

describe("SvelteKit's server hook", () => {
  it("writes a hook whose handle sets <html>'s classes, typed from where the kit's major has Handle", () => {
    const hook = (module: string) =>
      [
        'import { props } from "@kirana-style/core"',
        `import type { Handle } from "${module}"`,
        "",
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        ABOUT,
        `export const handle: Handle = ${sets()}`,
        "",
      ].join("\n")
    expect(hookOf("htmlStyles", SPECIFIER, 3)).toBe(hook("@sveltejs/kit/hooks"))
    expect(hookOf("htmlStyles", SPECIFIER, 2)).toBe(hook("@sveltejs/kit"))
  })

  it("keeps a typed const handle under a local name and exports the sequence of the two", () => {
    const own =
      'import type { Handle } from "@sveltejs/kit/hooks"\n\nexport const handle: Handle = ({ event, resolve }) => resolve(event)\n'
    expect(hooked(own)).toEqual({
      sequenced: true,
      text: [
        'import type { Handle } from "@sveltejs/kit/hooks"',
        'import { sequence } from "@sveltejs/kit/hooks"',
        'import { props } from "@kirana-style/core"',
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        "const appHandle: Handle = ({ event, resolve }) => resolve(event)",
        "",
        ABOUT,
        `const documentHandle: Handle = ${sets()}`,
        "",
        "export const handle = sequence(documentHandle, appHandle)",
        "",
      ].join("\n"),
    })
  })

  it("takes a handle that is a sequence already, in the file's quotes and semicolons, importing nothing twice", () => {
    const own = [
      "import type { Handle } from '@sveltejs/kit';",
      "import { sequence } from '@sveltejs/kit/hooks';",
      "import { auth } from './auth';",
      "",
      "const log: Handle = ({ event, resolve }) => resolve(event);",
      "",
      "export const handle = sequence(auth, log);",
      "",
      "export const handleError = () => ({ message: 'no' });",
      "",
    ].join("\n")
    expect(hooked(own, true, 2)?.text).toBe(
      [
        "import type { Handle } from '@sveltejs/kit';",
        "import { sequence } from '@sveltejs/kit/hooks';",
        "import { auth } from './auth';",
        "import { props } from '@kirana-style/core';",
        `import { htmlStyles } from '${SPECIFIER}';`,
        "",
        "const log: Handle = ({ event, resolve }) => resolve(event);",
        "",
        "const appHandle = sequence(auth, log);",
        "",
        "export const handleError = () => ({ message: 'no' });",
        "",
        ABOUT,
        `const documentHandle: Handle = ${sets("'", ";")}`,
        "",
        "export const handle = sequence(documentHandle, appHandle);",
        "",
      ].join("\n")
    )
  })

  it("takes a function handle, async or not, and types a JavaScript file's handle with a tag", () => {
    // Comments that start a line may name `handle`: they are not code.
    const own = [
      "// handle every request",
      "/**",
      " * The app's handle.",
      " * @type {import('@sveltejs/kit').Handle}",
      " */",
      "export async function handle({ event, resolve }) {",
      "  return resolve(event)",
      "}",
      "",
    ].join("\n")
    expect(hooked(own, false, 2)?.text).toBe(
      [
        'import { sequence } from "@sveltejs/kit/hooks"',
        'import { props } from "@kirana-style/core"',
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        "// handle every request",
        "/**",
        " * The app's handle.",
        " * @type {import('@sveltejs/kit').Handle}",
        " */",
        "async function appHandle({ event, resolve }) {",
        "  return resolve(event)",
        "}",
        "",
        TAGGED("@sveltejs/kit"),
        `const documentHandle = ${sets()}`,
        "",
        "export const handle = sequence(documentHandle, appHandle)",
        "",
      ].join("\n")
    )
    // No import, no quote and no last line break to go by; the type is imported for the new handle.
    const plain =
      "export function handle<T>({ event, resolve }: T) {\n  return resolve(event)\n}"
    expect(hooked(plain)?.text).toBe(
      [
        'import type { Handle } from "@sveltejs/kit/hooks"',
        'import { sequence } from "@sveltejs/kit/hooks"',
        'import { props } from "@kirana-style/core"',
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        "function appHandle<T>({ event, resolve }: T) {",
        "  return resolve(event)",
        "}",
        "",
        ABOUT,
        `const documentHandle: Handle = ${sets()}`,
        "",
        "export const handle = sequence(documentHandle, appHandle)",
        "",
      ].join("\n")
    )
  })

  it("gives a hook with no handle the one a new hook has, with no sequence", () => {
    const own =
      'import type { HandleServerError } from "@sveltejs/kit/hooks"\n\nexport const handleError: HandleServerError = () => ({ message: "no" })\n'
    expect(hooked(own)).toEqual({
      sequenced: false,
      text: [
        // `Handle` joins the names the file takes from the same module.
        'import type { HandleServerError, Handle } from "@sveltejs/kit/hooks"',
        'import { props } from "@kirana-style/core"',
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        'export const handleError: HandleServerError = () => ({ message: "no" })',
        "",
        ABOUT,
        `export const handle: Handle = ${sets()}`,
        "",
      ].join("\n"),
    })
    // A list that ends with a comma keeps it; one over several lines is left, the type on its own.
    expect(
      hooked('import type { A, } from "@sveltejs/kit/hooks"\n')?.text
    ).toContain('import type { A, Handle, } from "@sveltejs/kit/hooks"\n')
    expect(
      hooked('import type {\n  A,\n} from "@sveltejs/kit/hooks"\n')?.text
    ).toContain(
      'import type {\n  A,\n} from "@sveltejs/kit/hooks"\nimport type { Handle } from "@sveltejs/kit/hooks"\n'
    )
    // JavaScript: a name `Handle` in it is its own, and nothing imports the type.
    expect(
      hooked("const Handle = 1\nexport const init = () => Handle\n", false)
        ?.text
    ).toBe(
      [
        'import { props } from "@kirana-style/core"',
        `import { htmlStyles } from "${SPECIFIER}"`,
        "",
        "const Handle = 1",
        "export const init = () => Handle",
        "",
        TAGGED("@sveltejs/kit/hooks"),
        `export const handle = ${sets()}`,
        "",
      ].join("\n")
    )
  })

  it("reads a const's statement to its end: a line that starts another, a semicolon, the file's", () => {
    const sequence = 'import { sequence } from "@sveltejs/kit/hooks"\n'
    // The commas after the statement are another's.
    for (const own of [
      `${sequence}export const handle = sequence(a, b)\nlet x, y\n`,
      `${sequence}export const handle = sequence(a, b); let x, y\n`,
      // The value on the next line, indented, is the same statement's.
      `${sequence}export const handle =\n  sequence(a, b)\n\nlet x, y\n`,
      `${sequence}export const handle = sequence(a, b)`,
    ])
      expect(hooked(own)?.sequenced).toBe(true)
    // A handle commented out is not the project's.
    expect(
      hooked(
        "/* export const handle = a\n   export function handle() {} */\nexport const handle = ({ event, resolve }) => resolve(event)\n"
      )?.text
    ).toContain(
      "   export function handle() {} */\nconst appHandle = ({ event, resolve }) => resolve(event)\n"
    )
    // The first local name the file has free.
    expect(
      hooked(
        "const appHandle = 1, documentHandle = 2\nexport const handle = ({ event, resolve }) => resolve(event)\n"
      )?.text
    ).toContain("export const handle = sequence(htmlHandle, projectHandle)\n")
  })

  it("leaves to the project a hook it cannot be sure of", () => {
    const arrow = "({ event, resolve }) => resolve(event)"
    for (const own of [
      // Exported another way.
      `const handle = ${arrow}\nexport { handle }\n`,
      'export { handle } from "./hooks"\n',
      'export * from "./hooks"\n',
      "export default {}\n",
      `export let handle = ${arrow}\n`,
      // A statement that declares more: its other names would lose their export.
      `export const handle = ${arrow}, init = () => {}\n`,
      // A bracket in a string: where the statement ends is not known.
      'export const handle = named(")")\n',
      // Declared twice, or named again: something reads the name this would move.
      "export const handle = a\nexport function handle() {}\n",
      `export const handle = ${arrow}\nexport const other = wrap(handle)\n`,
      // No local name left, for the project's handle or for the new one.
      `const appHandle = 1, projectHandle = 2, ownHandle = 3\nexport const handle = ${arrow}\n`,
      "const documentHandle = 1, htmlHandle = 2, designHandle = 3\nexport const init = () => {}\n",
      // A name this needs, meaning something else in the file.
      'import { sequence } from "./mine"\nexport const handle = sequence()\n',
      "const props = 1\nexport const init = () => props\n",
      "const htmlStyles = 1\nexport const init = () => htmlStyles\n",
      "type Handle = () => void\nexport const init: Handle = () => {}\n",
    ])
      expect(hooked(own), own).toBeUndefined()
  })
})
