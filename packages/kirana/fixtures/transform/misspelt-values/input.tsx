import { container, css, media, viewTransition } from "@kirana-style/core"

// A colour an edit away from a named one, where the grammar takes a colour: a warning naming it.
export const colours = css({
  color: "gren",
  borderColor: "balck",
  boxShadow: "0 0 0 1px whte",
  // A keyword that is not a colour, a name of the author's own and a known colour are left alone.
  fontWeight: "bold",
  animationName: "gren",
  backgroundColor: "CanvasText",
})

// A media or container feature the browser does not know reads as false, so the rule never
// applies; a keyword its feature does not take, the same.
export const features = css({
  width: { "@media (widht >= 40rem)": "1px" },
  height: { "@media (prefers-color-schem: dark)": "2px" },
  margin: { "@media (hover: hovr)": "3px" },
  padding: { "@container card (min-widht: 30rem)": "4px" },
  opacity: { [media("(prefers-reduced-motion: redcue)")]: 0.5 },
  rowGap: { [container("(inline-sise > 20rem)")]: "6px" },
})

// Known features, prefixed ones, functions and features nothing is near are left alone.
export const known = css({
  width: { "@media (width >= 40rem) and (prefers-reduced-motion: no-preference)": "1px" },
  height: { "@media (-webkit-min-device-pixel-ratio: 2)": "2px" },
  margin: { "@container style(--widht: 1)": "3px" },
  padding: { "@container scroll-state(stuck: tpo)": "4px" },
  opacity: { "@media (brand-new-feature)": 0.5 },
  rowGap: { [media("(any-hover: hover)")]: "6px" },
})

export const transition = viewTransition({
  old: { animationDuration: { base: "150ms", "@media (prefers-reduced-motoin: reduce)": "0s" } },
})

// Two ranges of one feature that no width meets: nothing under the inner key can apply.
export const contradiction = css({
  opacity: { "@media (width < 400px)": { "@media (width >= 800px)": 0.5, "@media (hover: hover)": 0.75 } },
})

// An obsolete property one current property replaces exactly, named as written.
export const obsolete = css({
  gridGap: "1rem",
  "grid-row-gap": "2px",
  pageBreakBefore: "always",
  pageBreakInside: "avoid",
  // Obsolete without one exact replacement, or nonstandard: left alone.
  clip: "rect(0, 0, 0, 0)",
  fontStretch: "condensed",
  boxFlex: 1,
})
