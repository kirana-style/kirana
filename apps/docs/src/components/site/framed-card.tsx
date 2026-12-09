/**
 * The frame every picture card on the site shares: a bordered, rounded sheet with its picture
 * inset inside it, on a hairline of its own. The picture's corners are the card's less the inset,
 * so the two curves stay concentric. The text under a picture keeps its own padding, on top of the
 * card's inset.
 */
import { css } from "@kirana-style/core"

import { theme } from "@workspace/docs-ui/kit/theme"

export const framed = {
  /** The sheet: the picture above, the words below. */
  card: css({
    display: "grid",
    gridTemplateRows: "auto 1fr",
    overflow: "hidden",
    // No frame: a window on the sky, and the words under it on the page itself.
    borderRadius: "1.25rem",
  }),
  /**
   * The inset and the corner alone, for a card that already has its border and ground from elsewhere
   * (the brand page's, which sit on `sectionStyles.bordered`).
   */
  inset: css({
    // No inset: the window is the card's edge, as everywhere on the site.
    overflow: "hidden",
    borderRadius: "1.25rem",
  }),
  /** The picture: rounded concentrically with the card, on a hairline of its own. */
  picture: css({
    overflow: "hidden",
    borderRadius: "1.25rem",
    backgroundColor: theme.muted,
  }),
}
