import { css, recipe, relation, select } from "@kirana-style/core"

import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const alertScope = relation("alert")

export const alert = {
  scope: css(alertScope.anchor, {}),
  root: recipe({
    base: {
      position: "relative",
      display: "grid",
      width: "100%",
      gap: "0.125rem",
      columnGap: { ":has(> svg)": "0.5rem" },
      gridTemplateColumns: { ":has(> svg)": "auto 1fr" },
      borderRadius: radius.lg,
      borderWidth: "1px",
      borderColor: theme.border,
      paddingInlineStart: "0.625rem",
      paddingInlineEnd: {
        base: "0.625rem",
        ':has([data-slot="alert-action"])': "4.5rem",
      },
      paddingBlock: "0.5rem",
      textAlign: "start",
      fontSize: fontSize.sm,
      lineHeight: "1.42858",
      [select.child("svg")]: {
        gridRow: "span 2 / span 2",
        translate: "0 0.125rem",
        color: "currentColor",
        width: "1rem",
        height: "1rem",
      },
      "::after": {
        position: "absolute",
        insetBlock: "-1px",
        insetInlineStart: "-1px",
        width: "0.125rem",
      },
    },
    variants: {
      variant: {
        default: {
          "::after": { backgroundColor: theme.foreground },
          backgroundColor: theme.card,
          color: theme.cardForeground,
        },
        destructive: {
          "::after": { backgroundColor: theme.destructive },
          backgroundColor: theme.card,
          color: theme.destructive,
        },
      },
    },
    defaultVariants: { variant: "default" },
  }),
  title: css({
    gridColumnStart: { [alertScope.parent(":has(> svg)")]: 2 },
    fontWeight: "500",
    [select.descendant("a")]: {
      textDecorationLine: "underline",
      textUnderlineOffset: "3px",
    },
    [select.descendant("a:hover")]: { color: theme.foreground },
  }),
  description: css({
    color: {
      base: theme.mutedForeground,
      [alertScope.parent('[data-variant="destructive"]')]: alpha.destructive90,
    },
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    textWrap: { base: "balance", "@media (width >= 48rem)": "pretty" },
    [select.descendant("p:not(:last-child)")]: { marginBottom: "1rem" },
    [select.descendant("a")]: {
      textDecorationLine: "underline",
      textUnderlineOffset: "3px",
    },
    [select.descendant("a:hover")]: { color: theme.foreground },
  }),
  action: css({
    position: "absolute",
    top: "0.5rem",
    insetInlineEnd: "0.5rem",
  }),
}
