import { css, relation, select } from "@kirana-style/core"

import { alpha, theme } from "@workspace/ui/lib/kirana/tokens"

export const tableBody = relation("table-body")

export const tableFooter = relation("table-footer")

export const table = {
  container: css({ position: "relative", width: "100%", overflowX: "auto" }),
  root: css({
    width: "100%",
    captionSide: "bottom",
    fontSize: "0.875rem",
    lineHeight: "1.42858",
  }),
  header: css({
    [select.descendant("tr")]: {
      borderBottomWidth: "1px",
      borderBottomColor: theme.border,
    },
  }),
  body: css(tableBody.anchor, {
    height: { "[data-empty]": "6rem" },
    textAlign: { "[data-empty]": "center" },
  }),
  footer: css(tableFooter.anchor, {
    backgroundColor: alpha.muted50,
    borderTopWidth: "1px",
    borderTopColor: theme.border,
    fontWeight: "500",
  }),
  row: css({
    borderBottomWidth: {
      base: "1px",
      [tableBody.within()]: { ":last-child": "0" },
      [tableFooter.parent()]: { ":last-child": "0" },
    },
    borderBottomColor: theme.border,
    backgroundColor: {
      ":hover": alpha.muted50,
      ':has([aria-expanded="true"])': alpha.muted50,
      '[data-state="selected"]': theme.muted,
      "[data-selected]": theme.muted,
    },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  }),
  head: css({
    // Logical sides, so a right-to-left table pads its start, and a caller's `paddingInlineStart`
    // replaces this one (design-system's UF-013).
    paddingInlineStart: "0.5rem",
    paddingInlineEnd: {
      base: "0.5rem",
      ':has([role="checkbox"], [data-slot="checkbox"])': "0",
    },
    height: "2.5rem",
    textAlign: "start",
    verticalAlign: "middle",
    fontWeight: "500",
    whiteSpace: "nowrap",
    color: theme.foreground,
  }),
  cell: css({
    // Logical sides, so a right-to-left table pads its start, and a caller's `paddingInlineStart`
    // replaces this one (design-system's UF-013).
    paddingInlineStart: "0.5rem",
    paddingInlineEnd: {
      base: "0.5rem",
      ':has([role="checkbox"], [data-slot="checkbox"])': "0",
    },
    paddingBlock: "0.5rem",
    verticalAlign: "middle",
    whiteSpace: "nowrap",
  }),
  caption: css({
    marginTop: "1rem",
    color: theme.mutedForeground,
    fontSize: "0.875rem",
    lineHeight: "1.42858",
  }),
  figcaption: css({ textAlign: "center" }),
}
