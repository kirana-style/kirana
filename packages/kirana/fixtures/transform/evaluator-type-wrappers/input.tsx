import { css } from "@kirana-style/core"

import { asserted, objectAsserted, unfoldedAsserted, width } from "./wrappers"

type State = { base?: string; aria?: string }

// A wrapper that only TypeScript reads changes nothing about what a function computes: a non-null
// assertion, like `as` and `satisfies`, is read through where an arrow written in place is folded.
const pairs = (state: State, key: string, value: string) => ({ [key]: value, ...(state.aria ? { [state.aria]: value } : {}) })
const each = (build: (value: string) => Record<string, string>) => build("blue")
const whenNested = (state: State) => ({
  ...(state.base ? each((value) => pairs(state, state.base!, value)) : {}),
})
const nonNull = (value: string | undefined) => value!
const objectNonNull = (value: string) => ({ color: value })!
// A body that does not fold stays as it was, whatever wraps it: its value is set at runtime.
const unfoldedNonNull = (value: number) => (void value)!

export const control = css({
  color: { base: "black", ...whenNested({ base: "[data-checked]", aria: '[aria-checked="true"]' }) },
  outlineColor: nonNull("green"),
  borderColor: asserted("red"),
  width,
  letterSpacing: unfoldedNonNull(1),
  wordSpacing: unfoldedAsserted(1),
})
export const plain = css(objectNonNull("navy"))
export const typed = css(objectAsserted("teal"))
