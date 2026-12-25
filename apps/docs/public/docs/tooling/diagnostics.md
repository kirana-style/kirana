# Diagnostics reference
Source: https://kirana.style/docs/tooling/diagnostics

Every diagnostic has a code and a kebab-case name. A name never changes meaning
once released, so you can suppress or raise one by name and trust it to keep
meaning the same thing; the configuration takes names, never codes. Codes can
move before 1.0: a code taken out of the catalogue gives its number to the next
one in its part, so a part's codes run without gaps. From 1.0 a code never moves.

A diagnostic about one property points at that property (`width: 5` in
`css({ display: "grid", width: 5 })`), not at the whole `css()` call, even when
the style object is declared in one place and passed to `css()` somewhere else in
the same module. The [editor](https://kirana.style/docs/tooling/editor.md) underlines exactly that
property, and the [lint plugin](https://kirana.style/docs/tooling/lint.md) reports it there.

In an editor, a diagnostic's code links to its row in the table below. An entry
that can never apply is also faded, and an obsolete property struck through,
unless what is underlined holds styles that do apply.

Every other host has the same two facts. Each diagnostic the engine reports
carries that row's address as `href`, and a `tag` where an editor would fade or
strike through, in the [JSON report](https://kirana.style/docs/tooling/cli.md) and in a bundler plugin
alike.

The table below is generated from the compiler's own catalogue at build time, so
it cannot drift from what the compiler actually emits.

<!-- ::diagnostics -->

## Severities

- **error**: the output would be wrong. The build fails, and the level cannot be
  changed.
- **warning**: the output is valid but probably not what you meant.
- **info**: something worth knowing: a runtime bridge, a lowered target.

Any non-error can be re-levelled, including to `"off"`, in
[`diagnostics`](https://kirana.style/docs/reference/config.md).

## The ones you will actually meet

**`sx-on-external-component`**: you gave `sx` to a component that does not read
it. Spread compiled props instead:
[styling other people's components](https://kirana.style/docs/styling/external-components.md). A
library listed in `libraries` is compiled as your own, so its components are not
reported.

**`unused-sx`**: a component takes `sx` and never applies it, so callers think
they can style it and cannot.

**`ambiguous-precedence`**: two values could both apply and the ladder cannot
order them. Nest one condition inside the other, or declare the pair exclusive:
[precedence](https://kirana.style/docs/styling/precedence.md).

**`mixed-logical-physical`**: a box has both logical and physical longhands set,
in a way whose outcome could mislead. Pick one axis family. It also covers:

- an inline logical inset beside a translate that moves along x: translates have
  no logical form, so the element is off centre in right-to-left text. Use a
  physical inset with the translate;
- a component's own physical side that wins over the logical one you pass it in
  `sx`. On a Card whose styles set `paddingTop`, a `paddingBlock` you pass keeps
  Card's top padding, since one logical axis never replaces a physical side. Set
  the physical sides there, as Card does.

**`conditional-entry-kept`**: an info, where you pass `sx` to a component of
your project. You give a property a plain value, and the component sets that
property only under a condition, with no default of its own. A merge replaces an
entry, not a property, so the component's entry stays:

```tsx
// Separator sets alignSelf only under '[data-orientation="vertical"]'.
<Separator sx={css({ alignSelf: "auto" })} />
```

The value applies only while the separator is horizontal. Write the property
under that condition as well, or clear the component's first with
`{ "*": null, base: "auto" }`: [merging](https://kirana.style/docs/styling/merging.md#removing). Where
the component has a default and you replace it, nothing is reported: its states
stay, as in every merge.

**`unreachable-entry`**: an info. A condition key nested in another that it can
never meet, such as `'[data-side="top"]': { '[data-side="bottom"]': … }`, or a
width of 800px and up nested in a width below 400px. Nothing under it can apply,
so it is left out of the stylesheet. Two libraries' states the
configuration declares apart with `exclusiveAcross` are left out the same way, but
quietly: nesting them is how a style is written once for every library.

**`unknown-condition`**: a key that is neither a property nor a condition,
usually a condition written at the top level of a style. The key itself is
marked, a constant such as `[md]` included. Move the condition inside the value
of each property it changes. When an entry with such a constant as its key is
spread in from another object, the whole style object is marked instead.

**`unknown-keyword`**: a value is one word that the property never takes, such as
`display: "flx"` or `position: "abs"`. Browsers drop the declaration. The help
names the nearest keyword, or what the property takes when none is near.

- A longer value, such as `"safe centre"`, is reported only when a keyword is
  near the word.
- A property that also takes names of your own, such as `animationName`, accepts
  any word.
- Vendor-prefixed values, a token's value when no keyword is near it, and the
  values of [`firstThatWorks()`](https://kirana.style/docs/styling/fallbacks.md) are left alone.
- A keyword that a specification or a browser already has is known, even before
  MDN's grammar lists it, such as `appearance: "base-select"`.

For a keyword newer than all of those, write it with `firstThatWorks()`, or turn
the code off in the configuration.

**`unknown-media-feature`**: a name inside an at-rule that the browser does not
know, when one it knows is an edit or two away. The browser reads it as false,
so the rule never applies, and the help names the nearest one:

- a media or container feature, such as `"@media (widht >= 40rem)"`, or a
  keyword its feature does not take, such as `"(hover: hovr)"`;
- in a `@supports` condition, a property, such as `"(dispaly: grid)"`, a keyword
  of its value, such as `"(display: gird)"`, or a function, such as
  `"selctor(:has(img))"`.

It is only reported when one is near, so CSS newer than Kirana's data builds
without a word; custom and vendor-prefixed names, and the arguments of functions
such as `style()` and `selector()`, are never looked at.

**`obsolete-property`**: a property CSS has renamed, such as `gridGap`. Browsers
still apply it, so the declaration is written, and the help names the property
that replaces it, `gap` here. An obsolete property with no exact replacement,
such as `clip`, is not reported.

**`select-state-on-parent`**: an info. A pseudo-class nested under a target,
`[select.child("a")]: { color: { ":hover": … } }`, is the state of the element
carrying the style. For the link's own hover, write it into the target:
`[select.child("a:hover")]`. When the parent's hover is meant, write the key as
`"&:hover"`: the same rule, without the info.

**`unsplittable-shorthand`**: a shorthand whose value cannot be split into
longhands exactly, usually `border: var(--something)`. It stays whole, which means
a later style cannot remove just one of its longhands. It is reported once per
property and value in a module, at the first declaration, with how many write it.

**`dynamic-bridged`** (info): a value became a custom property because it is only
known at runtime: [values known at runtime](https://kirana.style/docs/styling/dynamic.md).

**`relation-without-anchor`**: a style reads a relation whose anchor is never
applied, so it can never match: [relations](https://kirana.style/docs/styling/relations.md). A build
checks the relations whose module it compiled; `kirana-style check` checks them all.

**`relation-read-on-anchor`**: an info. An element carries a relation's anchor
and reads a state through it, `<form sx={[form.anchor, card]}>` with
`form.within('[data-disabled="true"]')` in its style. The read matches only inside
another form, never on this one, so the card does not change when the form is
disabled. For the element's own state, use the state as the condition key:
`'[data-disabled="true"]': 0.55`.

**`invalid-fallback`**, **`invalid-position-try`**, **`invalid-view-transition`**
and **`invalid-counter-style`** report a value the browser would drop or misread:

| Diagnostic                | What it catches                                                                                                                                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid-fallback`        | A [`firstThatWorks()`](https://kirana.style/docs/styling/fallbacks.md) run whose values set different longhands, or a [`fallback()`](https://kirana.style/docs/styling/fallbacks.md#a-token-else-another-fallback) chain past a token that always has a value |
| `invalid-position-try`    | A property a [`positionTry()`](https://kirana.style/docs/styling/anchor-positioning.md) block ignores                                                                                                                                  |
| `invalid-view-transition` | A [`viewTransition()`](https://kirana.style/docs/styling/view-transitions.md) part that is not one of the four                                                                                                                         |
| `invalid-counter-style`   | A [`counterStyle()`](https://kirana.style/docs/styling/at-rules.md#counter-styles) descriptor or system that draws nothing                                                                                                             |

**`unresolved-import`**: an import a style depends on could not be resolved, so
its value compiles as a runtime value. Check the specifier and your tsconfig
paths. An import no style reads, such as a string from a Vite virtual module
passed as a prop, is a runtime value already and is not reported.

A tsconfig that cannot be loaded, because what it extends cannot be found, it
is not JSON or it extends itself, leaves imports to resolve without it: relative
imports and packages still resolve, and only an alias its paths would have mapped
is reported. The message then says why the tsconfig was not read, for example
`tsconfig.json extends "$app/tsconfig", which cannot be found`.

**`import-cycle`**: a value a style reads comes through an import cycle, and the
message names it (`core/states.ts → core/kirana.ts → core/states.ts`). The module
that closes the cycle reads the other one before it has been evaluated, so the
value compiles as a runtime value. Move what both modules need into a module of
its own that neither imports back. A type-only import (`import type`,
`import { type … }`) holds no value and never makes a cycle.

**`ambiguous-export`**: a name a style reads is `undefined` because two
`export *` re-exports of its module bring it with different values. JavaScript
leaves such a name out of the module, so a named import of it and the member of
a namespace import are both undefined, and the entry that reads it writes
nothing. It is reported where the name is imported, or where the namespace is
read, and the message names both modules. Re-export the one you mean by name in
the barrel, which wins over both stars:

```ts
// palette/index.ts
export * from "./warm"
export * from "./cool"
export { accent } from "./warm"
```

Two stars that reach the same binding, or bring equal values, are one value and
are not reported; neither is a name no style reads, nor a type.

**`missing-key`**: a style entry's value is a member read of an object that has
no such key, so the value is `undefined` and the entry writes nothing.
TypeScript catches this only where the object's type lists its keys: a
`Record<string, string>`, a computed key or a JavaScript file lets it through.
It is reported at the read, with the nearest key the object has:

```ts
import { css } from "@kirana-style/core"

const palette: Record<string, string> = { accent: "teal" }
export const title = css({ color: palette.accnet }) // did you mean `accent`?
```

Only a read written as the entry's own value is reported, in a `css()` or
`recipe()` style object or a conditional value, through a binding or a spread of
the object too. A lookup is not: a read behind `??` or a conditional, inside a
helper by its parameter, or in an object no style reads. When the key may be
missing on purpose, say so with `palette.optional ?? undefined`.

An index past an array's end (`space[7]` on six items), a member a relation
lacks and a mode `mode` lacks (`mode.drak`) are reported the same way, the last
two with the nearest member as help. So are the entries of a `keyframes()`
frame, which skips the declaration as a style does, and of a recipe: its
base, a slot, a variant option, a default, and a compound variant's selection,
which is left out so the compound applies whatever that variant is.

## Reading one

```console
$ kirana-style check src

  × KRN1301 unknown-condition: ":hover" is a condition, and conditions nest inside property values
    ╭─[src/card.tsx:12:3]
 11 │   transition: "color 150ms",
 12 │   ":hover": { color: "blue" },
    ·   ────────
 13 │ })
    ╰────
  help: write `property: { [condition]: value }`

1 diagnostic(s), 1 error(s)
```

A report has three parts:

- a mark for the severity (`×` an error, `⚠` a warning, `☞` an info), then the
  code, the name and the message;
- a frame with the lines around the mistake and the mistake underlined, headed
  `file:line:column`. The file is relative to the project root, and a file outside
  it, in another package of a workspace, reads `../../packages/ui/src/card.tsx`, so
  a CI log or a bug report never shows the folders above your project;
- a help line that says what to do, where the compiler knows: the unit to add,
  the nearest property, condition or keyword to a misspelt one. A code without a
  certain fix has none, and the table above says what to do about it.

It is the report Oxlint prints, and the build prints the same one, so a bundler's
overlay shows it as it is. `kirana-style check --format json` gives the same fields
as data.

<!-- ::diagnostics-figure -->
