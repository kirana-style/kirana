import { recipe, select } from "@kirana-style/core"

import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

export const badge = recipe({
  base: {
    display: "inline-flex",
    width: "fit-content",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    whiteSpace: "nowrap",
    height: "1.25rem",
    gap: "0.25rem",
    borderRadius: radius["4xl"],
    borderWidth: "1px",
    borderColor: {
      base: "transparent",
      ":focus-visible": theme.ring,
      '[aria-invalid="true"]': theme.destructive,
    },
    paddingInlineStart: {
      base: "0.5rem",
      ':has([data-icon="inline-start"])': "0.375rem",
    },
    paddingInlineEnd: {
      base: "0.5rem",
      ':has([data-icon="inline-end"])': "0.375rem",
    },
    paddingBlock: "0.125rem",
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    fontWeight: "500",
    boxShadow: {
      ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
      '[aria-invalid="true"]': `0 0 0 3px ${surface.ringInvalid}`,
    },
    transitionProperty: "color, background-color, border-color, box-shadow",
    transitionDuration: "150ms",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    [select.child("svg")]: {
      pointerEvents: "none",
      width: "0.75rem",
      height: "0.75rem",
    },
  },
  variants: {
    variant: {
      default: {
        backgroundColor: {
          base: theme.primary,
          ":is(a):hover": alpha.primary80,
        },
        color: theme.primaryForeground,
      },
      secondary: {
        backgroundColor: {
          base: theme.secondary,
          ":is(a):hover": alpha.secondary80,
        },
        color: theme.secondaryForeground,
      },
      destructive: {
        boxShadow: { ":focus-visible": `0 0 0 3px ${surface.ringInvalid}` },
        backgroundColor: {
          base: surface.destructiveSoft,
          ":is(a):hover": alpha.destructive20,
        },
        color: theme.destructive,
      },
      outline: {
        borderColor: theme.border,
        backgroundColor: { ":is(a):hover": theme.muted },
        color: {
          base: theme.foreground,
          ":is(a):hover": theme.mutedForeground,
        },
      },
      ghost: {
        backgroundColor: {
          ":hover": `light-dark(${theme.muted}, ${alpha.muted50})`,
        },
        color: { ":hover": theme.mutedForeground },
      },
      link: {
        color: theme.primary,
        textUnderlineOffset: "4px",
        textDecorationLine: { ":hover": "underline" },
      },
    },
  },
  defaultVariants: { variant: "default" },
})
