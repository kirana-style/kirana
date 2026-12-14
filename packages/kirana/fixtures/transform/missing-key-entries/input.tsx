import { css, keyframes, mode, recipe, relation } from "@kirana-style/core"

const palette: Record<string, string> = { accent: "teal", small: "sm" }
const space = ["0", "1px", "2px", "4px", "8px", "16px"]
const card = relation("card")

// An index past an array's end, and a member a relation or `mode` lacks: reported at the read.
export const reported = css({
  padding: space[7],
  margin: space[2],
  positionAnchor: card.nmae,
  anchorScope: card.name,
})
export const scheme = recipe({ variants: { scheme: { dark: mode.drak, light: mode.light } } })

// A keyframe skips the declaration, which leaves its frame empty; the frame beside it is whole.
const fade = keyframes({ from: { opacity: palette.opacity }, to: { opacity: 1 } })
export const fading = css({ animationName: fade })

// A recipe's default and a compound variant's selection: the default is gone, and the compound
// variant applies whatever its size is.
export const button = recipe({
  base: { display: "flex" },
  variants: {
    size: { sm: { padding: "1px" }, lg: { padding: "2px" } },
    tone: { quiet: { color: "gray" }, loud: { color: "red" } },
  },
  defaultVariants: { size: palette.smal, tone: "quiet" },
  compoundVariants: [{ size: palette.large, tone: "loud", css: { fontWeight: 700 } }],
})

// Written as meant, a lookup by a helper's parameter, an index in range: not reported.
const at = (index: number) => ({ margin: space[index] })
export const quiet = css(at(9), {
  padding: space[7] ?? undefined,
  positionAnchor: card.nmae ?? undefined,
  top: space[5],
})
export const meant = recipe({
  variants: { size: { sm: { padding: "1px" } } },
  defaultVariants: { size: palette.size ?? undefined },
})
