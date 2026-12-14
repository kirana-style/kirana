import { container, css, defineTokens, keyframes, media, relation, select } from "@kirana-style/core"

// Gone: a constant built by a call the compiler folded to a literal (a `select` target, a
// condition, a relation, an inline token group), read only inside folded styles or by another
// constant that goes. Once the styles are class strings nothing reads the literal, and the build
// is the same without it: the relation is defined by compiling this module, and no class or
// variable is named in what each was written as.
const icon = select.descendant("svg")
const wide = media("(width >= 40rem)")
const narrowCard = container("(max-width: 20rem)", "card")
const at = { wide, narrowCard }
const space = defineTokens("space", { 4: "1rem", 6: "1.5rem" })
const field = relation("field")
const inField = field.within(":focus-within")

export const row = css({
  gap: { base: space[4], [at.wide]: space[6] },
  flexDirection: { [at.narrowCard]: "column" },
  [icon]: { fill: "currentColor" },
  outlineStyle: { [inField]: "solid" },
})

export const Field = () => (
  <div sx={field.anchor}>
    <label sx={row} />
  </div>
)

// Kept: exported, read at runtime, read nowhere, built by a call that acts, or naming a definition
// the build lists for this module from its code (a variable token, keyframes), though the styles
// read it only where it folded.
export const tablet = media("(width >= 48rem)")
const dark = media("(prefers-color-scheme: dark)")
const unread = select.child("li")
const touch = { coarse: media("(pointer: coarse)"), at: now() }
const colors = defineTokens("colors", { ink: "black" }, { variable: true })
const spin = keyframes({ to: { rotate: "1turn" } })

export const panel = css({
  color: { base: colors.ink, [dark]: "white", [tablet]: "navy" },
  zIndex: true ? 1 : touch.at,
  animationName: spin,
})

export const Panel = () => <section sx={panel} data-scheme={dark} />

function now() {
  return Date.now()
}
