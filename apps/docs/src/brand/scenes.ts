/**
 * The scenes, and what each one gives the site.
 *
 * Every page and docs tab stands in one scene. The scene's id picks the page's colourway (`wayFor`,
 * the fields of `kit/bloom.ts`), and its hue tints the page's `accent` (`PALETTE` in `design/accent.ts`).
 * Which page stands where, and why, is in each scene's `uses` and `reason`, shown on the brand page.
 *
 * A scene is described by its mood, never by a place.
 */
import type { AccentName } from "@/design/accent.ts"

export type SceneId =
  | "highlands"
  | "misty-hills"
  | "rock-garden"
  | "crater-lake"
  | "turquoise-lake"
  | "heritage-street"
  | "still-water"
  | "old-hall"
  | "golden-fields"
  | "city-dusk"
  | "forest-falls"
  | "lighthouse-coast"

export type Scene = {
  id: SceneId
  /** The mood, as the brand names it. */
  name: string
  /** The scene hue a page in this scene is tinted with. */
  hue: Exclude<AccentName, "neutral">
  /** Where the site stands in it. */
  uses: string
  /** Why those pages stand here. */
  reason: string
}

export const SCENES: Record<SceneId, Scene> = {
  highlands: {
    id: "highlands",
    name: "Highland morning",
    hue: "forest",
    uses: "The homepage, Why Kirana, the brand page, the Learn tab",
    reason: "The master scene: the first view, the case and the brand.",
  },
  "misty-hills": {
    id: "misty-hills",
    name: "Misty hills",
    hue: "tea",
    uses: "Kirana UI, the Frameworks tab, the homepage's closing card",
    reason:
      "Rows of tea, many alike and each its own: components, and guides; and sunrise, for a start.",
  },
  "rock-garden": {
    id: "rock-garden",
    name: "Rock garden",
    hue: "tea",
    uses: "Ecosystem",
    reason: "Many stones, one garden: many packages, one engine.",
  },
  "crater-lake": {
    id: "crater-lake",
    name: "Crater dusk",
    hue: "crater",
    uses: "The compiler, the Reference tab",
    reason: "Heat that turns one thing into another.",
  },
  "turquoise-lake": {
    id: "turquoise-lake",
    name: "Turquoise lake",
    hue: "crater",
    uses: "The playground, the editor",
    reason: "Clear water to play in, and to see to the bottom of.",
  },
  "heritage-street": {
    id: "heritage-street",
    name: "Heritage street",
    hue: "terracotta",
    uses: "Migrate, the Guides tab",
    reason: "Old buildings in new use: the code you already have.",
  },
  "still-water": {
    id: "still-water",
    name: "Still water",
    hue: "lake",
    uses: "Compare",
    reason: "A reflection: two things side by side.",
  },
  "old-hall": {
    id: "old-hall",
    name: "Old hall",
    hue: "ochre",
    uses: "License, Open source, the Project tab",
    reason: "A public hall: the commons and its rules.",
  },
  "golden-fields": {
    id: "golden-fields",
    name: "Golden fields",
    hue: "ochre",
    uses: "Sponsor",
    reason: "Fields someone tends: the work sponsorship pays for.",
  },
  "city-dusk": {
    id: "city-dusk",
    name: "City dusk",
    hue: "dusk",
    uses: "The showcase",
    reason: "The city in the evening: things built, and lit.",
  },
  "forest-falls": {
    id: "forest-falls",
    name: "Forest falls",
    hue: "tea",
    uses: "The changelog, the missing page",
    reason:
      "Water that keeps falling, release after release; and off the path, the steps back up and the bridge back across.",
  },
  "lighthouse-coast": {
    id: "lighthouse-coast",
    name: "Lighthouse coast",
    hue: "crater",
    uses: "The blog",
    reason:
      "A light sent out to sea: what we found and what is new, for whoever is out there.",
  },
}
