/**
 * A field where a picture would be: several colours run into each other, drawn in CSS
 * (`kit/bloom.ts`), so no image is fetched. A name picks one of the colourways, so a page or a
 * card keeps the same field every time it is drawn.
 */
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { field, wayOf } from "@workspace/docs-ui/kit/bloom.ts"
import type { Colourway } from "@workspace/docs-ui/kit/bloom.ts"

/** The colourway a name stands for: the kit's own, so the docs and the site agree. */
export const wayFor = wayOf

export function Field({
  of,
  time,
  sx,
  style,
}: {
  /** What the field belongs to (a page's scene, a card): it picks the colourway. */
  of?: string
  time?: Colourway
  sx?: Sx
  /** A measure only known when it is drawn: a bar's length. */
  style?: React.CSSProperties
}) {
  const chosen = time ? field[time] : wayOf(of ?? "")
  return <span aria-hidden="true" sx={[field.base, chosen, sx]} style={style} />
}
