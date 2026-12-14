import { css } from "@kirana-style/core"

export const box = css({
  // A query and its negation never match together: neither is reported.
  color: { base: "black", "@media (hover: hover)": "red", "@media not (hover: hover)": "blue" },
  // `not all and (…)` negates the whole query, and ranks as `(width < 600px)`, below the min-width query.
  margin: { base: "0", "@media not all and (min-width: 600px)": "1px", "@media (min-width: 600px)": "2px" },
  display: { base: "block", "@supports (display: grid)": "grid", "@supports not (display: grid)": "flex" },
  gap: { "@container card (orientation: portrait)": "1rem", "@container card not (orientation: portrait)": "2rem" },
  // Without hover both of these match: still reported.
  padding: { base: "0", "@media not (hover: hover)": "1px", "@media (hover: none)": "2px" },
})
