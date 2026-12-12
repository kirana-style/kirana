/**
 * Where the private runtime's 1,100 bytes go (KRN-DYN-005), each part measured by removing it and
 * re-minifying, so the parts do not add up to the whole. `recipe()` is outside the budget, in its own
 * file that only a module resolving a recipe at runtime imports (D-083): it is measured by what it
 * adds when inlined in place of its re-export, as a bundle that uses it does. The budget is a hard
 * test (`npm/core/test/internal.test.ts`).
 *
 *   bun run budget
 *
 * It runs with Node, as the test measures with Node's zlib and Bun's gives a different size.
 */
import { readFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { minifySync } from "oxc-minify"
import { transformSync } from "oxc-transform"

const root = new URL("../npm/core/src/", import.meta.url)
const families = readFileSync(
  new URL("families.generated.ts", root),
  "utf8"
).replaceAll("export ", "")
const source = readFileSync(new URL("internal.ts", root), "utf8").replace(
  /import \{ FOUR, TWO \} from "\.\/families\.generated\.ts"\n/,
  families
)

const compile = (text: string) =>
  minifySync("internal.js", transformSync("internal.ts", text).code).code
const size = (text: string) => gzipSync(compile(text)).length

/** The text between two markers, so a part can be removed without a fragile pattern. */
function between(from: string, to: string): string | undefined {
  const start = source.indexOf(from)
  const end = source.indexOf(to, start)
  return start < 0 || end < 0 ? undefined : source.slice(start, end)
}

const whole = size(source)
console.log(
  `runtime: ${compile(source).length} B minified, ${whole} B gzip of 1100, ${1100 - whole} to spare\n`
)

const recipe = readFileSync(new URL("recipe.ts", root), "utf8").replace(
  /import type .*\n/,
  ""
)
const reexport = 'export { recipe } from "./recipe.ts"\n'
console.log(
  source.includes(reexport)
    ? `${"recipe()".padEnd(16)} ${String(size(source.replace(reexport, recipe)) - whole).padStart(4)} B gzip more, when a module imports it\n`
    : `${"recipe()".padEnd(16)} (not found — the source moved)\n`
)

const parts: [string, string | undefined][] = [
  ["the bridge b()", between("  const b = (", "\n  return {")],
  ["cx() and sx()", between("  const cx = (", "  const b = (")],
  ["the merge core", between("  const add = (", "  const merge = (")],
]
for (const [name, text] of parts) {
  if (text === undefined) {
    console.log(`${name.padEnd(16)} (not found — the source moved)`)
    continue
  }
  console.log(
    `${name.padEnd(16)} ${String(whole - size(source.replace(text, ""))).padStart(4)} B gzip`
  )
}
