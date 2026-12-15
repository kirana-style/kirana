---
title: esbuild
description: Kirana on esbuild, through a plugin that compiles styles and finishes the bundled CSS, on disk, in memory, in watch mode and when serving.
section: bundlers
order: 8
keywords: [esbuild, plugin, watch, serve, outputFiles]
---

# esbuild

esbuild writes CSS imported from an entry beside it (`main.css`), and the plugin
finishes it once every module has loaded, on disk or in `outputFiles` with
`write: false`. Tested by `examples/esbuild-react`.

<!-- ::npm-status -->

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/esbuild" -->

## 2. Add the plugin

```js file="build.mjs"
import kirana from "@kirana-style/esbuild"
import * as esbuild from "esbuild"

await esbuild.build({
  entryPoints: ["src/main.tsx"],
  bundle: true,
  outdir: "www",
  plugins: [kirana()],
})
```

With `context().watch()` and `serve()` the stylesheet follows every edit,
delivered by esbuild's live reload. Each rebuild hands the compiler the files
changed since the last one, so a style reads a token's new value, and an edited
`kirana.config.*` takes effect at the next rebuild
([when the configuration changes](/docs/config/file#when-it-changes)).

## Diagnostics

Warnings and errors are esbuild's own messages, placed in the file and line they
are about. esbuild prints them as its own, by its `logLevel`, and returns them in
`result.warnings` and `result.errors`, so tools built on esbuild show them too.
An error fails the build.

## 3. Import the stylesheet

```ts file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

With `sourcemap` set, the stylesheet's map goes into the map esbuild writes for
the CSS file, beside it or inline, and each rule maps to the key that wrote it
([debugging](/docs/tooling/debugging#which-key-wrote-this-rule)).

## Next

- [Styles](/docs/styling/styles) and [conditions](/docs/styling/conditions).
- [Every bundler](/docs/integrations/bundlers).
