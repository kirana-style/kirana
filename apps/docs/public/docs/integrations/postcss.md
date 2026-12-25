# PostCSS
Source: https://kirana.style/docs/integrations/postcss

`@kirana-style/postcss` replaces `@kirana;` (or the stylesheet entry's placeholder) with
the project's stylesheet. It compiles every script of the project, incrementally
by modification time, and reports project-wide diagnostics as PostCSS warnings.

It writes the stylesheet only: the scripts still need Kirana's compiler to turn
`css()` into class names. That is why it comes with a script step wherever it is
used: the loader in [Next.js on Turbopack](https://kirana.style/docs/frameworks/nextjs.md), the
transformer in [Parcel](https://kirana.style/docs/integrations/parcel.md).



## 1. Install

```bash
npm install -D @kirana-style/postcss postcss
```

## 2. Add the plugin

```js file="postcss.config.mjs"
export default { plugins: { "@kirana-style/postcss": {} } }
```

## 3. Mark where the stylesheet goes

```css file="app/globals.css"
@kirana;
```

When the host asks PostCSS for a source map, the stylesheet's own goes into it,
and each rule maps to the key that wrote it
([debugging](https://kirana.style/docs/tooling/debugging.md#which-key-wrote-this-rule)).

## Options

| Option       | Default               | What it does                                          |
| ------------ | --------------------- | ----------------------------------------------------- |
| `root`       | the working directory | Where `kirana.config.*` and the project are.          |
| `minify`     | on in production      | Write minified CSS.                                   |
| `reportInfo` | `false`               | Report info diagnostics (bridged values) as warnings. |

## Next

- [Next.js](https://kirana.style/docs/frameworks/nextjs.md), which uses it with Turbopack.
- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
