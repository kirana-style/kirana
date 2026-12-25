---
title: Vite
description: "The @kirana-style/vite plugin: its options, the stylesheet entry, hot updates and the built asset."
section: bundlers
order: 2
keywords:
  [
    vite,
    rolldown,
    plugin,
    hmr,
    stylesheet,
    build,
    vitest,
    browser mode,
    waitForStyles,
  ]
---

# Vite

`@kirana-style/vite` is the adapter for Vite 8 and Rolldown. It owns a compiler session,
compiles the modules that carry styles, serves the stylesheet in development and
writes it in a build.

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"

export default defineConfig({
  plugins: [kirana(), react()],
})
```

**Order matters.** Kirana runs `pre`, before the framework plugin, so React (or
anything else) only ever sees compiled JavaScript.

## Options

```ts
kirana({
  // Overrides kirana.config.ts, key by key.
  config: { names: { prefix: "app" } },
  // Surface info-level diagnostics (bridged values, lowered targets) in the terminal.
  reportInfo: true,
  // Keep the structured class names in a production build too (below).
  names: "hashed",
})
```

All are optional, and most projects pass nothing: the plugin finds
`kirana.config.*` in the Vite root on its own, or beside `package.json` when the
Vite root is a folder of the package without one.

## Dense names

A production build replaces the two hashes in every class name with codes of
one or two characters, assigned from the whole build: `k50-KFHz_D9ur` becomes
something like `k50-b_a`. This is `names: "dense"`, the default; `names: "hashed"`
keeps the structured names.

- **The development server keeps the hashed names.** So do the language
  server and `kirana-style trace`.
- **Only names the compiler wrote are renamed.** A string that merely looks like
  a class name, such as an example on a documentation page, is left alone. A
  token or keyframes name with a code is renamed wherever the bundle names it,
  as its declaration is.
- **The client and server bundles agree.** Both are renamed from one map, and
  the stylesheet with them.

Names can change between deploys in chunks whose source did not, so those
chunks are downloaded again; `names: "hashed"` avoids that. See
[dense names](/docs/building/output#dense-names) for what they save. A project
with a [class map](/docs/frameworks/server-templates), whose server-side helpers
read hashed names, keeps hashed names on its own; asking for `names: "dense"`
there is an error.

## Which modules it compiles

Script files only (TypeScript and JavaScript, with or without JSX, ES modules
included) outside `node_modules`, and only when the text contains one of:

- `@kirana-style/`;
- an `sx` attribute;
- a call of a relation's [read](/docs/styling/relations), `.within(` to `.nearest(`,
  which a module that imports a relation from another may hold alone;
- a relation's `.anchor`, which a component's script may hold alone when only its
  markup applies the anchor.

That prefilter is why adding Kirana to a large application does not slow the build
down in proportion to its size.

Markdown, HTML and other assets are never compiled, so `sx` written there does
nothing. Neither are the modules a plugin generates rather than reads from a file
(`virtual:` ids, and Rollup's null-prefixed ones), even when their id ends in a
script extension: they hold that plugin's code, never your styles.

## A dependency's CSS in a layer

`cssLayer(name, include)` puts a dependency's stylesheets in a cascade layer as
Vite loads them: every stylesheet whose path contains `include`, or matches it
when it is a regular expression. It is for a package that imports unlayered CSS
from JavaScript, where there is no import line to give a layer. Unlayered, a
theme's reset would beat every style you write.

```ts file="vite.config.ts"
import kirana, { cssLayer } from "@kirana-style/vite"

export default defineConfig({
  plugins: [kirana(), cssLayer("vendor", "some-theme/dist/")],
})
```

Then order the layer before Kirana's, `layers: { before: ["vendor"] }`
([layers](/docs/config/layers)). `@charset` and `@import` stay at the top of a
wrapped file, and an import without a layer of its own takes the same one.
[VitePress](/docs/frameworks/vitepress) uses it for its default theme.

## The stylesheet

Import the entry once, in your entry; a framework that renders the document as a
component imports it as a URL for its `<link>`:

```tsx
import "@kirana-style/core/stylesheet.css"
// or, for <link rel="stylesheet" href={kiranaCss} /> in a document component:
import kiranaCss from "@kirana-style/core/stylesheet.css?url"
```

- **In development** the plugin serves the live stylesheet and pushes updates
  over Vite's hot channel, so a style change restyles the page without a reload.
  A page that is still loading its modules on a cold start cannot take an
  update yet; when the stylesheet runs, it tells the server which one it holds,
  and the server sends a newer one. With `server.hmr: false` Vite delivers no
  update, so the server tells the page the stylesheet changed and the stylesheet
  fetches itself again ([Vitest](#vitest) below). Editing, creating or deleting
  `kirana.config.*` restarts the dev server, which compiles every module with
  the new configuration
  ([when the configuration changes](/docs/config/file#when-it-changes)). With
  CSS source maps on (`dev: { sourcemap: { css: true } }`), the stylesheet
  carries its map, and devtools name the property key behind each rule
  ([debugging](/docs/tooling/debugging#which-key-wrote-this-rule)).
- **In a build** it replaces the placeholder rule with the real stylesheet and
  renames the asset to a content hash. The chunk that imports the stylesheet is
  named after it too, and so are the chunks that import that one: when only the
  stylesheet changes, say a token's value, every file that names it gets a new
  name, so files under `/assets/` can be cached as immutable. One plugin serves
  every environment, and
  the stylesheet holds what has compiled when its build writes it. A framework
  that builds the client before the server (SolidStart) writes it before the
  modules only the server compiles: when the server build then needs styles the
  stylesheet lacks, the plugin warns. It names those modules, the files their
  styles come from that the client did not compile, and the module that imports
  the stylesheet: import those files there. With
  `build.sourcemap` on, the stylesheet gets its map as the chunks do: a
  `.css.map` file beside it, linked or (`"hidden"`) not, or inline
  ([debugging](/docs/tooling/debugging#which-key-wrote-this-rule)).

`kirana()` returns two plugins, which Vite flattens, so it is still one entry in
`plugins`. The second, `kirana:late`, runs after Vite's own: at the end of a build
for a stylesheet asset a framework adds after the first has filled the others
(Qwik does), and on a dev server to have the stylesheet report what it holds.

`?url`, `?raw` and `?inline` behave the way they do for any other Vite asset.

## Vitest

Vitest runs on Vite, so the plugin in your `vite.config` compiles the modules
your tests import, to the class names the app ships. In browser mode, import the
stylesheet in a setup file, as your app's entry does:

```ts file="vite.config.ts"
import { playwright } from "@vitest/browser-playwright"

export default defineConfig({
  plugins: [kirana(), react()],
  test: {
    setupFiles: ["./test/setup.ts"],
    browser: {
      enabled: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
})
```

```ts file="test/setup.ts"
import "@kirana-style/core/stylesheet.css"
```

Browser mode turns Vite's hot updates off, so a component a test imports
compiles after the page loaded the stylesheet, and no hot update can bring its
rules. The plugin tells the page the stylesheet changed, and the stylesheet
fetches itself again, a moment after the component's module compiled. Read a
style with an assertion that retries rather than right after mounting:

```ts file="row.test.ts"
import { expect, test } from "vitest"
import { page } from "vitest/browser"

test("the row wraps its items", async () => {
  const { mountRow } = await import("./row")
  mountRow(document.body)
  await expect.element(page.getByRole("list")).toHaveStyle({ flexWrap: "wrap" })
})
```

The page's stylesheet is replaced only when its text changed, so an update that
adds nothing does not restyle the page and cut a running transition short.

In a run without a browser (`jsdom`, `happy-dom`, `node`) there is no page to
restyle. A module that imports the stylesheet is compiled once and keeps that
result while the stylesheet grows.

## Waiting for the styles

Where a test reads a style itself, with `getComputedStyle`, a measurement or a
screenshot, a retrying assertion is no help. Wait for the stylesheet first:

```ts file="row.test.ts"
import { waitForStyles } from "@kirana-style/vite/client"
import { expect, test } from "vitest"

test("the row wraps its items", async () => {
  const { mountRow } = await import("./row")
  mountRow(document.body)
  await waitForStyles()
  const list = document.querySelector("ul")!
  expect(getComputedStyle(list).flexWrap).toBe("wrap")
})
```

`waitForStyles()` resolves once the page's stylesheet holds the rules of every
module the page had imported when you called it. The dev server has compiled
those rules by the time it answers an import, so the page asks it which
stylesheet is current and waits until it holds that one. That takes about one
round trip to the server, however many modules compiled, where a fixed pause
has to be long enough for the slowest one.

It works on any page of the dev server whose scripts import the stylesheet, with
hot updates on or off, so in an end-to-end test against `vite dev` as well.

- **It has no timeout.** Race it against one where a test needs one. It rejects
  when the stylesheet cannot be fetched.
- **It resolves at once where there is nothing to wait for:** in a build, and on
  a page that links the stylesheet as a URL instead of importing it from a
  script.
- **Call it after the import.** It waits for what the server had compiled when
  it was called, not for a module the page asks for later.

## A stylesheet of your own

Kirana's stylesheet keeps `light-dark()` as written. A stylesheet you write goes
through Vite's CSS minifier instead, and Vite's default `build.cssTarget` predates
that function, so the minifier rewrites it into switches on two custom properties
that nothing sets: colours that work in development vanish in production. Set the
target to Kirana's floor, {{fact:browser-floor}}, the first browsers with it:

```ts file="vite.config.ts"
export default defineConfig({
  build: { cssTarget: ["chrome123", "safari17.5", "firefox120"] },
})
```

## Diagnostics in the terminal

Errors fail the build; warnings print with their file, line and help text. Info
diagnostics are quiet unless you pass `reportInfo: true`, which is useful when you
want to see every runtime bridge in an application.

## Rolldown

Vite 8 is Rolldown-backed, and the plugin uses Rolldown's filters, so a
Rolldown-only setup works the same way.
