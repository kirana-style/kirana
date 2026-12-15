import { createFileRoute } from "@tanstack/react-router"

import { MarkPage } from "@/components/brand/mark-page"
import { Page } from "@/components/site/page"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/brand/mark")({
  component: BrandMark,
  head: () =>
    pageHead({
      title: "The petal K · Brand · Kirana",
      description:
        "The petal K logo direction: its 16 × 21 grid, Fibonacci circles and rules, its balance, and how closely it follows the reference drawing.",
      path: "/brand/mark",
      card: "brand",
    }),
})

function BrandMark() {
  return (
    <Page scene="highlands">
      <MarkPage />
    </Page>
  )
}
