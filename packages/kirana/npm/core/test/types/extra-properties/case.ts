// A project types the properties its configuration lists (`extraProperties`) by augmenting
// `ExtraProperties`.
import { css, keyframes } from "@kirana-style/core"

declare module "@kirana-style/core" {
  interface ExtraProperties {
    whiteSpaceTrim:
      | "none"
      | "discard-before"
      | "discard-after"
      | "discard-inner"
    wrapInside: "auto" | "avoid"
  }
}

export const listed = css({
  whiteSpaceTrim: "discard-inner",
  wrapInside: { base: "avoid", ":hover": "auto" },
})
// A keyframe takes CSS and custom properties alone: a listed one, once declared.
export const frames = keyframes({ from: { wrapInside: "avoid" } })
// @ts-expect-error the declared values are the ones a listed property takes
export const wrong = css({ wrapInside: "sometimes" })
// @ts-expect-error a keyframe takes no property the CSS types or `ExtraProperties` do not know
export const unlisted = keyframes({ from: { wrapBefore: "avoid" } })
