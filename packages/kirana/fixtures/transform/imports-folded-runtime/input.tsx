import { css } from "@kirana-style/core"

import { size } from "./tokens"
import { space } from "./barrel"
import { motion } from "./acting"
import { ink } from "./variables"
import { gap } from "./cycleA"

// A build writes a token declared `runtime: true` only when the bundler compiles its module, and a
// TypeScript transform drops an import none of whose bindings is read. `./tokens` declares one,
// `./barrel` loads a module that does, and `./acting`, which acts as it loads, declares one itself:
// each import keeps only its loading. `./variables` declares variable tokens alone and `./cycleA`
// loads `./cycleB`, which loads it back, and neither declares one: those imports stay as they are.
export const box = css({
  width: size.read,
  padding: space.md,
  transitionDuration: motion.fast,
  color: ink.text,
  gap: gap.md,
})
