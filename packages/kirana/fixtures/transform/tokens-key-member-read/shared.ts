import { defineTokens, select } from "@kirana-style/core"

export const brand = defineTokens("brand", { color: { primary: "navy", accent: "teal" } }, { variable: true })

// A table keyed by tokens, read in another module.
export const accents = { [brand.color.primary]: "white", [brand.color.accent]: "black" } as const

// A table keyed by a contextual target.
export const targets = { [select.descendant("svg")]: { fill: "red" } } as const
