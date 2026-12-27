import { css, relation, select } from "@kirana-style/core"

import { cardCtx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  font,
  fontSize,
  radius,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

export const cardScope = relation("card")

export const card = {
  root: css(cardScope.anchor, {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: theme.card,
    color: theme.cardForeground,
    [cardCtx.spacing]: { base: "1rem", '[data-size="sm"]': "0.75rem" },
    gap: cardCtx.spacing,
    paddingTop: { base: cardCtx.spacing, ":has(> img:first-child)": 0 },
    paddingBottom: {
      base: cardCtx.spacing,
      ':has([data-slot="card-footer"])': 0,
    },
    borderRadius: radius.xl,
    boxShadow: `0 0 0 1px ${alpha.foreground10}`,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    [select.child("img:first-child")]: {
      borderStartStartRadius: radius.xl,
      borderStartEndRadius: radius.xl,
    },
    [select.child("img:last-child")]: {
      borderEndStartRadius: radius.xl,
      borderEndEndRadius: radius.xl,
    },
  }),
  header: css({
    containerType: "inline-size",
    containerName: "card-header",
    display: "grid",
    gridAutoRows: "min-content",
    alignItems: "start",
    gap: "0.25rem",
    paddingInline: cardCtx.spacing,
    borderStartStartRadius: radius.xl,
    borderStartEndRadius: radius.xl,
    gridTemplateColumns: { ':has([data-slot="card-action"])': "1fr auto" },
    gridTemplateRows: { ':has([data-slot="card-description"])': "auto auto" },
  }),
  title: css({
    fontFamily: font.heading,
    fontWeight: "500",
    fontSize: {
      base: fontSize.base,
      [cardScope.within('[data-size="sm"]')]: fontSize.sm,
    },
    lineHeight: "1.375",
  }),
  description: css({
    color: theme.mutedForeground,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  action: css({
    gridColumnStart: 2,
    gridRowStart: 1,
    gridRowEnd: "span 2",
    alignSelf: "start",
    justifySelf: "end",
  }),
  content: css({ paddingInline: cardCtx.spacing }),
  footer: css({
    display: "flex",
    alignItems: "center",
    paddingInline: cardCtx.spacing,
    paddingBlock: cardCtx.spacing,
    borderEndStartRadius: radius.xl,
    borderEndEndRadius: radius.xl,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: theme.border,
    backgroundColor: alpha.muted50,
  }),
}
