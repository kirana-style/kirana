import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/button"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { NextStep } from "@/components/site/accents"
import { framed } from "@/components/site/framed-card"
import { Page, PageHero, PageSection } from "@/components/site/page"
import {
  ApplicationArt,
  BlocksArt,
  DocsSiteArt,
  StatesArt,
} from "@/components/art/showcase-art"
import { Stage } from "@/components/site/visuals"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/showcase")({
  component: Showcase,
  head: () =>
    pageHead({
      title: "Showcase · Kirana",
      description:
        "Applications built with Kirana, and what each of them put through the compiler.",
      path: "/showcase",
      card: "project",
    }),
})

const styles = {
  list: css({
    display: "grid",
    gap: { base: spacing[4], [breakpoint.md]: spacing[5] },
  }),
  // One application a row: its model in a window, what it is and what it put through the
  // compiler beside it on the page.
  entry: css({
    gridTemplateRows: { [breakpoint.md]: "none" },
    columnGap: { [breakpoint.md]: spacing[6] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "minmax(0, 1.1fr) minmax(0, 1fr)",
    },
  }),
  picture: css({
    height: { base: "13rem", [breakpoint.md]: "100%" },
    minHeight: { [breakpoint.md]: "19rem" },
  }),
  body: css({
    display: "grid",
    alignContent: "center",
    gap: spacing[3],
    padding: { base: spacing[5], [breakpoint.md]: spacing[10] },
  }),
  category: css({
    display: "flex",
    gap: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  name: css({
    fontSize: { base: fontSize.xl, [breakpoint.md]: fontSize["2xl"] },
    lineHeight: "1.2",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.025em",
  }),
  description: css({
    maxWidth: "34rem",
    fontSize: fontSize.base,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  // What it exercises: a line each, ruled like a parts list.
  facts: css({
    display: "grid",
    marginBlockStart: spacing[2],
    padding: 0,
    listStyleType: "none",
    fontSize: fontSize.sm,
    lineHeight: "1.5",
  }),
  fact: css({
    display: "grid",
    gridTemplateColumns: "1.75rem minmax(0, 1fr)",
    alignItems: "baseline",
    paddingBlock: spacing["2.5"],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  factNumber: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  link: css({
    justifySelf: "start",
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[1],
    marginBlockStart: spacing[2],
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    textDecorationLine: { base: "none", ":hover": "underline" },
    textUnderlineOffset: "3px",
  }),
}

type Entry = {
  /** A model of the application, drawn from the layers it has. */
  art: () => React.ReactNode
  name: string
  category: string
  description: string
  facts: string[]
  href: string
  hrefLabel: string
}

/**
 * What is built on Kirana today: the three applications of kirana-lab's corpus, which its
 * conformance harness checks on each run, and this site.
 */
const ENTRIES: Entry[] = [
  {
    art: ApplicationArt,
    name: "The demo application",
    category: "Application",
    description:
      "A full page of composed UI (navigation, forms, tables, overlays and a three-way theme toggle) kept structurally identical to independent builds of the same markup.",
    facts: [
      "Every component in the design system, on one page",
      "Light, dark and system modes",
      "The reference for the conformance runs",
    ],
    href: "/docs/migration/conformance",
    hrefLabel: "How it is verified",
  },
  {
    art: BlocksArt,
    name: "The shadcn blocks",
    category: "Blocks",
    description:
      "Dashboards, sidebars, login screens and previews: the largest single body of styles Kirana compiles, and the one that found most of the compiler's merge-order bugs.",
    facts: [
      "Sidebar, dashboard, authentication and preview blocks",
      "Deep component nesting and contextual styles",
      "Shares its shell with the examples app",
    ],
    href: "/docs/styling/merging",
    hrefLabel: "Merging and removal",
  },
  {
    art: StatesArt,
    name: "Component examples",
    category: "Reference",
    description:
      "One page per component, each exercising its states (hover, focus, disabled, open, checked), because that is where precedence bugs live rather than in the default render.",
    facts: [
      "Every component, in every state it has",
      "Relations and contextual styles in anger",
      "Crawled in every state on each run",
    ],
    href: "/docs/styling/relations",
    hrefLabel: "Relations",
  },
  {
    art: DocsSiteArt,
    name: "This documentation site",
    category: "Documentation",
    description:
      "TanStack Start, markdown compiled at build time, a search index, a playground and a syntax theme whose colours are Kirana tokens, styled entirely with the compiler it documents.",
    facts: [
      "Server-rendered, with styles in route files",
      "Syntax highlighting themed with light-dark() pairs",
      "Excluded from the benchmark corpus, on purpose",
    ],
    href: "/docs/frameworks/tanstack-start",
    hrefLabel: "React and TanStack Start",
  },
]

function Showcase() {
  return (
    <Page scene="city-dusk">
      <PageHero
        label="Showcase"
        title="Built with Kirana"
        lede="Kirana is new, so this page is short and honest: these are the four applications built on it today, all of them in the repository, all of them verified against independent builds of the same markup."
      />
      <PageSection>
        <div sx={styles.list}>
          {ENTRIES.map((entry, index) => (
            <article
              key={entry.name}
              data-card=""
              sx={[framed.card, styles.entry]}
            >
              <div sx={[framed.picture, styles.picture]}>
                <Stage>
                  <entry.art />
                </Stage>
              </div>
              <div sx={styles.body}>
                <span sx={styles.category}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {entry.category}
                </span>
                <h2 sx={styles.name}>{entry.name}</h2>
                <p sx={styles.description}>{entry.description}</p>
                <ul sx={styles.facts}>
                  {entry.facts.map((fact, at) => (
                    <li key={fact} sx={styles.fact}>
                      <span sx={styles.factNumber}>{at + 1}</span>
                      {fact}
                    </li>
                  ))}
                </ul>
                <DocsLink href={entry.href} sx={styles.link}>
                  {entry.hrefLabel}
                  <Icon icon={ArrowRight01Icon} size="0.875rem" />
                </DocsLink>
              </div>
            </article>
          ))}
        </div>
      </PageSection>
      <PageSection flush>
        <NextStep
          title="Built something with it?"
          actions={
            <Button
              size="lg"
              nativeButton={false}
              render={
                <DocsLink href="/docs/project/contributing">
                  How to get in touch
                </DocsLink>
              }
            />
          }
        >
          This page fills up once Kirana is published and people can install it.
          Until then, if you have built something on it, open an issue. An entry
          here needs a name, a link and one line about what it put through the
          compiler.
        </NextStep>
      </PageSection>
    </Page>
  )
}
