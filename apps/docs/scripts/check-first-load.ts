/**
 * What the home page loads, held to two rules that a change can break with every test still green:
 *
 * - **The docs' manifest is in none of its JavaScript.** `generated/content.gen` lists every page
 *   of the docs with its headings. Imported at the top of the root, the header or a route's file
 *   (whose loader stays in the site's first file), it is loaded by every page of the site. The docs
 *   layout brings it (`components/docs-manifest.tsx`); a loader imports it where it runs.
 * - **No image on the page is a data URI.** A logo is a file under `/assets/`, fetched once and
 *   kept. Written into the page it is sent again with every page that shows it, and once more in
 *   the JavaScript that names it (`assetsInlineLimit` in `packages/vite-config`).
 *
 *   bun scripts/check-first-load.ts          # the build's output; `build` runs it last
 *   bun scripts/check-first-load.ts <dir>    # another copy of the output
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { gzipSync } from "node:zlib"

const output =
  process.argv[2] ??
  join(import.meta.dirname, "../.cloudflare/output/v1/workers/default/assets")

/** Modules that hold the manifest, as a source map names them. */
const MANIFEST = [/\/generated\/content\.gen\.ts$/, /\/src\/lib\/pages\.ts$/]

const page = join(output, "index.html")
if (!existsSync(page)) {
  console.error(`check-first-load: no ${page}; build the site first`)
  process.exit(1)
}
const html = readFileSync(page, "utf8")
const files = [
  ...new Set(
    [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(
      (match) => match[1]!
    )
  ),
]

const problems: string[] = []
let raw = 0
let gzip = 0
for (const file of files) {
  const code = readFileSync(join(output, file))
  raw += code.length
  gzip += gzipSync(code, { level: 9 }).length
  const map = join(output, `${file}.map`)
  if (!existsSync(map)) {
    problems.push(
      `${file} has no source map, so what it holds cannot be read (build.sourcemap)`
    )
    continue
  }
  const { sources } = JSON.parse(readFileSync(map, "utf8")) as {
    sources: string[]
  }
  for (const source of sources) {
    if (MANIFEST.some((module) => module.test(source)))
      problems.push(
        `${file} holds ${source.replace(/^(\.\.\/)+/, "")}: the docs' manifest is loaded by the home page. Import it where the docs are, or with import() in the loader that reads it.`
      )
  }
}

const inlined = [...html.matchAll(/<img\b[^>]*\bsrc="data:/g)].length
if (inlined > 0)
  problems.push(
    `${inlined} image${inlined === 1 ? " is" : "s are"} written into the home page as data URIs: an image is a file under /assets/ (assetsInlineLimit in packages/vite-config).`
  )

if (files.length === 0)
  problems.push("the home page names no JavaScript file under /assets/")

if (problems.length > 0) {
  console.error(
    `check-first-load:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`
  )
  process.exit(1)
}
console.log(
  `first load: the home page's ${files.length} JavaScript files are ${raw} B, ${gzip} B gzip, without the docs' manifest; no image is inlined`
)
