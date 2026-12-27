import { css, relation, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

export const tabsScope = relation("tabs")

export const tabsList = relation("tabs-list")

export const tabs = {
  root: css(tabsScope.anchor, {
    display: "flex",
    flexDirection: { '[data-orientation="horizontal"]': "column" },
    gap: "0.5rem",
  }),
  list: css(tabsList.anchor, {
    display: "inline-flex",
    width: "fit-content",
    alignItems: "center",
    justifyContent: "center",
    color: theme.mutedForeground,
    padding: "3px",
    height: {
      base: "2rem",
      [tabsScope.within('[data-orientation="vertical"]')]: "fit-content",
    },
    flexDirection: {
      [tabsScope.within('[data-orientation="vertical"]')]: "column",
    },
  }),
  listDefault: css({ backgroundColor: theme.muted, borderRadius: radius.lg }),
  listLine: css({ gap: "0.25rem", backgroundColor: "transparent" }),
  trigger: css({
    position: "relative",
    display: "inline-flex",
    height: "calc(100% - 1px)",
    flex: 1,
    alignItems: "center",
    justifyContent: {
      base: "center",
      [tabsScope.within('[data-orientation="vertical"]')]: "flex-start",
    },
    width: { [tabsScope.within('[data-orientation="vertical"]')]: "100%" },
    whiteSpace: "nowrap",
    cursor: "default",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: { ":focus-visible": "1px" },
    outlineColor: { ":focus-visible": theme.ring },
    transitionProperty: "color, background-color, border-color, box-shadow",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    pointerEvents: { "[data-disabled]": "none", ":disabled": "none" },
    opacity: { "[data-disabled]": 0.5, ":disabled": 0.5 },
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    color: {
      base: surface.tabText,
      ":hover": theme.foreground,
      "[data-active]": theme.foreground,
    },
    gap: "0.375rem",
    borderRadius: radius.md,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: {
      base: "transparent",
      ":focus-visible": theme.ring,
      "[data-active]": surface.tabActiveBorder,
      [tabsList.within('[data-variant="line"]')]: {
        "[data-active]": "transparent",
      },
    },
    backgroundColor: {
      "[data-active]": surface.outlineBackground,
      [tabsList.within('[data-variant="line"]')]: {
        base: "transparent",
        "[data-active]": "transparent",
      },
    },
    boxShadow: {
      ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
      [tabsList.within('[data-variant="default"]')]: {
        "[data-active]":
          "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
        ":focus-visible": {
          base: `0 0 0 3px ${alpha.ring50}`,
          "[data-active]": `0 0 0 3px ${alpha.ring50}, 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`,
        },
      },
    },
    paddingInline: "0.375rem",
    paddingBlock: "0.125rem",
    paddingInlineEnd: { ':has([data-icon="inline-end"])': "0.25rem" },
    paddingInlineStart: { ':has([data-icon="inline-start"])': "0.25rem" },
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
    "::after": {
      content: "''",
      position: "absolute",
      backgroundColor: theme.foreground,
      opacity: {
        base: 0,
        [tabsList.within('[data-variant="line"]')]: { "[data-active]": 1 },
      },
      transitionProperty: "opacity",
      transitionDuration: "150ms",
      transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
      left: { [tabsScope.within('[data-orientation="horizontal"]')]: 0 },
      right: {
        [tabsScope.within('[data-orientation="horizontal"]')]: 0,
        [tabsScope.within('[data-orientation="vertical"]')]:
          "calc(0.25rem * -1)",
      },
      bottom: {
        [tabsScope.within('[data-orientation="horizontal"]')]: "-5px",
        [tabsScope.within('[data-orientation="vertical"]')]: 0,
      },
      top: { [tabsScope.within('[data-orientation="vertical"]')]: 0 },
      height: {
        [tabsScope.within('[data-orientation="horizontal"]')]: "0.125rem",
      },
      width: {
        [tabsScope.within('[data-orientation="vertical"]')]: "0.125rem",
      },
    },
  }),
  content: css({
    flex: 1,
    outlineStyle: "none",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
}
