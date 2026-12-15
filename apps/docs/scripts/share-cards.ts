/**
 * Draws the cards a link to the site shows where it is shared (`og:image`): one a page
 * (`src/data/share-cards.ts`) and one a blog post, its title on it. Each is the words on a white pane
 * in front of a field, as the site's own cards are. They are drawn by a Chrome on this machine and
 * kept in the repository (`public/share`), so neither a build nor CI needs a browser. Run it when a
 * page's headline, a post's title or the look changes.
 *
 *   bun scripts/share-cards.ts [<name> …]     home, editor, blog/kirana-0.4, …
 *
 * The fields and the pane are read from the kit's source (`kit/bloom.ts`), whose styles exist only
 * once an app is built, so a card cannot drift from the site.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

import { chromium } from "playwright"

import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

import { SITES } from "../src/data/links.ts"
import { SHARE_CARDS } from "../src/data/share-cards.ts"
import { POSTS } from "../src/generated/content.gen.ts"

const app = join(import.meta.dirname, "..")
const repository = join(app, "../..")
const SIZE = { width: 1200, height: 630 }

const kit = readFileSync(
  join(repository, "packages/docs-ui/src/kit/bloom.ts"),
  "utf8"
)

/** What a pattern finds in the kit's source; the script stops when the kit is written otherwise. */
function read(pattern: RegExp, what: string): RegExpExecArray {
  const found = pattern.exec(kit)
  if (!found) throw new Error(`share-cards: kit/bloom.ts has no ${what}`)
  return found
}

/** The light half of a `light-dark()` pair, or the colour itself. */
const light = (name: string) =>
  read(
    new RegExp(`\\b${name}:\\s*"(?:light-dark\\()?(oklch\\([^)]*\\))`),
    `colour ${name}`
  )[1]!

/** A colourway: its ground, and its five shapes as the kit's `mesh` lays them out. */
function field(way: Colourway) {
  const [, ground, name] = read(
    new RegExp(
      `\\b${way}: css\\(\\{\\s*backgroundColor: "([^"]+)",\\s*"::before": \\{ backgroundImage: (\\w+) \\}`
    ),
    `field ${way}`
  )
  const colours = [
    ...read(
      new RegExp(`const ${name} = mesh\\(([^;]*?)\\n\\)`),
      `mesh ${name}`
    )[1]!.matchAll(/"([^"]+)"/g),
  ].map((match) => match[1]!)
  const shapes = read(/const mesh = \(([^)]*)\) =>\s*`([^`]*)`/, "mesh")
  const names = [...shapes[1]!.matchAll(/(\w+): string/g)].map((m) => m[1]!)
  const mesh = shapes[2]!.replace(
    /\$\{(\w+)\}/g,
    (_, at: string) => colours[names.indexOf(at)]!
  )
  return { ground: ground!, mesh }
}

const GRAIN = read(/const GRAIN = `([^`]*)`/, "grain")[1]!
const INK = light("ink")
const QUIET = light("quiet")
const PANE = {
  fill: light("fill"),
  glass: light("glass"),
  edge: light("edge"),
  fall: light("fall"),
}

const fonts = createRequire(join(app, "package.json"))
const font = (name: string) => {
  const file = join(
    dirname(fonts.resolve(`@fontsource-variable/${name}/package.json`)),
    `files/${name}-latin-wght-normal.woff2`
  )
  return `url("data:font/woff2;base64,${readFileSync(file).toString("base64")}")`
}
const MARK = readFileSync(join(app, "public/favicon.svg"), "utf8")

const STYLE = `
@font-face { font-family: Geist; font-weight: 100 900; src: ${font("geist")} }
@font-face { font-family: Oxanium; font-weight: 200 800; src: ${font("oxanium")} }
* { box-sizing: border-box; margin: 0 }
body { width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; font-family: Geist }
.field { position: relative; height: 100%; padding: 60px; isolation: isolate; overflow: hidden }
.field::before { content: ""; position: absolute; inset: -45%; z-index: -2; background-image: var(--mesh); background-repeat: no-repeat }
.field::after { content: ""; position: absolute; inset: 0; z-index: -1; background-image: ${GRAIN}; mix-blend-mode: overlay; opacity: 0.55 }
.pane { display: flex; flex-direction: column; justify-content: space-between; height: 100%; padding: 52px 60px; border-radius: 34px; background: ${PANE.fill}; color: ${INK}; box-shadow: 0 0 0 12px ${PANE.glass}, 0 0 0 14px ${PANE.edge}, 0 50px 90px -40px ${PANE.fall} }
.name { display: flex; align-items: center; gap: 14px; font: 600 36px/1 Oxanium }
.name svg { width: 44px; height: 44px }
h1 { font-weight: 500; font-size: 84px; line-height: 1.04; letter-spacing: -0.045em; text-wrap: balance }
h1 span { display: block; color: ${light("faint")} }
p { font-size: 30px; line-height: 1; letter-spacing: -0.01em; color: ${QUIET} }
`

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")

function page(card: {
  field: Colourway
  words: string
  more?: string
  path: string
}) {
  const { ground, mesh } = field(card.field)
  const more = card.more ? `<span>${escape(card.more)}</span>` : ""
  const address = new URL(SITES.docs.domain).host + card.path
  return `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><div class="field" style="background-color:${ground};--mesh:${mesh}"><div class="pane"><div class="name">${MARK}<span>kirana</span></div><h1>${escape(card.words)}${more}</h1><p>${address}</p></div></div>`
}

/** Every card: the pages', then the posts', which take the colourways in turn. */
const WAYS = ["orchid", "azure", "citrus", "lagoon", "garnet", "iris"] as const
const cards = [
  ...Object.entries(SHARE_CARDS),
  ...POSTS.map((post, index) => [
    post.href.slice(1),
    {
      field: WAYS[(POSTS.length - 1 - index) % WAYS.length]!,
      words: post.title,
      path: post.href,
    },
  ]),
] as [string, Parameters<typeof page>[0]][]

const asked = process.argv.slice(2)
const browser = await chromium.launch()
try {
  const tab = await browser.newPage({ viewport: SIZE })
  for (const [name, card] of cards) {
    if (asked.length > 0 && !asked.includes(name)) continue
    await tab.setContent(page(card))
    await tab.evaluate(() => document.fonts.ready.then(() => undefined))
    const out = join(app, `public/share/${name}.jpg`)
    mkdirSync(dirname(out), { recursive: true })
    const picture = await tab.screenshot({ type: "jpeg", quality: 86 })
    writeFileSync(out, picture)
    console.log(`${name}: ${Math.round(picture.length / 1024)} KB`)
  }
} finally {
  await browser.close()
}
