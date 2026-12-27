import { css, relation, select } from "@kirana-style/core"

import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { fieldLabelScope, fieldScope } from "./field-scope.styles"

export const fieldLegend = relation("field-legend")

export const fieldGroup = relation("field-group")

export const field = {
  set: css({
    display: "flex",
    flexDirection: "column",
    gap: {
      base: "1rem",
      ':has(> [data-slot="checkbox-group"])': "0.75rem",
      ':has(> [data-slot="radio-group"])': "0.75rem",
    },
  }),
  legend: css(fieldLegend.anchor, {
    marginBottom: "0.375rem",
    fontWeight: "500",
    fontSize: {
      '[data-variant="legend"]': fontSize.base,
      '[data-variant="label"]': fontSize.sm,
    },
    lineHeight: {
      '[data-variant="legend"]': "1.5",
      '[data-variant="label"]': "1.42858",
    },
  }),
  group: css(fieldGroup.anchor, {
    containerType: "inline-size",
    containerName: "field-group",
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: {
      base: "1.25rem",
      [fieldGroup.parent()]: "1rem",
      '[data-slot="checkbox-group"]': "0.75rem",
    },
  }),
  root: css(fieldScope.anchor, {
    display: "flex",
    width: "100%",
    gap: "0.5rem",
    color: { '[data-invalid="true"]': theme.destructive },
    flexDirection: {
      '[data-orientation="vertical"]': "column",
      '[data-orientation="horizontal"]': "row",
      '[data-orientation="responsive"]': {
        base: "column",
        "@container field-group (min-width: 28rem)": "row",
      },
    },
    alignItems: {
      '[data-orientation="horizontal"]': {
        base: "center",
        ':has(> [data-slot="field-content"])': "flex-start",
      },
      '[data-orientation="responsive"]': {
        "@container field-group (min-width: 28rem)": {
          base: "center",
          ':has(> [data-slot="field-content"])': "flex-start",
        },
      },
    },
    [select.child('[role="checkbox"]')]: {
      marginTop: {
        '[data-orientation="horizontal"]': {
          '&:has(> [data-slot="field-content"])': "1px",
        },
        '[data-orientation="responsive"]': {
          "@container field-group (min-width: 28rem)": {
            '&:has(> [data-slot="field-content"])': "1px",
          },
        },
      },
    },
    [select.child('[role="radio"]')]: {
      marginTop: {
        '[data-orientation="horizontal"]': {
          '&:has(> [data-slot="field-content"])': "1px",
        },
        '[data-orientation="responsive"]': {
          "@container field-group (min-width: 28rem)": {
            '&:has(> [data-slot="field-content"])': "1px",
          },
        },
      },
    },
    [select.child(":not([hidden])")]: {
      width: {
        '[data-orientation="vertical"]': "100%",
        '[data-orientation="responsive"]': {
          base: "100%",
          "@container field-group (min-width: 28rem)": "auto",
        },
      },
    },
  }),
  content: css({
    display: "flex",
    flex: 1,
    flexDirection: "column",
    gap: "0.125rem",
    lineHeight: "1.375",
  }),
  label: css(fieldLabelScope.anchor, {
    display: "flex",
    gap: "0.5rem",
    lineHeight: "1.375",
    width: {
      base: "fit-content",
      [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        base: "100%",
        "@container field-group (min-width: 28rem)": "auto",
      },
      ':has(> [data-slot="field"])': "100%",
    },
    flex: {
      [fieldScope.parent('[data-orientation="horizontal"]')]: "auto",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        "@container field-group (min-width: 28rem)": "auto",
      },
    },
    opacity: { [fieldScope.within('[data-disabled="true"]')]: 0.5 },
    flexDirection: { ':has(> [data-slot="field"])': "column" },
    borderRadius: { ':has(> [data-slot="field"])': radius.lg },
    borderWidth: { ':has(> [data-slot="field"])': "1px" },
    borderStyle: { ':has(> [data-slot="field"])': "solid" },
    borderColor: {
      ':has(> [data-slot="field"])': {
        base: theme.border,
        ":has(:focus-visible)": {
          base: theme.ring,
          ":has([data-checked])": surface.checkedSoftBorder,
          ":has([data-selected])": surface.checkedSoftBorder,
          ':has([data-state="checked"])': surface.checkedSoftBorder,
        },
        ":has([data-checked])": surface.checkedSoftBorder,
        ":has([data-selected])": surface.checkedSoftBorder,
        ':has([data-state="checked"])': surface.checkedSoftBorder,
      },
    },
    backgroundColor: {
      ':has(> [data-slot="field"])': {
        ":not(:has(:disabled, [data-disabled])):hover": {
          base: alpha.muted50,
          ":has([data-checked])": surface.checkedSoft,
          ":has([data-selected])": surface.checkedSoft,
          ':has([data-state="checked"])': surface.checkedSoft,
        },
        ":has([data-checked])": surface.checkedSoft,
        ":has([data-selected])": surface.checkedSoft,
        ':has([data-state="checked"])': surface.checkedSoft,
      },
    },
    boxShadow: {
      ':has(> [data-slot="field"])': {
        ":has(:focus-visible)": `0 0 0 3px ${alpha.ring50}`,
      },
    },
    [select.child('[data-slot="field"]')]: { padding: "0.625rem" },
  }),
  title: css({
    display: "flex",
    width: {
      base: "fit-content",
      [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        base: "100%",
        "@container field-group (min-width: 28rem)": "auto",
      },
    },
    flex: { [fieldScope.parent('[data-orientation="horizontal"]')]: "auto" },
    alignItems: "center",
    gap: "0.5rem",
    fontSize: fontSize.sm,
    lineHeight: "1.375",
    fontWeight: "500",
    opacity: { [fieldScope.within('[data-disabled="true"]')]: 0.5 },
  }),
  description: css({
    textAlign: "start",
    color: theme.mutedForeground,
    fontSize: fontSize.sm,
    lineHeight: "1.5",
    fontWeight: "400",
    textWrap: {
      [fieldScope.within(
        ':has([data-orientation="horizontal"]:not([data-scope="progress"]))'
      )]: "balance",
    },
    marginTop: {
      [fieldLegend.after('[data-variant="legend"]')]: "calc(0.375rem * -1)",
      ":nth-last-child(2)": "calc(0.25rem * -1)",
      ":last-child": "0",
    },
    [select.child("a")]: {
      textDecorationLine: "underline",
      textUnderlineOffset: "4px",
    },
    [select.child("a:hover")]: { color: theme.primary },
  }),
  separator: css({
    position: "relative",
    marginBlock: "calc(0.5rem * -1)",
    height: "1.25rem",
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
  }),
  separatorLine: css({ position: "absolute", inset: 0, top: "50%" }),
  separatorContent: css({
    position: "relative",
    marginInline: "auto",
    display: "block",
    width: "fit-content",
    backgroundColor: theme.background,
    paddingInline: "0.5rem",
    color: theme.mutedForeground,
  }),
  error: css({
    color: theme.destructive,
    fontSize: fontSize.sm,
    lineHeight: "1.42858",
    fontWeight: "400",
  }),
  errorList: css({
    marginInlineStart: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    listStyleType: "disc",
  }),
}
