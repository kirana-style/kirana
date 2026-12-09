/**
 * The scene's field (`kit/bloom.ts`), filling the box it is given: no picture is fetched and nothing
 * is drawn on a canvas. `dissolve`, `fade`, `cell` and `priority` are accepted and ignored.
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
