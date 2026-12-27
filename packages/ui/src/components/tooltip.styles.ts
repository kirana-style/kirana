import { css } from "@kirana-style/core"

import { fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"
import { tooltipScope } from "./scope.styles"

export const tooltip = {
  positioner: css({ isolation: "isolate", zIndex: "50" }),
  content: css(tooltipScope.anchor, {
    zIndex: "50",
    display: "inline-flex",
    width: "fit-content",
    maxWidth: "20rem",
    alignItems: "center",
    gap: "0.375rem",
    paddingInline: "0.75rem",
    paddingBlock: "0.375rem",
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    backgroundColor: theme.foreground,
    color: theme.background,
    transformOrigin:
      "var(--transform-origin, var(--trigger-anchor-point, var(--reka-popper-transform-origin, var(--bits-floating-transform-origin))))",
    paddingInlineEnd: { ':has([data-slot="kbd"])': "0.375rem" },
    borderRadius: radius.md,
  }),
  arrow: css({
    zIndex: "50",
    width: "0.625rem",
    height: "0.625rem",
    rotate: "45deg",
    backgroundColor: theme.foreground,
    fill: theme.foreground,
    borderRadius: "2px",
    top: { '[data-side="bottom"]': "0.25rem" },
    bottom: { '[data-side="top"]': "calc(0.625rem * -1)" },
    right: {
      '[data-side="left"]': "calc(0.25rem * -1)",
      '[data-side="inline-start"]': "calc(0.25rem * -1)",
    },
    left: {
      '[data-side="right"]': "calc(0.25rem * -1)",
      '[data-side="inline-end"]': "calc(0.25rem * -1)",
    },
    translate: {
      base: "0 calc(-50% - 2px)",
      '[data-side="left"]': "0 0",
      '[data-side="right"]': "0 0",
      '[data-side="inline-start"]': "0 0",
      '[data-side="inline-end"]': "0 0",
    },
  }),
}
