---
title: What works today
description: What is built, what is partial and what is planned.
section: project
order: 1
keywords: [status, support, what works, version, limitations]
---

# What works today

<!-- consistency: subset (Kirana UI's frameworks) -->

Kirana is on npm, at a 0.x version: before 1.0, a minor version may change the
API. It compiles three real applications in our shadcn/ui port (a demo, the
shadcn blocks and one page per component) and Kirana UI's registry, whose style
modules its preview apps compile for React, Vue, Svelte, Solid and Angular; its
own test suite keeps 100 % line coverage. The [changelog](/changelog) lists every release.

## Built

- {{fact:api}}
- The `sx` prop in {{fact:libraries}} (as `[sx]` in Angular templates and the
  `sx` helper in Ember's); see [supported frameworks](/docs/frameworks/overview)
- Conditions: pseudo-classes, attributes, compounds, at-rules, nesting
- The precedence ladder, layers, and the ambiguity diagnostic
- Tokens: inlined, variable, per-mode, registered (`@property`)
- Themes and colour modes
- Dynamic values: class expressions, the custom-property bridge, the runtime of under {{fact:runtime-size}}
- {{fact:diagnostics}} diagnostics, each with a code and a stable name
- `@kirana-style/vite` for Vite 8, with hot updates
- A source map for the stylesheet, from each rule to the line that wrote it; see
  [debugging](/docs/tooling/debugging)
- An adapter package for every other bundler, and one for Jest; see
  [bundlers](/docs/integrations/bundlers)
- `@kirana-style/next` and `@kirana-style/postcss`: Next.js on Turbopack and on webpack; see
  [Next.js](/docs/frameworks/nextjs)
- `@kirana-style/angular`: the `[sx]` directive, builders for the Angular CLI, and a
  Vite plugin for Analog; see [Angular](/docs/frameworks/angular)
- React Router, Gatsby (`@kirana-style/gatsby`), Ember (`@kirana-style/ember`), Meteor and
  Parcel (`@kirana-style/parcel-transformer`), each with a tested example
- Server templates: the class map `kirana-style build` and `kirana-style dev` write, and
  helpers for Laravel and Symfony (PHP), Rails (Ruby), Phoenix (Elixir) and
  AdonisJS; see [server templates](/docs/frameworks/server-templates)
- Desktop and mobile apps on Electron, Tauri, Electrobun and Capacitor: their
  frontends build with the Vite plugin, each with a tested example; see
  [desktop and mobile apps](/docs/frameworks/desktop)
- The command line: setting a project up and checking it (with a bug report),
  compiling without a bundler, reports for CI with GitHub annotations, what the
  stylesheet holds and why, the design system as JSON, tracing a property, and the
  codemods; see [the CLI](/docs/tooling/cli)
- `kirana-style ui` with `@kirana-style/registry`: components installed from a
  registry into your project on every framework it supports, updated and diffed
  later; a registry built from its sources (`ui build`), each item compiled as it
  installs when asked; and an MCP server for AI
  assistants (`ui mcp`); see [the CLI](/docs/tooling/cli#kirana-style-ui)
- CSS helpers, each checked at build time:
  - `firstThatWorks()`: [fallback values](/docs/styling/fallbacks)
  - `positionTry()`: [anchor positioning](/docs/styling/anchor-positioning)
  - `viewTransition()`: [view transitions](/docs/styling/view-transitions)
  - `counterStyle()`: [counter styles](/docs/styling/at-rules#counter-styles)
- `@kirana-style/preset-scales`: Tailwind v4 scales as tokens, and its utility names as
  [utility strings](/docs/styling/utilities) in `sx`
- `kirana-style migrate tailwind`, proven on the Tailwind original of our shadcn/ui port: zero
  computed-style differences after the codemod and {{fact:migrate-fixes}} hand fixes
  ([the numbers](/docs/migration/from-tailwind#measured-the-tailwind-original-of-our-shadcn-ui-port))
- `kirana-style migrate styled-components`: styled-components and Emotion to components that
  take `sx`; see [the guide](/docs/migration/from-styled-components)
- `kirana-style migrate css-modules`: each CSS module to a module of handles, and `className` to `sx`;
  see [the guide](/docs/migration/from-css-modules)

- `kirana-style lsp`, the language server, with VS Code and Zed extensions, in
  TypeScript, Vue, Svelte and Astro files, Angular templates and server
  templates; see [editor support](/docs/tooling/editor):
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
  `@kirana-style/biome-plugin` with the {{fact:biome-rules-word}} rules Biome can run; see
  [lint](/docs/tooling/lint)
- Agent skills for writing Kirana, building and publishing a design system on
  it, and migrating to it, installable with `npx skills add`; see
  [agent skills](/docs/project/agent-skills)
- Every package on npm, with the native engine for {{fact:native-targets-word}} platforms and a WASI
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
  dev extension; see [editor support](/docs/tooling/editor).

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
