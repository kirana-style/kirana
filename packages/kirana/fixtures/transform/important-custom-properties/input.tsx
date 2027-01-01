import { css, defineTheme, defineTokens, keyframes } from "@kirana-style/core"

// An `!important` custom property would win over the condition, the mode and the theme that set it
// after, so it is refused as on any other property. In a block it is a part of the value.
export const t = defineTokens(
  "t",
  {
    plain: "red !important",
    mode: { light: "1px", dark: "2px ! IMPORTANT" },
    whole: "red",
  },
  { variable: true, when: { "@media print": { whole: "black !important" } } }
)
export const theme = defineTheme(t, { whole: "blue !important" })
const loud = defineTokens("loud", { ink: "red !important" })
const spin = keyframes({ to: { "--turn": "1turn !important", opacity: 1 } })
export const values = css({
  "--ink": { base: "red !important", ":hover": "blue" },
  "--inlined": loud.ink,
  "--block": "{ color: red !important }",
  "--text": '"!important"',
  animationName: spin,
  color: "red !important",
})
