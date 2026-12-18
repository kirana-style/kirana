import { css } from "@kirana-style/core"

// Properties a browser has released before MDN's data names them (D-137): known as any other, in
// camel or kebab case, under a condition, with the grammar of their specification.
const grid = css({
  display: "grid",
  gap: "1rem",
  rowRule: "1px solid currentColor",
  rowRuleColor: { base: "red", ":hover": "blue" },
  columnRuleInset: "0.5rem",
  "rule-break": "intersection",
  fitTolerance: "20%",
  viewTransitionGroup: "nearest",
})

// A misspelt keyword, a value the grammar does not take, a length without its unit and a misspelt
// name are told as they are for a property MDN names.
const wrong = css({
  rowRuleBreak: "nrmal",
  ruleOverlap: "solid",
  fitTolerance: 5,
  rowRuleColour: "red",
})

export const Grid = () => <div sx={[grid, wrong]}>a</div>
