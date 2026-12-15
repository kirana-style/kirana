import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"
import { SVGL } from "@/generated/svgl-icons.gen"

import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import { CodeBlock } from "@workspace/docs-ui/markdown/code-block.tsx"
import { Button } from "@workspace/ui/components/button"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"
import { field, tone } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { More } from "@/components/page-section"
import { NextStep } from "@/components/site/accents"
import { LogoIcon } from "@/components/site/brands"
import { Steps } from "@/components/site/cards"
import { CodeTokens } from "@/components/site/code-tokens"
import { Accent, Page, PageHero, PageSection } from "@/components/site/page"
import { SHOWCASE } from "@/generated/showcase.gen"
import { ShowcaseScene } from "@/components/home/showcase"
import { Terminal } from "@/components/bloom/terminal"
import { MIGRATION } from "@/data/benchmarks"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/migrate")({
  component: MigratePage,
  head: () =>
    pageHead({
      title: "Migrate to Kirana",
      description:
        "kirana-style migrate rewrites Tailwind, StyleX, styled-components, Emotion and CSS Modules styles, prints a diff and a report of what it would not decide, and writes nothing until you say so.",
      path: "/migrate",
      card: "migrate",
    }),
})

/** From the mapping table in `/docs/migration/from-tailwind`. */
const MAPPING: readonly { from: string; to: string; prose?: boolean }[] = [
  {
    from: "px-4 py-2",
    to: "{ paddingInline: space[4], paddingBlock: space[2] }",
  },
  {
    from: "hover:underline",
    to: '{ textDecorationLine: { ":hover": "underline" } }',
  },
  {
    from: "md:grid-cols-2",
    to: '{ gridTemplateColumns: { [breakpoint.md]: "repeat(2, minmax(0, 1fr))" } }',
  },
  {
    from: "dark:bg-zinc-900",
    to: "Nothing to write: the colour token is already a light-dark() pair.",
    prose: true,
  },
  {
    from: "group-hover:opacity-100",
    to: '{ opacity: { [group.within(":hover")]: 1 } }',
  },
  { from: "cn(a, b)", to: "cx(a, b)  or  sx={[a, b]}" },
]

/** "The process that worked", shortened. */
const PROCESS = [
  {
    title: "Port leaf components first",
    text: "They have the fewest conditions and teach you the shape.",
  },
  {
    title: "Keep the structure",
    text: "Same elements, same attributes; change only how styles are written. Then a diff means something.",
  },
  {
    title: "Run kirana-style check after each one",
    text: "sx-on-external-component and unused-sx catch the two mistakes everyone makes with wrapper components.",
  },
  {
    title: "Compare computed styles, not screenshots",
    text: "Diff every element in both schemes at three widths, and again with overlays open and rows highlighted.",
  },
  {
    title: "Keep hand fixes as patches",
    text: "Apply them over a fresh run of the codemod, so it can improve and be re-run without losing work.",
  },
  {
    title: "Give your agent the migrate skill",
    text: "npx skills add installs kirana-migrate: the codemods, the traps in both directions and how to check the result, for the agent doing the porting.",
  },
]

/**
 * CSS Modules' only mark is its GitHub avatar, black lines on nothing, which disappears on the dark
 * scheme's background.
 */
const CSS_MODULES = { title: "CSS Modules", monogram: "CM" } as const

const REDUCED = "@media (prefers-reduced-motion: reduce)"

const styles = {
  // What the codemod left to a person, then what was left after: four numbers read in a row.
  funnel: css({
    display: "grid",
    columnGap: { base: spacing[5], [breakpoint.lg]: spacing[8] },
    rowGap: spacing[8],
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(4, minmax(0, 1fr))",
    },
  }),
  stage: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[2],
    paddingBlockStart: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  stageNumber: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  stageValue: css({
    fontFamily: fontFamily.sans,
    fontSize: { base: "3rem", [breakpoint.md]: "4.5rem" },
    lineHeight: "1",
    fontWeight: fontWeight.light,
    letterSpacing: "-0.05em",
    fontVariantNumeric: "tabular-nums",
    color: theme.foreground,
  }),
  // The two that came to nothing are the result: Bloom's blue, once.
  stageDone: css({ color: tone.blue }),
  text: css({
    margin: 0,
    fontSize: fontSize.sm,
    lineHeight: "1.65",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  note: css({
    maxWidth: "42rem",
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),

  // The sources as a list on the page, and one window beside it for the chosen one's commands.
  tools: css({
    display: "grid",
    alignItems: "start",
    gap: { base: spacing[6], [breakpoint.lg]: spacing[12] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 5fr) minmax(0, 6fr)",
    },
  }),
  sources: css({
    display: "grid",
    margin: 0,
    padding: 0,
    listStyleType: "none",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  source: css({
    display: "grid",
    // One column that may shrink below its content, so a long command scrolls inside its block.
    gridTemplateColumns: "minmax(0, 1fr)",
    paddingBlock: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  // The row's name is the control: it puts the source's commands in the window.
  pick: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[3],
    width: "100%",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    textAlign: "start",
    cursor: "pointer",
    fontFamily: fontFamily.sans,
    fontSize: fontSize.xl,
    lineHeight: lineHeight.xl,
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.015em",
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
    },
    outlineStyle: "none",
    borderRadius: "0.375rem",
    boxShadow: { base: "none", ":focus-visible": `0 0 0 2px ${theme.ring}` },
    transitionProperty: "color",
    transitionDuration: duration[150],
  }),
  pickOn: css({
    color: { base: theme.foreground, ":hover": theme.foreground },
  }),
  logos: css({ display: "inline-flex", alignItems: "center", gap: spacing[2] }),
  // The chosen row's mark, at the row's end: the one blue thing in the list.
  mark: css({
    marginInlineStart: "auto",
    width: "0.4375rem",
    height: "0.4375rem",
    borderRadius: "50%",
    backgroundColor: tone.blue,
    opacity: 0,
    scale: "0.6",
    transitionProperty: "opacity, scale",
    transitionDuration: { base: duration[200], [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
    // On a phone every row shows its own commands: nothing is chosen.
    display: { base: "none", [breakpoint.lg]: "block" },
  }),
  markOn: css({ opacity: 1, scale: "1" }),
  // Beside the window only the chosen source is open, so the list is about as tall as the window
  // it stands next to; below `lg` every row is open, for there nothing is chosen.
  more: css({
    display: "grid",
    gridTemplateRows: { base: "1fr", [breakpoint.lg]: "0fr" },
    transitionProperty: "grid-template-rows",
    transitionDuration: { base: "320ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  moreOn: css({ gridTemplateRows: { [breakpoint.lg]: "1fr" } }),
  moreInner: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: spacing[3],
    paddingBlockStart: spacing[3],
    minHeight: 0,
    overflow: "hidden",
    // Out of the reading order while it is shut.
    visibility: { base: "visible", [breakpoint.lg]: "hidden" },
    transitionProperty: "visibility",
    transitionDuration: { base: "320ms", [REDUCED]: "0s" },
  }),
  moreInnerOn: css({ visibility: { [breakpoint.lg]: "visible" } }),
  // Below `lg` there is no window beside the list: each row carries its own commands.
  inline: css({ display: { base: "block", [breakpoint.lg]: "none" } }),
  window: css({
    display: { base: "none", [breakpoint.lg]: "grid" },
    position: "sticky",
    insetBlockStart: "5.5rem",
    alignContent: "center",
    minHeight: "26rem",
    padding: spacing[8],
    borderRadius: "1.75rem",
  }),

  // The mapping as ruled rows on the page: no box round them.
  mapping: css({
    display: "grid",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  row: css({
    display: "grid",
    alignItems: "baseline",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "16rem 1.5rem minmax(0, 1fr)",
    },
    gap: { base: spacing[1], [breakpoint.md]: spacing[4] },
    paddingBlock: spacing[4],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
    fontFamily: fontFamily.mono,
    fontSize: fontSize.sm,
    lineHeight: "1.6",
  }),
  becomes: css({
    display: { base: "none", [breakpoint.md]: "block" },
    color: theme.mutedForeground,
  }),
  prose: css({
    fontFamily: fontFamily.sans,
    color: theme.mutedForeground,
  }),
  head: css({
    // On a phone a row is one column, and the two names over it would say nothing.
    display: { base: "none", [breakpoint.md]: "grid" },
    paddingBlock: spacing[3],
    borderBlockStartWidth: 0,
    fontSize: textSize.micro,
    lineHeight: textLeading.micro,
    letterSpacing: textTracking.micro,
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),

  // Six steps, three to a column.
  process: css({
    display: "grid",
    columnGap: { base: 0, [breakpoint.lg]: spacing[12] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(2, minmax(0, 1fr))",
    },
  }),
}

/** A codemod per source: what it rewrites, the commands to run, and its guide. */
const SOURCES = [
  {
    id: "tailwind",
    title: "From Tailwind",
    logos: <BrandIcon icon={SVGL.tailwindcss} size="1.375rem" />,
    text: "Class strings become css() objects, cn() becomes sx arrays, cva becomes recipe, group and peer become relations. It uses the same utility grammar as utility strings, so the object compiles to the atoms of the class string it replaces. One string at a time, the editor does the same: the language server's Convert Tailwind classes action rewrites the className under the cursor.",
    command: SHOWCASE["migrate-tailwind-command"]!,
    guide: "Migrating from Tailwind",
    href: "/docs/migration/from-tailwind",
  },
  {
    id: "stylex",
    title: "From StyleX",
    logos: <BrandIcon icon={SVGL.stylex} size="1.375rem" />,
    text: "create becomes css, defineVars becomes defineTokens, createTheme becomes defineTheme, markers become relations. Then kirana-style check finds the relations without anchors and the components that swallow sx.",
    command: SHOWCASE["migrate-stylex-command"]!,
    guide: "Migrating from StyleX",
    href: "/docs/migration/from-stylex",
  },
  {
    id: "styled",
    title: "From styled-components",
    logos: (
      <>
        <BrandIcon icon={SVGL.styledcomponents} size="1.375rem" />
        <BrandIcon icon={SVGL.emotion} size="1.375rem" />
      </>
    ),
    text: "A styled component becomes a css() handle and a component that takes sx; a block chosen by props becomes a handle of its own. Emotion's styled, css prop and cx come along. The theme and component selectors go to the report.",
    command: SHOWCASE["migrate-styled-command"]!,
    guide: "Migrating from styled-components",
    href: "/docs/migration/from-styled-components",
  },
  {
    id: "css-modules",
    title: "From CSS Modules",
    logos: <LogoIcon logo={CSS_MODULES} size="1.375rem" />,
    text: "Each module becomes a module of handles beside it, composes included, and className becomes sx in the scripts that import it. Two classes whose order in the file chose the winner go to the report.",
    command: SHOWCASE["migrate-css-modules-command"]!,
    guide: "Migrating from CSS Modules",
    href: "/docs/migration/from-css-modules",
  },
] as const

/** What the codemod left to a person on the shadcn/ui port, and what was left after. */
const FUNNEL = [
  {
    value: String(MIGRATION.items),
    label: "report items from the codemod, unedited",
  },
  {
    value: String(MIGRATION.fixes),
    label: "hand patches, each resolving report items",
  },
  {
    value: "0",
    label: `computed-style differences at rest, on ${MIGRATION.routes.reduce((sum, routes) => sum + routes, 0)} routes`,
    done: true,
  },
  {
    value: "0",
    label: "differences with dialogs, menus and selects open",
    done: true,
  },
] as const

/** The sources as a list, and the chosen one's commands in a window beside it. */
function Codemods() {
  const [chosen, setChosen] =
    useState<(typeof SOURCES)[number]["id"]>("tailwind")
  const current = SOURCES.find((source) => source.id === chosen)!
  return (
    <div sx={styles.tools}>
      <ul sx={styles.sources}>
        {SOURCES.map((source) => {
          const on = source.id === chosen
          return (
            <li key={source.id} sx={styles.source}>
              <button
                type="button"
                sx={[styles.pick, on ? styles.pickOn : null]}
                aria-pressed={on}
                onClick={() => setChosen(source.id)}
                onFocus={() => setChosen(source.id)}
              >
                <span sx={styles.logos}>{source.logos}</span>
                {source.title}
                <span
                  sx={[styles.mark, on ? styles.markOn : null]}
                  aria-hidden="true"
                />
              </button>
              <div sx={[styles.more, on ? styles.moreOn : null]}>
                <div sx={[styles.moreInner, on ? styles.moreInnerOn : null]}>
                  <p sx={styles.text}>{source.text}</p>
                  <div sx={styles.inline}>
                    <CodeBlock
                      html={source.command.html}
                      source={source.command.source}
                      variant="terminal"
                      lang="bash"
                    />
                  </div>
                  <DocsLink href={source.href}>
                    <More>{source.guide}</More>
                  </DocsLink>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div sx={[field.base, field.ember, styles.window]} data-card="">
        <Terminal source={current.command.source} />
      </div>
    </div>
  )
}

function MigratePage() {
  return (
    <Page scene="heritage-street">
      <PageHero
        label="Migrate"
        title={
          <>
            Bring the styles <Accent>you already have.</Accent>
          </>
        }
        lede="Codemods rewrite Tailwind, StyleX, styled-components, Emotion and CSS Modules sources. Each prints a diff and a report of what it would not decide, and writes nothing until you say so."
        actions={
          <>
            <Button
              size="lg"
              nativeButton={false}
              render={
                <DocsLink href="/docs/migration/from-tailwind">
                  From Tailwind
                </DocsLink>
              }
            />
            <Button
              size="lg"
              variant="outline"
              nativeButton={false}
              render={
                <DocsLink href="/docs/migration/from-stylex">
                  From StyleX
                </DocsLink>
              }
            />
            <Button
              size="lg"
              variant="outline"
              nativeButton={false}
              render={
                <DocsLink href="/docs/migration/from-styled-components">
                  From styled-components
                </DocsLink>
              }
            />
            <Button
              size="lg"
              variant="outline"
              nativeButton={false}
              render={
                <DocsLink href="/docs/migration/from-css-modules">
                  From CSS Modules
                </DocsLink>
              }
            />
          </>
        }
      />

      <PageSection
        number="01"
        label="Example"
        title="One card, before and after"
        lede="The right-hand file is what kirana-style migrate tailwind wrote for the left-hand one: one long line re-wrapped, nothing else changed. The dark variant became a light-dark() pair."
      >
        <ShowcaseScene id="migrate" />
      </PageSection>

      <PageSection
        number="02"
        label="Evidence"
        title="Measured on a whole codebase"
        lede="The codemod was run over the Tailwind original of our shadcn/ui port (packages/ui, the shared shell, and three applications), and the result compared with the original, element by element."
      >
        <ol sx={styles.funnel}>
          {FUNNEL.map((stage, index) => (
            <li key={stage.label} sx={styles.stage}>
              <span sx={styles.stageNumber}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <span
                sx={[
                  styles.stageValue,
                  "done" in stage ? styles.stageDone : null,
                ]}
              >
                {stage.value}
              </span>
              <span sx={styles.text}>{stage.label}</span>
            </li>
          ))}
        </ol>
        <p sx={styles.note}>
          What conformance does not prove: right-to-left layouts, states outside
          the harness's list, and elements without a data-slot.{" "}
          <DocsLink href="/docs/migration/from-tailwind#measured-the-tailwind-original-of-our-shadcn-ui-port">
            <More>The full account</More>
          </DocsLink>
        </p>
      </PageSection>

      <PageSection number="03" label="The tools" title="A codemod per source">
        <Codemods />
      </PageSection>

      <PageSection
        number="04"
        label="Mapping"
        title="What maps to what"
        lede="A few rows of the Tailwind mapping; the guide has the rest."
      >
        <div sx={styles.mapping} role="table">
          <div sx={[styles.row, styles.head]} role="row">
            <span role="columnheader">Tailwind</span>
            <span sx={styles.becomes} aria-hidden="true" />
            <span role="columnheader">Kirana</span>
          </div>
          {MAPPING.map((row) => (
            <div key={row.from} sx={styles.row} role="row">
              <span role="cell">
                <CodeTokens lang="classes">{row.from}</CodeTokens>
              </span>
              <span sx={styles.becomes} aria-hidden="true">
                →
              </span>
              <span role="cell">
                {row.prose ? (
                  <span sx={styles.prose}>{row.to}</span>
                ) : (
                  <CodeTokens>{row.to}</CodeTokens>
                )}
              </span>
            </div>
          ))}
        </div>
      </PageSection>

      <PageSection
        number="05"
        label="Process"
        title="The process that worked"
        lede="How the shadcn/ui port reached zero differences."
      >
        <div sx={styles.process}>
          <Steps items={PROCESS.slice(0, 3)} />
          <Steps items={PROCESS.slice(3)} start={4} />
        </div>
      </PageSection>

      <PageSection flush>
        <NextStep
          title="Check a migration the way we did"
          actions={
            <Button
              size="lg"
              nativeButton={false}
              render={
                <DocsLink href="/docs/migration/conformance">
                  Verifying a migration
                </DocsLink>
              }
            />
          }
        >
          Diff the computed style of every element against the original, in both
          schemes and at three widths.
        </NextStep>
      </PageSection>
    </Page>
  )
}
