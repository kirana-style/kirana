---
title: Values known at runtime
description: "What happens to a style that depends on props: class expressions, the custom-property bridge, and the runtime helper."
section: dynamic
order: 2
keywords:
  [dynamic, runtime, bridge, custom property, branch budget, performance]
---

# Values known at runtime

Kirana compiles styles, but some values are only known when the component runs: a
progress width, a colour from data, a variant from props. Those are fine to write
where you write everything else: the compiler classifies each one and picks a
representation.

## Three classes of value

**Static.** Known at build time. Compiles to a class. Nothing else happens.

**Finite dynamic.** A choice between a known set of static values:

```tsx
<div sx={css({ color: tone === "danger" ? "crimson" : "black" })} />
```

Both values are compiled to classes, and the element gets a class _expression_, a
ternary between two class strings. Still no CSS at runtime.

**Open dynamic.** A value the compiler cannot enumerate:

```tsx
<div sx={css({ inlineSize: `${percent}%` })} />
```

The declaration becomes `inline-size: var(--k…)`, and the element gets that custom
property in its `style` attribute. One rule, any value, and the browser does the
rest. The compiler reports it as `dynamic-bridged` (informational), so you can see
where runtime values enter your styles.

<!-- ::figure-dynamic -->

## One runtime value in an object

A runtime value costs only the style that holds it. In an object of styles, each
member is read on its own:

```tsx
const styles = {
  text: css({ color: "red" }),
  bar: css({ inlineSize: `${measure()}px` }), // dynamic-bridged
}

<span sx={styles.text} /> // className="k…", nothing runs
<div sx={styles.bar} />   // merged at runtime
```

`styles.bar` is bridged, and the element that uses it merges at runtime.
`styles.text` is still a class, and so is every other static member: nested ones,
array items, a key that folds, a member you destructure, or one read from an object
imported from another module.

The object as a whole is a runtime value when the name is assigned again, or when
it is spread into another object, which then holds a runtime value it cannot name.
Never write to a member of an object of styles after it is declared: the compiler
does not see the write.

## The branch budget

A finite dynamic value with too many branches would multiply classes, so there is
a budget: 16 branches by default, configurable as
[`dynamic.branchBudget`](/docs/reference/config). Past it, the compiler stops and
reports `branch-budget-exceeded` rather than emitting a combinatorial explosion.
Usually that is a sign the value should be a bridge, or a
[recipe](/docs/styling/recipes).

## What ships

A module that needs runtime merging or a bridge imports a private helper that is
under {{fact:runtime-size}} minified and gzipped. It merges class strings and sets custom
properties. It never parses styles and never generates CSS.

Modules with only static styles import nothing.

## What is not allowed

Two things the compiler refuses, because they would mean generating styles at
runtime:

```tsx
css({ [key]: value }) // error: dynamic-key
css({ ...someObject }) // error: dynamic-spread
```

Naming the object first changes nothing. The error points at the key where it is
written, and an object imported from another module is reported where the style
uses it:

```tsx
const keyed = { display: "grid", [side]: 0 } // error: dynamic-key, at side
css(keyed)
```

A style built from data is refused too. Some calls only ever build a plain object,
never a handle, and a merge cannot apply an object:

- `Object.fromEntries`, `Object.assign` and `Object.create`;
- `JSON.parse` and `structuredClone`.

Passing what one returns to `css()`, `cx()` or `sx` is `not-evaluable`:

```tsx
css(Object.fromEntries(entries)) // error: not-evaluable
```

So is a helper of your own whose every `return` is an object, when the compiler
cannot fold the call. The error says where it stopped:

```tsx
const fade = (names: string) => ({ animationName: names.split(",").join(", ") })
css(fade("in, out")) // error: not-evaluable - stops at `.split` in the value of `animationName`
```

A `dynamic-spread` says the same when what it spreads is such a call, or an object
with one inside, in this module or another:

```tsx
css({ ...checkControl }) // error: dynamic-spread
// `checkControl.color` is known only at runtime: the compiler stops folding
// `under()` at `now` in its result, in core/states.ts
```

A helper folds when its body is one `return` of values built from its
parameters, constants and operators. String and array methods other than `.map()`
do not run, and neither do statements before the `return`.

A helper may take a function or return one, and a function written inside it reads
its parameters:

```tsx
const scale = (unit: string) => (steps: number) => `${steps * 4}${unit}`
const px = scale("px")
css({ padding: px(2) }) // padding: 8px
```

Write the declarations out instead. A value the compiler cannot read in a handle
position is otherwise taken as a handle known at runtime, which is what lets
`css(base, props.sx)` merge a caller's style.

A style's _shape_ is fixed at build time; its _values_ may vary. If you need a
different property depending on state, write both and choose between handles:

```tsx
<div sx={vertical ? styles.vertical : styles.horizontal} />
```

## Keeping runtime values honest

- Prefer a finite set when there is one: a class expression costs nothing in the
  browser, a bridge costs a custom property.
- Bridge lengths, colours and numbers: values that vary continuously.
- If a page reports many `dynamic-bridged` values you did not expect, something
  that could be static is not: usually a token read through an intermediate
  variable the evaluator cannot follow.
- Calling `String()` or `Number()` on a value known at build time gives what a
  template literal or a `+` makes of it, in a helper too, so each pair here compiles
  to one class:

  ```tsx
  css({ lineHeight: String(ROW) })
  css({ lineHeight: `${ROW}` })

  css({ zIndex: Number(LAYER) })
  css({ zIndex: +LAYER })
  ```

  A `String` or `Number` you declare, take as a parameter or import is your own
  function.

- A helper that builds a value per key folds when its inputs do. Inside a helper,
  the `Object` functions over entries, keys and values, and `.map()` with a
  callback written in place, run at build time:

  ```tsx
  const END = { base: radius.lg, [vega]: radius.md }
  const perStyle = (value: (r: string) => string) =>
    Object.fromEntries(Object.entries(END).map(([key, r]) => [key, value(r)]))

  css({ borderRadius: { ":first-child": perStyle((r) => `${r} 0 0 ${r}`) } })
  ```
