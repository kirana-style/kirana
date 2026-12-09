/**
 * Every framework with a guide, by its logo, in the docs sidebar's groups: one grid per group for the
 * homepage, `/compiler` and `/ecosystem`, so the list looks and reads the same wherever it appears.
 */
import { css } from "@kirana-style/core"

import { PANE, field } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import {
  breakpoint,
  pointer,
  duration,
  spacing,
} from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  letterSpacing,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { LogoIcon, PAGE_LOGOS } from "@/components/site/brands"
import { FRAMEWORK_GROUPS } from "@/data/claims"

const styles = {
  groups: css({ display: "grid", gap: spacing[6] }),
  // The group's name, in the docs sidebar's label voice.
  label: css({
    marginBlockEnd: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
    letterSpacing: letterSpacing.wide,
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  // Hairlines drawn by each cell (its end and bottom edges), so a last row that is not full
  // ends in the card's colour, not in an empty grey slot.
  grid: css({
    // A plain set of tiles with air between them: no frame and no rules.
    display: "grid",
    gap: spacing["1.5"],
    gridTemplateColumns: "repeat(auto-fill, minmax(10rem, 1fr))",
  }),
  // On the homepage the guides stand on one field: the groups' names on chips of the page's
  // white, and each guide a white tile that rises a step under the pointer.
  field: css({
    gap: { base: spacing[6], [breakpoint.md]: spacing[8] },
    padding: { base: spacing[4], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  labelOnField: css({
    display: "inline-block",
    paddingInline: spacing[2],
    paddingBlock: "0.1875rem",
    borderRadius: "0.375rem",
    backgroundColor: `color-mix(in oklab, ${PANE.fill} 82%, transparent)`,
    color: theme.foreground,
  }),
  gridOnField: css({
    gap: spacing[2],
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.sm]: "repeat(auto-fill, minmax(10rem, 1fr))",
    },
  }),
  tileOnField: css({
    minWidth: 0,
    paddingInline: { base: spacing["2.5"], [breakpoint.sm]: spacing["3.5"] },
    gap: { base: spacing[2], [breakpoint.sm]: spacing["2.5"] },
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
    backgroundColor: { base: PANE.fill, ":hover": PANE.fill },
    boxShadow: {
      base: `0 1px 2px ${PANE.fall}`,
      ":hover": `0 10px 18px -10px ${PANE.fall}`,
    },
    translate: { base: "0 0", ":hover": "0 -2px" },
    transitionProperty: "translate, box-shadow",
    transitionDuration: {
      base: "200ms",
      "@media (prefers-reduced-motion: reduce)": "0s",
    },
  }),
  framework: css({
    display: "flex",
    alignItems: "center",
    gap: spacing["2.5"],
    minHeight: { base: spacing[12], [pointer.coarse]: "2.75rem" },
    paddingInline: spacing["3.5"],
    borderRadius: "0.625rem",
    backgroundColor: {
      base: theme.muted,
      ":hover": `color-mix(in oklab, ${theme.foreground} 7%, ${theme.muted})`,
    },
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    textDecorationLine: "none",
    transitionProperty: "background-color",
    transitionDuration: duration[150],
  }),
}

export function FrameworkGrid({
  sx,
  way,
}: {
  sx?: Sx
  /** Stand the guides on a field of this colourway, as white tiles. */
  way?: Colourway
}) {
  return (
    <nav
      sx={[
        styles.groups,
        way ? [field.base, field[way], styles.field] : null,
        sx,
      ]}
      aria-label="Framework guides"
    >
      {FRAMEWORK_GROUPS.map((group) => (
        <section key={group.label} aria-label={group.label}>
          <p sx={styles.label}>
            <span sx={way ? styles.labelOnField : null}>{group.label}</span>
          </p>
          <div sx={[styles.grid, way ? styles.gridOnField : null]}>
            {group.items.map((framework) => (
              <DocsLink
                key={framework.href}
                href={framework.href}
                sx={[styles.framework, way ? styles.tileOnField : null]}
              >
                {PAGE_LOGOS[framework.href] ? (
                  <LogoIcon logo={PAGE_LOGOS[framework.href]!} />
                ) : null}
                {framework.title}
              </DocsLink>
            ))}
          </div>
        </section>
      ))}
    </nav>
  )
}
