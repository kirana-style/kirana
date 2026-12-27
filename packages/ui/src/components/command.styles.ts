import { css, relation, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const commandItemScope = relation("command-item")

export const command = {
  root: css({
    display: "flex",
    width: "100%",
    height: "100%",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: theme.popover,
    color: theme.popoverForeground,
    borderRadius: radius.xl,
    padding: "0.25rem",
  }),
  dialog: css({
    top: "calc(100% / 3)",
    translate: "-50% 0",
    overflow: "hidden",
    padding: "0",
  }),
  inputWrapper: css({
    paddingInline: "0.25rem",
    paddingTop: "0.25rem",
    paddingBottom: "0",
  }),
  inputGroup: css({ backgroundColor: { "*": null, base: alpha.input30 } }),
  inputIcon: css({ flexShrink: 0, opacity: 0.5 }),
  input: css({
    width: "100%",
    outlineStyle: "none",
    backgroundColor: "transparent",
    cursor: { ":disabled": "not-allowed" },
    opacity: { ":disabled": 0.5 },
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    paddingInlineStart: {
      ':is([data-slot="input-group"]:has(> [data-align="inline-start"]) > *)':
        "0.375rem",
    },
    "::-webkit-search-cancel-button": { display: "none" },
  }),
  list: css({
    maxHeight: "18rem",
    scrollPaddingBlock: "0.25rem",
    overflowX: "hidden",
    overflowY: "auto",
    outlineStyle: "none",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  }),
  empty: css({
    paddingBlock: "1.5rem",
    textAlign: "center",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  group: css({
    overflow: "hidden",
    color: theme.foreground,
    padding: "0.25rem",
    [select.descendant("[cmdk-group-heading]")]: {
      color: theme.mutedForeground,
      fontSize: fontSize.xs,
      lineHeight: "1.33334",
      fontWeight: "500",
      paddingInline: "0.5rem",
      paddingBlock: "0.375rem",
    },
  }),
  separator: css({
    height: "1px",
    backgroundColor: theme.border,
    marginInline: "calc(0.25rem * -1)",
  }),
  item: css(commandItemScope.anchor, {
    position: "relative",
    display: "flex",
    cursor: "default",
    alignItems: "center",
    gap: "0.5rem",
    outlineStyle: "none",
    userSelect: "none",
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    borderRadius: {
      base: radius.sm,
      ':is([data-slot="dialog-content"] *)': radius.lg,
    },
    paddingInline: "0.5rem",
    paddingBlock: "0.375rem",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    backgroundColor: {
      '[data-selected="true"]': theme.muted,
      "[data-focused]": theme.muted,
      "[data-highlighted]": theme.muted,
    },
    color: {
      '[data-selected="true"]': theme.foreground,
      "[data-focused]": theme.foreground,
      "[data-highlighted]": theme.foreground,
    },
    pointerEvents: {
      ':is([data-disabled="true"], [data-disabled=""])': "none",
    },
    opacity: { ':is([data-disabled="true"], [data-disabled=""])': 0.5 },
  }),
  itemIndicator: css({
    marginInlineStart: "auto",
    opacity: { base: 0, [commandItemScope.within('[data-checked="true"]')]: 1 },
    display: {
      [commandItemScope.within(':has([data-slot="command-shortcut"])')]: "none",
    },
  }),
  shortcut: css({
    marginInlineStart: "auto",
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    letterSpacing: "0.1em",
    color: {
      base: theme.mutedForeground,
      [commandItemScope.within('[data-selected="true"]')]: theme.foreground,
      [commandItemScope.within("[data-focused]")]: theme.foreground,
      [commandItemScope.within("[data-highlighted]")]: theme.foreground,
    },
  }),
}
