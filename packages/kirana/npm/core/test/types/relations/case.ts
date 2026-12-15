// A relation's reads are conditions; `nearest()` takes a state, the relations outside it, or both.
import { css, relation } from "@kirana-style/core"

const tone = relation("tone")
const card = relation("card")
const content = relation("content")

export const read = css({
  color: {
    base: "black",
    [tone.within(":hover")]: "gray",
    [tone.nearest('[data-tone="dark"]')]: "white",
    [card.nearest({ outside: content })]: "blue",
    [card.nearest(":hover", { outside: [content, tone] })]: "red",
    [tone.nearest()]: "inherit",
  },
})
// @ts-expect-error `outside` takes relations, not their names
export const named = card.nearest({ outside: "content" })
// @ts-expect-error the options take `outside` alone
export const inside = card.nearest({ inside: content })
// @ts-expect-error a state is a selector string
export const numbered = card.nearest(1)
