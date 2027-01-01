import {
  container,
  counterStyle,
  css,
  defineTheme,
  defineTokens,
  keyframes,
  media,
  select,
  supports,
} from "@kirana-style/core"

// A `;`, a brace or a bracket with no other would end the declaration or the rule a text is written
// in, and change the ones after it. Each is refused where it is written, once.
export const t = defineTokens(
  "t",
  {
    size: "1px; } b { color: blue",
    open: "calc(1px",
    mode: { light: "1px", dark: "2px }" },
    typed: { value: "1px }", syntax: "<length>" },
    whole: "1px",
  },
  { variable: true, when: { "@media print": { whole: "1px } b {" } } }
)
export const theme = defineTheme(t, { whole: "2px;" })
const frames = keyframes({
  "from { } b": { opacity: 0 },
  to: { opacity: 1, "--a": "x }" },
})
export const marker = counterStyle({ system: "cyclic", symbols: '"a"; }' })
export const values = css({
  "--end": "x; } b { color: blue",
  "--brace": "x }",
  "--open": "(x",
  "--mixed": "(x]",
  "--name: x; } b { --c": "1",
  animationName: frames,
  width: t.size,
  color: {
    base: "red",
    "@media (width > 1px) { b": "blue",
    "@supports (display: grid": "green",
    "[title=a(b]": "pink",
    ":is(.a } b)": "teal",
  },
  height: {
    base: "1px",
    [media("print; b")]: "2px",
    [supports("(display: grid))")]: "3px",
    [container("(width > 1px) {")]: "4px",
  },
  "::part(a) } b": { color: "red" },
})
export const target = css({ [select.descendant("[a=b}]")]: { color: "red" } })
