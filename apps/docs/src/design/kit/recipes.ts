import { css } from "@kirana-style/core"

import { pointer } from "./tokens"

/** A card lifted off the page on hover, and at rest. */
export const LIFT =
  "0 1px 2px light-dark(rgb(0 0 0 / 0.04), rgb(0 0 0 / 0.4)), 0 12px 32px -12px light-dark(rgb(0 0 0 / 0.18), rgb(0 0 0 / 0.75))"

export const REST = "0 0 0 0 transparent"

/** On a touch screen, a target at least 44px square. */
export const touchTarget = css({
  minWidth: { [pointer.coarse]: "2.75rem" },
  minHeight: { [pointer.coarse]: "2.75rem" },
})
