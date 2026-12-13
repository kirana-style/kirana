---
title: Cloudflare Workers
description: Run a Kirana app on Cloudflare Workers with Cloudflare's Vite plugin, in development inside workerd and in production.
section: building
order: 5
keywords:
  [
    cloudflare,
    workers,
    workerd,
    wrangler,
    "@cloudflare/vite-plugin",
    "cloudflare.config.ts",
    tanstack start,
    ssr,
  ]
---

# Cloudflare Workers

Cloudflare's Vite plugin runs an app's server half inside workerd, the runtime
Workers use, during `vite dev` and `vite build` alike, so a Node-only API fails on
your machine rather than after deploying. Kirana's
`examples/tanstack-start-cloudflare` is checked on every change this way: built,
then served from a cold cache with its first request rendered in workerd.

## The plugins, in order

```ts file="vite.config.ts"
import { cloudflare } from "@cloudflare/vite-plugin"
import kirana from "@kirana-style/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    kirana(),
    tanstackStart(),
    viteReact(),
  ],
})
```

Cloudflare's plugin comes first, so it owns the server environment before the
framework configures it. Kirana comes before the framework plugins, as with any
Vite app, so modules reach them compiled.

The Worker's entry is the framework's server entry, in `cloudflare.config.ts`:

```ts file="cloudflare.config.ts"
import { defineConfig } from "cf/config"

export default defineConfig({
  worker: {
    name: "my-app",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
  },
})
```

`defineConfig` comes from Cloudflare's command line, `cf`, installed beside the
plugin. Version 2 of the plugin reads this file and no Wrangler file; a project
that has one converts it with `cf migrate`:

```bash
npm i -D @cloudflare/vite-plugin cf
npx cf migrate # once, beside a wrangler.jsonc
```

## Development and preview

`vite dev` renders each request in workerd. A build writes the Worker and its
static files to `.cloudflare/output`, a preview serves that build in workerd
too, the way Cloudflare will, and `cf deploy` ships it:

```bash
vite build && vite preview
npx cf deploy --prebuilt
```

## Workers and pre-bundling

Vite pre-bundles the Worker's dependencies apart from the browser's. Kirana's Vite
plugin names its runtime for pre-bundling and keeps its presets compiled in every
environment, so nothing needs configuring.

## A stylesheet of your own

A stylesheet you write goes through Vite's CSS minifier, which lowers
`light-dark()` unless `build.cssTarget` is set to Kirana's floor:
[the Vite guide](/docs/integrations/vite#a-stylesheet-of-your-own) has the setting.
