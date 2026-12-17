/**
 * Writes the RSS feeds of the releases and the blog (`FEEDS` in `src/data/links.ts`) into the site's
 * static files, after a build. Not generated into `public/` and committed: the release pull request
 * changes `CHANGELOG.md` with nobody there to generate them again.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { parseChangelog } from "@workspace/docs-core/changelog.ts"
import { escape, releaseHtml, writeFeeds } from "@workspace/docs-core/feed.ts"

import { FEEDS, SITE_URL } from "../src/data/links.ts"
import { POSTS } from "../src/generated/content.gen.ts"

const assets = join(
  import.meta.dirname,
  "../.cloudflare/output/v1/workers/default/assets"
)
const releases = parseChangelog(
  readFileSync(join(import.meta.dirname, "../../../CHANGELOG.md"), "utf8")
)
writeFeeds(assets, [
  {
    ...FEEDS.releases,
    description:
      "Every published version of Kirana and what changed in it, from the repository's changelog.",
    page: `${SITE_URL}/changelog`,
    entries: releases.map((release) => ({
      title: `Kirana ${release.version}`,
      url: `${SITE_URL}/changelog#v${release.version}`,
      date: release.date,
      html: releaseHtml(release),
    })),
  },
  {
    ...FEEDS.blog,
    description:
      "Notes from building Kirana: the design, the measurements, and what we got wrong.",
    page: `${SITE_URL}/blog`,
    entries: POSTS.map((post) => ({
      title: post.title,
      url: `${SITE_URL}${post.href}`,
      date: post.date,
      html: `<p>${escape(post.summary)}</p>`,
      categories: post.tags,
    })),
  },
])
console.log(`feeds: ${releases.length} releases, ${POSTS.length} posts`)
