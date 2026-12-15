import { css, defineTokens } from "@kirana-style/core"

// A number turned into text is what JavaScript makes of it at run time: outside 1e-6 to 1e21 it
// has an exponent, in a template literal, after `+` with a string, as a key and in a function the
// evaluator applies. A number written as a value of its own, in a style or a token, is CSS and is
// written in full, as `<integer>` takes it.
const keyed = { 1e21: "red", 0.0000001: "blue" } as Record<string, string>
const px = (n: number) => `${n}px`

export const layers = defineTokens("layers", { top: 1e21, faint: 0.0000001 })

export const big = css({ fontFamily: `f${1e21}` })
export const small = css({ fontFamily: `f${0.0000001}` })
export const joined = css({ fontFamily: "f" + 1.5e21 })
export const literalKey = css({ color: keyed["1e+21"] })
export const computedKey = css({ outlineColor: { [1e-7]: "navy" }["1e-7"] })
export const width = css({ width: `${1e21}px` })
export const applied = css({ insetInline: px(1e-7) })
export const lineHeight = css({ lineHeight: `${1e21}` })
export const bare = css({ zIndex: 1e21, opacity: 0.0000001 })
export const fromTokens = css({ order: layers.top, flexGrow: layers.faint })
// `z-index: 1e+21` is no `<integer>`, so the browser would drop it: invalid-value says so.
export const stacked = css({ zIndex: `${1e21}` })
