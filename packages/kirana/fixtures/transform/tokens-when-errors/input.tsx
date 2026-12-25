import { css, defineTokens, relation } from "@kirana-style/core"

const menu = relation("menu")

// `when` is an object of conditions.
export const a = defineTokens("a", { x: "1px" }, { variable: true, when: "wide" })
// A condition's value is an object of the tokens' values.
export const b = defineTokens("b", { x: "1px" }, { variable: true, when: { "[data-a]": "2px" } })
// Only a condition the root element can meet: no relation, no container, and a key that is one,
// not a token. A computed key is reported at the call, so the relation's and the token's are one report.
export const c = defineTokens(
  "c",
  { x: "1px" },
  {
    variable: true,
    when: {
      [menu.within(":hover")]: { x: "2px" },
      "@container (min-width: 10rem)": { x: "3px" },
      "not a condition": { x: "4px" },
      [a.x]: { x: "5px" },
    },
  }
)
// A token the group lacks, a group given a value, a value that is no CSS value.
export const d = defineTokens(
  "d",
  { x: "1px", inner: { y: "1px" } },
  { variable: true, when: { "[data-a]": { z: "2px", inner: "3px", x: true } } }
)
// A token that is not a variable has no custom property to set; one beside it that is, is set.
export const e = defineTokens(
  "e",
  { x: "1px", y: { value: "1px", variable: true } },
  { when: { "[data-a]": { x: "2px", y: "2px" } } }
)

export const box = css({ width: a.x, height: b.x, margin: c.x, padding: d.x, gap: e.y, inset: e.x })
