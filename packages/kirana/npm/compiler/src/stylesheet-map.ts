/**
 * The stylesheet's source map in a host's output (KRN-OUT-012): where an adapter fills the
 * placeholder rule in a stylesheet the host wrote, the stylesheet's own map is spliced into the
 * host's map of that file, so both stay true; and the comment that links a map, as each host's
 * source map setting asks for one. A host that writes no map asks for none of this.
 */
import { PLACEHOLDER_RULE } from "./host.ts"

/** A source map (version 3) as its JSON holds it. */
export type RawSourceMap = {
  version: number
  file?: string | undefined
  sourceRoot?: string | undefined
  sources: string[]
  sourcesContent?: (string | null)[] | undefined
  names: string[]
  mappings: string
}

/** One line of a map's segments, each `[column, source, line, column, name]` with absolute values, the last four optional. */
type Line = number[][]

const DIGITS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

/** A map's `mappings`, line by line, with absolute values. */
export function decodeMappings(mappings: string): Line[] {
  const state = [0, 0, 0, 0, 0]
  return mappings.split(";").map((text) => {
    state[0] = 0
    const line: Line = []
    for (const segment of text.split(",")) {
      if (segment === "") continue
      const fields: number[] = []
      let [value, shift] = [0, 0]
      for (const character of segment) {
        const digit = DIGITS.indexOf(character)
        value += (digit & 31) << shift
        shift += 5
        if (digit < 32) {
          const at = fields.length
          state[at]! += value & 1 ? -(value >>> 1) : value >>> 1
          fields.push(state[at]!)
          ;[value, shift] = [0, 0]
        }
      }
      line.push(fields)
    }
    return line
  })
}

/** Lines of absolute segments as a map's `mappings`. */
export function encodeMappings(lines: readonly Line[]): string {
  const state = [0, 0, 0, 0, 0]
  return lines
    .map((line) => {
      state[0] = 0
      return line
        .map((segment) =>
          segment
            .map((field, at) => {
              let value = field - state[at]!
              state[at] = field
              value = value < 0 ? (-value << 1) | 1 : value << 1
              let text = ""
              do {
                const digit = value & 31
                value >>>= 5
                text += DIGITS[value > 0 ? digit | 32 : digit]
              } while (value > 0)
              return text
            })
            .join("")
        )
        .join(",")
    })
    .join(";")
}

/** Where `offset` of `text` is: its line and its column in UTF-16 code units, both from 0. */
function positionOf(text: string, offset: number): [number, number] {
  const before = text.slice(0, offset)
  const line = before.split("\n").length - 1
  return [line, offset - before.lastIndexOf("\n") - 1]
}

/**
 * `source`, a stylesheet a host wrote, with `css` in place of its placeholder rule, and the source
 * map of the result: `map` (`css`'s own, `Driver.sourceMap`) where the stylesheet now stands, and
 * `around`, the host's map of `source`, everywhere else, what follows the placeholder moved with
 * the text. Without `around`, only the stylesheet maps. `css`'s sources follow the host's, whose
 * folder `map` must name them from. `undefined` when `source` holds no placeholder.
 */
export function fillStylesheetMap(
  source: string,
  css: string,
  map: RawSourceMap,
  around?: RawSourceMap
): { text: string; map: RawSourceMap } | undefined {
  const found = PLACEHOLDER_RULE.exec(source)
  if (found === null) return undefined
  const start = found.index
  const end = start + found[0].length
  const [startLine, startColumn] = positionOf(source, start)
  const [endLine, endColumn] = positionOf(source, end)
  const host = decodeMappings(around?.mappings ?? "")
  const own = decodeMappings(map.mappings)
  const sources = around?.sources ?? []
  const names = around?.names ?? []
  const moved = (segment: number[], column: number) => {
    const [, from, line, at, name] = segment
    if (from === undefined) return [column]
    const out = [column, from + sources.length, line!, at!]
    if (name !== undefined) out.push(name + names.length)
    return out
  }
  const lines = css.split("\n")
  const out: Line[] = Array.from(
    { length: startLine },
    (_, line) => host[line] ?? []
  )
  lines.forEach((text, index) => {
    const shift = index === 0 ? startColumn : 0
    const line: Line =
      index === 0
        ? (host[startLine] ?? []).filter(([column]) => column! < startColumn)
        : []
    // Nothing before the stylesheet runs into it when the stylesheet starts with an unmapped run.
    if (index === 0 && own[0]?.[0]?.[0] !== 0) line.push([startColumn])
    for (const segment of own[index] ?? [])
      line.push(moved(segment, segment[0]! + shift))
    if (index === lines.length - 1) {
      // What follows the placeholder on its line, moved to where the stylesheet ends; an unmapped
      // segment there unless the host maps that place itself.
      const ends = shift + text.length
      const after = (host[endLine] ?? [])
        .filter(([column]) => column! >= endColumn)
        .map(([column, ...rest]) => [column! - endColumn + ends, ...rest])
      if (after[0]?.[0] !== ends) line.push([ends])
      line.push(...after)
    }
    out.push(line)
  })
  out.push(...host.slice(endLine + 1))
  const contents = (count: number, given?: (string | null)[]) =>
    given ?? Array.from({ length: count }, () => null)
  return {
    text: source.slice(0, start) + css + source.slice(end),
    map: {
      ...around,
      version: 3,
      file: around?.file ?? map.file,
      sources: [...sources, ...map.sources],
      sourcesContent: [
        ...contents(sources.length, around?.sourcesContent),
        ...contents(map.sources.length, map.sourcesContent),
      ],
      names: [...names, ...map.names],
      mappings: encodeMappings(out),
    },
  }
}

/** A map as a `data:` URL, for a comment that carries it inline. */
export function inlineMapUrl(map: RawSourceMap | string): string {
  const json = typeof map === "string" ? map : JSON.stringify(map)
  return `data:application/json;base64,${Buffer.from(json).toString("base64")}`
}

/** `css` ending with the comment that links it to its map at `url`, on a line of its own. */
export function linkMap(css: string, url: string): string {
  return `${css}${css.endsWith("\n") ? "" : "\n"}/*# sourceMappingURL=${url} */\n`
}

/** A stylesheet's last `sourceMappingURL` comment, and the text before it. */
const LINKED = /\n?\/\*# sourceMappingURL=([^\s*]+) \*\/\s*$/

/**
 * A stylesheet's own map comment: the text without it, and the URL it names. `undefined` when the
 * stylesheet ends with none.
 */
export function readMapComment(
  css: string
): { text: string; url: string } | undefined {
  const found = LINKED.exec(css)
  return found === null
    ? undefined
    : { text: css.slice(0, found.index), url: found[1]! }
}

/** The map a `data:` URL holds, or `undefined` for a URL that names a file. */
export function readInlineMap(url: string): RawSourceMap | undefined {
  const found = /^data:application\/json;(?:charset=utf-8;)?base64,(.*)$/.exec(
    url
  )
  return found === null
    ? undefined
    : (JSON.parse(Buffer.from(found[1]!, "base64").toString()) as RawSourceMap)
}
