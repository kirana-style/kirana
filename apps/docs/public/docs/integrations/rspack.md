# Rspack and Rsbuild
Source: https://kirana.style/docs/integrations/rspack

Rspack runs webpack's plugins unchanged, so Kirana's webpack plugin is its
plugin too; Rsbuild gets a one-line `pluginKirana`. Tested by
`examples/rsbuild-react` and `examples/rspack-react`.



## 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/rspack
```

## 2. Add the plugin



### Rsbuild

```ts file="rsbuild.config.ts"
import { pluginKirana } from "@kirana-style/rspack"
import { defineConfig } from "@rsbuild/core"
import { pluginReact } from "@rsbuild/plugin-react"

export default defineConfig({
  plugins: [pluginReact(), pluginKirana()],
})
```

### Rspack

```ts file="rspack.config.ts"
import { KiranaPlugin } from "@kirana-style/rspack"
import { defineConfig } from "@rspack/cli"

export default defineConfig({
  entry: { main: "./src/main.tsx" },
  // Rsbuild does this for you: CSS needs a module type.
  module: { rules: [{ test: /\.css$/, type: "css" }] },
  plugins: [new KiranaPlugin()],
})
```



## 3. Import the stylesheet

```ts file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

With a `devtool` that writes source maps, the stylesheet carries its map, which
Rspack writes as any CSS file's
([debugging](https://kirana.style/docs/tooling/debugging.md#which-key-wrote-this-rule)).

Under a dev server or a watch build, an edited or deleted `kirana.config.*`, or
one that failed to load, opens the compiler again at the rebuild it starts,
which compiles every module. After creating a configuration where there was
none, restart it
([when the configuration changes](https://kirana.style/docs/config/file.md#when-it-changes)).

## Next

- [Styles](https://kirana.style/docs/styling/styles.md) and [conditions](https://kirana.style/docs/styling/conditions.md).
- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
