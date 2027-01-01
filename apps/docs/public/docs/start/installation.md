# Installation
Source: https://kirana.style/docs/start/installation

The compiler and its command run on Node.js 22.18 or later, Bun or
Deno.

## Let `kirana-style init` do it

In your project's root, through your package manager's runner. It fetches the
command for this one run, the way `npx shadcn@latest` does, and writes nothing
until you say yes:

```bash
# npm
npx kirana-style@latest init
# pnpm
pnpm dlx kirana-style@latest init
# yarn
yarn dlx kirana-style@latest init
# bun
bunx --bun kirana-style@latest init
# vp
vpx kirana-style@latest init
# deno
deno run -A npm:kirana-style@latest init
```

> [!NOTE] Right after a release
> Yarn and Deno hold back a version for its first 24 hours on npm, a guard against
> supply-chain attacks, and install the one before it meanwhile. To take a new
> release on its first day, pass Deno `--minimum-dependency-age=0`, or set Yarn's
> `npmMinimalAgeGate` lower.

It reads `package.json` and your lockfile, recognises the framework, bundler and
package manager, and shows every change it would make as a diff: the configuration
file, the adapter in your bundler's configuration, the stylesheet and the `sx`
types. Nothing is written until you say yes, and the install command is
printed for you to run (or pass `--install`). Then:

```bash
# npm
npx kirana-style doctor
# pnpm
pnpm exec kirana-style doctor
# yarn
yarn kirana-style doctor
# bun
bunx kirana-style doctor
# vp
vp exec kirana-style doctor
# deno
deno run -A npm:kirana-style doctor
```

checks the engine, the installed versions, the configuration and the wiring, and
says what is missing. Both are described in [the CLI](https://kirana.style/docs/tooling/cli.md#kirana-style-init).

`init` adds `kirana-style` to your dev dependencies, so every later command runs
the version your project pins: `npx kirana-style check`, `npx kirana-style build`
and the rest. [A shorter name](https://kirana.style/docs/tooling/cli.md#a-shorter-name) is one script away.

## Pick your framework

Each guide takes you from an empty project to a styled component, and names the
example that CI builds and checks in a browser on every change.

Frameworks:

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

Server frameworks:

- [Laravel](https://kirana.style/docs/frameworks/laravel.md): The PHP framework for web artisans: @kirana in Blade.
- [Symfony](https://kirana.style/docs/frameworks/symfony.md): The PHP framework for websites and apps: kirana() in Twig.
- [Ruby on Rails](https://kirana.style/docs/frameworks/rails.md): The full-stack Ruby framework: a kirana helper in ERB views.
- [Phoenix](https://kirana.style/docs/frameworks/phoenix.md): Rich, interactive Elixir apps: kirana/1 in HEEx templates.
- [AdonisJS](https://kirana.style/docs/frameworks/adonisjs.md): The fully featured Node.js framework: kirana() in Edge.

Desktop and mobile apps:

- [Electron](https://kirana.style/docs/frameworks/electron.md): Desktop apps on Chromium and Node.js, the renderer built by electron-vite.
- [Tauri](https://kirana.style/docs/frameworks/tauri.md): Small desktop and mobile apps: a Rust core and the system's webview.
- [Electrobun](https://kirana.style/docs/frameworks/electrobun.md): Desktop apps on Bun, with views its templates build by Vite.
- [Capacitor](https://kirana.style/docs/frameworks/capacitor.md): One web app, run as a native iOS and Android app.

Bundlers:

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

The overview of all of them, with what `sx` compiles to in each, is
[supported frameworks](https://kirana.style/docs/frameworks/overview.md).

## Install by hand

The runtime package, the command line and your bundler's adapter (Vite here; your
[guide](#pick-your-framework) names yours):

```bash
npm install @kirana-style/core
npm install -D kirana-style @kirana-style/vite
```



## Machines without a native build

The engine is native code for eight platforms. Anywhere else (a WebContainer, an
unusual CPU), install its WebAssembly build as well; Kirana uses it when no native
engine loads, and it writes exactly the same CSS, about twice as slowly: the
shadcn/ui port's 106 files compile in 63 ms native and 136 ms in WebAssembly, on
one machine ([the measurement](https://github.com/kirana-style/kirana/blob/main/packages/kirana/design-notes/published-libraries.md#what-compiling-in-the-application-costs)):

```bash
npm install -D @kirana-style/compiler-wasm32-wasi --force
```

`KIRANA_FORCE_WASI=1` uses it even where the native engine works.





## Two versions in one process

On Linux with glibc, the engines of 0.4.0 and 0.4.1 cannot load beside another
Kirana engine in the same process: a monorepo whose packages resolve two versions
into one Vite, Vitest or editor process, say. Whichever loads second fails with
`cannot allocate memory in static TLS block`. Engines released after 0.4.1 load side
by side. Until every package is on one of them, give the workspace one version, or
raise glibc's reserve for the run:

```bash
GLIBC_TUNABLES=glibc.rtld.optional_static_tls=4096 npx vite
```



## Yarn Plug'n'Play

Yarn's default linker writes no `node_modules`. A `.pnp.cjs` beside `package.json`
maps every import to the zip archive Yarn keeps the package in, and the compiler
reads that map and those archives itself: the tokens and conditions a package such
as `@kirana-style/preset-scales` exports fold as they do from npm's layout.

Run Kirana's commands and your bundler through Yarn, which loads its runtime into
Node.js: that is how the configuration file and the bundler's adapter find their
packages.

```bash
yarn kirana-style check src
yarn vite build
```

Kirana 0.4.3 and earlier resolve no package under Plug'n'Play: a token imported from
one is reported as `unresolved-import`, and a condition from one as `dynamic-key`.
With those versions, set `nodeLinker: node-modules` in `.yarnrc.yml` and install
again.

## What every setup has

The guides differ in names, not in shape. Whatever the framework, a project needs
the same four things.

### 1. The bundler plugin

Kirana compiles modules, so it runs in the bundler, ahead of the framework's own
plugin. Here it is for React on Vite 8; the [guides](#pick-your-framework) show it
for every other framework and bundler.

```ts file="vite.config.ts"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import kirana from "@kirana-style/vite"

export default defineConfig({
  // Kirana goes before the framework plugins, so they only ever see compiled
  // JavaScript.
  plugins: [kirana(), react()],
})
```

### 2. The configuration file

`kirana.config.ts` sits in the project root. It is optional, since every key has a
default, but this is where layers, targets and diagnostic levels live.

```ts file="kirana.config.ts"
import { defineConfig } from "@kirana-style/core/config"

export default defineConfig({
  // Your own layers, placed below every Kirana rule.
  layers: { before: ["reset", "base"] },
})
```

Every key is listed in the [configuration reference](https://kirana.style/docs/reference/config.md).

### 3. The stylesheet entry

Kirana writes one stylesheet. Import it once, in your entry, before your own
global CSS, and the adapter fills it in:

```tsx file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

A framework that renders the whole document as a component, such as
[TanStack Start](https://kirana.style/docs/frameworks/tanstack-start.md), links it from that component
instead:

```tsx file="root.tsx"
import kiranaCss from "@kirana-style/core/stylesheet.css?url"

// Before your own global stylesheet: its `@layer reset, base, kirana`
// statement fixes the layer order.
<link rel="stylesheet" href={kiranaCss} />
```

Your framework's guide shows which of the two it uses.

In development the adapter serves the live stylesheet and updates it over HMR. In
a production build it replaces the placeholder rule and renames the file to a
content hash.

### 4. The `sx` prop's types

`sx` is not an import: the compiler recognises it on any element in a module it
compiles. TypeScript needs one reference to know about it:

```ts file="src/types.d.ts"
/// <reference types="@kirana-style/core/react" />
```

Put it in a `.d.ts` file that your `tsconfig.json` includes, and every host
element accepts `sx`.

The other frameworks have their own entry, such as `@kirana-style/core/vue`, and
each guide names the one to use. Angular needs none: the `[sx]` directive carries
its type.

## Browsers

The CSS Kirana writes runs in Chrome 123, Safari 17.5, Firefox 120 and later, the first
versions with `light-dark()`: every colour token is one `light-dark()` value, so
light and dark mode need no second stylesheet and no class to toggle. Every
current browser qualifies. To reach older ones, set
[`targets`](https://kirana.style/docs/reference/config.md#targets) below that floor and the compiler
lowers what it can.

## Check it worked

```bash
# no diagnostics, exit code 0
npx kirana-style check src
```

If a module that uses `css()` was never compiled, calling it throws at runtime
with a message that says exactly that: the failure is loud, never a silently
unstyled page.

> [!TIP] Troubleshooting
> **Styles missing in development?** The stylesheet entry must be imported, and
> `kirana()` must come before the framework plugin.
> **`unresolved-import` warnings?** The compiler follows imports to find token
> and style definitions; check the specifier and your `tsconfig.json` paths.
> **A component ignores `sx`?** Components from installed packages do not read it.
> Spread the compiled props instead; see
> [styling other people's components](https://kirana.style/docs/styling/external-components.md).

## Unreleased changes

The published packages are the release. To try a change that is on `main` but not
released yet, use the packages from a checkout.

### From tarballs

A checkout packs every package the way it would be published, as compiled
JavaScript with declarations and the engine as its own per-platform package:

```bash
vp run engine          # the engine for this machine
bun run kirana:pack    # tarballs in packages/kirana/dist-packages
```

Point your project at those tarballs, including the ones it does not name itself,
through your package manager's overrides. With npm or Bun:

```json file="package.json"
{
  "dependencies": {
    "@kirana-style/core": "file:/path/to/dist-packages/kirana-style-core-0.4.13.tgz"
  },
  "devDependencies": {
    "kirana-style": "file:/path/to/dist-packages/kirana-style-0.4.13.tgz",
    "@kirana-style/vite": "file:/path/to/dist-packages/kirana-style-vite-0.4.13.tgz"
  },
  "overrides": {
    "@kirana-style/compiler": "file:/path/to/dist-packages/kirana-style-compiler-0.4.13.tgz",
    "@kirana-style/rolldown": "file:/path/to/dist-packages/kirana-style-rolldown-0.4.13.tgz",
    "@kirana-style/compiler-linux-x64-gnu": "file:/path/to/dist-packages/kirana-style-compiler-linux-x64-gnu-0.4.13.tgz"
  }
}
```

pnpm reads the same map from `overrides` in `pnpm-workspace.yaml`, and Yarn from
`resolutions`. This is what CI does: it installs the tarballs, builds an example and
checks its styles in a browser. Every change runs on Linux with npm, pnpm and Bun;
every release also runs on macOS and Windows, and with Yarn's two linkers. On Alpine,
the stylesheet is checked instead of a page. No package runs an install script,
so there is nothing to allow-list.

> [!NOTE] Yarn needs every platform
> Yarn looks up every platform package to write its lockfile, even the ones it
> will not install. A tarball set packed on one machine has only that
> machine's, so use npm, pnpm or Bun there.

### From a checkout of the repository

Kirana lives in a Bun workspace alongside the apps that use it. In that setup an
app depends on the packages by workspace protocol:

```json file="apps/your-app/package.json"
{
  "dependencies": {
    "@kirana-style/core": "workspace:*"
  },
  "devDependencies": {
    "@kirana-style/vite": "workspace:*"
  }
}
```

To use Kirana from a project outside the repository, link the packages from a
checkout:

```bash
cd kirana/packages/kirana/npm/core && bun link
cd ../vite && bun link
cd /your/project && bun link @kirana-style/core @kirana-style/vite
```

The native engine comes from the checkout's build (`vp run build` there, or
`vp run engine`).
