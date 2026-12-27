import { css, select } from "@kirana-style/core"

import {
  alpha,
  font,
  fontSize,
  radius,
  radiusBase,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { inputGroupAddonScope, tooltipScope } from "./scope.styles"

export const kbd = {
  root: css({
    pointerEvents: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    userSelect: "none",
    height: "1.25rem",
    width: "fit-content",
    minWidth: "1.25rem",
    gap: "0.25rem",
    borderRadius: {
      base: radius.sm,
      [inputGroupAddonScope.parent()]: `calc(${radiusBase.value} - 5px)`,
    },
    paddingInline: "0.25rem",
    fontFamily: font.sans,
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    fontWeight: "500",
    backgroundColor: {
      base: theme.muted,
      [tooltipScope.within()]: `light-dark(${alpha.background20}, ${alpha.background10})`,
    },
    color: {
      base: theme.mutedForeground,
      [tooltipScope.within()]: theme.background,
    },
    [select.descendant("svg")]: { width: "0.75rem", height: "0.75rem" },
  }),
  group: css({
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    borderRadius: {
      [inputGroupAddonScope.parent()]: `calc(${radiusBase.value} - 5px)`,
    },
  }),
}
