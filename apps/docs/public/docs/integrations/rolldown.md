# Rolldown
Source: https://kirana.style/docs/integrations/rolldown

Rolldown on its own does not bundle CSS, so the adapter writes the stylesheet
itself and your HTML links it. On Vite, which is Rolldown-backed and does bundle
CSS, use [the Vite plugin](https://kirana.style/docs/integrations/vite.md) instead. Tested by
`examples/rolldown-react`.



## 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/rolldown
```

## 2. Add the plugin

```ts file="rolldown.config.mjs"
import kirana from "@kirana-style/rolldown"
import { defineConfig } from "rolldown"

export default defineConfig({
  input: "src/main.tsx",
  output: { dir: "dist" },
  plugins: [kirana()],
})
```

With `rolldown --watch` or `watch()`, each rebuild compiles the modules that
read a changed file's tokens or relations again. An edited or deleted
`kirana.config.*`, or one that failed to load, opens the compiler again at the
next rebuild, which compiles every module. After creating a configuration where
there was none, restart the watch
([when the configuration changes](https://kirana.style/docs/config/file.md#when-it-changes)).

## 3. Link the stylesheet

Importing `@kirana-style/core/stylesheet.css` from a module gives you the stylesheet's
file name, `kirana.css` by default (`kirana({ fileName })` changes it); the
build writes it as `dist/kirana.css`.

```html file="index.html"
<link rel="stylesheet" href="/kirana.css" />
```

With `output.sourcemap` on, the build writes the stylesheet's map beside it, as
it writes the chunks' maps, and each rule maps to the key that wrote it
([debugging](https://kirana.style/docs/tooling/debugging.md#which-key-wrote-this-rule)).

## Options

```ts
kirana({
  // Where kirana.config.* and @kirana-style/core are found; the working directory by default.
  root: import.meta.dirname,
  // Overrides kirana.config.ts, key by key.
  config: { names: { prefix: "app" } },
  // Surface info-level diagnostics (bridged values, lowered targets) as warnings.
  reportInfo: true,
  // The stylesheet's file name in the output; kirana.css by default.
  fileName: "styles.css",
  // Keep the structured class names in a production build too.
  names: "hashed",
})
```

All are optional. A build writes short class names, as
[the Vite plugin's](https://kirana.style/docs/integrations/vite.md#dense-names) production build does
(`names: "dense"`, the default unless the project has a class map);
`names: "hashed"` keeps the structured names.

## Next

- [Styles](https://kirana.style/docs/styling/styles.md) and [conditions](https://kirana.style/docs/styling/conditions.md).
- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
