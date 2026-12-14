import { css } from "@kirana-style/core"
import * as core from "@kirana-style/core"
import * as palette from "./palette"
import { accent, brand, ink, muted, unread, quiet, shade, type accent as Accent } from "./palette"
import type { ink as Ink } from "./palette"

// Read by no style first: held back, then reported once a style reads it.
export const raw = accent
console.log(quiet)

// Two stars bring `accent` with different values, so the barrel exports neither: reported where it
// is imported, and at each read of the namespace.
export const named = css({ color: accent, borderColor: ink })
export const members = css({
  color: palette.accent,
  backgroundColor: palette["accent"],
  outlineColor: palette?.accent,
})

// One binding both ways, equal values, or a type in one module and a value in the other: one value.
export const settled = css({ color: brand, caretColor: muted, accentColor: shade, columnRuleColor: palette.brand })

// No module exports these: undefined, and nothing makes them ambiguous.
export const missing = css({ color: palette.nothing, backgroundColor: core.nothing })

export type Names = Accent | Ink
