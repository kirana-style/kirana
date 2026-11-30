/**
 * A registry file's integrity hash, apart from the checks: it imports Node alone, so the examples'
 * registry server (`examples/registry/registry.ts`), which CI runs with no packages installed, can
 * hash what it serves.
 */
import { createHash } from "node:crypto"

/** A file's integrity hash: `sha256-` and the base64 SHA-256 of its UTF-8 bytes. */
export function hashOf(content: string): string {
  return `sha256-${createHash("sha256").update(content, "utf8").digest("base64")}`
}
