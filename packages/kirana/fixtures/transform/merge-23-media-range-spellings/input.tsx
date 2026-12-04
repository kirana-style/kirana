import { container, css, media } from "@kirana-style/core"

// One breakpoint spelt two ways is one condition: the later argument replaces the earlier (KF-175).
export const dialog = css(
  { maxWidth: { base: "100%", "@media (width >= 40rem)": "24rem" } },
  { maxWidth: { "@media (min-width: 40rem)": "44rem" } }
)

// The other range spellings, and a feature's spacing, come to the same form.
export const ranges = css(
  {
    color: { "@media (max-width:48rem)": "red" },
    paddingTop: { "@media (40rem <= width)": "1rem" },
    paddingBottom: { "@media (hover:hover) and (min-resolution: 2dppx)": "1rem" },
  },
  {
    color: { [media("(width <= 48rem)")]: "blue" },
    paddingTop: { "@media (width>=40rem)": "2rem" },
    paddingBottom: { "@media (hover: hover) and (resolution >= 2dppx)": "2rem" },
  }
)

// A container's query too; a prefixed feature and a two-sided range keep their spelling.
export const card = css(
  { gap: { "@container card (min-inline-size: 30rem)": "1rem" } },
  { gap: { [container("(inline-size >= 30rem)", "card")]: "2rem" } },
  { margin: { "@media (-webkit-min-device-pixel-ratio: 2)": "0", "@media (40rem < width < 60rem)": "1px" } }
)
