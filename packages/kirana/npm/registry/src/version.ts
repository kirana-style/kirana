/**
 * This package's version, from its own manifest, in the workspace as in the published package; and
 * how a range an item or a project names stands to it.
 */
import { readFile } from "node:fs/promises"

export async function version(): Promise<string> {
  const manifest = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8")
  ) as { version: string }
  return manifest.version
}

/**
 * The release a range starts at: `0.5.0` of `0.5.0`, `^0.5` and `>=0.5.0 <1`. None of a range that
 * names no release (`latest`, `catalog:`, `workspace:*`), or only the one it ends before (`<1`).
 */
export function startOf(range: string): string | undefined {
  if (range.includes(":")) return undefined
  const found = /(\d+)(?:\.(\d+))?(?:\.(\d+))?(-[\w.]+)?/.exec(
    range.replace(/<=?\s*[\w.-]+/g, "")
  )
  if (found === null) return undefined
  const [, major, minor = "0", patch = "0", preview = ""] = found
  return `${major}.${minor}.${patch}${preview}`
}

/** Whether a range starts at a later release than another; false where either starts at none. */
export function isLater(range: string, than: string): boolean {
  const [a, b] = [range, than].map((text) =>
    startOf(text)?.split("-")[0]!.split(".").map(Number)
  )
  const at = b === undefined ? -1 : (a?.findIndex((n, i) => n !== b[i]) ?? -1)
  return at >= 0 && a![at]! > b![at]!
}
