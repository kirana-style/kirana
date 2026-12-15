import { createFileRoute } from "@tanstack/react-router"

import { Page } from "@/components/site/page"
import { SponsorsPage } from "@/components/sponsors/sponsors-page"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/sponsors")({
  component: Sponsors,
  head: () =>
    pageHead({
      title: "Sponsor Kirana",
      description:
        "Support Kirana monthly or once, as a person or a company, by card through GitHub Sponsors. Companies can ask for an invoice.",
      path: "/sponsors",
      card: "project",
    }),
})

function Sponsors() {
  return (
    <Page scene="golden-fields">
      <SponsorsPage />
    </Page>
  )
}
