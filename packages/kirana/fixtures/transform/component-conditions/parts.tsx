import { css, type Sx } from "@kirana-style/core"

// What Separator sets only under a condition (alignSelf, borderColor, a custom property), with a
// default of its own (width), and on a pseudo-element.
const separator = css({
  alignSelf: { '[data-orientation="vertical"]': "stretch" },
  borderColor: { ":hover": "black", ":focus-visible": "blue", '[aria-invalid="true"]': "red" },
  "--gap": { "@media (min-width: 48rem)": "2px" },
  width: { base: "1px", "@media (min-width: 48rem)": "2px" },
  "::after": { color: { ":hover": "blue" } },
})

export function Separator({ sx }: { sx?: Sx }) {
  return <div sx={[separator, sx]} />
}

const tones = { warm: css({ color: { ":hover": "orange" } }), cool: css({ color: { ":hover": "blue" } }) }

/** Its own styles are only known at runtime. */
export function Loose({ tone, sx }: { tone: "warm" | "cool"; sx?: Sx }) {
  return <div sx={[tones[tone], sx]} />
}
