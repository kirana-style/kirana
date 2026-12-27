import { css, recipe, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  font,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

export const button = recipe({
  base: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    whiteSpace: "nowrap",
    outlineStyle: "none",
    userSelect: "none",
    transitionProperty:
      "color, background-color, border-color, box-shadow, translate",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    pointerEvents: { ":disabled": "none" },
    opacity: { ":disabled": 0.5 },
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    borderWidth: "1px",
    borderStyle: "solid",
    backgroundClip: "padding-box",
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
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
    translate: { ":not([aria-haspopup]):active": "0 1px" },
    borderColor: {
      base: "transparent",
      ":focus-visible": theme.ring,
      '[aria-invalid="true"]': surface.borderInvalid,
    },
    boxShadow: {
      ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
      '[aria-invalid="true"]': `0 0 0 3px ${surface.ringInvalid}`,
    },
  },
  variants: {
    variant: {
      default: {
        backgroundColor: { base: theme.primary, ":hover": alpha.primary80 },
        color: theme.primaryForeground,
      },
      outline: {
        borderColor: surface.outlineBorder,
        backgroundColor: {
          base: surface.outlineBackground,
          ":hover": surface.outlineHover,
          '[aria-expanded="true"]': {
            base: surface.outlineExpanded,
            ":hover": surface.outlineHover,
          },
        },
        color: {
          ":hover": theme.foreground,
          '[aria-expanded="true"]': theme.foreground,
        },
      },
      secondary: {
        backgroundColor: {
          base: theme.secondary,
          ":hover": `color-mix(in oklch, ${theme.secondary}, ${theme.foreground} 5%)`,
          '[aria-expanded="true"]': theme.secondary,
        },
        color: theme.secondaryForeground,
      },
      ghost: {
        backgroundColor: {
          ":hover": surface.hover,
          '[aria-expanded="true"]': {
            base: theme.muted,
            ":hover": surface.hover,
          },
        },
        color: {
          ":hover": theme.foreground,
          '[aria-expanded="true"]': theme.foreground,
        },
      },
      destructive: {
        borderColor: { ":focus-visible": alpha.destructive40 },
        boxShadow: { ":focus-visible": `0 0 0 3px ${surface.ringInvalid}` },
        backgroundColor: {
          base: surface.destructiveSoft,
          ":hover": surface.destructiveSoftHover,
        },
        color: theme.destructive,
      },
      link: {
        color: theme.primary,
        textUnderlineOffset: "4px",
        textDecorationLine: { ":hover": "underline" },
      },
    },
    size: {
      default: {
        height: "2rem",
        gap: "0.375rem",
        paddingInlineStart: {
          base: "0.625rem",
          ':has([data-icon="inline-start"])': "0.5rem",
        },
        paddingInlineEnd: {
          base: "0.625rem",
          ':has([data-icon="inline-end"])': "0.5rem",
        },
      },
      xs: {
        [ctx.iconSize]: "0.75rem",
        borderRadius: {
          base: `min(${radius.md}, 10px)`,
          ':is([data-slot="button-group"] *)': radius.lg,
        },
        fontSize: fontSize.xs,
        lineHeight: "1.33334",
        height: "1.5rem",
        gap: "0.25rem",
        paddingInlineStart: {
          base: "0.5rem",
          ':has([data-icon="inline-start"])': "0.375rem",
        },
        paddingInlineEnd: {
          base: "0.5rem",
          ':has([data-icon="inline-end"])': "0.375rem",
        },
      },
      sm: {
        [ctx.iconSize]: "0.875rem",
        borderRadius: {
          base: `min(${radius.md}, 12px)`,
          ':is([data-slot="button-group"] *)': radius.lg,
        },
        fontSize: `calc(0.8rem * ${font.scale})`,
        lineHeight: "inherit",
        height: "1.75rem",
        gap: "0.25rem",
        paddingInlineStart: {
          base: "0.625rem",
          ':has([data-icon="inline-start"])': "0.375rem",
        },
        paddingInlineEnd: {
          base: "0.625rem",
          ':has([data-icon="inline-end"])': "0.375rem",
        },
      },
      lg: {
        height: "2.25rem",
        gap: "0.375rem",
        paddingInlineStart: {
          base: "0.625rem",
          ':has([data-icon="inline-start"])': "0.5rem",
        },
        paddingInlineEnd: {
          base: "0.625rem",
          ':has([data-icon="inline-end"])': "0.5rem",
        },
      },
      icon: { width: "2rem", height: "2rem" },
      "icon-xs": {
        [ctx.iconSize]: "0.75rem",
        borderRadius: {
          base: `min(${radius.md}, 10px)`,
          ':is([data-slot="button-group"] *)': radius.lg,
        },
        width: "1.5rem",
        height: "1.5rem",
      },
      "icon-sm": {
        borderRadius: {
          base: `min(${radius.md}, 12px)`,
          ':is([data-slot="button-group"] *)': radius.lg,
        },
        width: "1.75rem",
        height: "1.75rem",
      },
      "icon-lg": { width: "2.25rem", height: "2.25rem" },
    },
  },
  defaultVariants: { variant: "default", size: "default" },
})

export const buttonLabel = css({ textBox: "trim-both cap alphabetic" })
