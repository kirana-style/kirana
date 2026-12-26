import { css, defineTheme } from "@kirana-style/core"

import { face, font, halo, palette, ui } from "./tokens"

// Sets `sans`, which `heading` reads until the page asks for serif headings: `heading` is declared
// again on the theme's element, and again under the condition with the value it has there.
export const brand = defineTheme(face, { sans: "Inter, sans-serif" })
// Sets `serif`, which only the condition's value reads.
export const editorial = defineTheme(face, { serif: "Lora, serif" })
// Sets `primary`: `ring`, `glow` and `edge` read it under a condition, `soft` two steps away.
export const accent = defineTheme(palette, { primary: "crimson" })
// States `ring` itself: that value is kept under every condition.
export const stated = defineTheme({ ...palette, ...ui }, { muted: "teal", ring: "red" })

const styles = {
  title: css({ fontFamily: font.heading }),
  field: css({ outlineColor: ui.ring, boxShadow: ui.glow, borderColor: ui.edge, backgroundColor: halo.soft }),
  // A token assigned as a key: what reads it is declared again on the same box, per condition too.
  keyed: css({ [palette.muted]: { base: "purple", ":hover": "orange" } }),
  pseudo: css({ "::after": { [face.serif]: "Lora, serif" } }),
}

export function Page() {
  return (
    <main sx={[brand, editorial, accent, stated]}>
      <h1 sx={styles.title} />
      <input sx={[styles.field, styles.keyed, styles.pseudo]} />
    </main>
  )
}
