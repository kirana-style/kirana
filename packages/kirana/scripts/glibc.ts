/**
 * What a Linux engine needs from the C library that loads it. The gnu engines link against napi-rs's
 * glibc 2.17 toolchain so they load on any distribution from the last decade; a symbol that glibc
 * lacks still links, since a shared object may leave symbols undefined, and fails only when the
 * engine loads (C compiled against the runner's headers can ask for glibc 2.38's `__isoc23_strtol`).
 */

/** The newest glibc the engines may need. */
export const GLIBC_FLOOR = "2.17"

/**
 * The symbols in `objdump -T` output that glibc 2.17 does not provide: any versioned past
 * `GLIBC_2.17`, and any strong undefined symbol with no version, apart from Node-API's, which the
 * Node.js process provides. A weak one (`statx`, `gettid`) is null where the libc lacks it: Rust's
 * standard library looks for those at run time.
 */
export function glibcGaps(objdump: string): string[] {
  const gaps: string[] = []
  for (const line of objdump.split("\n")) {
    const fields =
      /^[0-9a-f]+\s+(.*?)\*UND\*\s+[0-9a-f]+\s+(?:\(?([\w.]+?)\)?\s+)?(\S+)$/.exec(
        line.trim()
      )
    if (!fields) continue
    const [, flags = "", version, name = ""] = fields
    if (version?.startsWith("GLIBC_")) {
      if (newer(version.slice("GLIBC_".length), GLIBC_FLOOR))
        gaps.push(`${name} (${version})`)
    } else if (
      !version &&
      !/\bw\b/.test(flags) &&
      !/^(napi|node_api)_/.test(name)
    )
      gaps.push(`${name} (unversioned)`)
  }
  return gaps
}

/** Whether dotted version `a` is newer than `b`. */
function newer(a: string, b: string): boolean {
  const left = a.split(".").map(Number)
  const right = b.split(".").map(Number)
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference) return difference > 0
  }
  return false
}

/**
 * Whether `readelf -d` output marks a shared object `STATIC_TLS`: something in it reads a
 * thread-local with the initial-exec model, so the loader must place its whole TLS block at a fixed
 * offset. An engine is loaded with `dlopen`, after the process has started: musl cannot give a
 * library loaded then such an offset, and glibc fits it in a reserve of 1,664 bytes by default, so
 * two engines of 952 bytes each fail with "cannot allocate memory in static TLS block".
 */
export function staticTls(dynamic: string): boolean {
  return /\(FLAGS\)\s.*\bSTATIC_TLS\b/.test(dynamic)
}
