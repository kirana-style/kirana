# 11 — Integrations

**Owns:** the Driver and host-adapter contract, the configuration file, the stylesheet entry, the bundler
and framework matrices, SSR and server components, runtimes, package managers and native distribution,
monorepos and published libraries, and HMR.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-028, D-029, D-037, D-050, D-051, D-052),
[10-compiler-architecture](./10-compiler-architecture.md).

## Layering

```mermaid
flowchart TB
    subgraph Hosts["Host adapters (thin)"]
        V["@kirana-style/vite"]
        RD["@kirana-style/rolldown"]
        RS["@kirana-style/rspack"]
        WP["@kirana-style/webpack"]
        EB["@kirana-style/esbuild"]
        BN["@kirana-style/bun"]
        CLI["kirana CLI"]
    end
    subgraph Driver["@kirana-style/compiler — Driver (JS)"]
        CFG["load + validate config<br/>resolve presets"]
        ORCH["transform · update · stylesheet<br/>affected modules · diagnostics"]
    end
    subgraph Engine["Engine (Rust)"]
        NAPI["kirana_napi"]
        WASI["kirana_wasm (WASI fallback)"]
        PROJ["kirana_project"]
    end
    V & RD & RS & WP & EB & BN --> ORCH
    CLI --> PROJ
    CFG --> ORCH
    ORCH --> NAPI --> PROJ
    ORCH -. "native addon unavailable" .-> WASI --> PROJ
```

**KRN-INT-001** — The Driver MUST own configuration loading, preset resolution, the compiler session,
change batching and affected-module tracking. A host adapter MUST only:

1. select which module ids reach the Driver (the prefilter still runs in the engine);
2. forward `transform(id, code)` results (code, source map, dependencies) to the host, asking for no
   source map where the host writes none: a Vite environment without `build.sourcemap` (Vite's default,
   a dev server always has maps), a webpack compilation whose loader context says `sourceMap: false`,
   and hosts that take code alone (esbuild, Bun, Jest, Parcel, Remix, PostCSS, the linter, the Angular
   mirror). A map copies the whole module and is about a tenth of a compile;
3. serve the stylesheet entry (below) in development and emit it in production;
4. register reported dependencies and file changes with the host's watcher, when the host watches (a dev
   server, a watch build): a one-off build registers none;
5. map host lifecycle hooks (build start/end, HMR) to Driver calls, handing the Driver every file that
   changed or was deleted before a module that read it compiles again. A host that names them does so
   (Vite's `hotUpdate`, Rolldown's `watchChange`, webpack's and Rspack's `modifiedFiles` and
   `removedFiles` at `watchRun`); where none does (esbuild, Bun, Parcel, Turbopack's loader), the adapter
   compares the modification time of each file a module's last transform read before compiling it
   again, and esbuild's every one at `onStart`, as the PostCSS plugin compares the project's sources.

An adapter MUST NOT interpret styles, decide rewrites, or merge classes (D-028).

## Configuration

`kirana.config.ts` (or `.mts`, `.js`, `.mjs`, `.json`) at the project root. A host root with none, inside
a package whose root has one (Vite's `root` set to a folder of the package), reads the package root's,
which becomes the project root (D-097). The Driver loads it — a
TypeScript config is imported natively (Node.js type stripping, Bun, Deno) once per session, and again
when it changes (below), — and hands
the engine resolved data (KRN-CMP-013). Options passed to a host adapter override the file key by key.
A `.ts` configuration, and each `.ts` file it imports, loads as an ES module when it holds `import` or
`export` statements, even in a package whose `"type"` is `"commonjs"` (which `npm init` writes), where
Node.js alone would read it as CommonJS and fail.

A host session opens its Driver again when the configuration file it read was edited or deleted (its
modification time), and after an opening that failed, so fixing a broken file recovers a running session.
Every watching host watches the file. Vite restarts its dev server; Rolldown's watch mode, webpack and
Rspack in watch mode, esbuild at `onStart`, the PostCSS plugin, Parcel's transformer and Turbopack's
loader open a new Driver at their next build or transform, and compile every module again. Bun's dev
server keeps its session, so it needs a restart, and so does every host but Vite after a configuration is
created where there was none. The file is imported under a URL carrying its modification time, since Node.js keeps a module,
and a module's error, by URL; a module it imports is not followed.

```ts
import { defineConfig } from "@kirana-style/core/config"
import scales from "@kirana-style/preset-scales"

export default defineConfig({
  presets: [scales()],
  layers: { before: ["reset", "base"] }, // user layers placed before `kirana`
  targets: { chrome: 123, safari: "17.5", firefox: 120 }, // default shown (13)
  jsx: "react", // "react" | "preact" | "solid": which attribute sx compiles to
  dynamic: { branchBudget: 16 }, // (09)
  names: { prefix: "k" }, // 1–4 lowercase letters (10)
  libraries: ["@acme/design-system"], // published Kirana libraries the app compiles
  diagnostics: { "relation-unused": "off" }, // warnings and infos only
  conditions: { exclusive: [["[data-starting-style]", "[data-ending-style]"]] }, // (08)
  extraProperties: ["box-shadow-offset"], // properties the data does not know yet (D-135)
})
```

| Key           | Default                                                  | Notes                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `presets`     | `[]`                                                     | Composition rules in [07](./07-tokens-themes-presets.md#presets).                                                                                                                                                                                                                                                                                      |
| `layers`      | `{ before: [], after: [] }`                              | Layer plan in [08](./08-conditions-and-cascade.md#layer-plan).                                                                                                                                                                                                                                                                                         |
| `targets`     | floor from D-026                                         | Output rules in [13](./13-output-and-performance.md).                                                                                                                                                                                                                                                                                                  |
| `jsx`         | detected from `tsconfig` `jsxImportSource`, else `react` | Controls `className` versus `class`.                                                                                                                                                                                                                                                                                                                   |
| `dynamic`     | `{ branchBudget: 16 }`                                   | [09](./09-dynamic-styles.md#finite-dynamic).                                                                                                                                                                                                                                                                                                           |
| `names`       | `{ prefix: "k" }`                                        | A different prefix lets two independently built Kirana apps share one page. Names never differ between development and production (D-037).                                                                                                                                                                                                             |
| `libraries`   | `[]`                                                     | See [published libraries](#monorepos-and-published-libraries).                                                                                                                                                                                                                                                                                         |
| `ui`          | none                                                     | The component registry's settings, read by `kirana-style ui` (`@kirana-style/registry`), never by the engine; the Driver leaves it out of what it passes (KRN-DX-020, D-103).                                                                                                                                                                          |
| `diagnostics` | all at catalogue severity                                | Only warnings and infos may be re-levelled; errors cannot be disabled because they mean output would be wrong.                                                                                                                                                                                                                                         |
| `conditions`  | `{ exclusive: [] }`                                      | Groups of single attribute or pseudo-class conditions a library never sets together; `ambiguous-precedence` treats them as exclusive (08). A design system exports its groups for apps to spread into their configuration. `exclusiveAcross` takes one vocabulary per library, `ownAttributes` the attributes the project's own components write (08). |
| `classes`     | none                                                     | The class map for server templates (D-069): `{ modules, out }`; `kirana-style build` and `kirana-style dev` write every exported handle's class string to `out`.                                                                                                                                                                                       |
| `externals`   | `[]`                                                     | Specifier prefixes a bundler provides (`@ember/`, `meteor/`): imports from them are runtime values without `unresolved-import` (D-072).                                                                                                                                                                                                                |

`extraProperties` (default `[]`) lists CSS properties the property table (`mdn-data`, and what a
browser has released before it, D-137) does not know,
in kebab case (D-135). A listed property MUST be known wherever a property name is checked: a style key
(camel or kebab case), a `@supports` condition, and the `kirana-style migrate` codemods. It is a longhand that no shorthand covers,
its value is checked structurally but not against a grammar, and its class names hash its name, as a
vendor-prefixed property's do. A name that is not a kebab-case property name, a custom or
vendor-prefixed property, a duplicate, or a property the table knows MUST be `invalid-config`, so the
list shrinks as the data catches up. An `unknown-property` on a name near no known property names
the setting in its help (KRN-CMP-014). The public types take a listed property through the
`ExtraProperties` interface, which the project augments with its values.

Invalid configuration is the `invalid-config` diagnostic with the offending key path.

## Stylesheet entry

An application imports the stylesheet once, at its entry:

```ts
import "@kirana-style/core/stylesheet.css"
```

`@kirana-style/core` ships the file for real, holding one placeholder rule, so the specifier resolves in every
pipeline — as a side-effect import, a `?url` import for a `<link>`, or without an adapter. Host adapters
serve its content: in development the live stylesheet, updated through CSS HMR; in production the
placeholder rule, which the adapter replaces with the finished stylesheet once every module has compiled,
renaming the asset by its content hash and patching every chunk and asset that names it (including
`index.html` and server chunks). A chunk that holds the entry's module takes the stylesheet's hash
into its own (D-140), so a chunk whose only change is the stylesheet's name is renamed with it, and
no name a build gives by content holds two contents. The CLI writes the stylesheet to a chosen path (`kirana-style build --out`).
Development and production share layer order and precedence (D-037, KRN-OUT-007 in
[13](./13-output-and-performance.md)).

**Stylesheet source map** (KRN-OUT-012 in [13](./13-output-and-performance.md)). Each rule points at
the property key that wrote it. An adapter writes the map under its host's own source map setting and
records where keys are written only then; without the setting the stylesheet is byte-identical to one
built before maps existed.

| Host                        | Setting                                                                 | Where the map goes                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kirana-style build`, `dev` | `--source-map`                                                          | `<out>.map` beside the stylesheet, named in a `sourceMappingURL` comment at its end.                                                                                                                                                                                                                                                                                    |
| Vite dev server             | `dev.sourcemap.css`                                                     | The live stylesheet's `load` result; Vite inlines it in the `<style>` it injects and in the text a CSS update fetches.                                                                                                                                                                                                                                                  |
| Vite build                  | `build.sourcemap`                                                       | Vite writes no map of its own CSS, so the plugin emits `<asset>.css.map` as Rolldown writes a chunk's: linked (`true`), unlinked (`"hidden"`), or inline (`"inline"`). Other CSS bundled into the asset stays unmapped. Astro renames the map with the stylesheet.                                                                                                      |
| Rolldown                    | `output.sourcemap`                                                      | The same, beside the emitted `kirana.css`. The output options are read before the build, so keys are recorded from the first module.                                                                                                                                                                                                                                    |
| webpack, Rspack             | `devtool` naming `source-map`, or `SourceMapDevToolPlugin` in `plugins` | The asset becomes a source that carries the stylesheet's map where it stands and the asset's own around it; `devtool` writes it as any CSS asset's, its sources named `webpack://…`. Under webpack the stylesheet is filled after the CSS minimizer, whose map keeps one place per top-level rule. While watching, the loader answers the live stylesheet with its map. |
| esbuild                     | `sourcemap`                                                             | Spliced into the map esbuild wrote for the CSS file (beside it, inline, or both). A rebuild loads the live stylesheet with its map inline, which esbuild reads as the input's map.                                                                                                                                                                                      |
| Bun                         | `sourcemap`                                                             | Bun writes no map for CSS, so `<file>.css.map` is written as Bun writes a script's: linked (`true`, `"linked"`), unlinked (`"external"`), or inline.                                                                                                                                                                                                                    |
| PostCSS                     | the `map` option                                                        | The stylesheet is parsed as `@kirana-style/core/stylesheet.css` with its map as that input's, which PostCSS applies to the map it writes. A host that runs PostCSS sets `map` when it wants a map (postcss-loader does under `devtool`).                                                                                                                                |

Bun's dev server, Remix's `stylesheet()` middleware and the Angular builders serve the stylesheet
without a map: Remix has no source map setting for it, and Bun's dev server and the Angular mirror read
the stylesheet from a file of their own, which carries none yet.

**Modules re-emitted under a query.** A host may serve a variant of a module under a query string —
TanStack Start's route splitting serves `route.tsx?tsr-split=component`, and bundlers use `?worker` and
similar. The adapter MUST compile those variants: it matches the extension before the query and strips
the query for the module's identity, excluding only the asset queries `?raw`, `?url` and `?inline`. A
filter anchored on the extension alone hands the browser the uncompiled source of that chunk, where
`css()` then throws at runtime.

## Bundlers and build tools

**KRN-INT-002** — Vite and Rolldown MUST be supported first (P0), including Vite's dev server, HMR, SSR
builds and library mode. One plugin serves every environment of a build, and a stylesheet holds what
had compiled when its environment wrote it. When a later environment of a one-off build ends needing
styles that a stylesheet written before it lacks, as SolidStart's server build does after the
client's, the plugin MUST warn, naming the modules that compiled styles after it was written, each
with the files it read them from that the stylesheet's own build neither compiled nor read (three
named, the rest counted), and the modules that import the stylesheet in that build, where the reader
adds the import.

**KRN-INT-003** — Other hosts follow this matrix:

| Host                                            | Priority | Mechanism                                                                                                   | Status                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vite 8                                          | P0       | `@kirana-style/vite`: the Rolldown plugin plus the dev server (live stylesheet, CSS HMR)                    | Built. Covers Vitest, Astro, SvelteKit (`examples/sveltekit`), Nuxt (`examples/nuxt`), React Router on Vite, and, each with an example, TanStack Start (on React, and on Solid: `examples/tanstack-start-solid`), SolidStart, Vike, Waku (under `vite.plugins`), vinext (`examples/vinext`, App Router and Pages Router), VitePress 2 (with `cssLayer` for its theme) and Storybook's Vite builders. |
| Rolldown                                        | P0       | `@kirana-style/rolldown`; emits the stylesheet as an asset (`kirana.css`)                                   | Built (`examples/rolldown-react`).                                                                                                                                                                                                                                                                                                                                                                   |
| Rspack / Rsbuild                                | P1       | `@kirana-style/rspack`: the webpack plugin, which Rspack runs unchanged; `pluginKirana`                     | Built (`examples/rsbuild-react`). Covers TanStack Start on Rsbuild.                                                                                                                                                                                                                                                                                                                                  |
| webpack 5                                       | P1       | `@kirana-style/webpack`: `pre` loader + plugin filling the CSS asset                                        | Built (`examples/webpack-react`); Next.js with webpack through `withKirana` from `@kirana-style/webpack/next` (`examples/next-webpack`).                                                                                                                                                                                                                                                             |
| Bun bundler                                     | P1       | `@kirana-style/bun`: `onLoad` + `onEnd` rewriting the emitted CSS                                           | Built (`examples/bun-react`).                                                                                                                                                                                                                                                                                                                                                                        |
| esbuild                                         | P2       | `@kirana-style/esbuild`: `onLoad` + `onEnd` filling the bundled CSS                                         | Built (`examples/esbuild-react`); watch and serve reload the stylesheet from a live file.                                                                                                                                                                                                                                                                                                            |
| Next.js with Turbopack                          | P1       | `@kirana-style/next`: a loader in `turbopack.rules`; `@kirana-style/postcss` fills `@kirana;` (KRN-INT-010) | Built (`examples/next-turbopack`); the same `withKirana` configures `next build --webpack` too.                                                                                                                                                                                                                                                                                                      |
| Angular CLI                                     | P2       | `@kirana-style/angular:application`, `:dev-server`: Angular's builders given a compiled mirror (D-068)      | Built (`examples/angular-cli`, installed with `ui init` and `ui add` too); Analog runs on the Vite adapter (`examples/analog-angular`).                                                                                                                                                                                                                                                              |
| React Router, Gatsby, Meteor, Docusaurus        | P2       | `className` + `style` object                                                                                | Vite; webpack through `@kirana-style/gatsby` (D-071); Rspack (D-073); Docusaurus through a local plugin's `configureWebpack`, its aliases as `externals`. Built                                                                                                                                                                                                                                      |
| Remix 3                                         | P2       | `className` in compiled JSX calls (`jsx("p", { sx })`)                                                      | `@kirana-style/remix`: a Node `load` hook after `node-tsx`, `kiranaLoader` for the asset server, the stylesheet as middleware. Built (`remix`)                                                                                                                                                                                                                                                       |
| Ember (`.gjs`, `.gts`)                          | P2       | Handles in scope, merged by the `sx` helper                                                                 | The Vite adapter after Embroider (D-072); the template tag's `.anchor` chains, read from the source, are appended to the module. Built (`ember`)                                                                                                                                                                                                                                                     |
| Server templates (Blade, Twig, ERB, HEEx, Edge) | P2       | A class map and a helper per language (D-069)                                                               | `kirana-style build`/`dev` with `classes`. Built (`laravel`, `symfony`, `rails`, `phoenix`, `adonisjs`). An app whose pages Inertia renders is its front end's, on the Vite adapter, and `kirana-style init` sets it up so (`laravel-inertia`)                                                                                                                                                       |
| Desktop and mobile shells (webviews)            | P2       | The frontend's own build: electron-vite's renderer, or Vite for Tauri, Electrobun and Capacitor             | Built (`electron`, `tauri`, `electrobun`, `capacitor`): each frontend built and checked in Chromium. The shells themselves are not built in CI.                                                                                                                                                                                                                                                      |
| Parcel                                          | P2       | `@kirana-style/parcel-transformer` for scripts; `@kirana-style/postcss` fills `@kirana;` (D-070)            | Built (`examples/parcel`).                                                                                                                                                                                                                                                                                                                                                                           |
| Jest                                            | P2       | `@kirana-style/jest`: a transformer that compiles, then hands off to `babel-jest` (or another)              | Built (`examples/jest-react`). Vitest is covered by the Vite plugin.                                                                                                                                                                                                                                                                                                                                 |
| CLI (no bundler)                                | P0       | `kirana-style build`, `kirana-style dev`                                                                    | Both built (`kirana-style dev` watches and rewrites the stylesheet). Plain HTML, web components, server templates.                                                                                                                                                                                                                                                                                   |

**How each host ends up with the stylesheet** (D-052). Vite bundles CSS, so the entry is the
placeholder stylesheet Vite processes and the adapter fills in and renames. Rolldown alone does not,
so its adapter emits the stylesheet itself. webpack and Rspack treat the entry as ordinary CSS; the
plugin fills the emitted asset at `processAssets`' optimize stage, before the CSS minimizer and
before `realContentHash` renames it by content. Bun's adapter rewrites the emitted CSS in `onEnd`.
Turbopack runs loaders but no plugins, so its stylesheet comes from PostCSS: `@kirana-style/postcss` compiles
the project in the stylesheet that holds `@kirana;`, in a session of its own (KRN-INT-010).
Every compiler of one project — Next.js's server, edge and client — shares one Driver, which is how
atoms from server components reach the client's stylesheet.

**Development servers.** Every host updates the stylesheet in development. webpack, Rspack (and
Rsbuild, Next.js), Bun and esbuild follow a live file outside `node_modules` that the adapter rewrites
whenever the stylesheet changes, so the bundler rebuilds the entry and delivers it its own way (CSS hot
update, or esbuild's live reload). Vite's sends CSS hot updates (KRN-INT-009) to every dev server the plugin
serves — Nuxt runs one for the client and one for the server — under the URL the client's module graph
knows the stylesheet by (`/node_modules/…` when it is inside the project root, `/@fs/…` outside it),
and answers `?inline` with the live stylesheet, which SvelteKit's server render inlines. Whether a
request is a dev server's is read from the environment it is made in (`mode` `"dev"`), not from the
plugin's own `configureServer`: a plugin whose `configureServer` runs first and compiles a module (a
test runner warming its setup file up) gets the live stylesheet with its update code, in a session
that keeps hashed names, as a page does. A change that
finds the stylesheet's own transform still running (Vite pre-transforms an entry's imports, so the page's
first component can compile after the stylesheet was read) invalidates the module as an edit would, so
Vite discards that stale result rather than caching it, and sends the update again once Vite has
analysed the module. Vite's client drops an update for a module the page has not run yet, and on a
cold start with many modules every update can arrive before the stylesheet runs; so the stylesheet
module, once it runs, sends the revision it holds (`kirana:stylesheet`), and the server sends the update
again to a page behind it. A server with HMR off (`server.hmr: false`, which Vitest sets, in a browser
or not) never reloads the stylesheet module, and the CSS update swaps only `<link>` elements, so
nothing reaches the `<style>` a JavaScript-imported stylesheet writes. There the plugin drops what every module of
the stylesheet cached, so no request is answered from a transform cached before the change, and sends the
pages the current revision (`kirana:stylesheet-revision`). The modules that import the stylesheet keep
their own transforms, which invalidating it as an edit would drop too: their code does not change with
the rules, and a test run compiles each of them once. The stylesheet module, told of a revision
newer than its own, fetches its own URL as CSS (`?direct`) and replaces its `<style>`'s text only when
the text changed, so an update that adds nothing does not restyle the page and end a running
transition; a response a later one overtook is dropped. CI starts the
dev server of every Vite-based example and requires a style edit to reach the page, in place without
a reload where the framework updates components that way (Vue, Nuxt, Svelte, SvelteKit). (The watch-build-only
limitation recorded earlier is resolved.)

A page of Vite's dev server can wait for its styles. The server has compiled a module's rules when
it answers the import, and the page's `<style>` follows after the update, so a page that imports a
module and reads a computed style at once reads it too soon. `waitForStyles()`, from
`@kirana-style/vite/client`, MUST resolve once the page's stylesheet holds every rule the server had
compiled when it was called. It imports nothing and needs no hot channel of its own: the stylesheet
module asks for it (`kirana:stylesheet-ask`, with an id and the revision the page holds). The server
MUST answer that page at once with the revision the stylesheet stands at as it reads the ask
(`kirana:stylesheet-answer`), and MUST send a page behind that revision the update then, with what a
burst of transforms was holding back. The promise resolves when the page holds a stylesheet of at
least the answered revision, and only then: an update sent before the server read the ask settles
nothing. With HMR on, the update runs the stylesheet module again, so those waiting are kept on
`globalThis`, and the new instance settles what the old one was asked; with HMR off the module's own
fetch settles them, and a fetch that fails MUST reject those its revision would have settled. It has
no timeout. In a build, and on a page whose scripts have not imported the stylesheet (one that only
links it), it MUST resolve at once.

The revision a page's stylesheet module reports MUST be the one its text was read at. The server
ends that text with the revision, in a comment the module's code takes out again, so the page's
stylesheet is the text alone; the text Vite serves as CSS (`?direct`) and as a string (`?inline`)
never carries it. Where a CSS transformer drops comments (Lightning CSS), the module reports the
revision noted as it loaded, which can run ahead of its text when a second request for the module
loads while the first is still being transformed.

Each built host has an example under `packages/kirana/examples/` that CI installs from the packed
tarballs, builds and checks in Chromium (the compatibility matrix).

## Frameworks

**KRN-INT-004** — `sx` compiles per framework without a framework-specific engine:

| Framework / source                       | Priority | `sx` compiles to                                     | Source handling                                                                                         |
| ---------------------------------------- | -------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| React (and React Native Web DOM targets) | P0       | `className` + `style` object                         | TSX/JSX via Oxc                                                                                         |
| Preact                                   | P1       | `class` + `style` object                             | TSX/JSX via Oxc. Built (`vite-preact`)                                                                  |
| Solid                                    | P1       | `class` + `style` object                             | TSX/JSX via Oxc. Built (`vite-solid`; Solid 2: `vite-solid2`)                                           |
| Vue (SFC)                                | P1       | `:class` + `:style` bindings                         | SFC masking adapter Built (`vite-vue`)                                                                  |
| Svelte                                   | P1       | `class=` + `style:` directives                       | SFC masking adapter Built (`vite-svelte`)                                                               |
| Astro                                    | P1       | `class` + `style` attributes                         | SFC masking adapter Built (`astro`; React islands: `astro-react`)                                       |
| Vanilla / web components                 | P1       | Handles are class strings: `el.className = cx(a, b)` | Plain TS/JS. Built (`vite-vanilla`)                                                                     |
| Qwik 2                                   | P2       | `class` + `style` object                             | TSX via Oxc. Built (`qwik`, D-067)                                                                      |
| Angular                                  | P2       | `[sx]` directive, merged by the runtime (D-068)      | Angular's emitted JS (Analog) or a mirror of the sources (CLI). Built (`analog-angular`, `angular-cli`) |

The `jsx` key selects the attribute (`className` for React, `class` for Preact, Solid and Qwik); left
out, the Driver reads `compilerOptions.jsxImportSource` from the project's `tsconfig.json` (`preact`,
`solid-js`, Solid 2's `@solidjs/web` and `@solidjs/h`, `@qwik.dev/core`, `@builder.io/qwik`) and otherwise
uses React. It reads the tsconfig as TypeScript does, following `extends` (a path with or without
`.json`, a package from `node_modules`, or an array of them, a later one over an earlier and the file's
own options over all); `references` are not followed. `kirana-style doctor` warns when a
Solid project's `sx` still compiles to `className`, naming the tsconfig files it read.
`kirana-style init` writes `jsx: "solid"` into the configuration of a Solid project whose
`tsconfig.json` does not name Solid's JSX, as Vite's starter keeps it in `tsconfig.app.json`. Under a `class` mode a `className` already on the element is
merged into the one `class` the element gets, since Preact users still write it. The private runtime
is created with the attribute (`runtime(prefix, attribute)`), so dynamic `sx` and `props()` return
the same key the static path writes; passing it from the compiler rather than defaulting it in the
runtime keeps the runtime at 997 bytes gzip, 2 fewer than before the modes existed (KRN-DYN-005).
`@kirana-style/core/preact`, `@kirana-style/core/solid` and `@kirana-style/core/qwik` add `sx` to each framework's JSX
types, as `@kirana-style/core/react` does for React. `@kirana-style/core/solid` augments both Solids:
Solid 1's JSX in `solid-js` and Solid 2's in `@solidjs/web/jsx-runtime`. An app has one of
the two, and TypeScript skips an augmentation, in a declaration file, of a module it cannot resolve,
with or without `skipLibCheck`, so one entry serves both.

On a Vue component, a caller's `:sx` compiles to the `class` Vue falls through to the root, which Vue
concatenates with the root's own. `useSx()` from `@kirana-style/core/vue` returns the caller's classes and
the other fallthrough attributes, for a component that turns `inheritAttrs` off and writes
`:sx="[own, sx]"` on its root, so Kirana's runtime merges the caller's styles last (the adapter folds the root's own
`v-bind` object into the compiled binding with Vue's `mergeProps`, since an element takes one); a Svelte or Astro
component takes its `class` prop the same way, with no helper and no cast: its root writes
`class={className} sx={own}`, and the compiled binding merges the root's own handles first and its
given classes after them, so the caller's merges last (D-100, D-122). On a component (Vue's, Svelte's or Astro's,
as each parser marks one), the compiled binding keeps the caller's removals in that class, so
`"*": null` or `prop: null` reaches the component's merge as it does in JSX (D-100). A
template's `sx` compiles at runtime, so the adapter compiles the block the template sees with the
`.anchor` chains its bindings name appended, in a function never called, and cuts them from the output:
an anchor applied only in the template counts for R1 and R2 (KRN-CAS-005). The engine
compiles the block's own `props()` and `cx()` calls and drops their import, so when the template
calls one under the name the block imports it as, the adapter defines that name in the block from
the runtime: `props` as its merge into the configured class attribute, `cx` as its merge. The adapter compiles components in `load`
and names each one to the watcher, as Vite does for a file outside the root it reads itself, so a
component from a workspace package hot-reloads (D-100).

**Qwik** (D-067) is a JSX mode on Vite 8, so Qwik 2: Qwik 1 supports Vite 7 and older. The optimizer
splits each `$` function into a module of its own after Kirana has compiled the file, and the handles
are module constants those modules import. Qwik adds its client stylesheet to the bundle after
Kirana's `generateBundle` (`order: "pre"`) has run, so the Vite adapter returns a second plugin,
`kirana:late` (`enforce: "post"`, `generateBundle` `order: "post"`), which fills any stylesheet asset
still holding the placeholder; on every other host it finds nothing to do.

**Angular** (D-068, `design-notes/angular.md`). A template reaches only its component's members, so
`sx` there cannot be compiled away: `@kirana-style/angular` exports `SxDirective` (selector `[sx]`, input
`Sx`), which merges the handles with the private runtime through `Renderer2` and adds and removes
only the classes and properties it set, adding back after each view check a class a component on the
same element dropped by binding its whole `class` attribute (`@lucide/angular`'s icons). A part, an attribute directive that takes `sx` and merges it
with its own styles (D-100), does so with `partSx(own, sx)`, the same runtime merge, typed `SxInput`
(`Sx` or the class strings of the compiled copy the CLI builders type-check), and lists
`provideSxPart()` in its `providers`: `SxDirective` on that element then applies nothing, so a template
can import it for plain elements beside parts. The compiler still
compiles every `css({...})` in the component's TypeScript, so the stylesheet and the class names are the ones a JSX app gets; only the
merge moves to the browser. Angular compiles TypeScript from its own program on disk, so nothing can
transform a source before it:

- **Analog** (Vite): `kiranaAngular()` from `@kirana-style/angular/vite` is the Vite adapter with
  `enforce: "post"`, compiling the JavaScript Angular emitted for each module.
- **Angular CLI**: the builders `@kirana-style/angular:application` and `:dev-server` wrap `@angular/build`'s.
  They mirror the source root into `.kirana/` (style-bearing modules compiled, every other file
  copied, so relative imports and `templateUrl`s resolve inside the mirror), pass every TypeScript file
  except the entries as `fileReplacements`, and add `.kirana/kirana.css` to `styles`, last, unless
  `styles` lists it already. `kirana-style ui init` lists it there, then the design system's
  stylesheets and the fonts after it, since Angular bundles a stylesheet a script imports as code,
  without a loader for its fonts. It sets `<html>`'s classes in a `document.ts` beside the entry,
  which the entry imports before its own modules: an entry is not compiled, and
  `index.html` is static, so classes written there at install would go stale with the design. In watch mode
  each change is mirrored again with the modules that read from it. The builders' schemas are copies
  of `@angular/build`'s, kept equal as JSON by a test, because Architect resolves a schema only inside the
  builder's package. They load Architect through `@angular/build`, which depends on it, and ask for it
  as no peer: an Angular CLI project declares `@angular/build`, never `@angular-devkit/architect`, and
  under Yarn's Plug'n'Play a package reaches only what it or the project declares.

On both, `Driver.transform` compiles a component's module with the `.anchor` chains its template's
`[sx]` bindings name appended, inline or from its `templateUrl` (read from the source on disk when the
module is Angular's output), and cuts them, as for a Vue template: an anchor applied only in the template
counts for R1 and R2 (KRN-CAS-005). The chains are read in the module's scope, so a member
holding a relation has the relation's name, as the handles do.

**Components** (D-053, `design-notes/sfc-masking.md`). Vue, Svelte and Astro components are
compiled by the Vite adapter's `load` hook, before any framework plugin: each script block (`<script>`,
`<script setup>`, Svelte's instance and module scripts, Astro's frontmatter) compiles as its own module
(`Card.vue.setup.ts`), and each `sx` binding becomes a spread of the runtime's `sx()` with the
`class` attribute — Vue `:sx` → `v-bind`, Svelte and Astro `sx={…}` → `{...…}` with the element's own
`class` and `style` folded in, and the `class` and `style` of each spread written before the `sx`
(`{...props()}`, as Ark UI's `asChild` hands them), in the order written, so a later one wins as it
would without Kirana. The spread stays where it is, so every other attribute keeps its
precedence over it, and its `class` and `style` are read again at the `sx`, so its expression runs
twice: Svelte evaluates each spread in a derived of its own, which a component's props read lazily,
so a value kept from the first run could be stale. Astro writes a spread's attributes where it stands
and the browser keeps an attribute's first value, so there the spread before the `sx` is given without
its `class` and `style`. A spread after the `sx` is left alone and overrides it, as written. A class
may be Svelte's `ClassValue` (an array or an object of conditions), joined as Svelte joins one. The framework's parser (`vue/compiler-sfc`, `svelte/compiler`,
`@astrojs/compiler-rs` or `@astrojs/compiler`) is loaded from the application. `@kirana-style/astro` is the
Astro integration: it adds the adapter, and after the build renames the stylesheet — which Astro
inlines or links by a name recorded early — by its content. `@kirana-style/core/vue`, `/svelte` and `/astro`
type `sx` in templates.

## SSR and server components

**KRN-INT-005** — Compiled output MUST work unchanged in server rendering, streaming, and React Server
Components: class strings and compiled recipe tables are plain values, the private runtime is pure and
side-effect free, and the stylesheet is a normal asset, so no style collection or injection step exists
on the server or the client.

## Runtimes

**KRN-INT-006** — The Driver and adapters MUST run on Node.js active LTS releases, Bun, and Deno (through
npm specifiers and Node-API). When the native addon cannot load, the Driver MUST fall back to the WASI
build automatically and report which engine is in use in `kirana-style doctor`.

Deno runs the Driver and adapters through its Node compatibility and the native addon through
Node-API; CI builds examples with Deno as the runtime. (Deno as the installer waits for the registry:
`deno install` links a local tarball as a directory.)

The WASI build (D-055) is `@kirana-style/compiler-wasm32-wasi`, loaded after the native package and the
workspace's native build: when neither is installed, when one is installed but fails to load (with a
warning naming its error), or when `KIRANA_FORCE_WASI=1`. `Driver.engine` reports `"native"` or
`"wasi"`, which `kirana-style doctor` prints. Its output is byte-identical to the native
engine's; CI forces it for a full example build and compares the two stylesheets.

## Package managers and distribution

**KRN-INT-007** — Installation MUST work with npm, pnpm (including strict `node_modules`), Yarn (including
Plug'n'Play) and Bun (D-029):

- `@kirana-style/compiler` lists per-platform packages as `optionalDependencies`; the package manager installs
  only the matching one. Targets: `darwin-arm64`, `darwin-x64`, `linux-x64-gnu`, `linux-x64-musl`,
  `linux-arm64-gnu`, `linux-arm64-musl`, `win32-x64-msvc`, `win32-arm64-msvc`, plus
  `@kirana-style/compiler-wasm32-wasi` as the fallback.
- Under Yarn's Plug'n'Play the engine resolves packages through the project's `.pnp.cjs` and reads them
  from Yarn's zip archives itself (KRN-CMP-004); the configuration file and the adapters rely on
  Yarn's runtime, which `yarn <command>` loads into Node.js. A session looks for the manifest, at or
  above its root, the first time it resolves an import or reads a file inside an archive, not when
  it opens: a host that opens a session per file and compiles a module importing only
  `@kirana-style/core` walks no folder above the root.
- No Kirana package runs `preinstall`, `install` or `postinstall` scripts, so no allow-list
  (`trustedDependencies`, `onlyBuiltDependencies`) is required.
- All packages are ESM with type declarations. The command line is the `kirana-style` package on
  Node.js, which loads `kirana.config.*` and hands the resolved configuration to the engine. The Rust
  binary built from the same commands (`kirana_cli`) reads no configuration of its own and is not
  published: CI builds it for the determinism check (KRN-OUT-006).
- The Driver loads `@kirana-style/compiler-<triple>` first. Only when that package is not installed does it
  look for `kirana.<triple>.node` beside itself (the workspace, where the engine is built in place);
  a package that is installed but fails to load is an error, never a reason to try another binary.
  `KIRANA_NATIVE_PATH` names a binary explicitly. Linux gnu binaries link against glibc 2.17 and
  compile their C against its headers; the build checks their symbols and `packages.yml` installs
  them on Debian 12 (D-050). Every Linux binary keeps its thread-locals out of static TLS,
  so two engines load in one process, and the build fails one marked `STATIC_TLS` (D-123).
- Packages are compiled at pack time, one ESM file and declaration per source file (D-050). Doc
  comments ship in the declarations only, which editors read; the JavaScript keeps licence notices
  and `@__PURE__` annotations.

**Installation is tested, not assumed** (D-051). `bun run kirana:pack` writes every package and
platform package as the tarball it would be published as; `bun run kirana:example <example> --pm <pm>`
copies an example out of the repository, points its `@kirana-style/*` dependencies at those tarballs through
the package manager's own overrides (npm and Bun `overrides`, pnpm's workspace `overrides`, Yarn
`resolutions`), installs, builds, checks the stylesheet and reads a probe's computed style back in
Chromium. CI runs it for npm, pnpm, Yarn (node_modules and Plug'n'Play) and Bun on Linux x64 and
arm64, macOS arm64 and Windows x64, and for npm, pnpm and Bun on Alpine (musl); pull requests run a
Linux subset. **FACT:** Yarn resolves every optional platform package to write its lockfile, including
the ones it will not install, so all eight must exist wherever Yarn installs from (a registry, or the
tarball set); npm, pnpm and Bun skip the ones that do not match.

## Component libraries

**KRN-INT-011** — A headless component library's part states MUST be available as typed condition keys
(D-088). `@kirana-style/states` ships one vocabulary per library, generated from the library's published
declarations and checked against its exports:

| Subpath           | Library                                                                                                   | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./base-ui`       | Base UI (`@base-ui/react`)                                                                                | each part's `*DataAttributes` module, named by `index.parts`, and the open states its mapping writes that the module leaves out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `./ark-ui`        | Ark UI, on React, Vue, Solid and Svelte                                                                   | `@zag-js/docs` at the Zag version Ark UI depends on, kept to what `@ark-ui/react` exports; an attribute its reference describes in prose whose values a Zag type fixes (`data-orientation`, `Orientation` in `@zag-js/types`) takes that type's values                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `./react-aria`    | React Aria Components                                                                                     | each `<Name>RenderProps` interface's `@selector`, inheritance resolved, kept to exported components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `./reka-ui`       | Reka UI (Vue)                                                                                             | each exported part's template in the shipped `src/`, through the library components it renders its element with (and the one inside an `as-child`), less the attributes it sets on them, and the `data-*` keys of an object a tag binds whole (a helper's, as `v-bind="triggerAttrs()"`, a composable's method, as `roving.attrs()`, or a Carousel surface's state, a key each, positions left out); values from the literals the bindings or their helpers return; a `data-state` with none followed to the helper, variable or context member it reads, by its declared type, and the generator stops when it cannot be read; values ending alike share a key (`Tooltip.Content.state.open`) |
| `./bits-ui`       | Bits UI (Svelte)                                                                                          | each exported part's state class and those of the library components it renders, at any depth (a floating content's floating layer; not below a static content's `isStatic`), by the literal types of their `props`, `readonly` or not; a part's own name attribute, and a `""` marker naming another component, left out                                                                                                                                                                                                                                                                                                                                                                      |
| `./ng-primitives` | Angular Primitives                                                                                        | each exported directive's `dataBinding` and `attrBinding` calls of a `data-*` attribute, `ngpInteractions` flags and `host` bindings, in its class and in every primitive, `ngp…` function or host directive it composes, at any depth; a binding's values from the literals it returns or the type it reads, `NgpOrientation` or a string enum, with `any` for its presence when it also writes the attribute empty; the `setAttribute` presences a function writes on the element of the unit calling it (a dialog's `NgpExitAnimation`), and those the portal writes on the overlay content and toasts it renders (`data-enter`, `data-exit`, `data-instant`) (D-102)                       |
| `./ui-sdk`        | ui-sdk (`@ui-sdk/core`), on React, Vue, Svelte, Solid and as web components                               | each `definePrimitive` slot's `attrs`, what its `bind` writes on its element and on parts it looks up, and `live` reads, through the helpers and other slots' `attrs` each reaches, read from the shipped code; a value from the string literals written or the string-literal union its `.d.ts` types; ids, indexes, value echoes and ui-sdk's tooling markers left out with their reasons; a component with one part flattened, as Base UI's Button (D-102)                                                                                                                                                                                                                                  |
| `./kirana-ui`     | Kirana Primitives (`@kirana-ui/vocabulary`), on React, Vue, Svelte, Solid, Angular and as custom elements | the published `vocabulary.json` (format `version: 1`), copied: its states, its `exclusive` groups by state name with each valued state's values as a group, `sharesNamesWith`, and each part's custom properties as `variables`; held equal to the package's own `keys` module, a value's name camelCased as in every vocabulary (D-130)                                                                                                                                                                                                                                                                                                                                                       |
| `./radix-ui`      | Radix UI (`radix-ui`), for React                                                                          | each namespace's parts, by the `data-*` attributes the element a part forwards its ref to receives, through the components and `asChild` wrappers it renders through, across `@radix-ui/react-*` packages; values from literals, helpers and the provider a context read reaches, or the union a prop's declared type fixes; `data-radix-*` markers and echoed numbers left out (D-102)                                                                                                                                                                                                                                                                                                        |
| `./headless-ui`   | Headless UI (`@headlessui/react`)                                                                         | each exported component, flat: the boolean fields of the slot its render writes as `data-*`, read from its code and typed by its declarations, the transition states where it runs a transition, and `data-anchor` with the values its `anchor` prop allows; no `exclusive` pair, as a panel entering has `closed` beside `open` (D-102)                                                                                                                                                                                                                                                                                                                                                       |
| `./kobalte`       | Kobalte (`@kobalte/core`), for Solid                                                                      | each entry's namespace parts, by what the element its JSX spreads its props on receives, through the contexts it reads (every provider's value), the components it renders as, and what its handlers write; values from literals, then the entry's declared types; its own `exclusive` groups (D-102)                                                                                                                                                                                                                                                                                                                                                                                          |
| `./ariakit`       | Ariakit (`@ariakit/react`)                                                                                | each exported component, flat, by the `data-*` and `aria-*` keys its hook and the hooks it composes return, and the composite's `data-focus` on its items; an `aria-*` state matching `"true"`, with a key per value where its options type allows more (D-102)                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `./melt`          | Melt (`melt`), for Svelte                                                                                 | each exported builder, its parts named by their `data-melt-*` markers, by the `data-*` attributes their getters and methods return through helpers and items, and the side and alignment its positioning writes (D-102)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `./spartan-ng`    | spartan's brain (`@spartan-ng/brain`), for Angular                                                        | each exported directive's host and template bindings, those of what it extends and composes, and what its code sets on its element or the overlay pane and backdrop its `class` reaches; values from literals and declared types (D-102)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `./angular-aria`  | Angular Aria (`@angular/aria`)                                                                            | each exported directive's `data-*` and `aria-*` host bindings, by the declared types of what they read (D-102)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The Ark UI vocabulary adds to the reference what each exported part's `get<Part>Props` in the machine's
`connect` sets that the reference leaves out, through the helpers and consts the getter spreads, with ids,
indexes, item values and constants left out; a component the reference does not name takes the machine its
hook imports (Segment Group runs Radio Group's).

A part whose module (named by its component's module, `export { MenuCheckboxItem as CheckboxItem }`) merges
other getters onto its element (`mergeProps(menu.getOptionItemProps(…), …)`) adds, after its own, each one's
reference entry and what it sets; several are merged (Date Picker's `TableCell` takes the day, month or year
cell's getter by view). The getters read are those of `connect`, of the package's other `connect…` functions
(Drawer's `connectStack`) and of Ark UI's `usePresence`, through what a getter merges
(`mergeProps(getItemProps(…), childApi.getTriggerProps())`), with or without `Props` in the name (Splitter's
`getResizeTriggerIndicator`). A getter the module merges that none of them returns stops the generator.
`RootProvider` has no entry: it renders `Root`'s element, which `Root`'s keys style.

A vocabulary is plain data (an `as const` object of attribute selectors), so a library without one, or a
project's own components, needs a module of a few lines and nothing from the compiler.

Each vocabulary also exports `exclusive`, the states its library sets one at a time on a part (a state
and its documented opposite, both presences), for `conditions.exclusive` in `kirana.config`: the
project opts in, and the compiler needs nothing new. `exclusiveAcross(...vocabularies)`, from the package's
root, returns each vocabulary's state selectors for `conditions.exclusiveAcross`, for a design system that
writes one look for several libraries (D-099). `conditionsOf(...vocabularies)` returns both conditions
from the vocabularies, each `exclusive` group once and, from two up, `exclusiveAcross`, so a configuration
lists vocabularies rather than pairs (D-130). Both read a vocabulary's capitalised exports as its
components, so a library's own keys module in that shape is one.

## Monorepos and published libraries

**KRN-INT-008** — Styles MUST compile exactly once per application, whether they come from the application,
a workspace package, or a published library, and duplicate atoms MUST be emitted once.

- **Workspace packages** are compiled from source as part of the application's project graph; workspace
  resolution follows `package.json` workspaces and `tsconfig` paths.
- **Published libraries** ship their `css()` calls uncompiled and no CSS of their own (D-054). An
  application lists them in `libraries`; every adapter then compiles those packages' modules from
  `node_modules` as it compiles the application's own, so their atoms land in the application's single
  stylesheet deduplicated with its own, under its prefix, targets and layers, and their tokens and
  relations resolve through the same evaluator. Their components read `sx` as the application's own do:
  `sx-on-external-component`, `Driver.resolve` (which the lint rules read components through) and the
  Tailwind codemod treat a listed library's modules as project source, matched as
  `node_modules/<name>/` as the adapters match them. The Vite adapter keeps listed libraries out of
  dependency pre-bundling in every environment that pre-bundles (the client's, and a server
  environment that discovers dependencies, such as Cloudflare's Worker in workerd) and out of SSR
  externals, and names the runtime (`@kirana-style/core/internal`), which compiled output imports
  and no source names, for pre-bundling wherever Vite discovers dependencies, so the first request
  does not re-optimise. A library that is not listed throws at its first `css()`
  with a message naming `libraries`. Libraries apply styles with `props()` or `cx`, which compile in
  plain JavaScript; `sx` needs JSX. (`kirana-style build --library` and `kirana.manifest.json`, specified
  before, are withdrawn: `packages/kirana/design-notes/published-libraries.md`.)
- **Kirana's own style packages** (`@kirana-style/preset-scales`, `KIRANA_LIBRARIES` in the compiler's
  `host.ts`) are compiled as listed libraries without being listed, wherever the project installs them:
  the evaluator already folds their values as Kirana's (KRN-TOK-008), and a module of theirs the
  application imports at runtime must not reach the browser with its `defineTokens()` calls
  uncompiled. A test fails when a Kirana package declares tokens or styles at the top level and is
  missing from the list.

```mermaid
flowchart LR
    DS["@acme/design-system<br/>(published, css() uncompiled)"] -->|"listed in libraries,<br/>compiled by the app"| APP
    WS["packages/ui<br/>(workspace, source)"] --> APP["app project graph"]
    APP --> REG["one atom registry"]
    REG --> CSS["one stylesheet<br/>atoms deduplicated"]
```

## Hot module replacement

**KRN-INT-009** — In development, editing a module MUST update the stylesheet through the host's CSS HMR
without a full reload when only styles changed, with the registry's exact atom set (removed atoms leave the
stylesheet) and the production layer order. Editing a module that exports tokens or relations MUST re-run
only the affected importers reported by the engine
([10](./10-compiler-architecture.md#incremental-graphs)). On Vite's dev server a page MUST be able to
wait until its stylesheet holds the rules of the modules it has imported (`waitForStyles`, under
[development servers](#bundlers-and-build-tools)).

**KRN-INT-010** — A host that runs loaders but no plugins (Next.js with Turbopack) MUST get the same
stylesheet as every other host: a loader rewrites each module's styles, and a PostCSS plugin replaces
the `@kirana;` directive (or the stylesheet entry's placeholder rule) with the stylesheet of the whole
project, compiled incrementally by modification time. The two sessions agree on class names because
names never depend on build order (D-037). The plugin MUST return `dir-dependency` messages for the
project and its compiled libraries, and a `dependency` on the configuration file, so a dev server runs
it again on a change (D-065, `design-notes/turbopack.md`).
