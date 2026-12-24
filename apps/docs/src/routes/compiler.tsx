import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"
import Analytics01Icon from "@hugeicons/core-free-icons/Analytics01Icon"
import FileScriptIcon from "@hugeicons/core-free-icons/FileScriptIcon"
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon"
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon"

import { Button } from "@workspace/ui/components/button"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily, fontSize } from "@workspace/docs-ui/kit/typography"
import { tone } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { QuickStart, SecondaryCta } from "@/components/site/cta"
import { NextStep } from "@/components/site/accents"
import { BenchChart } from "@/components/site/bench-chart"
import { NOTED, NOTES, RUNTIME_SIZE } from "@/data/benchmarks"
import { chapter } from "@/components/site/chapter"
import { DiagnosticFamilies } from "@/components/site/evidence"
import { Tools } from "@/components/site/tools"
import { PLAYGROUND } from "@/data/links"
import { DIAGNOSTICS } from "@/generated/diagnostics.gen"
import { FrameworkGrid } from "@/components/site/framework-grid"
import { Card, CardGrid, Figures } from "@/components/site/cards"
import { Accent, Page, PageHero, PageSection } from "@/components/site/page"
import { PipelineArt } from "@/components/art/compiler-art"
import { InlineCode } from "@/components/site/code-tokens"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/compiler")({
  component: CompilerPage,
  head: () =>
    pageHead({
      title: "The compiler · Kirana",
      description:
        "Kirana reads your modules at build time, writes one stylesheet, and rewrites the modules to reference classes. Nothing styles your page at runtime.",
      path: "/compiler",
      card: "compiler",
    }),
})

/** The pipeline, as `/docs/start/how-it-works` states it. */
const PIPELINE = [
  {
    title: "Prefilter",
    text: "Before parsing anything, the adapter skips every module whose text contains neither @kirana-style/ nor an sx attribute, so the work scales with styled modules, not the dependency graph.",
  },
  {
    title: "Evaluate",
    text: "What feeds a style is evaluated at build time: constants, imported tokens, template literals, simple functions, across files. Anything it cannot evaluate is reported, not guessed.",
  },
  {
    title: "Normalise",
    text: "Declarations become longhands, so two styles that touch the same box merge per side rather than per shorthand.",
  },
  {
    title: "Atomise",
    text: "Each declaration becomes one rule with one class, named by hashing property, value and conditions. Two modules that write display: flex share a class.",
  },
  {
    title: "Order",
    text: "Atoms are placed in layers, ordered by a stated precedence ladder: more conditions win, then the narrower declaration. Specificity never carries intent.",
  },
  {
    title: "Rewrite",
    text: "css({ … }) becomes a class string and sx becomes className. A runtime value becomes a choice between classes or a custom-property bridge.",
  },
]

const styles = {
  // The drawing and its six steps are one card: the field above, and under it the steps three
  // to a row, each a number and a name on one line with what it does beneath the name. The order
  // reads along the rows, as the drawing above them reads.
  pipeline: css({
    display: "grid",
    padding: spacing[2],
    borderRadius: { base: "1.5rem", [breakpoint.md]: "2rem" },
    backgroundColor: tone.mist,
  }),
  sixths: css({
    display: "grid",
    gap: { base: spacing[5], [breakpoint.md]: `${spacing[7]} ${spacing[8]}` },
    margin: 0,
    paddingInline: { base: spacing[4], [breakpoint.md]: spacing[6] },
    paddingBlockStart: { base: spacing[5], [breakpoint.md]: spacing[7] },
    paddingBlockEnd: { base: spacing[4], [breakpoint.md]: spacing[6] },
    listStyleType: "none",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "repeat(2, minmax(0, 1fr))",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  sixth: css({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    // Packed to the top: a step shorter than its neighbours keeps its name on their line.
    alignContent: "start",
    alignItems: "center",
    columnGap: spacing[3],
    rowGap: spacing[1],
  }),
  sixthNumber: css({
    display: "grid",
    placeItems: "center",
    width: "1.5rem",
    height: "1.5rem",
    borderRadius: "0.4375rem",
    backgroundColor: tone.paper,
    boxShadow: `inset 0 0 0 1px ${tone.line}`,
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    lineHeight: "1",
    color: tone.quiet,
  }),
  sixthTitle: css({
    fontSize: "1rem",
    lineHeight: "1.5",
    fontWeight: 500,
    letterSpacing: "-0.01em",
    color: theme.foreground,
  }),
  sixthText: css({
    gridColumn: "2",
    fontSize: "0.875rem",
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  flow: css({
    // The pipeline's field. On a phone the whole drawing is drawn smaller so it is seen at once,
    // where scrolling it sideways would show a part of it.
    zoom: { base: 0.5, [breakpoint.sm]: 0.8, [breakpoint.md]: 1 },
    height: { base: "22rem", [breakpoint.md]: "19rem" },
    overflow: "hidden",
    borderRadius: { base: "2.5rem", [breakpoint.md]: "1.5rem" },
  }),
  note: css({
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),
}

function CompilerPage() {
  return (
    <Page scene="crater-lake">
      <PageHero
        label="The compiler"
        title={
          <>
            Styles in, <Accent>one stylesheet</Accent> out.
          </>
        }
        lede="Kirana reads your modules at build time, works out every style they can produce, writes one stylesheet, and rewrites the modules to reference classes instead of style objects."
        actions={
          <>
            <QuickStart />
            <SecondaryCta render={<DocsLink href="/docs/start/how-it-works" />}>
              How it works
            </SecondaryCta>
          </>
        }
      />

      <PageSection
        number="01"
        label="Pipeline"
        title="Six steps, all at build time"
        lede="Between the file you write and the stylesheet the browser loads."
      >
        <div sx={styles.pipeline} data-card="">
          <div sx={styles.flow}>
            <PipelineArt />
          </div>
          <ol sx={styles.sixths}>
            {PIPELINE.map((step, index) => (
              <li key={index} sx={styles.sixth}>
                <span sx={styles.sixthNumber}>{index + 1}</span>
                <span sx={styles.sixthTitle}>{step.title}</span>
                <span sx={styles.sixthText}>{step.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </PageSection>

      <PageSection
        number="02"
        label="Output"
        title="What the browser receives"
        lede={`The only runtime code is a private helper under ${RUNTIME_SIZE}, included only in modules that merge styles at runtime or bridge a value. It merges class strings; it never generates CSS.`}
      >
        <CardGrid cols={2}>
          <Card icon={FileScriptIcon} title="One stylesheet">
            The atoms your application actually uses, minified through Lightning
            CSS and lowered for your browser targets.
          </Card>
          <Card icon={SourceCodeIcon} title="Class strings">
            In your JavaScript, where the style objects were. The same sources
            produce byte-identical CSS.
          </Card>
          <Card icon={Layers01Icon} title="Layers you control">
            Every rule sits in a layer, so your reset stays below Kirana's and
            nothing is emitted unlayered.
          </Card>
          <Card icon={Analytics01Icon} title="A report of what it holds">
            <InlineCode>kirana-style analyze</InlineCode> lists the atoms by how
            many places apply them, the bytes by layer and by module, and the
            tokens nothing reads; <InlineCode>--html</InlineCode> writes it as
            one page.
          </Card>
        </CardGrid>
      </PageSection>

      <PageSection
        number="03"
        label="Scale"
        title="Proportional to your styling"
        lede="Measured on the shadcn/ui port's demo applications."
      >
        <Figures
          items={[
            {
              value: NOTED.rejected,
              label: `of ${NOTED.modules} modules in the demo's build rejected before parsing`,
            },
            {
              value: NOTED.engine,
              label: `engine time over ${NOTED.engineModules} modules: packages/ui and three apps`,
            },
            {
              value: NOTED.memory,
              label: "peak engine memory over that build",
            },
            {
              value: NOTED.edit,
              label: "median from saving a file to the updated stylesheet",
            },
          ]}
        />
        <p sx={styles.note}>
          One developer machine, {NOTED.date}, advisory. From{" "}
          <InlineCode>{NOTES}</InlineCode>, where the method is written down.
        </p>
      </PageSection>

      <PageSection
        id="measured"
        number="04"
        label="Measured"
        title="Against the same apps, built three ways"
        lede="The three demo applications, built three ways by kirana-lab on every release: with the published Kirana, as the StyleX port (by StyleX's Babel plugin and by its SWC compiler) and as the Tailwind original. Every one passes the same conformance checks before it is timed."
      >
        <BenchChart />
      </PageSection>

      <PageSection
        number="05"
        label="Diagnostics"
        title="Mistakes that used to be silent"
        lede={`${DIAGNOSTICS.length} diagnostics with codes, stable names and help text, and kirana-style trace to ask which declaration wins a property and which rule decided it.`}
        aside={
          <DocsLink href="/docs/tooling/diagnostics" sx={chapter.aside}>
            Every diagnostic
          </DocsLink>
        }
      >
        <DiagnosticFamilies />
      </PageSection>

      <PageSection
        number="06"
        label="Tooling"
        title="The tools around the compiler"
        lede="The command line, files and skills for coding agents, editors and lint, each linking to its documentation."
      >
        <Tools />
      </PageSection>

      <PageSection
        number="07"
        label="Frameworks"
        title="With the framework you already use"
        lede="Every guide is installed from the packed packages and built on every change."
      >
        <FrameworkGrid />
      </PageSection>

      <PageSection
        number="08"
        label="Limits"
        title="What it leaves to you"
        lede="Three lines the compiler does not cross, so the result stays something you can predict."
      >
        <CardGrid>
          <Card title="Generate CSS in the browser">
            Every rule exists before the page loads. The runtime helper only
            merges class strings.
          </Card>
          <Card title="Guess from class names">
            Which style wins comes from a stated ladder, not from reading class
            names or source order.
          </Card>
          <Card title="Style markup it cannot see">
            A component from a package is styled from the outside, with a
            contextual selector or compiled props.
          </Card>
        </CardGrid>
      </PageSection>

      <PageSection flush>
        <NextStep
          title="See a component compile"
          actions={
            <Button
              size="lg"
              nativeButton={false}
              render={
                <DocsLink href={PLAYGROUND}>Open the playground</DocsLink>
              }
            />
          }
        >
          The playground compiles a project in your browser with a released
          engine: your components and tokens in their own files, the stylesheet
          by layer, and the diagnostics as your editor shows them.
        </NextStep>
      </PageSection>
    </Page>
  )
}
