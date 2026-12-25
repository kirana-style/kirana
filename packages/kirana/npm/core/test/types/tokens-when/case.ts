// `when` gives the tokens of a group their values under a condition on the root element.
import { defineTokens, media } from "@kirana-style/core"

const wide = media("(min-width: 48rem)")

export const theme = defineTokens(
  "theme",
  { primary: "navy", radius: "0.5rem", surface: { card: "white" } },
  {
    variable: true,
    when: {
      '[data-theme="blue"]': {
        primary: "blue",
        surface: { card: "aliceblue" },
      },
      [wide]: { radius: "1rem", primary: { light: "navy", dark: "skyblue" } },
    },
  }
)

export const named = defineTokens(
  "named",
  { primary: "navy" },
  // @ts-expect-error a condition names tokens the group has
  { variable: true, when: { "[data-a]": { secondary: "red" } } }
)
export const grouped = defineTokens(
  "grouped",
  { surface: { card: "white" } },
  // @ts-expect-error a group takes its tokens' values, not one value
  { variable: true, when: { "[data-a]": { surface: "red" } } }
)
export const valued = defineTokens(
  "valued",
  { primary: "navy" },
  // @ts-expect-error a value is a CSS value or a light and dark pair
  { variable: true, when: { "[data-a]": { primary: true } } }
)
