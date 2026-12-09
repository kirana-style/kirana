/**
 * The bloom card with this site's link: the design system keeps the card
 * (`@workspace/docs-ui/bloom/card.tsx`), and a card that leads somewhere here is a `DocsLink`, so
 * a docs address is followed as the router follows it.
 */
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import {
  BloomCard as Card,
  BloomCardInside,
  bloomCard,
} from "@workspace/docs-ui/bloom/card.tsx"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"

export { WAYS } from "@workspace/docs-ui/bloom/card.tsx"

export function BloomCard({
  way,
  href,
  label,
  tall,
  sx,
  children,
}: {
  way: Colourway
  href?: string
  /** A word on the field: what the card is. */
  label?: React.ReactNode
  /** More of the field, for a card with little to say. */
  tall?: boolean
  sx?: Sx
  children: React.ReactNode
}) {
  if (!href)
    return (
      <Card way={way} label={label} tall={tall} sx={sx}>
        {children}
      </Card>
    )
  return (
    <DocsLink href={href} sx={[bloomCard.card, sx]} data-card="">
      <BloomCardInside way={way} label={label} tall={tall}>
        {children}
      </BloomCardInside>
    </DocsLink>
  )
}
