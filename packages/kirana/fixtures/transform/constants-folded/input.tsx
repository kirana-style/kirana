import { css } from "@kirana-style/core"

import { axes, overlay, space, when } from "./helpers"

// Gone (KF-146): constants only the folded styles read, a constant read only by another that goes,
// and the imports read only there. A bundler would keep each, since a property read or a call
// might act.
const { nova, vega } = axes.style
const PRESENCE = { base: 1, ...when(overlay.starting, 0), ...when(overlay.ending, 0) }
const BAND_PADDING = { base: space[4], [vega]: space[6] }
const slide = (away: string) => ({ base: "0", ...when(overlay.starting, away) })
const TRAVEL = "2.5rem"
const TRAVELLED = `${TRAVEL} 0`

export const popup = css({
  opacity: PRESENCE,
  padding: BAND_PADDING,
  translate: slide(TRAVELLED),
  color: { base: "black", [nova]: "navy" },
})

// Kept: read at runtime, exported, read nowhere, holding a compiled style, a `let`, or built by a
// call the compiler cannot apply (`now()`, `same()` of a value known only at runtime), though the
// style reads only a known part or none of it.
const GAP = "1rem"
export const EDGE = "1px"
const unread = { base: GAP }
const inner = css({ margin: 0 })
let changing = "red"
declare const ambient: string
const MIXED = { known: "2px", later: now() }
const same = (value: unknown) => value
const LATER = same(globalThis.innerWidth)

export const box = css([inner, css({ borderWidth: EDGE, borderColor: changing, outlineWidth: MIXED.known, zIndex: true ? 1 : LATER })])

export function Box({ wide }: { wide: boolean }) {
  return <div sx={css({ gap: GAP })} data-gap={wide ? GAP : undefined} />
}

function now() {
  return Date.now()
}
