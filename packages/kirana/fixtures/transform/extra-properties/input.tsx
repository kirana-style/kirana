import { css } from "@kirana-style/core"

// `extraProperties` (D-135): properties `mdn-data` does not know yet, listed in the configuration,
// compile as longhands whose values no grammar judges. Their class names hash the property's name,
// as a vendor-prefixed property's do. No shorthand covers a listed property, so `boxShadow` beside
// `boxShadowOffset` neither removes it nor is ordered before it: the tie-break alone places the two.
export const trimmed = css({
  boxShadowOffset: "2px 4px",
  "wrap-after": { base: "avoid", ":hover": "auto", "@media (width >= 40rem)": "avoid-flex" },
  boxShadow: "0 1px 2px black",
})

// The structural check still holds, and a property nobody listed is still unknown; a misspelt
// listed one is named in the help.
export const refused = css({
  wrapAfter: "avoid; color: red",
  wrapBefore: "avoid",
  boxShadowOffsett: "1px 1px",
})
