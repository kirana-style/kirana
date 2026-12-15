import { createFileRoute } from "@tanstack/react-router"

import { PartnersPage } from "@/components/partners/partners-page"
import { Page } from "@/components/site/page"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/partners")({
  component: Partners,
  head: () =>
    pageHead({
      title: "Partners · Kirana",
      description:
        "The companies that give Kirana a service it runs on: hosting, machines for tests and benchmarks, email and AI. Listed by what each provides, with no tiers.",
      path: "/partners",
      card: "project",
    }),
})

function Partners() {
  return (
    <Page scene="old-hall">
      <PartnersPage />
    </Page>
  )
}
