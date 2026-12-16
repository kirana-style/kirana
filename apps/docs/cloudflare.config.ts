import { defineConfig } from "cf/config"

// The documentation site, kirana.style. Built by `vite build` (the Cloudflare plugin writes the
// Worker and its static assets to `.cloudflare/output`) and deployed with `cf deploy --prebuilt`.
// It answers at https://kirana.style.
export default defineConfig({
  worker: {
    name: "site",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
    },
    // The deploy makes the domain's DNS record and its certificate. It is the address in
    // src/data/links.ts, which the consistency check holds it to.
    domains: ["kirana.style"],
    // The workers.dev address stays, for a look at a deploy when the domain is in doubt. Search
    // engines are kept off it (`public/_headers`).
    workersDev: true,
  },
})
