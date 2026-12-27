import { css } from "@kirana-style/core"

import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { fieldScope } from "./field-scope.styles"

export const input = css({
  width: {
    base: "100%",
    [fieldScope.parent('[data-orientation="responsive"]')]: {
      "@container field-group (min-width: 28rem)": "auto",
    },
  },
  minWidth: 0,
  outlineStyle: "none",
  transitionProperty: "color, background-color, border-color",
  transitionDuration: "150ms",
  transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  pointerEvents: { ":disabled": "none" },
  cursor: { ":disabled": "not-allowed" },
  opacity: { ":disabled": 0.5 },
  height: "2rem",
  paddingInline: "0.625rem",
  paddingBlock: "0.25rem",
  flex: { ':is([data-slot="button-group"] > *)': "1 1 0%" },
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
  position: {
    ':is([data-slot="button-group"] *)': { ":focus-visible": "relative" },
  },
  borderWidth: "1px",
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
  backgroundColor: {
    base: surface.control,
    ":disabled": surface.controlDisabled,
  },
  fontSize: { base: fontSize.base, "@media (width >= 48rem)": fontSize.sm },
  lineHeight: { base: "1.5", "@media (width >= 48rem)": "1.42858" },
  "::placeholder": { color: theme.mutedForeground },
  "::file-selector-button": {
    display: "inline-flex",
    height: "1.5rem",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: theme.foreground,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
  },
})
