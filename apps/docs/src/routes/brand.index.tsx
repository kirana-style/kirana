import { createFileRoute } from "@tanstack/react-router"

import { BrandPage } from "@/components/brand/brand-page"
import { Page } from "@/components/site/page"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/brand/")({
  component: Brand,
  head: () =>
    pageHead({
      title: "Brand · Kirana",
      description:
        "The Kirana logo, its construction grid and formula, colours, type, and every logo file in SVG and PNG.",
      path: "/brand",
      card: "brand",
    }),
})

function Brand() {
  return (
    <Page scene="highlands">
      <BrandPage />
    </Page>
  )
}
