---
title: The output
description: What the stylesheet looks like, how classes are named, and what determinism buys you.
section: building
order: 4
keywords: [output, css, atoms, class names, hashing, determinism, minification]
---

# The output

## One declaration per rule

```css
@layer kirana.atoms {
  .k5P_23ai {
    display: flex;
  }
  .kJ_1O3s {
    gap: 0.75rem;
  }
  .k44_MaxI {
    background-color: light-dark(oklch(0.21 0 0), oklch(0.92 0 0));
  }
}
```

Every rule is one class with one declaration, at specificity (0,1,0), shared by
every module that writes that declaration ([why](/docs/start/how-it-works#the-pipeline)).

One declaration can still reach several rules (the same colour under `:hover`,
under an attribute and at rest), and there the writer gives one rule all three
selectors:

```css
.k5P_u3uh,
.k5P-KFHz_u3uh:where(:hover),
.k5P-Ikox_u3uh:where(:focus) {
  display: block;
}
```

It does that only when no rule in between decides the same property, because
inside the layer the order of the rules **is** the
[precedence ladder](/docs/styling/precedence). A merge that could move a rule past
a competing declaration is not taken.

Within one property and condition set, an element only ever gets one value, so
the order of those rules is free. Apart from the two that share a rule with a
neighbour, they go by value, which puts `padding: 1rem` next to `padding: 1.5rem`
and compresses better than the order of their hashes.

## Class names

<!-- ::figure-class-name -->

A name is `{prefix}{property code}[-{target}][-{conditions}]_{value}`. The prefix is
[configurable](/docs/reference/config) and defaults to `k`; the property code is
an index into the property table; then come optional 3- and 4-character hashes for
a pseudo-element or contextual target and for the condition set; and after the `_`,
four characters of the value's hash.

Names are content-derived, so they are stable across builds and machines, and two
applications with different prefixes can share a page.

The widths are fixed and never grow. A name that depended on what else the project
contained would change as the project grew, which would break incremental builds;
so if two values on one property ever took the same name, the build stops with
`class-name-collision` instead of guessing. Four characters make that about one
build in two thousand for an application the size of the ones this compiler is
tested on.

### Dense names

A production build with Vite or Rolldown, and so with every framework that builds
with Vite, goes further, unless told not to
([`names: "hashed"`](/docs/integrations/vite#dense-names)); the other hosts and
`kirana-style build` keep the names above. After every module has compiled, the
compiler knows every condition set and every value in the application, so it can
number them instead of hashing them:

- **Each condition hash becomes a code of one or two characters**, never three, so
  it is never mistaken for a target.
- **Each value hash becomes a code of one or two characters** from one numbering
  per property family: a shorthand and the longhands it can unfold into. A
  runtime merge that unfolds a shorthand builds a longhand's name from the
  shorthand's value, so a value has to mean the same thing under both keys; a
  property no shorthand reaches numbers its own values, so most codes are one
  character.
- **The property code and the target stay.** They are what the runtime reads to
  merge, so merging works exactly as before and no lookup table ships. A custom
  property's code, five characters of hash, is the exception: it becomes a code
  of three characters, which is never mistaken for a known property's code of
  one or two.

The most used segments get the shortest codes, and segments used as often are
numbered in the order the stylesheet writes them, so one property's rules carry
codes in sequence. A code, once given, never changes
for the rest of the build, so a chunk renamed early stays valid while later modules
compile. The stylesheet keeps its rules in the same order; only the names in it
change.

Variable tokens, keyframes, position-try fallbacks, counter styles, relation
markers and theme classes are numbered the same way:

| Hashed     | Dense   |
| ---------- | ------- |
| `--kvD9ur` | `--kv0` |
| `kfA2b9`   | `kf0`   |
| `krNMqW`   | `kr0`   |

- **They are numbered before any chunk is renamed**, so the stylesheet and the
  JavaScript that names them agree, such as a theme object read at runtime.
  Another stylesheet in the bundle that names one by its full name is renamed
  with it.
- **A token declared [`runtime: true`](/docs/tokens/overview#tokens-nothing-uses)
  keeps its name**, since code the compiler never sees reads it.
- **Any other file the bundle names by its content hash, not a stylesheet, that
  names one by its full name stops the build**, since its name could not follow
  its new content. The error names the file; declare the token it reads
  `runtime: true`, or build with `names: "hashed"`.
- **View-transition classes keep theirs.**

The engine in a web page writes the same names, for a playground that shows
what a site ships: a project's `production()` gives its modules and stylesheet
as this build writes them
([an editor in a web page](/docs/tooling/editor#an-editor-in-a-web-page)).

Measured on the three applications of
[the benchmarks](/docs/project/benchmarks), Kirana {{fact:bench-version}} with
dense names against hashed names: the CSS in gzip, {{fact:bench-dense-css}}; the
CSS and JavaScript a page downloads, {{fact:bench-dense-bytes}}; cold builds,
{{fact:bench-dense-build}}. On this site, the stylesheet is 12.7 % smaller in
gzip and 12.9 % in brotli.

They have one cost besides the build time: a code goes to the most used
segments first, so when a new segment outranks an old one between two deploys,
names change in chunks whose source did not, and those chunks get new content
hashes and are downloaded again. A project that minds this more than the bytes
sets `names: "hashed"`.

## Conditions in the selector

Conditions compile into the selector or the at-rule, and order inside the layer
carries the [ladder](/docs/styling/precedence), with no `!important`, no
specificity tricks and no sublayers per bucket.

## Determinism

The same sources produce byte-identical CSS: same rule order, same names,
independent of thread count or file-system order. Which means a content hash is
meaningful, a diff in CI means a real change, and two developers see the same
output.

## Minification and targets

The compiler's own writer minifies, so your values reach the browser as you wrote
them: a colour is never re-serialized into another colour space. The one
arithmetic it does is the one every browser does anyway: a `calc()` that holds
only numbers of one unit, such as `calc(0.5rem * -1)`, is written as the number
it equals, `-.5rem`.

It stays as written wherever the two could differ:

- inside another function, or in a custom property;
- when the arithmetic would not be exact;
- when the result is negative on a property other than a margin, an inset or
  `translate`, the ones that take any length. Elsewhere a negative `calc()` is
  clamped to zero, where the bare number would be invalid.

Lightning CSS runs only when your configured [`targets`](/docs/reference/config)
are below the default floor, and then only to lower what those browsers need.
Lowering is reported as `target-lowering` so you know a modern feature was
rewritten.

## Dead styles

A style nothing references emits nothing. Tokens, keyframes and recipes all follow
the same rule, so an imported preset costs nothing until it is used.

## What ships to the browser

- The stylesheet.
- Class strings in your JavaScript.
- The private runtime (under {{fact:runtime-size}}, gzipped) **only** in modules that merge at
  runtime or bridge a value. Every such module of a build shares one copy of it,
  with one cache, and so do Angular's `[sx]` directive and Ember's `sx` helper;
  the part that resolves a recipe's options at runtime comes in only with a
  module that does that.

There is no style engine, no CSS-in-JS injection, and no rule generation at
runtime.

A module your styles read only at build time is not imported by the compiled
code. When every value a component imports from a module was folded into class
strings, that module does nothing but declare values (tokens, objects,
functions, types), and compiling it adds nothing to the build, the import goes,
so the bundler never resolves or loads it. A module that acts when it loads (a
top-level call, a class) keeps its import, as do one that declares variables,
rules or relations, one with a diagnostic, and one whose value is still read at
runtime. A call marked `/* @__PURE__ */` does not count as acting, as a bundler
reads the mark, when what it is given runs nothing either. A module that declares a
[`runtime: true`](/docs/tokens/overview#tokens-nothing-uses) token, or loads one
that does, keeps only its loading (`import "./tokens"`): the token is written only
when its module is compiled, and TypeScript without `verbatimModuleSyntax` drops an
import none of whose bindings is read. Any other import that stays is kept as
written, so your TypeScript settings decide whether it loads. Vue, Svelte and Astro
components keep every import, since their templates read the script's bindings.
