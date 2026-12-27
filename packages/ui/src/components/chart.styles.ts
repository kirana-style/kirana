import { css, select } from "@kirana-style/core"

import { alpha, fontSize, radius, theme } from "@workspace/ui/lib/kirana/tokens"

export const chart = {
  container: css({
    display: "flex",
    aspectRatio: "16 / 9",
    justifyContent: "center",
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    "--ts-chart-tooltip-background": "transparent",
    "--ts-chart-tooltip-border": "none",
    "--ts-chart-tooltip-shadow": "none",
    "--ts-chart-tooltip-padding": "0",
    [select.descendant(".ts-chart__marks")]: {
      visibility: {
        "@media (scripting: enabled) and (prefers-reduced-motion: no-preference)":
          { "[data-entering]": "hidden" },
      },
    },
  }),
  plot: css({
    width: "100%",
    [select.descendant(".ts-chart__grid")]: { strokeOpacity: 1 },
  }),
  withLegend: css({ display: "flex", flexDirection: "column", width: "100%" }),
  plotWithLegend: css({ flex: "1 1 0%", minHeight: 0 }),
  tooltip: css({
    display: "grid",
    minWidth: "8rem",
    alignItems: "start",
    gap: "0.375rem",
    paddingInline: "0.625rem",
    paddingBlock: "0.375rem",
    fontSize: fontSize.xs,
    lineHeight: "1.33334",
    backgroundColor: theme.background,
    borderRadius: radius.lg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: alpha.border50,
    boxShadow:
      "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
  }),
  tooltipLabel: css({ fontWeight: "500" }),
  tooltipRows: css({ display: "grid", gap: "0.375rem" }),
  tooltipRow: css({
    display: "flex",
    width: "100%",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: "0.5rem",
    [select.child("svg")]: {
      width: "0.625rem",
      height: "0.625rem",
      color: theme.mutedForeground,
    },
  }),
  tooltipRowDot: css({ alignItems: "center" }),
  tooltipBody: css({
    display: "flex",
    flex: 1,
    justifyContent: "space-between",
    lineHeight: "1",
  }),
  tooltipBodyNested: css({ alignItems: "flex-end" }),
  tooltipBodyFlat: css({ alignItems: "center" }),
  tooltipNames: css({ display: "grid", gap: "0.375rem" }),
  tooltipName: css({ color: theme.mutedForeground }),
  tooltipActive: css({ color: theme.foreground, fontWeight: "500" }),
  tooltipValue: css({
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
    fontWeight: "500",
    color: theme.foreground,
    fontVariantNumeric: "tabular-nums",
  }),
  indicator: css({
    flexShrink: 0,
    borderRadius: "2px",
    borderTopColor: "var(--color-border)",
    borderRightColor: "var(--color-border)",
    borderBottomColor: "var(--color-border)",
    borderLeftColor: "var(--color-border)",
    backgroundColor: "var(--color-bg)",
  }),
  indicatorDot: css({ width: "0.625rem", height: "0.625rem" }),
  indicatorLine: css({ width: "0.25rem" }),
  indicatorDashed: css({
    width: 0,
    borderWidth: "1.5px",
    borderStyle: "dashed",
    backgroundColor: "transparent",
  }),
  indicatorNested: css({ marginBlock: "0.125rem" }),
  legend: css({
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "1rem",
  }),
  legendTop: css({ order: -1, paddingBottom: "0.75rem" }),
  legendBottom: css({ paddingTop: "0.75rem" }),
  legendItem: css({
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    [select.child("svg")]: {
      width: "0.75rem",
      height: "0.75rem",
      color: theme.mutedForeground,
    },
  }),
  legendSwatch: css({
    width: "0.5rem",
    height: "0.5rem",
    flexShrink: 0,
    borderRadius: "2px",
    backgroundColor: "var(--color-bg)",
  }),
}
