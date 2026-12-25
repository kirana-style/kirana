import { defineTokens, media } from "@kirana-style/core"

export const wide = media("(min-width: 48rem)")

// A design system's choices, made by attributes on `<html>`: each token's value while a condition
// holds on the root. They are declared with the tokens, in `kirana.tokens`, so a theme wins over them.
export const theme = defineTokens(
  "theme",
  {
    primary: { light: "navy", dark: "skyblue" },
    radius: "0.5rem",
    surface: { card: "white" },
    gap: { light: "1rem", dark: "2rem" },
  },
  {
    variable: true,
    when: {
      '[data-theme="blue"]': { primary: "blue", surface: { card: "aliceblue" } },
      '[data-theme="rose"]': { primary: { light: "crimson", dark: "pink" }, gap: { light: "3rem", dark: "4rem" } },
      [wide]: { radius: "1rem" },
      "@supports (color: oklch(0 0 0))": { primary: "oklch(50% 0.2 250)" },
      ':lang(ar)[data-density="compact"]': { radius: "0.25rem", gap: "0.5rem" },
    },
  }
)
