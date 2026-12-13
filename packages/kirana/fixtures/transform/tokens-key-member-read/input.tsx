import { css, defineTokens, media, select } from "@kirana-style/core"
import { accents, brand, targets } from "./shared"

const ctx = defineTokens("ctx", { highlight: { syntax: "*" } })
const shared = { [ctx.highlight]: "green", plain: "teal" } as const

// A token's key is read back by the same token, as a spread of the object reads it: the value is
// written, not dropped as `undefined`.
export const one = css({ color: shared[ctx.highlight], margin: "1px" })
export const two = css({ [ctx.highlight]: shared[ctx.highlight] })
export const three = css({ color: shared["plain"] })
export const four = css({ ...{ [ctx.highlight]: "green" } })

// Every kind of token key: a nested path of a variable group, from another module, through `in`,
// and inside a function the compiler folds.
const pick = (key: string) => accents[key]
export const nested = css({
  backgroundColor: accents[brand.color.primary],
  color: pick(brand.color.accent),
  opacity: brand.color.accent in accents ? 1 : 0,
})

// A condition or a `select` target reads back the entry written under it.
const wide = media("(min-width: 40rem)")
const table = { [wide]: "2rem" } as const
const at = (key: object) => table[key as keyof typeof table]
export const conditions = css({
  padding: { [wide]: table[wide] },
  gap: { [wide]: at(wide) },
  [select.descendant("svg")]: targets[select.descendant("svg")],
})

// A key the object lacks reads `undefined`, as before: nothing is written for it.
export const missing = css({ color: shared["absent"], margin: "2px" })
