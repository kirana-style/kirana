// A style object whose read misses here: its keys were written here, so a style of this module that
// used it would report the read. The importer's styles skip the entry without a word.
const local: Record<string, string> = { surface: "white" }
export const card = { color: local.surfce, padding: "4px" }
export const tone = { plain: "teal" }
