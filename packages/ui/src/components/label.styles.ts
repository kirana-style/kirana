import { css } from "@kirana-style/core"
import { controlPeer } from "./field-scope.styles"

export const label = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  userSelect: "none",
  fontSize: "0.875rem",
  lineHeight: "1",
  fontWeight: "500",
  opacity: { [controlPeer.after("[data-rac][data-disabled]")]: 0.5 },
})
