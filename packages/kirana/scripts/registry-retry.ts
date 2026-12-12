/**
 * When a release asks npm again instead of stopping: a registry failure (0.3.1 stopped on an E503)
 * or a failure of the services that sign the provenance (0.4.7 stopped on a 502 from the
 * transparency log) is retried, and one about the package or the credentials (E401, E403, E404,
 * E422, EOTP) is not, because asking again gives the same answer.
 */

/** Seconds to wait before each further attempt; one entry per retry. */
export const RETRY_DELAYS = [15, 30, 60, 120] as const

/** HTTP statuses that say the registry, not the request, failed. */
export function transientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/**
 * The codes of npm's signing step (`@sigstore/sign`) for a request to Sigstore that failed: its
 * certificate authority, its transparency log, its timestamp authority. The signing comes before
 * the upload, so nothing is published when one of them is reported. The two `IDENTITY_TOKEN_…`
 * codes are about the workflow's own token and are not here.
 */
const SIGNING = [
  "CA_CREATE_SIGNING_CERTIFICATE_ERROR",
  "TLOG_CREATE_ENTRY_ERROR",
  "TLOG_FETCH_ENTRY_ERROR",
  "TSA_CREATE_TIMESTAMP_ERROR",
]

/** Whether `npm publish` failed for a transient reason, read from its stderr. */
export function transientNpmError(stderr: string): boolean {
  const code = /npm (?:error|ERR!) code (\S+)/.exec(stderr)?.[1]
  if (code === undefined) return false
  if (/^E\d{3}$/.test(code)) return transientStatus(Number(code.slice(1)))
  if (SIGNING.includes(code)) {
    // "error creating tlog entry - (502) Bad Gateway": the status is there when the service
    // answered, and absent when it could not be reached.
    const status = / - \((\d{3})\) /.exec(stderr)?.[1]
    return status === undefined || transientStatus(Number(status))
  }
  return [
    "ECONNREFUSED",
    "ECONNRESET",
    "EAI_AGAIN",
    "ENOTFOUND",
    "EPIPE",
    "ETIMEDOUT",
    "ERR_SOCKET_TIMEOUT",
  ].includes(code)
}
