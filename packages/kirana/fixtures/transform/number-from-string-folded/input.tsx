import { css } from "@kirana-style/core"

// Each value folds to what JavaScript computes at run time. A string read as a number takes the
// `0x`, `0o` and `0b` forms, is trimmed of JavaScript's white space (a byte order mark is one),
// and is `Infinity` only when spelled so; two strings compare by UTF-16 code units; and only an
// index's own text names an array's element.
const layers = { menu: "0x10", toast: "0b11", dialog: "0o17" }
const imported = "﻿2"

export const menu = css({ zIndex: +layers.menu })
export const toast = css({ zIndex: layers.toast * 1 })
export const dialog = css({ zIndex: layers.dialog - 0 })
export const step = css({ order: imported - 1 })
export const spelled = css({ color: +"inf" > 1 ? "red" : "teal" })
export const infinite = css({ color: +"-Infinity" < 0 ? "navy" : "red" })
export const units = css({ borderColor: "￿" < "\u{10000}" ? "red" : "olive" })
export const index = css({ outlineColor: "01" in ["red", "plum"] ? "red" : "plum" })
