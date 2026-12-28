/**
 * This site's docs, as docs-ui needs them: its link, its search, its data and
 * the five tabs its sections are grouped into.
 */
import BookOpen01Icon from "@hugeicons/core-free-icons/BookOpen01Icon"
import Flag01Icon from "@hugeicons/core-free-icons/Flag01Icon"
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon"
import Route01Icon from "@hugeicons/core-free-icons/Route01Icon"
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon"
import { useCallback, useState } from "react"
import { useRouter } from "@tanstack/react-router"

import { DocsProvider as FrameProvider } from "@kirana-docs/react/provider"
import type { DocsConfig as FrameConfig } from "@kirana-docs/react/provider"
import { DocsProvider } from "@workspace/docs-ui/provider.tsx"
import type { DocsConfig, DocsTab } from "@workspace/docs-ui/provider.tsx"

import { DocsLink } from "@/components/docs-link"
import { pageIcon } from "@/components/site/brands"
import { RailSponsor, SidebarSponsor } from "@/components/site/sponsor-slots"
import { SITE_URL } from "@/data/links"
import { loadSearch, search } from "@/lib/search"

/**
 * Tabs group sections; a page's URL never depends on its tab. Each tab wears one of the scenes'
 * hues (`accent`, from `src/brand/scenes.ts`), and its colourway follows its place in the list.
 */
export const TABS: readonly DocsTab[] = [
  {
    id: "docs",
    label: "Learn",
    href: "/docs",
    sections: [
      "start",
      "writing",
      "cascade",
      "composition",
      "dynamic",
      "tokens",
      "config",
    ],
    accent: "forest",
    icon: BookOpen01Icon,
  },
  {
    id: "frameworks",
    label: "Frameworks",
    href: "/docs/frameworks/overview",
    sections: ["frameworks", "server", "desktop", "bundlers", "testing"],
    accent: "tea",
    icon: Layers01Icon,
  },
  {
    id: "guides",
    label: "Guides",
    href: "/docs/migration/from-tailwind",
    sections: ["migration", "building"],
    accent: "terracotta",
    icon: Route01Icon,
  },
  {
    id: "reference",
    label: "Reference",
    href: "/docs/reference/api",
    sections: ["reference", "tooling"],
    accent: "crater",
    icon: SourceCodeIcon,
  },
  {
    id: "project",
    label: "Project",
    href: "/docs/project/status",
    sections: ["project"],
    accent: "ochre",
    icon: Flag01Icon,
  },
]

/** No manifest yet: the docs layout brings its own, and search asks for it with its records. */
const NONE: Pick<DocsConfig, "nav" | "pages"> = { nav: [], pages: [] }

/**
 * The docs configuration every page of the site stands in, without the manifest: the list of every
 * docs page and its headings is the docs' to load (`DocsManifest`, in the docs layout), not the
 * home page's. Search opened anywhere else names its hits' sections and kinds from the manifest,
 * so it arrives with the search records.
 */
export function SiteDocsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [manifest, setManifest] = useState(NONE)
  const load = useCallback(
    () =>
      Promise.all([
        loadSearch(),
        import("@/components/docs-manifest").then(({ MANIFEST }) =>
          setManifest(MANIFEST)
        ),
      ]),
    []
  )
  const navigate = (href: string) => {
    const [path = "", hash] = href.split("#")
    void router.navigate({
      to: "/docs/$",
      params: { _splat: path.replace(/^\/docs\/?/, "") },
      hash,
    })
  }
  const value: DocsConfig = {
    Link: DocsLink,
    ...manifest,
    tabs: TABS,
    railFooter: <RailSponsor />,
    sidebarFooter: <SidebarSponsor />,
    search: (query) => search(query),
    loadSearch: load,
    navigate,
    siteUrl: SITE_URL,
    siteName: "Kirana",
    pageIcon,
  }
  // The docs frame, installed from the Kirana Docs registry, reads its own provider: the same
  // link, navigation, manifest and search. The Markdown components read the one above.
  const frame: FrameConfig = {
    Link: DocsLink,
    navigate,
    ...manifest,
    search: (query) => search(query),
    loadSearch: load,
    site: { url: SITE_URL, name: "Kirana" },
  }
  return (
    <FrameProvider value={frame}>
      <DocsProvider value={value}>{children}</DocsProvider>
    </FrameProvider>
  )
}
