/**
 * /compare: Kirana next to four kinds of styling tool, on plain questions in five groups. The
 * table is a grid of rows whose header stays in view while the rows scroll. A help is an ink tick, a
 * cost is a muted cross and a design choice is plain words, so colour is never the only signal.
 * Kirana's column sits on a quiet band. On a narrow screen the table compares Kirana with one tool
 * at a time, picked above it. Every cell's full statement and its source are under the table.
 */
import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon"
import LinkSquare02Icon from "@hugeicons/core-free-icons/LinkSquare02Icon"
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon"

import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import { Tabs } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "@workspace/docs-ui/kit/switch.tsx"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { VisuallyHidden } from "@workspace/docs-ui/kit/visually-hidden"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"

import { KiranaMark } from "@workspace/docs-ui/brand/kirana-mark-svg.tsx"
import { DocsLink } from "@/components/docs-link"
import { More } from "@/components/page-section"
import { Accent, Page, PageHero, PageSection } from "@/components/site/page"
import { CLAIMS } from "@/data/benchmarks"
import { GROUPED, ROWS, TOOLS } from "@/data/compare"
import type { Cell, Row, Tool } from "@/data/compare"
import { SVGL } from "@/generated/svgl-icons.gen"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/compare")({
  component: ComparePage,
  head: () =>
    pageHead({
      title: "Compare · Kirana",
      description:
        "Kirana next to runtime CSS-in-JS, StyleX, Panda CSS and Tailwind, on plain questions, every cell taken from the tool's own documentation.",
      path: "/compare",
      card: "compare",
    }),
})

/** The table's width: the question, then a column per tool on a wide screen. */
const COLUMNS = {
  base: "minmax(7.5rem, 1.1fr) repeat(2, minmax(0, 1fr))",
  [breakpoint.lg]: "minmax(12rem, 1.3fr) repeat(5, minmax(0, 1fr))",
}

const styles = {
  // Above the table: how to read a cell, and on a narrow screen the tool beside Kirana.
  above: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: spacing[8],
    rowGap: spacing[4],
  }),
  key: css({
    display: "flex",
    flexWrap: "wrap",
    columnGap: spacing[6],
    rowGap: spacing[2],
    margin: 0,
    padding: 0,
    listStyleType: "none",
    fontSize: fontSize.sm,
    lineHeight: "1.5",
  }),
  keyItem: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[2],
  }),
  picker: css({
    display: { base: "flex", [breakpoint.lg]: "none" },
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing[3],
    fontSize: fontSize.sm,
    color: theme.mutedForeground,
  }),
  table: css({ display: "grid" }),
  row: css({
    display: "grid",
    gridTemplateColumns: COLUMNS,
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  // The tools' names stay in view under the site header while the rows scroll.
  head: css({
    position: "sticky",
    insetBlockStart: "4rem",
    zIndex: 2,
    alignItems: "end",
    backgroundColor: theme.background,
  }),
  headCell: css({
    display: "grid",
    gap: spacing[2],
    paddingInline: { base: spacing[2], [breakpoint.md]: spacing[4] },
    paddingBlock: spacing[4],
  }),
  // Level with the questions under it, which have no inline padding.
  questionHead: css({
    alignSelf: "end",
    paddingInlineStart: { base: 0, [breakpoint.md]: 0 },
    fontFamily: fontFamily.mono,
    fontSize: textSize.label,
    lineHeight: textLeading.label,
    letterSpacing: textTracking.label,
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  // A bare logo, no frame: the tool's own mark is the whole of it.
  logo: css({
    display: "grid",
    placeItems: "center start",
    width: "1.5rem",
    height: "1.5rem",
    color: theme.mutedForeground,
  }),
  mark: css({ height: "1.375rem" }),
  toolName: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.semibold,
    color: theme.foreground,
  }),
  toolNote: css({
    display: { base: "none", [breakpoint.md]: "block" },
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    color: theme.mutedForeground,
  }),
  // A group of questions: its name across the table, with room above it.
  // A group's name sits in the question's column, so Kirana's band runs through it unbroken.
  group: css({
    display: "flex",
    alignItems: "baseline",
    gap: spacing[3],
    paddingBlockStart: spacing[10],
    paddingBlockEnd: spacing[3],
    fontFamily: fontFamily.heading,
    fontSize: fontSize["2xl"],
    lineHeight: lineHeight["2xl"],
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.02em",
    color: theme.foreground,
    whiteSpace: { base: "normal", [breakpoint.lg]: "nowrap" },
  }),
  groupCount: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    fontWeight: fontWeight.normal,
    letterSpacing: 0,
    color: theme.mutedForeground,
  }),
  question: css({
    display: "grid",
    gap: spacing[1],
    alignContent: "start",
    paddingInlineEnd: spacing[3],
    paddingBlock: spacing[4],
  }),
  questionName: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.semibold,
  }),
  questionHelp: css({
    display: { base: "none", [breakpoint.md]: "block" },
    fontSize: fontSize.xs,
    lineHeight: "1.5",
    color: theme.mutedForeground,
  }),
  cell: css({
    display: "grid",
    gap: spacing[2],
    alignContent: "start",
    minWidth: 0,
    // A one-word answer (`firstThatWorks`) still fits a phone's narrow column.
    overflowWrap: "anywhere",
    paddingInline: { base: spacing[2], [breakpoint.md]: spacing[4] },
    paddingBlock: spacing[4],
    fontSize: fontSize.sm,
    lineHeight: "1.5",
  }),
  // Kirana's column: a quiet band down the table, closed at both ends like a tile.
  ours: css({ backgroundColor: theme.muted }),
  oursTop: css({
    borderStartStartRadius: "0.875rem",
    borderStartEndRadius: "0.875rem",
  }),
  oursEnd: css({
    borderEndStartRadius: "0.875rem",
    borderEndEndRadius: "0.875rem",
  }),
  // The last row of the table has no line under it: the band's rounded end closes it.
  lastRow: css({ borderBlockEndWidth: 0 }),
  // A column the narrow table leaves out; every column shows from `lg` up.
  wideOnly: css({ display: { base: "none", [breakpoint.lg]: "grid" } }),
  verdict: css({
    display: "flex",
    alignItems: "flex-start",
    gap: spacing["1.5"],
  }),
  good: css({ color: theme.foreground, fontWeight: fontWeight.medium }),
  bad: css({ color: theme.mutedForeground }),
  neutral: css({ color: theme.foreground }),
  none: css({ color: theme.mutedForeground, fontStyle: "italic" }),
  glyph: css({ flexShrink: 0, marginBlockStart: "0.2em" }),
  brands: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing["1.5"],
  }),

  // Under the table: every cell's full statement and its source.
  detailsGrid: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.lg]: spacing[10] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "14rem minmax(0, 1fr)",
    },
  }),
  detailsLabel: css({
    paddingBlockStart: { base: 0, [breakpoint.lg]: spacing[3] },
    fontFamily: fontFamily.mono,
    fontSize: textSize.label,
    lineHeight: textLeading.label,
    letterSpacing: textTracking.label,
    textTransform: "uppercase",
    color: theme.foreground,
  }),
  detailList: css({
    display: "grid",
    gap: spacing[2],
    paddingBlock: spacing[1],
  }),
  detail: css({
    display: "grid",
    gap: { base: spacing["0.5"], [breakpoint.md]: spacing[4] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "10rem minmax(0, 1fr) auto",
    },
    alignItems: "baseline",
    fontSize: fontSize.sm,
    lineHeight: "1.6",
  }),
  detailTool: css({ fontWeight: fontWeight.medium }),
  detailText: css({ color: theme.mutedForeground }),
  unsourced: css({ color: theme.mutedForeground, fontStyle: "italic" }),
  source: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[1],
    fontSize: fontSize.xs,
    color: theme.mutedForeground,
    textDecorationLine: { base: "none", ":hover": "underline" },
  }),
  // The two notes under the sources, side by side under one hairline.
  legend: css({
    display: "grid",
    gap: { base: spacing[5], [breakpoint.lg]: spacing[10] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "14rem minmax(0, 1fr) minmax(0, 1fr)",
    },
    paddingBlockStart: spacing[6],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
    fontSize: fontSize.sm,
    lineHeight: "1.65",
    color: theme.mutedForeground,
  }),
  legendNote: css({ display: "grid", gap: spacing[3], alignContent: "start" }),
}

/** A tool's logo: Kirana's mark or its brand logo; nothing for a column with no logo. */
function ToolLogo({ tool }: { tool: (typeof TOOLS)[number] }) {
  if (tool.id !== "kirana" && !tool.logo) return null
  return (
    <span sx={styles.logo} aria-hidden="true">
      {tool.logo ? (
        <BrandIcon icon={SVGL[tool.logo]} size="1.5rem" />
      ) : (
        <KiranaMark variant="blue" title={null} sx={styles.mark} />
      )}
    </span>
  )
}

/** The verdict in words, with a tick for a help and a cross for a cost; the full statement is below. */
function CellView({ cell }: { cell: Cell }) {
  return (
    <>
      <span sx={[styles.verdict, styles[cell.tone]]} title={cell.text}>
        {cell.tone === "good" ? (
          <>
            <Icon icon={Tick02Icon} size="0.875rem" sx={styles.glyph} />
            <VisuallyHidden>Helps you: </VisuallyHidden>
          </>
        ) : cell.tone === "bad" ? (
          <>
            <Icon icon={Cancel01Icon} size="0.875rem" sx={styles.glyph} />
            <VisuallyHidden>Costs you: </VisuallyHidden>
          </>
        ) : null}
        {cell.short}
      </span>
      {cell.brands ? (
        <span sx={styles.brands}>
          {cell.brands.map((brand) => (
            <span key={brand} title={SVGL[brand].title}>
              <BrandIcon icon={SVGL[brand]} size="1rem" />
            </span>
          ))}
        </span>
      ) : null}
    </>
  )
}

function Source({ href }: { href: string }) {
  const external = href.startsWith("http")
  const label = external ? new URL(href).hostname.replace(/^www\./, "") : "docs"
  return (
    <DocsLink href={href} sx={styles.source}>
      {label}
      {external ? <Icon icon={LinkSquare02Icon} size="0.6875rem" /> : null}
    </DocsLink>
  )
}

/** One question, every tool's full answer with the page it comes from. */
function Details({ row }: { row: Row }) {
  return (
    <ul sx={styles.detailList}>
      {TOOLS.map((tool) => {
        const cell = row.cells[tool.id]
        return (
          <li key={tool.id} sx={styles.detail}>
            <span sx={styles.detailTool}>{tool.name}</span>
            <span sx={styles.detailText}>
              {cell.source ? (
                cell.text
              ) : (
                <span sx={styles.unsourced}>{cell.text}</span>
              )}
            </span>
            {cell.source ? <Source href={cell.source} /> : <span />}
          </li>
        )
      })}
    </ul>
  )
}

/** The table's last row, where Kirana's band ends. */
const LAST = GROUPED.at(-1)!.rows.at(-1)!

function ComparePage() {
  // On a narrow screen: Kirana, and the one tool picked here.
  const [other, setOther] = useState<Tool>("stylex")
  const shown = (tool: Tool) =>
    tool === "kirana" || tool === other ? null : styles.wideOnly
  const others = TOOLS.filter((tool) => tool.id !== "kirana")

  return (
    <Page scene="still-water">
      <PageHero
        label="Compare"
        title={
          <>
            Next to the tools <Accent>you know.</Accent>
          </>
        }
        lede={`Runtime CSS-in-JS, StyleX, Panda CSS and Tailwind, on ${ROWS.length} plain questions in ${GROUPED.length} groups. A tick helps you, a cross costs you, plain words are a design choice. Every cell's exact wording and source are under the table.`}
      />

      <PageSection
        number="01"
        label="The table"
        title="Five tools, the same questions"
        lede="Checked against each tool's own documentation. These are design choices, not scores."
      >
        <div sx={styles.above}>
          <ul sx={styles.key} aria-label="How to read a cell">
            <li sx={[styles.keyItem, styles.good]}>
              <Icon icon={Tick02Icon} size="0.875rem" />
              Helps you
            </li>
            <li sx={[styles.keyItem, styles.bad]}>
              <Icon icon={Cancel01Icon} size="0.875rem" />
              Costs you
            </li>
            <li sx={[styles.keyItem, styles.neutral]}>
              Plain words: a design choice
            </li>
            <li sx={[styles.keyItem, styles.none]}>Not compared</li>
          </ul>
          <div sx={styles.picker}>
            <span>Kirana next to</span>
            <Tabs
              value={other}
              onValueChange={(value) => setOther(value as Tool)}
              aria-label="The tool to compare with"
            >
              <SwitchList>
                {others.map((tool) => (
                  <SwitchTab key={tool.id} value={tool.id}>
                    {tool.name.replace(" CSS", "")}
                  </SwitchTab>
                ))}
              </SwitchList>
            </Tabs>
          </div>
        </div>

        <div
          sx={styles.table}
          role="table"
          aria-label="Kirana compared with four styling tools"
        >
          <div sx={[styles.row, styles.head]} role="row">
            <span
              sx={[styles.headCell, styles.questionHead]}
              role="columnheader"
            >
              Question
            </span>
            {TOOLS.map((tool) => (
              <span
                key={tool.id}
                sx={[
                  styles.headCell,
                  tool.id === "kirana" ? [styles.ours, styles.oursTop] : null,
                  shown(tool.id),
                ]}
                role="columnheader"
              >
                <ToolLogo tool={tool} />
                <span sx={styles.toolName}>{tool.name}</span>
                <span sx={styles.toolNote}>{tool.note}</span>
              </span>
            ))}
          </div>
          {GROUPED.map((group) => (
            <div key={group.title} sx={styles.table} role="rowgroup">
              <div sx={styles.row} role="row">
                <span sx={styles.group} role="rowheader">
                  {group.title}
                  <span sx={styles.groupCount}>{group.rows.length}</span>
                </span>
                <span sx={styles.ours} aria-hidden="true" />
              </div>
              {group.rows.map((row) => (
                <div
                  key={row.topic}
                  sx={[styles.row, row === LAST ? styles.lastRow : null]}
                  role="row"
                >
                  <span sx={styles.question} role="rowheader">
                    <span sx={styles.questionName}>{row.topic}</span>
                    <span sx={styles.questionHelp}>{row.help}</span>
                  </span>
                  {TOOLS.map((tool) => (
                    <span
                      key={tool.id}
                      sx={[
                        styles.cell,
                        tool.id === "kirana" ? styles.ours : null,
                        tool.id === "kirana" && row === LAST
                          ? styles.oursEnd
                          : null,
                        shown(tool.id),
                      ]}
                      role="cell"
                    >
                      <CellView cell={row.cells[tool.id]} />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </PageSection>

      <PageSection
        number="02"
        label="Sources"
        title="Every answer, in full"
        lede="The exact statement behind each cell, with the page it comes from."
      >
        <div sx={styles.detailsGrid}>
          <span sx={styles.detailsLabel}>By question</span>
          <Accordion>
            {GROUPED.flatMap((group) => group.rows).map((row) => (
              <AccordionItem key={row.topic} value={row.topic}>
                <AccordionTrigger>{row.topic}</AccordionTrigger>
                <AccordionContent>
                  <Details row={row} />
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
        <div sx={styles.legend}>
          <span sx={styles.detailsLabel}>Notes</span>
          <p>
            Checked against each tool's documentation; the dates are in the data
            file beside each group of rows. Tools change: if a cell is out of
            date, its source is the place to check, and a correction is welcome.
          </p>
          <div sx={styles.legendNote}>
            <p>
              On the shadcn/ui port&apos;s applications Kirana&apos;s cold
              builds are {CLAIMS.buildTailwind} and {CLAIMS.buildStylex}, and
              its CSS, gzipped, is {CLAIMS.cssStylex} and {CLAIMS.cssTailwind}.
              Every measure, with its confidence interval and where Kirana is
              behind, is on the benchmarks page.
            </p>
            <DocsLink href="/docs/project/benchmarks">
              <More>The measured numbers</More>
            </DocsLink>
          </div>
        </div>
      </PageSection>
    </Page>
  )
}
