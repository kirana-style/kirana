// One component's styles in one module: values written in place and read from a token scale, states,
// media and container queries, an animation, a pseudo-element and a recipe with its variants.
import { css, keyframes, recipe } from "@kirana-style/core"
import {
  breakpoint,
  color,
  fontSize,
  radius,
  space,
} from "@kirana-style/preset-scales"

const dark = "@media (prefers-color-scheme: dark)"
const still = "@media (prefers-reduced-motion: reduce)"
const wide = "@container (width >= 32rem)"

const rise = keyframes({
  from: { opacity: 0, transform: "translateY(8px)" },
  to: { opacity: 1, transform: "translateY(0)" },
})

export const root = css({
  position: "relative",
  display: "grid",
  gridTemplateColumns: {
    base: "minmax(0, 1fr)",
    [breakpoint.md]: "auto minmax(0, 1fr) auto",
  },
  gap: { base: space[3], [breakpoint.md]: space[6] },
  containerType: "inline-size",
  padding: { base: space[4], [breakpoint.md]: space[6] },
  borderWidth: "1px",
  borderStyle: "solid",
  borderColor: { base: color.gray[200], [dark]: color.gray[800] },
  borderRadius: radius.lg,
  backgroundColor: { base: "white", [dark]: color.gray[900] },
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.06), 0 8px 24px rgb(0 0 0 / 0.08)",
  animationName: { base: rise, [still]: "none" },
  animationDuration: "240ms",
  animationTimingFunction: "cubic-bezier(0.2, 0, 0, 1)",
})

export const media = css({
  inlineSize: { base: "100%", [breakpoint.md]: "12rem" },
  blockSize: "auto",
  aspectRatio: "4 / 3",
  objectFit: "cover",
  borderRadius: radius.md,
  outline: "1px solid rgb(0 0 0 / 0.1)",
  outlineOffset: "-1px",
})

export const title = css({
  margin: 0,
  fontSize: { base: fontSize.lg, [wide]: fontSize.xl },
  fontWeight: 600,
  lineHeight: 1.25,
  letterSpacing: "-0.01em",
  color: { base: color.gray[900], [dark]: color.gray[50] },
  textWrap: "balance",
})

export const body = css({
  margin: 0,
  fontSize: fontSize.sm,
  lineHeight: 1.6,
  color: { base: color.gray[600], [dark]: color.gray[300] },
  display: "-webkit-box",
  WebkitLineClamp: 3,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
})

export const link = css({
  color: { base: color.blue[700], [dark]: color.blue[300] },
  textDecorationLine: { base: "none", ":hover": "underline" },
  textUnderlineOffset: "3px",
  outline: {
    base: "none",
    ":focus-visible": "2px solid currentColor",
  },
  "::after": {
    content: '""',
    position: "absolute",
    inset: 0,
    borderRadius: "inherit",
  },
})

export const badge = css({
  display: "inline-flex",
  alignItems: "center",
  gap: space[1],
  paddingInline: space[2],
  paddingBlock: "0.125rem",
  borderRadius: "999px",
  fontSize: fontSize.xs,
  fontVariantNumeric: "tabular-nums",
  color: { base: color.green[800], [dark]: color.green[200] },
  backgroundColor: { base: color.green[100], [dark]: color.green[900] },
})

export const button = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    borderRadius: radius.md,
    borderWidth: 0,
    fontWeight: 500,
    cursor: { base: "pointer", ":disabled": "not-allowed" },
    opacity: { base: 1, ":disabled": 0.5 },
    transitionProperty: "background-color, color, scale",
    transitionDuration: { base: "120ms", [still]: "0ms" },
    scale: { base: 1, ":active": 0.98 },
  },
  variants: {
    tone: {
      solid: {
        color: "white",
        backgroundColor: {
          base: color.blue[600],
          ":hover": color.blue[700],
          ":active": color.blue[800],
        },
      },
      quiet: {
        color: { base: color.gray[700], [dark]: color.gray[200] },
        backgroundColor: {
          base: "transparent",
          ":hover": "rgb(0 0 0 / 0.06)",
        },
      },
      danger: {
        color: "white",
        backgroundColor: { base: color.red[600], ":hover": color.red[700] },
      },
    },
    size: {
      sm: {
        height: space[8],
        paddingInline: space[3],
        fontSize: fontSize.xs,
      },
      md: {
        height: space[10],
        paddingInline: space[4],
        fontSize: fontSize.sm,
      },
      lg: {
        height: space[12],
        paddingInline: space[6],
        fontSize: fontSize.base,
      },
    },
  },
  compoundVariants: [
    { tone: "quiet", size: "lg", css: { paddingInline: space[4] } },
  ],
  defaultVariants: { tone: "solid", size: "md" },
})
