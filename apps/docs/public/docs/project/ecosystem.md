# Ecosystem and status
Source: https://kirana.style/docs/project/ecosystem

What exists, and where to read about it. Every package below is on npm; anything
planned is on the [roadmap](https://kirana.style/docs/project/roadmap.md), not here.

## Packages

<!-- ::packages -->

## Bundlers

Each one has an example CI builds and checks in a browser on every change.

| Bundler                        | Package                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| Vite 8                         | `@kirana-style/vite`, with hot updates                          |
| Rolldown                       | `@kirana-style/rolldown`                                        |
| webpack 5                      | `@kirana-style/webpack`, with dev-server updates                |
| Rspack, Rsbuild                | `@kirana-style/rspack`, with dev-server updates                 |
| Parcel                         | `@kirana-style/parcel-transformer` with `@kirana-style/postcss` |
| Bun                            | `@kirana-style/bun`, builds and dev server                      |
| esbuild                        | `@kirana-style/esbuild`                                         |
| PostCSS                        | `@kirana-style/postcss`, for any PostCSS pipeline               |
| Jest                           | `@kirana-style/jest`                                            |
| Next.js, Turbopack and webpack | `@kirana-style/next` with `@kirana-style/postcss`               |
| Storybook                      | `@kirana-style/vite`, through the Vite builder                  |

See [other bundlers](https://kirana.style/docs/integrations/bundlers.md) for each one's setup.

## Frameworks

Every framework has a guide and a tested example; the
[frameworks page](https://kirana.style/docs/frameworks/overview.md) picks yours.

| Framework                                                                | How styles reach the markup                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| React 19, Next.js, vinext, TanStack Start, Remix, Waku, Vike, Docusaurus | `sx` compiles to `className`; this site is a TanStack Start app      |
| Preact, Solid, SolidStart, Qwik 2                                        | `sx` compiles to `class`                                             |
| Vue, Nuxt, VitePress, Svelte, SvelteKit, Astro                           | `sx` in their templates                                              |
| Angular (CLI and Analog)                                                 | `[sx]` in templates, merged at runtime                               |
| React Router, Gatsby, Ember, Meteor                                      | as their component layer does                                        |
| No framework                                                             | handles are class strings                                            |
| Laravel, Symfony, Rails, Phoenix, AdonisJS                               | templates read a [class map](https://kirana.style/docs/frameworks/server-templates.md)      |
| Electron, Tauri, Electrobun, Capacitor                                   | the frontend's build, shown in a [webview](https://kirana.style/docs/frameworks/desktop.md) |

## Tooling

| Tool                                                                                    | Where                                                                      |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `kirana-style build`, `check`, `analyze`, `export`, `trace`                             | [the CLI](https://kirana.style/docs/tooling/cli.md)                                               |
| `kirana-style init`, `doctor`, `doctor --report`, `dev`                                 | [the CLI](https://kirana.style/docs/tooling/cli.md)                                               |
| `kirana-style ui`, components installed from a registry                                 | [the CLI](https://kirana.style/docs/tooling/cli.md#kirana-style-ui)                               |
| `kirana-style ui mcp`, the registries for AI assistants                                 | [registries for AI assistants](https://kirana.style/docs/tooling/mcp.md)                          |
| `kirana-style migrate stylex`                                                           | [migration from StyleX](https://kirana.style/docs/migration/from-stylex.md)                       |
| `kirana-style migrate tailwind`, with a report of what it leaves                        | [migration from Tailwind](https://kirana.style/docs/migration/from-tailwind.md#the-codemod)       |
| `kirana-style migrate styled-components`, for styled-components and Emotion             | [migration from styled-components](https://kirana.style/docs/migration/from-styled-components.md) |
| `kirana-style migrate css-modules`                                                      | [migration from CSS Modules](https://kirana.style/docs/migration/from-css-modules.md)             |
| Language server, VS Code and Zed extensions                                             | [editor support](https://kirana.style/docs/tooling/editor.md)                                     |
| `@kirana-style/eslint-plugin`, for Oxlint and ESLint                                    | [lint](https://kirana.style/docs/tooling/lint.md)                                                 |
| `@kirana-style/biome-plugin`: the five rules that need no compiler | [lint](https://kirana.style/docs/tooling/lint.md#biome)                                           |
| Agent skills                                                                            | [agent skills](https://kirana.style/docs/project/agent-skills.md)                                 |

## Runtime and distribution

| What runs it                                     | Detail                                                                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js ≥ 22.18, Bun, Deno         | Any of them runs the compiler and the command line                                                                                                                    |
| Native engine (Node-API)                         | A prebuilt package per platform on npm, eight in all, install-tested in CI                                                                     |
| WASI fallback (WebContainers, no native addon)   | `@kirana-style/compiler-wasm32-wasi`, with byte-identical output                                                                                                      |
| A browser page (playgrounds, editors on the web) | `@kirana-style/compiler-browser`: the WASI engine with an in-memory project and its language server, byte-identical in Chromium, and a production build's dense names |

## Configuration keys in the specification but not the build

- `presets` carries a utility grammar, which turns on
  [utility strings](https://kirana.style/docs/styling/utilities.md), and nothing else yet: a preset's
  tokens and conditions are not composed into the project's. Import a preset's
  tokens from its module instead, as the scales preset's are.

(`libraries` works: see [publishing a library](https://kirana.style/docs/building/libraries.md).)
