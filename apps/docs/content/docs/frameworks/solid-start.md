---
title: SolidStart
description: Install Kirana in a SolidStart 2 app on Vite, where sx compiles to class for the server render and after hydration alike.
section: frameworks
order: 6.5
keywords: [solid, solidstart, solid start, ssr, vite, nitro, install]
---

# SolidStart

SolidStart 2 builds with Vite, with its configuration in `vite.config.ts`, so
Kirana's Vite plugin is all it needs: `sx` compiles to `class`, on the server
render and after hydration alike. Tested on every change by
`examples/solid-start`, built and on its dev server.

<!-- ::npm-status -->

## The fast way

In the project's root:

```bash
npx kirana-style@latest init
```

It detects the project, shows every change below as a diff, writes them once you
say yes, and prints the install command (`--install` runs it). Then
`npx kirana-style doctor` checks the result.

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/vite" -->

## 2. Add the plugin

Kirana goes before SolidStart's plugin, so routes reach Solid's compiler with
`sx` already a class:

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import { solidStart } from "@solidjs/start/config"
import { nitro } from "nitro/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [kirana(), solidStart(), nitro()],
})
```

## 3. Import the stylesheet

In the root component, which every route renders inside:

```tsx file="src/app.tsx"
import "@kirana-style/core/stylesheet.css"
```

## 4. Type `sx`

```json file="tsconfig.json"
{
  "compilerOptions": { "types": ["@kirana-style/core/solid"] }
}
```

## 5. Write a route

```tsx file="src/routes/index.tsx"
import { css } from "@kirana-style/core"

const title = css({ fontSize: "2rem", fontWeight: 600 })

export default function Home() {
  return <h1 sx={title}>Hello</h1>
}
```

## Styles on `<html>`

SolidStart renders the document in `src/entry-server.tsx`, which only the server
build compiles, and it builds the client first. A style used only there, on
`<html>` or on `<body>`, is compiled after the client's stylesheet is written, so
the page links a stylesheet without it: the element has its class, and no rule
answers it. Import the module the style comes from where the client builds it
too:

```tsx file="src/app.tsx"
import "@kirana-style/core/stylesheet.css"
import "~/lib/kirana/document"
```

`kirana-style ui init` adds this import when it puts the design system's styles
on `<html>`. For a style of your own, a theme on `<body>` say, the build warns
when it is missing this way, and the warning says what to write: beside the
server entry it names the file the style comes from, and it names the module
that imports the stylesheet, where the import goes.

## Next

- [Solid](/docs/frameworks/solid): `sx` in Solid components, and what it
  compiles to.
- [Your first component](/docs/start/first-component).
- [The Vite plugin](/docs/integrations/vite).
