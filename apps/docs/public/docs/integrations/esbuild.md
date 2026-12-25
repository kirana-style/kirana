# esbuild
Source: https://kirana.style/docs/integrations/esbuild

esbuild writes CSS imported from an entry beside it (`main.css`), and the plugin
finishes it once every module has loaded, on disk or in `outputFiles` with
`write: false`. Tested by `examples/esbuild-react`.



## 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/esbuild
```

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
([when the configuration changes](https://kirana.style/docs/config/file.md#when-it-changes)).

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
([debugging](https://kirana.style/docs/tooling/debugging.md#which-key-wrote-this-rule)).

## Next

- [Styles](https://kirana.style/docs/styling/styles.md) and [conditions](https://kirana.style/docs/styling/conditions.md).
- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
