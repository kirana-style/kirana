import { css, relation } from "@kirana-style/core"

// Surfaces nest: a dark one inside a light one inside a dark one. A reader takes the tone of the
// nearest surface above it, which `within` cannot say: under it, both tones match (D-136).
const tone = relation("tone")
const dark = tone.nearest('[data-tone="dark"]')
const light = tone.nearest('[data-tone="light"]')

const styles = {
  surface: css(tone.anchor, { padding: "1rem" }),
  // Two states of the nearest surface never meet: no `ambiguous-precedence`, one tier.
  text: css({ color: { base: "black", [dark]: "white", [light]: "black" } }),
  // A state of its own under the read, and the read under a breakpoint.
  link: css({
    textDecoration: { [dark]: { ":hover": "underline" } },
    fontWeight: { "@media (width >= 40rem)": { [dark]: 600 } },
  }),
  // Both states at once match nothing: `unreachable-entry`.
  never: css({ opacity: { [dark]: { [light]: 0 } } }),
  // With no state and no `outside`, the read is `within()`: one atom for both.
  any: css({ margin: { [tone.nearest()]: 0, [tone.within()]: 0 } }),
}

export const Page = () => (
  <section sx={styles.surface} data-tone="dark">
    <section sx={styles.surface} data-tone="light">
      <section sx={styles.surface} data-tone="dark">
        <p sx={[styles.text, styles.never, styles.any]}>
          <a sx={styles.link}>x</a>
        </p>
      </section>
    </section>
  </section>
)
