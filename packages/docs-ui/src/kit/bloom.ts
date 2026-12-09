/**
 * Bloom: a plain white page in one neutral sans, and colour in one place only: inside cards. A
 * card is a field of several colours run into each other, with film grain over it, and each
 * subject has a colourway of its own. What the product does stands in front of a field on a
 * white pane with a rim of glass.
 *
 * This file is its material: the colours, the theme that puts them in the design system's tokens,
 * the fields and the pane.
 */
import { css, defineTheme, keyframes } from "@kirana-style/core"

import { radiusBase } from "@workspace/ui/lib/kirana/tokens"

import { theme } from "./theme"

const REDUCED = "@media (prefers-reduced-motion: reduce)"

/** Every colour is a pair: the page by day, and by night. */
export const tone = {
  paper: "light-dark(oklch(0.995 0.001 270), oklch(0.155 0.004 270))",
  /** A quiet fill for what is set apart on the page: a table, a code block, a tile. */
  mist: "light-dark(oklch(0.965 0.002 270), oklch(0.2 0.005 270))",
  ink: "light-dark(oklch(0.19 0.006 270), oklch(0.96 0.002 270))",
  quiet: "light-dark(oklch(0.47 0.006 270), oklch(0.72 0.006 270))",
  faint: "light-dark(oklch(0.68 0.006 270), oklch(0.5 0.006 270))",
  line: "light-dark(oklch(0.19 0.006 270 / 0.09), oklch(1 0 0 / 0.1))",
  /** The one colour outside a field: a link, a mark beside what is live or chosen. */
  blue: "light-dark(oklch(0.52 0.21 268), oklch(0.76 0.13 266))",
  onInk: "light-dark(oklch(0.995 0.001 270), oklch(0.155 0.004 270))",
} as const

/** The design system's tokens, in the page's colours. */
export const bloom = [
  defineTheme(theme, {
    background: tone.paper,
    foreground: tone.ink,
    card: tone.mist,
    cardForeground: tone.ink,
    popover: tone.paper,
    popoverForeground: tone.ink,
    muted: tone.mist,
    mutedForeground: tone.quiet,
    accent: tone.mist,
    accentForeground: tone.ink,
    secondary: tone.mist,
    secondaryForeground: tone.ink,
    primary: tone.ink,
    primaryForeground: tone.onInk,
    border: tone.line,
    input: tone.line,
    ring: tone.blue,
  }),
  defineTheme(radiusBase, { value: "0.75rem" }),
]

/**
 * A colourway: five soft shapes of colour, long and at an angle like a lens out of focus, over a
 * ground. Written as one string each: a style holds only what the compiler can read at build time.
 */
const mesh = (a: string, b: string, c: string, d: string, e: string) =>
  `radial-gradient(ellipse 30% 22% at 34% 34%, ${a} 0, transparent 100%), radial-gradient(ellipse 26% 34% at 68% 36%, ${b} 0, transparent 100%), radial-gradient(ellipse 40% 20% at 56% 66%, ${c} 0, transparent 100%), radial-gradient(ellipse 22% 26% at 30% 70%, ${d} 0, transparent 100%), radial-gradient(ellipse 62% 12% at 50% 50%, ${e} 0, transparent 100%)`

const EMBER = mesh(
  "oklch(0.9 0.09 70)",
  "oklch(0.68 0.21 32)",
  "oklch(0.83 0.13 55)",
  "oklch(0.7 0.12 235)",
  "oklch(0.95 0.04 80 / 0.7)"
)
const AZURE = mesh(
  "oklch(0.72 0.16 240)",
  "oklch(0.38 0.2 268)",
  "oklch(0.86 0.08 225)",
  "oklch(0.6 0.2 255)",
  "oklch(0.95 0.03 230 / 0.6)"
)
const ORCHID = mesh(
  "oklch(0.9 0.07 340)",
  "oklch(0.62 0.22 335)",
  "oklch(0.5 0.2 300)",
  "oklch(0.86 0.1 10)",
  "oklch(0.42 0.16 320 / 0.55)"
)
const IRIS = mesh(
  "oklch(0.88 0.07 300)",
  "oklch(0.64 0.16 270)",
  "oklch(0.9 0.06 215)",
  "oklch(0.92 0.06 45)",
  "oklch(0.97 0.02 280 / 0.65)"
)
const DAWN = mesh(
  "oklch(0.9 0.08 60)",
  "oklch(0.78 0.13 330)",
  "oklch(0.8 0.1 250)",
  "oklch(0.92 0.06 20)",
  "oklch(0.98 0.02 90 / 0.7)"
)
const CITRUS = mesh(
  "oklch(0.72 0.16 245)",
  "oklch(0.88 0.15 95)",
  "oklch(0.97 0.02 100)",
  "oklch(0.8 0.12 230)",
  "oklch(0.85 0.14 80 / 0.7)"
)
const LAGOON = mesh(
  "oklch(0.86 0.1 150)",
  "oklch(0.55 0.13 215)",
  "oklch(0.9 0.08 100)",
  "oklch(0.66 0.14 175)",
  "oklch(0.96 0.03 180 / 0.6)"
)
const GARNET = mesh(
  "oklch(0.7 0.2 40)",
  "oklch(0.35 0.14 350)",
  "oklch(0.8 0.13 70)",
  "oklch(0.5 0.18 300)",
  "oklch(0.86 0.1 30 / 0.5)"
)
const NIGHT = mesh(
  "oklch(0.42 0.16 285)",
  "oklch(0.3 0.1 262)",
  "oklch(0.52 0.2 320 / 0.8)",
  "oklch(0.36 0.12 240)",
  "oklch(0.7 0.14 300 / 0.35)"
)

/** A field is never still: its colours turn a little, slowly, and back. */
const turn = keyframes({
  from: { rotate: "-4deg", scale: "1" },
  to: { rotate: "6deg", scale: "1.08" },
})

/** Film grain, so the colours read as a photograph and do not band: one noise tile, in SVG. */
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 1.1 0'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E")`

const fieldBase = css({
  position: "relative",
  isolation: "isolate",
  overflow: "hidden",
  // The colours: a layer larger than the card and turned, so no shape ends at an edge.
  "::before": {
    content: "''",
    position: "absolute",
    inset: "-45%",
    zIndex: -2,
    pointerEvents: "none",
    backgroundRepeat: "no-repeat",
    animationName: { base: turn, [REDUCED]: "none" },
    animationDuration: "26s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
    // Under the pointer the field moves on at once: the hand is answered, not only the clock.
    translate: {
      base: "0 0",
      ":hover": "3% -2%",
      ":is([data-card]:hover *)": "3% -2%",
    },
    transitionProperty: "translate",
    transitionDuration: { base: "1200ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  },
  "::after": {
    content: "''",
    position: "absolute",
    inset: 0,
    zIndex: -1,
    pointerEvents: "none",
    backgroundImage: GRAIN,
    mixBlendMode: "overlay",
    opacity: 0.55,
  },
})

/** A field: `sx={[field.base, field.ember]}`. Each colourway is the same by day and by night. */
export const field = {
  base: fieldBase,
  /** Coral and peach with a corner of blue. */
  ember: css({
    backgroundColor: "oklch(0.74 0.16 45)",
    "::before": { backgroundImage: EMBER },
  }),
  /** Deep blue through cyan to fog. */
  azure: css({
    backgroundColor: "oklch(0.5 0.2 262)",
    "::before": { backgroundImage: AZURE },
  }),
  /** Pink and magenta into violet. */
  orchid: css({
    backgroundColor: "oklch(0.8 0.14 345)",
    "::before": { backgroundImage: ORCHID },
  }),
  /** Periwinkle and soft violet, with pale aqua and a touch of peach. */
  iris: css({
    backgroundColor: "oklch(0.74 0.11 276)",
    "::before": { backgroundImage: IRIS },
  }),
  /** Pale lilac, peach and sky. */
  dawn: css({
    backgroundColor: "oklch(0.88 0.06 300)",
    "::before": { backgroundImage: DAWN },
  }),
  /** Yellow against blue. */
  citrus: css({
    backgroundColor: "oklch(0.9 0.1 95)",
    "::before": { backgroundImage: CITRUS },
  }),
  /** Sea green through teal, with a pale lime. */
  lagoon: css({
    backgroundColor: "oklch(0.7 0.11 190)",
    "::before": { backgroundImage: LAGOON },
  }),
  /** Deep red with orange and a violet shadow. */
  garnet: css({
    backgroundColor: "oklch(0.45 0.16 20)",
    "::before": { backgroundImage: GARNET },
  }),
  /** Indigo and violet in the dark: behind an editor. */
  night: css({
    backgroundColor: "oklch(0.2 0.06 275)",
    "::before": { backgroundImage: NIGHT },
  }),
}

export type Colourway = Exclude<keyof typeof field, "base">

/** The colourways a name may stand for, in the order `wayOf` and `nameOf` count them. */
const NAMES = [
  "ember",
  "azure",
  "orchid",
  "iris",
  "dawn",
  "citrus",
  "lagoon",
  "garnet",
] as const satisfies readonly Colourway[]

/** The colourway's name a word stands for: the same word, the same colourway, wherever it is drawn. */
export function nameOf(name: string): Colourway {
  let sum = 0
  for (const letter of name) sum += letter.charCodeAt(0)
  return NAMES[sum % NAMES.length]!
}

/** The field a word stands for. */
export function wayOf(name: string) {
  return field[nameOf(name)]
}

/**
 * One colour that stands for a colourway where a field would be too much: a glyph in a menu, a
 * label over a list. Each is dark enough to read on the page by day, and light enough by night.
 */
export const hue = {
  ember: "light-dark(oklch(0.58 0.19 40), oklch(0.8 0.13 50))",
  azure: "light-dark(oklch(0.5 0.2 258), oklch(0.77 0.13 250))",
  orchid: "light-dark(oklch(0.54 0.22 338), oklch(0.8 0.15 338))",
  iris: "light-dark(oklch(0.5 0.18 285), oklch(0.78 0.12 285))",
  dawn: "light-dark(oklch(0.56 0.18 12), oklch(0.81 0.12 15))",
  citrus: "light-dark(oklch(0.56 0.13 80), oklch(0.85 0.14 92))",
  lagoon: "light-dark(oklch(0.5 0.11 195), oklch(0.81 0.11 185))",
  garnet: "light-dark(oklch(0.47 0.18 22), oklch(0.75 0.15 25))",
  night: "light-dark(oklch(0.42 0.16 285), oklch(0.77 0.12 290))",
} as const satisfies Record<Colourway, string>

/** A colourway's colour let down into the page's quiet grey: enough to tell a label's section, no more. */
const soft = (colour: string) =>
  `color-mix(in oklab, ${colour} 42%, ${tone.quiet})`

/**
 * A label in its colourway, quietly: `sx={inkSoft.azure}`. For words that only need to be told
 * apart from the list under them, where the full colour would lead the column.
 */
export const inkSoft = {
  ember: css({ color: soft(hue.ember) }),
  azure: css({ color: soft(hue.azure) }),
  orchid: css({ color: soft(hue.orchid) }),
  iris: css({ color: soft(hue.iris) }),
  dawn: css({ color: soft(hue.dawn) }),
  citrus: css({ color: soft(hue.citrus) }),
  lagoon: css({ color: soft(hue.lagoon) }),
  garnet: css({ color: soft(hue.garnet) }),
  night: css({ color: soft(hue.night) }),
} satisfies Record<Colourway, unknown>

/** Text and glyphs in a colourway's one colour: `sx={ink.azure}`. */
export const ink = {
  ember: css({ color: hue.ember }),
  azure: css({ color: hue.azure }),
  orchid: css({ color: hue.orchid }),
  iris: css({ color: hue.iris }),
  dawn: css({ color: hue.dawn }),
  citrus: css({ color: hue.citrus }),
  lagoon: css({ color: hue.lagoon }),
  garnet: css({ color: hue.garnet }),
  night: css({ color: hue.night }),
} satisfies Record<Colourway, unknown>

/** What a pane is made of: the page's white, with a rim of glass. A pane stands only on a field. */
export const PANE = {
  fill: "light-dark(oklch(0.995 0.001 270), oklch(0.19 0.006 270))",
  /** A second surface inside a pane: a row, a field. */
  inner: "light-dark(oklch(0.19 0.006 270 / 0.045), oklch(1 0 0 / 0.07))",
  /** A hairline inside a pane. */
  rim: tone.line,
  /** The glass round a pane, and the light on its edge. */
  glass: "oklch(1 0 0 / 0.3)",
  edge: "oklch(1 0 0 / 0.42)",
  // A neutral fall: a coloured one would be a second colour on every field but its own.
  fall: "oklch(0.2 0.02 270 / 0.32)",
} as const

/** The rim: six pixels of glass round the pane, a hairline of light on it, and one fall. */
export const RIM = `0 0 0 6px ${PANE.glass}, 0 0 0 7px ${PANE.edge}, 0 34px 56px -28px ${PANE.fall}`

/** A small piece on a field (a tile, a chip): a thinner rim, so neighbours keep their gap. */
export const TILE_RIM = `0 0 0 3px ${PANE.glass}, 0 8px 14px -8px ${PANE.fall}`

export const pane = css({
  backgroundColor: PANE.fill,
  boxShadow: RIM,
  color: tone.ink,
})
