---
title: Debugging styles
description: Why doesn't my style apply? A short list, in the order worth checking.
section: tooling
order: 5
keywords: [debugging, troubleshooting, trace, not applying, devtools]
---

# Debugging styles

A style is not doing what you expect. In rough order of likelihood:

## 1 · Is the module compiled?

If `css()` runs in a module the compiler never saw, it throws with a message that
says exactly that. If you see the error, the fix is the adapter: `kirana()` must
be in the bundler's plugin list, and before the framework plugin.

## 2 · Is the element yours?

`sx` on a component from a package does nothing. The compiler warns
(`sx-on-external-component`), so check the terminal, and see
[styling other people's components](/docs/styling/external-components).

## 3 · Did a merge keep an entry you meant to replace?

The most common surprise: a later `color: "grey"` replaces only the base entry, so
an earlier `:hover` colour still applies. Write `{ "*": null, base: "grey" }` when
you mean "and nothing else"; [Merging](/docs/styling/merging) has the rule.

## 4 · Ask the compiler

```bash
kirana-style trace src/components/card.tsx:24 padding-top
```

It lists every candidate declaration for that property, marks the winner, and
names the ladder step that decided. If your value is not in the list at all, the
problem is upstream: the style is not on that element.

<!-- ::figure-trace -->

## 5 · Check the conditions

- A condition as a **top-level key** is an error, and the message says so.
- A state beats a breakpoint: that is the ladder, not a bug.
- A relation read needs its anchor on the element whose state you are reading.

## 6 · Look at the CSS

The stylesheet is plain CSS with one declaration per rule, so devtools tell you
the truth quickly: inspect the element, read the class list, and look for the
declaration. A class that is present but crossed out is a precedence question
(step 4, ask `trace`). A declaration that is missing entirely is a compile
question (check the terminal).

### Which key wrote this rule?

A class name carries no path, so on its own a rule in devtools says nothing about
where it came from. Turn on the stylesheet's source map and the Styles pane names
the file and line of the property key that wrote every rule (`color` in
`button.styles.ts`, not the `sx` that applies it), and opens it on a click. Nothing is added to your markup, and it works in every
browser's devtools.

The map follows your bundler's own source map setting, in development and in a
build alike, and is off until you turn that on:

| Where            | Turn on                                                   | The stylesheet's map                                                                                                             |
| ---------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Vite, dev server | `dev: { sourcemap: { css: true } }`                       | inline in the `<style>` Vite injects                                                                                             |
| Vite, build      | `build: { sourcemap: true }`                              | a `.css.map` file beside the stylesheet; `"hidden"` leaves out the comment that links it, `"inline"` puts the map in the comment |
| Rolldown         | `output: { sourcemap: true }`                             | `kirana.css.map`, the same three ways                                                                                            |
| webpack, Rspack  | a `devtool` with `source-map` in its name                 | written by `devtool`, as for any CSS file                                                                                        |
| esbuild          | `sourcemap: true` (or `"inline"`, `"external"`)           | inside the map esbuild writes for the CSS file                                                                                   |
| Bun              | `sourcemap: "linked"` (or `"inline"`, `"external"`)       | a `.css.map` file, as Bun writes a script's                                                                                      |
| PostCSS          | the host asks PostCSS for a map (its `map` option)        | inside the map PostCSS writes                                                                                                    |
| The CLI          | `kirana-style build --source-map` (or `dev --source-map`) | `kirana.css.map` beside the stylesheet                                                                                           |

```ts
// vite.config.ts
export default defineConfig({
  plugins: [kirana()],
  dev: { sourcemap: { css: true } },
  build: { sourcemap: true },
})
```

A map holds the text of every file it names, as a script's map does: publish it
only where you would publish your scripts' maps. Bun's dev server, Remix's
`stylesheet()` and the Angular builders serve the stylesheet without one.

Each rule maps to its own key: a `:hover` rule to its `":hover"` key, a recipe's
option to its key in the option. A class that several keys write maps to the
first of them by file path. A key built by code has no place of its own, and its
rule maps to the call that produces it instead. A token's declaration maps to its
entry in `defineTokens`; themes, keyframes and the other definitions map nowhere.

## 7 · Animations that do nothing

Transition the property you actually set: `translate`, `scale` and `rotate` are
not `transform`. See [animation](/docs/styling/animation).
