import { Suspense, lazy } from "react"
import { HeadContent, Scripts, createRootRoute } from "@tanstack/react-router"
import { css, props as styleProps } from "@kirana-style/core"

import kiranaCss from "@kirana-style/core/stylesheet.css?url"
import siteCss from "@/styles/site.css?url"
import { DirectionProvider } from "@workspace/ui/components/direction"
import { Toaster } from "@workspace/ui/components/toast"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import {
  ThemeProvider,
  themeStyles,
  useTheme,
} from "@workspace/docs-ui/kit/theme-provider"
import { theme } from "@workspace/docs-ui/kit/theme"
import { bloom } from "@workspace/docs-ui/kit/bloom.ts"
import type { ThemeMode } from "@workspace/docs-ui/kit/theme-provider"
import { fontFamily } from "@workspace/docs-ui/kit/typography"
import { htmlStyles } from "@workspace/ui/lib/kirana/document"
import { font } from "@workspace/ui/lib/kirana/tokens"

import { schemeMarker } from "@workspace/docs-ui/scheme.ts"

import { SiteDocsProvider } from "@/components/docs-config"
import { NotFound } from "@/components/not-found"
import { FEEDS } from "@/data/links"
import { shareMeta } from "@/lib/page-head"
import {
  THEME_COOKIE,
  ThemeColorMeta,
  modeScript,
  readThemeMode,
} from "@workspace/docs-ui/kit/theme-document.tsx"

// The font lab is a development tool: under `vite build` this branch is dead, so production bundles
// leave the lab out entirely.
const FontLab = import.meta.env.DEV
  ? lazy(() =>
      import("@/components/site/font-lab").then((module) => ({
        default: module.FontLab,
      }))
    )
  : null

const styles = {
  // The site's faces in the design system's font tokens, so every installed component sets its text
  // in them rather than in the preset's.
  faces: css({
    [font.sans]: fontFamily.sans,
    [font.heading]: fontFamily.heading,
  }),
  body: css({
    backgroundColor: theme.background,
    color: theme.foreground,
    fontFamily: fontFamily.sans,
  }),
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      ...shareMeta,
      // For an address nothing lives at; every page gives its own.
      { title: "Kirana: styling, compiled" },
    ],
    links: [
      // First, so its `@layer reset, base, kirana` statement fixes the layer
      // order before globals.css opens the reset and base layers.
      { rel: "stylesheet", href: kiranaCss },
      { rel: "stylesheet", href: siteCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.json" },
      // On every page, so a feed reader given any address of the site finds both.
      ...Object.values(FEEDS).map(({ title, address }) => ({
        rel: "alternate",
        type: "application/rss+xml",
        title,
        href: address,
      })),
    ],
  }),
  // The saved colour mode, before the document renders: the server writes `<html>` in it.
  beforeLoad: () => ({ mode: readThemeMode() }),
  notFoundComponent: NotFound,
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  const { mode } = Route.useRouteContext()
  return (
    <DirectionProvider direction="ltr">
      <ThemeProvider defaultMode={mode} cookie={THEME_COOKIE}>
        <ThemedDocument>{children}</ThemedDocument>
      </ThemeProvider>
    </DirectionProvider>
  )
}

/**
 * `<html>`'s classes in a mode: the design system's document styles (the colour scheme, the root
 * tokens and the axes' anchor), the site's faces, its theme, and the anchor an image per scheme reads.
 */
function documentProps(mode: ThemeMode) {
  return styleProps(
    htmlStyles,
    styles.faces,
    themeStyles(mode),
    schemeMarker.anchor
  )
}

/** Puts the saved mode on `<html>` before the first paint, in the classes the document renders. */
const MODE_SCRIPT = modeScript((mode) => documentProps(mode).className ?? "")

function ThemedDocument({ children }: { children: React.ReactNode }) {
  const { mode } = useTheme()

  // `color-scheme` goes on the root element, not the body: the root decides the
  // page's scrollbars and canvas.
  return (
    // `data-mode` with the scheme anchor is what an image per scheme (a brand logo) reads, since
    // `light-dark()` only switches colours. A prerendered page hydrates in the system mode after
    // MODE_SCRIPT has set the saved one: React keeps the attributes it finds rather than warning.
    <html
      lang="en"
      dir="ltr"
      data-mode={mode}
      // The design the registry's components were installed for (preset k1Bq3ITpSM).
      data-pointer
      data-style="nova"
      data-theme="neutral"
      data-base-color="neutral"
      data-radius="default"
      data-font="inter"
      data-font-heading="eb-garamond"
      data-chart-color="neutral"
      data-menu-accent="subtle"
      data-menu-color="default-translucent"
      {...documentProps(mode)}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
        <HeadContent />
        <ThemeColorMeta light="#fcfdfe" dark="#0d1220" />
      </head>
      <body sx={[bloom, styles.body]}>
        <TooltipProvider>
          <SiteDocsProvider>{children}</SiteDocsProvider>
          {FontLab ? (
            <Suspense fallback={null}>
              <FontLab />
            </Suspense>
          ) : null}
        </TooltipProvider>
        <Toaster />
        <Scripts />
      </body>
    </html>
  )
}
