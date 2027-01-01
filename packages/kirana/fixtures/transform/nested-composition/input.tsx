import { css, props, recipe, type Sx } from "@kirana-style/core"

// A list in a list is the list written out: what comes later wins, wherever a condition stands.
const red = css({ color: "red", padding: "1px" })
const blue = css({ color: "blue" })
const hover = css({ color: { ":hover": "green" }, margin: "2px" })
const space = css({ padding: "3px" })
const button = recipe({
  base: { color: "black", padding: "9px" },
  variants: {
    size: { sm: { padding: "4px" }, lg: { padding: "8px" } },
    tone: { quiet: { color: "gray" }, loud: { color: "teal" } },
  },
  defaultVariants: { size: "sm" },
})

type Props = { on: boolean; size: "sm" | "lg"; sx?: Sx }

export const nested = ({ on, size, sx }: Props) => (
  <>
    <i sx={[[red, blue], [hover]]} />
    <i sx={[[red, on && blue], hover]} />
    <i sx={[[red, [on && blue, [space]]], on ? [hover, space] : null, sx]} />
    <i sx={[[button({ size: "lg", tone: "quiet" })], blue]} />
    <i sx={[[button({ size }), on && blue], [red, !on && [hover, space]]]} />
    <i {...props([[red, on && blue], hover])} />
  </>
)
export const flat = ({ on, size, sx }: Props) => (
  <>
    <i sx={[red, blue, hover]} />
    <i sx={[red, on && blue, hover]} />
    <i sx={[red, on && blue, space, on && hover, on && space, sx]} />
    <i sx={[button({ size: "lg", tone: "quiet" }), blue]} />
    <i sx={[button({ size }), on && blue, red, !on && hover, !on && space]} />
    <i {...props(red, on && blue, hover)} />
  </>
)
// Nested calls in a function and a class, which run later than the module does.
export function inFunction({ on }: Props) {
  function inner() {
    return props([red, [blue, on && space]])
  }
  return <i {...inner()} />
}
export class InClass {
  static whole = props(red, [blue, space])
  of(on: boolean) {
    return props([[red, on && blue]], hover)
  }
}
