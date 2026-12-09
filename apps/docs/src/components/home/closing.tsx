/**
 * How the homepage ends: the Platinum, Gold and Silver sponsors, or empty places
 * for them, and a blueprint card (a blue field, the ways in on a pane in front of it and the mark's
 * construction drawing in white beside them).
 */
import { css } from "@kirana-style/core"

import { field, pane, tone } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  letterSpacing,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { Plan } from "@/components/brand/mark-plan"
import { DocsLink } from "@/components/docs-link"
import { More } from "@/components/page-section"
import { QuickStart, SecondaryCta } from "@/components/site/cta"
import { Rail } from "@/components/site/patterns"
import { SPONSORS } from "@/components/sponsors/data"
import { PLAYGROUND } from "@/data/links"
import { SponsorLogo, SponsorVacancy } from "@/components/site/sponsor-slots"

import { HomeSection } from "./frame"

/** The drawing's white, the same in both schemes: a blueprint's line on its blue. */
const CHALK = "oklch(1 0 0 / 0.92)"

const styles = {
  // The sponsors' places on one field, each a pane: a logo, or a vacancy.
  sponsors: css({
    display: "grid",
    gap: { base: spacing[4], [breakpoint.md]: spacing[6] },
    padding: { base: spacing[5], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.md]: "repeat(4, minmax(0, 1fr))",
    },
  }),
  sponsorLinks: css({
    display: "flex",
    flexWrap: "wrap",
    gap: { base: spacing[4], [breakpoint.md]: spacing[6] },
    marginBlockStart: spacing[5],
  }),

  ctaWrap: css({}),
  ctaInner: css({
    paddingInline: { base: spacing[5], [breakpoint.md]: spacing[10] },
    paddingBlock: { base: spacing[14], [breakpoint.md]: spacing[20] },
  }),
  // One blue field in both schemes: the words on a pane in front of it, and beside them the
  // mark's construction drawn in white, as a blueprint is.
  cta: css({
    display: "grid",
    gap: { base: spacing[6], [breakpoint.md]: spacing[10] },
    alignItems: "center",
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
    padding: { base: spacing[4], [breakpoint.md]: spacing[10] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "minmax(0, 1fr) minmax(0, 17rem)",
      [breakpoint.lg]: "minmax(0, 1.25fr) minmax(0, 1fr)",
    },
  }),
  ctaCopy: css({
    display: "grid",
    gap: spacing[4],
    justifyItems: "start",
    padding: { base: spacing[6], [breakpoint.md]: spacing[10] },
    borderRadius: "1.25rem",
  }),
  ctaTitle: css({
    margin: 0,
    fontFamily: fontFamily.heading,
    fontSize: { base: fontSize["3xl"], [breakpoint.md]: fontSize["4xl"] },
    lineHeight: { base: lineHeight["3xl"], [breakpoint.md]: lineHeight["4xl"] },
    fontWeight: fontWeight.medium,
    letterSpacing: letterSpacing.tight,
    textWrap: "balance",
    color: tone.ink,
  }),
  ctaText: css({
    margin: 0,
    maxWidth: "32rem",
    fontSize: fontSize.base,
    lineHeight: "1.65",
    color: tone.quiet,
    textWrap: "pretty",
  }),
  ctaActions: css({
    display: "flex",
    flexWrap: "wrap",
    gap: spacing[3],
    paddingBlockStart: spacing[2],
  }),
  // In white on the field. Beside the words from `md` up; a phone has no room for it.
  drawing: css({
    justifySelf: "center",
    width: "100%",
    maxWidth: "17rem",
    display: { base: "none", [breakpoint.md]: "block" },
    color: CHALK,
  }),
}

export function Sponsors() {
  // Platinum first, then Gold, then Silver: the tiers whose logo is on the homepage.
  const gold = [
    ...SPONSORS.filter((sponsor) => sponsor.tier === "Platinum sponsor"),
    ...SPONSORS.filter((sponsor) => sponsor.tier === "Gold sponsor"),
    ...SPONSORS.filter((sponsor) => sponsor.tier === "Silver sponsor"),
  ]
  // At least four places: the sponsors there are, then vacancies.
  const vacancies = Math.max(0, 4 - gold.length)
  return (
    <HomeSection
      accent="ochre"
      number="09"
      eyebrow="Sponsors"
      title={gold.length > 0 ? "Backed by" : "Back the compiler you build on"}
      lede={
        gold.length > 0
          ? undefined
          : "Kirana is MIT licensed and free to use. A Gold sponsor's logo sits here, beside every docs page and in the README, and it buys maintenance, not control."
      }
    >
      <div
        sx={[field.base, field.citrus, styles.sponsors]}
        data-on-field=""
        data-card=""
      >
        {gold.map((sponsor) => (
          <SponsorLogo key={sponsor.name} sponsor={sponsor} />
        ))}
        {Array.from({ length: vacancies }, (_, i) => (
          <SponsorVacancy key={i} />
        ))}
      </div>
      <div sx={styles.sponsorLinks}>
        <DocsLink href="/sponsors#tiers">
          <More>Become a sponsor</More>
        </DocsLink>
        <DocsLink href="/sponsors#terms">
          <More>What it covers, and what it does not</More>
        </DocsLink>
      </div>
    </HomeSection>
  )
}

export function Blueprint() {
  return (
    <section sx={styles.ctaWrap}>
      <Rail sx={styles.ctaInner}>
        <div sx={[field.base, field.azure, styles.cta]} data-card="">
          <div sx={[pane, styles.ctaCopy]}>
            <h2 sx={styles.ctaTitle}>
              From your first style to the CSS you ship.
            </h2>
            <p sx={styles.ctaText}>
              Every class Kirana writes comes from a line of your source, and
              your editor shows which. Start with the quick start, or compile a
              project of your own in the playground, in your browser.
            </p>
            <div sx={styles.ctaActions}>
              <QuickStart />
              <SecondaryCta render={<DocsLink href={PLAYGROUND} />}>
                Open the playground
              </SecondaryCta>
            </div>
          </div>
          <Plan
            // The quiet layers only: the full construction, with its circles, radii and joins,
            // is on /brand/mark.
            layers={{
              grid: true,
              ghost: true,
              outline: true,
              dimensions: true,
            }}
            label="The Kirana mark, drawn on its construction grid"
            mono
            sx={styles.drawing}
          />
        </div>
      </Rail>
    </section>
  )
}
