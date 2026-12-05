import { defineTokens } from "@kirana-style/core"

export const theme = defineTokens(
  "theme",
  { primary: "oklch(0.2 0 0)", input: "oklch(0.9 0 0)", ring: "oklch(0.7 0 0)", group: { inner: "oklch(0.5 0 0)" } },
  { variable: true },
)
// Built from `theme`: each mixes where it is declared, so a theme lower down that sets `primary`
// leaves them the page's unless it declares them again (KF-177).
export const alpha = defineTokens(
  "alpha",
  {
    primary80: `color-mix(in oklab, ${theme.primary} 80%, transparent)`,
    input30: `color-mix(in oklab, ${theme.input} 30%, transparent)`,
    inner50: `color-mix(in oklab, ${theme.group.inner} 50%, transparent)`,
    // Read by no rule: not written, so not declared again either.
    unused: `color-mix(in oklab, ${theme.primary} 10%, transparent)`,
  },
  { variable: true },
)
export const surface = defineTokens(
  "surface",
  {
    // Two steps from `theme.input`.
    control: `light-dark(transparent, ${alpha.input30})`,
    // A pair that is not a colour: written per mode, and declared again per mode.
    glow: { light: `0 0 0 1px ${theme.primary}`, dark: `0 0 0 2px ${theme.primary}` },
    // Reads no token.
    plain: "oklch(1 0 0)",
  },
  { variable: true },
)
