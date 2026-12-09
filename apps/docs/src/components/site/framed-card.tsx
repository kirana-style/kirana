/**
 * The frame every picture card on the site shares: a rounded card with no border, its picture at
 * the card's edge with the same corners, and the words under it on the page itself.
 */
import { css } from "@kirana-style/core"

import { theme } from "@workspace/docs-ui/kit/theme"

export const framed = {
  /** The sheet: the picture above, the words below. */
  card: css({
    display: "grid",
    gridTemplateRows: "auto 1fr",
    overflow: "hidden",
    borderRadius: "1.25rem",
  }),
  /** The corner alone, for a card that already has its border and ground from elsewhere. */
  inset: css({
    overflow: "hidden",
    borderRadius: "1.25rem",
  }),
  /** The picture: rounded as the card is, on a quiet ground. */
  picture: css({
    overflow: "hidden",
    borderRadius: "1.25rem",
    backgroundColor: theme.muted,
  }),
}
