// A configuration beside the states it names: building `across` walks the lists, which the compiler
// does not run at build time, so only the author's mark says the call acts on nothing.
export const orientation = {
  horizontal: { base: "[data-orientation=horizontal]", aria: '[aria-orientation="horizontal"]' },
  vertical: { base: "[data-orientation=vertical]", aria: '[aria-orientation="vertical"]' },
}

export const config = {
  exclusive: [["[data-open]", "[data-closed]"]],
  across: /* @__PURE__ */ across(["[data-open]"], ["[aria-expanded=true]"]),
}

function across(...lists: string[][]) {
  const pairs: string[][] = []
  for (const list of lists) for (const other of lists) if (list !== other) pairs.push([...list, ...other])
  return pairs
}
