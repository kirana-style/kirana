# What works today
Source: https://kirana.style/docs/project/status

Kirana is on npm, at a 0.x version: before 1.0, a minor version may change the
API. It compiles three real applications in our shadcn/ui port (a demo, the
shadcn blocks and one page per component) and Kirana UI's registry, whose style
modules its preview apps compile for React, Vue, Svelte, Solid and Angular; its
own test suite keeps 100 % line coverage. The [changelog](https://kirana.style/changelog) lists every release.

## Built

- `css`, `own`, `cx`, `props`, `recipe`, `relation`, `select`, `keyframes`, `defineTokens`, `defineTokens`, `defineTokens`, `defineTheme`, `mode`, `firstThatWorks`, `fallback`, `positionTry`, `counterStyle`, `viewTransition`, `media`, `container` and `supports`
- The `sx` prop in React, Preact, Solid, Qwik, Vue, Svelte, Astro, Angular and Ember (as `[sx]` in Angular templates and the
  `sx` helper in Ember's); see [supported frameworks](https://kirana.style/docs/frameworks/overview.md)
- Conditions: pseudo-classes, attributes, compounds, at-rules, nesting
- The precedence ladder, layers, and the ambiguity diagnostic
- Tokens: inlined, variable, per-mode, registered (`@property`)
- Themes and colour modes
- Dynamic values: class expressions, the custom-property bridge, the runtime of under 1.1 kB
- 56 diagnostics, each with a code and a stable name
- `@kirana-style/vite` for Vite 8, with hot updates
- A source map for the stylesheet, from each rule to the line that wrote it; see
  [debugging](https://kirana.style/docs/tooling/debugging.md)
- An adapter package for every other bundler, and one for Jest; see
  [bundlers](https://kirana.style/docs/integrations/bundlers.md)
- `@kirana-style/next` and `@kirana-style/postcss`: Next.js on Turbopack and on webpack; see
  [Next.js](https://kirana.style/docs/frameworks/nextjs.md)
- `@kirana-style/angular`: the `[sx]` directive, builders for the Angular CLI, and a
  Vite plugin for Analog; see [Angular](https://kirana.style/docs/frameworks/angular.md)
- React Router, Gatsby (`@kirana-style/gatsby`), Ember (`@kirana-style/ember`), Meteor and
  Parcel (`@kirana-style/parcel-transformer`), each with a tested example
- Server templates: the class map `kirana-style build` and `kirana-style dev` write, and
  helpers for Laravel and Symfony (PHP), Rails (Ruby), Phoenix (Elixir) and
  AdonisJS; see [server templates](https://kirana.style/docs/frameworks/server-templates.md)
- Desktop and mobile apps on Electron, Tauri, Electrobun and Capacitor: their
  frontends build with the Vite plugin, each with a tested example; see
  [desktop and mobile apps](https://kirana.style/docs/frameworks/desktop.md)
- The command line: setting a project up and checking it (with a bug report),
  compiling without a bundler, reports for CI with GitHub annotations, what the
  stylesheet holds and why, the design system as JSON, tracing a property, and the
  codemods; see [the CLI](https://kirana.style/docs/tooling/cli.md)
- `kirana-style ui` with `@kirana-style/registry`: components installed from a
  registry into your project on every framework it supports, updated and diffed
  later; a registry built from its sources (`ui build`), each item compiled as it
  installs when asked; and an MCP server for AI
  assistants (`ui mcp`); see [the CLI](https://kirana.style/docs/tooling/cli.md#kirana-style-ui)
- CSS helpers, each checked at build time:
  - `firstThatWorks()`: [fallback values](https://kirana.style/docs/styling/fallbacks.md)
  - `positionTry()`: [anchor positioning](https://kirana.style/docs/styling/anchor-positioning.md)
  - `viewTransition()`: [view transitions](https://kirana.style/docs/styling/view-transitions.md)
  - `counterStyle()`: [counter styles](https://kirana.style/docs/styling/at-rules.md#counter-styles)
- `@kirana-style/preset-scales`: Tailwind v4 scales as tokens, and its utility names as
  [utility strings](https://kirana.style/docs/styling/utilities.md) in `sx`
- `kirana-style migrate tailwind`, proven on the Tailwind original of our shadcn/ui port: zero
  computed-style differences after the codemod and 38 hand fixes
  ([the numbers](https://kirana.style/docs/migration/from-tailwind.md#measured-the-tailwind-original-of-our-shadcn-ui-port))
- `kirana-style migrate styled-components`: styled-components and Emotion to components that
  take `sx`; see [the guide](https://kirana.style/docs/migration/from-styled-components.md)
- `kirana-style migrate css-modules`: each CSS module to a module of handles, and `className` to `sx`;
  see [the guide](https://kirana.style/docs/migration/from-css-modules.md)

- `kirana-style lsp`, the language server, with VS Code and Zed extensions, in
  TypeScript, Vue, Svelte and Astro files, Angular templates and server
  templates; see [editor support](https://kirana.style/docs/tooling/editor.md):
  - the style card on hover, and on a property its `rem` values in pixels, the
    tokens it reads in both colour modes and its page on MDN
  - a quick fix wherever a diagnostic names its fix: the name a misspelling
    meant, the unit a length lacks
  - go to definition from an element's `sx`, or a name in a server template, to
    the handles it merges
  - the files it reads watched through the editor, so a git checkout or a
    regenerated token file reaches the open files, in every editor that offers
    file watching
  - settings that apply without restarting the server
- `@kirana-style/eslint-plugin` under Oxlint and ESLint, identical results, and
  `@kirana-style/biome-plugin` with the five rules Biome can run; see
  [lint](https://kirana.style/docs/tooling/lint.md)
- Agent skills for writing Kirana, building and publishing a design system on
  it, and migrating to it, installable with `npx skills add`; see
  [agent skills](https://kirana.style/docs/project/agent-skills.md)
- Every package on npm, with the native engine for eight platforms and a WASI
  build, released together from CI with provenance; the template helpers on
  Packagist, RubyGems and Hex; the VS Code extension on the Marketplace and Open
  VSX. CI installs the packed packages on Linux on every change, and on macOS,
  Windows and Alpine too before every release, with npm, pnpm, Yarn (both linkers)
  and Bun

## Partial

- **`unsupported-dtcg-type`** (KRN1504) is in the catalogue and never emitted: it is reserved
  for importing design tokens in the DTCG format, which Kirana does not do yet.
- **Benchmarks** are advisory: hosted CI numbers, not dedicated hardware.
- **The Zed extension** works, but is not in Zed's registry yet: install it as a
  dev extension; see [editor support](https://kirana.style/docs/tooling/editor.md).

## Not built

- The `slide-in-from-start` and `-end` animations, and gradients (`bg-linear-*`
  and its stops), in the scales preset
- A persistent cache on disk: deliberately not built. On Vite and Rolldown a build
  already compiles each module once and a dev server reuses an unchanged one from
  memory, and every key a cache on disk has to get right is a way to serve stale
  CSS

## Known rough edges

- A shorthand whose value is a single custom property cannot be split, so a later
  style cannot remove one of its longhands precisely. The compiler warns
  (`unsplittable-shorthand`).
- Diagnostics point at the module that _uses_ a value, which is usually where the
  fix belongs, but sometimes the definition is elsewhere.
