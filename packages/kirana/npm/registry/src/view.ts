/**
 * `kirana-style ui view <item…>` (KRN-DX-027): what an item is and what installing it would bring,
 * read and checked as KRN-DX-026 reads it, without a file's content.
 */
import { failureLine, parseArgs } from "./command.ts"
import type { Failure, Options } from "./command.ts"
import { read, RegistryError } from "./read.ts"
import { REFERENCE_PATTERN } from "./schema.ts"
import { loadSettings } from "./settings.ts"
import type { Settings } from "./settings.ts"
import type { Item, Packages, RegistryFile } from "./types.ts"

/**
 * Where a file installs: under the alias for its type, or at its own `target`. One the item gives
 * the project as its own (`owner: "project"`) says so: it is written once.
 */
const placeOf = (file: RegistryFile) =>
  // A `file` without its target does not pass `read`.
  `${file.type === "file" ? file.target! : `${file.type}/${file.path}`}${
    file.owner === "project" ? " (the project's own once written)" : ""
  }`

const packagesOf = (packages: Packages = {}) =>
  Object.entries(packages).map(([name, range]) => `${name} ${range}`)

/** The framework and base an answer is for; one left out is every one. */
export type Scope = { framework?: string; base?: string }

/** Whether a scope takes this framework's base. */
export const fits = (scope: Scope, framework: string, base: string): boolean =>
  (scope.framework === undefined || scope.framework === framework) &&
  (scope.base === undefined || scope.base === base)

/** A scope as a line names it: `react/aria`, `react`, `base aria`. */
const scopeName = ({ framework, base }: Scope) =>
  framework === undefined
    ? `base ${base}`
    : [framework, base].filter(Boolean).join("/")

/**
 * An item as `view` prints it: a heading, then one labelled line per field it has. With a `scope`,
 * only that framework's and base's markup, and a line that says what the item has when it has none
 * of it.
 */
export function describe(
  reference: string,
  url: URL,
  item: Item,
  scope: Scope = {}
): string {
  const lines = [`${reference} ${item.version} · ${item.type}`]
  const summary = [item.title, item.description].filter(Boolean).join(": ")
  if (summary) lines.push(summary)
  lines.push(`from ${url.href}`, "")
  const rows: [string, string[]][] = [
    ["kirana", item.kirana ? [item.kirana] : []],
    ["registry", item.registryDependencies ?? []],
    ["packages", packagesOf(item.dependencies)],
    ["axes", item.axes ?? []],
    ["styles", (item.styles ?? []).map(placeOf)],
  ]
  const markup = Object.entries(item.frameworks ?? {})
  const shownBefore = rows.length
  for (const [framework, bases] of markup)
    for (const [base, entry] of Object.entries(bases)) {
      if (!fits(scope, framework, base)) continue
      // Its files, then what only it needs: packages, then items.
      const needs = [
        packagesOf(entry.dependencies),
        entry.registryDependencies ?? [],
      ].filter((list) => list.length > 0)
      rows.push([
        `${framework}/${base}`,
        [
          [
            entry.files.map(placeOf).join(", "),
            ...needs.map((list) => list.join(", ")),
          ].join(" · "),
        ],
      ])
    }
  if (markup.length > 0 && rows.length === shownBefore)
    rows.push([
      "markup",
      [
        `none for ${scopeName(scope)}: it has ${markup
          .map(
            ([framework, bases]) =>
              `${framework} ${Object.keys(bases).join(", ")}`
          )
          .join(" · ")}`,
      ],
    ])
  rows.push(["files", (item.files ?? []).map(placeOf)])
  const shown = rows.filter(([, values]) => values.length > 0)
  const width = Math.max(...shown.map(([label]) => label.length))
  for (const [label, values] of shown)
    lines.push(`  ${label.padEnd(width)}  ${values.join(", ")}`)
  return `${lines.join("\n")}\n`
}

/** An item as a reference names it, read and checked; an index is not one. Shared with `ui mcp`. */
export async function readItem(
  reference: string,
  settings: Settings,
  options: Options
): Promise<{ url: URL; item: Item }> {
  if (!REFERENCE_PATTERN.test(reference))
    throw new RegistryError(
      "is not an item: @namespace/name, or a name for @kirana's"
    )
  const found = await read(reference, settings, options)
  // `read` gives an index only for `index`, and never a lockfile.
  if (found.kind === "index")
    throw new RegistryError(
      "is an index: kirana-style ui search lists its items"
    )
  return { url: found.url, item: found.document as Item }
}

/**
 * Reads each item and prints it, or with `--json` `{ items, failures }`. Exit 1 when one cannot be
 * read, 2 without an item, with an unknown option, or with settings it cannot use.
 */
export async function runView(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options
): Promise<number> {
  const parsed = parseArgs("view", args, ["--json"])
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  if (parsed.rest.length === 0) {
    write("kirana-style ui view needs at least one item\n")
    return 2
  }
  let settings
  try {
    settings = await loadSettings(cwd, options.load)
  } catch (error) {
    write(`${(error as Error).message}\n`)
    return 2
  }
  const outcomes = await Promise.allSettled(
    parsed.rest.map((reference) => readItem(reference, settings, options))
  )
  const items: { reference: string; url: URL; item: Item }[] = []
  const failures: Failure[] = []
  outcomes.forEach((outcome, index) => {
    const reference = parsed.rest[index]!
    if (outcome.status === "fulfilled")
      items.push({ reference, ...outcome.value })
    else
      failures.push({
        document: reference,
        message: (outcome.reason as Error).message,
      })
  })
  if (parsed.flags.has("--json"))
    write(
      `${JSON.stringify({ items: items.map(({ item }) => item), failures }, null, 2)}\n`
    )
  else {
    write(
      items
        .map(({ reference, url, item }) => describe(reference, url, item))
        .join("\n")
    )
    for (const failure of failures) write(failureLine(failure))
  }
  return failures.length > 0 ? 1 : 0
}
