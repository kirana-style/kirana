import { css, relation } from "@kirana-style/core"

import { checkCtx } from "@workspace/ui/lib/kirana/context"
import { alpha, radius, surface, theme } from "@workspace/ui/lib/kirana/tokens"
import { controlPeer, fieldLabelScope } from "./field-scope.styles"

export const switchScope = relation("switch")

export const switchStyles = {
  wrapper: css(controlPeer.anchor, { display: "contents", cursor: "inherit" }),
  root: css(controlPeer.anchor, switchScope.anchor, {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    outlineStyle: "none",
    transitionProperty: "all",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    height: { base: "18.4px", '[data-size="sm"]': "14px" },
    width: { base: "32px", '[data-size="sm"]': "24px" },
    borderRadius: radius.full,
    borderWidth: "1px",
    borderStyle: "solid",
    [checkCtx.edge]: "transparent",
    [checkCtx.checkedEdge]: checkCtx.stateEdge,
    [checkCtx.fill]: `light-dark(${theme.input}, ${alpha.input80})`,
    [checkCtx.ringWidth]: "3px",
    [checkCtx.ringFocus]: alpha.ring50,
    [checkCtx.shadow]: "0 0 #0000",
    [checkCtx.stateEdge]: {
      base: checkCtx.edge,
      ":focus-visible": {
        base: theme.ring,
        '[aria-invalid="true"]': surface.borderInvalid,
        [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.edge,
      },
      '[aria-invalid="true"]': surface.borderInvalid,
    },
    borderColor: {
      base: checkCtx.stateEdge,
      "[data-checked]": {
        base: checkCtx.checkedEdge,
        '[aria-invalid="true"]': `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
      },
    },
    backgroundColor: {
      base: checkCtx.fill,
      "[data-checked]": checkCtx.checkedFill,
    },
    boxShadow: {
      ":focus-visible": {
        base: `0 0 0 ${checkCtx.ringWidth} ${checkCtx.ringFocus}, ${checkCtx.shadow}`,
        '[aria-invalid="true"]': `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
        [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.shadow,
      },
      '[aria-invalid="true"]': `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
    },
    cursor: { "[data-disabled]": "not-allowed" },
    opacity: { "[data-disabled]": 0.5 },
    "::after": {
      content: '""',
      position: "absolute",
      insetInline: "calc(0.75rem * -1)",
      insetBlock: "calc(0.5rem * -1)",
    },
  }),
  thumb: css({
    pointerEvents: "none",
    display: "block",
    transitionProperty: "transform, translate, scale, rotate",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    width: {
      base: "1rem",
      [switchScope.parent('[data-size="sm"]')]: "0.75rem",
    },
    height: {
      base: "1rem",
      [switchScope.parent('[data-size="sm"]')]: "0.75rem",
    },
    borderRadius: radius.full,
    backgroundColor: {
      base: `light-dark(${theme.background}, ${theme.foreground})`,
      "[data-checked]": `light-dark(${theme.background}, ${theme.primaryForeground})`,
    },
    translate: { base: "0", "[data-checked]": "calc(100% - 2px)" },
  }),
}
