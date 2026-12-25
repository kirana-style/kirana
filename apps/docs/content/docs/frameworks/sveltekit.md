---
title: SvelteKit
description: Install Kirana in a SvelteKit app, with the Vite plugin before sveltekit(), the stylesheet in the root layout, and sx in server-rendered components.
section: frameworks
order: 10
keywords: [sveltekit, svelte, ssr, prerender, adapter, install]
---

# SvelteKit

SvelteKit compiles Svelte components with Vite, so Kirana works as it does in
[Svelte](/docs/frameworks/svelte): styles in `<script>`, `sx` on elements. Pages
rendered on the server, or prerendered, are styled from the first byte. Tested by
`examples/sveltekit`, built with the static adapter and run on the dev server.

<!-- ::npm-status -->

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/vite" -->

## 2. Add the plugin

Before SvelteKit's, so every component reaches Svelte compiled:

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import { sveltekit } from "@sveltejs/kit/vite"
import { defineConfig } from "vite"

export default defineConfig({ plugins: [kirana(), sveltekit()] })
```

SvelteKit 3 reads its options there too, such as `sveltekit({ adapter: adapter() })`,
and no longer reads `svelte.config.js`.

## 3. Import the stylesheet

In the root layout:

```svelte file="src/routes/+layout.svelte"
<script lang="ts">
  import "@kirana-style/core/stylesheet.css"

  let { children } = $props()
</script>

{@render children()}
```

## 4. Type `sx`

```ts file="src/app.d.ts"
/// <reference types="@kirana-style/core/svelte" />
```

## 5. Write a component

```svelte file="src/lib/Card.svelte"
<script lang="ts">
  import { css } from "@kirana-style/core"

  let { wide, children } = $props()

  const card = css({ padding: "1rem", borderRadius: "0.5rem" })
  const full = css({ width: "100%" })
</script>

<div class="card" sx={[card, wide && full]}>
  {@render children?.()}
</div>
```

In `vite dev`, editing a style updates the page in place, without a reload.

## The document

`src/app.html` is static, and Svelte has no element for `<html>`, so its classes
come from a server hook, which rewrites every page SvelteKit renders,
prerendered ones included:

```ts file="src/hooks.server.ts"
import { props } from "@kirana-style/core"
import type { Handle } from "@sveltejs/kit/hooks"

import { htmlStyles } from "@/lib/kirana/document"

export const handle: Handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace(
        "<html",
        `<html class="${props(htmlStyles).className ?? ""}"`
      ),
  })
```

`kirana-style ui init` writes this hook where the project has none. A hook the
project has is added to: its own `handle` stays as it is written, under a local
name, and runs after the one that sets the classes, through SvelteKit's
`sequence()`:

```ts file="src/hooks.server.ts"
import type { Handle } from "@sveltejs/kit/hooks"
import { sequence } from "@sveltejs/kit/hooks"
import { props } from "@kirana-style/core"
import { htmlStyles } from "@/lib/kirana/document"

const appHandle: Handle = ({ event, resolve }) => resolve(event)

const documentHandle: Handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace(
        "<html",
        `<html class="${props(htmlStyles).className ?? ""}"`
      ),
  })

export const handle = sequence(documentHandle, appHandle)
```

`init` moves a `handle` that is declared and exported in one statement, as a
constant or a function. A hook with no `handle` gets the one at the top of this
section.

A `handle` exported another way, in a list, from another module or with `let`,
is left as it is: `init` then says what to add by hand.

A design system's attributes go on `<html>` in `src/app.html`, and its reset and
fonts are imported in the root layout's `<script>`, after Kirana's stylesheet.

## Next

- [Your first component](/docs/start/first-component): a button with a hover state
  and a variant, and the CSS it compiles to.
- [Svelte](/docs/frameworks/svelte): how `sx` compiles, and what to keep in the
  script.
- [Styles](/docs/styling/styles) and [conditions](/docs/styling/conditions).
