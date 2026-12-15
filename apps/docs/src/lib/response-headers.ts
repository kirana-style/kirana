/**
 * The headers of what the Worker answers itself: the repository's numbers (`/api/repo-stats`), a
 * redirect, and the page for an address nothing lives at. A prerendered page or a file is answered
 * without the Worker, with the same headers from `public/_headers`; the consistency check holds the
 * two together.
 */
import { SITES, SITE_URL } from "@/data/links"

/** The family's sites, at their domain and at their Workers' addresses: who may frame a page. */
const FRAMED_BY = [
  "'self'",
  SITES.docs.domain,
  SITES.docs.domain.replace("://", "://*."),
  SITES.docs.worker.replace("://site.", "://*."),
].join(" ")

/** Every answer's, as `_headers` gives them to all paths. */
export const RESPONSE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": `frame-ancestors ${FRAMED_BY}`,
} as const

/** The headers for an address: at any but the site's own, search engines are told to look there. */
export function headersFor(url: string): Record<string, string> {
  return new URL(url).host === new URL(SITE_URL).host
    ? RESPONSE_HEADERS
    : { ...RESPONSE_HEADERS, "X-Robots-Tag": "noindex" }
}
