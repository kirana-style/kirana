import { css, select } from "@kirana-style/core"

import { fontSize, theme } from "@workspace/ui/lib/kirana/tokens"

export const breadcrumb = {
  list: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    overflowWrap: "break-word",
    color: theme.mutedForeground,
    gap: "0.375rem",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  item: css({ display: "inline-flex", alignItems: "center", gap: "0.25rem" }),
  link: css({
    color: { ":hover": theme.foreground },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  }),
  page: css({ color: theme.foreground, fontWeight: "400" }),
  separator: css({
    [select.child("svg")]: {
      width: "0.875rem",
      height: "0.875rem",
      rotate: { "&:dir(rtl)": "180deg" },
    },
  }),
  ellipsis: css({
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "1.25rem",
    height: "1.25rem",
    [select.child("svg")]: { width: "1rem", height: "1rem" },
  }),
}
