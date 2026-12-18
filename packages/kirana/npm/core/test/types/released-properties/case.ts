// A property a browser has released before `csstype` names it is typed from its specification's
// grammar: its keywords are offered, any other string is taken, and conditions nest as elsewhere.
import { css, keyframes } from "@kirana-style/core"

export const rules = css({
  rowRuleColor: "red",
  rowRuleBreak: { base: "intersection", ":hover": "none" },
  rowRuleWidth: "repeat(2, 1px, 2px)",
  rule: "1px solid currentColor",
})
export const frames = keyframes({ from: { rowRuleColor: "transparent" } })
// @ts-expect-error its grammar has no bare number, so a number is not a value of it
export const unitless = css({ fitTolerance: 5 })
// @ts-expect-error a keyframe takes it with the same values
export const frame = keyframes({ from: { rowRuleBreak: 5 } })
