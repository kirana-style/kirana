/**
 * What kirana.style adds to the docs frame it installs: Bloom's marks and colours, given to the
 * frame's own places for them. Each tab has a colourway by its place in the list (its bud in
 * the bar, the current page's mark in the sidebar, the lead of the breadcrumb), and the frame
 * takes the active tab's accent, so what reads `accent.base` follows the tab.
 */
import type { ReactNode } from "react"
import type { NavItem, PageMeta } from "@kirana-docs/core/types"
import { sectionOf, tabFor } from "@kirana-docs/react/navigation"
import type { LinkedTab } from "@kirana-docs/react/navigation"
import { useDocs } from "@kirana-docs/react/provider"
import { css } from "@kirana-style/core"
import type { Assistant } from "@workspace/ui/components/docs/page-actions"

import { accent, accents, tint } from "@workspace/docs-ui/accent.ts"
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon"
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon"
import ChatGptIcon from "@hugeicons/core-free-icons/ChatGptIcon"
import ClaudeIcon from "@hugeicons/core-free-icons/ClaudeIcon"

import { PANE, field, inkSoft, pane } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import type { IconProps } from "@workspace/docs-ui/kit/icon"
import { alpha, radius, theme } from "@workspace/docs-ui/kit/theme"
import { spacing } from "@workspace/docs-ui/kit/tokens"
import { fontWeight } from "@workspace/docs-ui/kit/typography"
import { wayOfTab } from "@workspace/docs-ui/provider.tsx"
import type { DocsTab } from "@workspace/docs-ui/provider.tsx"

import { TABS } from "@/components/docs-config"
import { pageIcon } from "@/components/site/brands"

const styles = {
  // Each section's mark: a small field in the section's own colourway.
  tabBud: css({
    width: "0.625rem",
    height: "0.625rem",
    borderRadius: "0.1875rem",
    flexShrink: 0,
  }),
  // The mark of the page a reader is on: the same bud, smaller, in place of the frame's own.
  rowBud: css({ borderRadius: "0.1875rem" }),
  crumbBud: css({
    width: "0.75rem",
    height: "0.75rem",
    borderRadius: "0.25rem",
  }),
  logo: css({ display: "inline-flex" }),
  // In the phone's menu, the section a reader is in is washed with its accent, and each section
  // has its glyph on a tile of the same.
  switcher: css({
    backgroundColor: { base: tint(8), ":hover": tint(12) },
  }),
  // The sheet keeps the room the site's sheets have between their parts.
  sheet: css({ gap: "1rem" }),
  switchIcon: css({
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: spacing[7],
    height: spacing[7],
    borderRadius: radius.md,
    backgroundColor: tint(14),
    color: accent.base,
  }),
  // The search palette is a pane: six pixels of glass round it, a hairline of light, one fall.
  searchDialog: css({
    borderRadius: "1rem",
    boxShadow: `0 0 0 6px ${PANE.glass}, 0 0 0 7px ${PANE.edge}, 0 24px 60px -24px rgb(0 0 0 / 0.45)`,
  }),
  // A group's name in the palette, in the site's small capitals.
  searchHeading: css({
    fontSize: "0.6875rem",
    fontWeight: fontWeight.semibold,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
  }),
  // The width control: a quiet square that takes the tab's accent while the page is wide.
  widthToggle: css({
    width: spacing[8],
    height: spacing[8],
    borderRadius: radius.lg,
    borderColor: { base: theme.border, '[aria-pressed="true"]': tint(45) },
    backgroundColor: {
      base: theme.background,
      ":hover": alpha.muted50,
      '[aria-pressed="true"]': tint(12),
    },
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
      '[aria-pressed="true"]': accent.base,
    },
  }),
  // A field is placed in the flow; the table of contents' mark stands beside its list.
  tocMark: css({ position: "absolute" }),
  // The pager's tile is a field in the section's colourway, with a pane on it for the arrow.
  pagerChip: css({
    width: "3.5rem",
    height: "3.5rem",
    borderRadius: "0.75rem",
  }),
  pagerTile: css({
    display: "grid",
    placeItems: "center",
    width: "1.75rem",
    height: "1.75rem",
    borderRadius: "0.5rem",
  }),
}

/** The pane on a pager's tile, with its arrow. */
export function pagerTile(side: "previous" | "next"): ReactNode {
  return (
    <span sx={[pane, styles.pagerTile]}>
      <Icon
        icon={side === "previous" ? ArrowLeft01Icon : ArrowRight01Icon}
        size="0.875rem"
      />
    </span>
  )
}

const tabOf = (tab: LinkedTab | undefined): DocsTab | undefined =>
  TABS.find((entry) => entry.id === tab?.id)

/** A tab's bud, for the bar. */
export function tabMark(tab: LinkedTab): ReactNode {
  return (
    <span
      sx={[field.base, field[wayOfTab(TABS, tabOf(tab))], styles.tabBud]}
      aria-hidden="true"
    />
  )
}

/** A tab's glyph on its tile, for the switcher in the phone's menu. */
export function switcherMark(tab: LinkedTab): ReactNode {
  const own = tabOf(tab)
  return own?.icon ? (
    <span sx={[accents[own.accent], styles.switchIcon]}>
      <Icon icon={own.icon as IconProps["icon"]} size="0.875rem" />
    </span>
  ) : null
}

/** The tab a page is in, by the page's address, and its colourway. */
export function useTabLook(current: string) {
  const { pages } = useDocs()
  const tab = tabOf(tabFor(TABS, sectionOf(pages, current)))
  const way = wayOfTab(TABS, tab)
  return {
    tab,
    way,
    /** For the frame, and the menu drawn outside it: the tab's accent. */
    frameSx: accents[tab?.accent ?? "neutral"],
    sheetSx: [accents[tab?.accent ?? "neutral"], styles.sheet],
    switcherSx: styles.switcher,
    /** For the sidebar: a section's name let down from its colour, and the current page's bud. */
    labelSx: inkSoft[way],
    markSx: [field.base, field[way], styles.rowBud],
    /** For the page: the pager's tiles and the mark in the table of contents. */
    pagerTileSx: [field.base, field[way], styles.pagerChip],
    tocMarkSx: tocMark(way),
    widthToggleSx: styles.widthToggle,
  }
}

/** The mark in a table of contents: a small field in a colourway. */
export const tocMark = (way: Colourway) => [
  field.base,
  field[way],
  styles.tocMark,
]

/** The search palette's own look, the same on every tab. */
export const searchLook = {
  searchDialogSx: styles.searchDialog,
  searchHeadingSx: styles.searchHeading,
}

/** The assistants a page's menu opens it in, each with its logo. */
export const ASSISTANTS: readonly Assistant[] = [
  {
    name: "ChatGPT",
    href: "https://chatgpt.com/?q=",
    icon: <Icon icon={ChatGptIcon} size="1rem" />,
  },
  {
    name: "Claude",
    href: "https://claude.ai/new?q=",
    icon: <Icon icon={ClaudeIcon} size="1rem" />,
  },
]

/** A page's logo in the sidebar, where it documents a product that has one. */
export const sidebarIcon = (item: NavItem): ReactNode => pageIcon(item.href)

/** What leads a page's breadcrumb: its logo, then its tab's bud. */
export function PageLead({ page }: { page: PageMeta }) {
  const { way } = useTabLook(page.href)
  const logo = pageIcon(page.href, "1.375rem")
  return (
    <>
      {logo ? <span sx={styles.logo}>{logo}</span> : null}
      <span sx={[field.base, field[way], styles.crumbBud]} aria-hidden="true" />
    </>
  )
}
