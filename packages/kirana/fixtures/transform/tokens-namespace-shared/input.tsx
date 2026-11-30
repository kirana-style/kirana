import { css } from "@kirana-style/core"
import { color, radius } from "./tokens"
import { space } from "./scales"
import { color as preset } from "./preset/index"
// The preset's `radius` is never imported: only `color` is read from both packages.
export const box = css({ borderRadius: radius.lg, padding: space[4], color: color.ink, backgroundColor: preset.paper })
