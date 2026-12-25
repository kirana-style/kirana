# Choose a framework
Source: https://kirana.style/docs/frameworks/overview

Kirana compiles the styles you write next to your components into class names
and one static stylesheet, with no styling runtime left in the page. It works
with every major framework and bundler, and with server-rendered templates
through the command line.



## Framework guides

Guides for each framework, covering the recommended way to install Kirana in it.
Each is complete on its own: install, configure, import the stylesheet, type
`sx`, write a component.

- [React](https://kirana.style/docs/frameworks/react.md): The library for web and native user interfaces, on Vite.
- [Next.js](https://kirana.style/docs/frameworks/nextjs.md): The React framework, with server components, on Turbopack.
- [vinext](https://kirana.style/docs/frameworks/vinext.md): A Next.js app built by Vite: both routers and server components.
- [React Router](https://kirana.style/docs/frameworks/react-router.md): A standards-focused router and framework you can deploy anywhere.
- [TanStack Start](https://kirana.style/docs/frameworks/tanstack-start.md): Full-stack React powered by TanStack Router. This site runs on it.
- [Gatsby](https://kirana.style/docs/frameworks/gatsby.md): Static sites with React and GraphQL, built by webpack.
- [Remix](https://kirana.style/docs/frameworks/remix.md): Remix 3: web standards, server-rendered components and client entries.
- [Waku](https://kirana.style/docs/frameworks/waku.md): The minimal React framework, built on React Server Components.
- [Vike](https://kirana.style/docs/frameworks/vike.md): The framework you assemble: your renderer, your server, on Vite.
- [Docusaurus](https://kirana.style/docs/frameworks/docusaurus.md): Documentation websites with React, built by webpack.
- [Preact](https://kirana.style/docs/frameworks/preact.md): A fast 3 kB alternative to React with the same API.
- [Solid](https://kirana.style/docs/frameworks/solid.md): Simple, performant reactivity for user interfaces.
- [SolidStart](https://kirana.style/docs/frameworks/solid-start.md): Solid's full-stack framework: routes, server rendering and server functions.
- [Vue](https://kirana.style/docs/frameworks/vue.md): The progressive framework, with :sx in single-file components.
- [Nuxt](https://kirana.style/docs/frameworks/nuxt.md): The intuitive Vue framework for universal applications.
- [VitePress](https://kirana.style/docs/frameworks/vitepress.md): The Vite and Vue static site generator for documentation.
- [Svelte](https://kirana.style/docs/frameworks/svelte.md): Cybernetically enhanced web apps, with sx on elements.
- [SvelteKit](https://kirana.style/docs/frameworks/sveltekit.md): The fastest way to build apps of all sizes with Svelte.
- [Astro](https://kirana.style/docs/frameworks/astro.md): The web framework for content-driven sites, sx in .astro files.
- [Qwik](https://kirana.style/docs/frameworks/qwik.md): Instantly interactive apps, rendered on the server and resumed.
- [Angular](https://kirana.style/docs/frameworks/angular.md): The platform for web apps, with an [sx] directive in templates.
- [Ember.js](https://kirana.style/docs/frameworks/ember.md): A framework for ambitious web apps, on Embroider and Vite.
- [Meteor](https://kirana.style/docs/frameworks/meteor.md): The full-stack JavaScript platform for web and mobile apps.
- [No framework](https://kirana.style/docs/frameworks/vanilla.md): Plain TypeScript and web components: handles are class strings.

- [Laravel](https://kirana.style/docs/frameworks/laravel.md): The PHP framework for web artisans: @kirana in Blade.
- [Symfony](https://kirana.style/docs/frameworks/symfony.md): The PHP framework for websites and apps: kirana() in Twig.
- [Ruby on Rails](https://kirana.style/docs/frameworks/rails.md): The full-stack Ruby framework: a kirana helper in ERB views.
- [Phoenix](https://kirana.style/docs/frameworks/phoenix.md): Rich, interactive Elixir apps: kirana/1 in HEEx templates.
- [AdonisJS](https://kirana.style/docs/frameworks/adonisjs.md): The fully featured Node.js framework: kirana() in Edge.

- [Electron](https://kirana.style/docs/frameworks/electron.md): Desktop apps on Chromium and Node.js, the renderer built by electron-vite.
- [Tauri](https://kirana.style/docs/frameworks/tauri.md): Small desktop and mobile apps: a Rust core and the system's webview.
- [Electrobun](https://kirana.style/docs/frameworks/electrobun.md): Desktop apps on Bun, with views its templates build by Vite.
- [Capacitor](https://kirana.style/docs/frameworks/capacitor.md): One web app, run as a native iOS and Android app.

> [!NOTE] Don't see your framework?
> Most frameworks build with Vite: use [the Vite plugin](https://kirana.style/docs/integrations/vite.md).
> Otherwise, pick [your bundler](https://kirana.style/docs/integrations/bundlers.md), or let
> [the Kirana CLI](https://kirana.style/docs/tooling/cli.md#kirana-style-dev) write the stylesheet and a
> [class map](https://kirana.style/docs/frameworks/server-templates.md) for your templates.

## Using Vite

Kirana's Vite plugin compiles styles as Vite loads each module and keeps the
stylesheet live in development. Every Vite-based framework uses it.

### 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/vite
```

### 2. Add the plugin

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({ plugins: [kirana(), react()] })
```

### 3. Import the stylesheet

```ts file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

### 4. Write a component

```tsx file="src/card.tsx"
import { css } from "@kirana-style/core"

const card = css({ padding: "1rem", borderRadius: "0.5rem" })

export const Card = () => <div sx={card} />
```

The [Vite guide](https://kirana.style/docs/integrations/vite.md) has the options, and each framework's
guide its own line in `vite.config.ts`.

## Bundlers

One adapter for each bundler. Every one hands the modules that carry styles to
the same compiler, so the class names and the stylesheet are the same whichever
one builds them.

- [Vite](https://kirana.style/docs/integrations/vite.md): The build tool most frameworks run on, with hot style updates.
- [Rolldown](https://kirana.style/docs/integrations/rolldown.md): The Rust bundler under Vite, on its own.
- [webpack](https://kirana.style/docs/integrations/webpack.md): A pre loader for sx and a plugin that writes the stylesheet.
- [Rspack and Rsbuild](https://kirana.style/docs/integrations/rspack.md): The fast Rust-based web bundler, and its build tool.
- [Parcel](https://kirana.style/docs/integrations/parcel.md): The zero-configuration build tool for the web.
- [Bun](https://kirana.style/docs/integrations/bun.md): Bun's bundler and its dev server, from one plugin.
- [esbuild](https://kirana.style/docs/integrations/esbuild.md): An extremely fast bundler, in watch and serve modes too.
- [PostCSS](https://kirana.style/docs/integrations/postcss.md): The project's stylesheet wherever @kirana; stands.
- [Jest](https://kirana.style/docs/integrations/jest.md): A transformer, so tests see the class names you ship.
- [Storybook](https://kirana.style/docs/integrations/storybook.md): Stories built with your project's Vite config, styled as the app is.

## Kirana CLI

For server-rendered templates (Blade, ERB, HEEx, Twig, Edge) and anything else
without a bundler. You write styles in TypeScript modules; the CLI writes the
stylesheet, and a class map your templates read the class names from.

### 1. Install

```bash
npm install -D kirana-style @kirana-style/core
```

### 2. Name the modules templates use

```ts file="kirana.config.ts"
import { defineConfig } from "@kirana-style/core/config"

export default defineConfig({
  classes: { modules: ["styles"], out: "public/kirana/classes.json" },
})
```

### 3. Write styles

```ts file="styles/app.styles.ts"
import { css } from "@kirana-style/core"

export const card = css({ padding: "1rem", borderRadius: "0.5rem" })
```

### 4. Run it

```bash
npx kirana-style dev styles --out public/kirana/kirana.css
```

`kirana-style dev` watches and rewrites both files; `kirana-style build` writes them once,
minified with `--minify`. Your template helper then turns `card` into its class
names; see [server templates](https://kirana.style/docs/frameworks/server-templates.md).



## Every guide is a test

Every example lives in `packages/kirana/examples/`. On every change, CI packs the
packages, installs each example from the tarballs, builds it, and checks a styled
element's computed style and hover in a browser. It also starts each dev server
and checks that a style edit reaches the page in place, without a reload, where
the framework updates components that way. A row in this table is a test that
passes, not a claim.

| Guide                                             | Runs on                       | `sx` becomes                                    | Tested example                           |
| ------------------------------------------------- | ----------------------------- | ----------------------------------------------- | ---------------------------------------- |
| [React](https://kirana.style/docs/frameworks/react.md)                   | Vite                          | `className` and `style`                         | `vite-react`                             |
| [Next.js](https://kirana.style/docs/frameworks/nextjs.md)                | Turbopack, webpack            | `className` and `style`                         | `next-turbopack`, `next-webpack`         |
| [vinext](https://kirana.style/docs/frameworks/vinext.md)                 | Vite                          | `className` and `style`                         | `vinext`                                 |
| [React Router](https://kirana.style/docs/frameworks/react-router.md)     | Vite                          | `className` and `style`                         | `react-router`                           |
| [TanStack Start](https://kirana.style/docs/frameworks/tanstack-start.md) | Vite                          | `className` and `style`, `class` on Solid       | `tanstack-start`, `tanstack-start-solid` |
| [Remix](https://kirana.style/docs/frameworks/remix.md)                   | node-tsx and the asset server | `className` and `style`                         | `remix`                                  |
| [Waku](https://kirana.style/docs/frameworks/waku.md)                     | Vite                          | `className` and `style`                         | `waku`                                   |
| [Vike](https://kirana.style/docs/frameworks/vike.md)                     | Vite                          | `className` and `style`                         | `vike`                                   |
| [Gatsby](https://kirana.style/docs/frameworks/gatsby.md)                 | webpack                       | `className` and `style`                         | `gatsby`                                 |
| [Docusaurus](https://kirana.style/docs/frameworks/docusaurus.md)         | webpack                       | `className` and `style`                         | `docusaurus`                             |
| [Preact](https://kirana.style/docs/frameworks/preact.md)                 | Vite                          | `class` and `style`                             | `vite-preact`                            |
| [Solid](https://kirana.style/docs/frameworks/solid.md)                   | Vite                          | `class` and `style`                             | `vite-solid`, `vite-solid2`              |
| [SolidStart](https://kirana.style/docs/frameworks/solid-start.md)        | Vite                          | `class` and `style`                             | `solid-start`                            |
| [Vue](https://kirana.style/docs/frameworks/vue.md)                       | Vite                          | `:sx` → `class` and `style`                     | `vite-vue`                               |
| [Nuxt](https://kirana.style/docs/frameworks/nuxt.md)                     | Nuxt (Vite)                   | `:sx` → `class` and `style`                     | `nuxt`                                   |
| [VitePress](https://kirana.style/docs/frameworks/vitepress.md)           | Vite                          | `:sx` → `class` and `style`                     | `vitepress`                              |
| [Svelte](https://kirana.style/docs/frameworks/svelte.md)                 | Vite                          | `sx` → `class` and `style`                      | `vite-svelte`                            |
| [SvelteKit](https://kirana.style/docs/frameworks/sveltekit.md)           | Vite                          | `sx` → `class` and `style`                      | `sveltekit`                              |
| [Astro](https://kirana.style/docs/frameworks/astro.md)                   | Astro (Vite)                  | `sx` → `class` and `style`                      | `astro`, `astro-react`                   |
| [Qwik](https://kirana.style/docs/frameworks/qwik.md)                     | Qwik Router (Vite)            | `class` and `style`                             | `qwik`                                   |
| [Angular](https://kirana.style/docs/frameworks/angular.md)               | Angular CLI, Analog (Vite)    | `[sx]` directive (runtime merge)                | `angular-cli`, `analog-angular`          |
| [Ember.js](https://kirana.style/docs/frameworks/ember.md)                | Embroider (Vite)              | the `sx` helper in templates                    | `ember`                                  |
| [Meteor](https://kirana.style/docs/frameworks/meteor.md)                 | Meteor (Rspack)               | `className` and `style`                         | `meteor`                                 |
| [No framework](https://kirana.style/docs/frameworks/vanilla.md)          | Vite                          | a class string you assign                       | `vite-vanilla`                           |
| [Electron](https://kirana.style/docs/frameworks/electron.md)             | electron-vite                 | `className` and `style`, with React             | `electron`                               |
| [Tauri](https://kirana.style/docs/frameworks/tauri.md)                   | Vite                          | `className` and `style`, with React             | `tauri`                                  |
| [Electrobun](https://kirana.style/docs/frameworks/electrobun.md)         | Vite                          | `className` and `style`, with React             | `electrobun`                             |
| [Capacitor](https://kirana.style/docs/frameworks/capacitor.md)           | Vite                          | `className` and `style`, with React             | `capacitor`                              |
| [Laravel](https://kirana.style/docs/frameworks/laravel.md)               | Kirana CLI, Vite              | `@kirana(…)` in Blade, `className` with Inertia | `laravel`, `laravel-inertia`             |
| [Symfony](https://kirana.style/docs/frameworks/symfony.md)               | Kirana CLI, AssetMapper       | `kirana(…)` in Twig                             | `symfony`                                |
| [Ruby on Rails](https://kirana.style/docs/frameworks/rails.md)           | Kirana CLI, Propshaft         | `kirana` in ERB                                 | `rails`                                  |
| [Phoenix](https://kirana.style/docs/frameworks/phoenix.md)               | Kirana CLI                    | `kirana/1` in HEEx                              | `phoenix`                                |
| [AdonisJS](https://kirana.style/docs/frameworks/adonisjs.md)             | Kirana CLI, Vite              | `kirana(…)` in Edge                             | `adonisjs`                               |

The bundlers have their own examples, listed on [each page](https://kirana.style/docs/integrations/bundlers.md).
