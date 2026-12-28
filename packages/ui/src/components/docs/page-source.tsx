/**
 * Where a page comes from, in one quiet row: a link to edit its source, and the day it last
 * changed. The address is the provider's (`editUrl`) and the day the engine's (`updatedDay`);
 * either is drawn alone, and nothing where a page has neither. This file is the markup, the
 * styles and the words.
 */
import type { PageMeta } from "@kirana-docs/core/types"
import { useDocs } from "@kirana-docs/react/provider"
import { dayText, editHref } from "@kirana-docs/react/source"
import { props as styleProps } from "@kirana-style/core"
import type { Sx } from "@kirana-style/core"

import { pageSource } from "./page-source.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import EditIcon from "@hugeicons/core-free-icons/Edit01Icon"

export function PageSource({
  page,
  updated,
  editLabel = "Edit this page",
  updatedLabel = "Last updated",
  locale,
  sx,
}: {
  page: PageMeta
  /** The day the page last changed, `YYYY-MM-DD`. */
  updated?: string | undefined
  editLabel?: string
  /** What is said before the day. */
  updatedLabel?: string
  /** The language the day is written in, `id` or `pt-BR`. Default English. */
  locale?: string
  sx?: Sx
}) {
  const href = editHref(page, useDocs().editUrl)

  if (!href && !updated) return null

  return (
    <div sx={[pageSource.row, sx]}>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" sx={pageSource.edit}>
          <HugeiconsIcon
            icon={EditIcon}
            strokeWidth={2}
            aria-hidden="true"
            {...styleProps(pageSource.icon)}
          />
          {editLabel}
        </a>
      ) : null}
      {updated ? (
        <span>
          {updatedLabel}{" "}
          <time dateTime={updated}>{dayText(updated, locale)}</time>
        </span>
      ) : null}
    </div>
  )
}
