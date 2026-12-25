/**
 * `<!-- ::section-cards section="ai-elements" -->`: every page of a section but its index, each a
 * card with its title and description, as shadcn/ui's AI Elements page lists its patterns. It reads
 * the navigation the sidebar draws and each page's description from the pages. `index="…"` names
 * the index where it is not at the section's slug, and `columns="3"` draws a long list as smaller
 * cards, three to a row.
 */
import { css } from "@kirana-style/core"
import { isBranch } from "@kirana-docs/core/types"
import type { NavItem } from "@kirana-docs/core/types"
import { useDocs } from "../provider"
import { alpha, radius, theme } from "../kit/theme"
import { breakpoint, spacing } from "../kit/tokens"
import { fontSize, fontWeight, lineHeight } from "../kit/typography"

const styles = {
  // `mt-6 grid gap-4 sm:grid-cols-2`.
  grid: css({
    display: "grid",
    gap: spacing[4],
    gridTemplateColumns: { [breakpoint.sm]: "repeat(2, minmax(0, 1fr))" },
    marginBlock: spacing[6],
  }),
  // `LinkedCard`: `flex w-full flex-col rounded-2xl bg-surface p-6 transition-colors
  // hover:bg-surface/80 sm:p-10`, with the page's `items-start gap-1 p-6 text-sm md:p-6`.
  card: css({
    display: "flex",
    width: "100%",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: spacing[1],
    borderRadius: radius["2xl"],
    backgroundColor: {
      base: alpha.muted50,
      ":hover": `color-mix(in oklab, ${alpha.muted50} 80%, transparent)`,
    },
    padding: {
      base: spacing[6],
      [breakpoint.sm]: spacing[10],
      [breakpoint.md]: spacing[6],
    },
    color: theme.foreground,
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    textDecorationLine: "none",
    transitionProperty: "background-color",
    transitionDuration: "150ms",
  }),
  // A long list: three to a row from `lg`, each card closer to its text.
  grid3: css({
    gridTemplateColumns: {
      [breakpoint.sm]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
    gap: spacing[3],
  }),
  card3: css({
    padding: { "*": null, base: spacing[4] },
    borderRadius: radius.xl,
  }),
  title: css({ fontWeight: fontWeight.medium }),
  // `leading-relaxed text-muted-foreground`.
  description: css({ lineHeight: "1.625", color: theme.mutedForeground }),
}

export function SectionCards({
  section,
  index,
  columns,
}: {
  section?: string
  index?: string
  columns?: string
}) {
  const dense = columns === "3"
  const { nav, pages: all, Link } = useDocs()
  // A variant source's description, at the URL its variants share, is its default variant's.
  const description = (href: string) =>
    all.find(
      (page) =>
        page.href === href ||
        (page.variant?.default === true && page.variant.of === href)
    )?.description
  const pages = (nav.find((group) => group.slug === section)?.items ?? [])
    .flatMap((node): readonly NavItem[] =>
      isBranch(node) ? node.items : [node]
    )
    // The index itself is not one of its pages.
    .filter((item) => item.href !== (index ?? `/docs/${section}`))
  if (!pages.length) return null
  return (
    <div
      sx={[styles.grid, dense ? styles.grid3 : null]}
      data-slot="section-cards"
    >
      {pages.map((item) => {
        const text = description(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            sx={[styles.card, dense ? styles.card3 : null]}
          >
            <span sx={styles.title}>{item.title}</span>
            {text ? <span sx={styles.description}>{text}</span> : null}
          </Link>
        )
      })}
    </div>
  )
}
