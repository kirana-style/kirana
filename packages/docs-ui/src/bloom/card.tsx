/**
 * A bloom card: a card with a field of colour of its own across its top, run down into the
 * card's white, and what the card says on the white under it. Every card in a set takes a
 * different colourway, so a grid of them reads as a set and each is still its own.
 */
import { css } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { tone } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily } from "@workspace/docs-ui/kit/typography"

import { Field } from "./field"

const REDUCED = "@media (prefers-reduced-motion: reduce)"
const CAN_HOVER = "@media (hover: hover) and (pointer: fine)"

/** The colourways in the order a set of cards takes them. */
export const WAYS: readonly Colourway[] = [
  "ember",
  "azure",
  "orchid",
  "iris",
  "dawn",
  "citrus",
  "lagoon",
  "garnet",
]

/** The card's parts, for a site that wraps them in a link of its own (`BloomCardInside`). */
export const bloomCard = {
  card: css({
    position: "relative",
    display: "grid",
    alignContent: "start",
    overflow: "hidden",
    borderRadius: "1.25rem",
    backgroundColor: tone.paper,
    boxShadow: `inset 0 0 0 1px ${tone.line}`,
    color: tone.ink,
    textDecorationLine: "none",
    // A card that leads somewhere rises a step under the pointer.
    translate: {
      base: "0 0",
      [CAN_HOVER]: { ":is(a):hover": "0 -3px" },
    },
    transitionProperty: "translate",
    transitionDuration: { base: "260ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: tone.blue,
  }),
  // The field, run out to nothing at its foot so the card's white takes over without an edge.
  field: css({
    display: "block",
    height: { base: "7.5rem", [breakpoint.md]: "9rem" },
    maskImage: "linear-gradient(#000 30%, transparent 100%)",
  }),
  fieldTall: css({ height: { base: "9rem", [breakpoint.md]: "12rem" } }),
  // A word on the field: on a chip of the card's white, so it reads on any colourway.
  label: css({
    position: "absolute",
    insetBlockStart: spacing[4],
    insetInlineStart: spacing[4],
    paddingInline: spacing[2],
    paddingBlock: "0.1875rem",
    borderRadius: "0.375rem",
    backgroundColor: `color-mix(in oklab, ${tone.paper} 82%, transparent)`,
    fontFamily: fontFamily.mono,
    fontSize: "0.625rem",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: tone.ink,
  }),
  body: css({
    position: "relative",
    display: "grid",
    alignContent: "start",
    gap: spacing[2],
    // Up into the foot of the field, where it has already run out to white.
    marginBlockStart: `calc(${spacing[8]} * -1)`,
    paddingInline: spacing[5],
    paddingBlockEnd: spacing[5],
  }),
}

export function BloomCard({
  way,
  href,
  label,
  tall,
  sx,
  children,
}: {
  way: Colourway
  href?: string
  /** A word on the field: what the card is. */
  label?: React.ReactNode
  /** More of the field, for a card with little to say. */
  tall?: boolean
  sx?: Sx
  children: React.ReactNode
}) {
  const inside = (
    <BloomCardInside way={way} label={label} tall={tall}>
      {children}
    </BloomCardInside>
  )
  return href ? (
    <a href={href} sx={[bloomCard.card, sx]} data-card="">
      {inside}
    </a>
  ) : (
    <div sx={[bloomCard.card, sx]} data-card="">
      {inside}
    </div>
  )
}

/** What a card holds: the field run out to white, a word on it, and the words under it. */
export function BloomCardInside({
  way,
  label,
  tall,
  children,
}: {
  way: Colourway
  label?: React.ReactNode
  tall?: boolean
  children: React.ReactNode
}) {
  return (
    <>
      <Field
        time={way}
        sx={[bloomCard.field, tall ? bloomCard.fieldTall : null]}
      />
      {label ? <span sx={bloomCard.label}>{label}</span> : null}
      <span sx={bloomCard.body}>{children}</span>
    </>
  )
}
