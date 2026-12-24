// @ts-check
/**
 * The Vite setup every app in this repo shares: TanStack Start, React, the TanStack devtools and
 * Kirana. Plain ESM, so Vite's config loader imports it from the workspace without transpiling.
 */
import { cloudflare } from "@cloudflare/vite-plugin"
import kirana from "@kirana-style/vite"
import { devtools } from "@tanstack/devtools-vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { lazyPlugins } from "vite-plus"

/** The brands' logos of the docs frame (`packages/docs-ui/src/brands`), on either kind of path. */
const LOGO = /[\\/]docs-ui[\\/]src[\\/]brands[\\/]/

/**
 * @param {{ cloudflare?: boolean, prerender?: boolean }} [options] `cloudflare` builds a Cloudflare
 *   Worker and runs its server half in workerd under `vite dev` too, so a Node-only API fails
 *   locally rather than after deploying; `prerender` renders every page reachable from `/`.
 * @returns {import("vite").UserConfigFnObject}
 */
export function defineAppConfig(options = {}) {
  return defineConfig(() => ({
    resolve: { tsconfigPaths: true },
    // `vp run` reads every package's config to find its tasks, before any task has built the
    // native engine the Kirana plugin opens; `lazyPlugins` leaves the plugins out of that read and
    // in for every build, dev server and test.
    plugins: lazyPlugins(() => [
      // First: it takes over the "ssr" environment before TanStack Start configures it.
      ...(options.cloudflare
        ? [cloudflare({ viteEnvironment: { name: "ssr" } })]
        : []),
      // Console piping is off: it sends client logs to the terminal and server
      // logs back to the browser console, so one `console.error` echoes between
      // the two and multiplies until the tab is closed. Everything else the
      // devtools do is kept.
      devtools({ consolePiping: { enabled: false } }),
      // Ahead of the framework plugins, so modules reach them already compiled.
      // Layers, targets and diagnostics come from each app's kirana.config.ts.
      kirana(),
      tanstackStart({
        router: { quoteStyle: "double", semicolons: false },
        ...(options.prerender
          ? {
              prerender: {
                enabled: true,
                crawlLinks: true,
                failOnError: true,
                // `docs.html`, not `docs/index.html`: Cloudflare serves the first at `/docs` and
                // redirects `/docs` to `/docs/` for the second.
                autoSubfolderIndex: false,
              },
            }
          : {}),
      }),
      viteReact(),
    ]),
    build: {
      // A logo is a file of its own, never a data URI. Vite's default writes every image under
      // 4 kB into the JavaScript that names it and again into each page that shows it, so a map
      // of the brands' logos put all of them in the first chunk, and a page showing forty carried
      // them twice more. As files under /assets/ a browser fetches each once and keeps it.
      assetsInlineLimit: (file) => (LOGO.test(file) ? false : undefined),
      cssMinify: true,
      minify: true,
      // Published beside the bundles, so a stack trace from the deployed site, and Lighthouse's
      // look at the largest chunks, read the source. The code is open source anyway.
      sourcemap: true,
      // Kirana's browser floor (D-026), the first versions with `light-dark()`. Under Vite's older
      // default target the CSS minifier rewrites `light-dark()` in plain stylesheets into
      // `--lightningcss-light/dark` switches that nothing sets.
      cssTarget: ["chrome123", "safari17.5", "firefox120"],
    },
  }))
}
