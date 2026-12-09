/**
 * Small pieces that carry a page's hue: the framed glyph (`Keycap`), the label that names a part
 * of a page (`Eyebrow`), and the strip a page ends on (`NextStep`).
 */
import { css } from "@kirana-style/core"

import { accent } from "@workspace/docs-ui/accent.ts"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { field, pane } from "@workspace/docs-ui/kit/bloom.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"

import { wayFor } from "@/components/bloom/field"

import { useScene } from "./scene-context"

export { Keycap } from "@workspace/docs-ui/bloom/keycap.tsx"

const styles = {
  eyebrow: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing["2.5"],
    fontFamily: fontFamily.mono,
    fontSize: textSize.label,
    lineHeight: textLeading.label,
    letterSpacing: textTracking.label,
    textTransform: "uppercase",
    color: theme.foreground,
  }),
  pixel: css({
    width: "0.5rem",
    height: "0.5rem",
    flexShrink: 0,
    backgroundColor: accent.base,
  }),

  // The strip a page ends on: a field in the page's colourway, and the last word on a pane.
  bandField: css({
    padding: { base: spacing[3], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    marginInline: { base: spacing[5], [breakpoint.md]: spacing[10] },
    marginBlock: { base: spacing[10], [breakpoint.md]: spacing[16] },
  }),
  band: css({
    display: "grid",
    gap: spacing[6],
    alignItems: "center",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "minmax(0, 1fr) auto",
    },
    padding: { base: spacing[6], [breakpoint.md]: spacing[10] },
    borderRadius: "1rem",
  }),
  bandCopy: css({ display: "grid", gap: spacing[3] }),
  bandTitle: css({
    fontFamily: fontFamily.heading,
    fontSize: textSize.heading,
    lineHeight: textLeading.heading,
    letterSpacing: textTracking.heading,
    fontWeight: fontWeight.medium,
    textWrap: "balance",
  }),
  bandText: css({
    maxWidth: "36rem",
    fontSize: fontSize.base,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),
  bandActions: css({ display: "flex", flexWrap: "wrap", gap: spacing[3] }),
}

/**
 * The name of a part of a page, in small mono capitals after one pixel of the page's hue. It names
 * what the heading under it is about; it is not a badge, and it never repeats the heading.
 */
export function Eyebrow({
  children,
  sx,
}: {
  children: React.ReactNode
  sx?: Sx
}) {
  return (
    <span sx={[styles.eyebrow, sx]}>
      <span sx={styles.pixel} aria-hidden="true" />
      {children}
    </span>
  )
}

/** The strip a page ends on: one line in the heading face, a sentence, and where to go next. */
export function NextStep({
  title,
  children,
  actions,
  sx,
}: {
  title: React.ReactNode
  children?: React.ReactNode
  actions?: React.ReactNode
  sx?: Sx
}) {
  const scene = useScene()
  return (
    <div sx={[field.base, wayFor(scene), styles.bandField, sx]} data-card="">
      <div sx={[pane, styles.band]}>
        <div sx={styles.bandCopy}>
          <h2 sx={styles.bandTitle}>{title}</h2>
          {children ? <p sx={styles.bandText}>{children}</p> : null}
        </div>
        {actions ? <div sx={styles.bandActions}>{actions}</div> : null}
      </div>
    </div>
  )
}
