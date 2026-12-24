// `exactOptionalPropertyTypes` tells a prop left out from one that is `undefined`. A component
// hands its own optional props on as they are, so what it hands them to takes `undefined`.
import { css, cx, props, recipe, type Sx } from "@kirana-style/core"

const button = recipe({
  variants: {
    variant: { default: { color: "white" }, outline: { color: "black" } },
    size: { sm: { height: "1rem" }, lg: { height: "2rem" } },
    loading: { true: { opacity: 0.5 } },
  },
})
const card = recipe({
  slots: ["root", "title"],
  variants: { tone: { quiet: { root: { color: "gray" } } } },
})

declare const own: {
  variant?: "default" | "outline" | null
  size?: "sm" | "lg"
  loading?: boolean
  tone?: "quiet"
  sx?: Sx
}

export const passed = button({
  variant: own.variant,
  size: own.size,
  loading: own.loading,
})
export const slot = card({ tone: own.tone }).root
export const merged = [
  cx(passed, own.sx),
  css(passed, own.sx),
  props(passed, own.sx),
]

// @ts-expect-error an option is still one the recipe has
export const unknownOption = button({ size: "xl" })
// @ts-expect-error a group is still one the recipe has
export const unknownGroup = button({ colour: undefined })
