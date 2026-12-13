// A `select` target left in the code is the selector it targets, as a condition is its text: a
// descendant `svg`, a child `> svg`. Each way one reaches the written module.
import { css, select } from "@kirana-style/core"
import { slotIcon, wide } from "./targets"

// A constant something at runtime still reads stays, holding the selector.
const svg = select.descendant("svg")
export const icon = css({ [svg]: { fill: "currentColor" } })
console.debug(svg)

// A constant read only by a style stays as well, as a folded condition's does: a bundler drops it.
const label = select.child("span:last-child")
export const truncated = css({ [label]: { overflow: "hidden" } })

// Exported, inside a kept object and array, an argument, a return value, a template, a comparison.
export const link = select.child("a:hover:not([data-disabled])")
export const targets = { icon: select.descendant("svg"), rows: [select.child("li"), select.descendant(".ts-chart__grid")] }
declare function track(target: unknown): void
track(select.descendant('[aria-hidden="true"]'))
export function chartGrid() {
  return select.descendant(".ts-chart__grid")
}
export const described = `targets ${select.child("svg")}`
export const childIsNotDescendant = select.child("svg") === select.descendant("svg")
export const keyed = { [select.descendant("svg")]: { color: "red" } }

// Imported from another module and used as a key, as an imported condition is: both fold from the
// module's source.
export const fromTargets = css({ [slotIcon]: { marginInlineStart: "-0.25rem" }, width: { [wide]: "20rem" } })
