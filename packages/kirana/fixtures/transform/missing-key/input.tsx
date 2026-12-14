import { css, defineTokens, recipe } from "@kirana-style/core"
import * as shared from "./shared"
import { card, tone } from "./shared"

const palette: Record<string, string> = { accent: "teal", muted: "gray" }
const name = "accnet"
const space = defineTokens("space", { sm: "4px" })

// A read written as the entry's own value that finds no key: the entry is skipped, and reported at
// the read, with the nearest key when one is near.
export const reported = css({
  color: palette.accnet,
  backgroundColor: palette["mute"],
  borderColor: palette[name],
  outlineColor: (palette.border as string),
  caretColor: { base: "black", ":hover": palette.hovered },
  margin: "1px",
})
export const imported = css({ color: tone.loud, backgroundColor: shared.nope })

// An object written in this module, used by three styles: reported once, at the read.
const base = { color: palette.primary, padding: "2px" }
export const one = css(base)
export const two = css({ ...base, margin: "3px" })
export const three = recipe({ base, variants: { size: { sm: { color: palette.small } } } })

// A miss written as meant, a read behind a conditional or an optional chain, a lookup by a
// helper's parameter, a token group's miss, and a found key whose value is undefined: not reported.
const pick = (key: string) => ({ color: palette[key] })
const holes = { gap: undefined }
export const quiet = css({
  color: palette.accnet ?? undefined,
  backgroundColor: palette.muted ? palette.dark : "white",
  borderColor: palette?.missing,
  gap: holes.gap,
})
export const looked = css(pick("missing"))
export const token = css({ padding: space.md })

// A style object of another module: its read is reported there, not here.
export const remote = css(card)

// An object no style reads.
export const data = { color: palette.unread }
