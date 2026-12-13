import { css } from "@kirana-style/core"
import * as t from "./tokens"
import fallback, { clash, deep, fromA, group, looped, own, same } from "./tokens"

// Each name read as a member of the namespace object, then as a named import: the two compile alike.
export const members = css({
  color: t.own,
  backgroundColor: t.fromA,
  borderColor: t.deep,
  outlineColor: t.same,
  caretColor: t.looped,
  accentColor: t.group.fromA,
  columnRuleColor: t.clash,
  textDecorationColor: t.default,
})

export const names = css({
  color: own,
  backgroundColor: fromA,
  borderColor: deep,
  outlineColor: same,
  caretColor: looped,
  accentColor: group.fromA,
  columnRuleColor: clash,
  textDecorationColor: fallback,
})
