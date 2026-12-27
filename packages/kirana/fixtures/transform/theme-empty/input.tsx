import { css, defineTheme, defineTokens } from "@kirana-style/core"

const color = defineTokens(
  "color",
  { accent: "blue", ink: "black" },
  { variable: true }
)

// A starter theme with every override left out: no class, no rule.
const starter = defineTheme(color, {})
const brand = defineTheme(color, { accent: "crimson" })

const styles = {
  text: css({ color: color.accent }),
}

export const Alone = () => <p sx={starter}>a</p>
export const Beside = () => <p sx={[starter, styles.text]}>b</p>
export const Set = () => <p sx={[starter, brand, styles.text]}>c</p>
export const Chosen = ({ on }: { on: boolean }) => <p sx={[on && starter, styles.text]}>d</p>
export { brand, starter }
