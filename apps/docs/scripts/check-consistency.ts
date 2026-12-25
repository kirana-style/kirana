/**
 * Fails when the site says something about Kirana that its source of truth does not
 * (CONSISTENCY.md). It reads the pages, the site's components, the READMEs, the agent skills, the
 * specification and the design notes, and checks them against `src/data/facts.ts` and the generated data behind it:
 *
 *   counts        a number of diagnostics, lint rules, packages or examples written by hand
 *   lists         a sentence naming most frameworks, bundlers or linters, but not all of them
 *   agents        a sentence offering agents llms.txt without the skills, or naming the skills
 *                 by hand instead of {{fact:skills}} or LISTS.skills
 *   logos         a product named in a heading next to a generic icon instead of its logo
 *   lint rules    a rule missing from the lint page, the site's rule cards, the spec or a README
 *   commands      a `kirana-style` command missing from the CLI page or the spec
 *   ideas         a number of mental-model ideas other than the page's own
 *   runtime size  the runtime's size written by hand instead of {{fact:runtime-size}}
 *   benchmarks    a measured claim written by hand ("2.9× faster", "within 3 % of", "the smallest
 *                 CSS") instead of {{fact:bench-…}} or CLAIMS, which kirana-lab's run words
 *   style         an em dash in prose or site copy (code is exempt); a paragraph or list item with
 *                 more than four inline code spans, which reads better as a list, a table or a
 *                 code block; a description written as metadata ("X - y"), since it is the lede
 *   npm           "not on npm" anywhere once the packages are published
 *   command name  the command written as `kirana <command>`, run as `npx kirana`, `bunx kirana`
 *                 and the like, or started as `node_modules/.bin/kirana`: it is `kirana-style`
 *                 (D-082), since npm does not give out the name `kirana`, and a runner would fetch
 *                 whatever has it
 *   links         a `/docs/<page>#<heading>` link to a page or heading that does not exist, in a
 *                 page, a component or a document (README, skill, spec, design note); a document's
 *                 relative link to a file or heading that does not exist; a Markdown path a
 *                 document names in backticks that is in no folder of this repository
 *   diagnostics   the link the language server gives a diagnostic's code, when the page it names has
 *                 no row with that id
 *   private ids   a consumer-feedback, tracker, experiment, risk or open-question id in a page or
 *                 a document: they resolve to nothing in this repository
 *   colours       a scales colour written flat (`color.zinc500`)
 *   entry points  an export of `@kirana-style/core` missing from the API page's table or the
 *                 core README's subpaths
 *   examples      an example no page names, or a frameworks-table row naming one that is not there
 *   config        a key `kirana_config` reads missing from the configuration page
 *   node          a Node.js floor other than the packages' `engines`, or the installation page
 *                 without `{{fact:node-floor}}`
 *   figures       a developer-machine figure in `NOTED` that the benchmark-results note does not hold
 *   editors       an editor window's hint the formatter moved onto a line of its own
 *   groups        a package in no group of `/ecosystem`'s cards, or in two
 *   addresses     a site's address written outside `src/data/links.ts` (a `workers.dev` one, or
 *                 `play.`/`ui.kirana.style`), or a `cloudflare.config.ts` that does not serve this
 *                 site's
 *   peers         a package's peer range that admits no version of what an example installs with it
 *   share cards   a page or a post whose card is not in `public/share`, or a picture there that
 *                 neither has
 *   headers       a header `public/_headers` gives every path and the Worker's own answers do not
 *                 (`src/lib/response-headers.ts`), or the other way round
 *   cache         a file in `public/assets`, which `public/_headers` would cache for a year under a
 *                 name that does not change with its content
 *
 * A passage that records history (a sprint) is exempt when the line before it is
 * `<!-- consistency: history -->`, and a list that is a deliberate subset (the frameworks with
 * single-file components) when it is `<!-- consistency: subset -->` — in a component, a
 * `// consistency: subset` comment on the line before the string. A file that records history, or
 * whose subject is one of the things checked, is exempted below with the reason.
 *
 *   bun scripts/check-consistency.ts
 */
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join, relative } from "node:path"

import { COMMANDS } from "../src/generated/cli.gen.ts"
import { DIAGNOSTICS } from "../src/generated/diagnostics.gen.ts"
import { LINT } from "../src/generated/lint.gen.ts"
import { PACKAGES } from "../src/generated/packages.gen.ts"
import { COUNTS, LISTS, PUBLISHED } from "../src/data/facts.ts"
import { LINT_RULES } from "../src/data/tooling.ts"
import { SITE_URL } from "../src/data/links.ts"
import { SHARE_CARDS } from "../src/data/share-cards.ts"
import { POSTS } from "../src/generated/content.gen.ts"
import { RESPONSE_HEADERS } from "../src/lib/response-headers.ts"
import { NOTED, NOTES } from "../src/data/benchmarks.ts"
import { SCENES } from "../src/brand/scenes.ts"
import type { SceneId } from "../src/brand/scenes.ts"

const app = new URL("..", import.meta.url).pathname
const repository = join(app, "../..")

/** Files that record what was true when they were written, or are about one item checked here. */
const HISTORY = new Set([
  // Dated entries: what shipped then.
  "apps/docs/src/data/changelog.ts",
  "apps/docs/content/blog",
  // The page about llms.txt itself; it links the skills.
  "apps/docs/content/docs/project/llms.md",
  // The "not on npm yet" note itself, which no page shows once the packages are published.
  "apps/docs/src/data/npm-status.ts",
  // Where the measured claims are worded; its comments show what the words look like.
  "apps/docs/src/data/benchmarks.ts",
])

/** Brand names a heading may carry, with the logo key the site has for them. */
const BRANDS = [
  "Tailwind CSS",
  "Tailwind",
  "StyleX",
  "Panda CSS",
  "Panda",
  "Biome",
  "ESLint",
  "Oxlint",
  "Vite",
  "Next.js",
  "React",
  "Vue",
  "Svelte",
  "Astro",
  "Angular",
  "Qwik",
  "VS Code",
  "Zed",
  "Laravel",
  "Rails",
  "Phoenix",
  "Symfony",
]

const problems: string[] = []
const report = (file: string, line: number, message: string) =>
  problems.push(`${file}:${line}: ${message}`)

async function files(directory: string, pattern: RegExp): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (["generated", "node_modules", "dist"].includes(entry.name)) continue
      out.push(...(await files(path, pattern)))
    } else if (pattern.test(entry.name)) out.push(path)
  }
  return out
}

const lineOf = (text: string, index: number) =>
  text.slice(0, index).split("\n").length

/**
 * The prose of a file, as sentences with their line: markdown outside code blocks, or the string
 * literals of a component. A sentence after a history marker is left out.
 */
function sentences(
  path: string,
  text: string
): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = []
  if (path.endsWith(".md")) {
    const lines = text.split("\n")
    let fenced = false
    // A marker covers the next block — a paragraph, a list or a table — however many blank lines
    // the formatter puts between them.
    let marked = false
    let history = false
    let paragraph: { text: string; line: number } | undefined
    const flush = () => {
      if (paragraph && !history)
        for (const part of paragraph.text.split(/(?<=[.!?])\s+(?=[A-Z`*[])/))
          out.push({ text: part, line: paragraph.line })
      paragraph = undefined
    }
    lines.forEach((line, index) => {
      if (line.startsWith("```")) {
        fenced = !fenced
        return
      }
      if (fenced) return
      if (
        /^<!--\s*consistency:\s*(history|subset|ignore)\b[^>]*-->$/.test(
          line.trim()
        )
      ) {
        flush()
        marked = true
        return
      }
      if (line.trim() === "" || /^#{1,6} /.test(line)) {
        flush()
        if (!marked) history = false
        return
      }
      if (marked) {
        history = true
        marked = false
      }
      if (/^(- |\d+\. |\| )/.test(line)) flush()
      if (paragraph) paragraph.text += ` ${line.trim()}`
      else paragraph = { text: line.trim(), line: index + 1 }
    })
    flush()
    return out
  }
  const lines = text.split("\n")
  for (const { body, index } of literals(text)) {
    if (body.length < 12 || /^[@./\w-]+$/.test(body)) continue
    const at = lineOf(text, index)
    if (/consistency:\s*(subset|history|ignore)/.test(lines[at - 2] ?? ""))
      continue
    out.push({ text: body, line: at })
  }
  return out
}

/**
 * The string literals of a script, read left to right with its comments, so a backtick or a quote
 * in a comment never opens a string. A template keeps its `${…}` as written, so its sentence stays
 * whole; the strings inside a substitution are literals of their own. Regular expressions are
 * skipped. JSX text is read as code, which is safe for the prose it holds: an apostrophe after a
 * letter opens nothing, `//` after a colon is a URL, and a quote that does not close on its line
 * is skipped.
 */
function literals(text: string): { body: string; index: number }[] {
  const out: { body: string; index: number }[] = []
  // The open templates whose substitution is being read, with the brace depth it started at.
  const templates: { body: string; index: number; depth: number }[] = []
  let depth = 0
  // The last character outside whitespace and comments, which tells a regex from a division.
  let previous = ""
  let at = 0
  const template = (body: string, index: number) => {
    for (; at < text.length; at++) {
      const char = text[at]!
      if (char === "\\") body += char + (text[++at] ?? "")
      else if (char === "`") break
      else if (char === "$" && text[at + 1] === "{") {
        at += 2
        templates.push({ body: `${body}\${`, index, depth: depth++ })
        return
      } else body += char
    }
    at++
    out.push({ body, index })
    previous = "`"
  }
  while (at < text.length) {
    const char = text[at]!
    const next = text[at + 1]
    if (/\s/.test(char)) at++
    else if (char === "/" && next === "/" && text[at - 1] !== ":") {
      const end = text.indexOf("\n", at)
      at = end === -1 ? text.length : end
    } else if (char === "/" && next === "*") {
      const end = text.indexOf("*/", at + 2)
      at = end === -1 ? text.length : end + 2
    } else if (
      char === '"' ||
      (char === "'" && !/[\p{L}\p{N}]/u.test(text[at - 1] ?? ""))
    ) {
      const quoted = new RegExp(
        `${char}((?:[^${char}\\\\\\n]|\\\\.)*)${char}`,
        "y"
      )
      quoted.lastIndex = at
      const found = quoted.exec(text)
      if (found) {
        out.push({ body: found[1]!, index: at })
        at = quoted.lastIndex
        previous = char
      } else at++
    } else if (char === "`") {
      at++
      template("", at - 1)
    } else if (
      char === "/" &&
      (previous === "" || /[(,=:[!&|?{};+\-*%~^>]/.test(previous))
    ) {
      // A regular expression, up to its closing slash on the same line.
      const regex = /\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y
      regex.lastIndex = at
      at = regex.exec(text) ? regex.lastIndex : at + 1
      previous = "/"
    } else {
      at++
      if (char === "{") depth++
      else if (char === "}" && templates.at(-1)?.depth === --depth) {
        const { body, index } = templates.pop()!
        template(`${body}}`, index)
        continue
      }
      previous = char
    }
  }
  return out
}

const NUMBER =
  "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)"
const COUNTED = new RegExp(
  `\\b${NUMBER}\\s+(diagnostics|diagnostic codes|codes with stable|checks with codes|(?:lint |Kirana |more |new )?rules|packages|commands|framework guides|platforms|agent skills|milestones|examples)\\b`,
  "gi"
)

/** The mental model's ideas: its numbered headings (`## 1 · …`). */
const IDEAS = (
  await readFile(join(app, "content/docs/start/mental-model.md"), "utf8")
).match(/^## \d+ · /gm)!.length
const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
]
const IDEA_COUNT = new RegExp(`\\b${NUMBER}\\s+ideas\\b`, "gi")

/** The runtime's size, which `{{fact:runtime-size}}` and RUNTIME_SIZE carry. */
const RUNTIME_SIZE =
  /\b\d+(?:\.\d+)?\s?kB\s+(?:runtime|gzip|minified)|(?:under|<)\s?\d+(?:\.\d+)?\s?kB\b/i

/**
 * A measured claim: a multiple or a percentage, or "the smallest CSS", in a sentence that compares
 * with StyleX or Tailwind. A figure quoted from someone else's measurement names no such tool.
 */
const COMPARED = /\b(?:StyleX|Tailwind)\b/
const BENCHMARK =
  /\b\d+(?:\.\d+)?\s?(?:×|%)\s+(?:faster|slower|smaller|larger|less|more)\b|\bwithin\s+\d+(?:\.\d+)?\s?%\s+of\b|\bsmallest\s+(?:\w+\s+)?CSS\b/i

/** What the pages say while the packages are unpublished; wrong once they are on npm. */
const UNPUBLISHED =
  /\bnot (?:yet )?(?:on|published to) npm\b|\bnot (?:yet )?published\b|\buntil the packages are (?:on npm|published)\b/i
const HEDGED =
  /\b(and more|among them|for example|such as|e\.g\.|including|like)\b/i

/** How many of `names` a sentence names, as whole words. */
const named = (text: string, names: readonly string[]) =>
  names.filter((name) =>
    new RegExp(
      `(^|[^\\w.-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w-]|$)`
    ).test(text)
  )

function checkProse(path: string, text: string) {
  for (const { text: sentence, line } of sentences(path, text)) {
    if (/consistency:\s*(subset|history|ignore)/.test(sentence)) continue
    for (const count of sentence.matchAll(COUNTED))
      report(
        path,
        line,
        `"${count[0]}" is written by hand; use {{fact:…}} in markdown or COUNTS in a component`
      )
    for (const count of sentence.matchAll(IDEA_COUNT)) {
      const said = /^\d+$/.test(count[1]!)
        ? Number(count[1])
        : WORDS.indexOf(count[1]!.toLowerCase())
      if (said !== IDEAS)
        report(
          path,
          line,
          `"${count[0]}": the mental model has ${IDEAS} ideas (its numbered headings)`
        )
    }
    if (RUNTIME_SIZE.test(sentence))
      report(
        path,
        line,
        "the runtime's size is written by hand; use {{fact:runtime-size}} in markdown or RUNTIME_SIZE in a component"
      )
    if (COMPARED.test(sentence) && BENCHMARK.test(sentence))
      report(
        path,
        line,
        "a measured claim is written by hand; use {{fact:bench-…}} in markdown or CLAIMS from data/benchmarks.ts in a component"
      )
    if (PUBLISHED && UNPUBLISHED.test(sentence))
      report(
        path,
        line,
        "the packages are published (PUBLISHED in facts.ts), but this says they are not"
      )
    for (const [kind, fact, all] of [
      ["frameworks", "frameworks", LISTS.frameworks],
      ["component layers", "libraries", LISTS.libraries],
      ["server frameworks", "server-frameworks", LISTS.serverFrameworks],
      ["desktop and mobile shells", "desktop-shells", LISTS.desktopShells],
      ["bundlers", "bundlers", LISTS.bundlers],
      ["exports of @kirana-style/core", "api", LISTS.api],
    ] as const) {
      const found = named(sentence, all)
      // Half or more of a group reads as the whole group; fewer is an example.
      if (
        found.length >= Math.max(3, Math.ceil(all.length / 2)) &&
        found.length < all.length &&
        !HEDGED.test(sentence)
      )
        report(
          path,
          line,
          `names ${found.length} of ${all.length} ${kind} (missing ${all.filter((name) => !found.includes(name)).join(", ")}); name them all ({{fact:${fact}}}), say "and more", or mark a deliberate subset`
        )
    }
    const linters = named(sentence, LISTS.linters)
    if (
      linters.length >= 2 &&
      linters.length < LISTS.linters.length &&
      !/eslint-plugin|jsPlugins/i.test(sentence)
    )
      report(
        path,
        line,
        `names ${linters.join(" and ")} without ${LISTS.linters.filter((name) => !linters.includes(name)).join(", ")}; Kirana's rules run under ${LISTS.linters.join(", ")}; name all, or mark a deliberate subset`
      )
    // The skills as a list: two or more of their names, as code or as words, in one sentence.
    const skills = LISTS.skills.filter((name) =>
      new RegExp(`(^|[\\s(\`])${name}(\`|(?=[\\s,;:)]|\\.(?!\\w)|$))`).test(
        sentence
      )
    )
    if (skills.length >= 2)
      report(
        path,
        line,
        `names the agent skills (${skills.join(", ")}) by hand; use {{fact:skills}} in markdown or LISTS.skills in a component`
      )
    if (
      /llms\.txt/.test(sentence) &&
      /\b(agents?|AI|language models?|LLMs?)\b(?![.-])/i.test(sentence) &&
      !/skill/i.test(sentence)
    )
      report(path, line, "offers agents llms.txt without the agent skills")
  }
}

/** A hugeicon beside a brand's name in a heading: the brand's logo belongs there. */
function checkLogos(path: string, text: string) {
  const brands = BRANDS.map((name) =>
    name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  ).join("|")
  for (const match of text.matchAll(
    /<(Keycap|Icon|Tile)\s+icon=\{(\w+Icon)\}[^>]*\/>/g
  )) {
    const after = text.slice(
      (match.index ?? 0) + match[0].length,
      (match.index ?? 0) + match[0].length + 220
    )
    const brand = new RegExp(
      `>\\s*((?:From |For )?(?:${brands}))\\b[^<]{0,24}<`
    ).exec(after)
    if (brand)
      report(
        path,
        lineOf(text, match.index ?? 0),
        `"${brand[1]}" is drawn with ${match[2]}; use its logo (SVGL / BrandIcon)`
      )
  }
  for (const match of text.matchAll(
    /\{[^{}]*?\bicon:\s*(\w+Icon)\b[^{}]*?\}/gs
  )) {
    const block = match[0]
    const title = new RegExp(
      `\\b(title|label|name):\\s*"((?:From |For )?(?:${brands}))\\b`
    ).exec(block)
    if (title && !/\b(logo|brand)\b/.test(block))
      report(
        path,
        lineOf(text, match.index ?? 0),
        `"${title[2]}" has the icon ${match[1]} and no logo`
      )
  }
}

/** More inline code than this in one paragraph or list item reads as code, not prose. */
const MAX_CODE_SPANS = 4

/**
 * How the docs are written: no em dash outside code, no paragraph that is mostly inline code, and a
 * description that reads as the page's first sentence. Unlike the fact checks, these hold for dated
 * pages too: a blog post is history, its punctuation is not.
 */
function checkStyle(path: string, text: string) {
  // The READMEs and the contributor's guide are about the repository, where a paragraph of paths
  // and commands is the point: they keep the em-dash rule and skip density.
  const dense = path.startsWith("apps/docs/")
  if (path.endsWith(".md")) {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
    const description = front && /^description:\s*(.*)$/m.exec(front[1]!)
    if (description && /\s-\s|—/.test(description[1]!))
      report(
        path,
        lineOf(text, (front!.index ?? 0) + front![0].indexOf(description[0])),
        'the description is the page\'s lede: write it as a sentence, without " - " or a dash'
      )
    const lines = text.split("\n")
    let fenced = false
    let block: { text: string; line: number } | undefined
    const flush = () => {
      if (block) {
        const spans = block.text.match(/`[^`\n]+`/g)?.length ?? 0
        if (dense && spans > MAX_CODE_SPANS)
          report(
            path,
            block.line,
            `${spans} inline code spans in one paragraph; make it a list, a table or a code block`
          )
      }
      block = undefined
    }
    lines.forEach((line, index) => {
      if (index < (front ? front[0].split("\n").length - 1 : 0)) return
      if (line.startsWith("```")) {
        flush()
        fenced = !fenced
        return
      }
      if (fenced) return
      if (line.replace(/`[^`\n]*`/g, "").includes("—"))
        report(
          path,
          index + 1,
          "an em dash in prose; use a comma, a colon, brackets or a full stop"
        )
      const trimmed = line.trim()
      if (trimmed === "" || /^(#{1,6} |\||<!--)/.test(trimmed)) return flush()
      if (/^(- |\* |\d+\. )/.test(trimmed)) flush()
      if (block) block.text += ` ${trimmed}`
      else block = { text: trimmed, line: index + 1 }
    })
    flush()
    return
  }
  // A component: its strings and JSX text, not its comments.
  text.split("\n").forEach((line, index) => {
    const trimmed = line.trim()
    if (/^(\/\/|\*|\/\*|\{\/\*)/.test(trimmed)) return
    const comment = line.search(/\s\/\/\s/)
    const dash = line.indexOf("—")
    if (dash !== -1 && (comment === -1 || dash < comment))
      report(
        path,
        index + 1,
        "an em dash in site copy; use a comma, a colon, brackets or a full stop"
      )
  })
}

/** A subcommand of the CLI, after a name that is not the command's. */
const SUBCOMMAND =
  "(?:init|doctor|dev|build|check|analyze|export|trace|migrate|lsp|report)\\b"

/**
 * The command under its old name: `kirana <command>`, a runner (`npx`, `bunx`, `pnpm dlx`,
 * `yarn dlx`) given a bare `kirana`, or the bin as `node_modules/.bin/kirana`. The command is
 * `kirana-style` (D-082). Commands live in code blocks, which the prose checks skip, so this reads
 * the raw text.
 */
function checkCommandName(path: string, text: string) {
  const stale = new RegExp(
    `\\b(?:npx|bunx|pnpx|pnpm dlx|yarn dlx) kirana(?:@\\S+)?(?= )|(?<![\\w@/.-])kirana (?=${SUBCOMMAND})|\\.bin/kirana(?![\\w-])`,
    "g"
  )
  for (const match of text.matchAll(stale))
    report(
      path,
      lineOf(text, match.index ?? 0),
      `\`${match[0].trim()}\`: the command is \`kirana-style\` (D-082); npm does not give out \`kirana\``
    )
}

const relativePath = (path: string) => relative(repository, path)
const exempt = (path: string) =>
  [...HISTORY].some((prefix) => relativePath(path).startsWith(prefix))

for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...(await files(join(app, "src"), /\.tsx?$/)),
  ...(await files(join(repository, "packages/kirana/npm"), /^README\.md$/)),
  join(repository, "README.md"),
]) {
  const text = await readFile(path, "utf8")
  checkStyle(relativePath(path), text)
  if (exempt(path) || path.endsWith("facts.ts")) continue
  checkProse(relativePath(path), text)
  if (path.endsWith(".tsx")) checkLogos(relativePath(path), text)
  checkCommandName(relativePath(path), text)
}
// The contributor's guide is read on GitHub; it keeps the em-dash rule too.
checkStyle(
  "CONTRIBUTING.md",
  await readFile(join(repository, "CONTRIBUTING.md"), "utf8")
)
// The homepage's and the Quick start's terminal snippets, the agent skills, the specification and
// the design notes, outside src and content.
for (const path of [
  ...(await files(join(app, "showcase"), /\.txt$/)),
  ...(await files(join(repository, "skills"), /\.md$/)),
  ...(await files(join(repository, "spec"), /\.md$/)),
  ...(await files(join(repository, "packages/kirana/design-notes"), /\.md$/)),
])
  checkCommandName(relativePath(path), await readFile(path, "utf8"))
// The examples' commands, which the runner starts as JSON arrays (`["kirana-style", "dev", …]`):
// each array is read as the command line it starts. Its scripts are plain strings, read as they are.
for (const path of await files(
  join(repository, "packages/kirana/examples"),
  /^package\.json$/
)) {
  if (path.includes("node_modules")) continue
  const commands: string[] = []
  const walk = (value: unknown): void => {
    if (Array.isArray(value) && value.every((part) => typeof part === "string"))
      commands.push(value.join(" "))
    else if (Array.isArray(value)) value.forEach(walk)
    else if (typeof value === "string") commands.push(value)
    else if (value && typeof value === "object")
      Object.values(value).forEach(walk)
  }
  const manifest = JSON.parse(await readFile(path, "utf8")) as Record<
    string,
    unknown
  >
  walk([manifest.scripts, manifest["kirana-example"]])
  checkCommandName(relativePath(path), commands.join("\n"))
}

/** Every lint rule, everywhere rules are listed. */
const rules = LINT.map((rule) => rule.name).sort()
const lists: [string, string[]][] = [
  [
    "apps/docs/src/data/tooling.ts (LINT_RULES)",
    LINT_RULES.map((rule) => rule.name),
  ],
]
const lintPage = await readFile(
  join(app, "content/docs/tooling/lint.md"),
  "utf8"
)
lists.push([
  "apps/docs/content/docs/tooling/lint.md (### headings)",
  [...lintPage.matchAll(/^### `([\w-]+)`/gm)].map((match) => match[1]!),
])
for (const file of [
  "spec/12-tooling-and-dx.md",
  "packages/kirana/npm/eslint-plugin/README.md",
]) {
  const text = await readFile(join(repository, file), "utf8")
  lists.push([
    file,
    [
      ...new Set(
        [...text.matchAll(/^\| `(?:kirana\/)?([\w-]+)`\s+\|/gm)].map(
          (match) => match[1]!
        )
      ),
    ].filter((name) => !name.startsWith("kirana")),
  ])
}
for (const [where, names] of lists) {
  const missing = rules.filter((rule) => !names.includes(rule))
  const extra = names.filter((name) => !rules.includes(name))
  if (missing.length || extra.length)
    problems.push(
      `${where}: lint rules ${missing.length ? `missing ${missing.join(", ")}` : ""}${extra.length ? ` unknown ${extra.join(", ")}` : ""}`
    )
}
const biomeReadme = await readFile(
  join(repository, "packages/kirana/npm/biome-plugin/README.md"),
  "utf8"
)
const biomeListed = [
  ...biomeReadme.matchAll(/^\| `([\w-]+)`\s+\| (recommended|strict|neither)/gm),
]
  .map((match) => match[1]!)
  .sort()
if (biomeListed.join() !== [...LISTS.biomeRules].sort().join())
  problems.push(
    `packages/kirana/npm/biome-plugin/README.md: lists ${biomeListed.join(", ")}; the plugin has ${LISTS.biomeRules.join(", ")}`
  )

/** Every command, on the CLI page and in the spec. */
const cliPage = await readFile(join(app, "content/docs/tooling/cli.md"), "utf8")
const spec = await readFile(
  join(repository, "spec/12-tooling-and-dx.md"),
  "utf8"
)
for (const command of COMMANDS) {
  if (!new RegExp(`^## \`kirana-style ${command}`, "m").test(cliPage))
    problems.push(
      `apps/docs/content/docs/tooling/cli.md: no section for kirana-style ${command}`
    )
  if (!new RegExp(`\\| \`kirana-style ${command}\\b`).test(spec))
    problems.push(
      `spec/12-tooling-and-dx.md: kirana-style ${command} is not in the CLI table`
    )
}
const described = /^description: (.*)$/m.exec(cliPage)?.[1] ?? ""
for (const command of COMMANDS)
  if (!new RegExp(`\\b${command}\\b`).test(described))
    problems.push(
      `apps/docs/content/docs/tooling/cli.md: the description leaves out ${command}`
    )

/**
 * A menu item's scene is its page's: the item's icon wears the hue of the page it leads to. A
 * route's page names its scene (`<Page scene>`); a docs page takes its tab's hue (`TABS`).
 */
const nav = await readFile(join(app, "src/components/site/nav.ts"), "utf8")
const docsConfig = await readFile(
  join(app, "src/components/docs-config.tsx"),
  "utf8"
)
const tabHue = new Map<string, string>()
for (const [, sections, hue] of docsConfig.matchAll(
  /sections: \[([^\]]*)\],\s*accent: "(\w+)"/g
))
  for (const [, section] of sections!.matchAll(/"(\w+)"/g))
    tabHue.set(section!, hue!)
for (const [, title, href, scene] of nav.matchAll(
  /title: "([^"]+)",\s*description: "[^"]*",\s*href: "([^"]+)",\s*icon: \w+,\s*scene: "([\w-]+)"/g
)) {
  const hue = SCENES[scene as SceneId]?.hue
  if (href!.startsWith("/docs")) {
    const section = href!.split("/")[2] ?? "start"
    const expected = tabHue.get(section) ?? tabHue.get("start")
    if (hue !== expected)
      problems.push(
        `apps/docs/src/components/site/nav.ts: "${title}" wears ${hue}, but ${href} is in a tab of ${expected}`
      )
    continue
  }
  const route = href === "/" ? "index" : href!.slice(1).replaceAll("/", ".")
  const page = await readFile(
    join(app, "src/routes", `${route}.tsx`),
    "utf8"
  ).catch(() => readFile(join(app, "src/routes", `${route}.index.tsx`), "utf8"))
  const own = /<Page scene="([\w-]+)"/.exec(page)?.[1]
  if (own !== scene)
    problems.push(
      `apps/docs/src/components/site/nav.ts: "${title}" is in ${scene}, but ${href} stands in ${own}`
    )
}

/**
 * Every `/docs/<page>#<heading>` link names a page and a heading it has: a renamed heading breaks
 * its links without a build error.
 */
const pagesDir = join(app, "src/generated/pages")
const headings = new Map<string, Set<string>>()
for (const path of await files(pagesDir, /\.json$/)) {
  const page = JSON.parse(await readFile(path, "utf8")) as {
    headings?: { id: string }[]
  }
  const slug = relative(pagesDir, path)
    .replace(/\.json$/, "")
    .replace(/(^|\/)index$/, "")
  headings.set(slug, new Set((page.headings ?? []).map(({ id }) => id)))
}

/**
 * Every diagnostic carries the address of its row on the reference page (`PAGE` and `Code::href`),
 * which the language server gives an editor as the code's link. It lands only while three files
 * agree: the address and the fragment the engine writes, the page that draws the table, and the id
 * the table gives a row. The rows then count as places a page may link to, as headings do; a heading
 * with a diagnostic's name would take the link from the row.
 */
const SERVER = "packages/kirana/crates/kirana_diagnostics/src/lib.rs"
const TABLE = "apps/docs/src/components/markdown/diagnostics-table.tsx"
const server = await readFile(join(repository, SERVER), "utf8")
const reference = server.match(
  /pub const PAGE: &str = "([^"]+)\/docs\/([^"#]+)";/
)
const referenceSlug = reference?.[2] ?? ""
const rowIds = headings.get(referenceSlug)
if (reference?.[1] !== SITE_URL || !rowIds)
  report(
    SERVER,
    lineOf(server, Math.max(0, server.indexOf("pub const PAGE"))),
    `PAGE is not a docs page of ${SITE_URL}`
  )
else {
  if (!server.includes('format!("{PAGE}#{}", self.name())'))
    report(
      SERVER,
      1,
      "a diagnostic's link does not end in its name, the id of its row"
    )
  const page = `apps/docs/content/docs/${referenceSlug}.md`
  if (
    !/^<!-- ::diagnostics -->$/m.test(
      await readFile(join(repository, page), "utf8")
    )
  )
    report(page, 1, "the table the language server links to is not here")
  if (
    !/<TableRow\b[^>]*\bid=\{entry\.name\}/.test(
      await readFile(join(repository, TABLE), "utf8")
    )
  )
    report(TABLE, 1, "a row's id is not its diagnostic's name")
  for (const { name } of DIAGNOSTICS) {
    if (rowIds.has(name))
      report(page, 1, `a heading takes the id of the ${name} row`)
    rowIds.add(name)
  }
}
for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...(await files(join(app, "src"), /\.tsx?$/)),
]) {
  if (path.includes("/generated/")) continue
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(
    /\/docs\/([a-z0-9/-]+?)(?:\.md)?#([\w-]+)/g
  )) {
    const ids = headings.get(match[1]!)
    if (!ids || !ids.has(match[2]!))
      report(
        relativePath(path),
        lineOf(text, match.index ?? 0),
        ids
          ? `/docs/${match[1]}#${match[2]}: the page has no such heading`
          : `/docs/${match[1]}: no such page`
      )
  }
}

/**
 * The documents outside the site: the READMEs, the contributor's guide, the agent skills, the
 * specification and the design notes. Read on GitHub and npm, or by an agent, never built.
 */
async function documents(): Promise<string[]> {
  const out = [
    join(repository, "README.md"),
    join(repository, "CONTRIBUTING.md"),
  ]
  for (const parent of [
    "packages",
    "packages/kirana/npm",
    "packages/kirana/editors",
    "packages/kirana/helpers",
  ])
    for (const entry of await readdir(join(repository, parent), {
      withFileTypes: true,
    })) {
      const readme = join(repository, parent, entry.name, "README.md")
      if (entry.isDirectory() && (await readFile(readme).catch(() => false)))
        out.push(readme)
    }
  out.push(
    ...(await files(join(repository, "skills"), /\.md$/)),
    ...(await files(join(repository, "spec"), /\.md$/)),
    ...(await files(join(repository, "packages/kirana/design-notes"), /\.md$/))
  )
  return out
}
const DOCUMENTS = await documents()
// Every README keeps the em-dash rule, not only the packages' on npm (read above with the pages).
for (const path of DOCUMENTS)
  if (
    path.endsWith("/README.md") &&
    path !== join(repository, "README.md") &&
    !path.startsWith(join(repository, "packages/kirana/npm/")) &&
    !path.startsWith(join(repository, "spec/"))
  )
    checkStyle(relativePath(path), await readFile(path, "utf8"))

/**
 * A page link with no heading still names a page, in a document or a docs page (`/docs/index` is
 * the docs' home). In a component a `/docs/` path may be another site's, so only markdown is read.
 */
for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...DOCUMENTS,
]) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(
    /(?<![\w.<-])\/docs\/([a-z0-9][a-z0-9/-]*[a-z0-9])(?:\.md)?(?=[)\s`"'.,:;]|$)/gm
  ))
    if (match[1] !== "index" && !headings.has(match[1]!))
      report(
        relativePath(path),
        lineOf(text, match.index ?? 0),
        `/docs/${match[1]}: no such page`
      )
  // A document's links to the site carry the domain.
  if (!path.startsWith(join(app, "content")))
    for (const match of text.matchAll(
      /https:\/\/kirana\.style\/docs\/([a-z0-9/-]+?)#([\w-]+)/g
    )) {
      const ids = headings.get(match[1]!)
      if (!ids || !ids.has(match[2]!))
        report(
          relativePath(path),
          lineOf(text, match.index ?? 0),
          ids
            ? `/docs/${match[1]}#${match[2]}: the page has no such heading`
            : `/docs/${match[1]}: no such page`
        )
    }
}

/**
 * A heading's anchor as GitHub writes it: lower case, punctuation dropped, spaces as hyphens. A
 * trailing comment (`## Context <!-- … -->`) is not part of it.
 */
const githubSlug = (heading: string) =>
  heading
    .split("<!--")[0]!
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\- ]/gu, "")
    .replace(/ /g, "-")

/**
 * A document's relative link names a file that exists, and a heading that file has: a moved note
 * or a renamed heading breaks the link on GitHub, with no build to say so.
 */
for (const path of DOCUMENTS) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(
    /\]\((\.{0,2}\/?[^)\s:#]+\.md)(?:#([\w-]+))?\)/g
  )) {
    const body = await readFile(join(path, "..", match[1]!), "utf8").catch(
      () => undefined
    )
    const line = lineOf(text, match.index ?? 0)
    if (body === undefined)
      report(relativePath(path), line, `${match[1]}: no such file`)
    else if (
      match[2] &&
      ![...body.matchAll(/^#{1,6} (.+)$/gm)].some(
        (heading) => githubSlug(heading[1]!) === match[2]
      )
    )
      report(
        relativePath(path),
        line,
        `${match[1]}#${match[2]}: no such heading`
      )
  }
}

/**
 * A Markdown file a document names in backticks with its folder (`design-notes/dense-names.md`)
 * is in this repository: beside the document, from the root, or as the end of a path here. A note
 * that lives in another repository is named in words or linked in full, so no reader looks here
 * for a file they cannot open. A bare name is left alone: it is as often a file a command writes
 * (`kirana-report.md`) or a token (`breakpoint.md`).
 */
const MARKDOWN = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "*.md"],
  { cwd: repository, encoding: "utf8" }
)
  .split("\n")
  .filter(Boolean)
for (const path of DOCUMENTS) {
  const text = await readFile(path, "utf8")
  const here = relative(repository, join(path, ".."))
  for (const match of text.matchAll(
    /`((?:\.{1,2}\/)?[\w.-]+\/[\w./-]+\.md)(?:#[\w-]+)?`/g
  )) {
    const cited = match[1]!
    const beside = join(here, cited)
    if (
      !MARKDOWN.some(
        (file) =>
          file === beside ||
          file === cited ||
          file.endsWith(`/${cited.replace(/^(?:\.{1,2}\/)+/, "")}`)
      )
    )
      report(
        relativePath(path),
        lineOf(text, match.index ?? 0),
        `\`${cited}\` is in no folder of this repository: name it in words, or link it in full`
      )
  }
}

/**
 * No private id in a public document: consumer feedback (`KF-`, `UF-` or `PF-` and a number), a
 * tracker item (a sprint's code, its area and a number), or an experiment, risk or open question
 * (`E-`, `R-` or `Q-` and two digits). They resolve to nothing in this repository a reader can
 * open: say what was decided, and "after consumer feedback" where the provenance matters.
 * Decisions (`D-…`) and requirements (`KRN-…`) are public, in `spec/`.
 */
const PRIVATE_ID = /\b(?:[KUP]F-\d{3}|[RS]\d+-[A-Z]+-\d+|[EQR]-\d{2})\b/g
for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...DOCUMENTS,
]) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(PRIVATE_ID))
    report(
      relativePath(path),
      lineOf(text, match.index ?? 0),
      `${match[0]} is a private id: say what was decided, without it`
    )
}

/**
 * The Node.js floor a page states is the one every package declares in `engines` (`NODE` in
 * `scripts/pack.ts`): "Node.js ≥ 22.18", "Node.js 22.18 or later", or "`node` (22.18 or later)".
 * A page writes it as `{{fact:node-floor}}`, and the installation page must.
 */
const packer = await readFile(
  join(repository, "packages/kirana/scripts/pack.ts"),
  "utf8"
)
const floor = packer.match(/export const NODE = ">=(\d+\.\d+)\.\d+"/)?.[1]
if (!floor)
  report("packages/kirana/scripts/pack.ts", 1, "no `NODE` floor to compare")
for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...DOCUMENTS,
]) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(
    /Node(?:\.js)?\s+≥\s+(\d+\.\d+)|`node`\s+\((\d+\.\d+) or later\)|Node(?:\.js)?\s+(\d+\.\d+) or later/g
  )) {
    const stated = match[1] ?? match[2] ?? match[3]
    if (floor && stated !== floor)
      report(
        relativePath(path),
        lineOf(text, match.index ?? 0),
        `Node.js ${stated}: the packages declare ${floor} (\`NODE\` in scripts/pack.ts)`
      )
  }
}
// Where people install, the floor is said, from its fact.
for (const page of ["start/installation.md"]) {
  const text = await readFile(join(app, "content/docs", page), "utf8")
  if (!text.includes("{{fact:node-floor}}"))
    report(
      `apps/docs/content/docs/${page}`,
      1,
      "the Node.js floor is not stated: write `Node.js {{fact:node-floor}} or later`"
    )
}

/**
 * The developer-machine figures the site shows (`NOTED`) are the design note's: each is found in
 * it as written, so a figure is changed in the note and here together.
 */
const notes = await readFile(join(repository, NOTES), "utf8")
for (const [name, value] of Object.entries(NOTED))
  if (!notes.includes(value))
    report(
      "apps/docs/src/data/benchmarks.ts",
      1,
      `NOTED.${name} (${value}) is not in ${NOTES}`
    )

/** The scales preset nests colours by hue: `color.zinc[500]`, never `color.zinc500`. */
for (const path of [
  ...(await files(join(app, "content"), /\.md$/)),
  ...(await files(join(repository, "skills"), /\.md$/)),
]) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(/\bcolor\.([a-z]+)(\d{2,3})\b/g))
    report(
      relativePath(path),
      lineOf(text, match.index ?? 0),
      `\`${match[0]}\`: the preset's colours are nested by hue, \`color.${match[1]}[${match[2]}]\``
    )
}

/** Every entry point of `@kirana-style/core` is in the API reference's table. */
const apiPage = await readFile(
  join(app, "content/docs/reference/api.md"),
  "utf8"
)
const entryPoints = apiPage.slice(
  apiPage.indexOf("## Entry points"),
  apiPage.indexOf("\n## ", apiPage.indexOf("## Entry points") + 1)
)
const coreExports = Object.keys(
  (
    JSON.parse(
      await readFile(
        join(repository, "packages/kirana/npm/core/package.json"),
        "utf8"
      )
    ) as { exports: Record<string, unknown> }
  ).exports
).filter((path) => path !== "./package.json")
for (const path of coreExports) {
  const listed =
    path === "."
      ? entryPoints.includes("`@kirana-style/core`")
      : new RegExp(`\`(@kirana-style/core)?${path.slice(1)}\``).test(
          entryPoints
        )
  if (!listed)
    report(
      "apps/docs/content/docs/reference/api.md",
      lineOf(apiPage, apiPage.indexOf("## Entry points")),
      `@kirana-style/core${path.slice(1)} is an entry point the table does not list`
    )
}

/** And in the core package's README, under "Subpaths". */
const coreReadmePath = "packages/kirana/npm/core/README.md"
const coreReadme = await readFile(join(repository, coreReadmePath), "utf8")
const subpaths = coreReadme.slice(
  coreReadme.indexOf("Subpaths:"),
  coreReadme.indexOf("\n## ", coreReadme.indexOf("Subpaths:"))
)
for (const path of coreExports)
  if (
    path !== "." &&
    !new RegExp(`\`(@kirana-style/core)?${path.slice(1)}\``).test(subpaths)
  )
    report(
      coreReadmePath,
      lineOf(coreReadme, coreReadme.indexOf("Subpaths:")),
      `@kirana-style/core${path.slice(1)} is an entry point the README's subpaths do not list`
    )

/**
 * Every example in `packages/kirana/examples` is named on a page (`vite-solid2` or
 * `examples/vite-solid2`), and every example the frameworks table names exists: a new example
 * nobody can find, or a row pointing at a removed one, is caught. `registry` is the fixture
 * registry `kirana:example --registry` installs from, not an app.
 */
const examplesDir = join(repository, "packages/kirana/examples")
const examples = (await readdir(examplesDir, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && entry.name !== "registry")
  .map((entry) => entry.name)
const docsText = (
  await Promise.all(
    (await files(join(app, "content/docs"), /\.md$/)).map((path) =>
      readFile(path, "utf8")
    )
  )
).join("\n")
for (const name of examples)
  if (!new RegExp(`\`(examples/)?${name}\``).test(docsText))
    report(
      "packages/kirana/examples",
      1,
      `examples/${name} is named on no page: name it as the tested example of its guide`
    )
const overviewPath = "apps/docs/content/docs/frameworks/overview.md"
const overview = await readFile(join(repository, overviewPath), "utf8")
for (const row of overview.matchAll(/^\|.*\|\s*([^|]*)\|\s*$/gm)) {
  for (const [, name] of row[1]!.matchAll(/`([a-z0-9-]+)`/g))
    if (!examples.includes(name!))
      report(
        overviewPath,
        lineOf(overview, row.index),
        `\`${name}\` is not an example in packages/kirana/examples`
      )
}

/**
 * Every key `kirana_config` reads is on the configuration page: a top-level key has a heading of
 * its own, a nested one is named in its parent's section.
 */
const configSource = await readFile(
  join(repository, "packages/kirana/crates/kirana_config/src/lib.rs"),
  "utf8"
)
const configPage = await readFile(
  join(app, "content/docs/reference/config.md"),
  "utf8"
)
function configFields(struct: string): { name: string; type: string }[] {
  const match = new RegExp(
    `((?:#\\[[^\\n]*\\]\\n)*)pub struct ${struct} \\{([\\s\\S]*?)\\n\\}`
  ).exec(configSource)
  if (!match) return []
  const camel = match[1]!.includes("camelCase")
  return [
    ...match[2]!.matchAll(/((?:\s*#\[[^\n]*\]\n)*)\s*pub (\w+): ([^,\n]+),/g),
  ].map(([, attributes, field, type]) => ({
    name:
      /rename = "(\w+)"/.exec(attributes!)?.[1] ??
      (camel
        ? field!.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase())
        : field!),
    type: type!.replace(/^Option<(.*)>$/, "$1"),
  }))
}
const configFieldsTop = configFields("Config")
if (configFieldsTop.length < 5)
  throw new Error("check-consistency: kirana_config's Config was not found")
for (const { name, type } of configFieldsTop) {
  const heading = configPage.indexOf(`## \`${name}`)
  if (heading < 0) {
    report(
      "apps/docs/content/docs/reference/config.md",
      1,
      `\`${name}\`: a configuration key with no section`
    )
    continue
  }
  const end = configPage.indexOf("\n## ", heading + 1)
  const section = configPage.slice(heading, end < 0 ? undefined : end)
  for (const field of configFields(type))
    if (
      !configPage.includes(`\`${name}.${field.name}`) &&
      !new RegExp(`(\`${field.name}\`|\\b${field.name}\\??:)`).test(section)
    )
      report(
        "apps/docs/content/docs/reference/config.md",
        lineOf(configPage, heading),
        `\`${name}.${field.name}\`: a configuration key the page does not name`
      )
}

/**
 * An editor window's hints sit on their element's line (`<a> //: …`). The formatter moves one onto a
 * line of its own, after a `{" "}`, unless the block has `<!-- prettier-ignore -->` before it.
 */
for (const path of await files(join(app, "content"), /\.md$/)) {
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(/^```tsx editor[^\n]*\n([\s\S]*?)^```/gm)) {
    const start = lineOf(text, match.index ?? 0)
    match[1]!.split("\n").forEach((line, index) => {
      if (/^\s*(\/\/:|\{" "\}\s*$)/.test(line))
        report(
          relativePath(path),
          start + 1 + index,
          "an editor hint on a line of its own: put it back on its element's line and add <!-- prettier-ignore --> before the block"
        )
    })
  }
}

/** Every package is in one group of `/ecosystem`'s package cards, and only one. */
const packageCards = await readFile(
  join(app, "src/components/site/packages.tsx"),
  "utf8"
)
const grouped = [
  ...packageCards
    .slice(
      packageCards.indexOf("const GROUPS"),
      packageCards.indexOf("const styles")
    )
    .matchAll(/packages: \[([^\]]*)\]/g),
].flatMap((match) =>
  [...match[1]!.matchAll(/"([^"]+)"/g)].map((name) => name[1]!)
)
for (const { name } of PACKAGES) {
  const times = grouped.filter((listed) => listed === name).length
  if (times !== 1)
    report(
      "apps/docs/src/components/site/packages.tsx",
      lineOf(packageCards, packageCards.indexOf("const GROUPS")),
      times
        ? `${name} is in ${times} package groups`
        : `${name} is in no package group`
    )
}
for (const name of grouped)
  if (!PACKAGES.some((entry) => entry.name === name))
    report(
      "apps/docs/src/components/site/packages.tsx",
      lineOf(packageCards, packageCards.indexOf(`"${name}"`)),
      `${name} is in a package group but not a package`
    )

// The sites' addresses, in one place (`src/data/links.ts`), so a site that moves is one line here.
const ADDRESS = /[a-z0-9.-]+\.workers\.dev|\b(?:play|ui)\.kirana\.style\b/g
const LINKS = join(app, "src/data/links.ts")
const SELF = join(app, "scripts/check-consistency.ts")
for (const path of [
  ...(await files(join(app, "src"), /\.(ts|tsx)$/)),
  ...(await files(join(app, "scripts"), /\.ts$/)),
  ...(await files(join(app, "content"), /\.md$/)),
  ...(await files(join(repository, "packages/docs-ui/src"), /\.(ts|tsx)$/)),
]) {
  if (path === LINKS || path === SELF) continue
  const text = await readFile(path, "utf8")
  for (const match of text.matchAll(ADDRESS))
    report(
      relativePath(path),
      lineOf(text, match.index),
      `${match[0]} is a site's address: read it from src/data/links.ts`
    )
}
// Every canonical link names this address, so the Worker must answer at it.
const worker = await readFile(join(app, "cloudflare.config.ts"), "utf8")
if (!worker.includes(`domains: ["${new URL(SITE_URL).host}"]`))
  report(
    "apps/docs/cloudflare.config.ts",
    1,
    `\`domains\` does not serve ${SITE_URL}, the site's address in src/data/links.ts`
  )

// `public/_headers` lets browsers keep /assets/* for a year, which is right for what the build
// writes there (named after its content) and wrong for a file copied from `public/assets` as it is.
if (existsSync(join(app, "public/assets")))
  report(
    "apps/docs/public/_headers",
    1,
    "public/assets holds files the year-long cache of /assets/* would cover under a name that never changes: import them from src, or keep them in another folder of public"
  )

// The card a link to a page shows is drawn by hand (`scripts/share-cards.ts`), so a new post or page
// is shared with a picture that is not there until it is run.
const SHARE = join(app, "public/share")
const drawn = new Set(
  (await files(SHARE, /\.jpg$/)).map((path) =>
    relative(SHARE, path).replace(/\.jpg$/, "")
  )
)
const shared = new Set([
  ...Object.keys(SHARE_CARDS),
  ...POSTS.map((post) => post.href.slice(1)),
])
for (const name of new Set([...shared, ...drawn])) {
  if (shared.has(name) && drawn.has(name)) continue
  report(
    `apps/docs/public/share/${name}.jpg`,
    1,
    shared.has(name)
      ? `no card: run bun scripts/share-cards.ts ${name} in apps/docs`
      : "a card no page or post has"
  )
}

// A static file's headers come from `_headers`, the Worker's own answers' from its middleware.
const headers = await readFile(join(app, "public/_headers"), "utf8")
const everywhere = /^\/\*\n((?: {2}.+\n)+)/m.exec(headers)?.[1] ?? ""
const answered = Object.entries(RESPONSE_HEADERS)
  .map(([name, value]) => `  ${name}: ${value}\n`)
  .join("")
if (everywhere !== answered)
  report(
    "apps/docs/public/_headers",
    lineOf(headers, headers.indexOf("\n/*\n") + 1),
    "the headers of every path differ from RESPONSE_HEADERS in src/lib/response-headers.ts"
  )

/**
 * A package's peer range admits the version an example installs with it: the example's own range
 * for that peer shares a version with the peer range of every Kirana package it installs, siblings
 * pulled in by `dependencies` included (Meteor's Rspack 1 reaches `@kirana-style/webpack` through
 * `@kirana-style/rspack`). The examples install without a lockfile, so their range is what they get.
 */
type Manifest = Record<string, Record<string, string> | undefined> & {
  name: string
}
const npmFolder = join(repository, "packages/kirana/npm")
const manifests = new Map<
  string,
  { manifest: Manifest; text: string; file: string }
>()
for (const name of await readdir(npmFolder)) {
  const file = join(npmFolder, name, "package.json")
  const text = await readFile(file, "utf8")
  const manifest = JSON.parse(text) as Manifest
  manifests.set(manifest.name, { manifest, text, file })
}
/** Each alternative's lowest version (`^1.7.0 || >=2.5` → 1.7.0, 2.5.0); `0.0.0` for one with none. */
const floors = (range: string) =>
  range.split("||").map((alternative) => {
    const lowest = alternative.match(
      /(?:^|\s)(?:\^|~|>=|=)?v?(\d+(?:\.\d+){0,2})(-[\w.]+)?(?=\s|$)/
    )
    if (!lowest) return "0.0.0"
    const parts = lowest[1]!.split(".")
    while (parts.length < 3) parts.push("0")
    return parts.join(".") + (lowest[2] ?? "")
  })
/** Bun's semver: the script runs on Bun, which the site's types (a browser's) do not declare. */
const { semver } = (
  globalThis as unknown as {
    Bun: { semver: { satisfies: (version: string, range: string) => boolean } }
  }
).Bun
/** Two ranges of inclusive intervals share a version when the higher floor of some pair is in both. */
const overlap = (a: string, b: string) =>
  [...floors(a), ...floors(b), "0.0.0"].some(
    (version) => semver.satisfies(version, a) && semver.satisfies(version, b)
  )
const examplesFolder = join(repository, "packages/kirana/examples")
for (const entry of await readdir(examplesFolder, { withFileTypes: true })) {
  // The fixture registry (`examples/registry`) is not an app and has no manifest.
  const source = entry.isDirectory()
    ? await readFile(
        join(examplesFolder, entry.name, "package.json"),
        "utf8"
      ).catch(() => undefined)
    : undefined
  if (!source) continue
  const example = JSON.parse(source) as Manifest
  const installs = { ...example.dependencies, ...example.devDependencies }
  const kirana = Object.keys(installs).filter((name) => manifests.has(name))
  // Siblings a package depends on join the list as it is walked, and are walked in turn.
  for (const name of kirana) {
    const { manifest, text, file } = manifests.get(name)!
    for (const sibling of Object.keys(manifest.dependencies ?? {}))
      if (manifests.has(sibling) && !kirana.includes(sibling))
        kirana.push(sibling)
    for (const [peer, range] of Object.entries(
      manifest.peerDependencies ?? {}
    )) {
      const wanted = installs[peer]
      if (!wanted || range.startsWith("workspace:") || overlap(range, wanted))
        continue
      report(
        relativePath(file),
        lineOf(text, text.indexOf(`"${peer}": "${range}"`)),
        `${manifest.name} peers ${peer} ${range}, which admits no version of the ${wanted} examples/${entry.name} installs`
      )
    }
  }
}

// The search dialog's foot says the arrows move through the hits and Enter opens one. Those keys go
// through the command's own input part: a plain `<input>` inside `<Command>` types and no more.
for (const path of await files(
  join(repository, "packages/docs-ui/src"),
  /\.tsx$/
)) {
  const text = await readFile(path, "utf8")
  const plain = text.search(/<input\b/)
  if (plain >= 0 && /<Command\b/.test(text))
    report(
      relativePath(path),
      lineOf(text, plain),
      "a plain <input> inside <Command>: the arrow keys and Enter go through the command's own input part"
    )
}

if (problems.length) {
  console.error(problems.join("\n"))
  console.error(
    `\n${problems.length} inconsistencies; see apps/docs/CONSISTENCY.md`
  )
  process.exit(1)
}
console.log(
  `consistency: ${COUNTS.diagnostics} diagnostics, ${COUNTS.lintRules} lint rules, ${COUNTS.packages} packages, ${COMMANDS.length} commands agree everywhere`
)
