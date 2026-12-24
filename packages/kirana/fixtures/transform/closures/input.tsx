import { css, media } from "@kirana-style/core"
import { at, checkControl, now, percent, stamped, under } from "./core/states"
import * as states from "./core/states"

// A function written in the body of another reads that one's parameters: each call hands on the
// function with the values its own scope held.
const pick = (key: string, value: string) => ({ [key]: value })
const nested = (key: string, value: (and: (value: string) => object) => object) => ({
  [key]: value((value) => pick(key, value)),
})
export const local = css({
  color: { base: "black", ...nested(":hover", (and) => ({ base: "blue", ...and("red") })) },
})

// The same from another module, with a state in a state; two calls keep their own values.
export const imported = css({
  color: { base: "black", ...under(":hover", (and) => ({ base: "blue", ...and(":focus", "red") })) },
  opacity: { base: 1, ...under(":active", (and) => ({ base: 0.9, ...and(":focus", 0.8) })) },
})

// A function that returns a function, called at once and by name.
const scale = (unit: string) => (steps: number, times = 2) => `${steps * times}${unit}`
const rem = scale("rem")
export const curried = css({ width: scale("px")(4), height: rem(1), minHeight: rem(1, 3), maxHeight: percent(50) })

// In a parameter's default it reads the parameters before it. One after it is set only when the
// function is called, so a function that reads it is left to run.
const before = (size: string, read = () => size) => read()
const after = (read = () => size, size = "4px") => read()
export const defaults = css({ gap: before("2px"), padding: after() })

// In a `map` callback it reads the item, the index and the function around them; a parameter of
// its own by the same name is its own; a function expression is one too.
const each = (property: string, values: string[]) =>
  Object.fromEntries(
    values.map((value, index) => [property + index, ((suffix: string) => `${property}${value}${suffix}${index}`)("-")]),
  )
export const mapped = css({ "--first": each("a", ["x", "y"]).a0, "--second": each("a", ["x", "y"]).a1 })
const shadowed = (value: string) =>
  (function (value: string) {
    return value
  })(value + "x") + value
export const own = css({ "--shadowed": shadowed("a") })

// Not folded: the help of a spread says where the compiler stopped, and in which module.
export const stops = [
  css({ color: { base: "black", ...stamped(":hover") } }),
  css({ color: { base: "black", ...states.stamped(":hover") } }),
  css({ ...checkControl }),
  css({ color: { base: "black", ...under(":hover", () => ({ base: now })) } }),
  css({ color: { base: "black", ...under(":hover", (and) => ({ base: Date.now(), ...and })) } }),
  css({ color: { base: "black", ...at(":hover", "red", "blue") } }),
]
const split = (value: string) => (value ? value.split(",") : {})
const listed = { ...at(":hover", "red"), [":focus"]: { deep: split("a") } }
export const binding = css({ color: { ...listed } })
const sheet = { color: Math.random() > 0.5 ? "red" : "blue" }
export const member = css({ ...sheet })
const conditional = { [media("(width >= 40rem)")]: { ":hover": now } }
export const Props = ({ style, tone }: { style: object; tone: string }) => (
  <div sx={[css({ ...style }), css({ ...at(":hover", tone) }), css({ ...conditional })]} />
)

// An `async` function gives a promise, a pattern is not read, and a function handed itself ends.
const later = async () => ({ color: "red" })
const pattern = (value: string) => (({ length }: { length: number }) => length)(value)
const lazily = (value: string) => ({ color: (async () => value)() })
const endless = (itself: any): object => ({ color: itself(itself) })
export const rest = [
  css(later() as never),
  css({ width: pattern("a") }),
  css({ ...lazily("red") }),
  css({ ...endless(endless) }),
]
