import { css } from "@kirana-style/core"

import {
  alpha,
  fontSize,
  radius,
  surface,
  theme,
} from "@workspace/ui/lib/kirana/tokens"
import { fieldScope } from "./field-scope.styles"

export const textarea = css({
  display: "flex",
  fieldSizing: "content",
  minHeight: "4rem",
  width: {
    base: "100%",
    [fieldScope.parent('[data-orientation="responsive"]')]: {
      "@container field-group (min-width: 28rem)": "auto",
    },
  },
  outlineStyle: "none",
  transitionProperty: "color, background-color, border-color",
  transitionDuration: "150ms",
  transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
  cursor: { ":disabled": "not-allowed" },
  opacity: { ":disabled": 0.5 },
  paddingInline: "0.625rem",
  paddingBlock: "0.5rem",
  borderRadius: radius.lg,
  borderWidth: "1px",
  borderStyle: "solid",
  borderColor: {
    base: theme.input,
    ":focus-visible": theme.ring,
    '[aria-invalid="true"]': surface.borderInvalid,
  },
  boxShadow: {
    ":focus-visible": `0 0 0 3px ${alpha.ring50}`,
    '[aria-invalid="true"]': `0 0 0 3px ${surface.ringInvalid}`,
  },
  backgroundColor: {
    base: surface.control,
    ":disabled": surface.controlDisabled,
  },
  fontSize: { base: fontSize.base, "@media (width >= 48rem)": fontSize.sm },
  lineHeight: { base: "1.5", "@media (width >= 48rem)": "1.42858" },
  "::placeholder": { color: theme.mutedForeground },
})
