import { css, defineTokens, firstThatWorks } from "@kirana-style/core"

export const t = defineTokens("t", { place: { value: "abs" }, spot: { value: "abs", variable: true } })

// One word near no keyword, in a property that takes no name of the author's own: a warning naming
// what the property takes. The declaration is still written.
export const reported = css({
  position: "abs",
  display: { base: "blockish", ":hover": "inline-blockish" },
  color: "primary",
  accentColor: "brand",
  padding: "tiny",
})

// A name of the author's own, where the grammar takes one.
export const named = css({
  animationName: "abs",
  containerName: "card",
  counterReset: "chapter",
  fontFamily: "Inter",
  gridArea: "sidebar",
  listStyleType: "stars",
  transitionProperty: "opactiy",
  viewTransitionName: "card",
})

// CSS-wide and vendor values, vendor and custom properties, a value that is not one plain word, and
// a keyword a browser has that MDN's grammar lacks.
export const left = css({
  "--place": "abs",
  WebkitLineClamp: "abs",
  WebkitTextSizeAdjust: "abs",
  appearance: "base-select",
  display: "-webkit-box",
  justifyContent: "abs abs",
  overflow: "revert-layer",
  position: "__POSITION__",
  textOrientation: "sideways-right",
  width: "var(--place)",
})

// A token's value, and a fallback, which is how newer CSS is written.
export const read = css({
  position: t.place,
  overflow: t.spot,
  display: firstThatWorks("blockish", "block"),
})
