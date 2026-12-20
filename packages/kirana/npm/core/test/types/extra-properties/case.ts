// A project types the properties its configuration lists (`extraProperties`) by augmenting
// `ExtraProperties`.
import { css, keyframes } from "@kirana-style/core"

declare module "@kirana-style/core" {
  interface ExtraProperties {
    boxShadowOffset: "none" | `${number}px ${number}px`
    wrapAfter: "auto" | "avoid" | "avoid-line" | "avoid-flex" | "line" | "flex"
  }
}

export const listed = css({
  boxShadowOffset: "2px 4px",
  wrapAfter: { base: "avoid", ":hover": "auto" },
})
// A keyframe takes CSS and custom properties alone: a listed one, once declared.
export const frames = keyframes({ from: { wrapAfter: "avoid" } })
// @ts-expect-error the declared values are the ones a listed property takes
export const wrong = css({ wrapAfter: "sometimes" })
// @ts-expect-error a keyframe takes no property the CSS types or `ExtraProperties` do not know
export const unlisted = keyframes({ from: { wrapBefore: "avoid" } })
