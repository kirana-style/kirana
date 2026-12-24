/**
 * The page for an address nothing lives at: the site's own frame (header, rail, footer), the
 * address that missed, and the places people most often meant.
 */
import { useRouterState } from "@tanstack/react-router"
import { css } from "@kirana-style/core"
import BookOpen01Icon from "@hugeicons/core-free-icons/BookOpen01Icon"
import CheckListIcon from "@hugeicons/core-free-icons/CheckListIcon"
import Rocket01Icon from "@hugeicons/core-free-icons/Rocket01Icon"
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon"
import Wrench01Icon from "@hugeicons/core-free-icons/Wrench01Icon"

import { Button } from "@workspace/ui/components/button"
import { radius, theme } from "@workspace/docs-ui/kit/theme"
import { spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily, fontSize } from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { Card, CardGrid } from "@/components/site/cards"
import { Page, PageHero, PageSection } from "@/components/site/page"

const styles = {
  address: css({
    display: "inline-block",
    maxWidth: "100%",
    paddingInline: spacing[2],
    paddingBlock: spacing["0.5"],
    overflowWrap: "anywhere",
    borderRadius: radius.md,
    backgroundColor: theme.muted,
    fontFamily: fontFamily.mono,
    fontSize: fontSize.sm,
    color: theme.foreground,
  }),
  actions: css({ display: "flex", flexWrap: "wrap", gap: spacing[3] }),
}

const PLACES = [
  {
    icon: Rocket01Icon,
    title: "Quick start",
    href: "/docs/start/quick-start",
    text: "A styled component in five minutes.",
  },
  {
    icon: BookOpen01Icon,
    title: "Installation",
    href: "/docs/start/installation",
    text: "Pick your framework and bundler.",
  },
  {
    icon: SourceCodeIcon,
    title: "Editor support",
    href: "/docs/tooling/editor",
    text: "Hover, swatches and diagnostics as you type.",
  },
  {
    icon: CheckListIcon,
    title: "Lint",
    href: "/docs/tooling/lint",
    text: "The compiler's checks, in Oxlint, ESLint or Biome.",
  },
  {
    icon: Wrench01Icon,
    title: "API reference",
    href: "/docs/reference/api",
    text: "Every function, type and entry point.",
  },
] as const

export function NotFound() {
  const address = useRouterState({ select: (state) => state.location.href })
  return (
    <Page scene="forest-falls">
      <PageHero
        label="404"
        title="Nothing lives at this address"
        lede={
          <>
            <span sx={styles.address}>{decodeURIComponent(address)}</span> is
            not a page. It may have moved when the docs were reorganised, or the
            link that brought you here has a typo.
          </>
        }
        actions={
          <div sx={styles.actions}>
            <Button
              size="lg"
              nativeButton={false}
              render={<DocsLink href="/docs">Open the docs</DocsLink>}
            />
            <Button
              size="lg"
              variant="outline"
              nativeButton={false}
              render={<DocsLink href="/">Back to the home page</DocsLink>}
            />
          </div>
        }
      />
      <PageSection title="Where people usually meant to go">
        <CardGrid cols={3}>
          {PLACES.map((place) => (
            <Card
              key={place.href}
              icon={place.icon}
              title={place.title}
              href={place.href}
            >
              {place.text}
            </Card>
          ))}
        </CardGrid>
      </PageSection>
    </Page>
  )
}
