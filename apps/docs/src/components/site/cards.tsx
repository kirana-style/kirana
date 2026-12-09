/**
 * Cards the marketing pages share: a linked card with a keycap, a grid for
 * them, numbered steps on a rail, and a strip of measured figures.
 */
import { css } from "@kirana-style/core"

import { accent } from "@workspace/docs-ui/accent.ts"
import { field, pane } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import type { IconProps } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"

import { Keycap } from "./accents"

const styles = {
  grid: css({
    display: "grid",
    gap: spacing[4],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(var(--cols, 3), minmax(0, 1fr))",
    },
  }),
  card: css({
    display: "grid",
    gap: spacing[3],
    alignContent: "start",
    // A quiet tile; as a link it deepens a step under the pointer.
    borderRadius: "1rem",
    backgroundColor: {
      base: theme.card,
      ":is(a):hover": `color-mix(in oklab, ${theme.foreground} 6%, ${theme.card})`,
    },
    padding: spacing[6],
    textDecorationLine: "none",
    color: theme.foreground,
    transitionProperty: "background-color",
    transitionDuration: duration[200],
  }),
  title: css({
    fontSize: fontSize.lg,
    lineHeight: lineHeight.lg,
    fontWeight: fontWeight.semibold,
  }),
  text: css({
    fontSize: fontSize.sm,
    lineHeight: "1.65",
    color: theme.mutedForeground,
  }),
  meta: css({
    fontFamily: fontFamily.mono,
    fontSize: fontSize.xs,
    color: accent.base,
  }),

  steps: css({ display: "grid" }),
  step: css({
    position: "relative",
    display: "grid",
    gridTemplateColumns: "2rem minmax(0, 1fr)",
    columnGap: spacing[3],
    // Each step under a hairline.
    paddingBlock: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  stepRail: css({
    position: "absolute",
    display: "none",
  }),
  stepNumber: css({
    // A step's number, plainly: no disc and no rail between them.
    paddingBlockStart: "0.1875rem",
    color: theme.mutedForeground,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
  }),
  stepBody: css({
    display: "grid",
    gap: spacing[1],
  }),

  // Measured figures: one field, and a pane a figure on it.
  figures: css({
    display: "grid",
    gap: { base: spacing[4], [breakpoint.md]: spacing[6] },
    padding: { base: spacing[4], [breakpoint.md]: spacing[8] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(4, minmax(0, 1fr))",
    },
  }),
  figure: css({
    display: "grid",
    gap: spacing[1],
    alignContent: "start",
    minWidth: 0,
    padding: { base: spacing[4], [breakpoint.md]: spacing[5] },
    borderRadius: "0.875rem",
  }),
  // Figures are large and light, in the page's own face.
  figureValue: css({
    fontFamily: fontFamily.sans,
    fontSize: { base: "1.875rem", [breakpoint.md]: "2.5rem" },
    lineHeight: "1.1",
    whiteSpace: "nowrap",
    fontWeight: fontWeight.light,
    letterSpacing: "-0.04em",
    color: theme.foreground,
  }),
}

export function CardGrid({
  cols = 3,
  sx,
  children,
}: {
  cols?: 2 | 3 | 4
  sx?: Sx
  children: React.ReactNode
}) {
  return (
    <div
      sx={[styles.grid, sx]}
      style={{ "--cols": cols } as React.CSSProperties}
    >
      {children}
    </div>
  )
}

export function Card({
  icon,
  title,
  meta,
  href,
  sx,
  children,
}: {
  icon?: IconProps["icon"]
  title: React.ReactNode
  meta?: React.ReactNode
  href?: string
  sx?: Sx
  children?: React.ReactNode
}) {
  const body = (
    <>
      {icon ? (
        <Keycap icon={icon} of={typeof title === "string" ? title : ""} />
      ) : null}
      <span sx={styles.title}>{title}</span>
      {meta ? <span sx={styles.meta}>{meta}</span> : null}
      {children ? <span sx={styles.text}>{children}</span> : null}
    </>
  )
  return href ? (
    <DocsLink href={href} sx={[styles.card, sx]}>
      {body}
    </DocsLink>
  ) : (
    <div sx={[styles.card, sx]}>{body}</div>
  )
}

export function Steps({
  items,
  start = 1,
}: {
  items: readonly { title: React.ReactNode; text: React.ReactNode }[]
  /** The first step's number, for a list split across columns. */
  start?: number
}) {
  return (
    <ol sx={styles.steps} start={start}>
      {items.map((item, i) => (
        <li key={i} sx={styles.step}>
          {i < items.length - 1 ? (
            <span sx={styles.stepRail} aria-hidden="true" />
          ) : null}
          <span sx={styles.stepNumber}>{start + i}</span>
          <div sx={styles.stepBody}>
            <span sx={styles.title}>{item.title}</span>
            <span sx={styles.text}>{item.text}</span>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function Figures({
  items,
  way = "lagoon",
}: {
  items: readonly { value: string; label: React.ReactNode }[]
  /** The colourway of the field the figures stand on. */
  way?: Colourway
}) {
  return (
    <div sx={[field.base, field[way], styles.figures]} data-card="">
      {items.map((item, i) => (
        <div key={i} sx={[pane, styles.figure]}>
          <span sx={styles.figureValue}>{item.value}</span>
          <span sx={styles.text}>{item.label}</span>
        </div>
      ))}
    </div>
  )
}
