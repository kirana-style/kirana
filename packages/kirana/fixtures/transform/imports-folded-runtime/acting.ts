import { defineTokens } from "@kirana-style/core"

console.log("loaded")
export const motion = defineTokens("motion", { fast: "150ms" }, { runtime: true })
