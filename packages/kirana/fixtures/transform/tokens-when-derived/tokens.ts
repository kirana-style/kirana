import { defineTokens, media } from "@kirana-style/core"

export const wide = media("(min-width: 48rem)")

export const face = defineTokens("face", { sans: "Geist, sans-serif", serif: "Georgia, serif" }, { variable: true })
export const palette = defineTokens("palette", { primary: "navy", muted: "gray" }, { variable: true })

// A design's choices, read from other tokens: the heading's face is `sans`, and `serif` while the
// page asks for serif headings.
export const font = defineTokens(
  "font",
  { heading: face.sans },
  { variable: true, when: { '[data-heading="serif"]': { heading: face.serif } } },
)
export const ui = defineTokens(
  "ui",
  {
    ring: palette.muted,
    // A pair that is not a colour: written per mode, under a condition too.
    glow: { light: `0 0 0 1px ${palette.muted}`, dark: `0 0 0 2px ${palette.muted}` },
    // Reads no token until a condition holds.
    edge: "silver",
  },
  {
    variable: true,
    when: {
      '[data-style="bold"]': {
        ring: palette.primary,
        glow: { light: `0 0 0 3px ${palette.primary}`, dark: `0 0 0 4px ${palette.primary}` },
      },
      // A single value over a pair, and an at-rule alone.
      ":lang(ar)": { glow: `0 0 0 5px ${palette.primary}` },
      [wide]: {
        ring: "black",
        edge: palette.primary,
        glow: { light: `0 0 0 6px ${palette.primary}`, dark: `0 0 0 7px ${palette.primary}` },
      },
    },
  },
)
// Two steps from `palette`, with no condition of its own: declared again as it stands.
export const halo = defineTokens(
  "halo",
  { soft: `color-mix(in oklab, ${ui.ring} 50%, transparent)` },
  { variable: true },
)
