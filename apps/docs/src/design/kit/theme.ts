/**
 * The site's colours: the design system's theme and radii, and the two translucent mixes the site
 * uses that the design system's `alpha` does not have.
 */
import { alpha as baseAlpha, theme } from "@workspace/ui/lib/kirana/tokens"

export { radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const alpha = {
  ...baseAlpha,
  border50: `color-mix(in oklab, ${theme.border} 50%, transparent)`,
  muted50: `color-mix(in oklab, ${theme.muted} 50%, transparent)`,
}
