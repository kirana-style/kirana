

import "./tokens"
import "./barrel"
import "./acting"
import { ink } from "./variables"
import { gap } from "./cycleA"

// A build writes a token declared `runtime: true` only when the bundler compiles its module, and a
// TypeScript transform drops an import none of whose bindings is read. `./tokens` declares one,
// `./barrel` loads a module that does, and `./acting`, which acts as it loads, declares one itself:
// each import keeps only its loading. `./variables` declares variable tokens alone and `./cycleA`
// loads `./cycleB`, which loads it back, and neither declares one: those imports stay as they are.
export const box = "kaJ_vUOA k0_KmPM kao_tgH1 k50_Q8t9 kJ_MMOE"
