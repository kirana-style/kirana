import { css, relation } from "@kirana-style/core"

import { radius } from "@workspace/ui/lib/kirana/tokens"
import { fieldScope } from "./field-scope.styles"

export const toggleGroupScope = relation("toggle-group")

export const toggleGroup = {
  root: css(toggleGroupScope.anchor, {
    display: "flex",
    width: {
      base: "fit-content",
      [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
      [fieldScope.parent('[data-orientation="responsive"]')]: {
        base: "100%",
        "@container field-group (min-width: 28rem)": "auto",
      },
    },
    flexDirection: { base: "row", '[data-orientation="vertical"]': "column" },
    alignItems: { base: "center", '[data-orientation="vertical"]': "stretch" },
    gap: "calc(0.25rem * var(--gap))",
    borderRadius: {
      base: radius.lg,
      '[data-size="sm"]': `min(${radius.md}, 10px)`,
    },
  }),
  item: css({
    flexShrink: 0,
    // The joined edges in logical sides, so the first toggle's corners and border sit at the start
    // of the reading direction, right to left included (UF-009).
    zIndex: { ":focus": 10, ":focus-visible": 10 },
    borderStartStartRadius: {
      '[data-spacing="0"]': { base: "0", ":first-child": radius.lg },
    },
    borderStartEndRadius: {
      '[data-spacing="0"]': {
        base: "0",
        [toggleGroupScope.parent('[data-orientation="horizontal"]')]: {
          ":last-child": radius.lg,
        },
        [toggleGroupScope.parent('[data-orientation="vertical"]')]: {
          ":first-child": radius.lg,
        },
      },
    },
    borderEndStartRadius: {
      '[data-spacing="0"]': {
        base: "0",
        [toggleGroupScope.parent('[data-orientation="horizontal"]')]: {
          ":first-child": radius.lg,
        },
        [toggleGroupScope.parent('[data-orientation="vertical"]')]: {
          ":last-child": radius.lg,
        },
      },
    },
    borderEndEndRadius: {
      '[data-spacing="0"]': { base: "0", ":last-child": radius.lg },
    },
    paddingInlineStart: {
      '[data-spacing="0"]': {
        base: "0.5rem",
        ':has([data-icon="inline-start"])': "0.375rem",
      },
    },
    paddingInlineEnd: {
      '[data-spacing="0"]': {
        base: "0.5rem",
        ':has([data-icon="inline-end"])': "0.375rem",
      },
    },
    borderInlineStartWidth: {
      '[data-spacing="0"]': {
        '[data-variant="outline"]': {
          base: "0",
          ":first-child": "1px",
          [toggleGroupScope.parent('[data-orientation="vertical"]')]: "1px",
        },
      },
    },
    borderTopWidth: {
      '[data-spacing="0"]': {
        '[data-variant="outline"]': {
          [toggleGroupScope.parent('[data-orientation="vertical"]')]: {
            base: "0",
            ":first-child": "1px",
          },
        },
      },
    },
  }),
}
