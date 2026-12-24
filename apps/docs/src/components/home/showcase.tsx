/**
 * "Source in, CSS out": a tab per job, each a real file and what the compiler did with it, in one dark
 * editor window whose panes change with the job. The terminal types its command and prints what
 * the compiler prints; switching tabs replays it, and under reduced motion everything is there.
 * Nothing in a pane is written by hand: sources, CSS, diagnostics and the commands' answers come
 * from the build (`examples.gen`, `showcase.gen`, `runs.gen`).
 */
import { useState } from "react"
import { css, keyframes } from "@kirana-style/core"
import AlertDiamondIcon from "@hugeicons/core-free-icons/AlertDiamondIcon"
import ArrowDataTransferHorizontalIcon from "@hugeicons/core-free-icons/ArrowDataTransferHorizontalIcon"
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon"
import CodeIcon from "@hugeicons/core-free-icons/CodeIcon"
import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon"
import LinkSquare02Icon from "@hugeicons/core-free-icons/LinkSquare02Icon"
import PaintBoardIcon from "@hugeicons/core-free-icons/PaintBoardIcon"
import SearchList01Icon from "@hugeicons/core-free-icons/SearchList01Icon"
import ToggleOnIcon from "@hugeicons/core-free-icons/ToggleOnIcon"

import { accent } from "@workspace/docs-ui/accent.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import type { IconProps } from "@workspace/docs-ui/kit/icon"
import { radius, theme } from "@workspace/docs-ui/kit/theme"
import { field } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily, fontWeight } from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { ExamplePreview } from "@/components/markdown/example"
import { EDITOR } from "@/components/site/editor-window"
import { EXAMPLES } from "@/generated/examples.gen"
import { PROJECT, RUNS } from "@/generated/runs.gen"
import { SHOWCASE } from "@/generated/showcase.gen"

import { HomeSection } from "./frame"

type Tab = {
  id: string
  label: string
  icon: IconProps["icon"]
  caption: string
  href: string
}

const TABS: readonly Tab[] = [
  {
    id: "compile",
    label: "Compile",
    icon: CodeIcon,
    caption:
      "Conditions sit inside the value they change. Each declaration becomes one class, shared by every module that writes it.",
    href: "/docs/start/how-it-works",
  },
  {
    id: "merge",
    label: "Merge",
    icon: GitMergeIcon,
    caption:
      "A later handle replaces the entries it names and keeps the rest: the quiet button takes a new base and hover colour, and keeps the shape.",
    href: "/docs/styling/merging",
  },
  {
    id: "trace",
    label: "Trace",
    icon: SearchList01Icon,
    caption:
      "The quiet style replaced the button's base background and kept its hover. kirana-style trace names the entry that wins at a line, and the step of the precedence ladder that decided it.",
    href: "/docs/tooling/debugging",
  },
  {
    id: "relations",
    label: "Relations",
    icon: LinkSquare02Icon,
    caption:
      "Style one element from another's state. The relation is declared once, the anchor sits on the element that has the state, and the compiler checks both ends.",
    href: "/docs/styling/relations",
  },
  {
    id: "states",
    label: "States",
    icon: ToggleOnIcon,
    caption:
      "A headless library's states are typed condition keys, generated from its own declarations. A misspelt state is a type error, and the compiler refuses a key it cannot read.",
    href: "/docs/styling/states",
  },
  {
    id: "tokens",
    label: "Tokens",
    icon: PaintBoardIcon,
    caption:
      "A token is a typed constant. With variable: true it becomes a custom property that a subtree can override: one light-dark() pair, no dark variant.",
    href: "/docs/tokens/overview",
  },
  {
    id: "diagnostics",
    label: "Diagnostics",
    icon: AlertDiamondIcon,
    caption:
      "The anchor was left off, so the chevron would never rotate. In a class string that fails silently; here the build stops and says why.",
    href: "/docs/tooling/diagnostics",
  },
  {
    id: "migrate",
    label: "Migrate",
    icon: ArrowDataTransferHorizontalIcon,
    caption:
      "kirana-style migrate tailwind rewrote this class string, dark variant included. Anything it cannot decide goes into a report instead of a guess.",
    href: "/docs/migration/from-tailwind",
  },
]

/** Which compiled example each live tab shows. */
const EXAMPLE_FOR: Record<string, string> = {
  compile: "compile-card",
  merge: "button-variants",
  relations: "relation-field",
  tokens: "tokens-theme",
}

/** How fast the terminal types, and how fast the stylesheet streams in. */
const CHAR_MS = 28
const LINE_MS = 22

const REDUCED = "@media (prefers-reduced-motion: reduce)"

/** A typed line: its width grows a character at a time (`steps()` set per line). */
const type = keyframes({
  from: { width: "0ch" },
  to: { width: "var(--chars)" },
})
/** Output appearing once the command finishes. */
const appear = keyframes({
  from: { opacity: 0, translate: "0 3px" },
  to: { opacity: 1, translate: "0 0" },
})
const blink = keyframes({
  "0%, 49%": { opacity: 1 },
  "50%, 100%": { opacity: 0 },
})

/** The window's areas for each layout, on wide screens; narrow ones stack the panes. */
const LAYOUT = {
  build: css({
    gridTemplateColumns: {
      [breakpoint.lg]: "minmax(0, 1.1fr) minmax(0, 1fr)",
    },
    gridTemplateRows: { [breakpoint.lg]: "auto minmax(0, 1fr) auto" },
    gridTemplateAreas: {
      [breakpoint.lg]: '"source preview" "source output" "terminal output"',
    },
  }),
  check: css({
    gridTemplateColumns: {
      [breakpoint.lg]: "minmax(0, 1.1fr) minmax(0, 1fr)",
    },
    gridTemplateRows: { [breakpoint.lg]: "minmax(0, 1fr)" },
    gridTemplateAreas: { [breakpoint.lg]: '"source terminal"' },
  }),
  // The source above, the answer under it at full width: trace aligns its columns wide.
  trace: css({
    gridTemplateColumns: { [breakpoint.lg]: "minmax(0, 1fr)" },
    gridTemplateRows: { [breakpoint.lg]: "minmax(0, 1fr) auto" },
    gridTemplateAreas: { [breakpoint.lg]: '"source" "terminal"' },
  }),
  migrate: css({
    gridTemplateColumns: {
      [breakpoint.lg]: "minmax(0, 1fr) minmax(0, 1fr)",
    },
    gridTemplateRows: { [breakpoint.lg]: "minmax(0, 1fr) auto" },
    gridTemplateAreas: {
      [breakpoint.lg]: '"source output" "terminal terminal"',
    },
  }),
}

const AREA = {
  source: css({ gridArea: { [breakpoint.lg]: "source" } }),
  preview: css({ gridArea: { [breakpoint.lg]: "preview" } }),
  output: css({ gridArea: { [breakpoint.lg]: "output" } }),
  terminal: css({ gridArea: { [breakpoint.lg]: "terminal" } }),
}

/** The window is always dark, so its accent is a light blue that reads on it in either scheme. */
const sunlit = css({
  [accent.base]: "oklch(0.84 0.09 268)",
  [accent.on]: "oklch(0.17 0.008 270)",
})

const styles = {
  // One window, dark in both schemes: a title bar with the lights and the examples as browser
  // tabs, then the caption and the panes. `color-scheme` takes every token inside to its dark side.
  shell: css({
    colorScheme: "dark",
    overflow: "hidden",
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    padding: { base: spacing[2], [breakpoint.md]: spacing[8] },
    color: EDITOR.text,
  }),
  // The jobs are chosen on the page, above the window: a quiet track of words, the open one on a
  // plate of the page's white.
  control: css({
    display: "grid",
    gap: spacing[4],
  }),
  tabScroll: css({
    overflowX: "auto",
    scrollbarWidth: "none",
    borderRadius: "0.75rem",
    backgroundColor: theme.muted,
  }),
  tabList: css({
    position: "relative",
    display: "grid",
    // As wide as its track, or as its jobs at their narrowest when the track is narrower: the
    // columns stay equal either way, so the plate's share of the width is always one job.
    width: `max(100%, calc(${TABS.length} * 6.75rem + 6px))`,
    gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))`,
    padding: "3px",
  }),
  // The plate slides to the open job: the choice moves, it does not blink.
  plate: css({
    position: "absolute",
    insetBlock: "3px",
    insetInlineStart: "3px",
    width: `calc((100% - 6px) / ${TABS.length})`,
    borderRadius: "0.5625rem",
    backgroundColor: theme.background,
    transitionProperty: "translate",
    transitionDuration: { base: "300ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  tab: css({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    height: "2.25rem",
    borderStyle: "none",
    borderRadius: "0.5625rem",
    position: "relative",
    backgroundColor: "transparent",
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
      '[aria-selected="true"]': theme.foreground,
    },
    fontSize: "0.8125rem",
    fontWeight: fontWeight.medium,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: theme.ring,
    transitionProperty: "background-color, color",
    transitionDuration: "150ms",
  }),
  // On a page of its own the scene carries its caption inside the window, on a pane of the
  // window's own dark: words set straight on the field cannot be read on every colourway.
  sceneCaption: css({
    margin: 0,
    marginBlockEnd: spacing[2],
    paddingInline: spacing[4],
    paddingBlock: spacing[3],
    borderRadius: "0.875rem",
    backgroundColor: EDITOR.background,
    boxShadow: `inset 0 0 0 1px ${EDITOR.border}`,
    fontSize: "0.875rem",
    lineHeight: "1.6",
    color: EDITOR.text,
  }),
  // What the window shows, and where to read more.
  captionRow: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: `${spacing[2]} ${spacing[8]}`,
    minHeight: { [breakpoint.lg]: "3.25rem" },
  }),
  caption: css({
    flex: "1 1 24rem",
    maxWidth: "50rem",
    margin: 0,
    fontSize: "0.9375rem",
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  readHow: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[1],
    flexShrink: 0,
    whiteSpace: "nowrap",
    fontSize: "0.875rem",
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    textDecorationLine: { base: "none", ":hover": "underline" },
    textUnderlineOffset: "3px",
  }),

  // The editor window: dark in both schemes, its panes separated by the frame's own colour.
  window: css({
    display: "grid",
    gap: "6px",
    height: { base: "auto", [breakpoint.lg]: "34rem" },
    color: EDITOR.text,
  }),
  pane: css({
    display: "grid",
    gridTemplateRows: "auto minmax(0, 1fr)",
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    borderRadius: "0.875rem",
    backgroundColor: EDITOR.background,
    backdropFilter: "blur(22px) saturate(1.4)",
    boxShadow: `inset 0 0 0 1px ${EDITOR.border}`,
  }),
  paneBar: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[1],
    minWidth: 0,
    height: "2.25rem",
    paddingInline: spacing[2],
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: EDITOR.border,
    backgroundColor: EDITOR.bar,
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  fileTab: css({
    flexShrink: 0,
    paddingInline: spacing["2.5"],
    paddingBlock: spacing[1],
    borderRadius: radius.sm,
    fontFamily: fontFamily.sans,
    fontSize: "0.75rem",
    color: EDITOR.muted,
    whiteSpace: "nowrap",
  }),
  paneNote: css({
    marginInlineStart: "auto",
    paddingInline: spacing[2],
    fontSize: "0.6875rem",
    color: EDITOR.muted,
    whiteSpace: "nowrap",
  }),
  fileTabOn: css({
    backgroundColor: "rgb(255 255 255 / 0.08)",
    color: EDITOR.text,
  }),
  scroll: css({
    minHeight: 0,
    overflow: "auto",
    maxHeight: { base: "22rem", [breakpoint.lg]: "none" },
    scrollbarWidth: "thin",
    scrollbarColor: `${EDITOR.gutter} transparent`,
  }),
  code: css({
    margin: 0,
    paddingBlock: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: "0.78rem",
    lineHeight: "1.7",
    tabSize: 2,
  }),
  line: css({
    display: "flex",
    minWidth: "max-content",
    paddingInlineEnd: spacing[4],
    whiteSpace: "pre",
  }),
  number: css({
    flexShrink: 0,
    width: "2.75rem",
    paddingInlineEnd: spacing[3],
    textAlign: "end",
    color: EDITOR.gutter,
    userSelect: "none",
  }),
  // A line of the stylesheet arriving after the build.
  streamed: css({
    animationName: { base: appear, [REDUCED]: "none" },
    animationDuration: "180ms",
    animationTimingFunction: "ease-out",
    animationFillMode: "both",
  }),
  // The rendered result, in its dark side like everything in the window.
  preview: css({
    display: "grid",
    placeItems: "center",
    minHeight: "8.5rem",
    padding: spacing[5],
    color: EDITOR.text,
  }),
  terminal: css({
    margin: 0,
    padding: spacing[3],
    whiteSpace: "pre-wrap",
    fontFamily: fontFamily.mono,
    fontSize: "0.78rem",
    lineHeight: "1.7",
    color: EDITOR.text,
  }),
  command: css({ display: "flex", whiteSpace: "pre" }),
  prompt: css({ color: "#7ee787" }),
  typed: css({
    display: "inline-block",
    // Its own width, always: on a narrow pane the line scrolls instead of cutting the command.
    flexShrink: 0,
    overflow: "hidden",
    verticalAlign: "bottom",
    width: { base: "var(--chars)" },
    animationName: { base: type, [REDUCED]: "none" },
    animationFillMode: "both",
  }),
  caret: css({
    display: "inline-block",
    width: "0.55em",
    height: "1.1em",
    marginInlineStart: "1px",
    verticalAlign: "-0.2em",
    backgroundColor: EDITOR.text,
    animationName: { base: blink, [REDUCED]: "none" },
    animationDuration: "1s",
    animationTimingFunction: "steps(1)",
    animationIterationCount: "infinite",
  }),
  error: css({ color: "#ff7b72", fontWeight: fontWeight.semibold }),
  muted: css({ color: EDITOR.muted }),
  help: css({ color: "#79c0ff" }),
  // An aligned answer keeps its columns: the pane scrolls instead of wrapping it.
  unwrapped: css({ whiteSpace: "pre" }),
}

/** Numbered, highlighted lines; `stream` makes them arrive one after another from that delay. */
function Lines({ html, stream }: { html: string; stream?: number }) {
  const lines = html.replace(/\n$/, "").split("\n")
  return (
    <pre sx={styles.code} data-slot="code-block-source">
      <code>
        {lines.map((line, index) => (
          <span
            key={index}
            sx={[styles.line, stream === undefined ? null : styles.streamed]}
            style={
              stream === undefined
                ? undefined
                : { animationDelay: `${stream + index * LINE_MS}ms` }
            }
          >
            <span sx={styles.number}>{index + 1}</span>
            <span dangerouslySetInnerHTML={{ __html: line || " " }} />
          </span>
        ))}
      </code>
    </pre>
  )
}

/** A pane: a bar of file tabs, then its body. */
function Pane({
  tabs,
  note,
  area,
  children,
}: {
  tabs: readonly string[]
  /** Muted words at the bar's end: what the file is, not another file. */
  note?: string
  area: keyof typeof AREA
  children: React.ReactNode
}) {
  return (
    <section sx={[styles.pane, AREA[area]]} aria-label={tabs[0]}>
      <div sx={styles.paneBar}>
        {tabs.map((tab, index) => (
          <span
            key={tab}
            sx={[styles.fileTab, index === 0 ? styles.fileTabOn : null]}
          >
            {tab}
          </span>
        ))}
        {note ? <span sx={styles.paneNote}>{note}</span> : null}
      </div>
      <div sx={styles.scroll}>{children}</div>
    </section>
  )
}

/** How long typing these commands takes, in milliseconds. */
const typingTime = (commands: readonly string[]) =>
  commands.reduce((total, command) => total + command.length * CHAR_MS + 250, 0)

/** A terminal: each command typed in turn, then what it printed. */
function Terminal({
  commands,
  children,
}: {
  commands: readonly string[]
  children?: React.ReactNode
}) {
  // Each command starts once the ones before it are typed; the output follows the last.
  const starts = commands.map(
    (_, index) => 150 + typingTime(commands.slice(0, index))
  )
  const end = 150 + typingTime(commands)
  return (
    <pre sx={styles.terminal}>
      {commands.map((command, index) => {
        const delay = starts[index]!
        return (
          <span key={command} sx={styles.command}>
            <span sx={styles.prompt}>$ </span>
            <span
              sx={styles.typed}
              style={
                {
                  "--chars": `${command.length}ch`,
                  animationDuration: `${command.length * CHAR_MS}ms`,
                  animationDelay: `${delay}ms`,
                  animationTimingFunction: `steps(${command.length})`,
                } as React.CSSProperties
              }
            >
              {command}
            </span>
          </span>
        )
      })}
      {children ? (
        <span
          sx={styles.streamed}
          style={{ display: "block", animationDelay: `${end}ms` }}
        >
          {children}
        </span>
      ) : null}
      <span sx={styles.caret} />
    </pre>
  )
}

/** The line `build` and `check` end with: the warnings only when there are some. */
function summary(diagnostics: readonly { severity: string }[]): string {
  const count = (severity: string) =>
    diagnostics.filter((diagnostic) => diagnostic.severity === severity).length
  const warnings = count("warning")
  return `${diagnostics.length} diagnostic(s), ${count("error")} error(s)${warnings > 0 ? `, ${warnings} warning(s)` : ""}`
}

function BuildWindow({ name }: { name: string }) {
  const example = EXAMPLES[name]!
  const file = `src/examples/${name}.tsx`
  const commands = [`kirana-style build ${file} --out kirana.css`]
  return (
    <div sx={[styles.window, LAYOUT.build]}>
      <Pane tabs={[`${name}.tsx`]} area="source">
        <Lines html={example.sourceHtml} />
      </Pane>
      <Pane tabs={["Preview"]} area="preview">
        <div sx={styles.preview}>
          <ExamplePreview name={name} />
        </div>
      </Pane>
      <Pane tabs={["kirana.css"]} area="output">
        <Lines html={example.cssHtml} stream={typingTime(commands) + 200} />
      </Pane>
      <Pane tabs={["Terminal"]} area="terminal">
        <Terminal commands={commands}>
          <span sx={styles.muted}>{summary(example.diagnostics)}</span>
        </Terminal>
      </Pane>
    </div>
  )
}

/** A line of a report as a terminal colours it: the title and underline red, help blue, the frame muted. */
function reportLine(line: string) {
  if (/^\s*(×|· +\S)/.test(line)) return styles.error
  if (/^\s*help:/.test(line)) return styles.help
  if (/^\s*(╭─|╰─)/.test(line)) return styles.muted
  return null
}

function CheckWindow() {
  const snippet = SHOWCASE.diagnostic!
  return (
    <div sx={[styles.window, LAYOUT.check]}>
      <Pane tabs={["menu.tsx"]} area="source">
        <Lines html={snippet.html} />
      </Pane>
      <Pane tabs={["Terminal"]} area="terminal">
        <Terminal commands={["kirana-style check menu.tsx"]}>
          {`${snippet.report}\n`.split("\n").map((line, index) => (
            <span key={index} sx={reportLine(line)}>
              {line}
              {"\n"}
            </span>
          ))}
          <span sx={styles.muted}>{summary(snippet.diagnostics)}</span>
        </Terminal>
      </Pane>
    </div>
  )
}

/** A line of `trace`'s answer: the winning entry stands out, the heading is quiet. */
function traceLine(line: string) {
  if (/^\s*✓/.test(line)) return styles.help
  if (!/^\s/.test(line)) return styles.muted
  return null
}

/** Which entry wins at a line, as `kirana-style trace` answers it for the button beside it. */
function TraceWindow() {
  const run = RUNS.trace
  return (
    <div sx={[styles.window, LAYOUT.trace]}>
      <Pane tabs={["button.tsx"]} area="source">
        <Lines html={PROJECT["src/button.tsx"]!.html} />
      </Pane>
      <Pane tabs={["Terminal"]} area="terminal">
        <Terminal commands={[run.command]}>
          {`${run.output}\n`.split("\n").map((line, index) => (
            <span key={index} sx={[styles.unwrapped, traceLine(line)]}>
              {line}
              {"\n"}
            </span>
          ))}
        </Terminal>
      </Pane>
    </div>
  )
}

/** A headless library's states as conditions: the source, and the stylesheet `build` wrote. */
function StatesWindow() {
  const run = RUNS.states
  return (
    <div sx={[styles.window, LAYOUT.migrate]}>
      <Pane tabs={["switch.tsx"]} area="source">
        <Lines html={PROJECT["src/switch.tsx"]!.html} />
      </Pane>
      <Pane tabs={["kirana.css"]} area="output">
        <Lines html={run.html} stream={typingTime([run.command]) + 200} />
      </Pane>
      <Pane tabs={["Terminal"]} area="terminal">
        <Terminal commands={[run.command]} />
      </Pane>
    </div>
  )
}

/** The window for a tab. */
function TabWindow({ id }: { id: Tab["id"] }) {
  if (id === "diagnostics") return <CheckWindow />
  if (id === "migrate") return <MigrateWindow />
  if (id === "trace") return <TraceWindow />
  if (id === "states") return <StatesWindow />
  return <BuildWindow name={EXAMPLE_FOR[id]!} />
}

/** The commands the migration guide gives, without their comments. */
const MIGRATE_COMMANDS = SHOWCASE["migrate-tailwind-command"]!.source.split(
  "\n"
)
  .map((line) => line.replace(/\s+#.*$/, "").trim())
  .filter(
    (line) => line.includes("--write") || line.startsWith("kirana-style check")
  )

function MigrateWindow() {
  return (
    <div sx={[styles.window, LAYOUT.migrate]}>
      <Pane tabs={["card.tsx"]} note="before · Tailwind" area="source">
        <Lines html={SHOWCASE["migrate-before"]!.html} />
      </Pane>
      <Pane tabs={["card.tsx"]} note="after · Kirana" area="output">
        <Lines
          html={SHOWCASE["migrate-after"]!.html}
          stream={typingTime(MIGRATE_COMMANDS.slice(0, 1)) + 200}
        />
      </Pane>
      <Pane tabs={["Terminal"]} area="terminal">
        <Terminal commands={MIGRATE_COMMANDS} />
      </Pane>
    </div>
  )
}

/** Each job has a field of its own behind its window: the colour changes with the tab. */
const SHOW_WAYS = [
  field.azure,
  field.orchid,
  field.iris,
  field.garnet,
  field.lagoon,
  field.ember,
  field.night,
  field.citrus,
] as const

function wayOf(id: Tab["id"]) {
  const index = TABS.findIndex((item) => item.id === id)
  return SHOW_WAYS[Math.max(index, 0) % SHOW_WAYS.length]
}

export function Showcase() {
  const [value, setValue] = useState(TABS[0]!.id)
  const tab = TABS.find((item) => item.id === value) ?? TABS[0]!

  // ← and → move between the tabs, Home and End to the ends, as a tab list does.
  const onKeyDown = (event: React.KeyboardEvent) => {
    const index = TABS.findIndex((item) => item.id === value)
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? TABS.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    setValue(TABS[next]!.id)
    document.getElementById(`showcase-tab-${TABS[next]!.id}`)?.focus()
  }

  return (
    <HomeSection
      number="01"
      eyebrow="Source in, CSS out"
      title="Every panel is the compiler's own output"
      lede="Each tab is a file in this site and what the compiler in this repository made of it, generated at build time and never written by hand."
    >
      <div sx={styles.control}>
        <div sx={styles.tabScroll}>
          <div
            role="tablist"
            aria-label="What the compiler does"
            sx={styles.tabList}
            onKeyDown={onKeyDown}
          >
            <span
              aria-hidden="true"
              sx={styles.plate}
              style={{
                translate: `${TABS.findIndex((item) => item.id === tab.id) * 100}% 0`,
              }}
            />
            {TABS.map((item) => {
              const on = item.id === value
              return (
                <button
                  key={item.id}
                  id={`showcase-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls="showcase-panel"
                  tabIndex={on ? 0 : -1}
                  sx={styles.tab}
                  onClick={() => setValue(item.id)}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>
        <div sx={styles.captionRow}>
          <p sx={styles.caption}>{tab.caption}</p>
          <DocsLink href={tab.href} sx={styles.readHow}>
            Read how
            <Icon icon={ArrowRight01Icon} size="0.75rem" />
          </DocsLink>
        </div>
      </div>
      <div
        id="showcase-panel"
        role="tabpanel"
        aria-labelledby={`showcase-tab-${tab.id}`}
        sx={[field.base, wayOf(tab.id), styles.shell, sunlit]}
      >
        {/* Keyed by the open tab, so the terminal types again whenever it is shown. */}
        <TabWindow key={tab.id} id={tab.id} />
      </div>
    </HomeSection>
  )
}

/**
 * One of the showcase's scenes on a page of its own: the same window, with the open tab's label in
 * the title bar instead of the tab list.
 */
export function ShowcaseScene({ id }: { id: Tab["id"] }) {
  const tab = TABS.find((item) => item.id === id)!
  return (
    <div
      sx={[field.base, wayOf(id), styles.shell, sunlit]}
      data-slot="showcase-scene"
    >
      <p sx={styles.sceneCaption}>{tab.caption}</p>
      <TabWindow id={id} />
    </div>
  )
}
