import { counterStyle, css, defineTokens, keyframes, select } from "@kirana-style/core"

// A page that inlines the stylesheet ends its `<style>` element at the first `</style`, in any
// case. Inside a string or a `url()` the stylesheet writes it `<\/style`, the same text to CSS.
export const quoted = css({
  content: '"</style><script>alert(1)</script>"',
  backgroundImage: 'url("x</Style>.png")',
  listStyleImage: "url(y</STYLE>.png)",
  "--note": '"</style>"',
  "--comment": '"<!-- x -->"',
  quotes: '"</b>" "</i>"',
})
export const conditions = css({
  color: { base: "red", '[title="</style>"]': "blue", '@supports (content: "</style>")': "green" },
  [select.descendant('[data-tip="</style>"]')]: { color: "teal" },
})
export const tokens = defineTokens("copy", { note: '"</style>"' }, { variable: true })
export const fade = keyframes({ to: { content: '"</style>"' } })
export const bullet = counterStyle({ system: "cyclic", symbols: '"</style>"' })
export const reads = css({ content: tokens.note, animationName: fade, listStyleType: bullet })

// Anywhere else the escape would change the tokens: refused.
export const bare = css({ "--raw": "</style>" })
export const value = css({ width: "calc(1px + </STYLE>)" })
export const name = css({ "--a</style>": "1" })
export const attribute = css({ color: { base: "red", "[data-x=</style>]": "blue" } })
export const media = css({ color: { base: "red", "@media screen and </style>": "blue" } })
export const suffix = counterStyle({ system: "cyclic", symbols: '"*"', suffix: "</Style>" })
