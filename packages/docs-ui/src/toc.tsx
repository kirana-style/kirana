/**
 * "On this page". The active entry is the last heading to have crossed near the
 * top of the viewport, so it follows reading position; a marker in the tab's
 * accent springs from entry to entry. Server-rendered with nothing active.
 */
import { useEffect, useState } from "react"
import { css, props as styleProps } from "@kirana-style/core"
import { motion, useReducedMotion } from "motion/react"

import type { PageHeading } from "@workspace/docs-core/types.ts"
import { field } from "./kit/bloom.ts"
import type { Colourway } from "./kit/bloom.ts"
import { theme } from "./kit/theme"
import { duration, spacing } from "./kit/tokens"
import { fontSize, fontWeight, lineHeight } from "./kit/typography"

const styles = {
  nav: css({ display: "grid", gap: spacing[3] }),
  label: css({
    display: "flex",
    alignItems: "center",
    gap: spacing["1.5"],
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    fontWeight: fontWeight.medium,
    color: theme.mutedForeground,
  }),
  // A plain list; a small field slides to the heading you are reading.
  list: css({ display: "grid" }),
  item: css({ position: "relative" }),
  // The mark that slides to the heading you are reading: a small field, the site's one ornament.
  marker: css({
    position: "absolute",
    insetBlockStart: "calc(50% - 0.25rem)",
    insetInlineStart: 0,
    width: "0.5rem",
    height: "0.5rem",
    borderRadius: "0.1875rem",
  }),
  link: css({
    display: "block",
    paddingBlock: "0.3rem",
    paddingInlineStart: spacing[4],
    fontSize: "0.8125rem",
    lineHeight: "1.25rem",
    textDecorationLine: "none",
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
      '[data-active="true"]': theme.foreground,
    },
    transitionProperty: "color",
    transitionDuration: duration[150],
  }),
  nested: css({ paddingInlineStart: spacing[7] }),
}

export function TableOfContents({
  headings,
  way = "dawn",
}: {
  headings: readonly PageHeading[]
  /** The colourway of the mark: in the docs, the page's section's. */
  way?: Colourway
}) {
  const [active, setActive] = useState<string>()
  const reduce = useReducedMotion()

  useEffect(() => {
    const elements = headings
      .map((heading) => document.getElementById(heading.id))
      .filter((element): element is HTMLElement => element !== null)
    if (elements.length === 0) return
    const update = () => {
      const bottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4
      const crossed = elements.filter(
        (element) => element.getBoundingClientRect().top < 120
      )
      setActive(bottom ? elements.at(-1)?.id : crossed.at(-1)?.id)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [headings])

  if (headings.length === 0) return null

  return (
    <nav sx={styles.nav} aria-label="On this page">
      <p sx={styles.label}>On this page</p>
      <div sx={styles.list}>
        {headings.map((heading) => (
          <div key={heading.id} sx={styles.item}>
            {heading.id === active ? (
              <motion.span
                layoutId="docs-ui-toc-marker"
                transition={
                  reduce
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 350, damping: 30 }
                }
                {...styleProps(field.base, field[way], styles.marker)}
              />
            ) : null}
            <a
              href={`#${heading.id}`}
              sx={[styles.link, heading.level > 2 ? styles.nested : null]}
              data-active={heading.id === active ? "true" : undefined}
            >
              {heading.text}
            </a>
          </div>
        ))}
      </div>
    </nav>
  )
}
