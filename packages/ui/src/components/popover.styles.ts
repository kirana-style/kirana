import { css } from "@kirana-style/core"

import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const popover = {
  positioner: css({ isolation: "isolate", zIndex: "50" }),
  content: css({
    zIndex: "50",
    display: "flex",
    width: "18rem",
    flexDirection: "column",
    gap: "0.625rem",
    padding: "0.625rem",
    transformOrigin:
      "var(--transform-origin, var(--trigger-anchor-point, var(--reka-popper-transform-origin, var(--bits-floating-transform-origin))))",
    outlineStyle: "none",
    borderRadius: radius.lg,
    backgroundColor: theme.popover,
    color: theme.popoverForeground,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    boxShadow: `0 0 0 1px ${alpha.foreground10}, 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`,
  }),
  header: css({
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  title: css({ fontWeight: "500" }),
  description: css({ color: theme.mutedForeground }),
}
