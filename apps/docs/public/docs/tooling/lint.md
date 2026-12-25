# Lint
Source: https://kirana.style/docs/tooling/lint

`@kirana-style/eslint-plugin` reports what the compiler knows, where the code is
written, in the linter you already run.

Other styling lint plugins re-implement CSS validation in JavaScript, and drift from
the compiler they check. Kirana's rules read the compiler itself (the diagnostics,
the atoms each style compiles to, every token, how imports resolve), so lint and
build never disagree, and the plugin is mostly about the mistakes no compiler can
see: an override that silently loses, a forwarded `sx` in the wrong place, a class
that never reaches the DOM.

## Pick your linter

- [Oxlint](https://kirana.style/docs/tooling/lint.md#oxlint): jsPlugins
- [ESLint](https://kirana.style/docs/tooling/lint.md#eslint): Flat config
- [Biome](https://kirana.style/docs/tooling/lint.md#biome): GritQL plugins


Under Oxlint and ESLint the rules are the same objects, and so are their results:
the same reports at the same places, and the same fixed text. A test runs every
rule through both linters on each change. Biome cannot run JavaScript rules, so
it gets the five that need no compiler, rewritten as GritQL plugins.

<!-- ::figure-lint -->

### Oxlint

Through Oxlint's JavaScript plugins, at Oxlint's speed:

```jsonc
// .oxlintrc.json
{
  "jsPlugins": [
    { "name": "kirana", "specifier": "@kirana-style/eslint-plugin" },
  ],
  "rules": {
    "kirana/diagnostics": "error",
    "kirana/sx-last": "error",
    "kirana/no-conflicting-props": "error",
    "kirana/override-keeps-conditions": "error",
    "kirana/no-classname-on-sx": "error",
    "kirana/no-dark-variant": "warn",
    "kirana/no-unused": "warn",
  },
}
```

### ESLint

Flat config:

```js
// eslint.config.js
import kirana from "@kirana-style/eslint-plugin"

export default [kirana.configs.recommended]
```

### Biome

`@kirana-style/biome-plugin` carries the rules that need no compiler, as
[GritQL plugins](https://biomejs.dev/linter/plugins/):

- `sx-last`
- `no-conflicting-props`
- `no-dark-variant`
- `no-class-helpers`
- `use-logical-properties`, in neither preset

Its presets turn them on:

```jsonc
// biome.json
{
  "extends": ["@kirana-style/biome-plugin/recommended"], // or /strict
}
```


A test runs each of them through Biome and through its ESLint original, and the
reports (line, column and message) must match. Each message starts with the
rule's name, since Biome files every plugin diagnostic under `plugin`. The
presets name the rules as `./node_modules/@kirana-style/biome-plugin/rules/*.grit`,
because Biome resolves a plugin path from the project; in a workspace member
whose `node_modules` sits higher up, list the files from there in `plugins`.

A Biome plugin matches syntax: it cannot ask the compiler or read another file.
What the other rules would report reaches a Biome project two other ways:
`kirana-style check` in CI, as pull-request annotations, and the
[language server](https://kirana.style/docs/tooling/editor.md) in the editor:

```yaml
# .github/workflows/ci.yml
- run: npx kirana-style check src --format github --max-warnings 0
```


`no-unused` and `sort-properties` stay ESLint and Oxlint only: counting member
reads and ordering keys against the property table are beyond what GritQL can
express.

## The project root

The project root is the nearest `kirana.config.*` above the file being linted. In a
monorepo whose packages share a configuration, give the package its own
`kirana.config.ts` that exports it, or set `settings.kirana.root`. The project is
compiled once per lint run and each file once, however many rules ask; the native
engine must be installed, as for a build.

## Every rule at a glance

- [`kirana/diagnostics`](https://kirana.style/docs/tooling/lint.md#diagnostics) (recommended): Every compiler diagnostic, at the property
- [`kirana/sx-last`](https://kirana.style/docs/tooling/lint.md#sx-last) (recommended, autofix, also Biome): A forwarded sx that callers cannot override
- [`kirana/no-conflicting-props`](https://kirana.style/docs/tooling/lint.md#no-conflicting-props) (recommended, also Biome): className or style beside a styleProps() spread
- [`kirana/override-keeps-conditions`](https://kirana.style/docs/tooling/lint.md#override-keeps-conditions) (recommended, suggestions): A plain override that loses under [data-*]
- [`kirana/no-classname-on-sx`](https://kirana.style/docs/tooling/lint.md#no-classname-on-sx) (recommended): A class that never reaches the DOM
- [`kirana/no-unused`](https://kirana.style/docs/tooling/lint.md#no-unused) (recommended, suggestions): Styles and recipe options nothing applies
- [`kirana/no-dark-variant`](https://kirana.style/docs/tooling/lint.md#no-dark-variant) (recommended, also Biome): Dark mode the page's chosen mode never reaches
- [`kirana/sort-properties`](https://kirana.style/docs/tooling/lint.md#sort-properties) (strict, autofix): Property and condition order
- [`kirana/prefer-token`](https://kirana.style/docs/tooling/lint.md#prefer-token) (strict, suggestions): A literal that repeats a token
- [`kirana/finite-bridge`](https://kirana.style/docs/tooling/lint.md#finite-bridge) (strict): A runtime value that is really a variant
- [`kirana/no-class-helpers`](https://kirana.style/docs/tooling/lint.md#no-class-helpers) (strict, also Biome): clsx, tailwind-merge or cva joining class strings
- [`kirana/restricted-properties`](https://kirana.style/docs/tooling/lint.md#restricted-properties) (opt-in): Properties, or values of one, the project rules out
- [`kirana/use-logical-properties`](https://kirana.style/docs/tooling/lint.md#use-logical-properties) (opt-in, suggestions, also Biome): A left or right side a right-to-left page should mirror

## Configs

| Config        | What it holds                                                                   | Rules                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `recommended` | The problems: what the build reports, and what loses a style without any error. | `diagnostics`, `sx-last`, `no-conflicting-props`, `override-keeps-conditions`, `no-classname-on-sx`, `no-dark-variant`, `no-unused` |
| `strict`      | Everything in `recommended`, and the stylistic and advisory rules.              | `sort-properties`, `prefer-token`, `finite-bridge`, `no-class-helpers`                                                              |
| neither       | A project's own policy, turned on by the project.                               | `restricted-properties`, `use-logical-properties`                                                                                   |

Biome's presets have the same names and hold the rules it can run. A rule in
neither preset is turned on by name, and under Biome by listing its file:

```jsonc
// biome.json
{
  "extends": ["@kirana-style/biome-plugin/recommended"],
  "plugins": [
    "./node_modules/@kirana-style/biome-plugin/rules/use-logical-properties.grit",
  ],
}
```

## Rules

### `diagnostics`

Every [compiler diagnostic](https://kirana.style/docs/tooling/diagnostics.md), at the property it is
about, so a CI that only lints still fails on what the build would report. A Vue,
Svelte, Astro or Angular component's script is compiled as the build compiles it,
so a relation's anchor applied only in its template counts.
Warnings and errors by default; `{ "minimum": "info" }` adds the informational ones
and `{ "ignore": ["unresolved-import"] }` drops names.


Oxlint hands the rule a component's script blocks one at a time, and the
frameworks' ESLint parsers (`vue-eslint-parser` and its Svelte and Astro
counterparts) hand it the whole file. Either way each script block is compiled as
its own module, and a diagnostic is reported at its line in the file.

### `sx-last`

A component that forwards its caller's `sx` must put it last, or the styles after
it override the caller's, and the caller cannot tell why their style does not
apply. Autofix.

```tsx
<div sx={[styles.root, sx, active && styles.active]} /> // ✕
<div sx={[styles.root, active && styles.active, sx]} /> // ✓
```

A `className` handed down by a parent's `render` may follow it.

### `no-conflicting-props`

`className` or `style` written next to `{...styleProps(…)}` on one element: JSX
keeps the last one, so either the compiled styles or the attribute never reach
the DOM. Move those styles into a `css()` handle and pass it to the same call.

### `override-keeps-conditions`

The pitfall of coming from StyleX: StyleX replaced a whole property, Kirana
[merges per condition](https://kirana.style/docs/styling/merging.md). A plain value passed to a component
that sets the same property under an attribute condition keeps losing there:

```tsx
// Separator: alignSelf: { base: "stretch", '[data-orientation="vertical"]': "center" }
<Separator sx={css({ alignSelf: "auto" })} /> // ✕ still "center" when vertical
```

Two suggestions: set the value under the component's conditions too, or
`{ "*": null, base: "auto" }` to drop the component's entries. Interaction states
(`:hover`) are not reported: keeping a component's hover over your plain value is
usually what you want.

### `no-classname-on-sx`

`className` given to one of your components that takes `sx` and not `className`:
the class never reaches the DOM. A component that spreads the rest of its props
may pass it on, so it is not reported.

### `no-unused`

A style nothing applies: a key of a module-local styles object that no
`styles.<key>` reads, or a recipe option no call selects and no default names.
Exported objects and ones used whole are left alone, and so are Vue, Svelte and
Astro files, whose templates the linter does not see. Suggestion: remove it.

### `no-dark-variant`

Dark mode written the way other systems write it, which compiles without complaint
and which the page then ignores:

- A `prefers-color-scheme` condition in a style (a key of a style object, or a
  `media()` query) follows the operating system, not the mode the page chose, so a
  theme toggle that sets `color-scheme` never reaches it.
- A Tailwind `dark:` class left in a `className`, `class` or `sx` string names a
  class no stylesheet defines.

Put both values in a `light-dark()` [token](https://kirana.style/docs/tokens/themes-and-modes.md), which
follows `color-scheme`. A `matchMedia()` call outside a style is left alone. Also
under Biome.

```tsx
css({
  color: { base: "black", "@media (prefers-color-scheme: dark)": "white" },
}) // ✕
css({ color: color.foreground }) // ✓ light-dark(black, white)
```

### `sort-properties`

In `strict`. One order in every style object: layout, box, typography, visual, the rest, custom
properties, then nested blocks. A conditional value goes `base`, then at-rules,
relations, pseudo-classes and attributes: weakest to strongest, the order the
ladder applies them, so the source reads in cascade order. Order never changes
what Kirana compiles, so the fix is always safe; an object with a spread is left
alone. Autofix.

### `prefer-token`

In `strict`. A literal equal to a token's value (`color: "#0af"` where `color.brand` is
`#0af`) suggests the token, with its import, so a theme or a design change reaches
it.

### `finite-bridge`

In `strict`. A style factory whose value is bridged at runtime, such as
`(size) => css({ width: size })`, but only ever called with a few literals is a
variant in disguise. A recipe
variant compiles to static classes; the bridge costs a custom property and a
`style` attribute on every element.

### `no-class-helpers`

In `strict`. An import of a class-string helper:

- `clsx` and `classnames`, which join strings;
- `tailwind-merge`, which settles conflicts between them;
- `class-variance-authority`, which picks variants at runtime.

Joined class strings do not merge: two atoms for one
property both apply, and which wins depends on the stylesheet, not on the order
written. `cx` and `sx={[a, b]}` [merge per property](https://kirana.style/docs/styling/merging.md), and
[`recipe()`](https://kirana.style/docs/styling/recipes.md) compiles the variants `cva` would pick at
runtime. Also under Biome.

### `restricted-properties`

In neither preset: the list is the project's own. A property the options rule
out, or a literal value outside the ones it allows:

```js
// eslint.config.js
export default [
  kirana.configs.recommended,
  {
    rules: {
      "kirana/restricted-properties": [
        "error",
        {
          float: { reason: "Use flex or grid." },
          display: { values: ["flex", "grid", "none"] },
        },
      ],
    },
  },
]
```

A `float` then reports `float is ruled out in this project. Use flex or grid.`,
and a `display: "table"` reports
`display takes flex, grid, none in this project, not "table".`

A property is matched as written, so ruling out `margin` leaves `marginTop`
alone; list both to rule out a family. Every literal of a
[conditional value](https://kirana.style/docs/styling/conditions.md) is checked, in `css()` and in a
recipe's base and variants. A token or an expression passes: it is the design
system's own. ESLint and Oxlint only, since a Biome plugin takes no options.

### `use-logical-properties`

In neither preset. A side or a corner of the inline axis written physically:

```tsx
css({ marginLeft: "1rem" })
// marginLeft stays on the same side in right-to-left text;
// marginInlineStart follows the writing direction.
```

On a page that is also read right to left, `marginInlineStart` moves to the right
with the text, and `marginLeft` does not. The rule covers margins, paddings,
`left` and `right`, the side borders, the corner radii, and scroll margins and
paddings. Top, bottom and sizes are left alone: they change only in vertical
writing.

The rename is offered as a suggestion, never applied by `--fix`: the two
properties agree only in left-to-right text, so the change is yours to make. A
page that is only ever left to right loses nothing to physical sides, which is
why the rule is off until you turn it on. The compiler's own
[`mixed-logical-physical`](https://kirana.style/docs/tooling/diagnostics.md) warning stays on either
way: it reports a style that writes both kinds for one side. Also under Biome.

## This repository

The docs and demo apps lint themselves with `recommended`. Its first run found 19
ties the UI configuration had already declared impossible but that a tool run
inside `packages/ui` could not see, three real precedence ties, a shorthand that
could not be split, and 21 unused styles.
