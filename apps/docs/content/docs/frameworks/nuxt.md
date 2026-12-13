---
title: Nuxt
description: Install Kirana in a Nuxt app, with the Vite plugin in nuxt.config, the stylesheet in css, and :sx in components rendered on the server.
section: frameworks
order: 8
keywords: [nuxt, vue, ssr, nuxt.config, generate, install]
---

# Nuxt

Nuxt compiles Vue components with Vite, so Kirana works as it does in
[Vue](/docs/frameworks/vue): styles in `<script setup>`, `:sx` in the template.
Pages rendered on the server and hydrated in the browser are styled from the first
byte. Tested by `examples/nuxt`, built as a static site and run on the dev
server.

<!-- ::npm-status -->

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/vite" -->

## 2. Configure Nuxt

Add the plugin to Nuxt's Vite configuration, and the stylesheet to its global CSS:

```ts file="nuxt.config.ts"
import kirana from "@kirana-style/vite"

export default defineNuxtConfig({
  css: ["@kirana-style/core/stylesheet.css"],
  vite: { plugins: [kirana()] },
})
```

## 3. Type `:sx`

```ts file="app/kirana.d.ts"
/// <reference types="@kirana-style/core/vue" />
```

## 4. Write a component

```vue file="app/components/Card.vue"
<script setup lang="ts">
import { css } from "@kirana-style/core"

defineProps<{ wide: boolean }>()

const card = css({ padding: "1rem", borderRadius: "0.5rem" })
const full = css({ width: "100%" })
</script>

<template>
  <div class="card" :sx="[card, wide && full]"><slot /></div>
</template>
```

In `nuxt dev`, editing a style updates the page in place, without a reload.

## The document

Nuxt writes `<html>` itself, from the `<Html>` a page, a layout or `app.vue`
renders. It takes `:sx` like any element, so a design system's styles and
attributes go there:

```vue file="app/app.vue"
<script setup lang="ts">
import { htmlStyles } from "@/lib/kirana/document"
</script>

<template>
  <Html data-pointer :sx="htmlStyles" />
  <NuxtPage />
</template>
```

`kirana-style ui init` writes this:

- on the component that renders `<Html>`;
- where none does, on a `<Html />` it adds first in `app.vue`'s template, beside
  the page, since `<Html>` renders nothing;
- the reset and the fonts in `nuxt.config.ts`'s `css`, after Kirana's stylesheet.
  In a workspace whose shared package holds the reset, the entry names it from the
  app's root (`~~/../../packages/ui/src/components/reset.css`): Nuxt resolves its
  `css` itself, without the package's alias, and a relative entry does not reach.

## In a workspace

With the components in a package of the workspace
(`kirana-style ui init --workspace packages/ui`), the app imports them by the
package's name. `init` maps that name in `nuxt.config.ts`:

```ts file="apps/web/nuxt.config.ts"
import { fileURLToPath } from "node:url"

export default defineNuxtConfig({
  alias: {
    "@workspace/ui": fileURLToPath(
      new URL("../../packages/ui/src", import.meta.url)
    ),
  },
})
```

Nuxt writes every alias into the tsconfigs it generates in `.nuxt`, and gives it
to Vite. An entry written into those tsconfigs themselves would be gone the next
time Nuxt prepares the project, so `init` never edits a file there. An alias of
the package's name already in the configuration is left as it is.

The alias imports `node:url`, whose types are Node's: `nuxt typecheck` checks the
configuration with none loaded, and neither Nuxt nor its starter installs them.
Where neither the app nor the workspace's root lists `@types/node`, `init`
installs it in the app for development, with Kirana's packages; where it cannot
edit the configuration, the step it prints by hand names it too.

## Next

- [Your first component](/docs/start/first-component): a button with a hover state
  and a variant, and the CSS it compiles to.
- [Vue](/docs/frameworks/vue): how `:sx` compiles, and what to keep in the script.
- [Styles](/docs/styling/styles) and [conditions](/docs/styling/conditions).
