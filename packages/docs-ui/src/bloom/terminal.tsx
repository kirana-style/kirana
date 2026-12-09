/**
 * A terminal on a pane of pane, for a window on the sky: the lines of a shell block as the site's
 * showcase holds them, a comment in grey and a command after its prompt, at the size the page's
 * own code is read at. A page uses it where the same block on the page itself would be a quiet
 * tile.
 */
import { css } from "@kirana-style/core"
import { CommandLineIcon } from "@hugeicons/core-free-icons"

import { Icon } from "@workspace/docs-ui/kit/icon"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily } from "@workspace/docs-ui/kit/typography"
import { PANE, pane, tone } from "@workspace/docs-ui/kit/bloom.ts"

const styles = {
  pane: css({
    width: "100%",
    minWidth: 0,
    overflow: "hidden",
    borderRadius: "1rem",
    textAlign: "start",
    // Under a pointer that can hover, the pane comes forward a little.
    translate: {
      base: "0 0",
      "@media (hover: hover) and (pointer: fine)": { ":hover": "0 -3px" },
    },
    transitionProperty: "translate",
    transitionDuration: {
      base: "220ms",
      "@media (prefers-reduced-motion: reduce)": "0s",
    },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  bar: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[3],
    paddingInline: spacing[4],
    paddingBlock: spacing["2.5"],
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: PANE.rim,
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  dots: css({ display: "flex", gap: "5px" }),
  dot: css({
    width: "7px",
    height: "7px",
    borderRadius: "50%",
    backgroundColor: `color-mix(in oklab, ${tone.ink} 14%, transparent)`,
  }),
  title: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing["1.5"],
  }),
  body: css({
    display: "grid",
    gap: "0.25rem",
    margin: 0,
    paddingInline: { base: spacing[4], [breakpoint.md]: spacing[5] },
    paddingBlock: spacing[4],
    fontFamily: fontFamily.mono,
    fontSize: { base: "0.75rem", [breakpoint.md]: "0.8125rem" },
    lineHeight: "1.7",
  }),
  // A long command wraps under itself, clear of its prompt, instead of being cut by the pane.
  line: css({
    display: "grid",
    gridTemplateColumns: "1.25rem minmax(0, 1fr)",
    overflowWrap: "anywhere",
  }),
  comment: css({ color: theme.mutedForeground }),
  prompt: css({ color: tone.blue, userSelect: "none" }),
  command: css({ color: theme.foreground }),
}

export function Terminal({
  source,
  title = "~/app",
  sx,
}: {
  /** The block's text: one command a line, a line starting with `#` a comment. */
  source: string
  title?: string
  sx?: Sx
}) {
  const lines = source.trim().split("\n")
  return (
    <div sx={[pane, styles.pane, sx]}>
      <div sx={styles.bar}>
        <span sx={styles.dots} aria-hidden="true">
          <span sx={styles.dot} />
          <span sx={styles.dot} />
          <span sx={styles.dot} />
        </span>
        <span sx={styles.title}>
          <Icon icon={CommandLineIcon} size="0.75rem" />
          {title}
        </span>
      </div>
      <div sx={styles.body}>
        {lines.map((line, index) =>
          line.startsWith("#") ? (
            <span key={index} sx={styles.comment}>
              {line}
            </span>
          ) : (
            <span key={index} sx={styles.line}>
              <span sx={styles.prompt} aria-hidden="true">
                $
              </span>
              <span sx={styles.command}>{line}</span>
            </span>
          )
        )}
      </div>
    </div>
  )
}
