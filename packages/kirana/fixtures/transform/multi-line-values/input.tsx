import { container, css, defineTheme, defineTokens, keyframes, media } from "@kirana-style/core"

// A value, a token and a condition written over several lines are the ones written on one: the same
// class, the same declaration, the same rule.
export const t = defineTokens(
  "t",
  {
    shadow: `
      0 1px 2px rgb(0 0 0 / 0.2),
      0 4px 8px rgb(0 0 0 / 0.1)
    `,
    ease: `cubic-bezier(
      0.2, 0,
      0, 1
    )`,
    ink: {
      light: `oklch(
        0.2 0 0
      )`,
      dark: "white",
    },
    area: { value: "\n  1px\n  ", syntax: "<length>" },
  },
  {
    variable: true,
    when: {
      [`@media
        (prefers-contrast: more)`]: { shadow: "0 0 0\r\n 1px   black" },
    },
  }
)
export const over = defineTheme(t, { shadow: "\n  0 0 0 1px white,\n  0 4px 8px black\n" })
export const line = defineTheme(t, { shadow: "0 0 0 1px white, 0 4px 8px black" })
const spin = keyframes({
  from: {
    transform: `
      rotate(0deg)
      scale(1)
    `,
  },
  to: { transform: "rotate(360deg)\r\n\tscale(2)" },
})

export const lines = css({
  display: "grid\n",
  gridTemplateAreas: `
    "head head"
    "side main"
  `,
  gridTemplateColumns: `
    [start] minmax(0, 1fr)
    [end] 200px
  `,
  backgroundImage: `
    linear-gradient(
      to right,
      red,
      blue
    ),
    url(
      a.png
    )
  `,
  boxShadow: t.shadow,
  transitionTimingFunction: t.ease,
  color: t.ink,
  animationName: spin,
  outline: "1px\tsolid\n red",
  "--list": `
    a
    b
  `,
  width: {
    base: `calc(
      100% - 2rem
    )`,
    [`@media
      (min-width: 600px)
      and (max-width: 900px)`]: "50%",
    [`@supports (
      display: grid
    )`]: "60%",
    [`:is(
      :hover,
      :focus-visible
    )`]: `
      70%
    `,
  },
})
export const line1 = css({
  gridTemplateAreas: '"head head" "side main"',
  gridTemplateColumns: "[start] minmax(0, 1fr) [end] 200px",
  outline: "1px solid red",
  width: {
    base: "calc( 100% - 2rem )",
    "@media (width >= 600px) and (width <= 900px)": "50%",
    ":is( :hover, :focus-visible )": "70%",
  },
})
export const helpers = css({
  height: {
    [media(`
      (min-width: 600px)
      and (max-width: 900px)
    `)]: "1px",
    [container(`card
      (min-width: 20rem)`)]: "2px",
  },
})
