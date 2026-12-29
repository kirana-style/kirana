/**
 * This package's version, from its own manifest, in the workspace as in the published package; and
 * how a range an item or a project names stands to it.
 */
import { existsSync, readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"

export async function version(): Promise<string> {
  const manifest = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8")
  ) as { version: string }
  return manifest.version
}

/** The version of a package as `folder` has it installed or linked, in a `node_modules` at or above. */
export function installedVersion(
  folder: string,
  name: string
): string | undefined {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    const file = path.join(at, "node_modules", name, "package.json")
    if (existsSync(file))
      return (JSON.parse(readFileSync(file, "utf8")) as { version?: string })
        .version
    if (path.dirname(at) === at) return undefined
  }
}

/**
 * A version in a range, after the `<` or `<=` that makes it the one the range ends before: its bound,
 * its numbers and its preview.
 */
const VERSION = /(<=?\s*)?(\d+)(?:\.(\d+))?(?:\.(\d+))?(-[\w.-]+)?/g

/**
 * The release a range starts at: `0.5.0` of `0.5.0`, `^0.5` and `>=0.5.0 <1`. None of a range that
 * names no release (`latest`, `catalog:`, `workspace:*`), or only the one it ends before (`<1`).
 */
export function startOf(range: string): string | undefined {
  if (range.includes(":")) return undefined
  for (const [
    ,
    end,
    major,
    minor = "0",
    patch = "0",
    preview = "",
  ] of range.matchAll(VERSION))
    if (end === undefined) return `${major}.${minor}.${patch}${preview}`
  return undefined
}

/** Whether a range starts at a later release than another; false where either starts at none. */
export function isLater(range: string, than: string): boolean {
  const [a, b] = [range, than].map((text) =>
    startOf(text)?.split("-")[0]!.split(".").map(Number)
  )
  const at = b === undefined ? -1 : (a?.findIndex((n, i) => n !== b[i]) ?? -1)
  return at >= 0 && a![at]! > b![at]!
}
