import { css } from "@kirana-style/core"

export const ANCHOR_WIDTH =
  "var(--anchor-width, var(--trigger-width, var(--reference-width, var(--reka-popper-anchor-width, var(--bits-floating-anchor-width)))))"

export const AVAILABLE_HEIGHT =
  "var(--available-height, var(--reka-popper-available-height, var(--bits-floating-available-height, var(--uisdk-available-height, 100dvh))))"

export const AVAILABLE_WIDTH =
  "var(--available-width, var(--reka-popper-available-width, var(--bits-floating-available-width, var(--uisdk-available-width))))"

export const TRANSFORM_ORIGIN =
  "var(--transform-origin, var(--trigger-anchor-point, var(--reka-popper-transform-origin, var(--bits-floating-transform-origin))))"

export const popupMotion = css({
  transitionDuration: "100ms",
  transitionTimingFunction: "ease",
  animationDuration: "100ms",
  animationTimingFunction: "ease",
  opacity: { base: 1, "[data-starting-style]": 0, "[data-ending-style]": 0 },
  scale: {
    base: 1,
    "[data-starting-style]": 0.95,
    "[data-ending-style]": 0.95,
  },
  transformOrigin:
    "var(--transform-origin, var(--trigger-anchor-point, var(--reka-popper-transform-origin, var(--bits-floating-transform-origin))))",
  transitionProperty: "opacity, scale, translate",
  translate: {
    base: "0",
    "[data-starting-style]": {
      base: "0",
      '[data-side="top"]': "0 0.5rem",
      '[data-side="bottom"]': "0 calc(0.5rem * -1)",
      '[data-side="left"]': "0.5rem 0",
      '[data-side="right"]': "calc(0.5rem * -1) 0",
      '[data-side="inline-start"]': {
        base: "0.5rem 0",
        ":dir(rtl)": "calc(0.5rem * -1) 0",
      },
      '[data-side="inline-end"]': {
        base: "calc(0.5rem * -1) 0",
        ":dir(rtl)": "0.5rem 0",
      },
    },
  },
})

export const modalMotion = css({
  transitionDuration: "100ms",
  transitionTimingFunction: "ease",
  animationDuration: "100ms",
  animationTimingFunction: "ease",
  opacity: { base: 1, "[data-starting-style]": 0, "[data-ending-style]": 0 },
  scale: {
    base: 1,
    "[data-starting-style]": 0.95,
    "[data-ending-style]": 0.95,
  },
  transitionProperty: "opacity, scale",
})

export const backdropMotion = css({
  transitionProperty: "opacity",
  transitionDuration: "100ms",
  transitionTimingFunction: "ease",
  animationDuration: "100ms",
  animationTimingFunction: "ease",
  opacity: { base: 1, "[data-starting-style]": 0, "[data-ending-style]": 0 },
})
