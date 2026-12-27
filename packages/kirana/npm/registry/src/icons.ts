/**
 * The icon placeholder, resolved at install (KRN-DX-028, KRN-DX-033): a registry's markup names each
 * icon once for every library, `<IconPlaceholder lucide="ChevronDownIcon" hugeicons="ArrowDown01Icon"
 * … />` (shadcn/ui's convention), and the project gets its own library's component in its place,
 * every other attribute kept, with the library's import for the placeholder's. On Angular the
 * placeholder is a directive on the `<svg>` (`<svg iconPlaceholder lucide="…">`) or a part's `host`
 * metadata. Where a framework has no maintained package for the library, the icon is written inline
 * from the library's data (`inline-icons.ts`), and the file keeps the library's notice.
 *
 * A placeholder whose names are known only at run time (a spread, Vue's `v-bind` object, a bound
 * name, the placeholder used as a value) stops the install, unless the item depends on the
 * placeholder's own item (`icon-placeholder`), which draws it at run time. `iconProblems` reports
 * each one, for `ui build`.
 */
import { addImport } from "@kirana-style/compiler"

import { HUGEICONS_SHORT } from "./hugeicons-short.generated.ts"
import { ICON_NOTICES } from "./inline-icons.ts"
import type { InlineIcon } from "./inline-icons.ts"
import { RegistryError } from "./read.ts"
import { ICON_LIBRARIES } from "./schema.ts"
import type { Framework, IconLibrary } from "./types.ts"

/** How a library draws an icon in one framework: its packages, its import, and the element. */
type Drawing = {
  packages: string[]
  /** The import statements for these icons. */
  imports: (icons: string[]) => string[]
  /** The element, given the icon's name and the placeholder's other attributes. */
  element: (icon: string, rest: string) => string
  /** The name the package exports for the placeholder's icon; the placeholder's own by default. */
  name?: (icon: string) => string
}

const named = (from: string) => (icons: string[]) => [
  `import { ${icons.join(", ")} } from "${from}"`,
]
const plain = (icon: string, rest: string) => `<${icon}${rest} />`

const HUGEICONS = "@hugeicons/core-free-icons"

/**
 * Hugeicons' imports: its component from `component`, and each icon from the icon's own module.
 * The package's root is one module holding every icon since 4.5.1, and a bundler keeps a module in
 * one chunk: an icon only a lazy page draws would load with every page. A short name
 * (`SearchIcon`) has no module; it is imported from the one it names (`Search01Icon`). A name
 * that does not end in `Icon` follows no such rule and stays a named import from the root.
 */
const hugeicons = (component: string) => (icons: string[]) => {
  const own = icons.filter((icon) => icon.endsWith("Icon"))
  const other = icons.filter((icon) => !icon.endsWith("Icon"))
  return [
    `import { HugeiconsIcon } from "${component}"`,
    ...own.map((icon) => {
      const base = icon.slice(0, -"Icon".length)
      const module = HUGEICONS_SHORT.has(base) ? `${base}01Icon` : icon
      return `import ${icon} from "${HUGEICONS}/${module}"`
    }),
    ...(other.length > 0 ? named(HUGEICONS)(other) : []),
  ]
}

/** Drawn inline from the library's data: no package has it for the framework. */
const INLINE = "inline"

/**
 * Phosphor's renamed icons, the old name to the new one: `@phosphor-icons/react` and
 * `@phosphor-icons/vue` export both, `phosphor-svelte` 3 only the new (read from
 * `@phosphor-icons/vue` 2.2.1's `PhPulse as PhActivity` exports).
 */
export const PHOSPHOR_RENAMED: Record<string, string> = {
  Activity: "Pulse",
  ArchiveBox: "BoxArrowDown",
  ArchiveTray: "TrayArrowDown",
  Caduceus: "Asclepius",
  CircleWavy: "Seal",
  CircleWavyCheck: "SealCheck",
  CircleWavyQuestion: "SealQuestion",
  CircleWavyWarning: "SealWarning",
  FileDotted: "FileDashed",
  FileSearch: "FileMagnifyingGlass",
  FolderDotted: "FolderDashed",
  FolderNotch: "Folder",
  FolderNotchMinus: "FolderMinus",
  FolderNotchOpen: "FolderOpen",
  FolderNotchPlus: "FolderPlus",
  FolderSimpleDotted: "FolderSimpleDashed",
  Lemniscate: "Infinity",
  TextBolder: "TextB",
}

/** A placeholder's Phosphor name without React's `Icon` suffix (`CaretDownIcon` → `CaretDown`). */
const phosphorBare = (icon: string) => icon.replace(/Icon$/, "")

/**
 * shadcn/ui's table for React, and its counterparts for the other frameworks. On Angular, Lucide's
 * package is a component on the `<svg>` itself (`<svg lucideSearch>`), the placeholder's own place,
 * and draws the icons its exports have (`checkedNames`, read with the icons); Hugeicons' and Tabler's
 * render an element of their own (`<hugeicons-icon>`, `<tabler-icon>`) that a parent's `> svg` rule
 * does not reach, and bind the icon from a field of the component's class, so they are drawn
 * inline, as Phosphor and Remix Icon are, which have no Angular package.
 */
const DRAWINGS: Record<
  Framework,
  Record<IconLibrary, Drawing | typeof INLINE>
> = {
  react: {
    lucide: {
      packages: ["lucide-react"],
      imports: named("lucide-react"),
      element: plain,
    },
    tabler: {
      packages: ["@tabler/icons-react"],
      imports: named("@tabler/icons-react"),
      element: plain,
    },
    hugeicons: {
      packages: ["@hugeicons/react", HUGEICONS],
      imports: hugeicons("@hugeicons/react"),
      element: (icon, rest) =>
        `<HugeiconsIcon icon={${icon}} strokeWidth={2}${rest} />`,
    },
    phosphor: {
      packages: ["@phosphor-icons/react"],
      imports: named("@phosphor-icons/react"),
      element: plain,
    },
    remixicon: {
      packages: ["@remixicon/react"],
      imports: named("@remixicon/react"),
      element: plain,
    },
  },
  vue: {
    lucide: {
      packages: ["@lucide/vue"],
      imports: named("@lucide/vue"),
      element: plain,
    },
    tabler: {
      packages: ["@tabler/icons-vue"],
      imports: named("@tabler/icons-vue"),
      element: plain,
    },
    hugeicons: {
      packages: ["@hugeicons/vue", HUGEICONS],
      imports: hugeicons("@hugeicons/vue"),
      element: (icon, rest) =>
        `<HugeiconsIcon :icon="${icon}" :stroke-width="2"${rest} />`,
    },
    phosphor: {
      packages: ["@phosphor-icons/vue"],
      imports: named("@phosphor-icons/vue"),
      // `@phosphor-icons/vue` names its components `Ph<Name>`.
      name: (icon) => `Ph${phosphorBare(icon)}`,
      element: plain,
    },
    remixicon: {
      packages: ["@remixicon/vue"],
      imports: named("@remixicon/vue"),
      element: plain,
    },
  },
  svelte: {
    lucide: {
      packages: ["@lucide/svelte"],
      imports: named("@lucide/svelte"),
      element: plain,
    },
    tabler: {
      packages: ["@tabler/icons-svelte"],
      imports: named("@tabler/icons-svelte"),
      element: plain,
    },
    hugeicons: {
      packages: ["@hugeicons/svelte", HUGEICONS],
      imports: hugeicons("@hugeicons/svelte"),
      element: (icon, rest) =>
        `<HugeiconsIcon icon={${icon}} strokeWidth={2}${rest} />`,
    },
    phosphor: {
      packages: ["phosphor-svelte"],
      imports: named("phosphor-svelte"),
      // `phosphor-svelte` has React's names, but not the old names of renamed icons.
      name: (icon) => {
        const renamed = PHOSPHOR_RENAMED[phosphorBare(icon)]
        return renamed === undefined ? icon : `${renamed}Icon`
      },
      element: plain,
    },
    remixicon: INLINE,
  },
  solid: {
    lucide: {
      packages: ["lucide-solid"],
      imports: named("lucide-solid"),
      element: plain,
    },
    tabler: {
      packages: ["@tabler/icons-solidjs"],
      imports: named("@tabler/icons-solidjs"),
      element: plain,
    },
    hugeicons: INLINE,
    phosphor: INLINE,
    remixicon: INLINE,
  },
  angular: {
    lucide: {
      packages: ["@lucide/angular"],
      imports: named("@lucide/angular"),
      // `SearchIcon` is `LucideSearch`, on `<svg lucideSearch>`.
      name: (icon) => `Lucide${icon.replace(/Icon$/, "")}`,
      element: (name, rest) =>
        `<svg lucide${name.slice("Lucide".length)}${rest}></svg>`,
    },
    tabler: INLINE,
    hugeicons: INLINE,
    phosphor: INLINE,
    remixicon: INLINE,
  },
}

/**
 * Solid 2's drawings, where its packages are not Solid 1's: Lucide's own package for Solid
 * 2, and Tabler's icons inline, since its Solid package has Solid 1 as its peer.
 */
const SOLID_2: Record<IconLibrary, Drawing | typeof INLINE> = {
  ...DRAWINGS.solid,
  lucide: {
    packages: ["@lucide/solid"],
    imports: named("@lucide/solid"),
    element: plain,
  },
  tabler: INLINE,
}

/** How `library` draws in `framework`, on Solid 2 when `solid2` says the project is. */
const drawingOf = (
  framework: Framework,
  library: IconLibrary,
  solid2: boolean
): Drawing | typeof INLINE =>
  solid2 && framework === "solid"
    ? SOLID_2[library]
    : DRAWINGS[framework][library]

/**
 * The packages `library`'s icons come from in `framework`: none where every icon is written inline.
 * `solid2`: the project is on Solid 2 (`onSolid2`), whose packages differ.
 */
export function iconPackages(
  framework: Framework,
  library: IconLibrary,
  solid2 = false
): readonly string[] {
  const drawing = drawingOf(framework, library, solid2)
  return drawing === INLINE ? [] : drawing.packages
}

/** Every package an icon library's icons come from, whatever the framework. */
export const ICON_PACKAGES: ReadonlySet<string> = new Set(
  [...Object.values(DRAWINGS), SOLID_2].flatMap((libraries) =>
    Object.values(libraries).flatMap((drawing) =>
      drawing === INLINE ? [] : drawing.packages
    )
  )
)

/** The registry item that is the placeholder itself, as shadcn/ui names it. */
export const PLACEHOLDER_ITEM = "icon-placeholder"

/**
 * Whether an item's registry dependencies name the placeholder's own item (`icon-placeholder`, in
 * any registry): the item keeps a placeholder named at run time for it to draw.
 */
export const keepsPlaceholder = (dependencies: readonly string[] = []) =>
  dependencies.some(
    (dependency) =>
      dependency
        .replace(/\.json$/, "")
        .split("/")
        .at(-1) === PLACEHOLDER_ITEM
  )

/** The 1-based line `at` is on. */
const lineOf = (text: string, at: number) =>
  text.slice(0, at).split("\n").length

/** A placeholder's problem, at its line: `line N: …`, which `where` places in a file. */
const problemAt = (text: string, at: number, message: string) =>
  new RegistryError(`line ${lineOf(text, at)}: ${message}`)

/** `make()`'s result, or its `line N: …` problem placed in the file `where` names (`where:N: …`). */
function placed<T>(where: string, make: () => T): T {
  try {
    return make()
  } catch (error) {
    throw new RegistryError(
      `${where}:${(error as Error).message.replace(/^line /, "")}`
    )
  }
}

/** The spans of a file's import statements, single- or multi-line, and their text. */
function importSpans(text: string): [number, number, string][] {
  return [
    ...text.matchAll(/^[ \t]*import\b[^;"'`]*?["'][^"'\n]+["'];?\n?/gm),
  ].map((found) => [found.index, found.index + found[0].length, found[0]])
}

/**
 * Whether an import statement is the placeholder's own: its module names it (`icon-placeholder`,
 * `IconPlaceholder.vue`), or it imports nothing but `IconPlaceholder`.
 */
export function isPlaceholderImport(statement: string): boolean {
  const from = /\bfrom\s*["']([^"']+)["']/.exec(statement)
  if (from === null) return false
  return (
    /icon-placeholder|IconPlaceholder/.test(from[1]!) ||
    /^\s*import\s*(?:\{\s*IconPlaceholder\s*(?:,\s*)?\}|IconPlaceholder)\s*from\b/.test(
      statement
    )
  )
}

/** The text without its imports of the placeholder (`isPlaceholderImport`), whatever the item calls it. */
function withoutPlaceholderImports(text: string): string {
  let kept = ""
  let from = 0
  for (const [start, end, statement] of importSpans(text)) {
    if (!isPlaceholderImport(statement)) continue
    kept += text.slice(from, start)
    from = end
  }
  return kept + text.slice(from)
}

/** The index of the quote closing the string opened at `at`, past escapes; -1 when it is not closed. */
function closingQuote(text: string, at: number): number {
  const quote = text[at]!
  for (let index = at + 1; index < text.length; index++) {
    if (text[index] === "\\") index++
    else if (text[index] === quote) return index
  }
  return -1
}

/**
 * An entry of an object literal: its key, unquoted, and its span; `from` is where the comments
 * before it start, `value` where its value does.
 */
type Entry = {
  key: string
  from: number
  start: number
  end: number
  value: number
}

/**
 * The entries of the object literal opened at `open` (its `{`), past strings, comments and nested
 * brackets, and the index of its `}`.
 */
function objectEntries(
  text: string,
  open: number
): { entries: Entry[]; close: number } {
  const entries: Entry[] = []
  let depth = 0
  let from = -1
  let start = -1
  let colon = -1
  let last = -1
  const finish = () => {
    if (start >= 0)
      entries.push({
        key: text
          .slice(start, colon < 0 ? last : colon)
          .trim()
          .replace(/^(["'])(.*)\1$/, "$2"),
        from: from < 0 ? start : from,
        start,
        end: last,
        value: colon < 0 ? last : colon + 1,
      })
    from = -1
    start = -1
    colon = -1
  }
  for (let at = open + 1; at < text.length; at++) {
    const char = text[at]!
    if (char === "/" && (text[at + 1] === "/" || text[at + 1] === "*")) {
      if (start < 0 && from < 0) from = at
      at =
        text[at + 1] === "/"
          ? text.indexOf("\n", at)
          : text.indexOf("*/", at + 2) + 1
      if (at <= 0) break
      continue
    }
    if (/\s/.test(char)) continue
    if (depth === 0 && (char === "}" || char === ",")) {
      finish()
      if (char === "}") return { entries, close: at }
      continue
    }
    if (start < 0) start = at
    if (char === '"' || char === "'" || char === "`") {
      at = closingQuote(text, at)
      if (at < 0) break
    } else if (char === "{" || char === "[" || char === "(") depth++
    else if (char === "}" || char === "]" || char === ")") depth--
    else if (depth === 0 && char === ":" && colon < 0) colon = at
    last = at + 1
  }
  throw problemAt(text, open, "an object is not closed with }")
}

/** An entry's value as written. */
const valueOf = (text: string, entry: Entry) =>
  text.slice(entry.value, entry.end).trim()
/** A string literal's text; `undefined` for anything else. */
const stringOf = (value: string) => /^(["'`])([^"'`]*)\1$/.exec(value)?.[2]

/**
 * Whether `at` is on a comment's line (`//`, a block comment's `*`, `<!--`): a placeholder written
 * in documentation, which stays as written.
 */
function inComment(text: string, at: number): boolean {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at)
  return /^\s*(\/\/|\/?\*|<!--)/.test(line)
}

/** An Angular `@Component({…})` or `@Directive({…})`: where it is, and its object's entries. */
type Decorator = {
  at: number
  kind: "Component" | "Directive"
  open: number
  close: number
  entries: Entry[]
}

/** Each Angular decorator of the file, in order. */
function decoratorsOf(text: string): Decorator[] {
  const found: Decorator[] = []
  for (const match of text.matchAll(/@(Component|Directive)\s*\(\s*\{/g)) {
    if (inComment(text, match.index)) continue
    const open = match.index + match[0].length - 1
    const { entries, close } = objectEntries(text, open)
    found.push({
      at: match.index,
      kind: match[1] as Decorator["kind"],
      open,
      close,
      entries,
    })
  }
  return found
}

/**
 * The end of the element opened at `start` (`<IconPlaceholder`): the index after its `/>`, past
 * strings and braces, so an attribute's `>` (an arrow) does not end it.
 */
function endOf(text: string, start: number): number {
  let depth = 0
  for (let at = start; at < text.length; at++) {
    const char = text[at]!
    if (char === '"' || char === "'" || char === "`") {
      at = text.indexOf(char, at + 1)
      if (at < 0) break
    } else if (char === "{") depth++
    else if (char === "}") depth--
    else if (depth === 0 && char === "/" && text[at + 1] === ">") return at + 2
  }
  throw problemAt(text, start, "an <IconPlaceholder> is not closed with />")
}

const LIBRARIES = ICON_LIBRARIES.join("|")
const isLibrary = (name: string): name is IconLibrary =>
  (ICON_LIBRARIES as readonly string[]).includes(name)

/** The library attributes a placeholder names (`lucide="X"`), and what is left of it, bound names too. */
function split(attributes: string): {
  icons: Partial<Record<IconLibrary, string>>
  rest: string
} {
  const icons: Partial<Record<IconLibrary, string>> = {}
  const rest = attributes
    .replace(
      new RegExp(`\\s+(${LIBRARIES})="([^"]*)"`, "g"),
      (_, library: IconLibrary, icon: string) => {
        icons[library] = icon
        return ""
      }
    )
    .replace(new RegExp(`\\s+\\[(?:${LIBRARIES})\\]="[^"]*"`, "g"), "")
  return { icons, rest: rest.trimEnd() }
}

/** A component placeholder's spread (`{...icon}`) or Vue's `v-bind="icon"` object. */
const SPREAD = /\{\s*\.\.\.|(?:^|\s)v-bind\s*=/

/** Whether a placeholder binds `library`'s name: `:lucide="…"`, `lucide={…}`, Angular's `[lucide]="…"`. */
const binds = (attributes: string, library: IconLibrary) =>
  new RegExp(
    `(?:^|\\s)(?:(?::|v-bind:)${library}\\s*=|${library}\\s*=\\s*\\{|\\[${library}\\]=)`
  ).test(attributes)

/**
 * Whether a placeholder that lacks `library`'s name gives it at run time: it binds that name, or
 * names no library itself and has a spread, a `v-bind` object or a bound name. A spread beside
 * written names passes other props.
 */
const atRunTimeFor = (
  attributes: string,
  icons: Partial<Record<IconLibrary, string>>,
  library: IconLibrary
) =>
  binds(attributes, library) ||
  (Object.keys(icons).length === 0 &&
    (SPREAD.test(attributes) ||
      ICON_LIBRARIES.some((other) => binds(attributes, other))))

const KEEP = `or list ${PLACEHOLDER_ITEM} in the item's registryDependencies to keep the placeholder`
const atRunTime = (tag: string) =>
  `${tag} names its icons at run time: write each library's name on it, ${KEEP}`
const VALUE = `uses IconPlaceholder as a value, which names its icons at run time: write each icon as an <IconPlaceholder> naming every library, ${KEEP}`
const HOST = "host: { iconPlaceholder }"

/** An inline icon's `<svg>`: its own attributes but those the placeholder sets, then the placeholder's. */
function inlineSvg(icon: InlineIcon, rest: string): string {
  const own = icon.attributes
    .filter(([name]) => !new RegExp(`(^|\\s)\\[?${name}\\]?=`).test(rest))
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("")
  const hidden = NAMED.test(rest) ? "" : ' aria-hidden="true"'
  return `<svg${own}${hidden}${rest}>${icon.inner}</svg>`
}

/**
 * Attributes that give an icon a name or say it is not decorative, written plain, bound
 * (`:title`, `v-bind:`, `[attr.aria-label]`) or as a JSX expression: an inlined `<svg>` without
 * one is hidden from assistive technology, as a library's own component is.
 */
const NAMED_ATTRIBUTES = [
  "aria-label",
  "aria-labelledby",
  "aria-hidden",
  "title",
  "role",
]
const NAMED = new RegExp(
  `(^|\\s)(?::|v-bind:|\\[(?:attr\\.)?)?(?:${NAMED_ATTRIBUTES.join("|")})\\]?(?=[\\s=/>]|$)`
)

/** The opening `<svg …>` at `start`: its attributes and the index after its `>`, past quoted values. */
function openingTag(
  text: string,
  start: number
): { attributes: string; end: number } {
  for (let at = start + "<svg".length; at < text.length; at++) {
    const char = text[at]!
    if (char === '"' || char === "'") {
      at = text.indexOf(char, at + 1)
      if (at < 0) break
    } else if (char === ">")
      return { attributes: text.slice(start + "<svg".length, at), end: at + 1 }
  }
  throw problemAt(text, start, "an <svg> is not closed with >")
}

const PLACEHOLDER_DIRECTIVE = /(^|\s)iconPlaceholder(?=[\s=>]|$)/
/** The tag's text without the directive and the whitespace before it (a scan, not a pattern). */
function withoutDirective(text: string): string {
  // Called on a tag `angularPlaceholders` found by the directive.
  const found = PLACEHOLDER_DIRECTIVE.exec(text)!
  const at = found.index + found[1]!.length
  return text.slice(0, at).trimEnd() + text.slice(at + "iconPlaceholder".length)
}

/** An Angular `<svg iconPlaceholder …></svg>`: its span (`end` -1 when it holds content) and attributes. */
type AngularPlaceholder = {
  start: number
  end: number
  attributes: string
}

/** Each Angular `<svg iconPlaceholder …></svg>`, in order. */
function angularPlaceholders(text: string): AngularPlaceholder[] {
  const found: AngularPlaceholder[] = []
  for (
    let start = text.indexOf("<svg");
    start >= 0;
    start = text.indexOf("<svg", start + 1)
  ) {
    if (inComment(text, start)) continue
    const { attributes, end } = openingTag(text, start)
    if (!PLACEHOLDER_DIRECTIVE.test(attributes)) continue
    // `</svg >` and `</svg\n>` close it too, as a formatter writes an `<svg>` its parent hugs.
    const closing = /^\s*<\/svg\s*>/.exec(text.slice(end))
    found.push({
      start,
      end: closing ? end + closing[0].length : -1,
      attributes,
    })
  }
  return found
}

/** Each `<IconPlaceholder … />`: its span and attributes. */
function componentPlaceholders(
  text: string
): { start: number; end: number; attributes: string }[] {
  const found: { start: number; end: number; attributes: string }[] = []
  for (let start = text.indexOf("<IconPlaceholder"); start >= 0;) {
    if (inComment(text, start)) {
      start = text.indexOf("<IconPlaceholder", start + 1)
      continue
    }
    const end = endOf(text, start)
    found.push({
      start,
      end,
      attributes: text.slice(start + "<IconPlaceholder".length, end - 2),
    })
    start = text.indexOf("<IconPlaceholder", end)
  }
  return found
}

/** An Angular part drawn on its host: its decorator, its `host` entry and that object's entries. */
type HostPlaceholder = {
  decorator: Decorator
  host: Entry
  entries: Entry[]
  open: number
  close: number
  icons: Partial<Record<IconLibrary, string>>
  /** Its `template` or `templateUrl`, which it cannot have. */
  template?: Entry
}

/**
 * Each Angular part drawn on its host: a decorator whose `host` names the placeholder (`host: {
 * iconPlaceholder: "", lucide: "Loader2Icon", … }`), with the names it writes.
 */
function hostPlaceholders(text: string): HostPlaceholder[] {
  const found: HostPlaceholder[] = []
  for (const decorator of decoratorsOf(text)) {
    const host = decorator.entries.find((entry) => entry.key === "host")
    if (host === undefined || !valueOf(text, host).startsWith("{")) continue
    const open = text.indexOf("{", host.value)
    const { entries, close } = objectEntries(text, open)
    if (!entries.some((entry) => entry.key === "iconPlaceholder")) continue
    const icons: Partial<Record<IconLibrary, string>> = {}
    for (const entry of entries) {
      const icon = stringOf(valueOf(text, entry))
      if (isLibrary(entry.key) && icon) icons[entry.key] = icon
    }
    const template = decorator.entries.find(
      (entry) => entry.key === "template" || entry.key === "templateUrl"
    )
    found.push({
      decorator,
      host,
      entries,
      open,
      close,
      icons,
      ...(template ? { template } : {}),
    })
  }
  return found
}

/** Where a file that imports `IconPlaceholder` uses it as a value (`h(IconPlaceholder, …)`). */
function valueUses(text: string): number[] {
  const imports = importSpans(text)
  if (!imports.some(([, , statement]) => /\bIconPlaceholder\b/.test(statement)))
    return []
  const uses: number[] = []
  for (const { index: at } of text.matchAll(/\bIconPlaceholder\b/g)) {
    const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at)
    if (
      inComment(text, at) ||
      imports.some(([start, end]) => start <= at && at < end) ||
      // A tag, a re-export, a declaration, or an Angular component's `imports`.
      /<\/?$/.test(line) ||
      /^\s*export\s*\{/.test(line) ||
      /\b(?:class|function|const|let|var)\s+$/.test(line) ||
      /\bimports\s*:\s*\[[^\]]*$/.test(text.slice(0, at))
    )
      continue
    uses.push(at)
  }
  return uses
}

/** A placeholder's problem, at its line: what `iconProblems` gives. */
type IconProblem = { line: number; message: string }

/**
 * Every placeholder in a file the installer cannot resolve for some library, at its line: a name
 * missing for a library, names given at run time (unless `keeps`: the item keeps the placeholder),
 * an Angular placeholder holding content, a part drawn on its host that has a template of its own.
 * Every framework's forms are read: a file has only its own.
 */
export function iconProblems(content: string, keeps = false): IconProblem[] {
  const problems: IconProblem[] = []
  const add = (at: number, message: string) =>
    problems.push({ line: lineOf(content, at), message })
  const lacking = (icons: Partial<Record<IconLibrary, string>>) =>
    ICON_LIBRARIES.filter((library) => icons[library] === undefined).join(", ")
  /** Each form's scan, or the `line N: …` problem it stopped on. */
  const scan = (read: () => void) => {
    try {
      read()
    } catch (error) {
      const [, line, message] = /^line (\d+): (.*)$/s.exec(
        (error as Error).message
      )!
      problems.push({ line: Number(line), message: message! })
    }
  }
  /** A placeholder's names: those it gives at run time, then those it lacks. */
  const names = (tag: string, at: number, attributes: string) => {
    const { icons } = split(attributes)
    const missing = ICON_LIBRARIES.filter((library) => !icons[library])
    const late = missing.filter((library) =>
      atRunTimeFor(attributes, icons, library)
    )
    if (late.length > 0 && !keeps) add(at, atRunTime(tag))
    const absent = missing.filter((library) => !late.includes(library))
    if (absent.length > 0)
      add(at, `${tag} names no icon for ${absent.join(", ")}`)
  }
  if (!keeps) for (const at of valueUses(content)) add(at, VALUE)
  scan(() => {
    for (const found of componentPlaceholders(content))
      names("an <IconPlaceholder>", found.start, found.attributes)
  })
  scan(() => {
    for (const found of angularPlaceholders(content)) {
      names("an <svg iconPlaceholder>", found.start, found.attributes)
      if (found.end < 0)
        add(found.start, "an <svg iconPlaceholder> holds content")
    }
  })
  scan(() => {
    for (const found of hostPlaceholders(content)) {
      const missing = lacking(found.icons)
      if (missing !== "")
        add(found.host.start, `${HOST} names no icon for ${missing}`)
      if (found.template)
        add(
          found.template.start,
          `a part drawn on its host (${HOST}) has a template of its own: the icon is its template`
        )
    }
  })
  return problems.sort((a, b) => a.line - b.line)
}

/** An Angular placeholder of the library: the icon it names, its component, and how it is drawn. */
type AngularIcon = {
  found: AngularPlaceholder
  icon: string
  /** The decorator it is in (`decoratorsOf`), or -1. */
  owner: number
  /** The package that draws it, or none: it is drawn inline. */
  byPackage?: Drawing
}

/**
 * The Angular placeholders of `library` a file draws: by the package where the library has one and
 * `packaged` says it has the icon, in a component's template (whose `imports` it joins); else inline.
 */
function angularIcons(
  content: string,
  library: IconLibrary,
  packaged: (icon: string) => boolean
): AngularIcon[] {
  const drawing = DRAWINGS.angular[library]
  const decorators = decoratorsOf(content)
  return angularPlaceholders(content).flatMap((found) => {
    const icon = split(found.attributes).icons[library]
    if (icon === undefined) return []
    const owner = decorators.findIndex(
      (decorator) =>
        decorator.open < found.start && found.start < decorator.close
    )
    return [
      {
        found,
        icon,
        owner,
        ...(drawing !== INLINE && owner >= 0 && packaged(icon)
          ? { byPackage: drawing }
          : {}),
      },
    ]
  })
}

/**
 * The icons of `library` a file asks a package for whose exports are checked as the icons are read
 * (`@lucide/angular`): `inlineNames` draws each one the package lacks inline.
 */
export function checkedNames(
  content: string,
  framework: Framework | undefined,
  library: IconLibrary
): string[] {
  if (framework !== "angular") return []
  return [
    ...new Set(
      angularIcons(content, library, () => true).flatMap(
        ({ icon, byPackage }) => (byPackage ? [icon] : [])
      )
    ),
  ]
}

/**
 * The icons of `library` a file draws inline in `framework`: those its data must be read for.
 * `solid2`: the project is on Solid 2 (`onSolid2`), whose packages differ. `packaged`: the names of
 * `checkedNames` the package has; every other one is drawn inline, as a part drawn on its host is.
 */
export function inlineNames(
  content: string,
  framework: Framework | undefined,
  library: IconLibrary,
  solid2 = false,
  packaged: ReadonlySet<string> = new Set()
): string[] {
  if (framework === undefined) return []
  if (framework === "angular")
    return [
      ...new Set([
        ...angularIcons(content, library, (icon) => packaged.has(icon)).flatMap(
          ({ icon, byPackage }) => (byPackage ? [] : [icon])
        ),
        ...hostPlaceholders(content).flatMap(({ icons }) =>
          icons[library] === undefined ? [] : [icons[library]]
        ),
      ]),
    ]
  if (drawingOf(framework, library, solid2) !== INLINE) return []
  return [
    ...new Set(
      componentPlaceholders(content).flatMap(({ attributes }) => {
        const icon = split(attributes).icons[library]
        return icon === undefined ? [] : [icon]
      })
    ),
  ]
}

/** The notice an inlined copy of `library`'s icons keeps, as the framework's file writes a comment. */
function notice(framework: Framework, library: IconLibrary): string {
  const text = `Icons drawn from ${ICON_NOTICES[library]}.`
  return framework === "svelte" ? `<!-- ${text} -->\n` : `/* ${text} */\n`
}

/** An icon read for this file, or why it is missing (`plan` reads every one a file names). */
function inlineIcon(
  where: string,
  inline: ReadonlyMap<string, InlineIcon>,
  library: IconLibrary,
  icon: string
): InlineIcon {
  const found = inline.get(icon)
  if (found === undefined)
    throw new RegistryError(
      `${where}: the ${library} icon ${icon} was not read`
    )
  return found
}

/** A JavaScript key as written: bare when it is an identifier, quoted otherwise. */
const keyOf = (name: string) =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? name : `"${name}"`

/**
 * The decorator of a part drawn on its host, drawn inline: a `@Component` (a `@Directive` has no
 * template) whose `template` is the icon's shapes in Angular's SVG namespace (`<svg:path … />`) and
 * whose `host` carries the icon's `<svg>` attributes but those it sets already, in place of the
 * placeholder's names.
 */
function hostDrawn(
  text: string,
  found: HostPlaceholder,
  icon: InlineIcon
): string {
  const { decorator, host, entries, open, close } = found
  const sets = (name: string) =>
    entries.some((entry) =>
      [name, `[${name}]`, `[attr.${name}]`].includes(entry.key)
    )
  const attributes = [
    ...icon.attributes,
    // Hidden from assistive technology unless the part names the icon.
    ...(NAMED_ATTRIBUTES.some(sets) ? [] : [["aria-hidden", "true"] as const]),
  ]
    .filter(([name]) => name !== "xmlns" && !sets(name))
    // A value as a string literal: the icon's data comes over the network, and a backslash in it
    // must not end the string early.
    .map(([name, value]) => `${keyOf(name)}: ${JSON.stringify(value)}`)
  const kept = entries.flatMap((entry) =>
    entry.key === "iconPlaceholder"
      ? attributes
      : isLibrary(entry.key)
        ? []
        : [text.slice(entry.from, entry.end)]
  )
  const lead = /^\s*/.exec(text.slice(open + 1))![0] || " "
  const tail = text.slice(entries.at(-1)!.end, close)
  const indent = /[ \t]*$/.exec(text.slice(0, host.start))![0]
  const separator = text.slice(decorator.open, host.start).includes("\n")
    ? `\n${indent}`
    : " "
  const shapes = icon.inner
    .replace(/<(\/?)([A-Za-z][\w.-]*)/g, "<$1svg:$2")
    .replace(/[`\\]|\$\{/g, (escaped) => `\\${escaped}`)
  return (
    "@Component" +
    text.slice(decorator.at + 1 + decorator.kind.length, open) +
    `{${lead}${kept.join(`,${lead}`)}${tail}},${separator}template: \`${shapes}\`` +
    text.slice(close + 1, decorator.close + 1)
  )
}

/** An `imports: [...]` array's entries with `added` in place of the placeholder, or after the rest. */
function importsWith(list: string, added: readonly string[]): string {
  const entries = list
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  const at = entries.indexOf("IconPlaceholder")
  entries.splice(at < 0 ? entries.length : at, 0, ...added)
  return entries.join(", ")
}

/**
 * An Angular file's placeholders drawn with `library`: an `<svg iconPlaceholder>` by the library's
 * package where it has one (Lucide's) and the icon was not read inline, else inline; a part
 * drawn on its host inline, made a `@Component` with the icon as its template. The directive's import
 * and its `imports` entry are dropped once no placeholder is left for it.
 */
function resolveAngular(
  where: string,
  content: string,
  library: IconLibrary,
  inline: ReadonlyMap<string, InlineIcon>,
  keeps: boolean
): { content: string; packages: string[] } {
  const located = (at: number, message: string) =>
    new RegistryError(`${where}:${lineOf(content, at)}: ${message}`)
  const uses = valueUses(content)
  if (uses.length > 0 && !keeps) throw located(uses[0]!, VALUE)
  const icons = placed(where, () =>
    angularIcons(content, library, (icon) => !inline.has(icon))
  )
  for (const found of placed(where, () => hostPlaceholders(content))) {
    if (found.icons[library] === undefined)
      throw located(found.host.start, `${HOST} names no ${library} icon`)
    if (found.template)
      throw located(
        found.template.start,
        `a part drawn on its host (${HOST}) has a template of its own: the icon is its template`
      )
  }
  let keptPlaceholder = uses.length > 0
  let text = ""
  let from = 0
  let inlined = false
  const classes = new Map<number, Set<string>>()
  for (const found of angularPlaceholders(content)) {
    const entry = icons.find((icon) => icon.found.start === found.start)
    if (entry === undefined) {
      const written = split(found.attributes).icons
      if (!atRunTimeFor(found.attributes, written, library))
        throw located(
          found.start,
          `an <svg iconPlaceholder> names no ${library} icon`
        )
      if (!keeps)
        throw located(found.start, atRunTime("an <svg iconPlaceholder>"))
      keptPlaceholder = true
      continue
    }
    if (found.end < 0)
      throw located(found.start, "an <svg iconPlaceholder> holds content")
    // The directive, with the space before it, as `split` takes the library's names.
    const rest = withoutDirective(split(found.attributes).rest)
    let element: string
    if (entry.byPackage) {
      const name = entry.byPackage.name!(entry.icon)
      classes.set(
        entry.owner,
        (classes.get(entry.owner) ?? new Set()).add(name)
      )
      element = entry.byPackage.element(name, rest)
    } else {
      element = inlineSvg(inlineIcon(where, inline, library, entry.icon), rest)
      inlined = true
    }
    text += content.slice(from, found.start) + element
    from = found.end
  }
  text += content.slice(from)
  // Each part drawn on its host, from the last, so the earlier ones' places hold.
  const hosts = hostPlaceholders(text)
  let converted = false
  for (const found of hosts.reverse()) {
    text =
      text.slice(0, found.decorator.at) +
      hostDrawn(
        text,
        found,
        inlineIcon(where, inline, library, found.icons[library]!)
      ) +
      text.slice(found.decorator.close + 1)
    converted ||= found.decorator.kind === "Directive"
    inlined = true
  }
  if (from === 0 && hosts.length === 0) return { content, packages: [] }
  // The package's components, each in its component's `imports`, from the last.
  const decorators = decoratorsOf(text)
  for (const owner of [...classes.keys()].sort((a, b) => b - a)) {
    const decorator = decorators[owner]!
    const added = [...classes.get(owner)!].sort()
    const imports = decorator.entries.find((entry) => entry.key === "imports")
    text =
      imports === undefined
        ? text.slice(0, decorator.open + 1) +
          `${/^\s*/.exec(text.slice(decorator.open + 1))![0] || " "}imports: [${added.join(", ")}],` +
          text.slice(decorator.open + 1)
        : text.slice(0, imports.value) +
          ` [${importsWith(valueOf(text, imports).slice(1, -1), added)}]` +
          text.slice(imports.end)
  }
  if (!keptPlaceholder)
    text = text
      // The directive's import, and the statement when it named nothing else.
      .replace(
        /^import\s*\{([^}]*)\}\s*from\s*(["'][^"']+["'])\n/gm,
        (statement, names: string, module: string) => {
          const kept = names
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name && name !== "IconPlaceholder")
          if (
            kept.length ===
            names.split(",").filter((name) => name.trim()).length
          )
            return statement
          return kept.length === 0
            ? ""
            : `import { ${kept.join(", ")} } from ${module}\n`
        }
      )
      // Its entry in a component's `imports`.
      .replace(/\bimports:\s*\[([^[\]]*)\]/g, (_, entries: string) => {
        const kept = entries
          .split(",")
          .map((entry) => entry.trim())
          .filter((entry) => entry && entry !== "IconPlaceholder")
        return `imports: [${kept.join(", ")}]`
      })
  if (converted) text = asComponent(text)
  const drawing = DRAWINGS.angular[library]
  const used = [
    ...new Set([...classes.values()].flatMap((names) => [...names])),
  ]
  if (drawing !== INLINE && used.length > 0)
    for (const statement of drawing.imports(used.sort()))
      text = addImport(text, statement)
  return {
    content: (inlined ? notice("angular", library) : "") + text,
    packages: drawing !== INLINE && used.length > 0 ? drawing.packages : [],
  }
}

/** A file whose `@Directive` became a `@Component`: `Component` imported, `Directive` once unused. */
function asComponent(text: string): string {
  const imported = addImport(text, `import { Component } from "@angular/core"`)
  const imports = importSpans(imported)
  const used = [...imported.matchAll(/\bDirective\b/g)].some(
    ({ index }) =>
      !imports.some(([start, end]) => start <= index && index < end)
  )
  if (used) return imported
  return imported.replace(
    /^import\s*\{([^}]*)\}\s*from\s*(["']@angular\/core["'])/m,
    (_, names: string, module: string) =>
      `import { ${names
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name && name !== "Directive")
        .join(", ")} } from ${module}`
  )
}

/**
 * A file's placeholders drawn with `library` in `framework`, and the packages that needs; the file
 * as it is when it uses none. Stops when a placeholder names no icon for the library, or names its
 * icons at run time and the item does not keep the placeholder (`keeps`: it depends on
 * `icon-placeholder`), or the framework is not known. An icon drawn inline comes from
 * `inline`, which `plan` reads. `solid2`: the project is on Solid 2 (`onSolid2`), whose packages
 * differ.
 */
export function resolveIcons(
  where: string,
  content: string,
  framework: Framework | undefined,
  library: IconLibrary,
  inline: ReadonlyMap<string, InlineIcon> = new Map(),
  solid2 = false,
  keeps = false
): { content: string; packages: string[] } {
  if (framework === "angular")
    return /iconPlaceholder|IconPlaceholder/.test(content)
      ? resolveAngular(where, content, library, inline, keeps)
      : { content, packages: [] }
  const uses = valueUses(content)
  if (uses.length > 0 && !keeps)
    throw new RegistryError(`${where}:${lineOf(content, uses[0]!)}: ${VALUE}`)
  if (!content.includes("<IconPlaceholder")) return { content, packages: [] }
  if (framework === undefined)
    throw new RegistryError(
      `${where} draws icons, which a file for every framework cannot resolve yet`
    )
  const drawing = drawingOf(framework, library, solid2)
  const used = new Set<string>()
  let kept = uses.length > 0
  let text = ""
  let from = 0
  for (const found of placed(where, () => componentPlaceholders(content))) {
    const { icons, rest } = split(found.attributes)
    const icon = icons[library]
    if (icon === undefined) {
      const line = lineOf(content, found.start)
      if (!atRunTimeFor(found.attributes, icons, library))
        throw new RegistryError(
          `${where}:${line}: an <IconPlaceholder> names no ${library} icon`
        )
      if (!keeps)
        throw new RegistryError(
          `${where}:${line}: ${atRunTime("an <IconPlaceholder>")}`
        )
      kept = true
      continue
    }
    if (drawing === INLINE) {
      used.add(icon)
      text +=
        content.slice(from, found.start) +
        inlineSvg(inlineIcon(where, inline, library, icon), rest)
    } else {
      // The name the package exports, in the import and the element.
      const name = drawing.name?.(icon) ?? icon
      used.add(name)
      text += content.slice(from, found.start) + drawing.element(name, rest)
    }
    from = found.end
  }
  text += content.slice(from)
  if (used.size === 0) return { content, packages: [] }
  if (!kept) text = withoutPlaceholderImports(text)
  if (drawing === INLINE)
    return { content: notice(framework, library) + text, packages: [] }
  const statements = drawing.imports([...used].sort())
  // A Vue or Svelte part's imports live in its <script>.
  const script = /<script\b[^>]*>\n?/i.exec(text)
  if (script) {
    const at = script.index + script[0].length
    const close = text.indexOf("</script>", at)
    let body = text.slice(at, close)
    for (const statement of statements) body = addImport(body, statement)
    text = text.slice(0, at) + body + text.slice(close)
  } else for (const statement of statements) text = addImport(text, statement)
  return { content: text, packages: drawing.packages }
}
