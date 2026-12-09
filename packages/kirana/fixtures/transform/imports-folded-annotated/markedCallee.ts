// The mark covers the outer call; the call that finds its callee is not marked.
export const calleeColor = "coral"
export const made = /* @__PURE__ */ pick()(1)

function pick() {
  return String
}
