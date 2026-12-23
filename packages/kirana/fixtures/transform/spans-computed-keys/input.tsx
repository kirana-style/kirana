import { css, media } from "@kirana-style/core"

const hover = ":hover"
// Literal computed keys are the author's own: their diagnostics point at them.
export const literal = css({
  display: "grid",
  [":focus"]: { color: "red" },
  width: { [`:active`]: 5, [0]: "1px" },
})
// A key shared through a binding, or built by a helper, is marked where this object writes it; an
// entry spread from another object has no place in this one, so the argument is.
export const shared = css({ [hover]: { color: "red" } })
const wide = media("(width >= 48rem)")
const entries = { [hover]: { color: "red" } }
export const bound = css({ display: "grid", [wide]: { padding: "4px" }, [hover]: "red" })
export const spread = css({ display: "grid", ...entries })
// A style object declared apart from css() still reports at its properties.
const card = { padding: "1px;", margin: { [":hover"]: 3 } }
export const apart = css(card)
