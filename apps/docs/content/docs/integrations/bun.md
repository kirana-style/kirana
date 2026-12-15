---
title: Bun
description: Kirana with Bun's bundler and dev server, through one plugin for Bun.build and bunfig.toml.
section: bundlers
order: 7
keywords: [bun, bun build, bunfig, dev server, plugin]
---

# Bun

Bun writes CSS imported from an entry next to it (`main.css`), and the plugin
finishes it once every module has loaded. Tested by `examples/bun-react`.

<!-- ::npm-status -->

## 1. Install

<!-- ::install packages="@kirana-style/core" dev="@kirana-style/bun" -->

## 2. Add the plugin

```ts file="build.ts"
import kirana from "@kirana-style/bun"

await Bun.build({
  entrypoints: ["./src/main.tsx"],
  outdir: "./dist",
  plugins: [kirana()],
})
```

For Bun's dev server (`bun ./index.html`), register it in `bunfig.toml`; there
the stylesheet follows every edit:

```ts file="kirana.ts"
import kirana from "@kirana-style/bun"

export default kirana()
```

```toml file="bunfig.toml"
[serve.static]
plugins = ["./kirana.ts"]
```

## 3. Import the stylesheet

```ts file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

## Limits

A `naming` pattern that hashes CSS assets keeps the placeholder's hash, and a
build with `write: false` keeps the placeholder, because there is no file to
finish.

Bun writes no source map for CSS. With `sourcemap` set, the plugin writes the
stylesheet's as Bun writes a script's, a `.css.map` file or the map inline
([debugging](/docs/tooling/debugging#which-key-wrote-this-rule)); the dev server
serves the stylesheet without one.

`Bun.build` reads `kirana.config.*` at every build, but the dev server reads it
once: restart it after editing the file
([when the configuration changes](/docs/config/file#when-it-changes)).

## Next

- [Styles](/docs/styling/styles) and [conditions](/docs/styling/conditions).
- [Every bundler](/docs/integrations/bundlers).
