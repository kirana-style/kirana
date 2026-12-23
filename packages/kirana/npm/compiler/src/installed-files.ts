/**
 * The files `kirana-style ui` installed, as `kirana-style.lock.json` records them. The registry
 * package writes the lockfile and imports its name, its files' shape and the hash from here, so
 * `kirana-style check` judges a file unchanged by the rule `ui update` does, in a project that does
 * not have the registry package too. It imports Node alone: `check` loads it on its own, and the
 * examples' registry server (`examples/registry/registry.ts`) in CI with no packages installed.
 */
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"

export const LOCKFILE = "kirana-style.lock.json"

/**
 * An installed file in the lockfile: the registry's content hash, what was written's, and its code's
 * with formatting set aside, for a kind of file that has a form.
 */
export type LockedFile = { source: string; written: string; code?: string }

/** A file's integrity hash: `sha256-` and the base64 SHA-256 of its UTF-8 bytes. */
export function hashOf(content: string): string {
  return `sha256-${createHash("sha256").update(content, "utf8").digest("base64")}`
}

/** Whether a file is, byte for byte, what installing it left. */
export function asInstalled(
  content: string,
  was: Pick<LockedFile, "written">
): boolean {
  return hashOf(content) === was.written
}

/**
 * How a file stands against what was installed: the registry package's `againstInstalled`, which
 * reads a file's code with its formatting set aside.
 */
export type Judge = (
  file: string,
  current: string,
  was: LockedFile
) => "same" | "reformatted" | "changed"

/**
 * The installed files under `root` whose code nobody has edited since, by their names in the
 * lockfile, among those `wanted`. One whose text differs is judged by what `judge` loads, once and
 * only then; without a judge it counts as edited. A project without a lockfile has none, nor has one
 * whose lockfile cannot be read: `ui` says what is wrong with it, and a check of the project's
 * styles does not fail over it.
 */
export async function unchangedFiles(
  root: string,
  wanted: (file: string) => boolean,
  judge: () => Promise<Judge | undefined>
): Promise<string[]> {
  let files: [string, LockedFile][]
  try {
    const { items } = JSON.parse(
      readFileSync(path.join(root, LOCKFILE), "utf8")
    ) as { items: Record<string, { files: Record<string, LockedFile> }> }
    files = Object.values(items).flatMap((item) => Object.entries(item.files))
  } catch {
    return []
  }
  let loaded: Promise<Judge | undefined> | undefined
  const unchanged: string[] = []
  for (const [file, was] of files) {
    if (!wanted(file)) continue
    try {
      const current = readFileSync(path.join(root, file), "utf8")
      if (
        asInstalled(current, was) ||
        (was.code !== undefined &&
          (await (loaded ??= judge()))?.(file, current, was) === "reformatted")
      )
        unchanged.push(file)
    } catch {
      // Deleted since.
    }
  }
  return unchanged
}
