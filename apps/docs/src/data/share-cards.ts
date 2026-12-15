/**
 * The cards a link to the site shows where it is shared (`og:image`), by the page they stand for:
 * its own headline, with the second sentence apart, the colourways taken in turn. The pictures are `public/share/<name>.jpg`, and a post's `public/share/blog/<slug>.jpg`, drawn by
 * `scripts/share-cards.ts`; the consistency check fails on one that is missing.
 */
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

type Card = {
  field: Colourway
  words: string
  more: string
  /** Where the card's address line leads, below the domain. */
  path: string
}

export const SHARE_CARDS = {
  home: {
    field: "azure",
    words: "Styles beside your components.",
    more: "One stylesheet in the build.",
    path: "",
  },
  docs: {
    field: "iris",
    words: "Write typed styles,",
    more: "ship small, predictable CSS.",
    path: "/docs",
  },
  compiler: {
    field: "citrus",
    words: "Styles in,",
    more: "one stylesheet out.",
    path: "/compiler",
  },
  editor: {
    field: "lagoon",
    words: "Every element's CSS,",
    more: "on its line.",
    path: "/editor",
  },
  play: {
    field: "lagoon",
    words: "See what",
    more: "the compiler made.",
    path: "/play",
  },
  ui: {
    field: "orchid",
    words: "shadcn/ui's design system,",
    more: "on your framework.",
    path: "/ui",
  },
  compare: {
    field: "dawn",
    words: "Next to the tools",
    more: "you know.",
    path: "/compare",
  },
  migrate: {
    field: "garnet",
    words: "Bring the styles",
    more: "you already have.",
    path: "/migrate",
  },
  ecosystem: {
    field: "ember",
    words: "What exists,",
    more: "honestly.",
    path: "/ecosystem",
  },
  why: {
    field: "azure",
    words: "Styles next to components,",
    more: "without the cost.",
    path: "/why",
  },
  blog: {
    field: "iris",
    words: "Notes from",
    more: "building Kirana.",
    path: "/blog",
  },
  changelog: {
    field: "dawn",
    words: "What changed,",
    more: "release by release.",
    path: "/changelog",
  },
  project: {
    field: "ember",
    words: "Built in the open,",
    more: "kept free.",
    path: "/open-source",
  },
  brand: {
    field: "azure",
    words: "Light through",
    more: "every line.",
    path: "/brand",
  },
} as const satisfies Record<string, Card>

export type ShareCard = keyof typeof SHARE_CARDS
