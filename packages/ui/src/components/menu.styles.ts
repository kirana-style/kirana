import { css, relation, select } from "@kirana-style/core"

import { axes } from "@workspace/ui/lib/kirana/axes"
import { ctx, menuCtx } from "@workspace/ui/lib/kirana/context"
import { alpha, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const menuRow = relation("menu-row")

export const menuPositioner = css({
  isolation: "isolate",
  zIndex: "50",
  outlineStyle: "none",
})

export const menuSurface = css({
  zIndex: "50",
  maxHeight:
    "var(--available-height, var(--reka-popper-available-height, var(--bits-floating-available-height, var(--uisdk-available-height))))",
  overflowX: "hidden",
  overflowY: "auto",
  outlineStyle: "none",
  color: theme.popoverForeground,
  borderRadius: radius.lg,
  boxShadow: `0 0 0 1px ${alpha.foreground10}, 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`,
  [ctx.iconSize]: "1rem",
  [select.descendant("svg")]: {
    width: ctx.iconSize,
    height: ctx.iconSize,
    flexShrink: 0,
    pointerEvents: "none",
  },
  colorScheme: { [axes.menuColor.inverted]: "dark" },
  position: { [axes.menuColor.translucent]: "relative" },
  backgroundColor: {
    base: theme.popover,
    [axes.menuColor.translucent]: alpha.popover70,
  },
  transitionProperty: { [axes.menuColor.translucent]: "none" },
  [menuCtx.highlight]: { [axes.menuColor.translucent]: alpha.foreground10 },
  [menuCtx.destructive]: {
    [axes.menuColor.translucent]: theme.accentForeground,
  },
  [menuCtx.destructiveHighlight]: {
    [axes.menuColor.translucent]: alpha.foreground10,
  },
  [menuCtx.separator]: { [axes.menuColor.translucent]: alpha.foreground5 },
  "::before": {
    content: { [axes.menuColor.translucent]: "''" },
    pointerEvents: { [axes.menuColor.translucent]: "none" },
    position: { [axes.menuColor.translucent]: "absolute" },
    inset: { [axes.menuColor.translucent]: 0 },
    zIndex: { [axes.menuColor.translucent]: -1 },
    borderRadius: { [axes.menuColor.translucent]: "inherit" },
    backdropFilter: {
      [axes.menuColor.translucent]: "blur(40px) saturate(150%)",
    },
  },
})

export const menuList = css({
  maxHeight: "inherit",
  overflowX: "hidden",
  overflowY: "auto",
  outlineStyle: "none",
})

export const menuRowBase = css(menuRow.anchor, {
  position: "relative",
  display: "flex",
  cursor: "default",
  alignItems: "center",
  outlineStyle: "none",
  userSelect: "none",
  pointerEvents: { "[data-disabled]": "none" },
  opacity: { "[data-disabled]": 0.5 },
  [ctx.iconSize]: "1rem",
  [select.descendant("svg")]: {
    width: ctx.iconSize,
    height: ctx.iconSize,
    flexShrink: 0,
    pointerEvents: "none",
  },
  gap: "0.375rem",
  borderRadius: radius.md,
  paddingBlock: "0.25rem",
  fontSize: "0.875rem",
  lineHeight: "1.42858",
  backgroundColor: {
    ":focus": menuCtx.highlight,
    "[data-highlighted]": menuCtx.highlight,
  },
  color: {
    ":focus": theme.accentForeground,
    "[data-highlighted]": theme.accentForeground,
  },
})

export const menuRowPadding = css({
  paddingInlineEnd: "0.375rem",
  paddingInlineStart: { base: "0.375rem", "[data-inset]": "1.75rem" },
})

export const menuCheckableRowPadding = css({
  paddingInlineEnd: "2rem",
  paddingInlineStart: { base: "0.375rem", "[data-inset]": "1.75rem" },
})

export const menuRowDestructive = css({
  color: {
    base: menuCtx.destructive,
    ":focus": menuCtx.destructive,
    "[data-highlighted]": menuCtx.destructive,
  },
  backgroundColor: {
    ":focus": menuCtx.destructiveHighlight,
    "[data-highlighted]": menuCtx.destructiveHighlight,
  },
})

export const menuIndicator = css({
  pointerEvents: "none",
  position: "absolute",
  insetInlineEnd: "0.5rem",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
})

export const menuLabel = css({
  color: theme.mutedForeground,
  fontSize: "0.75rem",
  lineHeight: "1.33334",
  paddingInlineEnd: "0.375rem",
  paddingInlineStart: { base: "0.375rem", "[data-inset]": "1.75rem" },
  paddingBlock: "0.25rem",
})

export const menuSeparator = css({
  height: "1px",
  marginInline: "calc(0.25rem * -1)",
  marginBlock: "0.25rem",
  backgroundColor: menuCtx.separator,
})

export const menuShortcut = css({
  marginInlineStart: "auto",
  fontSize: "0.75rem",
  lineHeight: "1.33334",
  letterSpacing: "0.1em",
  color: {
    base: theme.mutedForeground,
    [menuRow.within(":focus")]: theme.accentForeground,
  },
})

export const menuLabelWeight = css({ fontWeight: "500" })
