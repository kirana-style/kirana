/**
 * The site's tokens beyond its type: the design system's scales (`packages/ui/src/lib/kirana`) under
 * the names kirana.style was written with, and the few the design system does not have. Values the
 * design system already holds are re-exported, never copied.
 */
import {
  breakpoint as baseBreakpoint,
  zIndex as baseZIndex,
} from "@workspace/ui/lib/kirana/scales"

export {
  duration,
  shadow,
  space as spacing,
} from "@workspace/ui/lib/kirana/scales"

/**
 * Responsive conditions: the design system's, and `3xl`, which shadcn's own site adds at 1600px.
 * Spelt as the design system spells them: `(min-width: 40rem)` is another condition than its
 * `(width >= 40rem)`, so the site's search lost its width to the dialog's at the same breakpoint.
 */
export const breakpoint = {
  ...baseBreakpoint,
  "3xl": "@media (width >= 100rem)",
} as const

/** Input conditions: `pointer.coarse` is a touch screen, where a target must fit a finger. */
export const pointer = {
  coarse: "@media (pointer: coarse)",
} as const

/** The breakpoints' widths, for `maxWidth` and `width` rather than as conditions. */
export const screen = {
  sm: "40rem",
  md: "48rem",
  lg: "64rem",
  xl: "80rem",
  "2xl": "96rem",
  "3xl": "100rem",
} as const

/** Curves: Tailwind's, and the site's overlay and drawer motion. */
export const easing = {
  linear: "linear",
  in: "cubic-bezier(0.4, 0, 1, 1)",
  out: "cubic-bezier(0, 0, 0.2, 1)",
  inOut: "cubic-bezier(0.4, 0, 0.2, 1)",
  cssOut: "ease-out",
  cssEase: "ease",
  pulse: "cubic-bezier(0.4, 0, 0.6, 1)",
  emphasized: "cubic-bezier(0.22, 1, 0.36, 1)",
  overshoot: "cubic-bezier(0.45, 1.005, 0, 1.005)",
  decelerate: "cubic-bezier(0.32, 0.72, 0, 1)",
} as const

/** Motion preferences, as conditions. */
export const motion = {
  reduce: "@media (prefers-reduced-motion: reduce)",
  safe: "@media (prefers-reduced-motion: no-preference)",
} as const

/** Stacking, the design system's layers with the site's own above them. */
export const zIndex = {
  ...baseZIndex,
  base: "0",
  raised: "10",
  sticky: "20",
  header: "30",
  overlay: "50",
  popover: "50",
  toast: "60",
} as const
