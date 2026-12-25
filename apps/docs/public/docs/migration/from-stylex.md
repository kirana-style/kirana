# Migrating from StyleX
Source: https://kirana.style/docs/migration/from-stylex

If you write StyleX today, most of your styles are already Kirana styles: both
systems put typed style objects next to components and conditions inside values,
so the mapping below is close to mechanical. The differences that matter are in
merge semantics and in what the compiler checks.

## The mapping

Four names carry most of a StyleX codebase; the table after them has the rest.

<!-- ::figure-stylex -->

| StyleX                               | Kirana                                                    |
| ------------------------------------ | --------------------------------------------------------- |
| `stylex.create({ … })`               | `css({ … })` per style, or an object of handles           |
| `stylex.props(a, b)`                 | `props(a, b)`, or `sx={[a, b]}` on your own elements      |
| `stylex.defineVars({ … })`           | `defineTokens(namespace, { … }, { variable: true })`      |
| `stylex.defineConsts({ … })`         | `defineTokens(namespace, { … })`                          |
| `stylex.createTheme(vars, { … })`    | `defineTheme(tokens, { … })`                              |
| `stylex.keyframes({ … })`            | `keyframes({ … })`                                        |
| `stylex.firstThatWorks(a, b)`        | [`firstThatWorks(a, b)`](https://kirana.style/docs/styling/fallbacks.md)         |
| `stylex.positionTry({ … })`          | [`positionTry({ … })`](https://kirana.style/docs/styling/anchor-positioning.md)  |
| `stylex.viewTransitionClass({ … })`  | [`viewTransition({ … })`](https://kirana.style/docs/styling/view-transitions.md) |
| `stylex.when.hover` and markers      | [`relation()`](https://kirana.style/docs/styling/relations.md)                   |
| `default:` inside a value            | `base:`                                                   |
| `@media (…)` as a key inside a value | the same, or `[media("…")]`                               |

## The difference that bites

In StyleX, `default: null` inside a variant means **"this variant sets nothing
here"**. In Kirana, `base: null` **removes** a base value an earlier style set.

```tsx
// StyleX: "no default value for this variant"
{ color: { default: null, ":hover": "blue" } }

// Kirana: "delete any base colour that was set before me"
{ color: { base: null, ":hover": "blue" } }
```

A codemod cannot tell which you meant, so it does not try. Port these by hand:
if the intent was "nothing here", **omit the key**.

## What Kirana has that StyleX does not

The mapping above is close to one-to-one because both systems share a premise.
These are the things that have no StyleX counterpart, and between them they are
most of the reason Kirana exists.

**A stated precedence ladder, and a tool that reads it back.** StyleX offers two
modes (later-wins and property-specificity), and neither reproduced what the
Tailwind components needed. Kirana has one ladder, and `kirana-style trace file:line
property` prints every candidate declaration, the winner, and the step that
decided it.

**Ambiguity is reported.** When two values could both apply and nothing orders
them, the compiler says so (`ambiguous-precedence`) instead of silently picking.
`conditions.exclusive` is how you tell it that a library never sets two
attributes together.

**A diagnostics catalogue.** 56 codes with stable names, severities and help
text, and a configuration key to re-level the non-errors. StyleX reports
compilation failures; it does not have a catalogue you can suppress, raise, or
look up.

**Relations are declared and checked.** `relation("field")` gives you an anchor
and five reads, and the compiler errors when a relation is read but never
anchored (`relation-without-anchor`) or anchored in a position that cannot match
(`relation-placement`). StyleX's `when.*` with marker classes compiles either
way, and a mis-placed marker is a rule that silently never fires.

**Contextual styles have a layer of their own.** `select.descendant("svg")` lands
below element styles, so the target's own style always wins, with no hand-down
custom properties and no `:not([class*='size-'])` guards.

**`sx` is checked where it is used.** Passing it to a component that does not read
it is reported (`sx-on-external-component`), including one module away through a
rest spread, and a component that takes it and drops it gets `unused-sx`.

**Colour modes without plumbing.** Every colour is one `light-dark()` pair and
`mode.system` needs no JavaScript at all. StyleX needs a theme per mode and a
mechanism to switch it.

**Registered tokens.** A token declared with a `syntax` emits `@property`, so a
custom property can be animated and used as a keyframe key. The one exception is
the universal syntax `*`, inheriting, with no initial value: every custom property
already starts that way, so there is nothing to register and no rule is written.

**Layers you control.** `layers.before` / `layers.after` place your reset and
vendor CSS around Kirana's own layers, and nothing is emitted unlayered, including
custom-property assignments, which StyleX leaves outside any layer.

**A branch budget for dynamic values.** A finite set of runtime values compiles
to a class expression, an open value to a custom-property bridge, and exceeding
the budget is an error rather than a combinatorial explosion.

**Tailwind's vocabulary, if you want it.** [`@kirana-style/preset-scales`](https://kirana.style/docs/tokens/preset-scales.md)
is Tailwind v4's scales as tokens, and [utility strings](https://kirana.style/docs/styling/utilities.md)
(`sx="px-4 text-sm"`) compile to the same atoms as the object form. StyleX
leaves the vocabulary to you.

**Hosts and frameworks.** Adapters for Vite, Rolldown, webpack, Rspack, Rsbuild, Parcel, Bun and esbuild; `sx` in
React, Preact, Solid, Qwik, Vue, Svelte, Astro, Angular and Ember and every framework built on them (React, Next.js, vinext, React Router, TanStack Start, Gatsby, Remix, Waku, Vike, Docusaurus, Preact, Solid, SolidStart, Vue, Nuxt, VitePress, Svelte, SvelteKit, Astro, Qwik, Angular, Ember and Meteor); and
templates in Laravel, Symfony, Rails, Phoenix and AdonisJS, each with an example CI builds and checks. See
[frameworks](https://kirana.style/docs/frameworks/overview.md).

The longer argument, with the StyleX port's problems and what answers each, is
[Why Kirana](https://kirana.style/docs/start/why-kirana.md#what-stylex-got-right-and-what-kirana-adds).

## What StyleX has that Kirana does not

Fairness matters more than a feature list:

- **It is published, versioned and used in production** at Meta scale. Kirana is
  at a 0.x version.
- **A larger ecosystem**: community plugins, documentation, examples, articles and people who have
  already hit your problem.
- **A few helpers** have no direct equivalent, `stylex.when.descendant` and
  `stylex.when.anySibling` among them; write a `:has()` condition.
  `kirana-style migrate stylex` names each one it meets in its report.

If you need a styling compiler in production this quarter, StyleX is the
defensible choice. Kirana is worth it when predictability and diagnostics are the
thing you are missing.

## What else is different

**Precedence.** StyleX has two modes (later-wins and property-specificity), and
neither reproduced what the Tailwind components needed. Kirana has one
[ladder](https://kirana.style/docs/styling/precedence.md), and reports the cases it cannot order instead
of picking silently.

**Relations are declared.** StyleX's `when.*` and marker classes become a
`relation()` with an `anchor`, which the compiler then _checks_: a read with no
anchor is an error rather than a rule that never matches.

**Contextual styles have a layer.** `select.descendant("svg")` lands below element
styles, so a child that sets its own size keeps it, with no hand-down custom
properties and no guards.

**Everything is layered.** StyleX left custom-property assignments unlayered;
Kirana emits nothing outside its layers.

## The codemod

> [!TIP] Porting with a coding agent
> The [`kirana-migrate` skill](https://kirana.style/docs/project/agent-skills.md) gives an agent this
> page's process: the codemod and its report, the traps, and how to prove the
> port renders the same.

```bash
kirana-style migrate stylex src          # print the diff and the report
kirana-style migrate stylex src --write  # apply it
```

It makes the mechanical rewrites, renames `*.stylex.*` files with the imports
of them, and prints a report of everything it would not decide:

| StyleX                | Kirana                                                |
| --------------------- | ----------------------------------------------------- |
| `create`              | `css`                                                 |
| `defineVars`          | `defineTokens`                                        |
| `createTheme`         | `defineTheme`                                         |
| markers               | `relation`                                            |
| `{...stylex.props()}` | `sx`, or `{...styleProps()}` on a package's component |
| `stylex.types.*`      | a `syntax`                                            |

Inside a style, it writes what StyleX read in the way StyleX read it, so the port
renders the same:

- **A bare number gets the unit StyleX gave it.** `borderWidth: 10` becomes
  `"10px"`, and a duration's `150` becomes `"150ms"`.
- **Zero, and a number its property takes, stay as they are**, as in
  `lineHeight: 1.5`.
- **StyleX's own property names become the standard ones.** `marginHorizontal` is
  `marginInline` and `start` is `insetInlineStart`.
- **Its logical floats are standard too:** `float: "start"` is `"inline-start"`.
- **A fallback array becomes `firstThatWorks`.** In `["100vh", "100dvh"]` the
  later value wins where it works, so it is `firstThatWorks("100dvh", "100vh")`.
- **A theme value for dark mode becomes a mode object.**
  `{ default, "@media (prefers-color-scheme: dark)" }` is `{ light, dark }`, and
  the file's reads of it follow.
- **A condition block at the top of a style moves into each property it sets.**
  `":hover": { color }` joins `color` as `color: { base, ":hover" }`, the same CSS.
- **A typed value of `defineVars` becomes a registered token.**
  `stylex.types.length("4px")` is `{ value: "4px", syntax: "<length>" }`.

`{...stylex.props(a, b)}` takes the form the element reads:

- on an element, or a component of your own, `sx={[a, b]}`;
- on a component from an installed package, which never reads `sx`,
  `{...styleProps(a, b)}`: Kirana's `props`, imported under that name.

The command reads your project to tell the two apart: a package is what an import
resolves to under `node_modules`, and not one of the `libraries` Kirana compiles
with your code. A package's component re-exported through a file of your own
counts as yours, so give it the spread by hand.

It reports these and leaves them as written:

- **`!important`**, which Kirana never writes: its
  [ladder](https://kirana.style/docs/styling/precedence.md) orders every rule. Removing it changes what
  the rule beats, so check what it was overriding.
- **A selector Kirana takes no condition for**, such as `":autofill + label"`.
- **A Flow file**, which it cannot read. Strip its types first with
  `flow-remove-types`, then run it again.
- **A StyleX name it leaves in place**, such as `stylex.types.color` with a value
  for each colour scheme (a registered token takes one initial value), or StyleX
  imported under another name. The report gives its line, and the file keeps its
  StyleX import until you port it, so it still compiles.

## After the codemod

Work through the report, then let the compiler finish the job: `kirana-style check`
will find the relations without anchors, the components that swallow `sx`, and the
ambiguous pairs. Fix those and the port is done.
