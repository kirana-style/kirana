import { css, relation, select } from "@kirana-style/core"

// A container query is answered for the element a rule styles: under a `select` target the target,
// under a pseudo-element the pseudo-element, whose ancestors include the element carrying the style.
// There the read would find that element's own anchor, so it is refused (D-136).
const tone = relation("tone")
const dark = tone.nearest('[data-tone="dark"]')

const styles = {
  surface: css(tone.anchor),
  icon: css({
    [select.descendant("svg")]: { fill: { base: "black", [dark]: "white" } },
    "::before": { color: { [dark]: "white" } },
    color: { [dark]: "white" },
  }),
  // What it takes: a state that is not a selector, an option it does not know, and a relation
  // outside itself.
  wrong: css({
    color: { [tone.nearest("hover")]: "red" },
    opacity: { [tone.nearest({ inside: tone })]: 0 },
    margin: { [tone.nearest(":hover", { outside: tone })]: 0 },
    padding: { [tone.nearest(":hover", { outside: [tone, "x"] }, 1)]: 0 },
    // An element carrying the anchor reads the one above it (D-101).
    gap: { [tone.nearest(undefined, { outside: [] })]: 0, [tone.nearest(":focus")]: "1px" },
  }),
}

export const Page = () => (
  <div sx={styles.surface} data-tone="dark">
    <button sx={styles.icon}>
      <svg />
    </button>
    <div sx={[styles.surface, styles.wrong]} />
  </div>
)
