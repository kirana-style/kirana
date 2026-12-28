import { createFileRoute, notFound, redirect } from "@tanstack/react-router"
import { pageHeadings, updatedDay } from "@kirana-docs/core/pages"

import { SectionWay } from "@/design/provider.tsx"
import { DocsPage } from "@workspace/ui/components/docs/page"

import { TABS } from "@/components/docs-config"
import {
  ASSISTANTS,
  PageLead,
  pagerTile,
  useTabLook,
} from "@/components/docs-frame"
import { SiteDocument } from "@/components/markdown"
import { RailSponsor } from "@/components/site/sponsor-slots"
import { UPDATED } from "@/generated/updated.gen"
import { neighbours } from "@/lib/pages"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    // Imported here, not at the top: the loader stays in the site's first file, and the list of
    // every page with it, on pages that never open the docs.
    const { MOVED, findPage, loadDocument, pageHref } =
      await import("@/lib/pages")
    const href = pageHref(params._splat)
    const moved = MOVED[href]
    if (moved) throw redirect({ href: moved, statusCode: 301 })
    const meta = findPage(href)
    if (!meta) throw notFound()
    return { meta, document: await loadDocument(href) }
  },
  head: ({ loaderData }) =>
    loaderData
      ? pageHead({
          title: `${loaderData.meta.title} · Kirana`,
          description: loaderData.meta.description,
          path: loaderData.meta.href,
          card: "docs",
        })
      : {},
  component: Page,
})

function Page() {
  const { meta, document } = Route.useLoaderData()
  const { previous, next } = neighbours(meta.href)
  const look = useTabLook(meta.href)

  return (
    <DocsPage
      page={meta}
      headings={pageHeadings(document)}
      previous={previous}
      next={next}
      updated={updatedDay(UPDATED, meta)}
      tabs={TABS}
      lead={<PageLead page={meta} />}
      railFooter={<RailSponsor />}
      assistants={ASSISTANTS}
      pagerTile={pagerTile}
      pagerTileSx={look.pagerTileSx}
      tocMarkSx={look.tocMarkSx}
      widthToggleSx={look.widthToggleSx}
    >
      {/* A figure in the text reads its section's colourway from here. */}
      <SectionWay value={look.way}>
        <SiteDocument document={document} page={meta} />
      </SectionWay>
    </DocsPage>
  )
}
