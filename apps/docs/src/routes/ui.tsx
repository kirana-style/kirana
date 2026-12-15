/**
 * `/ui`: Kirana UI, for someone weighing a move to Kirana whose first question is what happens to
 * their components. Its own site (`UI_SITE`) shows the components; this page says what they are,
 * how they install, what an agent does with them (`UI_AGENTS`) and the frameworks they are built for
 * (`UI_FRAMEWORKS`).
 */
import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"

import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"
import { field } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

import { NextStep } from "@/components/site/accents"
import { QuickStart, SecondaryCta } from "@/components/site/cta"
import { DocsLink } from "@/components/docs-link"
import { PillLinks } from "@/components/site/illustrated-card"
import type { CardLink } from "@/components/site/illustrated-card"
import { ChartArt, DesignArt, UiFrameworks } from "@/components/site/kirana-ui"
import { Accent, Page, PageHero, PageSection } from "@/components/site/page"
import { UI_AGENTS, UI_ON } from "@/data/kirana-ui"
import { UI_PAGES } from "@/data/links"
import { Terminal } from "@/components/bloom/terminal"
import { SHOWCASE } from "@/generated/showcase.gen"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/ui")({
  component: UiPage,
  head: () =>
    pageHead({
      title: "Kirana UI · Kirana",
      description:
        "shadcn/ui's design system, on your framework and your headless library: components, blocks and charts in typed styles compiled by Kirana, installed with kirana-style ui add as code you own, by you or your agent.",
      path: "/ui",
      card: "ui",
    }),
})

const REDUCED = "@media (prefers-reduced-motion: reduce)"

const styles = {
  cells: css({
    display: "grid",
    // Each point under a hairline, with air between: no grid of rules.
    gap: { base: spacing[6], [breakpoint.md]: spacing[10] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  cell: css({
    display: "grid",
    gap: spacing[3],
    alignContent: "start",
    paddingBlockStart: spacing[5],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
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

  // Install: the commands in one window, and under it what each run leaves behind, numbered.
  install: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
  }),
  window: css({
    display: "grid",
    justifyItems: "center",
    padding: { base: spacing[4], [breakpoint.md]: spacing[12] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  terminal: css({ maxWidth: "44rem" }),
  after: css({
    display: "grid",
    gap: { base: spacing[5], [breakpoint.md]: spacing[6] },
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  afterItem: css({
    display: "grid",
    gridTemplateColumns: "1.75rem minmax(0, 1fr)",
    alignItems: "baseline",
    paddingInline: { [breakpoint.md]: spacing[1] },
    fontSize: fontSize.base,
    lineHeight: "1.6",
    color: theme.foreground,
    textWrap: "pretty",
  }),
  number: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),

  // For agents: a row each, the verb in the margin, what it means, and where to read on.
  agents: css({
    display: "grid",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  agent: css({
    display: "grid",
    alignItems: "start",
    columnGap: spacing[8],
    rowGap: spacing[3],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "8rem minmax(0, 2fr) minmax(0, 3fr)",
    },
    paddingBlock: { base: spacing[6], [breakpoint.lg]: spacing[8] },
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  agentKicker: css({ paddingBlockStart: { [breakpoint.lg]: "0.5rem" } }),
  agentTitle: css({
    margin: 0,
    fontSize: fontSize["2xl"],
    lineHeight: "1.25",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.02em",
    color: theme.foreground,
    textWrap: "balance",
  }),
  agentBody: css({ display: "grid", gap: spacing[2] }),

  // A feature: its words on the page and its drawing in a window beside them, the window the
  // wider of the two; the next one is set the other way round.
  feature: css({
    display: "grid",
    alignItems: "center",
    gap: { base: spacing[6], [breakpoint.lg]: spacing[12] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 2fr) minmax(0, 3fr)",
    },
  }),
  featureFlip: css({
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 3fr) minmax(0, 2fr)",
    },
  }),
  featureCopy: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[3],
  }),
  // The window comes first on a phone, whichever side it is on beside the words.
  featureFirst: css({ order: { base: -1, [breakpoint.lg]: -1 } }),
  featureLast: css({ order: { base: -1, [breakpoint.lg]: 0 } }),
  featureWindow: css({
    display: "grid",
    placeItems: "center",
    minHeight: { base: "14rem", [breakpoint.md]: "19rem" },
    overflow: "hidden",
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  // The drawing at its own size, as on every other page, and it rises a step under the pointer.
  featureArt: css({
    translate: { base: "0 0", ":is([data-card]:hover *)": "0 -6px" },
    transitionProperty: "translate",
    transitionDuration: { base: duration[300], [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  featureTitle: css({
    margin: 0,
    fontSize: fontSize["2xl"],
    lineHeight: "1.25",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.02em",
    color: theme.foreground,
    textWrap: "balance",
  }),
  featureText: css({
    margin: 0,
    fontSize: fontSize.base,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
}

/** What each run of the commands leaves in the project. */
const AFTER = [
  "Each file lands under your own aliases, its imports rewritten to them.",
  "Each icon becomes your icon library's, imported by name; no other library comes with it.",
  "What was written is checked by the compiler before the command ends.",
] as const

/** A feature's words beside its drawing in a window; `flip` sets the window first. */
function Feature({
  art,
  time,
  title,
  text,
  links,
  flip,
}: {
  art: React.ReactNode
  time: Colourway
  title: string
  text: string
  links: readonly CardLink[]
  flip?: boolean
}) {
  return (
    <div sx={[styles.feature, flip ? styles.featureFlip : null]}>
      <div sx={styles.featureCopy}>
        <h3 sx={styles.featureTitle}>{title}</h3>
        <p sx={styles.featureText}>{text}</p>
        <PillLinks links={links} />
      </div>
      <div
        sx={[
          field.base,
          field[time],
          styles.featureWindow,
          flip ? styles.featureFirst : styles.featureLast,
        ]}
        aria-hidden="true"
        data-card=""
        data-vista=""
      >
        <div sx={styles.featureArt}>{art}</div>
      </div>
    </div>
  )
}

/** What a project gets, and owns, with each component. */
const OWNED = [
  {
    kicker: "The same components",
    title: "shadcn/ui's API and look",
    text: "The components and charts shadcn/ui has, with the same names and parts, over an unstyled library your framework already has.",
  },
  {
    kicker: "Code you own",
    title: "Copied in, not imported",
    text: "kirana-style ui add writes each component into your project and records it in a lockfile. ui diff and ui update show and take the registry's changes, keeping yours, and a file you only reformatted counts as unchanged.",
  },
  {
    kicker: "Typed styles",
    title: "A style module you can read",
    text: "Each component's styles are a TypeScript module of css() handles, compiled into your one stylesheet. There is no Tailwind, no cn and no class-variance-authority to carry.",
  },
] as const

function UiPage() {
  const commands = SHOWCASE["kirana-ui"]!
  return (
    <Page scene="misty-hills">
      <PageHero
        label="Kirana UI"
        title={
          <>
            shadcn/ui&apos;s design system, on your <Accent>framework</Accent>
          </>
        }
        lede="And on the headless library your project already uses. Every component, block and chart has a style module Kirana compiles, and one command installs it as code you own, by you or your agent. The design and the components are shadcn/ui's, ported with credit."
        actions={
          <>
            <QuickStart href={UI_PAGES.components}>
              Browse the components
            </QuickStart>
            <SecondaryCta render={<DocsLink href="/docs/tooling/components" />}>
              Install a component
            </SecondaryCta>
          </>
        }
      />

      <PageSection
        number="01"
        label="What you get"
        title="The components you know, as code you own"
        lede={`The components, blocks and charts of shadcn/ui's design system, ${UI_ON}, as code you own.`}
      >
        <div sx={styles.cells}>
          {OWNED.map((entry) => (
            <div key={entry.kicker} sx={styles.cell}>
              <span sx={styles.kicker}>{entry.kicker}</span>
              <h3 sx={styles.heading}>{entry.title}</h3>
              <p sx={styles.text}>{entry.text}</p>
            </div>
          ))}
        </div>
      </PageSection>

      <PageSection
        number="02"
        label="Install"
        title="Set up once, then add what you need"
        lede="ui init sets the project up for the registry: Kirana where it is missing, the design system and the design a preset code names. ui add installs a component with every item it needs."
      >
        <div sx={styles.install}>
          <div sx={[field.base, field.orchid, styles.window]} data-card="">
            <Terminal source={commands.source} sx={styles.terminal} />
          </div>
          <ol sx={styles.after}>
            {AFTER.map((text, index) => (
              <li key={text} sx={styles.afterItem}>
                <span sx={styles.number}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                {text}
              </li>
            ))}
          </ol>
        </div>
      </PageSection>

      <PageSection
        number="03"
        label="For agents"
        title="Components your agent builds with, and drives"
        lede="An agent sets the project up, adds the components and uses the page they make, today. Answering with them is being built, and its page says how far it is."
      >
        <div sx={styles.agents}>
          {UI_AGENTS.map((entry) => (
            <div key={entry.kicker} sx={styles.agent}>
              <span sx={[styles.kicker, styles.agentKicker]}>
                {entry.kicker}
              </span>
              <h3 sx={styles.agentTitle}>{entry.title}</h3>
              <div sx={styles.agentBody}>
                <p sx={styles.text}>{entry.text}</p>
                <PillLinks links={entry.links} />
              </div>
            </div>
          ))}
        </div>
      </PageSection>

      <PageSection
        number="04"
        label="Your design"
        title="One design, chosen once"
        lede="A style, a base colour, a theme, fonts, a radius and an icon library, picked on the site and carried as a preset code."
      >
        <Feature
          art={<DesignArt />}
          time="citrus"
          title="A preset, in your configuration"
          text="ui preset writes the design to ui.design and sets its attributes on <html>, then places every installed component again. Each one installs with only the chosen style's values."
          links={[
            { title: "Make a preset", href: UI_PAGES.create },
            { title: "Presets in the docs", href: "/docs/tooling/components" },
          ]}
        />
      </PageSection>

      <PageSection
        number="05"
        label="Frameworks"
        title="Every framework, one style module"
        lede="A component's look is written once and compiled for each framework: only the markup is per framework, over the unstyled libraries each one uses."
      >
        <UiFrameworks />
      </PageSection>

      <PageSection
        number="06"
        label="Beyond components"
        title="Charts and blocks, from the same styles"
        lede="Charts drawn with the same tokens as the components around them, and whole sections to start a page from."
      >
        <Feature
          flip
          art={<ChartArt />}
          time="iris"
          title="Charts, and blocks to start from"
          text="shadcn/ui's chart types and blocks (dashboards, sign-in pages, sidebars), each installed the way a component is, to start a page from."
          links={[
            { title: "Charts", href: UI_PAGES.charts },
            { title: "Blocks", href: UI_PAGES.blocks },
          ]}
        />
      </PageSection>

      <PageSection flush>
        <NextStep
          title="Add your first component"
          actions={
            <QuickStart href="/docs/tooling/components">
              Install a component
            </QuickStart>
          }
        >
          Set the project up with a preset from the site, then add what you
          need: each component arrives with what it needs and nothing else.
        </NextStep>
      </PageSection>
    </Page>
  )
}
