import { css, defineTheme, media, select } from "@kirana-style/core"
import { alpha, surface, theme } from "./tokens"

// Overrides `primary`: `alpha.primary80` and `surface.glow` are declared again on the element.
export const card = defineTheme(theme, { primary: "oklch(0.8 0.1 40)" })
// Overrides `input` and a nested token: two steps reach `surface.control`.
export const field = defineTheme(theme, { input: "oklch(0.3 0 0)", group: { inner: "red" } })
// States a derived token itself: that value is kept, not declared again.
export const stated = defineTheme(alpha, { primary80: "red" })
export const both = defineTheme(theme, { primary: "blue", ring: "green" })
// One theme over two groups, stating a token and one built from it: the stated value is kept.
export const together = defineTheme({ ...theme, ...alpha }, { primary: "teal", primary80: "red" })
// Overrides a token nothing reads: nothing more to declare.
export const ringOnly = defineTheme(theme, { ring: "pink" })

const styles = {
  button: css({
    backgroundColor: { base: theme.primary, ":hover": alpha.primary80 },
    borderColor: surface.control,
    boxShadow: surface.glow,
    color: alpha.inner50,
    outlineColor: surface.plain,
  }),
  // A token assigned as a key: the tokens that read it are declared again on the same element,
  // under the same conditions.
  keyed: css({ [theme.primary]: { base: "purple", [media("(min-width: 40rem)")]: { ":hover": "orange" } } }),
  // On a pseudo-element and on descendants: declared again on the same box.
  pseudo: css({ "::after": { [theme.input]: "teal" } }),
  descendants: css({ [select.descendant("a")]: { [theme.primary]: "navy" } }),
  // A token no other token reads: nothing more to declare.
  ring: css({ [theme.ring]: "gold" }),
}

export function Card() {
  return (
    <section sx={[card, field, stated, both, ringOnly, together]}>
      <button sx={[styles.button, styles.keyed, styles.pseudo, styles.descendants, styles.ring]} />
    </section>
  )
}
