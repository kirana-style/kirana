/**
 * The docs registry's two rows of tabs as this site's switch: a section's tabs, and an install
 * command's package managers, each with its logo.
 */
import type { ComponentProps } from "react"
import { css } from "@kirana-style/core"
import type { PackageManager } from "@kirana-docs/core/package-managers"

import {
  BrandIcon,
  PACKAGE_MANAGER_ICONS,
} from "@workspace/docs-ui/brand-icon.tsx"
import { switchLook } from "@workspace/docs-ui/kit/switch.tsx"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { InstallTabs } from "@workspace/ui/components/docs/install-tabs"
import { MarkdownTabs } from "@workspace/ui/components/docs/markdown-tabs"

const styles = {
  manager: css({ gap: spacing["1.5"] }),
  // Six names outgrow a phone: below `sm` a manager is its logo, and its name is left to a
  // screen reader.
  name: css({
    position: { base: "absolute", [breakpoint.sm]: "static" },
    width: { base: "1px", [breakpoint.sm]: "auto" },
    height: { base: "1px", [breakpoint.sm]: "auto" },
    overflow: { base: "hidden", [breakpoint.sm]: "visible" },
    clipPath: { base: "inset(50%)", [breakpoint.sm]: "none" },
    whiteSpace: "nowrap",
  }),
}

const mark = (manager: PackageManager) => (
  <BrandIcon icon={PACKAGE_MANAGER_ICONS[manager]} size="0.875rem" />
)

export function SiteInstallTabs(props: ComponentProps<typeof InstallTabs>) {
  return (
    <InstallTabs
      {...props}
      mark={mark}
      listSx={switchLook.list}
      tabSx={[switchLook.tab, styles.manager]}
      nameSx={styles.name}
    />
  )
}

export function SiteTabs(props: ComponentProps<typeof MarkdownTabs>) {
  return (
    <MarkdownTabs {...props} listSx={switchLook.list} tabSx={switchLook.tab} />
  )
}
