import type { MarkdownDocument } from "@tanstack/markdown"
import { createDocuments, createPages } from "@kirana-docs/core/pages"

import { PAGES } from "@/generated/content.gen"

export const { findPage, pageHref, neighbours } = createPages({ pages: PAGES })

/**
 * Parsed documents, one module per page, loaded on demand. Never eager: an
 * eager glob would pull every page of the site into the first chunk.
 */
export const loadDocument = createDocuments({
  documents: import.meta.glob<{ default: MarkdownDocument }>(
    "../generated/pages/**/*.json"
  ),
  prefix: "../generated/pages/",
})

/**
 * Old docs addresses and where each page lives now, answered with a permanent redirect: a page that
 * moves adds its old address here. Empty, as none has moved since kirana.style serves the docs.
 */
export const MOVED: Readonly<Record<string, string>> = {}
