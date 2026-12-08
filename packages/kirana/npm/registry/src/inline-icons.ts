/**
 * Icons written as inline SVG at install (KRN-DX-033), where a framework has no maintained package
 * for the project's icon library: each icon read from the library's own published data at the
 * version this release pins, over jsDelivr, and drawn as the library's package would draw it (its
 * root `<svg>`'s attributes and its shapes). A file that gets one carries the library's notice.
 */
import { DEFAULT_TIMEOUT, RegistryError } from "./read.ts"
import type { Io } from "./read.ts"
import type { IconLibrary } from "./types.ts"

/** An icon to draw inline: its root `<svg>`'s attributes, in order, and its children as markup. */
export type InlineIcon = { attributes: [string, string][]; inner: string }

const CDN = "https://cdn.jsdelivr.net/npm/"

/** Each library's data, at the version this release draws it from. */
export const ICON_DATA: Record<IconLibrary, string> = {
  lucide: "lucide-static@1.69.0",
  tabler: "@tabler/icons@3.50.0",
  hugeicons: "@hugeicons/core-free-icons@4.4.0",
  phosphor: "@phosphor-icons/core@2.1.1",
  remixicon: "remixicon@4.9.1",
}

/** The notice an inlined copy keeps, per library: its name, home, licence and copyright. */
export const ICON_NOTICES: Record<IconLibrary, string> = {
  lucide:
    "Lucide, https://lucide.dev, ISC License, Copyright (c) 2026 Lucide Icons and Contributors",
  tabler:
    "Tabler Icons, https://tabler.io/icons, MIT License, Copyright (c) 2020-2026 Paweł Kuna",
  hugeicons:
    "Hugeicons, https://hugeicons.com, MIT License, Copyright (c) 2025 Hugeicons",
  phosphor:
    "Phosphor Icons, https://phosphoricons.com, MIT License, Copyright (c) 2023 Phosphor Icons",
  remixicon:
    "Remix Icon, https://remixicon.com, Remix Icon License v1.0 (https://github.com/Remix-Design/remixicon/blob/master/License), Copyright (c) RemixIcon.com",
}

/** `RotateClockwise2` → `rotate-clockwise-2`, as the libraries name their files. */
export const kebab = (name: string) =>
  name
    .replace(/([a-z])([A-Z0-9])/g, "$1-$2")
    .replace(/([0-9])([A-Za-z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()

/** Names Phosphor's packages keep for icons Phosphor 2 renamed. */
const PHOSPHOR_ALIASES: Record<string, string> = {
  Activity: "Pulse",
  FileSearch: "FileMagnifyingGlass",
}

/** The attributes in a tag's text (`name="value"`), in order. */
function attributesOf(text: string): [string, string][] {
  return [...text.matchAll(/(?<![a-zA-Z:-])([a-zA-Z:-]+)="([^"]*)"/g)].map(
    ([, name, value]) => [name!, value!]
  )
}

/** An SVG document as an inline icon: its root's attributes but `class`, and its children. */
export function parseSvg(svg: string): InlineIcon {
  const open = /<svg\b([^>]*)>/.exec(svg)
  if (!open) throw new RegistryError("an icon's data is not an <svg>")
  const close = svg.lastIndexOf("</svg>")
  return {
    attributes: attributesOf(open[1]!).filter(([name]) => name !== "class"),
    inner: svg
      .slice(open.index + open[0].length, close)
      .split("\n")
      .map((line) => line.trim())
      .join(""),
  }
}

/**
 * A Hugeicons data module (`[["path", { d: "…", strokeWidth: "1.5", key: "0" }], …]`) as an inline
 * icon, drawn as its packages draw it with `strokeWidth={2}`.
 */
export function parseHugeicon(module: string): InlineIcon {
  const shapes = [...module.matchAll(/\[\s*"([a-z]+)",\s*\{([^{}]*)\}\s*\]/g)]
  if (shapes.length === 0)
    throw new RegistryError("an icon's data holds no shapes")
  const inner = shapes
    .map(([, tag, body]) => {
      const attributes = [...body!.matchAll(/(?<!\w)(\w+):\s*"([^"]*)"/g)]
        .filter(([, name]) => name !== "key")
        .map(([, name, value]) => {
          const attribute = kebab(name!)
          return `${attribute}="${attribute === "stroke-width" ? "2" : value}"`
        })
      return `<${tag} ${attributes.join(" ")} />`
    })
    .join("")
  return {
    attributes: [
      ["xmlns", "http://www.w3.org/2000/svg"],
      ["width", "24"],
      ["height", "24"],
      ["viewBox", "0 0 24 24"],
      ["fill", "none"],
    ],
    inner,
  }
}

/** Remix Icon's sprite's symbol for `name` (`RiCloseLine`), as an inline icon, or none. */
export function remixSymbol(
  sprite: string,
  name: string
): InlineIcon | undefined {
  const id = `ri-${kebab(name.replace(/^Ri/, ""))}`
  // Found by the id, then the tag around it: a scan, linear in the sprite.
  const at = sprite.indexOf(`id="${id}"`)
  const open = sprite.lastIndexOf("<symbol", at)
  const tagEnd = sprite.indexOf(">", at)
  const close = sprite.indexOf("</symbol>", tagEnd)
  const symbol =
    at === -1 || open === -1 || close === -1
      ? undefined
      : [
          "",
          sprite.slice(open + "<symbol".length, tagEnd),
          sprite.slice(tagEnd + 1, close),
        ]
  if (!symbol) return undefined
  const viewBox =
    attributesOf(symbol[1]!).find(
      ([attribute]) => attribute === "viewBox"
    )?.[1] ?? "0 0 24 24"
  return {
    attributes: [
      ["xmlns", "http://www.w3.org/2000/svg"],
      ["width", "24"],
      ["height", "24"],
      ["viewBox", viewBox],
      ["fill", "currentColor"],
    ],
    inner: symbol[2]!.trim(),
  }
}

/** Where a library's icon `name` is, as its package names it (`ChevronDownIcon`, `IconX`, …). */
export function dataUrl(
  library: Exclude<IconLibrary, "remixicon">,
  name: string
): string {
  const root = `${CDN}${ICON_DATA[library]}`
  switch (library) {
    case "lucide":
      return `${root}/icons/${kebab(name.replace(/Icon$/, ""))}.svg`
    case "tabler": {
      const bare = name.replace(/^Icon/, "")
      const filled = bare.endsWith("Filled")
      return `${root}/icons/${filled ? "filled" : "outline"}/${kebab(filled ? bare.slice(0, -"Filled".length) : bare)}.svg`
    }
    case "hugeicons":
      return `${root}/dist/esm/${name}.js`
    case "phosphor": {
      const bare = name.replace(/Icon$/, "")
      return `${root}/assets/regular/${kebab(PHOSPHOR_ALIASES[bare] ?? bare)}.svg`
    }
  }
}

/** A text over the network, or why it could not be read; `undefined` when it is not there (404). */
/** How many times an icon's request is made before the install fails (KF-184). */
export const ATTEMPTS = 3

/** How many icon requests run at once (KF-184): a page of icons is not 35 connections at a time. */
export const AT_ONCE = 8

/** The first wait before a failed request is made again, doubled after each (KF-184). */
const RETRY_DELAY = 500

/**
 * A request that failed, and whether making it again could answer otherwise. Not a `RegistryError`
 * subclass: this module is reached through an import cycle back to `read.ts`, where a class that
 * extends one at load time finds it undefined; `text` turns it into one. Its fields are written out:
 * Node's type stripping runs this file as it is, without parameter properties.
 */
class Failed {
  readonly message: string
  readonly retry: boolean
  constructor(message: string, retry: boolean) {
    this.message = message
    this.retry = retry
  }
}

/** What a settled promise nothing waits on is handed. */
const ignore = () => {}

/** Rejects when `signal` aborts, with its reason. */
const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    })
  )

/**
 * One request for `url`, its answer and its body within one deadline (KF-184): the body is raced
 * against it too, so a body that stops arriving fails as a request that never answers does, whatever
 * the `fetch` does with its signal once the headers are in.
 */
async function once(
  url: string,
  io: Io,
  missing?: "optional"
): Promise<string | undefined> {
  const signal = AbortSignal.timeout(io.timeout ?? DEFAULT_TIMEOUT)
  try {
    const response = await (io.fetch ?? fetch)(url, { signal })
    if (response.status === 404 && missing === "optional") return undefined
    if (!response.ok)
      throw new Failed(
        `${url}: answered ${response.status}`,
        response.status === 429 || response.status >= 500
      )
    // Whichever loses is settled later with nothing waiting on it: neither may go unhandled.
    const body = response.text()
    const deadline = aborted(signal)
    body.catch(ignore)
    deadline.catch(ignore)
    return await Promise.race([body, deadline])
  } catch (error) {
    if (error instanceof Failed) throw error
    throw new Failed(
      `${url}: could not be fetched: ${(error as Error).message}`,
      true
    )
  }
}

/**
 * The text at `url`, made again after a network error, a timeout, a 429 or a 5xx, up to `ATTEMPTS`
 * times with a growing wait (KF-184): one dropped request among a page of icons failed a whole
 * install. A 404 is an answer, never made again.
 */
async function text(url: string, io: Io): Promise<string>
async function text(
  url: string,
  io: Io,
  missing: "optional"
): Promise<string | undefined>
async function text(url: string, io: Io, missing?: "optional") {
  for (let attempt = 1; ; attempt++) {
    try {
      return await once(url, io, missing)
    } catch (error) {
      const failed = error as Failed
      if (!failed.retry) throw new RegistryError(failed.message)
      if (attempt === ATTEMPTS)
        throw new RegistryError(`${failed.message} (${ATTEMPTS} attempts)`)
      await new Promise((resolve) =>
        setTimeout(resolve, (io.retryDelay ?? RETRY_DELAY) * 2 ** (attempt - 1))
      )
    }
  }
}

/** Runs `task` on every one of `items`, at most `AT_ONCE` at a time (KF-184). */
async function atMost<T>(
  items: readonly T[],
  task: (item: T) => Promise<void>
): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) await task(items[next++]!)
  }
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, items.length) }, worker)
  )
}

/**
 * Hugeicons' other names for its icons (`SearchIcon` for `Search01Icon`), from its package's index,
 * which re-exports each icon's module under every name.
 */
export function hugeiconAliases(index: string): Map<string, string> {
  const aliases = new Map<string, string>()
  for (const [, names, module] of index.matchAll(
    /export \{([^{}]*)\} from '\.\/([A-Za-z0-9]+)\.js'/g
  ))
    for (const [, name] of names!.matchAll(/default as (\w+)/g))
      aliases.set(name!, module!)
  return aliases
}

/**
 * `@lucide/angular`, at the version whose exports a placeholder's Lucide names are checked against
 * on Angular (KF-148): an icon it has is its component, one it lacks is drawn inline.
 */
export const LUCIDE_ANGULAR = "@lucide/angular@1.83.0"

/**
 * The icons `@lucide/angular`'s declarations draw, by the name a placeholder gives without its
 * `Icon` suffix (`Search`, `Loader2`): each exported `LucideX` whose component's selector has
 * `svg[lucideX]`, aliases (`LucideLoader2`) too.
 */
export function lucideAngularIcons(declarations: string): Set<string> {
  const selected = new Set(
    [...declarations.matchAll(/svg\[lucide([A-Z0-9]\w*)\]/g)].map(
      ([, name]) => name!
    )
  )
  return new Set(
    [
      ...declarations.matchAll(
        /export declare (?:class|const) Lucide([A-Z0-9]\w*)\b/g
      ),
    ]
      .map(([, name]) => name!)
      .filter((name) => selected.has(name))
  )
}

/**
 * The names of `names` (a placeholder's Lucide names, `SearchIcon`) `@lucide/angular` has, from its
 * declarations, read once; none read when there is none to check.
 */
export async function fetchPackagedIcons(
  names: readonly string[],
  io: Io = {}
): Promise<Set<string>> {
  if (names.length === 0) return new Set()
  const has = lucideAngularIcons(
    await text(`${CDN}${LUCIDE_ANGULAR}/types/lucide-angular.d.ts`, io)
  )
  return new Set(names.filter((name) => has.has(name.replace(/Icon$/, ""))))
}

/** The icons `names` of `library`, each read from its data; one that is not there stops it. */
export async function fetchInlineIcons(
  library: IconLibrary,
  names: readonly string[],
  io: Io = {}
): Promise<Map<string, InlineIcon>> {
  const icons = new Map<string, InlineIcon>()
  if (names.length === 0) return icons
  if (library === "remixicon") {
    const sprite = await text(
      `${CDN}${ICON_DATA.remixicon}/fonts/remixicon.symbol.svg`,
      io
    )
    for (const name of names) {
      const icon = remixSymbol(sprite, name)
      if (!icon)
        throw new RegistryError(
          `Remix Icon ${ICON_DATA.remixicon} has no icon ${name}`
        )
      icons.set(name, icon)
    }
    return icons
  }
  // Hugeicons' index, read once and only for a name that is not a module of its own.
  let aliases: Promise<Map<string, string>> | undefined
  const hugeicon = async (name: string) => {
    const own = await text(dataUrl("hugeicons", name), io, "optional")
    if (own !== undefined) return own
    aliases ??= text(`${CDN}${ICON_DATA.hugeicons}/dist/esm/index.js`, io).then(
      hugeiconAliases
    )
    const module = (await aliases).get(name)
    if (module === undefined)
      throw new RegistryError(
        `Hugeicons ${ICON_DATA.hugeicons} has no icon ${name}`
      )
    return text(dataUrl("hugeicons", module), io)
  }
  await atMost(names, async (name) => {
    const data =
      library === "hugeicons"
        ? await hugeicon(name)
        : await text(dataUrl(library, name), io)
    const icon = library === "hugeicons" ? parseHugeicon(data) : parseSvg(data)
    // Phosphor's files leave the size to the page; its packages draw `1em`.
    if (library === "phosphor")
      icon.attributes.splice(1, 0, ["width", "1em"], ["height", "1em"])
    icons.set(name, icon)
  })
  return icons
}
