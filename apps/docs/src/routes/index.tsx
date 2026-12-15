import { createFileRoute } from "@tanstack/react-router"

import { Home as HomePage } from "@/components/home/home"
import { Page } from "@/components/site/page"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/")({
  component: Home,
  head: () =>
    pageHead({
      title: "Kirana: write objects, read classes, ship CSS",
      description:
        "CSS-in-JS with a Rust engine of its own. Write typed style objects, read every element's CSS on its line in your editor, and ship one small, atomic stylesheet.",
      path: "/",
      card: "home",
    }),
})

function Home() {
  return (
    <Page scene="highlands">
      <HomePage />
    </Page>
  )
}
