/**
 * Where a page showed its landscape, it shows the sky: a window on the CSS field of `kit/bloom.ts`,
 * filling the box it is given. No picture is fetched and nothing is drawn on a canvas. The
 * landscape's options (`dissolve`, `fade`, `cell`, `priority`) are still accepted, so the pages
 * that pass them need not change; the field takes none of them.
 */
import { css } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"

import type { SceneId } from "@/brand/scenes"
import { Field } from "@/components/bloom/field"

export type Dissolve = "up" | "down" | "left" | "right" | "hero"

const fill = css({
  position: "absolute",
  inset: 0,
  display: "block",
  pointerEvents: "none",
})

export function ScenePixels({
  scene,
  sx,
}: {
  scene: SceneId
  dissolve?: Dissolve
  fade?: number
  cell?: number
  priority?: boolean
  sx?: Sx
}) {
  return <Field of={scene} sx={[fill, sx]} />
}
