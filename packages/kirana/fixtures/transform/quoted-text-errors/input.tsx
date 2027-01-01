import { counterStyle, css, defineTheme, defineTokens, keyframes, media } from "@kirana-style/core"

// A string, a comment or an address left open would take in the rules after it, so each is refused
// where it is written, once. A line break ends a string.
export const t = defineTokens(
  "t",
  { open: '"a', whole: '"a"', mode: { light: '"a"', dark: "b /* c" } },
  { variable: true }
)
export const theme = defineTheme(t, { whole: '"a\nb"' })
const frames = keyframes({ 'from "': { opacity: 0 }, to: { opacity: 1 } })
const narrow = media("(width < 40rem) /* phones")
export const marker = counterStyle({ system: "cyclic", symbols: '"a' })
export const values = css({
  content: '"a\nb"',
  fontFamily: '"Inter',
  width: "1px /* px",
  backgroundImage: "url(it's.png)",
  "--open": '"a',
  "--slash": "a\\",
  quotes: t.open,
  animationName: frames,
  color: { base: "red", '[title="a]': "blue", '[title="a\nb"]': "green" },
  height: { base: "1px", [narrow]: "2px" },
  '::part("a)': { color: "red" },
})
