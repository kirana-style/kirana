import { defineConfig } from "cf/config"

export default defineConfig({
  worker: {
    name: "kirana-example-tanstack-start-cloudflare",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
  },
})
