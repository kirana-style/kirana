# Jest
Source: https://kirana.style/docs/integrations/jest

Jest runs no bundler, so Kirana is a transformer: it compiles a module's styles,
then hands it to the transformer you already use. Tests see the class names your
app ships; no stylesheet is written. Tested by `examples/jest-react`. With
Vitest, [the Vite plugin](https://kirana.style/docs/integrations/vite.md#vitest) does this already.



## 1. Install

```bash
npm install -D @kirana-style/jest
```

## 2. Add the transformer

```js file="jest.config.js"
export default {
  transform: {
    "\\.[jt]sx?$": ["@kirana-style/jest", { transformer: "babel-jest" }],
  },
}
```

## Caching

Jest caches a module by its own source. After changing tokens another module
reads, run Jest once with `--no-cache`.

## Next

- [Every bundler](https://kirana.style/docs/integrations/bundlers.md).
