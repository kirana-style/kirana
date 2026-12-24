/**
 * Kirana UI on this site: the drawings `/ui` and the homepage's components chapter share, and the
 * frameworks it has markup for. The drawings are the illustration kit's; the terminal's lines are
 * as `kirana-style ui add` prints a new file, and the configuration has the keys `ui` takes.
 */
import { Fragment } from "react"
import { css } from "@kirana-style/core"
import BarChartIcon from "@hugeicons/core-free-icons/BarChartIcon"
import ChartAreaIcon from "@hugeicons/core-free-icons/ChartAreaIcon"
import ChartLineData01Icon from "@hugeicons/core-free-icons/ChartLineData01Icon"
import ChartRadarIcon from "@hugeicons/core-free-icons/ChartRadarIcon"
import ChartRoseIcon from "@hugeicons/core-free-icons/ChartRoseIcon"
import CommandLineIcon from "@hugeicons/core-free-icons/CommandLineIcon"
import FileCodeIcon from "@hugeicons/core-free-icons/FileCodeIcon"
import PieChart01Icon from "@hugeicons/core-free-icons/PieChart01Icon"

import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import type { SvglIcon } from "@workspace/docs-ui/brand-icon.tsx"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontSize, fontWeight } from "@workspace/docs-ui/kit/typography"

import { At, Card, Caret, Row, Scene, T, Tile } from "@/components/site/visuals"
import { UI_FRAMEWORKS } from "@/data/kirana-ui"
import { SVGL } from "@/generated/svgl-icons.gen"

const styles = {
  frameworks: css({
    display: "grid",
    // Each framework under a hairline, with air between: no grid of rules.
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.md]: "repeat(5, minmax(0, 1fr))",
    },
  }),
  framework: css({
    display: "grid",
    gap: spacing[2],
    justifyItems: "start",
    alignContent: "start",
    paddingBlockStart: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
    // Two columns on a phone: an odd last framework takes the row, so no empty cell shows the gutter.
    gridColumn: {
      ":nth-child(odd):last-child": { base: "1 / -1", [breakpoint.md]: "auto" },
    },
  }),
  name: css({
    fontSize: fontSize.base,
    lineHeight: "1.4",
    fontWeight: fontWeight.semibold,
    color: theme.foreground,
  }),
  bases: css({
    fontSize: fontSize.sm,
    lineHeight: "1.5",
    color: theme.mutedForeground,
  }),
  // A word of a library's name never breaks at its hyphen ("ui-sdk"); a long name wraps between words.
  word: css({ whiteSpace: "nowrap" }),
}

/** A component installed: the command, and the files it writes into the project. */
export function AddArt() {
  return (
    <Card title="~/app" icon={CommandLineIcon} width={300} glow>
      <Row flat typed={0}>
        <T tone="prompt">$</T>
        <T tone="strong">kirana-style ui add button</T>
      </Row>
      <Row flat typed={1}>
        <T tone="success">{"  +"}</T>
        <T>src/components/ui/button.tsx</T>
      </Row>
      <Row flat typed={2}>
        <T tone="success">{"  +"}</T>
        <T>src/components/ui/button.styles.ts</T>
      </Row>
      <Row flat typed={3}>
        <T tone="prompt">$</T>
        <Caret />
      </Row>
    </Card>
  )
}

/** The registry's chart families, each a tile: the kinds of chart a project can install. */
const CHARTS = [
  { icon: ChartAreaIcon, caption: "Area" },
  { icon: BarChartIcon, caption: "Bar" },
  { icon: ChartLineData01Icon, caption: "Line" },
  { icon: PieChart01Icon, caption: "Pie" },
  { icon: ChartRadarIcon, caption: "Radar" },
  { icon: ChartRoseIcon, caption: "Radial" },
] as const

export function ChartArt() {
  return (
    <Scene width={300} height={170}>
      {CHARTS.map((chart, index) => (
        <At
          key={chart.caption}
          x={20 + (index % 3) * 30}
          y={index < 3 ? 26 : 66}
        >
          <Tile
            icon={chart.icon}
            size={40}
            caption={chart.caption}
            variant={index === 1 ? "accent" : "plain"}
          />
        </At>
      ))}
    </Scene>
  )
}

/** The design a project chose, as its configuration holds it. */
export function DesignArt() {
  return (
    <Card title="kirana.config.ts" icon={FileCodeIcon} width={290} glow>
      <Row flat>
        <T tone="info">ui: {"{"}</T>
      </Row>
      <Row flat>
        <T>{"\u00a0\u00a0iconLibrary:"}</T>
        <T tone="success">&quot;lucide&quot;,</T>
      </Row>
      <Row flat lit>
        <T>{"\u00a0\u00a0design:"}</T>
        <T tone="success">{'{ style: "vega" }'}</T>
      </Row>
      <Row flat>
        <T tone="info">{"}"}</T>
      </Row>
    </Card>
  )
}

/** A library's name, each word kept whole. */
function BaseName({ name }: { name: string }) {
  return name.split(" ").map((word, index) => (
    <Fragment key={word}>
      {index > 0 ? " " : null}
      <span sx={styles.word}>{word}</span>
    </Fragment>
  ))
}

/** Each framework Kirana UI has markup for, by its logo, with the unstyled libraries it is built on. */
export function UiFrameworks() {
  return (
    <div sx={styles.frameworks}>
      {UI_FRAMEWORKS.map((framework) => (
        <div key={framework.name} sx={styles.framework}>
          <BrandIcon
            icon={(SVGL as Record<string, SvglIcon>)[framework.logo]!}
            size="1.75rem"
          />
          <span sx={styles.name}>{framework.name}</span>
          <span sx={styles.bases}>
            {framework.bases.map((base, index) => (
              <Fragment key={base}>
                {index > 0 ? ", " : null}
                <BaseName name={base} />
              </Fragment>
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}
