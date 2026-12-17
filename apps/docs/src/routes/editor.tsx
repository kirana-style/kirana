/**
 * `/editor`: what Kirana's language server shows, for someone deciding whether to adopt Kirana. The
 * docs' editor page says how to set it up; this page says what it is worth. Every editor picture is
 * the server's own output (`EditorShowcase`, `EDITOR_SAMPLE`), and its one figure is `HEADLINES`'.
 */
import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"

import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"
import { field, tone } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { EditorLines, EditorWindow } from "@/components/site/editor-window"
import { EditorShowcase } from "@/components/home/editor"
import { EditorGrid } from "@/components/markdown/tooling"
import { NextStep } from "@/components/site/accents"
import { chapter } from "@/components/site/chapter"
import { InlineCode } from "@/components/site/code-tokens"
import { QuickStart, SecondaryCta } from "@/components/site/cta"
import { Accent, Page, PageHero, PageSection } from "@/components/site/page"
import { HEADLINES } from "@/data/benchmarks"
import { GITHUB, PLAYGROUND } from "@/data/links"
import { DIAGNOSTICS } from "@/generated/diagnostics.gen"
import { EDITOR_SAMPLE } from "@/generated/editor.gen"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/editor")({
  component: EditorPage,
  head: () =>
    pageHead({
      title: "In your editor · Kirana",
      description:
        "Kirana's language server shows every element's CSS on its line, explains which value wins, and reports the compiler's diagnostics as you type, in VS Code, Zed, Neovim, Helix and any LSP editor.",
      path: "/editor",
      card: "editor",
    }),
})

const styles = {
  kicker: css({
    fontFamily: fontFamily.mono,
    fontSize: textSize.micro,
    lineHeight: textLeading.micro,
    letterSpacing: textTracking.micro,
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  heading: css({
    margin: 0,
    fontSize: fontSize.lg,
    lineHeight: "1.4",
    fontWeight: fontWeight.medium,
    color: theme.foreground,
  }),
  text: css({
    margin: 0,
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  code: css({
    display: "grid",
    gap: spacing[1],
    justifyItems: "start",
    minWidth: 0,
    overflowWrap: "anywhere",
  }),

  // The trade: the answer first, in a window, then the three ways to write a style under it, the
  // last of them the one the window shows.
  trade: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
  }),
  window: css({
    display: "grid",
    justifyItems: "center",
    paddingInline: { base: spacing[3], [breakpoint.md]: spacing[10] },
    paddingBlock: { base: spacing[4], [breakpoint.md]: spacing[16] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  editor: css({ width: "100%", maxWidth: "60rem" }),
  ways: css({
    display: "grid",
    gap: { base: spacing[8], [breakpoint.md]: spacing[6] },
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  way: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[3],
    paddingInline: { [breakpoint.md]: spacing[1] },
  }),
  wayHead: css({ display: "flex", alignItems: "baseline", gap: spacing[3] }),
  number: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  // The way the window shows: its label in Bloom's blue.
  here: css({ color: tone.blue }),

  // The actions as an index: a number, the action's name, what it does, a row each.
  index: css({
    display: "grid",
    margin: 0,
    padding: 0,
    listStyleType: "none",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  entry: css({
    display: "grid",
    alignItems: "baseline",
    columnGap: spacing[6],
    rowGap: spacing[1],
    gridTemplateColumns: {
      base: "2rem minmax(0, 1fr)",
      [breakpoint.md]: "3rem minmax(0, 2fr) minmax(0, 3fr)",
    },
    paddingBlock: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  entryTitle: css({
    margin: 0,
    fontSize: fontSize.xl,
    lineHeight: "1.35",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.015em",
    color: theme.foreground,
  }),
  entryText: css({
    gridColumn: { base: "2", [breakpoint.md]: "auto" },
  }),

  // Under the hood: the one figure large on the left, the two points ruled beside it.
  hood: css({
    display: "grid",
    alignItems: "start",
    gap: { base: spacing[10], [breakpoint.lg]: spacing[16] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 2fr) minmax(0, 3fr)",
    },
  }),
  figure: css({ display: "grid", gap: spacing[3], alignContent: "start" }),
  value: css({
    fontFamily: fontFamily.sans,
    fontSize: { base: "4.5rem", [breakpoint.md]: "7rem" },
    lineHeight: "0.95",
    fontWeight: fontWeight.light,
    letterSpacing: "-0.055em",
    color: theme.foreground,
  }),
  figureLabel: css({
    margin: 0,
    maxWidth: "20rem",
    fontSize: fontSize.base,
    lineHeight: "1.55",
    color: theme.mutedForeground,
  }),
  source: css({
    justifySelf: "start",
    fontFamily: fontFamily.mono,
    fontSize: textSize.micro,
    lineHeight: textLeading.micro,
    letterSpacing: textTracking.micro,
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
    textDecorationLine: "none",
  }),
  points: css({
    display: "grid",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  point: css({
    display: "grid",
    gap: spacing[2],
    paddingBlock: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  list: css({
    display: "grid",
    gap: spacing[2],
    margin: 0,
    paddingInlineStart: spacing[4],
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),
}

/** The sample file's two elements with a summary, and the summaries the server wrote after them. */
const FIRST = EDITOR_SAMPLE.hints[0]!.line
const SUMMARIES = EDITOR_SAMPLE.hints.map((hint) => ({
  line: hint.line - FIRST,
  text: hint.parts.map((part) => part.text).join(" · "),
}))
const LINES = EDITOR_SAMPLE.lines
  .slice(FIRST, FIRST + SUMMARIES.length)
  .join("\n")

/** A hover's answer, measured (`HEADLINES`). */
const HOVER = HEADLINES.find((headline) => headline.id === "hover")!

/** The code actions the server offers beside a style, from the editor guide's list. */
const ACTIONS = [
  {
    title: "Quick fixes",
    text: "Every misspelling the compiler names becomes the name it suggests, written over that word alone, and a length without a unit gets one.",
  },
  {
    title: "Extract to css()",
    text: "An inline css({…}) in an element's sx becomes a named handle above the component; Inline does the reverse for a handle used once.",
  },
  {
    title: "Vary at md, vary on :hover",
    text: "A plain value becomes { base: …, condition: … }, ready to change, with the condition keys completed weakest to strongest.",
  },
  {
    title: "Explain precedence",
    text: "Which entry wins the property under the cursor, and the step of the ladder that decided it.",
  },
  {
    title: "Convert Tailwind classes",
    text: "A className string becomes css(), with the engine of kirana-style migrate tailwind and the scales preset. Without the preset, the editor says how to add it.",
  },
] as const

function EditorPage() {
  return (
    <Page scene="turquoise-lake">
      <PageHero
        label="In your editor"
        title={
          <>
            Every element&apos;s CSS, on its <Accent>line</Accent>
          </>
        }
        lede="Object styles moved the CSS out of the markup, and the class list went with it. Kirana's language server puts it back on every element, answered by the compiler your build runs, so what your editor says is what ships."
        actions={
          <>
            <QuickStart href="/docs/tooling/editor">
              Set up your editor
            </QuickStart>
            <SecondaryCta render={<DocsLink href={PLAYGROUND} />}>
              Try it in the playground
            </SecondaryCta>
          </>
        }
      />

      <PageSection
        number="01"
        label="The trade"
        title="Typed styles, and the class list back"
        lede="A class list shows what an element gets, where the element is; object styles gave that up for types. Kirana keeps the types and gives it back."
      >
        <div sx={styles.trade}>
          <div sx={[field.base, field.orchid, styles.window]}>
            <EditorWindow file={EDITOR_SAMPLE.file} sx={styles.editor}>
              <EditorLines html={LINES} hints={SUMMARIES} start={FIRST + 1} />
            </EditorWindow>
          </div>
          <ol sx={styles.ways}>
            <li sx={styles.way}>
              <span sx={styles.wayHead}>
                <span sx={styles.number}>01</span>
                <span sx={styles.kicker}>A class list</span>
              </span>
              <h3 sx={styles.heading}>You see it; nothing checks it</h3>
              <div sx={styles.code}>
                <InlineCode>{'className="grid gap-4 p-4 md:p-6"'}</InlineCode>
              </div>
              <p sx={styles.text}>
                What the element gets is on the element. A misspelled class is a
                class that does nothing, and the build says so nowhere.
              </p>
            </li>
            <li sx={styles.way}>
              <span sx={styles.wayHead}>
                <span sx={styles.number}>02</span>
                <span sx={styles.kicker}>A style object</span>
              </span>
              <h3 sx={styles.heading}>Checked, and somewhere else</h3>
              <div sx={styles.code}>
                <InlineCode>{"sx={styles.card}"}</InlineCode>
              </div>
              <p sx={styles.text}>
                Typed, shared and refactored like code. To know what the element
                gets, you leave it and read the definition, then the merge.
              </p>
            </li>
            <li sx={styles.way}>
              <span sx={styles.wayHead}>
                <span sx={styles.number}>03</span>
                <span sx={[styles.kicker, styles.here]}>
                  Kirana in your editor
                </span>
              </span>
              <h3 sx={styles.heading}>Checked, and on the line</h3>
              <p sx={styles.text}>
                After each element, the server writes what it gets, in a class
                list&apos;s words and coloured by kind, the breakpoint&apos;s
                value beside the base. The two summaries in the window are its
                own, for the file the next chapter opens.
              </p>
            </li>
          </ol>
        </div>
      </PageSection>

      <PageSection
        number="02"
        label="What it shows"
        title="One file, every answer the server gives"
        lede="Pick a feature. Each picture is kirana-style lsp's own answer for one file, drawn as VS Code draws it with the GitHub Dark theme: nothing in it is painted by hand."
      >
        <EditorShowcase />
      </PageSection>

      <PageSection
        number="03"
        label="Before the build"
        title="Mistakes and refactors, at the property"
        lede={`The compiler's ${DIAGNOSTICS.length} diagnostics appear as you type, at the property they are about, and every one that names its fix offers it. Beside them, the refactors a style object needs.`}
        aside={
          <DocsLink
            href="/docs/tooling/editor#diagnostics-fixes-and-refactorings"
            sx={chapter.aside}
          >
            Every action
          </DocsLink>
        }
      >
        <ol sx={styles.index}>
          {ACTIONS.map((action, index) => (
            <li key={action.title} sx={styles.entry}>
              <span sx={styles.number}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 sx={styles.entryTitle}>{action.title}</h3>
              <p sx={[styles.text, styles.entryText]}>{action.text}</p>
            </li>
          ))}
        </ol>
      </PageSection>

      <PageSection
        number="04"
        label="Your editor"
        title="In the editor you already use"
        lede="An extension for VS Code and its forks, one for Zed, a few lines for Neovim and Helix, and kirana-style lsp over stdio for any other. It reads .tsx, .vue, .svelte and .astro."
      >
        <EditorGrid />
      </PageSection>

      <PageSection
        number="05"
        label="Under the hood"
        title="The build's engine, and where it stops"
        lede="The server is not a second implementation that can drift: it loads your project's own engine and kirana.config, so its answers are the build's."
      >
        <div sx={styles.hood}>
          <div sx={styles.figure}>
            <span sx={styles.value}>{HOVER.value}</span>
            <p sx={styles.figureLabel}>{HOVER.label}</p>
            <a
              href={`${GITHUB}/blob/main/${HOVER.link}`}
              target="_blank"
              rel="noreferrer"
              sx={styles.source}
            >
              {HOVER.source}
            </a>
          </div>
          <div sx={styles.points}>
            <div sx={styles.point}>
              <h3 sx={styles.heading}>One engine</h3>
              <p sx={styles.text}>
                The same compiler builds, lints and answers hovers. A rule the
                build would report is the one the editor underlines, under the
                same code.
              </p>
            </div>
            <div sx={styles.point}>
              <h3 sx={styles.heading}>Where it stops</h3>
              <ul sx={styles.list}>
                <li>
                  A value a function returns at runtime has no summary; an array
                  of handles does.
                </li>
                <li>
                  Vue, Svelte and Astro templates are read by a scanner, held to
                  each framework&apos;s parser by a test.
                </li>
                <li>One project per server.</li>
              </ul>
            </div>
          </div>
        </div>
      </PageSection>

      <PageSection flush>
        <NextStep
          title="Put it in your editor"
          actions={
            <QuickStart href="/docs/tooling/editor">
              Set up your editor
            </QuickStart>
          }
        >
          Install the extension or point your editor at kirana-style lsp. It
          starts with your project&apos;s engine and configuration, nothing else
          to set.
        </NextStep>
      </PageSection>
    </Page>
  )
}
