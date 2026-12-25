# Parcel
Source: https://kirana.style/docs/integrations/parcel

Parcel runs transformers in worker processes, with no step that sees every
module. So the work is split as for Next.js on Turbopack: a transformer rewrites
the styles in each script into class names, and the PostCSS plugin compiles the
whole project into the stylesheet. Tested on every change by `examples/parcel`,
built and on `parcel serve`.



## 1. Install

```bash
npm install @kirana-style/core
npm install -D @kirana-style/parcel-transformer @kirana-style/postcss postcss
```

## 2. Add the transformer

```json file=".parcelrc"
{
  "extends": "@parcel/config-default",
  "transformers": {
    "*.{js,mjs,jsx,ts,tsx}": ["@kirana-style/parcel-transformer", "..."]
  }
}
```

## 3. Add the PostCSS plugin and mark the stylesheet

```json file=".postcssrc"
{ "plugins": { "@kirana-style/postcss": {} } }
```

```css file="src/kirana.css"
@kirana;
```

Link that stylesheet from your HTML, as any other.

## Next

- [PostCSS](https://kirana.style/docs/integrations/postcss.md), and its options.
- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
