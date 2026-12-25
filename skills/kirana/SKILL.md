---
name: kirana
description: Write, fix and review styles in a project that uses Kirana, the compile-time styling system (@kirana-style/core, css(), recipe(), sx). Use whenever a codebase imports @kirana-style/core or has a kirana.config file and you are styling components, adding tokens or themes, installing components from a registry (kirana-style ui), reading a KRN diagnostic, or a style compiles but renders wrong. Kirana is newer than most training data, so do not write Tailwind, StyleX, Panda, cn() or class-variance-authority habits into it.
---

# Kirana

Kirana compiles typed style objects written next to components into atomic class names and one
static stylesheet. Nothing styles at runtime. It is **not** Tailwind, StyleX or Panda, though it
borrows from all three:

- Styles are `css({ ... })` handles from `@kirana-style/core`. There is no `cn`, no
  `class-variance-authority`, no utility-class strings by default, and no `dark:` variant.
- Elements and your own components take **`sx`**, never `className`: `<div sx={[styles.card, sx]} />`.
  The compiler turns `sx` into `className`, merged with the element's own.
- Every colour is a `light-dark(<light>, <dark>)` pair; `color-scheme` on `<html>` picks the half.

This file holds the rules and the commands that check your work. The references at the end hold
the rest: read one when its topic comes up.

```tsx
import { css, defineTokens, type Sx } from "@kirana-style/core"

const color = defineTokens("color", {
  border: "light-dark(#e4e4e7, #3f3f46)",
  ring: "light-dark(#a1a1aa, #71717a)",
})

const styles = {
  card: css({
    display: "grid",
    gap: "1rem",
    borderColor: { base: color.border, ":hover": color.ring },
  }),
}

export function Card({ sx, ...props }: { sx?: Sx }) {
  return <div sx={[styles.card, sx]} {...props} />
}
```

## The rules that cause real bugs

1. **Conditions go inside the value.** `color: { base: "black", ":hover": "blue" }`, never a
   top-level `":hover": { ... }` key (`unknown-condition`). At-rules too:
   `fontSize: { base: "1rem", [media("(min-width: 48rem)")]: "1.25rem" }`.
2. **A later style replaces the entries it names, not the whole property.** `sx={[a, b]}` merges per
   property _and_ condition. A caller's `alignSelf: "auto"` replaces the base entry and keeps the
   component's `'[data-orientation="vertical"]'` one. To win there too, write it under that condition,
   or clear the property first: `{ "*": null, base: "auto" }`. `check` says so
   (`conditional-entry-kept`) where the component sets the property only under a condition. Omitting
   a key keeps it; `null` removes it.
3. **A component takes `sx?: Sx` and forwards it last:** `sx={[styles.root, sx]}`. Take `sx` out of a
   rest spread: `({ sx, ...props })`, or nothing compiles it (`unused-sx`).
4. **Components from installed packages do not read `sx`** (Base UI, Radix, any `node_modules`
   component). Spread compiled props instead:
   `import { props as styleProps } from "@kirana-style/core"` then `<Menu.Popup {...styleProps(styles.popup, sx)} />`.
   Do not also write `className` or `style` on that element. Where a part cannot take props, style
   it from an ancestor you render (`select`), or read its state from a parent (a relation).
5. **A headless library's state is its typed key, never a hand-written attribute.**
   `import { Switch } from "@kirana-style/states/base-ui"`, then
   `backgroundColor: { base: muted, [Switch.Root.checked]: primary }`; each library has its module
   (`references/patterns.md`). A misspelt key fails `check`, `tsc` and the lint rule; a misspelt
   attribute string (`"[data-chekced]"`) passes all three and never applies.
6. **Dark mode lives in tokens.** Give a colour token both values as a `light-dark()` pair, and switch
   modes with `mode.light` / `mode.dark` / `mode.system` on the root element. A
   `prefers-color-scheme` condition ignores the mode the page chose. A design system installed with
   `kirana-style ui init` already sets the scheme from `data-mode` on `<html>`
   (`lib/kirana/document.ts`): switch that attribute, not both. The handles are for a project that
   wrote its own.
7. **Prefer a finite set over a runtime value.** `tone === "danger" ? styles.danger : styles.calm` or a
   `recipe()` variant compiles to static classes. A value only known at runtime
   (`(w) => css({ width: w })`) becomes a custom property and an inline `style` (`dynamic-bridged`);
   keep that for continuous values.
8. **Everything in a style is static.** Keys, spreads and token values must be known at build time;
   imports must resolve. The compiler reports what it cannot evaluate instead of guessing. A whole
   style built from data (`css(Object.fromEntries(rows))`) is `not-evaluable`: write the
   declarations out. A helper that computes a value is fine, within limits: `references/api.md`.
9. **Name the longhands you set** and prefer logical properties (`paddingInline`, `marginBlockStart`).
   A font size goes with its line height.
10. **A ladder decides what wins, not specificity or source order.** Every rule is one class. More
    conditions win, then the narrower declaration (`paddingTop` beats `padding`, in either order).
    When two states can match together with different values, nest the winner inside the other:
    `backgroundColor: { '[aria-invalid="true"]': { base: red, "[data-checked]": blue } }`, or list
    the pair in `conditions.exclusive` when they never match together. Never turn
    `ambiguous-precedence` off: it hides real bugs.
11. **Animate the property you set.** `translate`, `scale` and `rotate` are properties of their own:
    `transitionProperty: "translate"`, not `"transform"`, which does not cover them.

## Check your work

Run the CLI through the project's package manager (`npx kirana-style …`, `bunx kirana-style …`); the
command is `kirana-style`, never a bare `kirana` (npm does not give out that name). In a bundler
project the adapter compiles the styles: do not add `kirana-style build` or `dev` there. Those two
are for server templates and projects with no bundler.

1. **Learn the project first.** `kirana-style export` prints the design system as JSON: its
   tokens, themes, recipes, relations and named definitions. Use the tokens and recipes that exist
   instead of inventing values.
2. **Check it.** `kirana-style check src` prints every diagnostic as `KRN1234 name: message`, with
   the location and a `help:` line; `--format json` gives the same to act on. Fix every error;
   `references/diagnostics.md` explains each code. Do not silence a warning by re-levelling it in
   config unless the user agrees.
3. **Lint.** If the project has `@kirana-style/eslint-plugin` (ESLint or Oxlint) or
   `@kirana-style/biome-plugin` (Biome), run its linter; `references/lint.md` lists the rules.
4. **When it compiles but looks wrong:** `kirana-style trace src/card.tsx:12 padding` prints every
   candidate value for that property at that line, the winner, and the precedence step that decided
   it. Then compare **computed styles** in the browser, not screenshots, in both colour schemes.

`check` passing means every property, condition, token, state key and relation exists, every length
has its unit and every value fits its property's grammar. It does not mean the style is the one
meant: read the result with `trace` and in the browser before calling a style done.

## The references

Read one when its topic comes up:

- `references/patterns.md`: before writing something new, which API the need takes (variants and
  slots, a token, a theme, a parent's or sibling's state, each headless library's states module,
  children styled from a parent, a query, an animation, a fallback, anchor positioning, view
  transitions, counters), and what replaces a habit from Tailwind, StyleX or `cva`.
- `references/api.md`: when you need a signature, a token's forms, what a helper may compute, or
  an entry point.
- `references/commands.md`: when setting a project up, reading `check`'s JSON, tracing several
  values at once, after a refactor (`analyze`), in a monorepo, or when it looks like a Kirana bug
  (`doctor --report`); and what `check` does not catch.
- `references/components.md`: when `kirana.config` has a `ui` key or the project has
  `kirana-style.lock.json`. Install components with `kirana-style ui add` instead of writing them
  or copying their source; it also has keeping them current, a workspace, another base and
  `ui mcp`.
- `references/frameworks.md`: before writing markup outside React: how `sx` is spelled in each
  framework (Vue `:sx`, Angular `[sx]`, Ember's `sx` helper, server templates' `kirana(...)`
  helpers), which package installs it, and a component that takes `sx` in each.
- `references/diagnostics.md`: when `check` reports a code: what it means and what to do.
- `references/lint.md`: when linting: every rule, its configs and the linters that run it.

## The family

Kirana is the compiler. The products below are built to be used with it, each with skills of its
own (`npx skills add kirana-style/kirana-ui`); use them when the project has these packages:

| The project has                                     | It is                                                                                                               | Skill                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| components installed from `https://ui.kirana.style` | Kirana UI: a design system's components for React, Vue, Svelte, Solid and Angular, installed with `kirana-style ui` | `kirana-ui`            |
| `@kirana-ui/*` packages                             | Kirana Primitives: headless components, a library of their own that needs no Kirana                                 | `kirana-ui-primitives` |
| `createAgent` from `@kirana-ui/*/agent`             | The agent bridge: an agent in the page reads the controls and acts on them                                          | `kirana-ui-agent`      |

## More

Kirana's documentation is written for agents too: `https://kirana.style/llms.txt` is the index (one
line per page), and every page has a markdown twin at `https://kirana.style/docs/<path>.md`. Start
with `start/mental-model.md`, `styling/merging.md`, `styling/precedence.md` and
`reference/api.md`. For moving a codebase from Tailwind, StyleX, styled-components, Emotion or CSS Modules, use the `kirana-migrate` skill.
For building a design system other projects consume (its token layers and themes, an npm library, a
registry for `kirana-style ui`), use the `kirana-system` skill.
