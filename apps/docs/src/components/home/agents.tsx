/**
 * "For agents": what a coding agent runs while it writes styles, and what the compiler answers it.
 * Three cards follow the loop the agent skill teaches (learn the names, check what was written, find
 * why a style looks wrong), each drawing a command and what it answered, read out of its JSON: a
 * token, a diagnostic, the entry that wins. Under them, a table of the other commands, each with
 * what it answers. Nothing in a drawing is typed by hand: every command ran on `showcase/project/`
 * when the site was generated (`runs.gen`), and each value shown is a field of what it printed.
 */
import { css } from "@kirana-style/core"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { accent, tint } from "@workspace/docs-ui/accent.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
} from "@workspace/docs-ui/kit/typography"
import { PANE, pane, tone } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { InlineCode } from "@/components/site/code-tokens"
import { PictureCard } from "@/components/bloom/picture-card"
import { PillLinks } from "@/components/site/illustrated-card"
import type { CardLink } from "@/components/site/illustrated-card"
import { DANGER } from "@/components/site/visuals"
import { LISTS, sentence } from "@/data/facts"
import { RUNS } from "@/generated/runs.gen"

import { HomeSection } from "./frame"

/** The green of a fix, by day and by night. */
const SUCCESS = "light-dark(oklch(0.5 0.13 155), oklch(0.8 0.14 155))"

const styles = {
  // The loop an agent runs, a card a step, in the order it runs them.
  loop: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.md]: spacing[4] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  // An answer: the command on a strip, then what it answered as the thing it is about.
  answerPane: css({
    width: "100%",
    overflow: "hidden",
    borderRadius: "1rem",
    textAlign: "start",
  }),
  answerCompact: css({ maxWidth: "21rem", borderRadius: "0.875rem" }),
  bodyCompact: css({ gap: spacing[2], padding: spacing[3] }),
  ran: css({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    alignItems: "baseline",
    gap: spacing[2],
    paddingInline: spacing[4],
    paddingBlock: spacing[3],
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: PANE.rim,
    backgroundColor: PANE.inner,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    lineHeight: "1.5",
    color: tone.ink,
  }),
  prompt: css({ color: tone.faint, userSelect: "none" }),
  ranText: css({ minWidth: 0, overflowWrap: "anywhere" }),
  body: css({
    display: "grid",
    gap: spacing[3],
    padding: spacing[4],
  }),
  head: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing[2],
    minWidth: 0,
  }),
  name: css({
    minWidth: 0,
    overflowWrap: "anywhere",
    fontFamily: fontFamily.mono,
    fontSize: "0.875rem",
    fontWeight: fontWeight.medium,
    color: tone.ink,
  }),
  kind: css({
    marginInlineStart: "auto",
    fontSize: "0.6875rem",
    color: tone.faint,
    whiteSpace: "nowrap",
  }),
  // A field of the answer: its key in small letters, its value in the code face.
  fields: css({
    display: "grid",
    borderRadius: "0.625rem",
    boxShadow: `inset 0 0 0 1px ${PANE.rim}`,
  }),
  fieldRow: css({
    display: "grid",
    gridTemplateColumns: "4.25rem minmax(0, 1fr)",
    alignItems: "center",
    gap: spacing[2],
    minHeight: "2.25rem",
    paddingInline: spacing[3],
    paddingBlock: spacing["1.5"],
    borderBlockStartWidth: { base: "1px", ":first-child": "0" },
    borderBlockStartStyle: "solid",
    borderBlockStartColor: PANE.rim,
  }),
  fieldKey: css({ fontSize: "0.75rem", color: tone.quiet }),
  fieldValue: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    minWidth: 0,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    lineHeight: "1.5",
    color: tone.ink,
  }),
  fieldText: css({ minWidth: 0, overflowWrap: "anywhere" }),
  swatch: css({
    flexShrink: 0,
    width: "0.875rem",
    height: "0.875rem",
    borderRadius: "0.25rem",
    boxShadow: "inset 0 0 0 1px oklch(0 0 0 / 0.12)",
  }),
  // The token's two colours, side by side: by day and by night.
  pair: css({
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    flexShrink: 0,
    width: "2rem",
    height: "2rem",
    overflow: "hidden",
    borderRadius: "0.5rem",
    boxShadow: "inset 0 0 0 1px oklch(0 0 0 / 0.12)",
  }),
  // The diagnostic: its severity and code, where it is, what is wrong, and the fix.
  badge: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing["1.5"],
    height: "1.5rem",
    paddingInline: spacing[2],
    borderRadius: "0.375rem",
    backgroundColor: `color-mix(in oklab, ${DANGER} 12%, transparent)`,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    fontWeight: fontWeight.medium,
    color: DANGER,
    whiteSpace: "nowrap",
  }),
  dot: css({
    width: "0.375rem",
    height: "0.375rem",
    borderRadius: "50%",
    backgroundColor: "currentColor",
  }),
  message: css({
    fontSize: "0.9375rem",
    fontWeight: fontWeight.medium,
    lineHeight: "1.45",
    letterSpacing: "-0.005em",
    color: tone.ink,
    textWrap: "pretty",
  }),
  place: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: tone.quiet,
    overflowWrap: "anywhere",
  }),
  help: css({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    alignItems: "baseline",
    gap: spacing[2],
    paddingInline: spacing[3],
    paddingBlock: spacing[2],
    borderRadius: "0.625rem",
    backgroundColor: `color-mix(in oklab, ${SUCCESS} 11%, transparent)`,
    fontSize: "0.8125rem",
    lineHeight: "1.5",
    color: tone.ink,
  }),
  helpKey: css({
    fontSize: "0.75rem",
    fontWeight: fontWeight.medium,
    color: SUCCESS,
  }),
  // The trace: each entry for the property, the winner first and marked.
  entry: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "center",
    gap: spacing[2],
    minHeight: "2.5rem",
    paddingInline: spacing[3],
    borderRadius: "0.625rem",
    backgroundColor: PANE.inner,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: tone.quiet,
  }),
  entryWins: css({
    backgroundColor: tone.paper,
    boxShadow: `0 0 0 1px ${PANE.rim}, 0 6px 14px -8px ${PANE.fall}`,
    color: tone.ink,
  }),
  entryValue: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    minWidth: 0,
  }),
  when: css({ color: tone.faint }),
  wins: css({
    paddingInline: spacing[2],
    paddingBlock: "0.125rem",
    borderRadius: "0.375rem",
    backgroundColor: tone.ink,
    fontFamily: fontFamily.sans,
    fontSize: "0.6875rem",
    fontWeight: fontWeight.medium,
    color: tone.onInk,
  }),
  lost: css({
    fontFamily: fontFamily.sans,
    fontSize: "0.6875rem",
    color: tone.faint,
  }),
  why: css({ fontSize: "0.75rem", lineHeight: "1.5", color: tone.quiet }),
  table: css({
    display: "grid",
    // Ruled rows on the page itself, with no box round them.
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  row: css({
    display: "grid",
    alignItems: "baseline",
    gap: { base: spacing[1], [breakpoint.md]: spacing[6] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr) auto",
      [breakpoint.md]: "10rem minmax(0, 1.1fr) minmax(0, 1.4fr) auto",
    },
    paddingInline: spacing[1],
    paddingBlock: spacing[4],
    borderBlockStartWidth: { base: "1px", ":first-child": "0" },
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    textDecorationLine: "none",
    color: theme.foreground,
    backgroundColor: { base: "transparent", ":is(a):hover": tint(5) },
  }),
  task: css({ fontWeight: fontWeight.medium }),
  command: css({
    gridColumn: { base: "1 / -1", [breakpoint.md]: "auto" },
    gridRow: { base: "2", [breakpoint.md]: "auto" },
  }),
  answer: css({
    color: theme.mutedForeground,
    gridColumn: { base: "1 / -1", [breakpoint.md]: "auto" },
    gridRow: { base: "3", [breakpoint.md]: "auto" },
  }),
  arrow: css({
    justifySelf: "end",
    gridColumn: { base: "2", [breakpoint.md]: "auto" },
    gridRow: { base: "1", [breakpoint.md]: "auto" },
    color: { base: theme.mutedForeground, ":is(a:hover *)": accent.base },
    transitionProperty: "color",
    transitionDuration: duration[150],
  }),
}

type Json = Record<string, unknown>

/** The first diagnostic `check --format json` printed for the misspelt property. */
const FIRST_DIAGNOSTIC = (JSON.parse(RUNS.check.output) as Json[])[0]!
/** The first token `export` printed. */
const TOKEN = ((JSON.parse(RUNS.export.output) as Json).tokens as Json[])[0]!
/** What `trace --format json` answered for the one question it was asked. */
const TRACE = (JSON.parse(RUNS.traceJson.output) as Json[])[0]!
const ENTRIES = TRACE.entries as Json[]

/** A field as the command printed it, without the quotes of a string. */
const text = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value)

/** The frame of an answer: the command that ran, then what it answered. */
function Answer({
  command,
  compact,
  children,
}: {
  command: string
  /** The answer alone, in a picture too low for the command above it. */
  compact?: boolean
  children: React.ReactNode
}) {
  return (
    <div sx={[pane, styles.answerPane, compact ? styles.answerCompact : null]}>
      {compact ? null : (
        <div sx={styles.ran}>
          <span sx={styles.prompt}>$</span>
          <span sx={styles.ranText}>{command}</span>
        </div>
      )}
      <div sx={[styles.body, compact ? styles.bodyCompact : null]}>
        {children}
      </div>
    </div>
  )
}

/** A key and its value, a row of the answer. A field the command did not print is left out. */
function Field({
  name,
  value,
  swatch,
}: {
  name: string
  value: unknown
  swatch?: boolean
}) {
  if (value === undefined) return null
  return (
    <div sx={styles.fieldRow}>
      <span sx={styles.fieldKey}>{name}</span>
      <span sx={styles.fieldValue}>
        {swatch ? (
          <span
            sx={styles.swatch}
            style={{ backgroundColor: text(value) }}
            aria-hidden="true"
          />
        ) : null}
        <span sx={styles.fieldText}>{text(value)}</span>
      </span>
    </div>
  )
}

/** `export`: a token as the design system declares it, its two colours shown. */
function TokenArt() {
  return (
    <Answer command={RUNS.export.command}>
      <div sx={styles.head}>
        <span sx={styles.pair} aria-hidden="true">
          <span style={{ backgroundColor: text(TOKEN.light) }} />
          <span style={{ backgroundColor: text(TOKEN.dark) }} />
        </span>
        <span sx={styles.name}>{text(TOKEN.identity)}</span>
        <span sx={styles.kind}>token</span>
      </div>
      <div sx={styles.fields}>
        <Field name="light" value={TOKEN.light} swatch />
        <Field name="dark" value={TOKEN.dark} swatch />
        <Field name="origin" value={TOKEN.origin} />
      </div>
    </Answer>
  )
}

/** `check`: the diagnostic, with its code, its place, what is wrong and the fix. */
export function DiagnosticArt({ compact }: { compact?: boolean }) {
  const help = FIRST_DIAGNOSTIC.help
  const fix = Array.isArray(help) ? help[0] : help
  return (
    <Answer command={RUNS.check.command} compact={compact}>
      <div sx={styles.head}>
        <span sx={styles.badge}>
          <span sx={styles.dot} aria-hidden="true" />
          {text(FIRST_DIAGNOSTIC.code)}
        </span>
        <span sx={styles.place}>{text(FIRST_DIAGNOSTIC.name)}</span>
      </div>
      <div sx={styles.message}>{text(FIRST_DIAGNOSTIC.message)}</div>
      {compact ? null : (
        <div sx={styles.place}>
          {text(FIRST_DIAGNOSTIC.file)}:{text(FIRST_DIAGNOSTIC.line)}:
          {text(FIRST_DIAGNOSTIC.column)}
        </div>
      )}
      {fix === undefined ? null : (
        <div sx={styles.help}>
          <span sx={styles.helpKey}>help</span>
          <span>{text(fix)}</span>
        </div>
      )}
    </Answer>
  )
}

/** `trace`: every entry for the property at that line, the one that wins first. */
function TraceArt() {
  const winner = ENTRIES[0]!
  return (
    <Answer command={RUNS.traceJson.command}>
      <div sx={styles.head}>
        <span sx={styles.name}>{text(TRACE.property)}</span>
        <span sx={styles.kind}>
          {text(TRACE.file)}:{text(TRACE.line)}
        </span>
      </div>
      {ENTRIES.map((entry, index) => {
        const conditions = (entry.conditions as Json[] | undefined) ?? []
        return (
          <div
            key={text(entry.class)}
            sx={[styles.entry, index === 0 ? styles.entryWins : null]}
          >
            <span sx={styles.entryValue}>
              <span
                sx={styles.swatch}
                style={{ backgroundColor: text(entry.value) }}
                aria-hidden="true"
              />
              <span>{text(entry.value)}</span>
              <span sx={styles.when}>
                {conditions.length
                  ? conditions.map((item) => text(item.text)).join(" ")
                  : "base"}
              </span>
            </span>
            {index === 0 ? (
              <span sx={styles.wins}>wins</span>
            ) : (
              <span sx={styles.lost}>overridden</span>
            )}
          </div>
        )
      })}
      {winner.reason ? <div sx={styles.why}>{text(winner.reason)}</div> : null}
    </Answer>
  )
}

/** The other commands, each with the job it does and what it answers. */
const MORE: readonly {
  task: string
  command: string
  answer: string
  href: string
}[] = [
  {
    task: "Learn the rules",
    command: "npx skills add kirana-style/kirana",
    answer: `Installs the ${sentence(LISTS.skills)} skills: the rules that cause real bugs, this loop, and every diagnostic with what to do about it.`,
    href: "/docs/project/agent-skills",
  },
  {
    task: "Read the docs",
    command: "/llms.txt",
    answer:
      "One line per page with a link to its markdown twin; /llms-full.txt is every page in one file. The skills link to the same pages.",
    href: "/docs/project/llms",
  },
  {
    task: "Gate a pull request",
    command: "kirana-style check src --format github",
    answer:
      "An annotation on each line with a diagnostic. With --max-warnings 0, a warning fails the run too.",
    href: "/docs/tooling/cli#kirana-style-check",
  },
  {
    task: "Clean up",
    command: "kirana-style analyze src",
    answer:
      "Tokens nothing reads, atoms by how many places apply them, and bytes by layer and by module; --html writes the report as one page.",
    href: "/docs/tooling/cli#kirana-style-analyze",
  },
  {
    task: "Add components",
    command: "kirana-style ui mcp",
    answer:
      "A Model Context Protocol server over stdio: the project's registries, searching and viewing items, their files and the add command.",
    href: "/docs/tooling/cli#kirana-style-ui",
  },
  {
    task: "Move a codebase",
    command: "kirana-style migrate tailwind src",
    answer:
      "A diff and a report of what it would not decide; --write applies it. Also stylex, css-modules and styled-components (Emotion too).",
    href: "/docs/migration/from-tailwind",
  },
]

/** A colourway a step. */
const LOOP_WAYS = ["iris", "lagoon", "garnet"] as const

/** The loop the agent skill teaches, a step a card: learn the names, check, find why. */
const STEPS: readonly {
  title: string
  note: string
  text: string
  art: React.ReactNode
  links: readonly CardLink[]
}[] = [
  {
    title: "Learn the names",
    note: "export",
    text: "The design system as JSON: every token with its light and dark values and the line that declares it, and the themes, recipes and relations, so an agent writes names that exist.",
    art: <TokenArt />,
    links: [
      {
        title: "kirana-style export",
        href: "/docs/tooling/cli#kirana-style-export",
      },
    ],
  },
  {
    title: "Check what it wrote",
    note: "check",
    text: "A misspelt property or condition, a length without its unit or a relation read without its anchor fails with a stable code and the line; a misspelt keyword is a warning. Where the fix is certain, help names it, the nearest valid name for a misspelling.",
    art: <DiagnosticArt />,
    links: [
      { title: "Diagnostics", href: "/docs/tooling/diagnostics" },
      {
        title: "What is not caught",
        href: "/docs/styling/styles#what-the-compiler-checks",
      },
    ],
  },
  {
    title: "Find why it looks wrong",
    note: "trace",
    text: "For a style that compiles and still looks wrong: every entry for the property at that line, the one that wins, and the step of the precedence ladder that decided it. Several questions go in one compile.",
    art: <TraceArt />,
    links: [
      { title: "Debugging", href: "/docs/tooling/debugging" },
      { title: "Agent skills", href: "/docs/project/agent-skills" },
    ],
  },
]

export function Agents() {
  return (
    <HomeSection
      id="agents"
      number="03"
      eyebrow="For agents"
      title="Your agent writes it. The compiler checks it."
      lede="A coding agent learns the names your project has, writes the style, and reads the compiler's answer as JSON. Each card is a real command on a small project and what it answered."
    >
      <div sx={styles.loop}>
        {STEPS.map((step, index) => (
          <PictureCard
            key={step.note}
            way={LOOP_WAYS[index]!}
            art={step.art}
            number={String(index + 1).padStart(2, "0")}
            title={step.title}
            note={step.note}
            text={step.text}
          >
            <PillLinks links={step.links} />
          </PictureCard>
        ))}
      </div>
      <div sx={styles.table} data-slot="agent-commands">
        {MORE.map((item) => (
          <DocsLink key={item.task} href={item.href} sx={styles.row}>
            <span sx={styles.task}>{item.task}</span>
            <span sx={styles.command}>
              <InlineCode>{item.command}</InlineCode>
            </span>
            <span sx={styles.answer}>{item.answer}</span>
            <Icon icon={ArrowRight01Icon} size="0.875rem" sx={styles.arrow} />
          </DocsLink>
        ))}
      </div>
    </HomeSection>
  )
}
