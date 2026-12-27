import { recipe, relation, select } from "@kirana-style/core"

import { ctx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  font,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

export const toggleScope = relation("toggle", { optional: true })

export const IN_PRESSED_TOGGLE = toggleScope.within('[aria-pressed="true"]')

export const IN_SELECTED_TOGGLE = toggleScope.within("[data-selected]")

export const toggle = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.25rem",
    whiteSpace: "nowrap",
    outlineStyle: "none",
    pointerEvents: { ":disabled": "none" },
    opacity: { ":disabled": 0.5 },
    [ctx.iconSize]: "1rem",
    [select.descendant("svg")]: {
      width: ctx.iconSize,
      height: ctx.iconSize,
      flexShrink: 0,
      pointerEvents: "none",
    },
    borderRadius: radius.lg,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "500",
    transitionProperty: "color, background-color, border-color, box-shadow",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    color: { ":hover": theme.foreground },
    backgroundColor: {
      base: "transparent",
      ":hover": theme.muted,
      '[aria-pressed="true"]': theme.muted,
    },
    borderColor: {
      ":focus-visible": theme.ring,
      '[aria-invalid="true"]': surface.borderInvalid,
    },
    boxShadow: {
      ":focus-visible": {
        base: `0 0 0 3px ${alpha.ring50}`,
        '[aria-invalid="true"]': `0 0 0 3px ${surface.ringInvalid}`,
      },
    },
  },
  variants: {
    variant: {
      default: {},
      outline: {
        borderColor: theme.input,
        borderWidth: "1px",
        borderStyle: "solid",
      },
    },
    size: {
      default: {
        height: "2rem",
        minWidth: "2rem",
        paddingInlineStart: {
          base: "0.625rem",
          ':has([data-icon="inline-start"])': "0.5rem",
        },
        paddingInlineEnd: {
          base: "0.625rem",
          ':has([data-icon="inline-end"])': "0.5rem",
        },
      },
      sm: {
        [ctx.iconSize]: "0.875rem",
        borderRadius: `min(${radius.md}, 12px)`,
        fontSize: `calc(0.8rem * ${font.scale})`,
        lineHeight: "inherit",
        height: "1.75rem",
        minWidth: "1.75rem",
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
        minWidth: "2.25rem",
        paddingInlineStart: {
          base: "0.625rem",
          ':has([data-icon="inline-start"])': "0.5rem",
        },
        paddingInlineEnd: {
          base: "0.625rem",
          ':has([data-icon="inline-end"])': "0.5rem",
        },
      },
    },
  },
  defaultVariants: { variant: "default", size: "default" },
})
