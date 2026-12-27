import { css, relation, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { inputGroupScope } from "./scope.styles"

export const comboboxContentScope = relation("combobox-content")

export const comboboxPopupScope = relation("combobox-popup")

export const combobox = {
  content: css(comboboxContentScope.anchor, comboboxPopupScope.anchor, {
    position: "relative",
    zIndex: "auto",
    overflowY: "hidden",
    width:
      "var(--anchor-width, var(--trigger-width, var(--reference-width, var(--reka-popper-anchor-width, var(--bits-floating-anchor-width)))))",
    maxWidth:
      "var(--available-width, var(--reka-popper-available-width, var(--bits-floating-available-width, var(--uisdk-available-width))))",
    minWidth: {
      base: "calc(var(--anchor-width) + 1.75rem)",
      '[data-chips="true"]': "var(--anchor-width)",
    },
  }),
  list: css({
    maxHeight:
      "min(calc(18rem - 2.25rem), calc(var(--available-height, var(--reka-popper-available-height, var(--bits-floating-available-height, var(--uisdk-available-height, 100dvh)))) - 2.25rem))",
    scrollPaddingBlock: "0.25rem",
    overflowY: "auto",
    overscrollBehavior: "contain",
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
    padding: { base: "0.25rem", "[data-empty]": "0" },
  }),
  item: css({ width: "100%", gap: "0.5rem" }),
  indicator: css({ width: "1rem", height: "1rem" }),
  label: css({
    paddingInlineStart: "0.5rem",
    paddingInlineEnd: "0.5rem",
    paddingBlock: "0.375rem",
  }),
  empty: css({
    display: {
      base: "none",
      [comboboxContentScope.within("[data-empty]")]: "flex",
    },
    width: "100%",
    justifyContent: "center",
    paddingBlock: "0.5rem",
    textAlign: "center",
    color: theme.mutedForeground,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  input: css({
    width: "auto",
    marginInline: { [comboboxPopupScope.parent()]: "0.25rem" },
    marginTop: { [comboboxPopupScope.parent()]: "0.25rem" },
    marginBottom: { [comboboxPopupScope.parent()]: "0" },
    height: { [comboboxPopupScope.parent()]: "2rem" },
    borderColor: {
      [comboboxPopupScope.parent()]: {
        base: alpha.input30,
        ':has([data-slot="input-group-control"]:focus-visible)': {
          base: theme.ring,
          ':has([aria-invalid="true"])': theme.destructive,
        },
        ':has([aria-invalid="true"])': theme.destructive,
      },
    },
    backgroundColor: { [comboboxPopupScope.parent()]: alpha.input30 },
  }),
  triggerOwn: css({
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
  }),
  trigger: css({
    [ctx.iconSize]: "1rem",
    display: {
      [inputGroupScope.within(':has([data-slot="combobox-clear"])')]: "none",
    },
    backgroundColor: {
      "[data-pressed]": {
        base: "transparent",
        ":hover": "transparent",
        '[aria-expanded="true"]': {
          base: "transparent",
          ":hover": "transparent",
        },
      },
    },
  }),
  triggerIcon: css({ pointerEvents: "none", color: theme.mutedForeground }),
  chips: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    borderWidth: "1px",
    borderStyle: "solid",
    backgroundClip: "padding-box",
    minHeight: "2rem",
    gap: "0.25rem",
    borderRadius: radius.lg,
    paddingInline: {
      base: "0.625rem",
      ':has([data-slot="combobox-chip"])': "0.25rem",
    },
    paddingBlock: "0.25rem",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    backgroundColor: surface.control,
    borderColor: {
      base: theme.input,
      ":focus-within": {
        base: theme.ring,
        ':has([aria-invalid="true"])': surface.borderInvalid,
      },
      ':has([aria-invalid="true"])': surface.borderInvalid,
    },
    boxShadow: {
      ":focus-within": {
        base: `0 0 0 3px ${alpha.ring50}`,
        ':has([aria-invalid="true"])': `0 0 0 3px ${surface.ringInvalid}`,
      },
      ':has([aria-invalid="true"])': `0 0 0 3px ${surface.ringInvalid}`,
    },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  }),
  chip: css({
    display: "flex",
    width: "fit-content",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.25rem",
    whiteSpace: "nowrap",
    color: theme.foreground,
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    fontWeight: "500",
    height: "1.3125rem",
    borderRadius: radius.sm,
    paddingInlineStart: "0.375rem",
    paddingInlineEnd: {
      base: "0.375rem",
      ':has([data-slot="combobox-chip-remove"])': "0",
    },
    backgroundColor: theme.muted,
    pointerEvents: { ":has(:disabled)": "none" },
    cursor: { ":has(:disabled)": "not-allowed" },
    opacity: { ":has(:disabled)": 0.5 },
  }),
  chipRemove: css({
    marginInlineStart: "calc(0.25rem * -1)",
    opacity: { base: 0.5, ":hover": 1 },
  }),
  contents: css({ display: "contents" }),
  chipInput: css({ minWidth: "4rem", flex: 1, outlineStyle: "none" }),
}
