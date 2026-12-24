/**
 * One docs page: where it sits (tab › section), the copy-page menu and the previous and next
 * pages' arrows above the article, those two pages again below it, the table of contents beside
 * it on wide screens. The arrows are shadcn/ui's secondary icon buttons (kirana-ui's); the pager
 * is the Kirana site's cards, which lift on hover.
 */
import { css } from "@kirana-style/core"
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon"
import ArrowLeft02Icon from "@hugeicons/core-free-icons/ArrowLeft02Icon"
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon"
import ArrowRight02Icon from "@hugeicons/core-free-icons/ArrowRight02Icon"
import type { PageMeta, PageHeading } from "@workspace/docs-core/types.ts"
import { field, pane } from "./kit/bloom.ts"
import { Icon } from "./kit/icon"
import { theme, alpha } from "./kit/theme"
import { breakpoint, duration, spacing } from "./kit/tokens"
import { fontSize, fontWeight, lineHeight } from "./kit/typography"
import { CopyPage } from "./copy-page.tsx"
import { WidthToggle } from "./width-toggle.tsx"
import { DOCS_CHROME } from "./chrome.ts"
import {
  SectionWay,
  tabFor,
  useDocs,
  useDocsChrome,
  wayOfTab,
} from "./provider.tsx"
import { PageContext } from "./page-context.ts"
import { TableOfContents } from "./toc.tsx"

const styles = {
  grid: css({
    display: "grid",
    gap: spacing[12],
    paddingInline: { base: spacing[5], [breakpoint.md]: spacing[12] },
    // The first line of each column (the sidebar's first label, the breadcrumb, "On this
    // page") sits the same distance under the chrome.
    paddingBlockStart: spacing[6],
    paddingBlockEnd: spacing[16],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.xl]: "minmax(0, 1fr) 15rem",
    },
  }),
  article: css({
    minWidth: 0,
    width: "100%",
    // The layout's width toggle sets `data-wide` on the frame.
    maxWidth: { base: "46rem", ":is([data-wide] *)": "none" },
    marginInline: "auto",
  }),
  top: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    marginBlockEnd: spacing[8],
  }),
  lead: css({ display: "flex", alignItems: "center", gap: spacing[3] }),
  tools: css({ display: "flex", alignItems: "center", gap: spacing[2] }),
  // A framework's page carries its logo beside the section, above the title.
  logo: css({
    display: "grid",
    placeItems: "center",
    width: spacing[10],
    height: spacing[10],
    borderRadius: "0.625rem",
    backgroundColor: theme.muted,
  }),
  // The section's mark: a small field in the section's own colourway.
  bud: css({ width: "0.75rem", height: "0.75rem", borderRadius: "0.25rem" }),
  // Tab › section: the tab links to its first page, the section is where you are.
  crumbs: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing["1.5"],
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    color: theme.mutedForeground,
  }),
  crumbLink: css({
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
    textDecorationLine: "none",
    transitionProperty: "color",
    transitionDuration: duration[150],
  }),
  crumbHere: css({ color: theme.foreground }),
  railFooter: css({ marginBlockStart: spacing[8] }),
  rail: css({
    display: { base: "none", [breakpoint.xl]: "block" },
    position: "sticky",
    // Under the sticky bar.
    insetBlockStart: `calc(${DOCS_CHROME} + ${spacing[4]})`,
    alignSelf: "start",
    // Centres "On this page" on the breadcrumb's row, which the copy button makes taller.
    paddingBlockStart: spacing[2],
    maxHeight: `calc(100dvh - ${DOCS_CHROME} - ${spacing[12]})`,
    overflowY: "auto",
    scrollbarWidth: "thin",
  }),
  pager: css({
    display: "grid",
    gap: spacing[3],
    marginBlockStart: spacing[14],
    gridTemplateColumns: { base: "minmax(0, 1fr)", [breakpoint.sm]: "1fr 1fr" },
  }),
  // The site's card hover: the border stays, the card lifts.
  pagerLink: css({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    alignItems: "center",
    columnGap: spacing[4],
    borderRadius: "1rem",
    backgroundColor: theme.background,
    boxShadow: `inset 0 0 0 1px ${theme.border}`,
    padding: spacing[3],
    textDecorationLine: "none",
    translate: { base: "0 0", ":hover": "0 -2px" },
    transitionProperty: "translate",
    transitionDuration: {
      base: duration[200],
      "@media (prefers-reduced-motion: reduce)": "0s",
    },
  }),
  // Where the link leads, as a small field in that page's colourway with the arrow on a tile.
  pagerChip: css({
    display: "grid",
    placeItems: "center",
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
  pagerCopy: css({ display: "grid", gap: spacing[1], minWidth: 0 }),
  pagerNext: css({
    textAlign: "end",
    gridColumn: { base: "auto", [breakpoint.sm]: "2" },
    gridTemplateColumns: "minmax(0, 1fr) auto",
  }),
  pagerLabel: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[1],
    fontSize: "0.75rem",
    lineHeight: "1rem",
    color: theme.mutedForeground,
  }),
  pagerNextLabel: css({ justifyContent: "flex-end" }),
  pagerTitle: css({
    fontSize: fontSize.base,
    lineHeight: lineHeight.base,
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.015em",
    color: theme.foreground,
  }),
  // The arrows beside "Copy page": secondary icon buttons, `size-8 md:size-7`.
  arrows: css({ display: "flex", gap: spacing[2] }),
  arrow: css({
    display: "inline-grid",
    placeItems: "center",
    width: { base: spacing[8], [breakpoint.md]: spacing[7] },
    height: { base: spacing[8], [breakpoint.md]: spacing[7] },
    borderRadius: "0.5rem",
    color: theme.secondaryForeground,
    backgroundColor: { base: theme.secondary, ":hover": alpha.secondary80 },
    transitionProperty: "background-color",
    transitionDuration: duration[150],
  }),
}

export function DocsPage({
  meta,
  headings,
  previous,
  next,
  children,
}: {
  meta: PageMeta
  /** The table of contents, from the page's document (`pageHeadings`). */
  headings: readonly PageHeading[]
  previous?: PageMeta
  next?: PageMeta
  children: React.ReactNode
}) {
  const { Link, nav, pageIcon, railFooter } = useDocs()
  const { tabs } = useDocsChrome(meta.section)
  const logo = pageIcon?.(meta.href, "1.375rem")
  const section = nav.find((group) => group.slug === meta.section)?.label
  const tab = tabFor(tabs, meta.section)

  return (
    <div sx={styles.grid}>
      <article sx={styles.article} data-slot="docs-article">
        <div sx={styles.top}>
          <span sx={styles.lead}>
            {logo ? <span sx={styles.logo}>{logo}</span> : null}
            <span
              sx={[field.base, field[wayOfTab(tabs, tab)], styles.bud]}
              aria-hidden="true"
            />
            <nav sx={styles.crumbs} aria-label="Breadcrumb">
              {/* A section named like its tab (Frameworks, Project) is said once. */}
              {tab && tab.label !== section ? (
                <>
                  <Link href={tab.href} sx={styles.crumbLink}>
                    {tab.label}
                  </Link>
                  <Icon icon={ArrowRight01Icon} size="0.75rem" />
                </>
              ) : null}
              <span sx={styles.crumbHere} aria-current="location">
                {section}
              </span>
            </nav>
          </span>
          <span sx={styles.tools}>
            <WidthToggle />
            <CopyPage href={meta.href} />
            <span sx={styles.arrows}>
              {previous ? (
                <Link
                  href={previous.href}
                  sx={styles.arrow}
                  aria-label={`Previous: ${previous.title}`}
                >
                  <Icon icon={ArrowLeft02Icon} size="1rem" />
                </Link>
              ) : null}
              {next ? (
                <Link
                  href={next.href}
                  sx={styles.arrow}
                  aria-label={`Next: ${next.title}`}
                >
                  <Icon icon={ArrowRight02Icon} size="1rem" />
                </Link>
              ) : null}
            </span>
          </span>
        </div>
        <SectionWay value={wayOfTab(tabs, tab)}>
          <PageContext value={meta}>{children}</PageContext>
        </SectionWay>
        <nav sx={styles.pager} aria-label="Pagination">
          {previous ? (
            <Link href={previous.href} sx={styles.pagerLink}>
              <span
                sx={[field.base, field[wayOfTab(tabs, tab)], styles.pagerChip]}
                aria-hidden="true"
              >
                <span sx={[pane, styles.pagerTile]}>
                  <Icon icon={ArrowLeft01Icon} size="0.875rem" />
                </span>
              </span>
              <span sx={styles.pagerCopy}>
                <span sx={styles.pagerLabel}>Previous</span>
                <span sx={styles.pagerTitle}>{previous.title}</span>
              </span>
            </Link>
          ) : null}
          {next ? (
            <Link href={next.href} sx={[styles.pagerLink, styles.pagerNext]}>
              <span sx={styles.pagerCopy}>
                <span sx={[styles.pagerLabel, styles.pagerNextLabel]}>
                  Next
                </span>
                <span sx={styles.pagerTitle}>{next.title}</span>
              </span>
              <span
                sx={[field.base, field[wayOfTab(tabs, tab)], styles.pagerChip]}
                aria-hidden="true"
              >
                <span sx={[pane, styles.pagerTile]}>
                  <Icon icon={ArrowRight01Icon} size="0.875rem" />
                </span>
              </span>
            </Link>
          ) : null}
        </nav>
      </article>
      <aside sx={styles.rail}>
        <TableOfContents headings={headings} way={wayOfTab(tabs, tab)} />
        {railFooter ? <div sx={styles.railFooter}>{railFooter}</div> : null}
      </aside>
    </div>
  )
}
