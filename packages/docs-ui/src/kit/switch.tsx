/**
 * The site's switch: every choice between a few views (a package manager, Preview and Source, a
 * framework) is drawn the same way, as a quiet track with the chosen position a plate of the
 * page's white in it. It is the design system's tabs underneath, so the keyboard and the roles
 * are theirs.
 */
import { css } from "@kirana-style/core"

import { TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import type { Sx } from "@workspace/ui/lib/kirana/sx"

import { theme } from "./theme"

/** The switch's look, for a row of tabs another component draws. */
export const switchLook = {
  list: css({
    height: { "*": null, base: "auto" },
    gap: "2px",
    padding: "3px",
    borderRadius: { "*": null, base: "0.625rem" },
    backgroundColor: { "*": null, base: theme.muted },
  }),
  tab: css({
    flex: "none",
    height: { "*": null, base: "1.75rem" },
    paddingInline: { "*": null, base: "0.625rem" },
    paddingBlock: 0,
    borderRadius: { "*": null, base: "0.4375rem" },
    borderColor: { "*": null, base: "transparent" },
    backgroundColor: {
      "*": null,
      base: "transparent",
      "[data-active]": theme.background,
    },
    boxShadow: {
      "*": null,
      base: "none",
      ":focus-visible": `0 0 0 2px ${theme.ring}`,
    },
    fontSize: "0.8125rem",
    // The design system's line under the chosen tab is not drawn: the plate says it.
    "::after": { display: "none" },
  }),
}

export function SwitchList({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof TabsList>, "variant">) {
  return <TabsList {...props} sx={[switchLook.list, sx as Sx]} />
}

export function SwitchTab({
  sx,
  ...props
}: React.ComponentProps<typeof TabsTrigger>) {
  return <TabsTrigger {...props} sx={[switchLook.tab, sx as Sx]} />
}
