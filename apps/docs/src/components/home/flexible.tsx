/**
 * "Fits the project": the three ways to start (plain `css()`, Tailwind's system compiled, a
 * design system of your own), and the two cards `/why` shows: the choices Kirana leaves to you
 * and why agents write it well.
 */
import { css } from "@kirana-style/core"
import { CodeIcon } from "@hugeicons/core-free-icons"

import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import type { AccentName } from "@workspace/docs-ui/accent.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { COUNTS, Word } from "@/data/facts"
import { SHOWCASE } from "@/generated/showcase.gen"
import { BloomCard } from "@/components/bloom/card"
import { DocsLink } from "@/components/docs-link"
import { IllustratedCard, PillLinks } from "@/components/site/illustrated-card"
import { At, Card, Scene, Tile } from "@/components/site/visuals"
import { SVGL } from "@/generated/svgl-icons.gen"

import { DiagnosticArt } from "./agents"
import { HomeSection } from "./frame"

// Every card is the site's illustrated card (components/site/illustrated-card.tsx):
// a scene from the illustration kit above, the title and text below.
const styles = {
  // Three steps, one under the other: what you write at each on the page, the code it is beside
  // it on a quiet tile. No window: the section before this one has the screen's sky.
  // The three ways to start, a card each, each with a field of colour of its own.
  stair: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.md]: spacing[4] },
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  stepRow: css({ display: "grid", minWidth: 0 }),
  stepTitle: css({
    fontSize: "1.25rem",
    lineHeight: "1.75rem",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.02em",
    color: theme.foreground,
    textDecorationLine: "none",
  }),
  stepText: css({
    margin: 0,
    maxWidth: "30rem",
    fontSize: "0.9375rem",
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  tile: css({
    margin: 0,
    marginBlock: spacing[2],
    minWidth: 0,
    borderRadius: "0.875rem",
    backgroundColor: theme.muted,
  }),
  tileName: css({
    paddingInline: spacing[4],
    paddingBlockStart: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: theme.mutedForeground,
  }),
  tileCode: css({
    margin: 0,
    paddingInline: spacing[4],
    paddingBlock: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: "0.8125rem",
    lineHeight: "1.65",
    whiteSpace: "pre",
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  columns: css({
    display: "grid",
    gap: spacing[4],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(2, minmax(0, 1fr))",
    },
  }),
  // A code window in a card's scene: the snippet, highlighted at build time.
  window: css({ width: "min(19rem, 100%)" }),
  code: css({
    margin: 0,
    paddingInline: spacing[3],
    paddingBlock: spacing["2.5"],
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    lineHeight: "1.65",
    whiteSpace: "pre",
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  fit: css({
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
  }),
  // A card's list: a name and its line, hairlines between.
  list: css({ display: "grid", marginBlockStart: spacing[1] }),
  item: css({
    display: "grid",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.sm]: "7.5rem minmax(0, 1fr)",
    },
    gap: { base: spacing[1], [breakpoint.sm]: spacing[4] },
    paddingBlock: spacing[3],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  itemName: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.semibold,
    color: theme.foreground,
  }),
  itemText: css({
    fontSize: fontSize.sm,
    lineHeight: "1.6",
    color: theme.mutedForeground,
  }),
  logos: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing[2],
  }),
}

export type Path = {
  step: string
  title: string
  accent: AccentName
  text: string
  /** The snippet under `showcase/`, highlighted at build time. */
  snippet: string
  fit: string
  /** Where to read on, and its pill's label. */
  href: string
  more: string
  /** The file the snippet is shown as. */
  file: string
}

export const PATHS: readonly Path[] = [
  {
    step: "Start small",
    title: "Just css()",
    accent: "forest",
    text: "No configuration, no tokens, no vocabulary to learn: real CSS property names in typed objects, next to the component.",
    snippet: "path-css",
    fit: "A small app, a landing page, a widget.",
    href: "/docs/start/quick-start",
    more: "Quick start",
    file: "card.tsx",
  },
  {
    step: "Tailwind's system",
    title: "The preset, compiled",
    accent: "forest",
    text: "@kirana-style/preset-scales brings Tailwind v4's scales as tokens and its names as utility strings. Or migrate an app with kirana-style migrate tailwind.",
    snippet: "path-preset",
    fit: "A team that already thinks in Tailwind.",
    href: "/docs/tokens/preset-scales",
    more: "The scales preset",
    file: "nav.tsx",
  },
  {
    step: "Your rules",
    title: "A design system of your own",
    accent: "forest",
    text: "Your tokens and recipes, as small or as opinionated as you want: a primitive palette with semantic tokens over it, or semantic tokens alone.",
    snippet: "path-system",
    fit: "A product with a brand, or a component library.",
    href: "/docs/building/design-system",
    more: "A design system",
    file: "theme.ts",
  },
]

const CHOICES: readonly { name: string; text: React.ReactNode }[] = [
  {
    name: "Tokens",
    text: "A primitive scale with semantic tokens on top, as Tailwind and shadcn do, or semantic tokens only, written straight as light-dark() pairs. Both compile to the same kind of CSS.",
  },
  {
    name: "Strictness",
    text: "Errors fail the build. Warnings are yours to re-level, and the lint plugin's strict config adds property order, token use and variant hygiene when a team wants it.",
  },
  {
    name: "Syntax",
    text: "Objects, utility strings, or both in one sx array. They compile to the same atoms.",
  },
  {
    name: "Frameworks",
    text: (
      <span sx={styles.logos}>
        {[
          SVGL.react,
          SVGL.nextjs,
          SVGL.preact,
          SVGL.solidjs,
          SVGL.vue,
          SVGL.nuxt,
          SVGL.svelte,
          SVGL.astro,
          SVGL.qwik,
          SVGL.angular,
          SVGL.reactrouter,
          SVGL.ember,
          SVGL.laravel,
          SVGL.tanstack,
        ].map((icon) => (
          <BrandIcon
            key={icon.title}
            icon={icon}
            size="1.25rem"
            label={icon.title}
          />
        ))}
      </span>
    ),
  },
  {
    name: "Bundlers",
    text: (
      <span sx={styles.logos}>
        {[
          SVGL.vite,
          SVGL.rolldown,
          SVGL.rspack,
          SVGL.rsbuild,
          SVGL.webpack,
          SVGL.esbuild,
          SVGL.bun,
          SVGL.jest,
        ].map((icon) => (
          <BrandIcon
            key={icon.title}
            icon={icon}
            size="1.25rem"
            label={icon.title}
          />
        ))}
      </span>
    ),
  },
  {
    name: "Tooling",
    text: (
      <span sx={styles.logos}>
        {[
          SVGL.vscode,
          SVGL.cursor,
          SVGL.antigravity,
          SVGL.zed,
          SVGL.neovim,
          SVGL.oxc,
          SVGL.eslint,
        ].map((icon) => (
          <BrandIcon
            key={icon.title}
            icon={icon}
            size="1.25rem"
            label={icon.title}
          />
        ))}
      </span>
    ),
  },
]

const AGENT_POINTS: readonly { title: string; text: string }[] = [
  {
    title: "Nothing new to learn",
    text: "Styles are CSS properties and selectors a model already knows, with no class vocabulary to hallucinate.",
  },
  {
    title: "Most wrong code does not compile",
    text: "A misspelt property, condition or token, a keyword a property never takes, or a length without its unit is a diagnostic with a stable code, and its help names the fix where the fix is certain. A word in a property that also takes your own names passes, since it may be yours.",
  },
  {
    title: "Feedback it can read",
    text: "kirana-style check --format json, the lint plugins and the language server report each diagnostic with its code and its place; kirana-style export lists the tokens and recipes that exist, and trace --format json says which entry wins and why.",
  },
  {
    title: "Skills and docs it can load",
    text: `${Word(COUNTS.skills)} agent skills it installs with npx skills add, and llms.txt, llms-full.txt and a markdown twin of every page.`,
  },
  {
    title: "Its pick of scale",
    text: "Plain css() for a prototype, the Tailwind preset when it reaches for utilities, your tokens when the project has rules.",
  },
]

/** A path's scene: its snippet in a code window, highlighted at build time. */
export function CodeArt({ path }: { path: Path }) {
  return (
    <Card title={path.file} icon={CodeIcon} glow sx={styles.window}>
      <pre sx={styles.code} data-slot="code-block-source">
        <code
          dangerouslySetInnerHTML={{ __html: SHOWCASE[path.snippet]!.html }}
        />
      </pre>
    </Card>
  )
}

/** The choices: one engine at the centre, the frameworks around it. */
export function ChoicesArt() {
  const left = [SVGL.react, SVGL.vue, SVGL.svelte] as const
  const right = [SVGL.nextjs, SVGL.astro, SVGL.solidjs] as const
  const ys = [24, 70, 116]
  return (
    <Scene
      width={300}
      height={140}
      wires={ys.flatMap((y) => [
        `M 62 ${y} C 100 ${y}, 110 70, 128 70`,
        `M 238 ${y} C 200 ${y}, 190 70, 172 70`,
      ])}
      live={["M 62 70 H 128", "M 238 70 H 172"]}
    >
      {left.map((brand, index) => (
        <At key={brand.title} x={14} y={(ys[index]! / 140) * 100}>
          <Tile brand={brand} size={36} />
        </At>
      ))}
      <At x={50} y={50}>
        <Tile mark size={50} variant="accent" caption="kirana" />
      </At>
      {right.map((brand, index) => (
        <At key={brand.title} x={86} y={(ys[index]! / 140) * 100}>
          <Tile brand={brand} size={36} />
        </At>
      ))}
    </Scene>
  )
}

/** What an agent works with: a check it can parse, as `check --format json` printed it. */
export function AgentsArt() {
  return <DiagnosticArt compact />
}

/** The homepage chapter: three ways to start, each growing into the next. */
/** A colourway a way. */
const STAIR_WAYS = ["dawn", "citrus", "orchid"] as const

export function Flexible() {
  return (
    <HomeSection
      number="04"
      eyebrow="Fits the project"
      title="As small or as structured as you need"
      lede="Start with one css() call. Grow into Tailwind's system, or into a design system with your own rules. Nothing about the first step has to be undone for the next."
    >
      <ol sx={styles.stair}>
        {PATHS.map((path, index) => (
          <li key={path.title} sx={styles.stepRow}>
            <BloomCard way={STAIR_WAYS[index]!} label={`0${index + 1}`}>
              <DocsLink href={path.href} sx={styles.stepTitle}>
                {path.title}
              </DocsLink>
              <p sx={styles.stepText}>{path.text}</p>
              <span sx={styles.fit}>{path.fit}</span>
              <figure sx={styles.tile}>
                <figcaption sx={styles.tileName}>{path.file}</figcaption>
                <pre sx={styles.tileCode} data-slot="code-block-source">
                  <code
                    dangerouslySetInnerHTML={{
                      __html: SHOWCASE[path.snippet]!.html,
                    }}
                  />
                </pre>
              </figure>
              <PillLinks links={[{ title: path.more, href: path.href }]} />
            </BloomCard>
          </li>
        ))}
      </ol>
    </HomeSection>
  )
}

/** What is left to the reader, and what makes a style easy for a model: two cards for `/why`. */
export function Choices() {
  return (
    <div sx={styles.columns}>
      <IllustratedCard
        art={<ChoicesArt />}
        title="Your choices, not ours"
        text="How you write, how strict the build is, and where it runs are yours to decide."
      >
        <div sx={styles.list}>
          {CHOICES.map((choice) => (
            <div key={choice.name} sx={styles.item}>
              <span sx={styles.itemName}>{choice.name}</span>
              <span sx={styles.itemText}>{choice.text}</span>
            </div>
          ))}
        </div>
      </IllustratedCard>
      <IllustratedCard
        art={<AgentsArt />}
        title="Written well by agents"
        text="What makes a style easy for a model to write, check and fix."
        links={[
          { title: "Agent skills", href: "/docs/project/agent-skills" },
          { title: "llms.txt", href: "/docs/project/llms" },
        ]}
      >
        <div sx={styles.list}>
          {AGENT_POINTS.map((point) => (
            <div key={point.title} sx={styles.item}>
              <span sx={styles.itemName}>{point.title}</span>
              <span sx={styles.itemText}>{point.text}</span>
            </div>
          ))}
        </div>
      </IllustratedCard>
    </div>
  )
}
