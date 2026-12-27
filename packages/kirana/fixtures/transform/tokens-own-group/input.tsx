import { css, defineTheme } from "@kirana-style/core"

import { font, layer, motion, space, theme } from "./tokens"

// Only the tokens that read the others are named, so what they read, with its conditions, comes with them.
export const title = css({ fontFamily: font.heading, fontSize: font.size.title, padding: space.page })
export const item = css({ backgroundColor: theme.accent, outlineColor: theme.ring, zIndex: layer.menu })
export const busy = css({ animation: motion.spin })

// A theme over `sans` carries the headings below it.
export const serif = defineTheme(font, { sans: "Georgia" })

export const Page = () => (
  <main sx={serif}>
    <h1 sx={title} />
    <li sx={item} />
    <i sx={busy} />
  </main>
)
