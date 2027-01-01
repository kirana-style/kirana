import { css, defineTheme, defineTokens, keyframes, select, supports } from "@kirana-style/core"

// What a quoted string holds is text: an escaped quote does not end it, and its spaces are its own.
// The same goes for an escaped character and the address of a `url()`. A comment is none of a value.
export const t = defineTokens(
  "t",
  { note: '"a \\"b   c"', open: "'it\\'s'", mode: { light: '"day   1"', dark: '"night   1"' } },
  { variable: true }
)
export const quiet = defineTheme(t, { note: '"d \\"e   f"' })
const half = defineTokens("half", { quote: '"' })
const blink = keyframes({ to: { content: '"\\"   x"' } })

export const values = css({
  content: '"say \\"hi   now"',
  quotes: '"\\""   "\\"" \'\\\'\'   "\'"',
  fontFamily: '"My \\" Font",   serif',
  backgroundImage: "url(data:image/svg+xml;utf8,[a/*b)",
  width: "calc(1px /* don't */ + 2px)",
  color: "red /* brand */",
  animationName: blink,
  "--note": '"a \\"b   c"   d',
})
export const important = css({ content: '"!important; }"' })
export const joined = css({ content: `${half.quote}a   b${half.quote}` })
export const read = css({ content: { base: t.note, ":hover": t.mode } })

export const conditions = css({
  color: {
    base: "black",
    '[title="a   b"]': "red",
    '[title="a b"]': "blue",
    '[title="a\\" b"]': "green",
    '[title="]"]': "pink",
    ':has([title="a   )"])': "teal",
    '@supports (content: "a   b")': "gold",
    '@container style(--x: "a )   b")': "plum",
  },
  height: { [supports('(content: "c   d")')]: "1px" },
  [select.descendant('[title="a   b"]')]: { color: "gray" },
  '::highlight("a   b")': { color: "tan" },
})
