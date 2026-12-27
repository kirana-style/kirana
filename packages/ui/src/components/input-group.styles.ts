import { css, recipe, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  fontSize,
  radius,
  radiusBase,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { inputGroupAddonScope, inputGroupScope } from "./scope.styles"

export const inputGroup = {
  root: css(inputGroupScope.anchor, {
    position: "relative",
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    outlineStyle: "none",
    flexDirection: {
      ':is(:has(> [data-align="block-start"]), :has(> [data-align="block-end"]))':
        "column",
    },
    height: {
      base: "2rem",
      ":has(> textarea)": "auto",
      ':is(:has(> [data-align="block-start"]), :has(> [data-align="block-end"]))':
        "auto",
    },
    borderWidth: "1px",
    borderStyle: "solid",
    borderRadius: radius.lg,
    zIndex: { ':is([data-slot="button-group"] *)': { ":focus-visible": 10 } },
    borderStartStartRadius: {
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
    borderStartEndRadius: {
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
    borderEndStartRadius: {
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
    borderEndEndRadius: {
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
    borderInlineStartWidth: {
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
    borderColor: {
      base: theme.input,
      ':has([data-slot="input-group-control"]:focus-visible)': {
        base: theme.ring,
        ':has([data-slot][aria-invalid="true"])': theme.destructive,
      },
      ':has([data-slot][aria-invalid="true"])': theme.destructive,
    },
    boxShadow: {
      ':has([data-slot="input-group-control"]:focus-visible)': {
        base: `0 0 0 3px ${alpha.ring50}`,
        ':has([data-slot][aria-invalid="true"])': `0 0 0 3px ${surface.ringInvalid}`,
      },
      ':has([data-slot][aria-invalid="true"])': `0 0 0 3px ${surface.ringInvalid}`,
    },
    backgroundColor: {
      base: surface.control,
      ":has(:disabled)": surface.controlDisabled,
    },
    opacity: { ":has(:disabled)": 0.5 },
    transitionProperty: "color, background-color, border-color",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  }),
  addonScope: css(inputGroupAddonScope.anchor, {}),
  addon: recipe({
    base: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      cursor: "text",
      userSelect: "none",
      height: "auto",
      gap: "0.5rem",
      paddingBlock: "0.375rem",
      color: theme.mutedForeground,
      fontSize: fontSize.sm,
      lineHeight: "1.42858",
      fontWeight: "500",
      opacity: { [inputGroupScope.within('[data-disabled="true"]')]: 0.5 },
      [select.child("svg")]: { width: "1rem", height: "1rem" },
    },
    variants: {
      align: {
        "inline-start": {
          order: -9999,
          paddingInlineStart: "0.5rem",
          marginInlineStart: {
            ":has(> button)": { base: "-0.3rem", ":has(> kbd)": "-0.3rem" },
            ":has(> kbd)": "-0.15rem",
          },
        },
        "inline-end": {
          order: 9999,
          paddingInlineEnd: "0.5rem",
          marginInlineEnd: {
            ":has(> button)": { base: "-0.3rem", ":has(> kbd)": "-0.3rem" },
            ":has(> kbd)": "-0.15rem",
          },
        },
        "block-start": {
          justifyContent: "flex-start",
          order: -9999,
          width: "100%",
          paddingInline: "0.625rem",
          paddingBlockStart: {
            base: "0.5rem",
            [inputGroupScope.parent(":has(> input)")]: "0.5rem",
          },
        },
        "block-end": {
          justifyContent: "flex-start",
          order: 9999,
          width: "100%",
          paddingInline: "0.625rem",
          paddingBlockEnd: {
            base: "0.5rem",
            [inputGroupScope.parent(":has(> input)")]: "0.5rem",
          },
        },
      },
    },
    defaultVariants: { align: "inline-start" },
  }),
  button: recipe({
    base: {
      display: "flex",
      alignItems: "center",
      boxShadow: { "*": null, base: "none" },
      gap: { "*": null, base: "0.5rem" },
      fontSize: { "*": null, base: fontSize.sm },
      lineHeight: { "*": null, base: "1.42858" },
    },
    variants: {
      size: {
        xs: {
          gap: "0.25rem",
          borderRadius: `calc(${radiusBase.value} - 3px)`,
          height: { "*": null, base: "1.5rem" },
          [ctx.iconSize]: "0.875rem",
          paddingInline: { "*": null, base: "0.375rem" },
        },
        sm: {},
        "icon-xs": {
          borderRadius: `calc(${radiusBase.value} - 3px)`,
          width: { "*": null, base: "1.5rem" },
          height: { "*": null, base: "1.5rem" },
          paddingInlineStart: { "*": null, base: "0" },
          paddingInlineEnd: { "*": null, base: "0" },
          paddingBlock: { "*": null, base: "0" },
        },
        "icon-sm": {
          width: { "*": null, base: "2rem" },
          height: { "*": null, base: "2rem" },
          paddingInlineStart: { "*": null, base: "0" },
          paddingInlineEnd: { "*": null, base: "0" },
          paddingBlock: { "*": null, base: "0" },
        },
      },
    },
    defaultVariants: { size: "xs" },
  }),
  text: css({
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    color: theme.mutedForeground,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    [select.descendant("svg")]: {
      pointerEvents: "none",
      width: "1rem",
      height: "1rem",
    },
  }),
  input: css({
    flex: 1,
    borderWidth: { "*": null, base: "0" },
    borderRadius: { "*": null, base: "0" },
    backgroundColor: { "*": null, base: "transparent" },
    boxShadow: { "*": null, base: "none" },
    paddingInlineStart: {
      [inputGroupScope.parent(':has(> [data-align="inline-start"])')]:
        "0.375rem",
    },
    paddingInlineEnd: {
      [inputGroupScope.parent(':has(> [data-align="inline-end"])')]: "0.375rem",
    },
    paddingBlockStart: {
      [inputGroupScope.parent(':has(> [data-align="block-end"])')]: "0.75rem",
    },
    paddingBlockEnd: {
      [inputGroupScope.parent(':has(> [data-align="block-start"])')]: "0.75rem",
    },
  }),
  textarea: css({
    flex: 1,
    resize: { "*": null, base: "none" },
    borderWidth: { "*": null, base: "0" },
    borderRadius: { "*": null, base: "0" },
    backgroundColor: { "*": null, base: "transparent" },
    boxShadow: { "*": null, base: "none" },
    paddingBlock: { "*": null, base: "0.5rem" },
  }),
}
