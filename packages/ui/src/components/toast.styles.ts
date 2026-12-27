import { css, keyframes, select } from "@kirana-style/core"

import { ctx, toastCtx } from "@workspace/ui/lib/kirana/context"
import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

const spin = keyframes({ to: { transform: "rotate(360deg)" } })

export const toast = {
  viewport: css({
    pointerEvents: "none",
    position: "fixed",
    left: { base: "1rem", "@media (width >= 40rem)": "auto" },
    right: "1rem",
    bottom: "1rem",
    zIndex: "50",
    marginInline: { base: "auto", "@media (width >= 40rem)": "0" },
    width: { base: "auto", "@media (width >= 40rem)": "100%" },
    maxWidth: "24rem",
    outlineStyle: "none",
  }),
  root: css({
    pointerEvents: "auto",
    position: "absolute",
    right: "0",
    bottom: "0",
    zIndex: "calc(1000 - var(--toast-index))",
    width: "100%",
    transformOrigin: "bottom",
    borderWidth: "1px",
    borderColor: { base: theme.border, ":focus-visible": theme.ring },
    borderRadius: radius["2xl"],
    backgroundColor: theme.popover,
    color: theme.popoverForeground,
    boxShadow: {
      base: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
      ":focus-visible": `0 0 0 3px ${alpha.ring50}, 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`,
    },
    willChange: "transform",
    outlineStyle: "none",
    userSelect: "none",
    [toastCtx.offsetY]: `calc(var(--toast-offset-y) * -1 + calc(var(--toast-index) * ${toastCtx.gap} * -1) + var(--toast-swipe-movement-y, 0px))`,
    [toastCtx.height]: "var(--toast-frontmost-height, var(--toast-height))",
    [toastCtx.scale]: "calc(max(0, 1 - (var(--toast-index) * 0.1)))",
    [toastCtx.shrink]: `calc(1 - ${toastCtx.scale})`,
    height: { base: toastCtx.height, "[data-expanded]": "var(--toast-height)" },
    opacity: { "[data-limited]": 0 },
    transform: {
      base: `translateX(var(--toast-swipe-movement-x, 0px)) translateY(calc(var(--toast-swipe-movement-y, 0px) - (var(--toast-index) * ${toastCtx.peek}) - (${toastCtx.shrink} * ${toastCtx.height}))) scale(${toastCtx.scale})`,
      "[data-expanded]": {
        base: `translateX(var(--toast-swipe-movement-x, 0px)) translateY(${toastCtx.offsetY})`,
        "[data-starting-style]": "translateY(150%)",
        "[data-ending-style]": {
          ":not([data-limited]):not([data-swipe-direction])":
            "translateY(150%)",
          '[data-swipe-direction="down"]':
            "translateY(calc(var(--toast-swipe-movement-y, 0px) + 150%))",
          '[data-swipe-direction="up"]':
            "translateY(calc(var(--toast-swipe-movement-y, 0px) - 150%))",
          '[data-swipe-direction="left"]': `translateX(calc(var(--toast-swipe-movement-x, 0px) - 150%)) translateY(${toastCtx.offsetY})`,
          '[data-swipe-direction="right"]': `translateX(calc(var(--toast-swipe-movement-x, 0px) + 150%)) translateY(${toastCtx.offsetY})`,
        },
      },
      "[data-starting-style]": "translateY(150%)",
      "[data-ending-style]": {
        ":not([data-limited]):not([data-swipe-direction])": "translateY(150%)",
        '[data-swipe-direction="down"]':
          "translateY(calc(var(--toast-swipe-movement-y, 0px) + 150%))",
        '[data-swipe-direction="up"]':
          "translateY(calc(var(--toast-swipe-movement-y, 0px) - 150%))",
        '[data-swipe-direction="left"]': `translateX(calc(var(--toast-swipe-movement-x, 0px) - 150%)) translateY(${toastCtx.offsetY})`,
        '[data-swipe-direction="right"]': `translateX(calc(var(--toast-swipe-movement-x, 0px) + 150%)) translateY(${toastCtx.offsetY})`,
      },
    },
    transitionProperty: "transform, opacity, height",
    transitionDuration: "500ms, 500ms, 150ms",
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1), ease, ease",
    "::after": {
      content: "''",
      position: "absolute",
      top: "100%",
      left: "0",
      height: `calc(${toastCtx.gap} + 1px)`,
      width: "100%",
    },
  }),
  content: css({
    display: "flex",
    height: "100%",
    alignItems: "center",
    gap: "0.75rem",
    overflow: "hidden",
    padding: "1rem",
    transitionProperty: "opacity",
    transitionDuration: "250ms",
    transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    opacity: {
      "[data-behind]": { base: 0, "[data-expanded]": 1 },
      ':is([data-scope="toast"][data-sibling][data-overlap] > *)': 0,
    },
  }),
  body: css({
    display: "flex",
    minWidth: "0",
    flex: "1 1 0%",
    flexDirection: "column",
    gap: "0.25rem",
  }),
  title: css({
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
  }),
  description: css({
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    color: theme.mutedForeground,
  }),
  action: css({ flexShrink: 0 }),
  close: css({
    position: "relative",
    flexShrink: 0,
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
    "::after": {
      content: "''",
      position: "absolute",
      inset: "calc(0.5rem * -1)",
    },
  }),
  icon: css({
    flexShrink: 0,
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      pointerEvents: "none",
      width: ctx.iconSize,
      height: ctx.iconSize,
    },
  }),
  iconError: css({ color: theme.destructive }),
  iconSuccess: css({
    color: "light-dark(oklch(0.627 0.194 149.214), oklch(0.792 0.209 151.711))",
  }),
  iconInfo: css({
    color: "light-dark(oklch(0.588 0.158 241.966), oklch(0.746 0.16 232.661))",
  }),
  iconWarning: css({
    color: "light-dark(oklch(0.646 0.222 41.116), oklch(0.75 0.183 55.934))",
  }),
  iconLoading: css({
    animationName: spin,
    animationDuration: "1s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  }),
}
