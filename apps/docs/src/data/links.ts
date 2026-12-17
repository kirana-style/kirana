/**
 * Where Kirana lives: its sites, its repository and the npm page of the package every project
 * installs. The header and footer of every page read these, so they sit apart from `facts.ts`
 * (which re-exports them) and its catalogues of diagnostics, packages and benchmark runs.
 */

/**
 * Kirana's three sites. No other file writes a site's address: `scripts/check-consistency.ts` refuses
 * one anywhere else, and a `cloudflare.config.ts` that does not serve this site's.
 */
/** This site, for what needs its address absolute: canonical links, `llms.txt`, a share card. */
export const SITE_URL = "https://kirana.style"
/**
 * This site's RSS feeds, which `scripts/write-feeds.ts` writes after a build. Linked by their whole
 * address: the prerender renders every path a page links to, and takes these for pages.
 */
export const FEEDS = {
  releases: {
    title: "Kirana releases",
    address: `${SITE_URL}/changelog/rss.xml`,
  },
  blog: { title: "Kirana blog", address: `${SITE_URL}/blog/rss.xml` },
} as const
/** Kirana Play: a project compiled in the browser by a released engine (`kirana-play`). */
export const PLAYGROUND = "https://play.kirana.style"
/** Kirana UI: its components, their docs and the registry `kirana-style ui add` reads (`kirana-ui`). */
export const UI_SITE = "https://ui.kirana.style"
/**
 * Where each site's Worker answers too, under its name: a pull request's preview, or a look at a
 * deploy. Never linked, and kept from search engines (`lib/response-headers.ts`).
 */
export const WORKERS = "https://*.kirana-style.workers.dev"

/** The pages of Kirana UI's site this one links to. */
export const UI_PAGES = {
  components: `${UI_SITE}/docs`,
  blocks: `${UI_SITE}/blocks`,
  charts: `${UI_SITE}/charts`,
  create: `${UI_SITE}/create`,
  agents: `${UI_SITE}/docs/ai`,
  agentsBuild: `${UI_SITE}/docs/ai/agents-build`,
  agentBridge: `${UI_SITE}/docs/ai/agent-bridge`,
  generativeUi: `${UI_SITE}/docs/ai/generative-ui`,
  /** Kirana Primitives' docs, on Kirana UI's site. */
  primitives: `${UI_SITE}/docs/primitives`,
} as const

/** The repository on GitHub, as `owner/name`, and its page. */
export const REPOSITORY = "kirana-style/kirana"
export const GITHUB = `https://github.com/${REPOSITORY}`
/** The package every Kirana project installs: its npm page and downloads stand for the project's. */
export const CORE_PACKAGE = "@kirana-style/core"
export const NPM = `https://www.npmjs.com/package/${CORE_PACKAGE}`
