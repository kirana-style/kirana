/**
 * What a page says of itself in its `<head>`: its title and description, the one address it is known
 * by, and the card a link to it shows where it is shared. Every page gives these: the build reads
 * each one's canonical link for the sitemap and fails on a page without its own. What all pages share
 * is the root's (`shareMeta`).
 */
import { SITE_URL } from "@/data/links"
import { SHARE_CARDS } from "@/data/share-cards"
import type { ShareCard } from "@/data/share-cards"

/** What every page's card has in common. */
export const shareMeta = [
  { property: "og:site_name", content: "Kirana" },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  { name: "twitter:card", content: "summary_large_image" },
]

type PageHead = {
  title: string
  description: string
  /** The page's own path, with no query: what it is known by whatever it was opened with. */
  path: string
}

function head(
  { title, description, path }: PageHead,
  type: "website" | "article",
  image: { path: string; alt: string }
) {
  const url = `${SITE_URL}${path}`
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:type", content: type },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:image", content: `${SITE_URL}${image.path}` },
      { property: "og:image:alt", content: image.alt },
    ],
    links: [{ rel: "canonical", href: url }],
  }
}

export function pageHead({ card, ...page }: PageHead & { card: ShareCard }) {
  const { words, more } = SHARE_CARDS[card]
  return head(page, "website", {
    path: `/share/${card}.jpg`,
    alt: `${words} ${more}`,
  })
}

/** A blog post's: its own card, with its title on it. */
export function postHead(post: {
  title: string
  summary: string
  href: string
  date: string
}) {
  const { meta, links } = head(
    {
      title: `${post.title} · Kirana`,
      description: post.summary,
      path: post.href,
    },
    "article",
    { path: `/share${post.href}.jpg`, alt: post.title }
  )
  return {
    meta: [...meta, { property: "article:published_time", content: post.date }],
    links,
  }
}
