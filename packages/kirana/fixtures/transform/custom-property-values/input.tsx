import { css, defineTokens, supports } from "@kirana-style/core"

// A custom property holds any value CSS lets it: a block, a list with one in it, a `;` inside
// brackets, and brackets that are text.
const half = defineTokens("half", { sum: "calc(1px + 2px" })
export const t = defineTokens(
  "t",
  { block: "{ a: b; c: d }", branch: "if(media(print): 1px; else: 2px)", list: "[a, (b)]" },
  { variable: true }
)
export const values = css({
  "--block": "{ color: red; margin: 0 !important }",
  "--json": '[1, {"a": "}"}]',
  "--branch": "if(media(print): a; else: b)",
  "--text": '";}!"',
  "--escaped": "a\\;b\\}",
  "--empty": "",
  "--state\\:open": "1",
  "--é": t.block,
  width: `${half.sum})`,
  height: { base: t.branch, [supports("(--a: { b: c; })")]: "1px" },
  gridTemplateColumns: t.list,
})
