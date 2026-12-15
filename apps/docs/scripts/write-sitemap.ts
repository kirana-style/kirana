/**
 * Writes `/sitemap.xml` into the site's static files, the last step of `bun run build`; a page
 * without its own canonical link fails it (`packages/docs-core/src/sitemap.ts`).
 */
import { join } from "node:path"

import { writeSitemap } from "@workspace/docs-core/sitemap.ts"

import { SITE_URL } from "../src/data/links.ts"

const assets = join(
  import.meta.dirname,
  "../.cloudflare/output/v1/workers/default/assets"
)
console.log(`sitemap: ${writeSitemap(assets, SITE_URL)} pages`)
