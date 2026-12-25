# TanStack Start
Source: https://kirana.style/docs/frameworks/tanstack-start

This site, and the three applications of our shadcn/ui port, are TanStack
Start apps; this page is the setup they use. Tested on every change by
`examples/tanstack-start`, prerendered and on its dev server, and on Solid by
`examples/tanstack-start-solid`.



## Install and add the plugin

```bash
npm install @kirana-style/core
npm install -D @kirana-style/vite
```

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  // Kirana ahead of the framework plugins, so modules reach them compiled; route
  // splitting re-emits modules under a query, and those are compiled too.
  plugins: [kirana(), tanstackStart(), viteReact()],
})
```

On Solid, the same setup takes `@tanstack/solid-start` and `vite-plugin-solid`,
and `sx` becomes `class`, as in [Solid](https://kirana.style/docs/frameworks/solid.md):

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import { tanstackStart } from "@tanstack/solid-start/plugin/vite"
import { defineConfig } from "vite"
import viteSolid from "vite-plugin-solid"

export default defineConfig({
  plugins: [kirana(), tanstackStart(), viteSolid({ ssr: true })],
})
```

## The root document

Two things belong at the root: the stylesheets, in order, and the colour scheme.

```tsx file="src/routes/__root.tsx"
import kiranaCss from "@kirana-style/core/stylesheet.css?url"
import appCss from "./globals.css?url"

export const Route = createRootRoute({
  head: () => ({
    links: [
      // First: its `@layer` statement fixes the layer order before your CSS
      // opens the reset and base layers.
      { rel: "stylesheet", href: kiranaCss },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" sx={mode.system}>
      <head>
        <HeadContent />
      </head>
      <body sx={styles.body}>{children}</body>
    </html>
  )
}
```

`color-scheme` goes on `<html>`, not `<body>`: the root owns the page canvas and
the scrollbars.

`mode.system` follows the operating system. To let readers choose Light or Dark
and keep the choice across reloads and tabs, see
[remembering the reader's choice](https://kirana.style/docs/tokens/themes-and-modes.md#remembering-the-reader-s-choice).

## Typing `sx`

One reference, anywhere your `tsconfig.json` includes:

```ts
/// <reference types="@kirana-style/core/react" />
```

## Server rendering

There is nothing to do. Styles are in a stylesheet the document links, and class
names are in the markup, so server-rendered HTML is already styled, with no style
collection step, no flash and no double render.

Server components work the same way: the compiler runs at build time, so nothing
of Kirana has to run on the server at request time.

To render on Cloudflare Workers, add Cloudflare's Vite plugin before `kirana()`:
[Cloudflare Workers](https://kirana.style/docs/building/cloudflare-workers.md) has the setup.

## Other setups

Every other framework has its own guide in [supported frameworks](https://kirana.style/docs/frameworks/overview.md),
and React on other bundlers is in [other bundlers](https://kirana.style/docs/integrations/bundlers.md).

## Next

- [Your first component](https://kirana.style/docs/start/first-component.md): a button with a hover state
  and a variant, and the CSS it compiles to.
