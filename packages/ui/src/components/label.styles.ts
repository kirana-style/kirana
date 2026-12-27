import { css } from "@kirana-style/core"

import { fontSize } from "@workspace/ui/lib/kirana/tokens"
import { controlPeer } from "./field-scope.styles"

export const label = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  userSelect: "none",
  fontSize: fontSize.sm,
  lineHeight: "1",
  fontWeight: "500",
  opacity: { [controlPeer.after("[data-rac][data-disabled]")]: 0.5 },
})
