/**
 * The surfaces around the compiler (the CLI, agents, editors, lint): a picture card each, the
 * drawing on a field of its own colourway.
 */
import { css } from "@kirana-style/core"
import ChatGptIcon from "@hugeicons/core-free-icons/ChatGptIcon"
import CommandLineIcon from "@hugeicons/core-free-icons/CommandLineIcon"
import FileCodeIcon from "@hugeicons/core-free-icons/FileCodeIcon"
import FileScriptIcon from "@hugeicons/core-free-icons/FileScriptIcon"
import RoboticIcon from "@hugeicons/core-free-icons/RoboticIcon"
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon"
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon"
import { SVGL } from "@/generated/svgl-icons.gen"

import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"

import { PictureCard } from "@/components/bloom/picture-card"
import { PillLinks } from "@/components/site/illustrated-card"
import {
  At,
  Card,
  Caret,
  Pill,
  Row,
  Scene,
  T,
  Tag,
  Tile,
} from "@/components/site/visuals"

const styles = {
  editor: css({
    display: "grid",
    gridTemplateColumns: "auto auto",
    alignItems: "center",
    gap: spacing[5],
  }),
  editors: css({ display: "grid", gap: spacing[4] }),
  file: css({ position: "relative", paddingBlockEnd: "1.75rem" }),
  server: css({
    position: "absolute",
    insetInlineEnd: "-1.25rem",
    insetBlockEnd: 0,
  }),
  grid: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.md]: spacing[4] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(2, minmax(0, 1fr))",
    },
  }),
}

function CliArt() {
  return (
    <Card title="~/app" icon={CommandLineIcon} width={290}>
      <Row flat typed={0}>
        <T tone="prompt">$</T>
        <T tone="strong">kirana-style check src</T>
      </Row>
      <Row flat typed={1}>
        <T tone="danger">× KRN1401</T>
        <T>relation-without-anchor</T>
      </Row>
      <Row flat typed={2}>
        <T tone="muted">{"  (src/menu.tsx)"}</T>
      </Row>
      <Row flat typed={3}>
        <T tone="prompt">help:</T>
        <T tone="muted">apply relation.anchor</T>
      </Row>
      <Row flat typed={4}>
        <T tone="muted">1 diagnostic(s), 1 error(s)</T>
      </Row>
      <Row flat typed={5}>
        <T tone="prompt">$</T>
        <Caret />
      </Row>
    </Card>
  )
}

function LlmArt() {
  // Two sources on the left (the docs as text, and the skills an agent installs) join in one
  // line, which parts again for the three readers: no line crosses another.
  const sources = [51, 122]
  const readers = [31, 85, 139]
  return (
    <Scene
      width={320}
      height={170}
      wires={[
        ...sources.map((y) => `M 70 ${y} C 104 ${y}, 104 85, 136 85`),
        ...readers.map((y) => `M 136 85 C 170 85, 170 ${y}, 200 ${y}`),
      ]}
    >
      <At x={14} y={30}>
        <Tile
          icon={FileScriptIcon}
          variant="accent"
          size={44}
          caption="llms.txt"
        />
      </At>
      <At x={14} y={72}>
        <Tile icon={SparklesIcon} size={44} caption="skills" />
      </At>
      <At x={70} y={18}>
        <Tile icon={ChatGptIcon} caption="ChatGPT" captionAt="end" />
      </At>
      <At x={70} y={50}>
        <Tile brand={SVGL.claude} caption="Claude" captionAt="end" />
      </At>
      <At x={70} y={82}>
        <Tile icon={RoboticIcon} caption="your agent" captionAt="end" />
      </At>
    </Scene>
  )
}

function EditorArt() {
  // The editors the language server has an extension for, and the file as one of them shows it:
  // the summary after its `sx` lit, the server's name on the window's corner.
  return (
    <div sx={styles.editor}>
      <div sx={styles.editors}>
        <Tile brand={SVGL.vscode} size={36} />
        <Tile brand={SVGL.zed} size={36} />
      </div>
      <div sx={styles.file}>
        <Card title="menu.tsx" icon={FileCodeIcon} width={236}>
          <Row flat>
            <T tone="muted">{"<ul sx={menu} />"}</T>
          </Row>
          <Row flat lit>
            <T tone="info">grid · gap 4px · p 4px</T>
          </Row>
          <Row flat>
            <T tone="muted">rotate: {"{"}</T>
          </Row>
          <Row flat>
            <T>{"  [menu.within(open)]: "}</T>
            <T tone="info">"180deg"</T>
          </Row>
        </Card>
        <span sx={styles.server}>
          <Pill mono active>
            <Tag tone="success" icon={Tick02Icon} />
            kirana-style lsp
          </Pill>
        </span>
      </div>
    </div>
  )
}

function LintArt() {
  // Oxlint, ESLint and Biome run one set of rules: three lines in, to the rules, and three out
  // to the files, none crossing another.
  const linters = [26, 87, 149]
  const files = [37, 93, 149]
  return (
    <Scene
      width={340}
      height={186}
      wires={[
        ...linters.map((y) => `M 52 ${y} C 96 ${y}, 96 93, 134 93`),
        ...files.map((y) => `M 178 93 C 204 93, 198 ${y}, 222 ${y}`),
      ]}
    >
      <At x={10} y={14}>
        <Tile brand={SVGL.oxc} size={32} caption="Oxlint" />
      </At>
      <At x={10} y={47}>
        <Tile brand={SVGL.eslint} size={32} caption="ESLint" />
      </At>
      <At x={10} y={80}>
        <Tile brand={SVGL.biome} size={32} caption="Biome" />
      </At>
      <At x={46} y={50}>
        <Tile mark size={42} variant="accent" />
      </At>
      <At x={80} y={20}>
        <Pill mono>
          <Tag tone="success" icon={Tick02Icon} />
          button.tsx
        </Pill>
      </At>
      <At x={80} y={50}>
        <Pill mono active>
          <Tag tone="danger">1</Tag>
          menu.tsx
        </Pill>
      </At>
      <At x={80} y={80}>
        <Pill mono>
          <Tag tone="success" icon={Tick02Icon} />
          card.tsx
        </Pill>
      </At>
    </Scene>
  )
}

const ITEMS: {
  title: string
  note: string
  way: Colourway
  text: string
  href: string
  art: () => React.ReactNode
}[] = [
  {
    title: "The CLI",
    note: "kirana-style",
    way: "azure",
    text: "kirana-style init sets a project up and doctor checks it; build and dev compile a tree; check, analyze, export and trace report every diagnostic (as GitHub annotations in CI), size the stylesheet, describe the design system and ask which declaration wins a property and why; migrate and ui bring in styles and components.",
    href: "/docs/tooling/cli",
    art: CliArt,
  },
  {
    title: "Language models and agents",
    note: "llms.txt",
    way: "ember",
    text: "Agent skills for writing Kirana, building a design system on it and migrating to it, installed with npx skills add; llms.txt, llms-full.txt and a markdown twin of every page, with Copy page and Open in ChatGPT or Claude.",
    href: "/docs/project/llms",
    art: LlmArt,
  },
  {
    title: "Editors",
    note: "lsp",
    way: "orchid",
    text: "kirana-style lsp with VS Code and Zed extensions: the CSS on hover, swatches, a summary after every sx, completion and diagnostics as you type.",
    href: "/docs/tooling/editor",
    art: EditorArt,
  },
  {
    title: "Lint",
    note: "three linters",
    way: "lagoon",
    text: "@kirana-style/eslint-plugin under Oxlint or ESLint with identical results, and @kirana-style/biome-plugin under Biome: the compiler's diagnostics and the overrides that silently lose.",
    href: "/docs/tooling/lint",
    art: LintArt,
  },
]

/** The command line, agents, editors and lint, each linking to its documentation: a chapter of `/compiler`. */
export function Tools() {
  return (
    <div sx={styles.grid}>
      {ITEMS.map((item, index) => (
        <PictureCard
          key={item.title}
          way={item.way}
          art={<item.art />}
          number={String(index + 1).padStart(2, "0")}
          title={item.title}
          note={item.note}
          text={item.text}
        >
          <PillLinks links={[{ title: "Read the docs", href: item.href }]} />
        </PictureCard>
      ))}
    </div>
  )
}
