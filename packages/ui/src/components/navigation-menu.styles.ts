import { css, relation, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import { alpha, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const navigationMenuContentScope = relation("navigation-menu-content")

export const navigationMenuTriggerScope = relation("navigation-menu-trigger")

export const navigationMenu = {
  root: css({
    position: "relative",
    display: "flex",
    maxWidth: "max-content",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  }),
  list: css({
    display: "flex",
    flex: 1,
    listStyleType: "none",
    alignItems: "center",
    justifyContent: "center",
    gap: "0",
  }),
  item: css({ position: "relative" }),
  trigger: css(navigationMenuTriggerScope.anchor, {
    display: "inline-flex",
    height: "2.25rem",
    width: "max-content",
    alignItems: "center",
    justifyContent: "center",
    outlineStyle: "none",
    fontWeight: "500",
    pointerEvents: { ":disabled": "none" },
    opacity: { ":disabled": 0.5 },
    backgroundColor: {
      ":hover": theme.muted,
      ":focus": theme.muted,
      "[data-popup-open]": {
        base: alpha.muted50,
        ":hover": theme.muted,
        ":focus": theme.muted,
      },
    },
    transitionProperty: "all",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    boxShadow: { ":focus-visible": `0 0 0 3px ${alpha.ring50}` },
    borderRadius: radius.lg,
    paddingInline: "0.625rem",
    paddingBlock: "0.375rem",
    fontSize: "0.875rem",
    lineHeight: "1.42858",
  }),
  triggerLook: css({
    display: "inline-flex",
    height: "2.25rem",
    width: "max-content",
    alignItems: "center",
    justifyContent: "center",
    outlineStyle: "none",
    fontWeight: "500",
    pointerEvents: { ":disabled": "none" },
    opacity: { ":disabled": 0.5 },
    backgroundColor: {
      ":hover": theme.muted,
      ":focus": theme.muted,
      "[data-popup-open]": {
        base: alpha.muted50,
        ":hover": theme.muted,
        ":focus": theme.muted,
      },
    },
  }),
  triggerIcon: css({
    position: "relative",
    top: "1px",
    marginInlineStart: "0.25rem",
    width: "0.75rem",
    height: "0.75rem",
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, translate, scale, rotate, filter, backdrop-filter",
    transitionDuration: "300ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    rotate: {
      [navigationMenuTriggerScope.within("[data-popup-open]")]: "180deg",
    },
  }),
  content: css(navigationMenuContentScope.anchor, {
    // Sized by what it holds: the popup's `--popup-width` and `--popup-height` are measured from it,
    // and a content that fills the popup measures the popup, so the first item's size stuck for every
    // other (design-system's UF-016, PF-124).
    height: "auto",
    width: "max-content",
    // The content leaving is taken out of the flow, at the top and, with no inset across, at the
    // start edge in either direction. Both sit in the viewport while they cross, and in the flow
    // the new one stacked under the old, below the popup's clipped edge: the panel stood empty
    // until the old one unmounted, 350ms after the switch (design-system's UF-019).
    position: { "[data-closed]": "absolute" },
    top: 0,
    transitionDuration: "0.35s",
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    transitionProperty: "opacity, transform, translate",
    opacity: { base: 1, "[data-starting-style]": 0, "[data-ending-style]": 0 },
    translate: {
      base: "0",
      "[data-starting-style]": {
        base: "0",
        '[data-activation-direction="left"]': "-50% 0",
        '[data-activation-direction="right"]': "50% 0",
      },
      "[data-ending-style]": {
        base: "0",
        '[data-activation-direction="left"]': "50% 0",
        '[data-activation-direction="right"]': "-50% 0",
      },
    },
    padding: "0.25rem",
  }),
  positioner: css({
    isolation: "isolate",
    zIndex: "50",
    height: "var(--positioner-height)",
    width: "var(--positioner-width)",
    maxWidth:
      "var(--available-width, var(--reka-popper-available-width, var(--bits-floating-available-width, var(--uisdk-available-width))))",
    transitionDuration: "0.35s",
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    transitionProperty: {
      base: "top, left, right, bottom",
      "[data-instant]": "none",
    },
  }),
  popup: css({
    position: "relative",
    height: "var(--popup-height)",
    width: "var(--popup-width)",
    transformOrigin: "var(--transform-origin)",
    outlineStyle: "none",
    backgroundColor: theme.popover,
    color: theme.popoverForeground,
    transitionDuration: "0.35s",
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    transitionProperty: "opacity, transform, width, height, scale, translate",
    opacity: { base: 1, "[data-starting-style]": 0, "[data-ending-style]": 0 },
    scale: {
      base: 1,
      "[data-starting-style]": 0.9,
      "[data-ending-style]": 0.9,
    },
    borderRadius: radius.lg,
    boxShadow: `0 0 0 1px ${alpha.foreground10}, 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`,
  }),
  viewport: css({
    position: "relative",
    width: "100%",
    height: "100%",
    overflow: "hidden",
  }),
  link: css({
    display: "flex",
    alignItems: "center",
    outlineStyle: "none",
    transitionProperty: "all",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    gap: "0.5rem",
    fontSize: "0.875rem",
    lineHeight: "1.42858",
    paddingInline: "0.5rem",
    paddingBlock: "0.5rem",
    borderRadius: {
      base: radius.lg,
      [navigationMenuContentScope.within()]: radius.md,
    },
    backgroundColor: {
      ":hover": theme.muted,
      ":focus": theme.muted,
      "[data-active]": {
        base: alpha.muted50,
        ":hover": theme.muted,
        ":focus": theme.muted,
      },
    },
    boxShadow: {
      ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
      [navigationMenuContentScope.within()]: { ":focus-visible": "none" },
    },
  }),
  indicator: css({
    top: "100%",
    zIndex: 1,
    display: "flex",
    height: "0.375rem",
    alignItems: "flex-end",
    justifyContent: "center",
    overflow: "hidden",
  }),
  arrow: css({
    position: "relative",
    top: "60%",
    width: "0.5rem",
    height: "0.5rem",
    rotate: "45deg",
    borderStartStartRadius: radius.sm,
    backgroundColor: theme.border,
    boxShadow:
      "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  }),
}
