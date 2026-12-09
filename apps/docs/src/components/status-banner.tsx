import { useSyncExternalStore } from "react"
import { css } from "@kirana-style/core"
import { Cancel01Icon } from "@hugeicons/core-free-icons"

import { DocsLink } from "@/components/docs-link"
import { VERSION } from "@/data/release"

import { Icon } from "@workspace/docs-ui/kit/icon"
import { PANE, field } from "@workspace/docs-ui/kit/bloom.ts"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontSize,
  fontWeight,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

const styles = {
  // A strip of field across the top of the docs, with the news on a pane in front of it.
  root: css({
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingInlineStart: spacing[3],
    paddingInlineEnd: spacing[12],
    paddingBlock: spacing["1.5"],
  }),
  news: css({
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: spacing[2],
    paddingInline: spacing[4],
    paddingBlock: spacing[1],
    borderRadius: "999px",
    backgroundColor: PANE.fill,
    boxShadow: `0 0 0 3px ${PANE.glass}, 0 8px 16px -10px ${PANE.fall}`,
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    color: theme.foreground,
  }),
  label: css({ fontWeight: fontWeight.medium }),
  // Hidden on a phone, where the second sentence would wrap to a line of its own; the release is
  // the news.
  detail: css({ display: { base: "none", [breakpoint.sm]: "inline" } }),
  link: css({
    color: theme.foreground,
    textDecorationLine: "underline",
    textUnderlineOffset: "3px",
  }),
  close: css({
    position: "absolute",
    insetInlineEnd: spacing[2],
    insetBlockStart: "50%",
    translate: "0 -50%",
    display: "grid",
    placeItems: "center",
    width: spacing[7],
    height: spacing[7],
    borderStyle: "none",
    borderRadius: "999px",
    color: theme.foreground,
    backgroundColor: {
      base: `color-mix(in oklab, ${PANE.fill} 70%, transparent)`,
      ":hover": PANE.fill,
    },
    cursor: "pointer",
    transitionProperty: "background-color",
    transitionDuration: duration[150],
  }),
}

/**
 * Closing hides this release's notice, in this browser only; the next release shows again. Storage
 * can be unavailable (a private window, blocked site data); then it shows again next time.
 */
const KEY = `kirana:status-banner-closed:${VERSION}`
const EVENT = "kirana:status-banner"

/** Closed during this visit, for when storage refuses the write. */
let closedHere = false

function closed() {
  if (closedHere) return true
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return false
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  return () => window.removeEventListener(EVENT, onChange)
}

/**
 * This release's entry on the changelog page, which reads `CHANGELOG.md`: release-please writes the
 * entry in the same Release PR that sets the version, so the two never part. The newest post
 * tagged `release` lagged a patch release, which gets no post (0.4.2's banner linked 0.3's).
 */
const NOTES = `/changelog#v${VERSION}`

/**
 * The line above the docs: the current release, and where to read about it.
 * The server always renders it; a reader who closed it does not see it again
 * after hydration, until the next release.
 */
export function StatusBanner() {
  const hidden = useSyncExternalStore(subscribe, closed, () => false)
  if (hidden) return null
  return (
    <div
      sx={[field.base, field.orchid, styles.root]}
      data-slot="status-banner"
      role="region"
      aria-label="Status"
    >
      <span sx={styles.news}>
        <span sx={styles.label}>Kirana {VERSION} is on npm.</span>
        <span sx={styles.detail}>
          One command sets a project up.{" "}
          <DocsLink href={NOTES} sx={styles.link}>
            Read the release notes
          </DocsLink>
          .
        </span>
      </span>
      <button
        type="button"
        aria-label="Close the notice"
        sx={styles.close}
        onClick={() => {
          closedHere = true
          try {
            localStorage.setItem(KEY, "1")
          } catch {}
          window.dispatchEvent(new Event(EVENT))
        }}
      >
        <Icon icon={Cancel01Icon} size="0.875rem" />
      </button>
    </div>
  )
}
