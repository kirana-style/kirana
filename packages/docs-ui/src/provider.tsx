/**
 * What the layout needs from the app, handed down once: how to render a link
 * (an app's router decides what a docs href maps to), how to search, and the
 * site's data. Keeps every docs-ui component free of app imports.
 */
import { createContext, useContext } from "react"
import type { SearchHit } from "@workspace/docs-core/search.ts"
import type { NavGroup, PageMeta } from "@workspace/docs-core/types.ts"
import type { Sx } from "@workspace/ui/lib/kirana/sx"

import type { AccentName } from "./accent.ts"
import type { Colourway } from "./kit/bloom.ts"

export type LinkComponent = React.ComponentType<
  {
    href: string
    sx?: Sx
    children?: React.ReactNode
  } & Omit<React.ComponentProps<"a">, "href" | "sx" | "children">
>

/** A top-level tab of the docs: a set of sections, one accent. */
export type DocsTab = {
  id: string
  label: string
  /** Where the tab goes: its first page. */
  href: string
  /** `sections.json` slugs the tab owns, in sidebar order. */
  sections: readonly string[]
  accent: AccentName
  icon?: unknown
}

/**
 * A set of tabs with a chrome of its own: the pages in its tabs' sections show these tabs alone,
 * and its badge beside the logo where the others say "Docs".
 */
export type DocsTabGroup = {
  id: string
  /** Beside the logo, in place of "Docs". */
  badge: string
  tabs: readonly DocsTab[]
}

export type DocsConfig = {
  Link: LinkComponent
  nav: readonly NavGroup[]
  pages: readonly PageMeta[]
  tabs: readonly DocsTab[]
  /**
   * Tab sets apart from `tabs`, each with its badge: a second product documented under the same
   * URLs. A page in one of a group's sections gets that group's tabs; every other page gets `tabs`.
   */
  tabGroups?: readonly DocsTabGroup[]
  search: (query: string) => readonly SearchHit[]
  /**
   * Loads what `search` reads, when a site keeps its records out of the first page load. Search
   * calls it when it opens, or when the pointer reaches its trigger, and renders again once it
   * resolves.
   */
  loadSearch?: () => Promise<unknown>
  /** Client-side navigation to a docs href, hash included. */
  navigate: (href: string) => void
  /** Origin the markdown twins live under, for the copy-page menu. */
  siteUrl: string
  /** The product's name, as assistants are told what a page belongs to. */
  siteName: string
  /**
   * A logo for a docs page, if it has one — a framework's or a bundler's. The
   * sidebar and links in tables show it beside the page's name.
   */
  pageIcon?: (href: string, size?: string) => React.ReactNode
  /** Under the table of contents on every page: a sponsor slot, a notice. */
  railFooter?: React.ReactNode
  /** Pinned under the sidebar's list, outside its scroll. */
  sidebarFooter?: React.ReactNode
  /** Above the sidebar's list, outside its scroll, for the active tab (its id): a framework picker. */
  sidebarHeader?: (tab: string | undefined) => React.ReactNode
  /**
   * Where an item's live preview is served, for `<!-- ::preview item="…" -->`: a page that shows
   * the item alone, framed on the docs page, in a combination when the page names one. Without
   * it, the embed says it has no preview.
   */
  previewSrc?: (item: string, combination?: string) => string
  /**
   * What a preview's address adds once the page has hydrated (`preset=…`): the page's own design
   * for its frames while the reader has none saved. Read in the browser only.
   */
  frameQuery?: () => string
  /**
   * The framework-and-base pairs a component can be shown in (`{ id: "react/base", label: "Base
   * UI" }`), in the order they are shown. A tab group whose headings are their labels follows
   * the reader's choice.
   */
  combinations?: readonly DocsCombination[]
  /**
   * Of the combinations an item has (their ids), the one shown while the reader has chosen none.
   * Default: the first.
   */
  defaultCombination?: (ids: readonly string[]) => string | undefined
  /** Where an item's registry document is served, for the code panel (`::component-code`). */
  registryItem?: (name: string) => string
  /** Which of an item's flattened builds the code panel shows (the design's style). */
  codeStyle?: string
  /**
   * Where a demo's code is served, as a project writes it, for the panel under its preview
   * (`{ "<framework>/<base>": source | { <icon library>: source } }`). Without it, a preview
   * shows no code.
   */
  demoCode?: (item: string) => string
  /** Which icon library's code a demo that draws icons shows (the design's). */
  iconLibrary?: string
  /** The page on right to left, which a right-to-left demo's code links. */
  rtlGuide?: string
}

/**
 * A framework and base a page can show: its id (`vue/reka`), its label in a tab group (`Vue · Reka
 * UI`), and, for the page's base switch, its framework and its base's own name.
 */
export type DocsCombination = {
  id: string
  label: string
  framework?: { id: string; label: string }
  base?: string
}

const Context = createContext<DocsConfig | null>(null)

export function DocsProvider({
  value,
  children,
}: {
  value: DocsConfig
  children: React.ReactNode
}) {
  return <Context value={value}>{children}</Context>
}

export function useDocs(): DocsConfig {
  const value = useContext(Context)
  if (!value) throw new Error("docs-ui: wrap the docs in <DocsProvider>")
  return value
}

/**
 * The chrome a page stands in, by its section: a tab group's tabs and badge when one of its tabs
 * owns the section, the docs' own tabs and "Docs" otherwise.
 */
export function useDocsChrome(section: string | undefined): {
  /** The group's id; `undefined` in the docs' own chrome. */
  group: string | undefined
  badge: string
  tabs: readonly DocsTab[]
} {
  const { tabs, tabGroups } = useDocs()
  const group = tabGroups?.find((each) =>
    each.tabs.some((tab) => section && tab.sections.includes(section))
  )
  return group
    ? { group: group.id, badge: group.badge, tabs: group.tabs }
    : { group: undefined, badge: "Docs", tabs }
}

/** A colourway a section, in the sections' order: neighbours never share one. */
const TAB_WAYS = [
  "orchid",
  "lagoon",
  "azure",
  "ember",
  "citrus",
] as const satisfies readonly Colourway[]

/**
 * A section's colourway: the bud on its tab, and so the breadcrumb's, the sidebar's labels and
 * mark, and the mark in the page's contents, which all say the same section.
 */
export function wayOfTab(
  tabs: readonly DocsTab[],
  tab: DocsTab | undefined
): Colourway {
  const index = tabs.findIndex((entry) => entry.id === tab?.id)
  return TAB_WAYS[Math.max(index, 0) % TAB_WAYS.length]!
}

/**
 * The colourway of the section a page is in, for what the page itself draws (a figure's field):
 * `DocsPage` provides it, and outside the docs it is undefined.
 */
export const SectionWay = createContext<Colourway | undefined>(undefined)

/** The tab a page belongs to, by its section; the first tab when unknown. */
export function tabFor(
  tabs: readonly DocsTab[],
  section: string | undefined
): DocsTab | undefined {
  return (
    tabs.find((tab) => section && tab.sections.includes(section)) ?? tabs[0]
  )
}
