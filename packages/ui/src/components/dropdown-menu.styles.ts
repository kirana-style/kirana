import { css } from "@kirana-style/core"

import { menuCtx } from "@workspace/ui/lib/kirana/context"
import { alpha, theme } from "@workspace/ui/lib/kirana/tokens"
import { dropdownMenuScope } from "./scope.styles"

export const dropdownMenu = {
  content: css(dropdownMenuScope.anchor, {
    width:
      "var(--anchor-width, var(--trigger-width, var(--reference-width, var(--reka-popper-anchor-width, var(--bits-floating-anchor-width)))))",
    minWidth: "8rem",
    padding: "0.25rem",
    overflowY: { "[data-ending-style]": "hidden" },
  }),
  subContent: css({
    width: "auto",
    minWidth: "96px",
    padding: "0.25rem",
    overflowY: { "[data-ending-style]": "hidden" },
    boxShadow: `0 0 0 1px ${alpha.foreground10}, 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`,
  }),
  subTrigger: css({
    backgroundColor: { "[data-popup-open]": menuCtx.highlight },
    color: { "[data-popup-open]": theme.accentForeground },
  }),
  subTriggerIcon: css({
    marginInlineStart: "auto",
    rotate: { ":dir(rtl)": "180deg" },
  }),
}
