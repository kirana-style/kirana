/**
 * What the site's docs add to the frame's: each tab's accent and glyph, and the colourway a
 * section wears.
 */
import { createContext } from "react"

import type { AccentName } from "./accent.ts"
import type { Colourway } from "./kit/bloom.ts"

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
 * the page's route provides it, and outside the docs it is undefined.
 */
export const SectionWay = createContext<Colourway | undefined>(undefined)
