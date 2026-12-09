/**
 * "Frameworks": every framework with a guide, by its logo, and the one command that
 * sets a project up. The step-by-step picker is the docs' Quick start; this is the overview.
 */
import { css } from "@kirana-style/core"

import { field } from "@workspace/docs-ui/kit/bloom.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"

import { Terminal } from "@/components/bloom/terminal"
import { DocsLink } from "@/components/docs-link"
import { More } from "@/components/page-section"
import { FrameworkGrid } from "@/components/site/framework-grid"
import { FRAMEWORKS } from "@/data/claims"
import { SHOWCASE } from "@/generated/showcase.gen"

import { HomeSection } from "./frame"

const styles = {
  layout: css({
    display: "grid",
    // The guides across the page, then the one command that sets any of them up.
    gap: { base: spacing[10], [breakpoint.lg]: spacing[14] },
    gridTemplateColumns: "minmax(0, 1fr)",
  }),
  side: css({
    display: "grid",
    alignItems: "center",
    gap: { base: spacing[6], [breakpoint.lg]: `${spacing[4]} ${spacing[12]}` },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 1fr) minmax(0, 1.2fr)",
    },
  }),
  // The command on a pane in front of a field of its own.
  window: css({
    display: "grid",
    alignContent: "center",
    padding: { base: spacing[5], [breakpoint.md]: spacing[8] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.5rem" },
  }),
  sideCopy: css({ display: "grid", gap: spacing[5], alignContent: "start" }),
  sideText: css({
    margin: 0,
    maxWidth: "30rem",
    fontSize: "1.0625rem",
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  links: css({ display: "flex", flexWrap: "wrap", gap: spacing[5] }),
}

export function Stack() {
  const init = SHOWCASE["kirana-init"]!
  return (
    <HomeSection
      number="06"
      eyebrow="Frameworks"
      title="Works with the stack you have"
      lede={`${FRAMEWORKS.length} guides, from React to Rails. Each is built from the packages and checked in a browser on every change.`}
    >
      <div sx={styles.layout}>
        <FrameworkGrid way="dawn" />
        <div sx={styles.side}>
          <div sx={styles.sideCopy}>
            <p sx={styles.sideText}>
              Or let the command line set it up. It recognises the framework,
              the bundler and the package manager, and shows every change as a
              diff before it writes one.
            </p>
            <div sx={styles.links}>
              <DocsLink href="/docs/start/quick-start">
                <More>Quick start</More>
              </DocsLink>
              <DocsLink href="/docs/integrations/bundlers">
                <More>Bundlers</More>
              </DocsLink>
            </div>
          </div>
          <div sx={[field.base, field.lagoon, styles.window]} data-card="">
            <Terminal source={init.source} />
          </div>
        </div>
      </div>
    </HomeSection>
  )
}
