/**
 * `<!-- ::docs-shortcuts -->`: the docs home's way in. One card per docs tab, in the tab's accent:
 * the first wide, the other four in a two-by-two grid. Each card's isometric scene is a small
 * picture of what the tab holds (the compile, the frameworks, the migrations, the API, the
 * project's road), and rises a little while the card is hovered.
 */
import { css } from "@kirana-style/core"
import CpuIcon from "@hugeicons/core-free-icons/CpuIcon"
import FileCodeIcon from "@hugeicons/core-free-icons/FileCodeIcon"
import FileEditIcon from "@hugeicons/core-free-icons/FileEditIcon"
import FileScriptIcon from "@hugeicons/core-free-icons/FileScriptIcon"
import Flag01Icon from "@hugeicons/core-free-icons/Flag01Icon"
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon"
import UserGroupIcon from "@hugeicons/core-free-icons/UserGroupIcon"
import { SVGL } from "@/generated/svgl-icons.gen"

import { PANE } from "@workspace/docs-ui/kit/bloom.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily } from "@workspace/docs-ui/kit/typography"

import { wayOfTab } from "@workspace/docs-ui/provider.tsx"

import { TABS } from "@/components/docs-config"
import { IllustratedCard } from "@/components/site/illustrated-card"
import { At, Card, Row, Scene, T, Tag, Tile } from "@/components/site/visuals"
import { SHORTCUTS } from "@/data/shortcuts"
import type { Shortcut } from "@/data/shortcuts"

const styles = {
  grid: css({
    display: "grid",
    gap: spacing[3],
    marginBlock: spacing[8],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "repeat(2, minmax(0, 1fr))",
    },
  }),
  // A plate on the isometric floor, for pieces to stand on.
  plate: css({
    borderRadius: "16px",
    borderWidth: "1px",
    borderStyle: "solid",
    // A plate of glass on the field: no colour of its own, so it sits on any colourway.
    borderColor: PANE.edge,
    backgroundColor: PANE.glass,
    boxShadow: `0 18px 30px -20px ${PANE.fall}`,
  }),
  sheet: css({
    position: "relative",
    width: "118px",
    height: "118px",
    borderRadius: "14px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "transparent",
    backgroundColor: PANE.fill,
    boxShadow: `0 1px 2px ${PANE.fall}, 0 12px 24px -16px ${PANE.fall}`,
  }),
  // The sheet in front: the pane's rim of glass, and no line of another colour.
  sheetLive: css({
    boxShadow: `0 0 0 4px ${PANE.glass}, 0 16px 30px -14px ${PANE.fall}`,
  }),
  sheetLabel: css({
    position: "absolute",
    insetInlineStart: "10px",
    insetBlockEnd: "8px",
    fontFamily: fontFamily.mono,
    fontSize: "0.625rem",
    whiteSpace: "nowrap",
  }),
}

/* ── The scenes ─────────────────────────────────────────────────────── */

function CompileScene() {
  return (
    <Scene
      width={230}
      height={120}
      iso
      live={["M 58 60 H 90", "M 140 60 H 172"]}
    >
      <At x={16} y={50} up={10}>
        <Tile icon={FileCodeIcon} size={42} caption="card.tsx" />
      </At>
      <At x={50} y={50} up={30} after={90}>
        <Tile icon={CpuIcon} size={50} variant="accent" caption="compile" />
      </At>
      <At x={84} y={50} up={10} after={220}>
        <Tile icon={FileScriptIcon} size={42} caption="kirana.css" />
      </At>
    </Scene>
  )
}

const FRAMEWORK_BRANDS = [
  SVGL.react,
  SVGL.vue,
  SVGL.svelte,
  SVGL.solidjs,
  SVGL.astro,
  SVGL.nextjs,
] as const

function FrameworksScene() {
  return (
    <Scene width={180} height={150} iso>
      <At x={50} y={50}>
        <div sx={styles.plate} style={{ width: 164, height: 116 }} />
      </At>
      {FRAMEWORK_BRANDS.map((brand, i) => (
        <At
          key={brand.title}
          x={22 + (i % 3) * 28}
          y={34 + Math.floor(i / 3) * 32}
          z={10}
          up={34}
          after={i * 55}
        >
          <Tile brand={brand} size={36} />
        </At>
      ))}
    </Scene>
  )
}

function MigrateScene() {
  const sheets = [
    { label: "tailwind" },
    { label: "stylex" },
    { label: "kirana", live: true },
  ]
  return (
    <Scene width={170} height={170} iso sx={css({ translate: "0 8%" })}>
      {sheets.map((sheet, i) => (
        <At
          key={sheet.label}
          x={50}
          y={50}
          z={i * 22}
          up={i * 40 - 10}
          after={(2 - i) * 40}
        >
          <div sx={[styles.sheet, sheet.live ? styles.sheetLive : null]}>
            <span sx={styles.sheetLabel}>
              <T tone={sheet.live ? "prompt" : "muted"}>{sheet.label}</T>
            </span>
          </div>
        </At>
      ))}
    </Scene>
  )
}

function ReferenceScene() {
  return (
    <Scene width={200} height={150} iso>
      <At x={50} y={50} up={26}>
        <Card title="@kirana-style/core" width={176}>
          <Row>
            <Tag tone="accent">fn</Tag>
            <T tone="strong">css()</T>
          </Row>
          <Row>
            <Tag tone="accent">fn</Tag>
            <T tone="strong">props()</T>
          </Row>
          <Row>
            <Tag tone="accent">fn</Tag>
            <T tone="strong">defineTokens()</T>
          </Row>
        </Card>
      </At>
    </Scene>
  )
}

function ProjectScene() {
  return (
    <Scene
      width={250}
      height={130}
      iso
      wires={["M 146 65 H 196"]}
      live={["M 58 65 H 102"]}
      dashed
    >
      <At x={16} y={50} up={12}>
        <Tile
          icon={Flag01Icon}
          size={42}
          badge={{
            tone: "success",
            label: <Icon icon={Tick02Icon} size="0.5rem" />,
          }}
          caption="status"
        />
      </At>
      <At x={50} y={50} up={26} after={110}>
        <Tile
          icon={FileEditIcon}
          size={48}
          variant="accent"
          caption="roadmap"
        />
      </At>
      <At x={84} y={50} up={12} after={220}>
        <Tile icon={UserGroupIcon} size={42} caption="contribute" />
      </At>
    </Scene>
  )
}

const SCENES: Record<Shortcut["tab"], () => React.ReactNode> = {
  docs: CompileScene,
  frameworks: FrameworksScene,
  guides: MigrateScene,
  reference: ReferenceScene,
  project: ProjectScene,
}

export function DocsShortcuts() {
  return (
    <nav sx={styles.grid} aria-label="Documentation sections">
      {SHORTCUTS.map((group, index) => {
        const tab = TABS.find((candidate) => candidate.id === group.tab)!
        const SceneFor = SCENES[group.tab]
        return (
          <IllustratedCard
            key={group.tab}
            tone={tab.accent}
            way={wayOfTab(TABS, tab)}
            wide={index === 0}
            art={<SceneFor />}
            title={tab.label}
            href={tab.href}
            text={group.text}
            links={group.links}
          />
        )
      })}
    </nav>
  )
}
