// A group's derived tokens and its `when` read the group's own tokens.
import { defineTheme, defineTokens, media } from "@kirana-style/core"
import type { StyleHandle, Token } from "@kirana-style/core"

export const font = defineTokens(
  "font",
  { sans: "Inter", scale: "1" },
  (tokens) => ({
    heading: tokens.sans,
    size: { title: `calc(${tokens.scale} * 2rem)` },
  }),
  {
    variable: true,
    when: {
      '[data-heading="lora"]': { heading: "Lora", size: { title: "3rem" } },
    },
  }
)
export const read: readonly Token[] = [font.sans, font.heading, font.size.title]
export const serif: StyleHandle = defineTheme(font, { heading: "Georgia" })

const wide = media("(min-width: 48rem)")
export const theme = defineTokens(
  "theme",
  { accent: "gray", primary: { light: "blue", dark: "skyblue" } },
  {
    variable: true,
    when: (tokens) => ({
      '[data-menu-accent="bold"]': { accent: tokens.primary },
      [wide]: { accent: { light: tokens.primary, dark: "white" } },
    }),
  }
)
export const both = defineTokens(
  "both",
  { sans: "Inter" },
  (tokens) => ({ heading: tokens.sans }),
  {
    variable: true,
    when: (tokens) => ({ "[data-a]": { sans: "Lora", heading: tokens.sans } }),
  }
)
export const plain: Token = defineTokens("plain", { unit: "4px" }, () => ({
  page: "24px",
})).page

defineTokens(
  "missing",
  { sans: "Inter" },
  // @ts-expect-error a derived token reads one the values have
  (tokens) => ({ heading: tokens.serif })
)
defineTokens(
  "misspelt",
  { sans: "Inter" },
  (tokens) => ({ heading: tokens.sans }),
  // @ts-expect-error a condition names a token of the group, derived or not
  { variable: true, when: { "[data-a]": { headin: "Lora" } } }
)
defineTokens(
  "returned",
  { sans: "Inter" },
  // @ts-expect-error so does a condition a function returns
  { variable: true, when: () => ({ "[data-a]": { headin: "Lora" } }) }
)
// @ts-expect-error a derived token has a name the values do not have
defineTokens("taken", { sans: "Inter" }, () => ({ sans: "Lora" }))
