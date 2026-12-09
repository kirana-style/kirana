import { css, relation, select as kiranaSelect } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import { alpha, radius, surface, theme } from "@workspace/ui/lib/kirana/tokens"
import { fieldScope } from "./field-scope.styles"

export const selectList = relation("select-list")

/*
 * A popup aligned with its trigger puts the chosen item's text where the trigger's was (Kirana
 * Primitives measures as Base UI does), so its edges fall on the trigger's only when the text sits
 * as far in on both. The trigger's text is its border and its start padding in; an item's is the
 * list's padding and its own. The list's padding is also half of what the trigger is taller than a
 * row (2rem against 1.75rem), so the popup's top meets the trigger's too (design-system's UF-020).
 */
const triggerBorder = "1px"
const triggerPadding = "0.625rem"
const listPadding = "0.125rem"
const textInset = `calc(${triggerBorder} + ${triggerPadding} - ${listPadding})`

export const select = {
  trigger: css({
    display: "flex",
    width: {
      base: "fit-content",
      [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        base: "100%",
        "@container field-group (min-width: 28rem)": "auto",
      },
    },
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.375rem",
    whiteSpace: "nowrap",
    outlineStyle: "none",
    userSelect: "none",
    cursor: { ":disabled": "not-allowed" },
    opacity: { ":disabled": 0.5 },
    [ctx.iconSize]: "1rem",
    [kiranaSelect.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    borderWidth: triggerBorder,
    borderStyle: "solid",
    borderColor: {
      base: theme.input,
      ":focus-visible": theme.ring,
      '[aria-invalid="true"]': surface.borderInvalid,
    },
    boxShadow: {
      ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
      '[aria-invalid="true"]': `0 0 0 3px ${surface.ringInvalid}`,
    },
    backgroundColor: { base: surface.control, ":hover": surface.controlHover },
    color: { "[data-placeholder]": theme.mutedForeground },
    paddingBlock: "0.5rem",
    paddingInlineStart: triggerPadding,
    paddingInlineEnd: "0.5rem",
    fontSize: "0.875rem",
    lineHeight: "1.42858",
    height: { base: "2rem", '[data-size="sm"]': "1.75rem" },
    borderRadius: {
      base: radius.lg,
      '[data-size="sm"]': `min(${radius.md}, 10px)`,
    },
    zIndex: { ':is([data-slot="button-group"] *)': { ":focus-visible": 10 } },
    borderTopLeftRadius: {
      ':is([data-slot="button-group"] *)': {
        "[data-slot]": {
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
            "0",
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
            "0",
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            "0",
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            "0",
        },
      },
    },
    borderTopRightRadius: {
      ':is([data-slot="button-group"] *)': {
        "[data-slot]": {
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]))':
            {
              base: "0",
              ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
                radius.lg,
            },
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
            "0",
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-slot="select"] > [data-slot="select-trigger"])':
            "0",
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            {
              base: "0",
              ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
                radius.lg,
            },
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            "0",
        },
      },
    },
    borderBottomLeftRadius: {
      ':is([data-slot="button-group"] *)': {
        "[data-slot]": {
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
            "0",
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]))':
            {
              base: "0",
              ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
                radius.lg,
            },
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            "0",
          ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            {
              base: "0",
              ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
                radius.lg,
            },
        },
      },
    },
    borderBottomRightRadius: {
      ':is([data-slot="button-group"] *)': {
        "[data-slot]": {
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]))':
            {
              base: "0",
              ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
                radius.lg,
            },
          ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]))':
            {
              base: "0",
              ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
                radius.lg,
            },
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-slot="select"] > [data-slot="select-trigger"])':
            "0",
          ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            {
              base: "0",
              ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
                radius.lg,
            },
          ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
            {
              base: "0",
              ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
                radius.lg,
            },
        },
      },
    },
    borderLeftWidth: {
      ':is([data-slot="button-group"] *)': {
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
      },
    },
    borderTopWidth: {
      ':is([data-slot="button-group"] *)': {
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
      },
    },
    position: {
      ':is([data-slot="button-group"] *)': { ":focus-visible": "relative" },
    },
  }),
  root: css({
    width: {
      base: "fit-content",
      [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        base: "100%",
        "@container field-group (min-width: 28rem)": "auto",
      },
    },
  }),
  separator: css({
    pointerEvents: "none",
    marginInline: `calc(${listPadding} * -1)`,
  }),
  triggerFill: css({ width: "100%" }),
  triggerIcon: css({
    pointerEvents: "none",
    flexShrink: 0,
    color: theme.mutedForeground,
  }),
  value: css({
    display: "flex",
    flex: 1,
    alignItems: "center",
    gap: "0.375rem",
    textAlign: "start",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  }),
  content: css({
    position: "relative",
    isolation: "isolate",
    width:
      "var(--anchor-width, var(--trigger-width, var(--reference-width, var(--reka-popper-anchor-width, var(--bits-floating-anchor-width)))))",
    minWidth: "9rem",
    transitionProperty: { '[data-align-trigger="true"]': "none" },
  }),
  popover: css({ overflowY: "hidden" }),
  list: css(selectList.anchor, {
    maxHeight: "inherit",
    overflowX: "hidden",
    overflowY: "auto",
    padding: listPadding,
    outlineStyle: "none",
  }),
  // No padding of its own: a group's would move its items' text off the trigger's.
  group: css({ scrollMarginBlock: "0.25rem" }),
  label: css({ paddingInlineStart: textInset }),
  item: css({
    width: "100%",
    paddingInlineStart: textInset,
    [kiranaSelect.child("span:last-child")]: {
      display: "flex",
      alignItems: "center",
      gap: "0.5rem",
    },
  }),
  itemText: css({
    display: "flex",
    flex: 1,
    flexShrink: 0,
    gap: "0.5rem",
    whiteSpace: "nowrap",
  }),
  indicator: css({ width: "1rem", height: "1rem" }),
  scrollButton: css({
    zIndex: "10",
    display: "flex",
    width: "100%",
    cursor: "default",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.popover,
    paddingBlock: "0.25rem",
    [ctx.iconSize]: "1rem",
    [kiranaSelect.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
  }),
  scrollUp: css({ top: 0 }),
  scrollDown: css({ bottom: 0 }),
  inputWrapper: css({
    paddingInline: "0.25rem",
    paddingTop: "0.25rem",
    paddingBottom: "0",
  }),
  input: css({ "::-webkit-search-cancel-button": { display: "none" } }),
  inputIcon: css({ flexShrink: 0, opacity: 0.5 }),
  empty: css({
    display: { base: "none", [selectList.within("[data-empty]")]: "flex" },
    width: "100%",
    justifyContent: "center",
    paddingBlock: "0.5rem",
    textAlign: "center",
    color: theme.mutedForeground,
    fontSize: "0.875rem",
    lineHeight: "1.42858",
  }),
}
