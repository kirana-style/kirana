import { defineTokens } from "@kirana-style/core"

export const size = defineTokens("size", { read: "2px" }, { variable: true })
export const glow = defineTokens("glow", { soft: "1px" }, { runtime: true })
