/**
 * The name, set in type: both words in Oxanium, a squared sans kept for the name alone, "kirana"
 * semibold and the product's word regular, muted and a size smaller, close after it, as the domain
 * reads ("style" for kirana.style, "ui" and "play" for the other two sites). It stands beside the
 * drawn mark in each site's header and footer; kirana.style's brand page shows the lockup. The
 * setting was chosen from eight on the design system's page (`name-lab.tsx`, C).
 */
import { css } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { theme } from "@workspace/docs-ui/kit/theme"
import { fontWeight, typeface } from "@workspace/docs-ui/kit/typography"

const styles = {
  root: css({
    display: "inline-flex",
    alignItems: "baseline",
    gap: "0.18em",
    fontSize: "1.1875rem",
    lineHeight: 1,
    color: theme.foreground,
    whiteSpace: "nowrap",
  }),
  name: css({
    fontFamily: typeface.oxanium,
    fontWeight: fontWeight.semibold,
    letterSpacing: "-0.01em",
  }),
  style: css({
    fontFamily: typeface.oxanium,
    fontSize: "0.84em",
    fontWeight: fontWeight.normal,
    color: theme.mutedForeground,
  }),
}

export function Wordmark({
  product = "style",
  sx,
  styleSx,
}: {
  /** The word after "kirana": the site's own. */
  product?: "style" | "ui" | "play"
  sx?: Sx
  styleSx?: Sx
}) {
  return (
    <span sx={[styles.root, sx]}>
      {/* The space reads the two words apart; flex layout does not draw it, the gap does. */}
      <span sx={styles.name}>kirana</span>{" "}
      <span sx={[styles.style, styleSx]}>{product}</span>
    </span>
  )
}
