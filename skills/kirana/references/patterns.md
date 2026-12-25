# What to write

Which API a need takes, and what replaces a habit from another styling system. Signatures are in
`references/api.md`.

## Where new things go

What you need, then what to write:

- **Styles for a component:** `const styles = { root: css({...}), title: css({...}) }` after the
  imports, named by part
- **Variants (size, tone) and slots:**
  `recipe({ base, variants, compoundVariants, defaultVariants, slots? })`; static calls compile to
  class strings
- **A design value used twice:** `defineTokens("space", { 4: "1rem" })`; colours as `light-dark()`
  pairs
- **A token a theme or a subtree overrides:** `defineTokens(ns, values, { variable: true })`, then
  `defineTheme(tokens, overrides)`
- **Style by a parent's or sibling's state:** `const field = relation("field")`,
  `sx={field.anchor}` on the element whose state it is, `{ [field.within(":focus-within")]: ... }`
  on the reader (`parent()` for the direct parent)
- **Style by the element's own state:** the state as the key:
  `opacity: { '[data-disabled="true"]': 0.5 }`, never a read through its own anchor
  (`relation-read-on-anchor`)
- **A headless library part's state:** its typed key, never a hand-written attribute:
  `import { Switch } from "@kirana-style/states/base-ui"`, then `{ [Switch.Root.checked]: ... }`
  (also `/react-aria`, `/ark-ui`, `/reka-ui`, `/bits-ui`, `/ng-primitives`, `/ui-sdk`, `/kirana-ui`,
  `/radix-ui`, `/headless-ui`, `/kobalte`, `/ariakit`, `/melt`, `/spartan-ng`, `/angular-aria`); a
  misspelt one is a type error, and the module's `exclusive` goes in `conditions.exclusive`
- **An attribute your component writes itself:** `css(own("data-side"), {...})`, when a library's
  states name the attribute too
- **A Kirana design system installed from npm:** `libraries: ["@acme/ui"]` in `kirana.config`, or
  its first `css()` throws in the browser
- **Style children from a parent:** `[select.descendant("svg")]: { ... }`; it ranks below the
  child's own styles
- **A media, container or supports query:** `[media("(min-width: 48rem)")]`,
  `[container("(min-width: 20rem)", "card")]`, `[supports("display: grid")]` inside the value
- **An animation:** `const spin = keyframes({ to: { rotate: "1turn" } })`, then
  `animationName: spin`
- **A value with a fallback for older browsers:** `minHeight: firstThatWorks("100dvh", "100vh")`,
  preferred first
- **Anchor-positioning fallbacks:** `const below = positionTry({ positionArea: "bottom" })`, then
  `` positionTryFallbacks: `${below}, flip-block` ``
- **View-transition styles:** `const slide = viewTransition({ old: {...}, new: {...} })`, applied
  as `sx={slide}` and passed as the class name to the framework's transition API; you set
  `viewTransitionName` per element
- **List markers and counters:** `const check = counterStyle({ system: "cyclic", symbols: '"✓"' })`,
  then `listStyleType: check` or `` content: `counter(step, ${check})` ``; `@font-face` and `@page`
  stay in a stylesheet

## A state key against an attribute string

A key is checked; an attribute string is not:

| Written as              | `kirana-style check` | `tsc`                     | ESLint |
| ----------------------- | -------------------- | ------------------------- | ------ |
| `[Switch.Root.chekced]` | error                | error ("Did you mean …?") | error  |
| `"[data-chekced]"`      | passes               | passes                    | passes |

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
