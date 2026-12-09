/**
 * What a copy control shows: the glyph of what it copies, and for a moment after a press a green
 * tick in its place. One mark for every control that copies (a command, a code block, a link, a
 * colour), so "copied" is always said the same way and never by a word that changes the control's
 * width.
 *
 * The two glyphs share a cell and change places with a short fade, a small scale and a touch of
 * blur, so the eye reads one mark turning into the other and not two marks swapped.
 */
import { useEffect, useState } from "react"
import { css } from "@kirana-style/core"
import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons"

import type { Sx } from "@workspace/ui/lib/kirana/sx"

import { Icon } from "./icon"
import type { IconProps } from "./icon"

const REDUCED = "@media (prefers-reduced-motion: reduce)"

/** The green of "done", by day and by night. */
const DONE = "light-dark(oklch(0.52 0.14 155), oklch(0.8 0.15 155))"

const styles = {
  root: css({
    display: "inline-grid",
    placeItems: "center",
    flexShrink: 0,
    lineHeight: 0,
  }),
  glyph: css({
    gridArea: "1 / 1",
    opacity: 1,
    scale: "1",
    filter: "blur(0)",
    transitionProperty: "opacity, scale, filter",
    transitionDuration: { base: "180ms", [REDUCED]: "0s" },
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }),
  away: css({ opacity: 0, scale: "0.6", filter: "blur(2px)" }),
  tick: css({ color: DONE }),
}

export function CopyMark({
  copied,
  icon = Copy01Icon,
  size = "0.875rem",
  sx,
}: {
  /** Whether the press has just taken: the tick shows while it is true. */
  copied: boolean
  /** The glyph at rest, when the control copies something a copy sign does not say (a command). */
  icon?: IconProps["icon"]
  size?: string
  sx?: Sx
}) {
  return (
    <span
      sx={[styles.root, sx]}
      aria-hidden="true"
      data-copied={copied ? "" : undefined}
    >
      <Icon
        icon={icon}
        size={size}
        sx={[styles.glyph, copied ? styles.away : null]}
      />
      <Icon
        icon={Tick02Icon}
        size={size}
        sx={[styles.glyph, styles.tick, copied ? null : styles.away]}
      />
    </span>
  )
}

/**
 * A copy control's state: `copied` is true for a moment after `copy(text)` has put the text on
 * the clipboard, then false again.
 */
export function useCopied(hold = 1600) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), hold)
    return () => clearTimeout(timer)
  }, [copied, hold])
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true))
  }
  return [copied, copy] as const
}
