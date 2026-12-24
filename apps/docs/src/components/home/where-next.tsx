/**
 * "Where to next": the homepage's index of the product pages, as a set of cards. Each card has a
 * field of colour of its own across its top, so the set reads as one and each page is still its
 * own.
 */
import { css } from "@kirana-style/core"
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon"

import { Icon } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontSize, fontWeight } from "@workspace/docs-ui/kit/typography"

import { BloomCard, WAYS } from "@/components/bloom/card"
import type { SceneId } from "@/brand/scenes"

import { HomeSection } from "./frame"

const PAGES: readonly {
  href: string
  scene: SceneId
  label: string
  title: string
  text: string
}[] = [
  {
    href: "/why",
    scene: "highlands",
    label: "Why Kirana",
    title: "The case, with its costs",
    text: "What a compiler changes about CSS-in-JS, the promises it keeps, and where it costs you something.",
  },
  {
    href: "/compiler",
    scene: "crater-lake",
    label: "The compiler",
    title: "Six steps, all at build time",
    text: "What happens between your file and the stylesheet, the numbers, and the checks that catch mistakes.",
  },
  {
    href: "/editor",
    scene: "turquoise-lake",
    label: "In your editor",
    title: "The CSS on every element",
    text: "What the language server shows on each line, in the editor you use, answered by the compiler your build runs.",
  },
  {
    href: "/ui",
    scene: "misty-hills",
    label: "Kirana UI",
    title: "shadcn/ui's design system, on your framework",
    text: "Components, blocks and charts on your framework and your headless library, each with a style module Kirana compiles, installed with kirana-style ui add, by you or your agent.",
  },
  {
    href: "/migrate",
    scene: "heritage-street",
    label: "Migrate",
    title: "Bring the styles you already have",
    text: "Codemods for Tailwind, StyleX, styled-components, Emotion and CSS Modules, each reporting what it would not decide.",
  },
  {
    href: "/compare",
    scene: "still-water",
    label: "Compare",
    title: "Next to the tools you know",
    text: "StyleX, Panda CSS, Tailwind and runtime CSS-in-JS, on plain questions, with a source for every cell.",
  },
  {
    href: "/ecosystem",
    scene: "rock-garden",
    label: "Ecosystem",
    title: "Every package, and how ready it is",
    text: "The packages, the bundlers, the frameworks and the tools, each with its status.",
  },
]

const styles = {
  // The pages as a set of cards, each with a field of colour of its own.
  grid: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.md]: spacing[4] },
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  item: css({ display: "grid" }),
  title: css({
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing[3],
    fontSize: "1.25rem",
    lineHeight: "1.3",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.02em",
    color: theme.foreground,
    textWrap: "balance",
  }),
  arrow: css({
    flexShrink: 0,
    alignSelf: "center",
    color: theme.mutedForeground,
    translate: { base: "0 0", ":is(a:hover *)": "3px 0" },
    transitionProperty: "translate",
    transitionDuration: {
      base: "200ms",
      "@media (prefers-reduced-motion: reduce)": "0s",
    },
  }),
  text: css({
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
}

export function WhereNext() {
  return (
    <HomeSection
      number="08"
      eyebrow="Where to next"
      title="Each page stands in its own place"
      lede="The rest of the site, in the order a newcomer tends to read it."
    >
      <ul sx={styles.grid}>
        {PAGES.map((page, index) => (
          <li key={page.href} sx={styles.item}>
            <BloomCard
              way={WAYS[index % WAYS.length]!}
              href={page.href}
              label={page.label}
            >
              <span sx={styles.title}>
                {page.title}
                <Icon icon={ArrowRight01Icon} size="1rem" sx={styles.arrow} />
              </span>
              <span sx={styles.text}>{page.text}</span>
            </BloomCard>
          </li>
        ))}
      </ul>
    </HomeSection>
  )
}
