import {
  Link,
  Outlet,
  createFileRoute,
  useRouterState,
} from "@tanstack/react-router"
import { css, props as styleProps } from "@kirana-style/core"

import { DocsLayout } from "@workspace/ui/components/docs/layout"
import { theme } from "@workspace/docs-ui/kit/theme"
import { pointer, spacing } from "@workspace/docs-ui/kit/tokens"
import { ThemeMenu } from "@workspace/docs-ui/theme-menu.tsx"

import { KiranaMark } from "@workspace/docs-ui/brand/kirana-mark-svg.tsx"
import { DocsManifest } from "@/components/docs-manifest"
import { QuickStart } from "@/components/site/cta"
import { HeaderLinks } from "@/components/site/header"
import { Wordmark } from "@workspace/docs-ui/wordmark.tsx"
import { StatusBanner } from "@/components/status-banner"
import { TABS } from "@/components/docs-config"
import {
  searchLook,
  sidebarIcon,
  switcherMark,
  tabMark,
  useTabLook,
} from "@/components/docs-frame"
import { SidebarSponsor } from "@/components/site/sponsor-slots"
import { UI_SITE } from "@/data/links"

const styles = {
  brand: css({
    // A finger-sized target on a touch screen.
    minHeight: { [pointer.coarse]: "2.75rem" },
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    color: theme.foreground,
  }),
  // The petal K in one colour beside the wordmark, as in the site header.
  logo: css({ height: "21px", width: "auto" }),
}

/**
 * The documentation chrome, for `/docs` and everything under it. The bar ends with the theme
 * menu, the site header's repository and sponsor heart, and a pill to Kirana UI.
 *
 * A layout route rather than a wrapper inside the page component: the sidebar
 * keeps its scroll position and its open sections while you read through the
 * documentation, because it is not remounted on every navigation.
 */
export const Route = createFileRoute("/docs")({
  component: Docs,
})

function Docs() {
  const path = useRouterState({ select: (state) => state.location.pathname })
  const current = path.replace(/\/+$/, "") || "/docs"
  return (
    <DocsManifest>
      <Frame current={current} />
    </DocsManifest>
  )
}

/** Inside the manifest, where the tab a page is in can be read. */
function Frame({ current }: { current: string }) {
  const look = useTabLook(current)
  return (
    <DocsLayout
      current={current}
      tabs={TABS}
      badge="Docs"
      tabMark={tabMark}
      pageIcon={sidebarIcon}
      labelSx={look.labelSx}
      markSx={look.markSx}
      sx={look.frameSx}
      sheetSx={look.sheetSx}
      switcherMark={switcherMark}
      switcherSx={look.switcherSx}
      {...searchLook}
      sidebarFooter={<SidebarSponsor />}
      logo={
        <Link
          to="/"
          aria-label="kirana style, home"
          {...styleProps(styles.brand)}
        >
          <KiranaMark variant="blue" title={null} sx={styles.logo} />
          <Wordmark />
        </Link>
      }
      actions={
        <>
          <ThemeMenu />
          <HeaderLinks />
          {/* Kirana UI where the site header has "Quick start": the reader is past the start. */}
          <QuickStart size="sm" href={UI_SITE} hue="around" hideOnPhone>
            Kirana UI
          </QuickStart>
        </>
      }
      banner={<StatusBanner />}
    >
      <Outlet />
    </DocsLayout>
  )
}
