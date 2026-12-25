import { css, defineTheme } from "@kirana-style/core"

import { theme } from "./tokens"

export const card = css({
  color: theme.primary,
  borderRadius: theme.radius,
  backgroundColor: theme.surface.card,
  padding: theme.gap,
})

// A theme is in the layer after, so on the root too it wins over a condition's value.
export const brand = defineTheme(theme, { primary: "orange" })

export const Root = () => <div sx={[card, brand]} />
