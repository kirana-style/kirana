import { defineTokens, keyframes, media } from "@kirana-style/core"

// The headings follow `sans` wherever it is set, until a design gives them a font of their own.
export const font = defineTokens(
  "font",
  { sans: "Inter", scale: "1" },
  (tokens) => ({ heading: tokens.sans, size: { title: `calc(${tokens.scale} * 2rem)` } }),
  {
    variable: true,
    when: {
      '[data-font="lora"]': { sans: "Lora" },
      '[data-heading="mono"]': { heading: "monospace" },
      [media("(min-width: 60rem)")]: { size: { title: "3rem" } },
    },
  }
)

// Without tokens to derive, `when` reads the group too, a token written after it included.
export const theme = defineTokens(
  "theme",
  { accent: "gray", primary: { light: "blue", dark: "skyblue" }, ring: "gray" },
  {
    variable: true,
    when: (tokens) => ({
      '[data-menu-accent="bold"]': { accent: tokens.primary, ring: `color-mix(in oklab, ${tokens.accent}, transparent)` },
      '[data-theme="rose"]': { primary: { light: "crimson", dark: "pink" } },
    }),
  }
)

// A token of the group may read what is no token beside one that is.
const turn = keyframes({ to: { rotate: "1turn" } })
export const motion = defineTokens(
  "motion",
  { pace: "1s" },
  (tokens) => ({ spin: `${turn} ${tokens.pace} linear infinite` }),
  { variable: true, when: { [media("(prefers-reduced-motion: reduce)")]: { pace: "4s" } } }
)

// Tokens inlined where they are used are read by their value, and a function may read nothing.
export const space = defineTokens("space", { unit: "4px" }, (tokens) => ({ page: `calc(${tokens.unit} * 6)` }))
export const layer = defineTokens("layer", { base: 0 }, () => ({ menu: 50 }), { runtime: true })
