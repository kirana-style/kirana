// An own export over a star's; a chain of stars; a cycle of them; `export * as`.
export const own = "red"
export * from "./a"
export * from "./b"
export * from "./loop"
export * as group from "./a"
// Type-only stars bring types, which the runtime never loads: their module's values add no name.
export type * from "./types"
export type * as kinds from "./types"
