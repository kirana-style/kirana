"use client"

import * as React from "react"
import { props as styleProps } from "@kirana-style/core"
import type { ChartPoint, ChartValue } from "@tanstack/charts"
import { motion as chartMotion } from "@tanstack/charts/motion"
import type { ChartMotionOptions } from "@tanstack/charts/motion"
import { Chart, RendererChart } from "@tanstack/charts/react/tooltip"
import type { RendererChartProps } from "@tanstack/charts/react/tooltip"

import {
  categoryOf,
  pointConfig,
  seriesColors,
  pointValue,
  measureWhenLaidOut,
} from "@workspace/ui/lib/kirana/chart-helpers"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { chart as styles } from "./chart.styles"

type Theme = "light" | "dark"

export type ChartConfig = Record<
  string,
  {
    label?: React.ReactNode | undefined
    icon?: React.ComponentType | undefined
  } & (
    | { color?: string | undefined; theme?: undefined }
    | { color?: undefined; theme: Record<Theme, string> }
  )
>

const ChartContext = React.createContext<{ config: ChartConfig } | null>(null)

const PointsContext = React.createContext<readonly ChartPoint[]>([])

function useChart() {
  const context = React.useContext(ChartContext)
  if (!context) {
    throw new Error("useChart must be used within a <ChartContainer />")
  }
  return context
}

const entrance = chartMotion({
  transition: { type: "tween", duration: 1500, easing: "ease" },
})

type ChartContainerProps<
  TDatum,
  TXValue extends ChartValue,
  TYValue extends ChartValue,
> = Omit<
  RendererChartProps<TDatum, TXValue, TYValue>,
  "className" | "style" | "renderTooltipBody" | "renderer"
> & {
  config: ChartConfig
  tooltip?: React.ReactNode | undefined
  motion?: boolean | ChartMotionOptions | undefined
  legend?: React.ReactNode | undefined
  sx?: Sx | undefined
}

function ChartContainer<
  TDatum,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
>({
  config,
  tooltip: body,
  motion,
  legend,
  sx,
  aspectRatio = 16 / 9,
  ...rest
}: ChartContainerProps<TDatum, TXValue, TYValue>) {
  const renderer = React.useMemo(
    () =>
      motion === undefined
        ? entrance
        : motion === false
          ? undefined
          : chartMotion<TDatum, TXValue, TYValue>(
              motion === true ? undefined : motion
            ),
    [motion]
  )
  const renderTooltipBody = body
    ? ({
        points,
      }: {
        points: readonly ChartPoint<TDatum, TXValue, TYValue>[]
      }) => (
        <PointsContext.Provider value={points as readonly ChartPoint[]}>
          {body}
        </PointsContext.Provider>
      )
    : undefined
  const { className, style } = styleProps(styles.container, sx)
  const fill = legend !== undefined && rest.height === undefined
  const box = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState<number>()
  React.useEffect(
    () =>
      box.current
        ? measureWhenLaidOut(box.current, (measured) => setWidth(measured))
        : undefined,
    []
  )
  const entering = renderer !== undefined && width === undefined
  const plotProps = styleProps(styles.plot, fill && styles.plotWithLegend)
  const shared = {
    ...rest,
    ...(width === undefined ? {} : { initialWidth: width }),
    ...(rest.height === undefined && !fill ? { aspectRatio } : {}),
    ...plotProps,
    ...(fill ? { style: { ...plotProps.style, height: "auto" } } : {}),
    ...(renderTooltipBody === undefined ? {} : { renderTooltipBody }),
  }
  const plot = renderer ? (
    <RendererChart key={width ?? "server"} renderer={renderer} {...shared} />
  ) : (
    <Chart {...shared} />
  )

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        ref={box}
        data-slot="chart"
        data-entering={entering ? "" : undefined}
        className={className}
        style={{ ...style, ...(seriesColors(config) as React.CSSProperties) }}
      >
        {legend ? (
          <div sx={styles.withLegend}>
            {plot}
            {legend}
          </div>
        ) : (
          plot
        )}
      </div>
    </ChartContext.Provider>
  )
}

/**
 * A row `ChartTooltipContent` shows in place of the focused points (its `rows`): the config key it
 * takes its name and colour from, its value, and whether it is the focused one, which is set in
 * the foreground.
 */
export type ChartTooltipRow = {
  name: string
  value: React.ReactNode
  active?: boolean | undefined
}

function ChartTooltipContent({
  sx,
  rows,
  indicator = "dot",
  hideLabel = false,
  hideIndicator = false,
  label,
  labelFormatter,
  labelSx,
  formatter,
  color,
  nameKey,
  labelKey,
}: {
  hideLabel?: boolean | undefined
  hideIndicator?: boolean | undefined
  indicator?: "line" | "dot" | "dashed" | undefined
  label?: React.ReactNode | undefined
  labelFormatter?:
    | ((
        label: React.ReactNode,
        points: readonly ChartPoint[]
      ) => React.ReactNode)
    | undefined
  formatter?:
    | ((
        value: ChartValue,
        name: string,
        point: ChartPoint,
        index: number,
        datum: unknown
      ) => React.ReactNode)
    | undefined
  color?: string | undefined
  nameKey?: string | undefined
  labelKey?: string | undefined
  rows?:
    | ((points: readonly ChartPoint[]) => readonly ChartTooltipRow[])
    | undefined
  sx?: Sx | undefined
  labelSx?: Sx | undefined
}) {
  const { config } = useChart()
  const points = React.useContext(PointsContext)
  if (points.length === 0) return null

  const first = points[0]!
  const heading = hideLabel
    ? null
    : (label ??
      (labelKey
        ? config[labelKey]?.label
        : (config[String(categoryOf(first))]?.label ??
          String(categoryOf(first)))))
  const tooltipLabel =
    heading === null || heading === undefined ? null : (
      <div sx={[styles.tooltipLabel, labelSx]}>
        {labelFormatter ? labelFormatter(heading, points) : heading}
      </div>
    )
  const nestLabel = !rows && points.length === 1 && indicator !== "dot"

  if (rows)
    return (
      <div sx={[styles.tooltip, sx]}>
        {tooltipLabel}
        <div sx={styles.tooltipRows}>
          {rows(points).map((row) => {
            const rowColor = color ?? `var(--color-${row.name})`
            return (
              <div
                key={row.name}
                sx={[styles.tooltipRow, styles.tooltipRowDot]}
              >
                {hideIndicator ? null : (
                  <div
                    sx={[styles.indicator, styles.indicatorDot]}
                    style={
                      {
                        "--color-bg": rowColor,
                        "--color-border": rowColor,
                      } as React.CSSProperties
                    }
                  />
                )}
                <div sx={[styles.tooltipBody, styles.tooltipBodyFlat]}>
                  <span
                    sx={[
                      styles.tooltipName,
                      row.active && styles.tooltipActive,
                    ]}
                  >
                    {config[row.name]?.label ?? row.name}
                  </span>
                  <span sx={styles.tooltipValue}>{row.value}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )

  return (
    <div sx={[styles.tooltip, sx]}>
      {nestLabel ? null : tooltipLabel}
      <div sx={styles.tooltipRows}>
        {points.map((point, index) => {
          const { name, item } = pointConfig(config, point, nameKey)
          const datum = point.datum as { fill?: unknown } | null
          const indicatorColor =
            color ??
            (typeof datum?.fill === "string"
              ? datum.fill
              : item?.color || item?.theme
                ? `var(--color-${name})`
                : point.color)
          const value = pointValue(point)
          return (
            <div
              key={point.key}
              sx={[
                styles.tooltipRow,
                indicator === "dot" && styles.tooltipRowDot,
              ]}
            >
              {formatter ? (
                formatter(value, name, point, index, point.datum)
              ) : (
                <>
                  {item?.icon ? (
                    <item.icon />
                  ) : hideIndicator ? null : (
                    <div
                      sx={[
                        styles.indicator,
                        indicator === "dot" && styles.indicatorDot,
                        indicator === "line" && styles.indicatorLine,
                        indicator === "dashed" && styles.indicatorDashed,
                        nestLabel &&
                          indicator === "dashed" &&
                          styles.indicatorNested,
                      ]}
                      style={
                        {
                          "--color-bg": indicatorColor,
                          "--color-border": indicatorColor,
                        } as React.CSSProperties
                      }
                    />
                  )}
                  <div
                    sx={[
                      styles.tooltipBody,
                      nestLabel
                        ? styles.tooltipBodyNested
                        : styles.tooltipBodyFlat,
                    ]}
                  >
                    <div sx={styles.tooltipNames}>
                      {nestLabel ? tooltipLabel : null}
                      <span sx={styles.tooltipName}>{item?.label ?? name}</span>
                    </div>
                    <span sx={styles.tooltipValue}>
                      {typeof value === "number"
                        ? value.toLocaleString()
                        : String(value)}
                    </span>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ChartLegendContent({
  sx,
  hideIcon = false,
  verticalAlign = "bottom",
  keys,
}: {
  hideIcon?: boolean | undefined
  verticalAlign?: "top" | "bottom" | undefined
  keys?: readonly string[] | undefined
  sx?: Sx | undefined
}) {
  const { config } = useChart()
  const entries = (keys ?? Object.keys(config)).filter(
    (key) => config[key]?.color || config[key]?.theme
  )
  if (entries.length === 0) return null

  return (
    <div
      sx={[
        styles.legend,
        verticalAlign === "top" ? styles.legendTop : styles.legendBottom,
        sx,
      ]}
    >
      {entries.map((key) => {
        const item = config[key]!
        return (
          <div key={key} sx={styles.legendItem}>
            {item.icon && !hideIcon ? (
              <item.icon />
            ) : (
              <div
                sx={styles.legendSwatch}
                style={
                  { "--color-bg": `var(--color-${key})` } as React.CSSProperties
                }
              />
            )}
            {item.label}
          </div>
        )
      })}
    </div>
  )
}

export {
  chartTheme,
  chartTooltip,
  hiddenAxis,
  niceTicks,
  radialBands,
} from "@workspace/ui/lib/kirana/chart-helpers"
export { ChartContainer, ChartTooltipContent, ChartLegendContent, useChart }
