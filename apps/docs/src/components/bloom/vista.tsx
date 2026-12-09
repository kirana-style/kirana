/**
 * A vista: one window on the field for a set of figures that belong together, each a pane, or a
 * drawing on a pane, in front of it, and under the window what each one is, numbered, in the same
 * order. A page uses it where it would have set two to four windows side by side: one field a
 * screen, and the eye reads the figures as one picture.
 */
import { css } from "@kirana-style/core"

import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
} from "@workspace/docs-ui/kit/typography"
import { field } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { PillLinks } from "@/components/site/illustrated-card"
import type { CardLink } from "@/components/site/illustrated-card"

const styles = {
  root: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
  }),
  window: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.lg]: spacing[8] },
    padding: { base: spacing[5], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  two: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(2, minmax(0, 1fr))",
    },
  }),
  three: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  // A figure's place in the window: centred, and never wider than its cell.
  cell: css({
    display: "grid",
    placeItems: "center",
    minWidth: 0,
    minHeight: { base: "11rem", [breakpoint.md]: "13rem" },
    overflow: "hidden",
  }),
  captions: css({
    display: "grid",
    gap: { base: spacing[8], [breakpoint.md]: spacing[6] },
    margin: 0,
    padding: 0,
    listStyleType: "none",
  }),
  captionsTwo: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(2, minmax(0, 1fr))",
    },
  }),
  captionsThree: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  captionsFour: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(4, minmax(0, 1fr))",
    },
  }),
  caption: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[2],
    paddingInline: { [breakpoint.md]: spacing[1] },
  }),
  head: css({ display: "flex", alignItems: "baseline", gap: spacing[3] }),
  number: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  title: css({
    fontSize: "1.0625rem",
    lineHeight: "1.4",
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    textDecorationLine: "none",
  }),
  note: css({
    marginInlineStart: "auto",
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: theme.mutedForeground,
  }),
  text: css({
    margin: 0,
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
}

export type VistaItem = {
  art: React.ReactNode
  title: string
  note?: string
  text: React.ReactNode
  href?: string
  links?: readonly CardLink[]
  /** More under the text: a list, a row of chips. */
  more?: React.ReactNode
}

export function Vista({
  items,
  time = "azure",
  across,
}: {
  items: readonly VistaItem[]
  time?: Colourway
  /** Figures in a row of the window; the captions under it are a column each. */
  across?: 2 | 3
}) {
  const columns = across ?? (items.length === 3 ? 3 : 2)
  const captions =
    items.length === 4
      ? styles.captionsFour
      : items.length === 3
        ? styles.captionsThree
        : styles.captionsTwo
  return (
    <div sx={styles.root}>
      <div
        sx={[
          field.base,
          field[time],
          styles.window,
          columns === 3 ? styles.three : styles.two,
        ]}
        aria-hidden="true"
        data-card=""
        data-vista=""
      >
        {items.map((item) => (
          <div key={item.title} sx={styles.cell}>
            {item.art}
          </div>
        ))}
      </div>
      <ol sx={[styles.captions, captions]}>
        {items.map((item, index) => (
          <li key={item.title} sx={styles.caption}>
            <span sx={styles.head}>
              <span sx={styles.number}>
                {String(index + 1).padStart(2, "0")}
              </span>
              {item.href ? (
                <DocsLink href={item.href} sx={styles.title}>
                  {item.title}
                </DocsLink>
              ) : (
                <span sx={styles.title}>{item.title}</span>
              )}
              {item.note ? <span sx={styles.note}>{item.note}</span> : null}
            </span>
            <p sx={styles.text}>{item.text}</p>
            {item.more}
            {item.links ? <PillLinks links={item.links} /> : null}
          </li>
        ))}
      </ol>
    </div>
  )
}
