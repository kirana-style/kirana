---
title: Astro
description: Install Kirana in an Astro site, with the integration, styles in the frontmatter, sx on elements, and the stylesheet Astro links or inlines.
section: frameworks
order: 11
keywords: [astro, integration, frontmatter, islands, class, install]
---

# Astro

Declare styles in the frontmatter and apply them with `sx`. Kirana compiles the
component as it is read, before Astro does. Tested by `examples/astro`, and with
React islands by `examples/astro-react`.

<!-- ::npm-status -->

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/astro" -->

## 2. Add the integration

```js file="astro.config.mjs"
import kirana from "@kirana-style/astro"
import { defineConfig } from "astro/config"

export default defineConfig({ integrations: [kirana()] })
```

Use the integration rather than `@kirana-style/vite` directly: Astro inlines small
stylesheets into its pages and links larger ones by names it records early, and
the integration is what renames the finished stylesheet by its content after Astro
has written every page.

## 3. Import the stylesheet

In your layout's frontmatter:

```astro file="src/layouts/Base.astro"
---
import "@kirana-style/core/stylesheet.css"
---
```

## 4. Type `sx`

For `astro check`:

```ts file="src/env.d.ts"
/// <reference types="@kirana-style/core/astro" />
```

## 5. Write a component

```astro file="src/components/Card.astro"
---
import { css } from "@kirana-style/core"

const { wide } = Astro.props
const card = css({ padding: "1rem", borderRadius: "0.5rem" })
const full = css({ width: "100%" })
---

<div class="card" sx={[card, wide && full]}>
  <slot />
</div>
```

What `sx` produces merges, in this order:

1. the element's own styles, from `sx`;
2. the classes and styles it is given, in the order they are written: its own
   `class` and `style` attributes, and those of a spread written before it
   (`{...Astro.props}`), whose other attributes stay where it stands.

A later one wins. A spread after the `sx` is left alone.

A component that takes `sx` gets the caller's as its `class` prop. Pass it to the
root beside its own `sx`, and the caller's class merges last, so its styles win,
property by property:

```astro file="src/components/Button.astro"
---
import { css } from "@kirana-style/core"

const { class: className, ...rest } = Astro.props
const button = css({ height: "2rem", backgroundColor: "black" })
---

<button {...rest} class={className} sx={button}>
  <slot />
</button>
```

<!-- consistency: subset -->

Islands written in React, Preact, Solid, Vue or Svelte go through the same integration and
follow their own guides for `sx`. Put `kirana()` before the framework's integration,
so an island reaches it compiled:

```js file="astro.config.mjs"
import react from "@astrojs/react"
import kirana from "@kirana-style/astro"
import { defineConfig } from "astro/config"

export default defineConfig({ integrations: [kirana(), react()] })
```

React islands are tested by `examples/astro-react`, rendered on the server and
hydrated with `client:load`. `kirana-style ui init` sets up the layout that
renders the page: the design system's styles and attributes on its root element,
imported in its frontmatter.

## How it compiles

The frontmatter compiles like any module, and each `sx` becomes a spread of a call
to Kirana's small runtime, evaluated when the page renders, which is at build time
for a static page. Keep `css()` calls in the frontmatter: one written inside the markup
is not compiled, and says so when it runs. `props()` and `cx()` imported in the
frontmatter can be called in the markup: the build defines them there from the
same runtime.

## Next

- [Your first component](/docs/start/first-component): a button with a hover state
  and a variant, and the CSS it compiles to.
