// An own export over a star's; a chain of stars; a cycle of them; `export * as`.
export const own = "red"
export * from "./a"
export * from "./b"
export * from "./loop"
export * as group from "./a"
