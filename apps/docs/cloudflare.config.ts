import { defineConfig } from "cf/config"

// The documentation site, kirana.style. Built by `vite build` (the Cloudflare plugin writes the
// Worker and its static assets to `.cloudflare/output`) and deployed with `cf deploy --prebuilt`.
// Until the custom domain is added it is served at https://site.kirana-style.workers.dev.
export default defineConfig({
  worker: {
    name: "site",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
    },
    // The custom domain, once the site should answer at kirana.style (the zone is on this Cloudflare
    // account already). Set `SITES.docs.live` in src/data/links.ts in the same change, so the site's
    // own links (llms.txt, canonical links) follow; the consistency check refuses one without the
    // other. With a domain, the workers.dev address goes off unless `workersDev: true` keeps it.
    // domains: ["kirana.style"],
  },
})
