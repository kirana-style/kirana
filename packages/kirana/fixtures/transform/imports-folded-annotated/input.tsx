import { css } from "@kirana-style/core"
import { overlay, when } from "./states"
import { madeColor } from "./made"
import { argumentColor } from "./markedArgument"
import { calleeColor } from "./markedCallee"
import { newColor } from "./markedNew"

// Folded away: `./states` goes, and with it the configuration it re-exports from, whose one call is
// marked `/* @__PURE__ */`; so does `./made`, built by a marked `new` and a marked call. The other
// three stay: a marked call's arguments, the call that finds its callee and a marked `new`'s
// arguments each run unmarked code as the module loads.
export const popup = css({
  opacity: { base: 1, ...when(overlay.starting, 0), ...when(overlay.ending, 0) },
  color: madeColor,
  backgroundColor: argumentColor,
  borderColor: calleeColor,
  outlineColor: newColor,
})
