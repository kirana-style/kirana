import { css, defineTokens } from "@kirana-style/core"

const ROW = 1.8
const space = defineTokens("space", { x: "4px" })

// `String(x)` of a value known at build time is what `${x}` is: a class, no bridge.
const styles = {
  code: css({ lineHeight: String(ROW) }),
  template: css({ lineHeight: `${ROW}` }),
  token: css({ padding: String(space.x) }),
  empty: css({ content: `"${String()}"` }),
  ignored: css({ opacity: String(0.5, ROW) }),
}

// A constant that holds one goes with the reads folded away.
const LINE = String(ROW * 2)
const loose = css({ lineHeight: LINE })

// Inside a helper the compiler applies, on the helper's arguments.
const line = (value: number) => ({ lineHeight: String(value) })
const fromHelper = css(line(1.5))

// A `String` of the module's own is the author's function.
const own = (String: (value: number) => string) => ({ inlineSize: String(ROW) })
const shadowed = css(own((value) => `${value}rem`))

export function Code({ width, rows }: { width: number; rows: number[] }) {
  return (
    <pre sx={styles.code}>
      <span sx={styles.template} />
      <span sx={styles.token} />
      <span sx={styles.empty} />
      <span sx={styles.ignored} />
      <span sx={loose} />
      <span sx={fromHelper} />
      <span sx={shadowed} />
      {/* Known only at runtime, spread, or an object: bridged, as before. */}
      <span sx={css({ inlineSize: String(width) })} />
      <span sx={css({ blockSize: String(...rows) })} />
      <span sx={css({ lineHeight: new String(ROW) as unknown as string })} />
    </pre>
  )
}
