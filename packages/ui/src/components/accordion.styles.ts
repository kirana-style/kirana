import { css, keyframes, relation, select } from "@kirana-style/core"

import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

const accordionDown = keyframes({
  from: { height: "0" },
  to: { height: "var(--accordion-panel-height, auto)" },
})
const accordionUp = keyframes({
  from: { height: "var(--accordion-panel-height, auto)" },
  to: { height: "0" },
})

export const accordionTriggerScope = relation("accordion-trigger")

export const accordion = {
  root: css({
    display: "flex",
    flexDirection: "column",
    width: "100%",
    borderColor: theme.border,
  }),
  item: css({
    borderBottomWidth: { ":not(:last-child)": "1px" },
    borderColor: theme.border,
  }),
  header: css({ display: "flex" }),
  trigger: css(accordionTriggerScope.anchor, {
    position: "relative",
    display: "flex",
    flex: "1 1 0%",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingBlock: "0.625rem",
    borderWidth: "1px",
    borderColor: { base: "transparent", ":focus-visible": theme.ring },
    borderRadius: radius.lg,
    outlineStyle: "none",
    textAlign: "start",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
    textDecorationLine: { ":hover": "underline" },
    transitionProperty: "all",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    boxShadow: { ":focus-visible": `0 0 0 3px ${alpha.ring50}` },
    pointerEvents: { '[aria-disabled="true"]': "none" },
    opacity: { '[aria-disabled="true"]': 0.5 },
  }),
  iconClosed: css({
    pointerEvents: "none",
    flexShrink: 0,
    marginInlineStart: "auto",
    color: theme.mutedForeground,
    width: "1rem",
    height: "1rem",
    display: {
      [accordionTriggerScope.within('[aria-expanded="true"]')]: "none",
    },
  }),
  iconOpen: css({
    pointerEvents: "none",
    flexShrink: 0,
    marginInlineStart: "auto",
    color: theme.mutedForeground,
    width: "1rem",
    height: "1rem",
    display: {
      base: "none",
      [accordionTriggerScope.within('[aria-expanded="true"]')]: "inline",
    },
  }),
  content: css({
    overflow: "hidden",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  contentBase: css({
    animationName: {
      "[data-open]": accordionDown,
      "[data-closed]": accordionUp,
    },
    animationDuration: "0.2s",
    animationTimingFunction: "ease-out",
  }),
  contentInner: css({
    [select.descendant("a")]: {
      textDecorationLine: "underline",
      textUnderlineOffset: "3px",
    },
    [select.descendant("a:hover")]: { color: theme.foreground },
    [select.descendant("p:not(:last-child)")]: { marginBottom: "1rem" },
    paddingTop: "0",
    paddingBottom: "0.625rem",
  }),
  contentInnerBase: css({ height: "var(--accordion-panel-height)" }),
}
