import { createFileRoute, notFound, redirect } from "@tanstack/react-router"
import { Markdown } from "@tanstack/markdown/react"
import { pageHeadings } from "@kirana-docs/core/pages"

import { DocsPage } from "@workspace/docs-ui/docs-page.tsx"

import { markdownComponents } from "@/components/markdown"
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

  return (
    <DocsPage
      meta={meta}
      headings={pageHeadings(document)}
      previous={previous}
      next={next}
    >
      <Markdown components={markdownComponents}>{document}</Markdown>
    </DocsPage>
  )
}
