# Preact
Source: https://kirana.style/docs/frameworks/preact

`sx` compiles to `class` (and a style attribute for values known only at
runtime). Kirana picks that up from the JSX import source in your `tsconfig.json`,
so there is nothing to configure. Tested by `examples/vite-preact`.



## 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/vite
```

## 2. Add the plugin

Kirana goes before the Preact plugin, so Preact only ever sees compiled JSX:

```ts file="vite.config.ts"
import kirana from "@kirana-style/vite"
import preact from "@preact/preset-vite"
import { defineConfig } from "vite"

export default defineConfig({ plugins: [kirana(), preact()] })
```

## 3. Point `jsxImportSource` at Preact, and type `sx`

```json file="tsconfig.json"
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "preact",
    "types": ["@kirana-style/core/preact"]
  }
}
```

Kirana reads it from this file and from what the file extends. Without a
`tsconfig.json`, set [`jsx: "preact"`](https://kirana.style/docs/reference/config.md) in
`kirana.config.ts` instead.

## 4. Import the stylesheet

```ts file="src/main.tsx"
import "@kirana-style/core/stylesheet.css"
```

## 5. Write a component

```tsx file="src/card.tsx"
import { css } from "@kirana-style/core"

const card = css({ padding: "1rem", borderRadius: "0.5rem" })
const wide = css({ width: "100%" })

export const Card = (props: { wide: boolean }) => (
  <div class="card" sx={[card, props.wide && wide]} />
)
```

A `class` already on the element is merged with the styles into the one `class`
it ends up with, and so is a `className`.

`props()` follows the same rule: it returns `{ class, style }`, so its result
spreads onto an element as it is, and the type entry types it that way. Read its
`class`, never its `className`.

## Next

- [Your first component](https://kirana.style/docs/start/first-component.md): a button with a hover state
  and a variant, and the CSS it compiles to.
- [Styles](https://kirana.style/docs/styling/styles.md) and [conditions](https://kirana.style/docs/styling/conditions.md).
- [The Vite plugin](https://kirana.style/docs/integrations/vite.md).
