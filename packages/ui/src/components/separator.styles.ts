import { css } from "@kirana-style/core"

import { theme } from "@workspace/ui/lib/kirana/tokens"

export const separator = css({
  display: "block",
  flexShrink: 0,
  borderWidth: 0,
  margin: 0,
  backgroundColor: theme.border,
  height: { '[data-orientation="horizontal"]': "1px", ":is(hr)": "1px" },
  width: {
    '[data-orientation="horizontal"]': "100%",
    ":is(hr)": "100%",
    '[data-orientation="vertical"]': "1px",
  },
  alignSelf: { '[data-orientation="vertical"]': "stretch" },
})
