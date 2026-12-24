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

## The rules that cause real bugs

1. **Conditions go inside the value.** `color: { base: "black", ":hover": "blue" }`, never a
   top-level `":hover": { ... }` key (`unknown-condition`). At-rules too:
   `fontSize: { base: "1rem", [media("(min-width: 48rem)")]: "1.25rem" }`.
2. **A later style replaces the entries it names, not the whole property.** `sx={[a, b]}` merges per
   property _and_ condition. A caller's `alignSelf: "auto"` replaces the base entry and keeps the
   component's `'[data-orientation="vertical"]'` one. To win there too, write it under that condition,
   or clear the property first: `{ "*": null, base: "auto" }`. Omitting a key keeps it; `null` removes
   it.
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
   (the table under "Where new things go"). A key is checked; an attribute string is not:

   | Written as              | `kirana-style check` | `tsc`                     | ESLint |
   | ----------------------- | -------------------- | ------------------------- | ------ |
   | `[Switch.Root.chekced]` | error                | error ("Did you mean …?") | error  |
   | `"[data-chekced]"`      | passes               | passes                    | passes |

   A component `ui add` installed for one design may hold attribute strings and literal sizes: it is
   written out for that design. A style of the project's own uses the keys and the scales.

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
   imports must resolve. The compiler reports what it cannot evaluate instead of guessing. A helper
   that computes a value is fine: default parameters, optional values, `in`, and `Object.entries`,
   `Object.fromEntries`, `.map()` with a callback written in place, and a function the helper takes,
   returns or writes inside itself, reading its parameters, all run at build time. A whole
   style built from data (`css(Object.fromEntries(rows))`) is `not-evaluable`: write the
   declarations out. So is a call of a helper whose every `return` is an object, when its body is
   more than one `return` or calls a string method (`.split()`): the error names where it stopped,
   as a `dynamic-spread` of such a call does.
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

## What the compiler does not catch

`check` passing means every property, condition, token, state key and relation exists, every length
has its unit and every value fits its property's grammar. It does not mean the style is the one
meant. An unknown keyword is a warning only where the property takes a fixed list of keywords
(`display: "flx"`, `unknown-keyword`); in a property that also takes names of your own
(`transitionProperty: "opactiy"`, `animationName`, `gridArea`) any word is valid CSS and passes. A
nested `prefers-color-scheme` query compiles; only the lint plugin flags it. So after `check`, read
the result with `trace` (step 5) and in the browser before calling a style done.

## The loop

Run the CLI through the project's package manager (`npx kirana-style …`, `bunx kirana-style …`); the
command is `kirana-style`, never a bare `kirana` (npm does not give out that name). Exit code 1 means
an error diagnostic, 2 a bad configuration or argument.

0. **Setting a project up:** `npx kirana-style@latest init --dry-run` prints every change as a diff
   (the adapter, the config, the stylesheet import) without writing; run it without `--dry-run` once
   the user agrees, and `--install` only when they want the install run for them. Then
   `kirana-style doctor`.
1. **Learn the project first.** `kirana-style export` prints the design system as JSON: every token with
   its value and file, themes, recipes with their variants and options, relations, keyframes,
   `positionTry`, `viewTransition` and `counterStyle` names (`--definitions` adds what each exported style
   and recipe evaluates to, with each entry's keys and value as written). Use the tokens and recipes that exist instead of inventing values. `kirana-style doctor` says whether the engine, packages and wiring are right.
2. **Write the style** with the API below. Look up a signature in `references/api.md`.
3. **Check it.** `kirana-style check src` prints every diagnostic as a severity mark (`×` error,
   `⚠` warning, `☞` info) and `KRN1234 name: message`, with the location and a `help:` line
   (infos in unedited components from a registry are one count unless `--all-infos`);
   `--format json` gives you
   `{ code, name, severity, file, line, column, endLine, endColumn, span, message, help, href }`
   to act on (`href` is the code's row in the reference), and `--max-warnings 0` fails on any warning. For a misspelt name, `help` is the fix: the
   nearest valid property, condition, token, recipe variant or keyword (``did you mean `color`?``);
   apply it and check again. Fix every error; `references/diagnostics.md` explains each code. In
   CI, `--format github` annotates each line of the pull request. Do not silence a
   warning by re-levelling it in config unless the user agrees. In a monorepo, run it from the root
   over every app's sources: each path reads its nearest `kirana.config.*`.
4. **Lint.** If the project has `@kirana-style/eslint-plugin` (ESLint or Oxlint) or
   `@kirana-style/biome-plugin` (Biome), run its linter; `references/lint.md` lists the rules.
5. **When it compiles but looks wrong:** `kirana-style trace src/card.tsx:12 padding` prints every
   candidate value for that property at that line, the winner, and the precedence step that decided
   it. Give it the line the style is on; the property may be `paddingTop` or `padding-top`. It
   answers from the compiled result, so trust it over reading the source. `--format json` answers
   several `file:line property` pairs in one run, each entry with its conditions by kind, its layer
   and the ladder step: read that rather than parsing the text. Then compare **computed styles** in
   the browser, not screenshots, in both colour schemes.
6. **After a refactor, or before adding a token:** `kirana-style analyze src` reports the stylesheet by
   layer, the most reused atoms, what each module costs, values bridged to runtime, and tokens
   nothing reads (`--json` for all of it). Delete the dead tokens; a bridged value that could be a
   finite set is a candidate for rule 7 (prefer a finite set).
7. **When it looks like a Kirana bug:** `kirana-style doctor --report` writes `kirana-report.md`, a redacted
   issue body (versions, environment, diagnostics by code, configuration; no source text, no paths
   or user names). Add `--trace file:line property` for the trace. Ask the user before filing it.

## Where new things go

| You need                                   | Write                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Styles for a component                     | `const styles = { root: css({...}), title: css({...}) }` after the imports, named by part                                                                                                                                                                                                                                                                                                                                                   |
| Variants (size, tone) and slots            | `recipe({ base, variants, compoundVariants, defaultVariants, slots? })`; static calls compile to class strings                                                                                                                                                                                                                                                                                                                              |
| A design value used twice                  | `defineTokens("space", { 4: "1rem" })`; colours as `light-dark()` pairs                                                                                                                                                                                                                                                                                                                                                                     |
| A token a theme or a subtree overrides     | `defineTokens(ns, values, { variable: true })`, then `defineTheme(tokens, overrides)`                                                                                                                                                                                                                                                                                                                                                       |
| Style by a parent's or sibling's state     | `const field = relation("field")`, `sx={field.anchor}` on the element whose state it is, `{ [field.within(":focus-within")]: ... }` on the reader (`parent()` for the direct parent)                                                                                                                                                                                                                                                        |
| Style by the element's own state           | the state as the key: `opacity: { '[data-disabled="true"]': 0.5 }`, never a read through its own anchor (`relation-read-on-anchor`)                                                                                                                                                                                                                                                                                                         |
| A headless library part's state            | its typed key, never a hand-written attribute: `import { Switch } from "@kirana-style/states/base-ui"`, then `{ [Switch.Root.checked]: ... }` (also `/react-aria`, `/ark-ui`, `/reka-ui`, `/bits-ui`, `/ng-primitives`, `/ui-sdk`, `/kirana-ui`, `/radix-ui`, `/headless-ui`, `/kobalte`, `/ariakit`, `/melt`, `/spartan-ng`, `/angular-aria`); a misspelt one is a type error, and the module's `exclusive` goes in `conditions.exclusive` |
| An attribute your component writes itself  | `css(own("data-side"), {...})`, when a library's states name the attribute too                                                                                                                                                                                                                                                                                                                                                              |
| A Kirana design system installed from npm  | `libraries: ["@acme/ui"]` in `kirana.config`, or its first `css()` throws in the browser                                                                                                                                                                                                                                                                                                                                                    |
| Style children from a parent               | `[select.descendant("svg")]: { ... }`; it ranks below the child's own styles                                                                                                                                                                                                                                                                                                                                                                |
| A media, container or supports query       | `[media("(min-width: 48rem)")]`, `[container("(min-width: 20rem)", "card")]`, `[supports("display: grid")]` inside the value                                                                                                                                                                                                                                                                                                                |
| An animation                               | `const spin = keyframes({ to: { rotate: "1turn" } })`, then `animationName: spin`                                                                                                                                                                                                                                                                                                                                                           |
| A value with a fallback for older browsers | `minHeight: firstThatWorks("100dvh", "100vh")`, preferred first                                                                                                                                                                                                                                                                                                                                                                             |
| Anchor-positioning fallbacks               | `const below = positionTry({ positionArea: "bottom" })`, then `positionTryFallbacks: \`${below}, flip-block\``                                                                                                                                                                                                                                                                                                                              |
| View-transition styles                     | `const slide = viewTransition({ old: {...}, new: {...} })`, applied as `sx={slide}` and passed as the class name to the framework's transition API; you set `viewTransitionName` per element                                                                                                                                                                                                                                                |
| List markers and counters                  | `const check = counterStyle({ system: "cyclic", symbols: '"✓"' })`, then `listStyleType: check` or `` content: `counter(step, ${check})` ``; `@font-face` and `@page` stay in a stylesheet                                                                                                                                                                                                                                                  |

In a bundler project the adapter compiles the styles: do not add `kirana-style build` or `dev` there.
Those two are for server templates and projects with no bundler.

`references/frameworks.md` has how `sx` is spelled in each framework (Vue `:sx`, Angular `[sx]`,
Ember's `sx` helper, server templates' `kirana(...)` helpers) and which package installs it.

## Components from a registry

When `kirana.config` has a `ui` key or the project has `kirana-style.lock.json`, install components
with the registry instead of writing them or copying their source:

```bash
npx kirana-style ui search dialog          # what the project's registries offer
npx kirana-style ui view dialog            # its files, dependencies and style modules
npx kirana-style ui add dialog --dry-run   # what it would write; then without --dry-run
```

`ui add` installs every item the component needs, points its imports at the project's aliases, and
runs `kirana-style check` on what it wrote. The installed files are the project's own, so edit them:
`ui diff` shows what changed since, and `ui update` brings the registry's changes in while keeping
yours. `init`, `ui add`, `ui update` and `ui preset` run the project's formatter on what they wrote, and formatting the files
later is fine too: a file the project's formatter only reformatted is kept and read as installed
(`~`), so never pass `--overwrite` for it, which replaces real edits (`!`). To move a project to
another base, run `kirana-style ui init --base <base>` again: it places every installed component on the new base. The commands come from `@kirana-style/registry`, a development dependency; a project
started from nothing uses `npx @kirana-style/registry init --template <name> <directory>`, the name
one of Kirana's examples, a registry's template (`@acme/vite-react--turbo`) or an archive's URL.
In a monorepo whose app's `kirana.config` has `ui: { workspace: "../../packages/ui" }`, run the
commands in the app: they install into that package, which the app imports by its package name
(`@workspace/ui/components/button`), never into the app's own `@/components`.
`kirana-style ui mcp` serves the same registries over the Model Context Protocol (searching and
viewing items, their files, the `add` command), for an agent that takes tools rather than a shell.
A base that needs a runtime the project is not on (a Solid 2 base in a Solid 1 project) is refused
by `ui init` with the reason: choose a base or a template that matches, do not force it.
The pointer cursor on buttons and right to left are attributes on `<html>`, `data-pointer` and
`dir="rtl"`, which `ui init --pointer --rtl` (or `ui preset <code> --pointer`) writes: never a
`cursor: "pointer"` in a component's styles, and never a physical property for right to left.

## What not to write

| Habit from elsewhere                                                 | In Kirana                                                            |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `className={cn("px-4", isActive && "bg-primary")}`                   | `sx={[styles.item, isActive && styles.active]}`                      |
| `cva(...)`                                                           | `recipe(...)`                                                        |
| `dark:bg-zinc-900`, `.dark &`, `@media (prefers-color-scheme: dark)` | a `light-dark()` colour token                                        |
| `":hover": { color: "blue" }` at the top level                       | `color: { base: ..., ":hover": "blue" }`                             |
| `!important`                                                         | a condition, or `{ "*": null, base: v }`; check `kirana-style trace` |
| `stylex.create`, `stylex.props`                                      | `css`, `sx` (or `styleProps` for installed components)               |
| `style={{ ... }}` for static values                                  | `css({ ... })`                                                       |
| `[&:not([class*='size-'])]` guards                                   | `select` blocks already rank below the child's own styles            |
| `backgroundColor: "oklch(0.21 0 0)"` in a component                  | a semantic token (`theme.primary`), declared once as a pair          |
| `transitionProperty: "transform"` beside `translate`                 | `transitionProperty: "translate"`                                    |
| `diagnostics: { "ambiguous-precedence": "off" }`                     | nest the winning condition inside the other                          |
| a shadcn component's source pasted into the project                  | `kirana-style ui add <item>`, when the project has a registry        |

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
