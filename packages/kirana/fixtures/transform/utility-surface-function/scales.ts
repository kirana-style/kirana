import { defineTokens } from "@kirana-style/core"

export const font = defineTokens("font", { scale: "1" }, { variable: true })
export const fontSize = defineTokens("fontSize", {
  sm: `calc(0.875rem * ${font.scale})`,
})
export const space = defineTokens("space", { 1: "0.25rem" })
/** A text size between the scale's steps, on the scale. */
export const fontSizeOf = (size: string) => `calc(${size} * ${font.scale})`
export const nothing = (size: string) => ({ size })
export const notAFunction = "1rem"
