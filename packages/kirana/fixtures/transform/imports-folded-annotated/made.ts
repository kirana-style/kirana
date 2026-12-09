export const madeColor = "teal"
export const registry = /* @__PURE__ */ new Map([["teal", 1]])
export const counted = /* #__PURE__ */ count(["teal"])

function count(list: string[]) {
  let total = 0
  for (const item of list) total += item.length
  return total
}
