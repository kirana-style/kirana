/**
 * Accents: the one colour a subtree is tinted with (a page, a docs tab, a homepage door). A
 * wrapper assigns the variable token `accent.base` (`sx={accents.forest}`) and everything inside
 * reads it. Shades are mixed where they are used, with `tint()`: a default resolves on `:root`, so
 * a shade written there would ignore the wrapper. Every named hue is Bloom's blue (`tone.blue`),
 * which `scripts/check-contrast.ts` in apps/docs measures; `apps/docs/src/brand/scenes.ts` names
 * the hue each page wears. A site without hues (Kirana UI's) gives everything `neutral`.
 */
import { css, defineTokens } from "@kirana-style/core"
import type { StyleHandle } from "@kirana-style/core"

import { theme } from "./kit/theme"

export const accent = defineTokens(
  "accent",
  {
    base: theme.foreground,
    /**
     * What is drawn on the accent (a keycap's glyph). The background colour: paper on the deep
     * hues of the light scheme, night on the light hues of the dark one.
     */
    on: theme.background,
  },
  { variable: true }
)

/** `accent.base` mixed with transparency: `tint(12)` is a 12 % wash. */
export function tint(percent: number): string {
  return `color-mix(in oklab, ${accent.base} ${percent}%, transparent)`
}

export const PALETTE = {
  /** No hue: the ink itself. */
  neutral: theme.foreground,
  forest: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  tea: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  crater: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  lake: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  terracotta: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  ochre: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  dusk: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
} as const

export type AccentName = keyof typeof PALETTE

/** A fill only, never text: a live signal's dot, the light under a figure's card. */
export const SUN = {
  sun: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
} as const

/** Assigns an accent to a subtree: `<section sx={accents.terracotta}>`. */
export const accents: Record<AccentName, StyleHandle> = {
  neutral: css({
    [accent.base]: PALETTE.neutral,
    [accent.on]: theme.background,
  }),
  forest: css({ [accent.base]: PALETTE.forest, [accent.on]: theme.background }),
  tea: css({ [accent.base]: PALETTE.tea, [accent.on]: theme.background }),
  crater: css({ [accent.base]: PALETTE.crater, [accent.on]: theme.background }),
  lake: css({ [accent.base]: PALETTE.lake, [accent.on]: theme.background }),
  terracotta: css({
    [accent.base]: PALETTE.terracotta,
    [accent.on]: theme.background,
  }),
  ochre: css({ [accent.base]: PALETTE.ochre, [accent.on]: theme.background }),
  dusk: css({ [accent.base]: PALETTE.dusk, [accent.on]: theme.background }),
}
