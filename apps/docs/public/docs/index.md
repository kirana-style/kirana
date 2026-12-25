# Introduction
Source: https://kirana.style/docs

Kirana compiles the styles you write next to your components into a plain CSS file.
There is no style engine in the browser, no class-name soup to decode, and no
guessing about which rule wins: the compiler decides at build time, and tells you
when it cannot.

## Start here

The docs have five parts: learn the model, set up your framework, move an
existing project, look something up, or see where the project stands.

- **Documentation**: The model, writing styles, tokens and configuration. [Quick start](https://kirana.style/docs/start/quick-start.md), [How it works](https://kirana.style/docs/start/how-it-works.md), [Mental model](https://kirana.style/docs/start/mental-model.md)
- **Frameworks**: An install guide for every framework and bundler, each built on every change. [Vue](https://kirana.style/docs/frameworks/vue.md), [Next.js](https://kirana.style/docs/frameworks/nextjs.md), [TanStack Start](https://kirana.style/docs/frameworks/tanstack-start.md)
- **Guides**: Moving from Tailwind, StyleX, styled-components or CSS Modules, and building larger systems. [From Tailwind](https://kirana.style/docs/migration/from-tailwind.md), [From StyleX](https://kirana.style/docs/migration/from-stylex.md), [From styled-components](https://kirana.style/docs/migration/from-styled-components.md), [From CSS Modules](https://kirana.style/docs/migration/from-css-modules.md), [A design system](https://kirana.style/docs/building/design-system.md)
- **Reference**: The API, the command line, and every diagnostic with its code. [API](https://kirana.style/docs/reference/api.md), [CLI](https://kirana.style/docs/tooling/cli.md), [Diagnostics](https://kirana.style/docs/tooling/diagnostics.md)
- **Project**: Where Kirana stands, what comes next, and how to help. [Status](https://kirana.style/docs/project/status.md), [Roadmap](https://kirana.style/docs/project/roadmap.md), [Contributing](https://kirana.style/docs/project/contributing.md)

## A first look

A card, as you would write it, and what the compiler in this repository made of
it when this site was built. Nothing under CSS or Classes is written by hand:

<!-- ::example name="compile-card" -->

Each declaration became one class, and the `sx` prop became `className`. Nothing
of Kirana is left at runtime.

## Works with your framework

React, Next.js, vinext, React Router, TanStack Start, Gatsby, Remix, Waku, Vike, Docusaurus, Preact, Solid, SolidStart, Vue, Nuxt, VitePress, Svelte, SvelteKit, Astro, Qwik, Angular, Ember and Meteor; server templates in Laravel, Symfony, Rails, Phoenix and AdonisJS; desktop and
mobile apps on Electron, Tauri, Electrobun and Capacitor; or no framework at all, on Vite, Rolldown, webpack, Rspack, Rsbuild, Parcel, Bun and esbuild, or Angular's CLI. Each has a complete
install guide, and each is built and checked in a browser on every change:
**[pick yours](https://kirana.style/docs/frameworks/overview.md)**.

## What it gives you

- **Typed styles.** Ordinary objects with camelCase CSS property names and real
  values, not a string vocabulary you have to learn. TypeScript checks the names;
  the compiler checks the values ([what it catches, and what it does
  not](https://kirana.style/docs/styling/styles.md#what-the-compiler-checks)).
- **Conditions inside values.** `{ base: x, ":hover": y }` reads in the order it
  applies, instead of scattering `hover:` prefixes across a class list.
- **Predictable precedence.** A stated ladder decides which value wins, and the
  `ambiguous-precedence` diagnostic tells you when two values could both apply.
- **Tokens and themes.** Design tokens compile to constants or custom properties,
  and every colour can be a `light-dark()` pair, so dark mode needs no variant.
- **Real diagnostics.** 55 checks with codes, severities and help text, from
  unknown properties to a component that forgets to pass `sx` on.
- **Written well by agents.** The [agent skills](https://kirana.style/docs/project/agent-skills.md) teach
  a coding agent the rules. `kirana-style check --format json` answers it with
  codes, `kirana-style trace` says which value wins and why, and
  `kirana-style export` lists the tokens that exist.

## The family

[Kirana UI](https://ui.kirana.style/docs) is shadcn/ui's design system on your framework and
your headless library, every style compiled by Kirana and installed with
[`kirana-style ui`](https://kirana.style/docs/tooling/components.md). [Kirana Primitives](https://ui.kirana.style/docs/primitives)
are headless parts that are the same on every framework, checked state by state:
a library of their own, not built on Kirana, which Kirana UI uses as one of its
bases and whose states [`@kirana-style/states`](https://kirana.style/docs/styling/states.md) types.

## What it is not

Kirana is not a utility-class framework, and it does not generate CSS in the
browser. It does not try to style markup you do not render: the compiler works on
the source it can see.

> [!NOTE] Before 1.0
> Kirana is on npm and follows semantic versioning: before 1.0, a minor version
> may change the API, and its release notes say how to move. Every page tells you
> what works today.
