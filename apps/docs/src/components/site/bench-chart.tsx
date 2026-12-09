/**
 * The benchmark from kirana-lab's newest run: one metric at a time, on a pane in front of a field
 * of colour that changes with the metric. Kirana's own figure leads, large; under it a bar per
 * tool, Kirana's filled with the field itself and the others quiet, each with its value and what
 * it is as a multiple of Kirana's; then the three apps. The bars are plain elements with their
 * values written out, so the server renders them and nothing depends on a pointer; switching the
 * metric moves them to their new lengths, which reduced motion snaps.
 */
import { useState } from "react"
import { css } from "@kirana-style/core"

import { ArrowDown02Icon } from "@hugeicons/core-free-icons"

import { field, pane, tone } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily } from "@workspace/docs-ui/kit/typography"

import { Field } from "@/components/bloom/field"
import { DocsLink } from "@/components/docs-link"
import {
  APPS,
  BENCH,
  BENCH_DATE,
  BENCH_MACHINE,
  BENCH_RUN,
  METRICS,
  TOOLS,
} from "@/data/benchmarks"
import type { Metric } from "@/data/benchmarks"

const REDUCED = "@media (prefers-reduced-motion: reduce)"
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"

/** A colourway a metric, in the metrics' order. */
const WAYS: readonly Colourway[] = ["ember", "orchid", "lagoon"]

const styles = {
  root: css({
    display: "grid",
    margin: 0,
    padding: { base: spacing[3], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  sheet: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
    padding: { base: spacing[5], [breakpoint.md]: spacing[8] },
    borderRadius: "1rem",
  }),
  head: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  }),
  // The metrics as a switch: a quiet track, the chosen one on a plate.
  metrics: css({
    display: "flex",
    flexWrap: "wrap",
    gap: "2px",
    padding: "3px",
    borderRadius: "0.625rem",
    backgroundColor: tone.mist,
  }),
  metric: css({
    height: "1.75rem",
    paddingInline: spacing[3],
    borderStyle: "none",
    borderRadius: "0.4375rem",
    fontFamily: fontFamily.sans,
    fontSize: "0.8125rem",
    fontWeight: 500,
    cursor: "pointer",
    color: {
      base: tone.quiet,
      ":hover": tone.ink,
      "[aria-pressed=true]": tone.ink,
    },
    backgroundColor: {
      base: "transparent",
      "[aria-pressed=true]": tone.paper,
    },
    boxShadow: {
      base: "none",
      "[aria-pressed=true]": `0 1px 2px ${tone.line}`,
    },
    transitionProperty: "color, background-color",
    transitionDuration: "150ms",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "1px",
    outlineColor: tone.blue,
  }),
  // Every metric here is a cost: a shorter bar wins.
  better: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[1],
    fontSize: "0.8125rem",
    color: tone.quiet,
  }),
  // Kirana's own figure, before the comparison.
  lead: css({
    display: "grid",
    alignItems: "end",
    columnGap: spacing[8],
    rowGap: spacing[3],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "auto minmax(0, 1fr)",
    },
  }),
  figure: css({ display: "grid", gap: spacing[1] }),
  value: css({
    fontFamily: fontFamily.sans,
    fontSize: { base: "3rem", [breakpoint.md]: "4.25rem" },
    lineHeight: "0.95",
    fontWeight: 400,
    letterSpacing: "-0.05em",
    fontVariantNumeric: "tabular-nums",
    color: tone.ink,
  }),
  unit: css({
    marginInlineStart: "0.15em",
    fontSize: "0.45em",
    letterSpacing: "-0.02em",
    color: tone.quiet,
  }),
  what: css({ fontSize: "0.875rem", color: tone.quiet }),
  claim: css({
    margin: 0,
    maxWidth: "30rem",
    justifySelf: { [breakpoint.md]: "end" },
    textAlign: { [breakpoint.md]: "end" },
    fontSize: "1.0625rem",
    lineHeight: "1.45",
    letterSpacing: "-0.01em",
    color: tone.ink,
    textWrap: "balance",
  }),

  bars: css({
    display: "grid",
    gap: spacing[2],
    margin: 0,
    padding: 0,
    listStyleType: "none",
  }),
  row: css({
    display: "grid",
    alignItems: "center",
    columnGap: spacing[3],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "6.5rem minmax(0, 1fr)",
    },
    rowGap: "0.25rem",
  }),
  name: css({
    fontSize: "0.875rem",
    color: tone.quiet,
    textAlign: { base: "start", [breakpoint.sm]: "end" },
  }),
  nameOurs: css({ fontWeight: 500, color: tone.ink }),
  track: css({ display: "flex", alignItems: "center", gap: spacing[3] }),
  // A bar's length is its value against the longest, less the room its own label needs.
  bar: css({
    flexShrink: 0,
    height: { base: "2rem", [breakpoint.md]: "2.5rem" },
    minWidth: "0.5rem",
    borderRadius: "0.5rem",
    transitionProperty: "width",
    transitionDuration: { base: "700ms", [REDUCED]: "0s" },
    transitionTimingFunction: EASE,
  }),
  // The other tools' bars: quiet, and still a bar on the pane by night.
  quietBar: css({
    backgroundColor:
      "light-dark(oklch(0.19 0.006 270 / 0.06), oklch(1 0 0 / 0.11))",
    boxShadow: `inset 0 0 0 1px ${tone.line}`,
  }),
  amount: css({
    display: "grid",
    fontSize: "0.875rem",
    lineHeight: "1.3",
    fontVariantNumeric: "tabular-nums",
    color: tone.ink,
    whiteSpace: "nowrap",
  }),
  times: css({ fontSize: "0.75rem", color: tone.quiet }),

  apps: css({
    display: "grid",
    gridTemplateColumns: {
      base: "5.75rem repeat(3, minmax(0, 1fr))",
      [breakpoint.sm]: "6.5rem repeat(3, minmax(0, 1fr))",
    },
    columnGap: { base: spacing[2], [breakpoint.sm]: spacing[3] },
    rowGap: spacing[1],
    paddingBlockStart: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: tone.line,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    lineHeight: "1.7",
    color: tone.quiet,
    fontVariantNumeric: "tabular-nums",
  }),
  appHead: css({ color: tone.ink, fontWeight: 500 }),
  note: css({
    fontSize: "0.8125rem",
    lineHeight: "1.6",
    color: tone.quiet,
  }),
}

const amount = (metric: Metric, value: number) =>
  `${value.toLocaleString("en", {
    minimumFractionDigits: metric.digits,
    maximumFractionDigits: metric.digits,
  })} ${metric.unit}`

/** Another tool's value as a multiple of Kirana's: `3.2× Kirana`. */
function ratio(value: number, kirana: number) {
  const times = value / kirana
  return `${times.toLocaleString("en", { maximumFractionDigits: times < 10 ? 2 : 1 })}× Kirana`
}

export function BenchChart() {
  const [id, setId] = useState(METRICS[0]!.id)
  const index = METRICS.findIndex((item) => item.id === id)
  const metric = METRICS[index]!
  const way = WAYS[index % WAYS.length]!
  const longest = Math.max(...TOOLS.map((tool) => metric.total[tool]))
  const format = (value: number) =>
    value.toLocaleString("en", {
      minimumFractionDigits: metric.digits,
      maximumFractionDigits: metric.digits,
    })

  return (
    <figure sx={[field.base, field[way], styles.root]} data-card="">
      <div sx={[pane, styles.sheet]}>
        <div sx={styles.head}>
          <div sx={styles.metrics} role="group" aria-label="Metric">
            {METRICS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === id}
                sx={styles.metric}
                onClick={() => setId(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span sx={styles.better}>
            <Icon icon={ArrowDown02Icon} size="0.875rem" />
            Lower is better
          </span>
        </div>

        <div sx={styles.lead}>
          <div sx={styles.figure}>
            <span sx={styles.value}>
              {format(metric.total.Kirana)}
              <span sx={styles.unit}>{metric.unit}</span>
            </span>
            <span sx={styles.what}>
              Kirana · {metric.label} · all three apps
            </span>
          </div>
          <p sx={styles.claim}>{metric.note}</p>
        </div>

        <ol
          sx={styles.bars}
          aria-label={`${metric.label}, all three apps, by tool`}
        >
          {TOOLS.map((tool) => {
            const value = metric.total[tool]
            const width = `calc(${(value / longest).toFixed(4)} * (100% - 7.5rem))`
            const ours = tool === "Kirana"
            return (
              <li key={tool} sx={styles.row}>
                <span sx={[styles.name, ours ? styles.nameOurs : null]}>
                  {tool}
                </span>
                <span sx={styles.track}>
                  {ours ? (
                    <Field time={way} sx={styles.bar} style={{ width }} />
                  ) : (
                    <span
                      sx={[styles.bar, styles.quietBar]}
                      style={{ width }}
                      aria-hidden="true"
                    />
                  )}
                  <span sx={styles.amount}>
                    {amount(metric, value)}
                    {ours ? null : (
                      <span sx={styles.times}>
                        {ratio(value, metric.total.Kirana)}
                      </span>
                    )}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>

        <div sx={styles.apps}>
          <span />
          {APPS.map((app) => (
            <span key={app} sx={styles.appHead}>
              {app}
            </span>
          ))}
          {TOOLS.map((tool) => (
            <Row
              key={tool}
              tool={tool}
              values={metric.values[tool].map(format)}
            />
          ))}
        </div>
        <figcaption sx={styles.note}>
          Kirana {BENCH.meta.kirana} from npm, the median of{" "}
          {BENCH.meta.rounds.build} cold, interleaved builds on a{" "}
          {BENCH_MACHINE}, {BENCH_DATE}:{" "}
          <a href={BENCH_RUN} target="_blank" rel="noreferrer">
            the run
          </a>
          , and{" "}
          <DocsLink href="/docs/project/benchmarks">
            every measure with its confidence interval
          </DocsLink>
          .
        </figcaption>
      </div>
    </figure>
  )
}

function Row({ tool, values }: { tool: string; values: readonly string[] }) {
  return (
    <>
      <span>{tool}</span>
      {values.map((value, i) => (
        <span key={i}>{value}</span>
      ))}
    </>
  )
}
