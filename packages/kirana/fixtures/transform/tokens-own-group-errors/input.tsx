import { css, defineTokens } from "@kirana-style/core"

// The binding holds nothing until the call that defines it returns.
export const a = defineTokens(
  "a",
  { w: "1px", x: "1px", y: a.x, z: { light: a.x, dark: "2px" } },
  { variable: true, when: { "[data-a]": { x: a.w } } }
)
// A derived token has a name of its own, and reads only tokens the values have.
export const b = defineTokens("b", { x: "1px" }, (tokens) => ({ x: "2px", y: tokens.x, z: tokens.w }), { variable: true })
// A function returns an object, known at build time.
export const c = defineTokens("c", { x: "1px" }, () => "2px")
export const d = defineTokens("d", { x: "1px" }, () => ({ y: window.name }), { variable: true })
export const e = defineTokens("e", { x: "1px" }, async () => ({ y: "2px" }))
export const f = defineTokens("f", { x: "1px" }, { variable: true, when: () => ({ "[data-a]": { x: window.name } }) })
export const g = defineTokens("g", { x: "1px" }, { variable: true, when: () => "2px" })
export const h = defineTokens("h", { x: "1px" }, (tokens) => ({ y: tokens.x.missing.deep }), { variable: true })
export const k = defineTokens("k", { x: "1px", y: window.name ? "2px" : "3px" }, { variable: true })
// Two tokens that read each other, and one that reads itself, have no value in CSS.
export const i = defineTokens(
  "i",
  { x: "1px", y: "2px", w: "3px" },
  (tokens) => ({ z: tokens.y }),
  {
    variable: true,
    when: (tokens) => ({
      "[data-a]": { x: tokens.y, y: tokens.x },
      "[data-b]": { y: tokens.z },
      "[data-c]": { w: `calc(${tokens.w} * 2)` },
    }),
  }
)
// A token whose own value is refused takes no other.
export const j = defineTokens("j", { x: "</style>", y: "1px" }, { variable: true, when: { "[data-a]": { x: "2px", y: "3px" } } })

export const box = css({
  width: a.x,
  height: b.y,
  margin: c.x,
  padding: d.x,
  gap: e.x,
  inset: f.x,
  top: g.x,
  left: h.x,
  right: i.x,
  bottom: i.z,
  rowGap: j.y,
  columnGap: k.x,
})
