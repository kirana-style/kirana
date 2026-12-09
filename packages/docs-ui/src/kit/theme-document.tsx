/**
 * What each site's `<html>` needs to open in the reader's colour mode, written once for kirana.style,
 * Kirana UI and Kirana Play: the saved mode read from the cookie `ThemeProvider` keeps it in, the
 * script that puts it on `<html>` before the first paint, and the browser chrome's colour per scheme.
 */
import { createIsomorphicFn } from "@tanstack/react-start"
import { getCookie } from "@tanstack/react-start/server"

import { THEME_MODES, isThemeMode, readThemeCookie } from "./theme-provider"
import type { ThemeMode } from "./theme-provider"

/** The cookie and channel every site keeps the colour mode in. */
export const THEME_COOKIE = "kirana-theme"

/**
 * The reader's colour mode: read from the request on the server, so the page renders in the saved
 * mode with no flash, and from `document.cookie` in the browser, so a client-side navigation asks
 * nothing of the server.
 */
export const readThemeMode = createIsomorphicFn()
  .server((): ThemeMode => {
    const value = getCookie(THEME_COOKIE)
    return isThemeMode(value) ? value : "system"
  })
  .client(
    (): ThemeMode => readThemeCookie(document.cookie, THEME_COOKIE) ?? "system"
  )

/**
 * Puts the saved mode on `<html>` before the first paint. A prerendered page is written in the
 * system mode, and the provider applies the saved one only once the page's scripts run, so without
 * this a reader who chose dark would see the light page first on a slow connection. It writes the
 * classes the document renders for that mode (`classesOf`), so React finds them as it renders them.
 */
export function modeScript(classesOf: (mode: ThemeMode) => string): string {
  const classes = Object.fromEntries(
    THEME_MODES.map((mode) => [mode, classesOf(mode)])
  )
  return `(() => {
  const classes = ${JSON.stringify(classes)}
  const saved = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("${THEME_COOKIE}="))?.slice(${THEME_COOKIE.length + 1})
  if (!saved || !(saved in classes)) return
  document.documentElement.className = classes[saved]
  document.documentElement.dataset.mode = saved
})()`
}

/**
 * The page's ground in each scheme, for the browser's own chrome. Written in `<head>` directly:
 * TanStack Router keeps one `meta` per `name`, so through `head()` a pair that differs only in
 * `media` loses its light half and a light-mode reader gets dark browser chrome.
 */
export function ThemeColorMeta({
  light,
  dark,
}: {
  light: string
  dark: string
}) {
  return (
    <>
      <meta
        name="theme-color"
        content={light}
        media="(prefers-color-scheme: light)"
      />
      <meta
        name="theme-color"
        content={dark}
        media="(prefers-color-scheme: dark)"
      />
    </>
  )
}
