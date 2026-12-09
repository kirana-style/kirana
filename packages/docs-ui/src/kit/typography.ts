/**
 * The site's type: its faces and their roles, and the type roles its pages are set in. The scale
 * itself (`fontSize`, `lineHeight`, `fontWeight`, `letterSpacing`, `leading`) is the design
 * system's, from `@kirana-style/preset-scales`.
 */
export {
  fontSize,
  fontWeight,
  leading,
  letterSpacing,
  lineHeight,
} from "@workspace/ui/lib/kirana/scales"

/**
 * The typefaces, by name: the variable fonts the root route loads and the system stacks. Each stack
 * ends in a generic family, so glyphs a web font lacks (emoji) still render. Why these: the brand
 * page (`/brand`, Type).
 */
export const typeface = {
  /** EB Garamond, Georg Duffner and Octavio Pardo: an old-style serif with a drawn italic. */
  ebGaramond: '"EB Garamond Variable", ui-serif, Georgia, serif',
  /** Crimson Pro, Jacques Le Bailly: the wordmark's italic. */
  crimsonPro: '"Crimson Pro Variable", ui-serif, Georgia, serif',
  /** Plus Jakarta Sans, Tokotype: the text and interface face. */
  plusJakartaSans:
    '"Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif',
  /** Geist, Vercel: the page's one neutral sans, for headlines, text and interface. */
  geist: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
  /** Oxanium, Severin Meyer: a squared, technical sans. The name beside the mark, and only it. */
  oxanium: '"Oxanium Variable", ui-sans-serif, system-ui, sans-serif',
  jetbrainsMono:
    "\"JetBrains Mono Variable\", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  systemSerif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  systemMono:
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
} as const

/**
 * What each face is for. Each role reads a custom property and falls back to its typeface, so a page
 * can try another face without a rebuild. The serif is for display only: headings from 1.5rem up and
 * the wordmark.
 */
export const fontFamily = {
  /** Body text and interface labels. */
  sans: `var(--font-sans, ${typeface.geist})`,
  /** Display lines and headings from 1.5rem up. */
  heading: `var(--font-heading, ${typeface.geist})`,
  /** The wordmark, in Crimson Pro's italic. */
  serif: `var(--font-serif, ${typeface.crimsonPro})`,
  /** Code, commands, class names and chapter labels. */
  mono: `var(--font-mono, ${typeface.jetbrainsMono})`,
  /** Measured figures: stats, prices, timings. Mono, so digits line up. */
  numeric: `var(--font-numeric, ${typeface.jetbrainsMono})`,
} as const

/**
 * The site's type roles: a size, its line height and its tracking, looked up by the same key in the
 * three maps (`textSize.title` with `textLeading.title` and `textTracking.title`). Display roles are
 * fluid between a phone and a wide screen.
 */
export const textSize = {
  /** The homepage headline. */
  display1: "clamp(2.375rem, 1.4rem + 3.4vw, 4.25rem)",
  /** A page's headline. */
  display2: "clamp(2.125rem, 1.45rem + 2.6vw, 3.5rem)",
  /** A section's title. */
  title: "clamp(1.625rem, 1.25rem + 1.5vw, 2.5rem)",
  /** A docs H2, a closing line. */
  heading: "1.5rem",
  /** A card title, a docs H3 (sans). */
  subheading: "1.0625rem",
  /** The paragraph under a headline. */
  lede: "1.0625rem",
  /** Interface text. */
  body: "1rem",
  /** Long-form reading text in the docs. */
  prose: "1rem",
  small: "0.875rem",
  caption: "0.8125rem",
  /** Chapter labels and table headers (mono, uppercase). */
  label: "0.6875rem",
  /** Labels inside figures and drawn windows. */
  micro: "0.625rem",
} as const

export const textLeading = {
  display1: "1.04",
  display2: "1.06",
  title: "1.1",
  heading: "1.2",
  subheading: "1.4",
  lede: "1.6",
  body: "1.5",
  prose: "1.75",
  small: "1.6",
  caption: "1.55",
  label: "1.45",
  micro: "1.4",
} as const

export const textTracking = {
  display1: "-0.04em",
  display2: "-0.038em",
  title: "-0.032em",
  heading: "-0.02em",
  subheading: "-0.005em",
  lede: "0em",
  body: "0em",
  prose: "0em",
  small: "0em",
  caption: "0em",
  label: "0.04em",
  micro: "0.02em",
} as const
