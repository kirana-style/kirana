import { css, keyframes } from "@kirana-style/core"

import { radius, theme } from "@workspace/ui/lib/kirana/tokens"

const pulse = keyframes({ "50%": { opacity: 0.5 } })

export const skeleton = css({
  backgroundColor: theme.muted,
  animationName: pulse,
  animationDuration: "2s",
  animationIterationCount: "infinite",
  animationTimingFunction: "cubic-bezier(0.4, 0, 0.6, 1)",
  borderRadius: radius.md,
})
