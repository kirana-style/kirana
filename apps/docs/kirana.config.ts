import { defineConfig } from "@kirana-style/core/config"
import { installConfig } from "../../packages/ui/src/lib/kirana/kirana.ts"

export default defineConfig({
  ...installConfig,
  ui: {
    workspace: "../../packages/ui",
  },
})
