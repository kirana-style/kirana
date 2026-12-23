/**
 * Generates `crates/kirana_css_data/src/generated.rs`, `npm/core/src/families.generated.ts` and
 * `npm/core/src/released.generated.ts` from MDN's `mdn-data` (CC0-1.0, https://github.com/mdn/data),
 * with the properties a browser has released before that data names them (D-137): their grammar
 * from the specifications as `@webref/css` extracts them (MIT, https://github.com/w3c/webref), and
 * that they are released from `@mdn/browser-compat-data` (CC0-1.0). Run with
 * `bun run gen:css-data`; CI regenerates it and fails when a committed file differs.
 *
 * The engine owns no hand-written property list: a property Kirana does not know is one that
 * neither MDN's data names nor a browser has released, which keeps `unknown-property` honest.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)
const dataDir = path.dirname(require.resolve("mdn-data/css/properties.json"))
const read = (name: string) =>
  JSON.parse(readFileSync(path.join(dataDir, name), "utf8")) as Record<
    string,
    { syntax?: string; computed?: string[] | string; status?: string }
  >

const properties = read("properties.json")
const syntaxes = read("syntaxes.json")
const selectors = read("selectors.json")

type Compat = {
  status: { standard_track: boolean; deprecated: boolean }
  support: Record<string, Support | Support[] | undefined>
}
type Support = {
  version_added: string | boolean | null
  version_removed?: string | boolean
  flags?: unknown[]
  prefix?: string
  alternative_name?: string
  partial_implementation?: boolean
}
const compat = require("@mdn/browser-compat-data") as {
  __meta: { version: string }
  browsers: Record<string, { releases: Record<string, { status: string }> }>
  css: { properties: Record<string, { __compat?: Compat }> }
}
const webref = JSON.parse(
  readFileSync(require.resolve("@webref/css/css.json"), "utf8")
) as Record<
  "properties" | "types",
  { name: string; syntax?: string; longhands?: string[] }[]
>
const webrefVersion = (
  JSON.parse(
    readFileSync(
      path.join(
        path.dirname(require.resolve("@webref/css/css.json")),
        "package.json"
      ),
      "utf8"
    )
  ) as { version: string }
).version

/**
 * Whether a stable version of Chrome, Firefox or Safari has the property under its own name, for
 * everyone: not behind a flag or a prefix, not in part, and not removed since. A version that is
 * still a beta or only planned is not a release.
 */
const ENGINES = ["chrome", "firefox", "safari"]
function isReleased({ status, support }: Compat): boolean {
  if (!status.standard_track || status.deprecated) return false
  return ENGINES.some((browser) => {
    // The first statement is the current one; the others are what the browser had before.
    const now = [support[browser]].flat()[0]
    if (!now || typeof now.version_added !== "string") return false
    const release = compat.browsers[browser]!.releases[now.version_added]
    return (
      ["current", "retired", "esr"].includes(release?.status ?? "") &&
      !now.flags &&
      !now.prefix &&
      !now.alternative_name &&
      !now.version_removed &&
      !now.partial_implementation
    )
  })
}

/**
 * The properties a browser has released that `mdn-data` does not name yet (D-137), sorted. One needs
 * a grammar in a specification as well, which is what tells a property from the other things the
 * browser data files under `css.properties` (its `custom-property` is `--*`).
 */
const specified = new Map(
  webref.properties.map((property) => [property.name, property])
)
const released = Object.entries(compat.css.properties)
  .filter(
    ([name, entry]) =>
      !properties[name] &&
      specified.get(name)?.syntax &&
      entry.__compat &&
      isReleased(entry.__compat)
  )
  .map(([name]) => name)
  .sort()
// A released property joins MDN's with its specification's grammar and longhands, and brings the
// named syntaxes its grammar reads that MDN's data lacks. MDN's own entry of a name always stands.
const specifiedTypes = new Map(webref.types.map((type) => [type.name, type]))
function adopt(syntax: string) {
  for (const match of syntax.matchAll(/<([a-z-]+)(?:\s*\[[^\]]*\])?>/g)) {
    const name = match[1]!
    const type = specifiedTypes.get(name)
    if (syntaxes[name] || !type?.syntax) continue
    syntaxes[name] = { syntax: type.syntax }
    adopt(type.syntax)
  }
}
for (const name of released) {
  const { syntax, longhands } = specified.get(name)!
  properties[name] = {
    syntax,
    status: "standard",
    ...(longhands?.length ? { computed: longhands } : {}),
  }
  adopt(syntax!)
}

const names = Object.keys(properties).sort()

/**
 * Box shorthand families (D-045): a single component sets every longhand to itself, so one
 * shorthand atom stands for them. Four-longhand families come first, then two-longhand ones, each
 * shorthand directly followed by its longhands, so a longhand's code is its shorthand's code plus
 * its position and the private runtime needs no table. The most used families come first and get
 * one-character codes.
 */
const families4 = [
  "padding",
  "margin",
  "border-radius",
  "border-width",
  "border-color",
  "border-style",
  "inset",
  "scroll-margin",
  "scroll-padding",
]
const families2 = [
  "gap",
  "overflow",
  "padding-inline",
  "padding-block",
  "margin-inline",
  "margin-block",
  "inset-inline",
  "inset-block",
  "place-items",
  "place-content",
  "place-self",
  "overscroll-behavior",
  "border-inline-width",
  "border-inline-color",
  "border-inline-style",
  "border-block-width",
  "border-block-color",
  "border-block-style",
  "scroll-margin-inline",
  "scroll-margin-block",
  "scroll-padding-inline",
  "scroll-padding-block",
]
const members = (family: string, size: number) => {
  const computed = properties[family]!.computed
  if (!Array.isArray(computed) || computed.length !== size)
    throw new Error(`${family}: expected ${size} longhands`)
  return [family, ...computed]
}
const familyBlock = [
  ...families4.flatMap((family) => members(family, 4)),
  ...families2.flatMap((family) => members(family, 2)),
]
// The released properties come last, so a property MDN names keeps its code, and with it every
// class name, when one is released.
const ordered = [
  ...familyBlock,
  ...names.filter(
    (name) => !familyBlock.includes(name) && !released.includes(name)
  ),
  ...released,
]

/** Whether a property's grammar accepts a bare `<number>` or `<integer>`. */
function acceptsNumber(syntax: string, seen = new Set<string>()): boolean {
  if (/<(number|integer)(\s*\[[^\]]*\])?>/.test(syntax)) return true
  for (const match of syntax.matchAll(/<'([a-z-]+)'>|<([a-z-]+)>/g)) {
    const key = match[1] ? `'${match[1]}'` : match[2]!
    if (seen.has(key)) continue
    seen.add(key)
    const next = match[1]
      ? properties[match[1]]?.syntax
      : syntaxes[match[2]!]?.syntax
    if (next && acceptsNumber(next, seen)) return true
  }
  return false
}

const numeric = names.filter((name) =>
  acceptsNumber(properties[name]!.syntax ?? "")
)
const shorthands = names.filter((name) =>
  Array.isArray(properties[name]!.computed)
)
// Properties MDN marks obsolete: what an `obsolete-property` warning may name, with the replacement
// `kirana_css_data::obsolete` gives the ones that have one.
const obsolete = names.filter((name) => properties[name]!.status === "obsolete")
const unique = (keys: string[]) =>
  [...new Set(keys.map((key) => key.replace(/\(\)$/, "")))].sort()
const pseudoClasses = unique(
  Object.keys(selectors).filter(
    (key) => key.startsWith(":") && !key.startsWith("::")
  )
)
const pseudoElements = unique(
  Object.keys(selectors).filter((key) => key.startsWith("::"))
)

// Colour keywords, lowercase, sorted: named colours and system colours (current and deprecated).
const colourKeywords = unique(
  ["named-color", "system-color", "deprecated-system-color"].flatMap((name) =>
    syntaxes[name]!.syntax!.split("|").map((keyword: string) =>
      keyword.trim().toLowerCase()
    )
  )
)

/**
 * The keywords a property's value may be, for editor completion (KRN-DX-005): bare identifiers in
 * its grammar, following referenced types and properties. Colour keywords are left out (a colour
 * picker serves them better than 170 completions), and so are the CSS-wide keywords, which the
 * language server adds to every property.
 */
const skipTypes = new Set([
  "color",
  "named-color",
  "system-color",
  "deprecated-system-color",
  "absolute-color-base",
  "absolute-color-function",
])
function keywordsOf(syntax: string, out: Set<string>, seen: Set<string>) {
  const bare = syntax
    .replace(/<[^>]*>/g, " ")
    .replace(/[a-zA-Z-]+\(/g, " ")
    .replace(/'[^']*'/g, " ")
  // As the grammar writes them: SVG's keywords are camel case (`optimizeLegibility`, `sRGB`), and
  // CSS matches keywords in any case. A spelling met first wins, so a property's own `sRGB` is
  // offered once beside the colour space `srgb` its `<color-interpolation-method>` names.
  const lower = new Set([...out].map((word) => word.toLowerCase()))
  for (const match of bare.matchAll(
    /(?<![\w-])[a-zA-Z][a-zA-Z0-9-]*(?![\w(-])/g
  ))
    if (!lower.has(match[0].toLowerCase())) {
      lower.add(match[0].toLowerCase())
      out.add(match[0])
    }
  for (const match of syntax.matchAll(
    /<'([a-z-]+)'>|<([a-z-]+)(?:\s*\[[^\]]*\])?>/g
  )) {
    const key = match[1] ? `'${match[1]}'` : match[2]!
    if (seen.has(key) || skipTypes.has(match[2] ?? "")) continue
    seen.add(key)
    const next = match[1]
      ? properties[match[1]]?.syntax
      : syntaxes[match[2]!]?.syntax
    if (next) keywordsOf(next, out, seen)
  }
}
const keywords = names.map((name) => {
  const out = new Set<string>()
  keywordsOf(properties[name]!.syntax ?? "", out, new Set())
  return [name, [...out].sort()] as const
})

/**
 * The value grammars `kirana_css_data::grammar` checks values against (KRN-CAS-010): each
 * property's syntax and every named syntax it references, as MDN writes them.
 */
const propertySyntax = names
  .filter((name) => properties[name]!.syntax)
  .map((name) => [name, properties[name]!.syntax!] as const)
const namedSyntax = Object.keys(syntaxes)
  .sort()
  .filter((name) => syntaxes[name]!.syntax)
  .map((name) => [name, syntaxes[name]!.syntax!] as const)
/**
 * Every keyword and function name any grammar names, and every property name (`transition-property:
 * translate`, `will-change: opacity`). A value with a word outside these is newer CSS than the data,
 * or a name of the author's own, and is never rejected (P11).
 */
const grammars = [...propertySyntax, ...namedSyntax].map(([, syntax]) => syntax)
const grammarWords = grammars.flatMap((syntax) =>
  [
    ...syntax
      .replace(/<[^>]*>/g, " ")
      .replace(/'[^']*'/g, " ")
      .matchAll(/(?<![\w-])-?[a-zA-Z][a-zA-Z0-9-]*(?![\w(-])/g),
  ].map((match) => match[0].toLowerCase())
)
const knownWords = [...new Set([...grammarWords, ...names])].sort()
const knownFunctions = [
  ...new Set([
    ...grammars.flatMap((syntax) =>
      [...syntax.matchAll(/(?<![\w-])(-?[a-zA-Z][a-zA-Z0-9-]*)\(/g)].map(
        (match) => match[1]!.toLowerCase()
      )
    ),
    ...Object.keys(syntaxes)
      .filter((name) => name.endsWith("()"))
      .map((name) => name.slice(0, -2).toLowerCase()),
    // `<url>` is a base type: `url()` and `src()`, which no grammar spells out.
    "url",
    "src",
    ...Object.keys(read("functions.json")).map((name) =>
      name.replace(/\(\)$/, "").toLowerCase()
    ),
  ]),
].sort()
/**
 * The keywords a property takes that MDN's grammar of it does not name yet, or no longer does: those
 * its specification's grammar names, and those the browser data has an entry for. A word here is
 * CSS a browser may have, so it is never reported as unknown (`appearance: base-select`). The
 * browser data also files features that are no keyword under a property, told apart by their
 * description: a keyword's is absent, or the keyword itself.
 */
type Feature = { __compat?: Compat & { description?: string } }
function browserKeywords(feature: object, out: Set<string>) {
  for (const [key, value] of Object.entries(feature) as [string, Feature][]) {
    if (key === "__compat") continue
    const described = value.__compat?.description
    const keyword = described
      ? /^<code>([^<]*)<\/code>$/.exec(described)?.[1]
      : key
    if (keyword) out.add(keyword)
    for (const support of Object.values(value.__compat?.support ?? {}).flat())
      if (support?.alternative_name) out.add(support.alternative_name)
    browserKeywords(value, out)
  }
}
function specifiedKeywords(
  syntax: string,
  out: Set<string>,
  seen: Set<string>
) {
  for (const match of syntax
    .replace(/<[^>]*>/g, " ")
    .replace(/[a-zA-Z-]+\(/g, " ")
    .matchAll(/(?<![\w-])[a-zA-Z][a-zA-Z0-9-]*(?![\w(-])/g))
    out.add(match[0])
  for (const match of syntax.matchAll(/<'?([a-z-]+)'?(?:\s*\[[^\]]*\])?>/g)) {
    if (seen.has(match[0])) continue
    seen.add(match[0])
    const next = match[0].startsWith("<'")
      ? specified.get(match[1]!)?.syntax
      : specifiedTypes.get(match[1]!)?.syntax
    if (next) specifiedKeywords(next, out, seen)
  }
}
const newerKeywords = propertySyntax
  .filter(([name]) => !name.startsWith("-"))
  .map(([name]) => {
    const out = new Set<string>()
    specifiedKeywords(specified.get(name)?.syntax ?? "", out, new Set())
    browserKeywords(compat.css.properties[name] ?? {}, out)
    const newer = [...out]
      .map((word) => word.toLowerCase())
      .filter((word) => /^[a-z][a-z0-9-]*$/.test(word))
      .filter(
        (word) => !knownWords.includes(word) && !knownFunctions.includes(word)
      )
    return [name, unique(newer)] as const
  })
  .filter(([, words]) => words.length > 0)
const pairs = (items: readonly (readonly [string, string])[]) =>
  items
    .map(
      ([name, syntax]) =>
        `    (${JSON.stringify(name)}, ${JSON.stringify(syntax)}),`
    )
    .join("\n")

const list = (items: string[]) =>
  items.map((item) => `    ${JSON.stringify(item)},`).join("\n")

const out = `// @generated by scripts/gen-css-data.ts from mdn-data ${
  JSON.parse(readFileSync(path.join(dataDir, "..", "package.json"), "utf8"))
    .version
} (CC0-1.0), @webref/css ${webrefVersion} (MIT) and @mdn/browser-compat-data ${compat.__meta.version} (CC0-1.0). Do not edit.

/// Every CSS property MDN documents, then those a browser has released that it does not yet
/// ([\`RELEASED\`]). The index is the property code in class names: the box shorthand families first
/// (see [\`FAMILY_4_END\`]), then every other property MDN documents, sorted, then the released ones,
/// sorted.
pub static PROPERTIES: &[&str] = &[
${list(ordered)}
];

/// The properties a browser has released that MDN's data does not name yet (D-137), sorted: their
/// grammar is their specification's.
pub static RELEASED: &[&str] = &[
${list(released)}
];

/// Every property with its index in [\`PROPERTIES\`], sorted by name.
pub static PROPERTY_INDEX: &[(&str, u16)] = &[
${names.map((name) => `    (${JSON.stringify(name)}, ${ordered.indexOf(name)}),`).join("\n")}
];

/// Indices below this are four-longhand families: a shorthand at every multiple of 5, its longhands after it.
pub const FAMILY_4_END: usize = ${families4.length * 5};
/// Indices from [\`FAMILY_4_END\`] below this are two-longhand families, in blocks of 3.
pub const FAMILY_2_END: usize = ${families4.length * 5 + families2.length * 3};

/// Properties whose grammar accepts a bare number (so a JavaScript number is not a unitless length).
pub static NUMERIC: &[&str] = &[
${list(numeric)}
];

/// Properties MDN documents as shorthands.
pub static SHORTHANDS: &[&str] = &[
${list(shorthands)}
];

/// Properties MDN marks obsolete.
pub static OBSOLETE: &[&str] = &[
${list(obsolete)}
];

/// Pseudo-classes, without \`()\`.
pub static PSEUDO_CLASSES: &[&str] = &[
${list(pseudoClasses)}
];

/// Pseudo-elements, without \`()\`.
pub static PSEUDO_ELEMENTS: &[&str] = &[
${list(pseudoElements)}
];

/// Keyword values each property's grammar names, sorted by property, for editor completion (colours
/// and CSS-wide keywords left out).
pub static KEYWORDS: &[(&str, &[&str])] = &[
${keywords.map(([name, words]) => `    (${JSON.stringify(name)}, &[${words.map((word) => JSON.stringify(word)).join(", ")}]),`).join("\n")}
];

/// Each property's value grammar, sorted by property.
pub static PROPERTY_SYNTAX: &[(&str, &str)] = &[
${pairs(propertySyntax)}
];

/// Every named syntax (\`<length-percentage>\`, \`<rgb()>\`), sorted by name.
pub static SYNTAXES: &[(&str, &str)] = &[
${pairs(namedSyntax)}
];

/// Every keyword a grammar names, lowercase, sorted.
pub static KNOWN_WORDS: &[&str] = &[
${list(knownWords)}
];

/// Keywords a property's specification or the browser data has for it that no grammar here names,
/// lowercase, sorted by property.
pub static NEWER_KEYWORDS: &[(&str, &[&str])] = &[
${newerKeywords.map(([name, words]) => `    (${JSON.stringify(name)}, &[${words.map((word) => JSON.stringify(word)).join(", ")}]),`).join("\n")}
];

/// Every function a grammar names or MDN documents, lowercase, without \`()\`, sorted.
pub static KNOWN_FUNCTIONS: &[&str] = &[
${list(knownFunctions)}
];

/// Colour keywords, lowercase: named colours and system colours (\`red\`, \`canvastext\`).
pub static COLOUR_KEYWORDS: &[&str] = &[
${list(colourKeywords)}
];
`

writeFileSync(
  path.join(import.meta.dirname, "../crates/kirana_css_data/src/generated.rs"),
  out
)
writeFileSync(
  path.join(import.meta.dirname, "../npm/core/src/families.generated.ts"),
  `// @generated by scripts/gen-css-data.ts. Do not edit.
// Property codes below FOUR are four-longhand box families (a shorthand at every multiple of 5, its
// longhands after it); codes from FOUR below TWO are two-longhand families in blocks of 3 (D-045).
export const FOUR = ${families4.length * 5}
export const TWO = ${families4.length * 5 + families2.length * 3}
`
)
/** `row-rule-color` → `rowRuleColor`. */
const camel = (name: string) =>
  name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
const keywordsByName = new Map(keywords)
writeFileSync(
  path.join(import.meta.dirname, "../npm/core/src/released.generated.ts"),
  `// @generated by scripts/gen-css-data.ts. Do not edit.
/**
 * The properties a browser has released that the CSS types do not name yet (D-137), each with the
 * keywords its grammar names. A style object and a keyframe take them as they take any property.
 */
export interface ReleasedProperties {
${released
  .map((name) => {
    const words = keywordsByName.get(name)!.map((word) => JSON.stringify(word))
    const number = numeric.includes(name) ? ["number"] : []
    // `string & {}` keeps the keywords offered beside any other string; alone it is a string.
    const values = [
      ...words,
      words.length ? "(string & {})" : "string",
      ...number,
    ]
    // As the formatter lays a union out: on its line while it fits in 80 columns.
    const line = `  ${camel(name)}: ${values.join(" | ")}`
    return line.length <= 80
      ? line
      : `  ${camel(name)}:\n${values.map((value) => `    | ${value}`).join("\n")}`
  })
  .join("\n")}
}
`
)
console.log(
  `${released.length} released before MDN names them, ${names.length} properties, ${numeric.length} numeric, ${shorthands.length} shorthands, ${pseudoClasses.length} pseudo-classes, ${pseudoElements.length} pseudo-elements`
)
