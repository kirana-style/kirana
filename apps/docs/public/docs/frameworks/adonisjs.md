# AdonisJS
Source: https://kirana.style/docs/frameworks/adonisjs

Edge templates name styles with `kirana(…)`, a global `@kirana-style/adonis` registers;
the Kirana CLI writes the stylesheet and the class map into `public/kirana`. How
it fits together: [server templates](https://kirana.style/docs/frameworks/server-templates.md). Tested on
every change by `examples/adonisjs`, with a style edit checked on reload. An
Inertia front end uses [the Vite plugin](https://kirana.style/docs/integrations/vite.md) as usual.



## The fast way

In the project's root:

```bash
npx kirana-style@latest init
```

It adds the provider, the configuration and a style module, shows each as a diff,
and prints the install command.

## 1. Install

```bash
npm install @kirana-style/core @kirana-style/adonis
npm install -D kirana-style
```

## 2. Register the provider

```ts file="adonisrc.ts"
providers: [
  // …
  () => import("@kirana-style/adonis/provider"),
],
```

## 3. Name the style modules and write styles

```json file="kirana.config.json"
{
  "classes": {
    "modules": ["resources/styles"],
    "out": "public/kirana/classes.json"
  }
}
```

```ts file="resources/styles/app.styles.ts"
import { css } from "@kirana-style/core"

export const card = css({ padding: "1rem", borderRadius: "0.5rem" })
```

## 4. Run the CLI

```bash
npx kirana-style dev resources/styles --out public/kirana/kirana.css
```

## 5. Use it in Edge

```html file="resources/views/pages/home.edge"
<link rel="stylesheet" href="/kirana/kirana.css" />

<div class="{{ kirana('card', active && 'active') }}">…</div>
```

The global reads the class map again whenever `kirana-style dev` rewrites it.

## Next

- [Your first component](https://kirana.style/docs/start/first-component.md): a button with a hover state
  and a variant, and the CSS it compiles to.
- [Server templates](https://kirana.style/docs/frameworks/server-templates.md): merging and the limits.
