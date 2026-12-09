/**
 * The showcase's four drawings: a small model of each application, in pane, in front of a field.
 * Each is built of the layers the real one has (a page under a table under a dialog, a block per
 * tile, a component in each of its states, a page with its search over it), and the layers part
 * while its card is under the pointer.
 */
import { css } from "@kirana-style/core"

import { SUN } from "@workspace/docs-ui/accent.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { PANE, RIM } from "@workspace/docs-ui/kit/bloom.ts"
import { fontFamily } from "@workspace/docs-ui/kit/typography"

import { At, Scene } from "@/components/site/visuals"

/** A pane of pane, as every piece in front of a field is. */
const FRAME = RIM

const styles = {
  low: css({ scale: "1.8", translate: "0 14%" }),
  lower: css({ scale: "1.9", translate: "0 22%" }),
  flat: css({ scale: "1.75" }),
  // A layer: a pane of pane.
  sheet: css({
    position: "relative",
    display: "grid",
    alignContent: "start",
    gap: "6px",
    padding: "10px",
    borderRadius: "12px",
    backgroundColor: PANE.fill,
    boxShadow: FRAME,
    color: theme.foreground,
  }),
  ink: css({ backgroundColor: theme.foreground, color: theme.background }),
  // The plate a set of pieces stands on, drawn in line.
  plate: css({
    borderRadius: "16px",
    borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: PANE.rim,
  }),
  split: css({
    display: "grid",
    gridTemplateColumns: "34px minmax(0, 1fr)",
    gap: "8px",
    height: "100%",
  }),
  column: css({ display: "grid", alignContent: "start", gap: "6px" }),
  rail: css({
    display: "grid",
    alignContent: "start",
    gap: "6px",
    paddingInlineEnd: "8px",
    borderInlineEndWidth: "1px",
    borderInlineEndStyle: "solid",
    borderInlineEndColor: theme.border,
  }),
  bar: css({
    height: "4px",
    borderRadius: "4px",
    backgroundColor: "currentColor",
    opacity: 0.16,
  }),
  barStrong: css({ opacity: 0.5 }),
  block: css({
    height: "22px",
    borderRadius: "6px",
    backgroundColor: "currentColor",
    opacity: 0.08,
  }),
  row: css({ display: "flex", alignItems: "center", gap: "6px" }),
  label: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.5625rem",
    lineHeight: "1",
    whiteSpace: "nowrap",
    opacity: 0.7,
  }),
  signal: css({
    flexShrink: 0,
    width: "5px",
    height: "5px",
    borderRadius: "50%",
    backgroundColor: SUN.sun,
  }),
  // A component in one of its states.
  state: css({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
    width: "150px",
    height: "34px",
    paddingInline: "12px",
    borderRadius: "999px",
    backgroundColor: PANE.fill,
    boxShadow: FRAME,
    color: theme.foreground,
  }),
  stateOff: css({ color: theme.mutedForeground }),
  chip: css({
    width: "34px",
    height: "12px",
    borderRadius: "999px",
    backgroundColor: "currentColor",
    opacity: 0.14,
  }),
  search: css({
    display: "flex",
    alignItems: "center",
    gap: "6px",
    width: "120px",
    height: "26px",
    paddingInline: "10px",
    borderRadius: "999px",
    backgroundColor: PANE.fill,
    boxShadow: FRAME,
    color: theme.foreground,
  }),
}

function Bar({ width, strong }: { width: string; strong?: boolean }) {
  return (
    <span
      sx={[styles.bar, strong ? styles.barStrong : null]}
      style={{ width }}
    />
  )
}

/** The demo application: a page, a table on it, a dialog over both. */
export function ApplicationArt() {
  return (
    <Scene width={200} height={150} iso sx={styles.low}>
      <At x={50} y={50} z={0} up={-4}>
        <div sx={styles.sheet} style={{ width: 196, height: 140 }}>
          <div sx={styles.split}>
            <div sx={styles.rail}>
              <Bar width="100%" strong />
              <Bar width="70%" />
              <Bar width="86%" />
              <Bar width="60%" />
            </div>
            <div sx={styles.column}>
              <Bar width="46%" strong />
              <Bar width="88%" />
            </div>
          </div>
        </div>
      </At>
      <At x={58} y={62} z={18} up={40} after={50}>
        <div sx={styles.sheet} style={{ width: 132, height: 78 }}>
          <span sx={styles.label}>table</span>
          <Bar width="100%" />
          <Bar width="100%" />
          <Bar width="100%" />
          <Bar width="64%" />
        </div>
      </At>
      <At x={50} y={46} z={38} up={84} after={100}>
        <div sx={[styles.sheet, styles.ink]} style={{ width: 104, height: 62 }}>
          <span sx={styles.row}>
            <span sx={styles.signal} />
            <span sx={styles.label}>dialog</span>
          </span>
          <Bar width="80%" strong />
          <Bar width="56%" />
        </div>
      </At>
    </Scene>
  )
}

/** The blocks: four of them on one plate, each a page of its own; they lift in turn. */
export function BlocksArt() {
  const blocks = ["dashboard", "sidebar", "login", "preview"]
  return (
    <Scene width={200} height={150} iso sx={styles.flat}>
      <At x={50} y={50}>
        <div sx={styles.plate} style={{ width: 204, height: 152 }} />
      </At>
      {blocks.map((name, index) => (
        <At
          key={name}
          x={27 + (index % 2) * 46}
          y={28 + Math.floor(index / 2) * 44}
          z={6}
          up={30 + (index % 2) * 18}
          after={index * 70}
        >
          <div
            sx={[styles.sheet, index === 0 ? styles.ink : null]}
            style={{ width: 84, height: 58 }}
          >
            <span sx={styles.row}>
              {index === 0 ? <span sx={styles.signal} /> : null}
              <span sx={styles.label}>{name}</span>
            </span>
            <span sx={styles.block} />
          </div>
        </At>
      ))}
    </Scene>
  )
}

/** The examples: one component, drawn once for each state it has. */
export function StatesArt() {
  const states = ["disabled", ":focus", ":hover", "default"]
  return (
    <Scene width={170} height={150} iso sx={styles.lower}>
      {states.map((name, index) => (
        <At
          key={name}
          x={50}
          y={50}
          z={index * 16}
          up={index * 34 - 6}
          after={(states.length - 1 - index) * 45}
        >
          <div sx={[styles.state, index === 0 ? styles.stateOff : null]}>
            <span sx={styles.row}>
              {index === states.length - 1 ? <span sx={styles.signal} /> : null}
              <span sx={styles.label}>{name}</span>
            </span>
            <span sx={styles.chip} />
          </div>
        </At>
      ))}
    </Scene>
  )
}

/** This site: a page with its sidebar, a block of code set into it, and the search over both. */
export function DocsSiteArt() {
  return (
    <Scene width={200} height={150} iso sx={styles.low}>
      <At x={50} y={50} z={0} up={-4}>
        <div sx={styles.sheet} style={{ width: 196, height: 140 }}>
          <div sx={styles.split}>
            <div sx={styles.rail}>
              <Bar width="80%" strong />
              <Bar width="100%" />
              <Bar width="64%" />
              <Bar width="90%" />
              <Bar width="72%" />
            </div>
            <div sx={styles.column}>
              <Bar width="52%" strong />
              <Bar width="94%" />
              <Bar width="80%" />
            </div>
          </div>
        </div>
      </At>
      <At x={62} y={66} z={16} up={38} after={50}>
        <div sx={styles.sheet} style={{ width: 118, height: 56 }}>
          <span sx={styles.label}>card.tsx</span>
          <Bar width="70%" />
          <Bar width="88%" />
        </div>
      </At>
      <At x={50} y={30} z={32} up={78} after={100}>
        <div sx={styles.search}>
          <span sx={styles.signal} />
          <span sx={styles.label}>search</span>
        </div>
      </At>
    </Scene>
  )
}
