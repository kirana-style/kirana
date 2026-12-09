import { theme } from "./tokens"

export const baseColorEntries = {
  [theme.accent]: {
    ['[data-menu-accent="bold"]']: theme.primary,
  },
  [theme.accentForeground]: {
    ['[data-menu-accent="bold"]']: theme.primaryForeground,
  },
}
