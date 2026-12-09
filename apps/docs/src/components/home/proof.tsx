/**
 * "Measured": the homepage's one place for numbers. The chart is the compiler page's, from
 * kirana-lab's newest run; every other figure is in `HEADLINES`, worded from that run or, for the
 * editor, from the file in `packages/kirana/design-notes` it names, so a number on the homepage always links where it was
 * measured and is never typed twice.
 */
import { css } from "@kirana-style/core"

import { field, pane } from "@workspace/docs-ui/kit/bloom.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { BenchChart } from "@/components/site/bench-chart"
import { chapter } from "@/components/site/chapter"
import { BENCH, HEADLINES, LAB } from "@/data/benchmarks"
import { GITHUB } from "@/data/links"

import { HomeSection } from "./frame"

const styles = {
  // The chart leads the section. Under it the other figures, small: one wide field, and on it a
  // pane a figure, six of them in rows of three.
  board: css({
    display: "grid",
    gap: { base: spacing[4], [breakpoint.md]: spacing[5] },
    padding: { base: spacing[4], [breakpoint.md]: spacing[6] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  cell: css({
    display: "grid",
    alignContent: "start",
    gap: spacing["1.5"],
    paddingInline: spacing[4],
    paddingBlock: spacing["3.5"],
    borderRadius: "0.75rem",
  }),
  value: css({
    // A figure is a line of its pane, not a poster: the chart above is the one drawn large.
    fontFamily: fontFamily.sans,
    fontSize: { base: "1.375rem", [breakpoint.md]: "1.625rem" },
    lineHeight: "1.15",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.03em",
    fontVariantNumeric: "tabular-nums",
    color: theme.foreground,
  }),
  label: css({
    maxWidth: "22rem",
    fontSize: "0.8125rem",
    lineHeight: "1.5",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  source: css({
    justifySelf: "start",
    fontFamily: fontFamily.mono,
    fontSize: textSize.micro,
    lineHeight: textLeading.micro,
    letterSpacing: textTracking.micro,
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
    textDecorationLine: "none",
  }),
  note: css({
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),
}

export function Proof() {
  return (
    <HomeSection
      id="measured"
      number="05"
      eyebrow="Measured"
      title="Measured on real applications, built whole"
      lede={`Kirana ${BENCH.meta.kirana}, the StyleX port and the Tailwind original of the same shadcn/ui applications, built and run in public by kirana-lab on every release. A build is the app's own production build, cold, from source, of the release you would install. Each figure links the run it comes from.`}
      aside={
        <DocsLink href="/docs/project/benchmarks" sx={chapter.aside}>
          How we measured
        </DocsLink>
      }
    >
      <BenchChart />
      <div sx={[field.base, field.azure, styles.board]} data-card="">
        {HEADLINES.map((headline) => (
          <div key={headline.id} sx={[pane, styles.cell]}>
            <span sx={styles.value}>{headline.value}</span>
            <span sx={styles.label}>{headline.label}</span>
            <a
              href={
                headline.link.startsWith("https:")
                  ? headline.link
                  : `${GITHUB}/blob/main/${headline.link}`
              }
              target="_blank"
              rel="noreferrer"
              sx={styles.source}
            >
              {headline.source}
            </a>
          </div>
        ))}
      </div>
      <p sx={styles.note}>
        The build and browser figures are medians from{" "}
        <a href={LAB} target="_blank" rel="noreferrer">
          kirana-lab
        </a>
        , each claimed only where its 95 % confidence interval shows a
        difference. Every measure, including where Kirana is behind, is on the{" "}
        <DocsLink href="/docs/project/benchmarks">benchmarks page</DocsLink>.
        The editor figures are from one developer machine, in the design note
        each links.
      </p>
    </HomeSection>
  )
}
