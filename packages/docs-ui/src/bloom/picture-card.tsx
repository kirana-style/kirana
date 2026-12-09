/**
 * A picture card: a quiet tile holding a picture and its caption. The picture is a field of
 * colour with the subject's real piece on a pane in front of it; under it, in the tile, a number,
 * a title and what it means. A row of them takes a colourway each.
 */
import { css } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { field, tone } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily } from "@workspace/docs-ui/kit/typography"

const REDUCED = "@media (prefers-reduced-motion: reduce)"

const styles = {
  card: css({
    display: "grid",
    alignContent: "start",
    gridTemplateColumns: "minmax(0, 1fr)",
    // In a row of cards the pictures share a height and the captions a line: the card takes its
    // two rows from the row it stands in.
    gridRow: "span 2",
    gridTemplateRows: "subgrid",
    rowGap: 0,
    padding: spacing[2],
    borderRadius: "1.375rem",
    backgroundColor: tone.mist,
  }),
  picture: css({
    display: "grid",
    placeItems: "center",
    minWidth: 0,
    minHeight: { base: "15rem", [breakpoint.md]: "19rem" },
    padding: { base: spacing[5], [breakpoint.lg]: spacing[6] },
    borderRadius: "1rem",
  }),
  // The piece comes forward a little while its card is under the pointer.
  piece: css({
    display: "grid",
    justifyItems: "center",
    width: "100%",
    minWidth: 0,
    translate: { base: "0 0", ":is([data-card]:hover *)": "0 -6px" },
    transitionProperty: "translate",
    transitionDuration: { base: "420ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  body: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[2],
    paddingInline: spacing[4],
    paddingBlockStart: spacing[5],
    paddingBlockEnd: spacing[4],
  }),
  head: css({ display: "flex", alignItems: "baseline", gap: spacing[3] }),
  number: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: tone.faint,
  }),
  title: css({
    margin: 0,
    fontSize: "1.1875rem",
    lineHeight: "1.35",
    fontWeight: 500,
    letterSpacing: "-0.02em",
    color: tone.ink,
  }),
  note: css({
    marginInlineStart: "auto",
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: tone.quiet,
  }),
  text: css({
    margin: 0,
    fontSize: "0.9375rem",
    lineHeight: "1.6",
    color: tone.quiet,
    textWrap: "pretty",
  }),
}

export function PictureCard({
  way,
  art,
  number,
  title,
  note,
  text,
  sx,
  children,
}: {
  way: Colourway
  /** The piece on the field. */
  art: React.ReactNode
  number?: string
  title: string
  /** A quiet word at the title's end: a command, a count. */
  note?: string
  text: React.ReactNode
  sx?: Sx
  /** Under the text: links. */
  children?: React.ReactNode
}) {
  return (
    <article sx={[styles.card, sx]} data-card="">
      <div sx={[field.base, field[way], styles.picture]} aria-hidden="true">
        <div sx={styles.piece}>{art}</div>
      </div>
      <div sx={styles.body}>
        <span sx={styles.head}>
          {number ? <span sx={styles.number}>{number}</span> : null}
          <h3 sx={styles.title}>{title}</h3>
          {note ? <span sx={styles.note}>{note}</span> : null}
        </span>
        <p sx={styles.text}>{text}</p>
        {children}
      </div>
    </article>
  )
}
