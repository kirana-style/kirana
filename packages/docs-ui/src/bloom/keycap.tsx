/**
 * The keycap: the site's card in miniature, a glyph on a white tile in front of a small field.
 * It leads a card that has no picture, and stands for a page in a list of where to go next.
 */
import { css } from "@kirana-style/core"

import { PANE, field, pane, wayOf } from "@workspace/docs-ui/kit/bloom.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import type { IconProps } from "@workspace/docs-ui/kit/icon"

const styles = {
  keycap: css({
    display: "grid",
    placeItems: "center",
    width: "2.75rem",
    height: "2.75rem",
    borderRadius: "0.75rem",
  }),
  keycapTile: css({
    display: "grid",
    placeItems: "center",
    width: "1.75rem",
    height: "1.75rem",
    borderRadius: "0.5rem",
    boxShadow: `0 0 0 2px ${PANE.glass}, 0 6px 12px -6px ${PANE.fall}`,
  }),
}

/** A glyph on a white tile in front of a small field; `of` picks the field's colourway. */
export function Keycap({
  icon,
  of = "",
}: {
  icon: IconProps["icon"]
  /** What the keycap stands for: the same name always takes the same colourway. */
  of?: string
}) {
  return (
    <span sx={[field.base, wayOf(of), styles.keycap]} aria-hidden="true">
      <span sx={[pane, styles.keycapTile]}>
        <Icon icon={icon} size="1rem" />
      </span>
    </span>
  )
}
