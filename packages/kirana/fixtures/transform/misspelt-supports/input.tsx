import { css, supports, viewTransition } from "@kirana-style/core"

// A supports feature the browser does not know reads as false, so the rule never applies: a
// misspelt property, a keyword its property does not take, or a misspelt function.
export const misspelt = css({
  display: { "@supports (dispaly: grid)": "grid" },
  gap: { "@supports (display: gird)": "1rem" },
  width: { "@supports selctor(:has(> img))": "50%" },
  height: { [supports("(heigth: 100dvh)")]: "100dvh" },
  // Read through `not`, `and`, `or` and nested groups.
  opacity: { "@supports (display: grid) and (not (backdrop-filtre: blur(1px)))": 0.5 },
  rowGap: { "@supports font-tec(color-COLRv1) or (font-format(woff2))": "2px" },
})

export const transition = viewTransition({
  old: { animationDuration: { base: "150ms", "@supports (animation-timline: scroll())": "0s" } },
})

// Known features, custom and prefixed properties, a function's arguments and names nothing is
// near are left alone.
export const known = css({
  display: { "@supports (display: grid) and (not (display: inline-grid))": "grid" },
  height: { [supports("(height: 100dvh)")]: "100dvh" },
  width: { "@supports (--accnt: gird)": "1px" },
  margin: { "@supports (-webkit-touch-callout: none)": "2px" },
  padding: { "@supports selector(:has(> img:hovr))": "3px" },
  opacity: { "@supports (brand-new-property: auto)": 0.5 },
  rowGap: { "@supports font-tech(color-COLRv1) and at-rule(@position-try)": "4px" },
})
