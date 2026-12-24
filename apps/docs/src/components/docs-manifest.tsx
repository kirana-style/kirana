/**
 * The docs' manifest: every page with its headings, and the sidebar's groups. It is given to the
 * docs frame where the documentation is (the docs layout wraps itself in `DocsManifest`), from a
 * module of its own, so a page outside the docs loads none of it.
 */
import { useMemo } from "react"

import { DocsProvider, useDocs } from "@workspace/docs-ui/provider.tsx"
import type { DocsConfig } from "@workspace/docs-ui/provider.tsx"

import { NAV, PAGES } from "@/generated/content.gen"

export const MANIFEST: Pick<DocsConfig, "nav" | "pages"> = {
  nav: NAV,
  pages: PAGES,
}

/** The site's docs configuration with the manifest in it, for everything it wraps. */
export function DocsManifest({ children }: { children: React.ReactNode }) {
  const config = useDocs()
  const value = useMemo(() => ({ ...config, ...MANIFEST }), [config])
  return <DocsProvider value={value}>{children}</DocsProvider>
}
