# @kirana-style/rolldown

The Rolldown adapter for Kirana ([11-integrations](../../../../spec/11-integrations.md)).

```js
// rolldown.config.mjs
import kirana from "@kirana-style/rolldown"
import { defineConfig } from "rolldown"

export default defineConfig({
  input: "src/main.tsx",
  output: { dir: "dist" },
  plugins: [kirana()],
})
```

- **Transform.** Modules that mention `@kirana-style/`, an `sx` attribute, or a relation's read or
  `.anchor` are compiled; errors fail the build with the source line, warnings are printed. A watch rebuild re-runs the importers of changed
  tokens and relations, and after `kirana.config.*` was edited, deleted or failed to load, opens a new
  compiler session that compiles every module. A configuration created where there was none needs a
  restart.
- **Stylesheet.** Rolldown does not bundle CSS, so the plugin emits the finished stylesheet as
  `kirana.css` (`kirana({ fileName })` to change it) and importing `@kirana-style/core/stylesheet.css`
  yields that name. Link it from your HTML.

Options: `root` (default: the working directory), `config` (overrides `kirana.config.*` key by key),
`reportInfo` (reports `info` diagnostics such as `dynamic-bridged` as warnings), `fileName`, and
`names`: a build writes short class names (`"dense"`, the default unless the project has a class
map), and `names: "hashed"` keeps the structured ones. `@kirana-style/vite` is this plugin
plus Vite's dev server.
