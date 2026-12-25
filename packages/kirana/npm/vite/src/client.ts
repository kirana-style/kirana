/**
 * What a page asks of the dev server's live stylesheet (KRN-INT-009). The dev server compiles a
 * module's rules before it answers the import, and the page's `<style>` follows a moment later: a
 * page that imports a module and reads `getComputedStyle` at once can read it too soon.
 *
 * This module runs in the page and imports nothing. The stylesheet module the plugin serves does
 * the asking, through the hot channel Vite gives it, and leaves `wait` where this finds it.
 */

/** What the stylesheet module keeps on `globalThis` in development. */
type Sheet = { wait: () => Promise<void> }

/**
 * Resolves once the page's stylesheet holds every rule the dev server had compiled when this was
 * called: those of every module the page has imported by then. It rejects when the stylesheet
 * cannot be fetched, and has no timeout of its own: race it against one where a test needs one.
 *
 * In a build, and in a page whose scripts have not imported the stylesheet
 * (`@kirana-style/core/stylesheet.css`), there is nothing to wait for and it resolves at once.
 */
export function waitForStyles(): Promise<void> {
  const sheet = (globalThis as unknown as Record<symbol, Sheet | undefined>)[
    Symbol.for("kirana.stylesheet")
  ]
  return sheet === undefined ? Promise.resolve() : sheet.wait()
}
