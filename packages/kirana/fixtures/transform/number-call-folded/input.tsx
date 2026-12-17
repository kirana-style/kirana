import { css, defineTokens } from "@kirana-style/core"

const ROW = "1.8"
const space = defineTokens("space", { x: "4px" })

// `Number(x)` of a value known at build time is what `+x` is: a class, no bridge.
const styles = {
  code: css({ lineHeight: Number(ROW) }),
  plus: css({ lineHeight: +ROW }),
  hex: css({ zIndex: Number(" 0x10 ") }),
  empty: css({ order: Number() }),
  ignored: css({ opacity: Number("0.5", ROW) }),
}

// A constant that holds one goes with the reads folded away.
const LINE = Number(ROW) * 2
const loose = css({ lineHeight: LINE })

// Inside a helper the compiler applies, on the helper's arguments.
const layer = (value: string) => ({ zIndex: Number(value) + 1 })
const fromHelper = css(layer("4"))

// A `Number` of the module's own is the author's function.
const own = (Number: (value: string) => string) => ({ inlineSize: Number(ROW) })
const shadowed = css(own((value) => `${value}rem`))

export function Code({ level, rows }: { level: string; rows: string[] }) {
  return (
    <pre sx={styles.code}>
      <span sx={styles.plus} />
      <span sx={styles.hex} />
      <span sx={styles.empty} />
      <span sx={styles.ignored} />
      <span sx={loose} />
      <span sx={fromHelper} />
      <span sx={shadowed} />
      {/* Known only at runtime, spread, or a token, which is CSS text: bridged, as before. */}
      <span sx={css({ zIndex: Number(level) })} />
      <span sx={css({ order: Number(...rows) })} />
      <span sx={css({ flexGrow: Number(space.x) })} />
    </pre>
  )
}
