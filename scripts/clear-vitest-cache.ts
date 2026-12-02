/**
 * Empties Vitest's module cache after every install (the root `prepare` script, which `vp install`
 * runs even when nothing changed).
 *
 *   bun scripts/clear-vitest-cache.ts
 *
 * Vitest keeps transformed modules, with the files their imports resolved to, in
 * `node_modules/.vitest-cache`. It clears them only when `bun.lock` changes, which is what a branch
 * declares, not what is installed. After a pull, the pre-push hook can run the tests before
 * `vp install`: Vitest sees the new lockfile, clears the cache and fills it again from the old
 * packages, and the install that follows leaves `bun.lock` as it was, so every later run keeps
 * loading packages that are no longer installed, while each test file run alone passes. Clearing
 * it at install ties the cache to what is installed; it costs one cold start of the tests.
 */
import { rmSync } from "node:fs"

rmSync(new URL("../node_modules/.vitest-cache", import.meta.url), {
  recursive: true,
  force: true,
})
