


import { accent, brand, ink, muted, unread, quiet, shade, type accent as Accent } from "./palette"
import type { ink as Ink } from "./palette"

// Read by no style first: held back, then reported once a style reads it.
export const raw = accent
console.log(quiet)

// Two stars bring `accent` with different values, so the barrel exports neither: reported where it
// is imported, and at each read of the namespace.
export const named = ""
export const members = ""

// One binding both ways, equal values, or a type in one module and a value in the other: one value.
export const settled = "k50_mjaJ k4U_jWjM k3B_R6c3 k58_mjaJ"

// No module exports these: undefined, and nothing makes them ambiguous.
export const missing = ""

export type Names = Accent | Ink
