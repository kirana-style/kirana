import { css } from "@kirana-style/core"

/** One value under one state. */
export const at = (state: string, value: string | number) => ({ [state]: value })

/** What `value` gives under `state`, with a function that puts a value under a state inside it. */
export const under = (state: string, value: (and: (inner: string, value: string | number) => object) => object) => ({
  [state]: value((inner, value) => at(state === ":hover" ? inner : `${inner}-visible`, value)),
})

const unit = (name: string) => (value: number) => `${value}${name}`
export const percent = unit("%")

export const now = Date.now()
const clock = (state: string) => ({ [state]: now })
export const stamped = (state: string) => ({ base: "red", ...clock(state) })

/** An object with one member that does not fold. */
export const checkControl = { display: "grid", color: { base: "black", ...{}, on: stamped(":hover") } }

export const base = css({ display: "grid" })
