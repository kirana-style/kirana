/**
 * A chapter's heading, how every section of a page opens: the chapter's name in the margin (a
 * small field of colour, its number, its name in mono capitals, an optional link), and beside it
 * the title, with a second sentence in grey on its own line, and a lede.
 */
import { css, props as styleProps } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { field, tone } from "@workspace/docs-ui/kit/bloom.ts"
import {
  fontFamily,
  fontWeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"

export const chapter = {
  // From `lg`, three columns: the chapter's name in the margin, its title and lede, and a link at
  // the row's end. Chapters are set apart by air alone.
  head: css({
    display: "grid",
    alignItems: "start",
    columnGap: spacing[8],
    rowGap: spacing[4],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "13rem minmax(0, 1fr)",
    },
  }),
  body: css({ display: "grid", gap: spacing[4], minWidth: 0 }),
  labelRow: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing["2.5"],
    rowGap: spacing[2],
    minWidth: 0,
    margin: 0,
    paddingBlockStart: { [breakpoint.lg]: "0.875rem" },
    fontFamily: fontFamily.mono,
    fontSize: textSize.label,
    lineHeight: textLeading.label,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  }),
  // The mark beside a chapter's name: a small field of colour, the page's one ornament.
  bud: css({ width: "0.75rem", height: "0.75rem", borderRadius: "0.25rem" }),
  number: css({ color: theme.mutedForeground }),
  name: css({ color: theme.foreground }),
  rule: css({ display: "none" }),
  aside: css({
    flexBasis: { [breakpoint.lg]: "100%" },
    paddingBlockStart: { [breakpoint.lg]: spacing[2] },
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
    textDecorationLine: "none",
    whiteSpace: "nowrap",
  }),
  title: css({
    margin: 0,
    maxWidth: "46rem",
    fontFamily: fontFamily.heading,
    fontSize: textSize.title,
    lineHeight: textLeading.title,
    letterSpacing: textTracking.title,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    textWrap: "balance",
  }),
  lede: css({
    margin: 0,
    maxWidth: "40rem",
    fontSize: textSize.lede,
    lineHeight: textLeading.lede,
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
}

/** The label row alone: a number, a name, the hairline, and an optional link at the end. */
export function ChapterLabel({
  number,
  children,
  aside,
  sx,
}: {
  number?: string
  children: React.ReactNode
  aside?: React.ReactNode
  sx?: Sx
}) {
  return (
    <p sx={[chapter.labelRow, sx]}>
      <span sx={[field.base, field.dawn, chapter.bud]} aria-hidden="true" />
      {number ? <span sx={chapter.number}>{number}</span> : null}
      <span sx={chapter.name}>{children}</span>
      <span sx={chapter.rule} aria-hidden="true" />
      {aside}
    </p>
  )
}

const quiet = css({ display: "block", color: tone.faint })

/**
 * A title of two sentences is set as the site sets its headlines: the first in ink, the second
 * thought in grey. A title of one sentence, or one that is not plain text, is left as it is.
 */
function twoTone(title: React.ReactNode) {
  if (typeof title !== "string") return title
  const cut = title.indexOf(". ")
  if (cut < 0) return title
  return (
    <>
      {title.slice(0, cut + 1)} <span sx={quiet}>{title.slice(cut + 2)}</span>
    </>
  )
}

/** A chapter's whole heading: the label row, the title and the lede. */
export function Chapter({
  number,
  label,
  title,
  lede,
  aside,
  as: Heading = "h2",
  sx,
}: {
  number?: string
  label: React.ReactNode
  title: React.ReactNode
  lede?: React.ReactNode
  aside?: React.ReactNode
  as?: "h2" | "h3"
  sx?: Sx
}) {
  return (
    <div sx={[chapter.head, sx]}>
      <ChapterLabel number={number} aside={aside}>
        {label}
      </ChapterLabel>
      <div sx={chapter.body}>
        {/* A dynamic tag is not a host element the compiler can see: spread the styles. */}
        <Heading {...styleProps(chapter.title)}>{twoTone(title)}</Heading>
        {lede ? <p sx={chapter.lede}>{lede}</p> : null}
      </div>
    </div>
  )
}
