/**
 * Kirana's products beside the compiler: the ones you can use today and the ones that are
 * planned. The roadmap shows them (`components/site/product-table.tsx`). A product without `href` is
 * not there to use yet, and the table marks it "Planned".
 */
import Book02Icon from "@hugeicons/core-free-icons/Book02Icon"
import ComponentIcon from "@hugeicons/core-free-icons/ComponentIcon"
import Layout01Icon from "@hugeicons/core-free-icons/Layout01Icon"
import Mail01Icon from "@hugeicons/core-free-icons/Mail01Icon"
import Pdf01Icon from "@hugeicons/core-free-icons/Pdf01Icon"
import SmartPhone01Icon from "@hugeicons/core-free-icons/SmartPhone01Icon"

import type { SceneId } from "../brand/scenes.ts"
import { UI_ON } from "./kirana-ui.ts"
import { UI_PAGES, UI_SITE } from "./links.ts"

export type Product = {
  name: string
  description: string
  /** What the product table says about it; `code` spans are set as code. */
  note: string
  /** Where it lives; absent while it is planned. */
  href?: string
  icon: typeof ComponentIcon
  /** The scene its glyph takes its hue from. */
  scene: SceneId
  /** What it styles: web pages, or something else (mail, print, an app). */
  target: "web" | "beyond"
}

/** The products as a markdown table, for the roadmap's twin (`<!-- ::products -->`). */
export function productsMarkdown(): string {
  return [
    "| Product | Status | What it is |",
    "| --- | --- | --- |",
    ...PRODUCTS.map(
      (item) =>
        `| ${item.href ? `[${item.name}](${item.href})` : item.name} | ${item.href ? "Available" : "Planned"} | ${item.note} |`
    ),
  ].join("\n")
}

export const PRODUCTS: readonly Product[] = [
  {
    name: "Kirana UI",
    description:
      "shadcn/ui's design system, on your framework and your headless library",
    note: `A registry of components styled with Kirana, ${UI_ON}, installed with \`kirana-style ui add\``,
    href: UI_SITE,
    icon: ComponentIcon,
    scene: "misty-hills",
    target: "web",
  },
  {
    name: "Kirana Docs",
    description: "The docs framework this site runs on",
    note: "Markdown pages built ahead of time on TanStack Start, with a twin of each page for agents",
    icon: Book02Icon,
    scene: "old-hall",
    target: "web",
  },
  {
    name: "Kirana Primitives",
    description:
      "Headless parts that are the same on every framework, checked state by state",
    note: "The behaviour of menus, dialogs and fields with no styles of their own, a library apart from the compiler; its states are typed in `@kirana-style/states`",
    href: UI_PAGES.primitives,
    icon: Layout01Icon,
    scene: "misty-hills",
    target: "web",
  },
  {
    name: "Kirana Email",
    description: "The same styles, for email clients",
    note: "Styles inlined and checked against what email clients support",
    icon: Mail01Icon,
    scene: "lighthouse-coast",
    target: "beyond",
  },
  {
    name: "Kirana PDF",
    description: "Styles for print and PDF",
    note: "Pages, margins and breaks written as typed styles",
    icon: Pdf01Icon,
    scene: "still-water",
    target: "beyond",
  },
  {
    name: "Kirana Native",
    description: "Typed styles for React Native",
    note: "The same `css()` handles, compiled to style objects for mobile apps",
    icon: SmartPhone01Icon,
    scene: "forest-falls",
    target: "beyond",
  },
]
