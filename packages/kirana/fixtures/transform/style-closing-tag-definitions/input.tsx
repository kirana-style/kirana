import {
  container,
  css,
  defineTheme,
  defineTokens,
  keyframes,
  media,
  supports,
  viewTransition,
} from "@kirana-style/core"

// A definition's text is written as authored, so outside a quoted string or a `url()` a `</style`
// in it would end the `<style>` element of a page that inlines the stylesheet: each is refused
// where it is written, once. A use of what was refused reports nothing more.
export const t = defineTokens("t", {
  script: { value: "</style><script>x</script>", variable: true },
  inline: "a </STYLE",
  mode: { light: "1px", dark: "</style>" },
  size: { value: "1px", variable: true },
})
export const theme = defineTheme(t, { size: "</Style>" })
const spin = keyframes({ "from, </style>": { opacity: 0 }, to: { opacity: "</style>" } })
const narrow = media("screen and </style>")
const grid = supports("</style>")
const card = container("(width > 1px)", "card</style>")
export const uses = css({
  width: t.inline,
  height: t.script,
  minWidth: t.mode,
  animationName: spin,
  padding: { base: "1px", [narrow]: "2px" },
  margin: { base: "1px", [grid]: "2px", [container("</style>")]: "3px" },
  gap: { base: "1px", [card]: "2px" },
  "::part(label </style>)": { color: "red" },
})
export const fade = viewTransition({ old: { opacity: { base: 1, [narrow]: 0 } } })

// Inside a string each is kept, and the stylesheet writes it `<\/style`.
export const q = defineTokens("q", { note: { value: '"</style>"', variable: true } })
export const quotedTheme = defineTheme(q, { note: "'</style>'" })
const quotedFrames = keyframes({ to: { content: '"</style>"' } })
export const quoted = css({
  content: q.note,
  animationName: quotedFrames,
  color: { base: "red", [supports('(content: "</style>")')]: "blue" },
  "::highlight(\"</style>\")": { color: "teal" },
})
