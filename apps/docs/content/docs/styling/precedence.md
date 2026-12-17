---
title: Precedence
description: The ladder that decides which value wins, why specificity is not part of it, and what to do when the compiler says two values are ambiguous.
section: cascade
order: 2
keywords: [precedence, cascade, specificity, ladder, ambiguous, trace, layers]
---

# Precedence

Every rule Kirana writes is a single class, so every rule has the same
specificity. What wins is decided by a stated ladder, compared in order: the
first difference decides.

| Step | Comparison              | Higher wins                                                                                                                                                                                                  |
| ---- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | **Origin**              | An element's own style beats a style it inherited from a [contextual selector](/docs/styling/contextual).                                                                                                    |
| 2    | **Condition count**     | More conditions win. `md + :hover` beats `:hover` beats `base`.                                                                                                                                              |
| 3    | **Condition class**     | `attribute` > `pseudo-class` > `relation` > `at-rule`; a relation's `parent()` read ranks as a pseudo-class.                                                                                                 |
| 4    | **Within a class**      | Pseudo-classes by a fixed table (roughly: structural → `:hover` → `:focus` → `:active` → `:checked` → `:invalid` → `:disabled`). At-rules: `@container` > `@media` > `@supports`; a larger `min-width` wins. |
| 5    | **Declaration breadth** | The narrower declaration wins: `paddingTop` beats `padding`, `borderWidth` beats `border`. At equal breadth, a physical longhand beats a logical one.                                                        |
| 6    | **Tie-break**           | Lexicographic, and never meaningful: reaching this step emits `ambiguous-precedence`.                                                                                                                        |

<!-- ::figure-precedence -->

## The two steps you will feel

**State beats breakpoint** (step 3). A `:hover` or `[data-state="open"]` value
wins over a breakpoint value at every width. That is almost always what an author
means, and it is what the Tailwind components this compiler was built against
relied on.

**Narrow beats broad** (step 5), regardless of who wrote first:

```tsx
// paddingTop wins for the top side, wherever it was written.
<div sx={[css({ paddingTop: "2rem" }), css({ padding: "1rem" })]} />
```

## Ambiguity is reported, not guessed

When two entries for the same property could both match, set different values, and
the ladder cannot separate them, the compiler emits `ambiguous-precedence` rather
than picking one:

```tsx
css({
  color: {
    '[data-state="open"]': "red",
    "[aria-expanded]": "blue", // both can be true at once
  },
})
```

Three ways to resolve it:

1. **Nest the winner** inside the loser. Two conditions beat one, and the
   ambiguity is gone:

   ```tsx
   css({
     color: {
       "[aria-expanded]": {
         base: "blue",
         '[data-state="open"]': "red",
       },
     },
   })
   ```

2. **Say they are exclusive.** When a library guarantees two attributes never
   appear together (`[data-open]` and `[data-closed]`), declare it once in
   [`conditions.exclusive`](/docs/reference/config).

3. **Use the same value**, if that is the truth. Two entries with the same value
   are never ambiguous.

The compiler already knows some pairs are exclusive on their own: two values of
one attribute, a selector and its negation, two fixed positions counted from
the same end, or a query and the same query after `not`, such as a hover query
and its negation. A negated width query ranks as the range it leaves, so
`not all and (min-width: 40rem)` ranks as a max-width query.

## Combinations that cannot match

A key nested in another it can never meet, such as two values of one attribute or
two libraries' states declared apart with
[`conditions.exclusiveAcross`](/docs/reference/config), matches no element. Its
entries are left out of the stylesheet. A style written once for several libraries
can nest one state helper inside another without shipping rules nothing can match,
and without a word from the compiler, since the configuration declared the libraries
apart. Any other such key is a mistake, and the compiler says so with an info,
`unreachable-entry`.

An attribute your component writes itself, whatever library it is built on, is
yours even where a vocabulary names it: a sheet's `data-side`, which Base UI also
names for its popups. List it in
[`conditions.ownAttributes`](/docs/reference/config), and its keys meet every
library's states instead of being left out beside them.

That list is the whole project's, so the popups would lose the vocabulary's
meaning of `data-side` too. Claim it for one component instead, with `own()`:

```ts
import { css, own } from "@kirana-style/core"

export const sheet = css(own("data-side"), {
  translate: { [entering]: { '[data-side="left"]': "-50% 0" } },
})
```

The claim holds in that style and in every style built on its handle; the
popups' styles keep it apart as before.

## Layers

Everything Kirana emits is inside layers, in this order:

```css
@layer reset, base, kirana; /* your layers, from configuration */
@layer kirana.tokens, kirana.themes, kirana.contextual, kirana.atoms;
```

Your own global CSS (a reset, base element styles) goes in layers you name in
[configuration](/docs/config/layers): those in `layers.before` sit below every
Kirana rule, and those in `layers.after` above. Nothing
Kirana writes is unlayered, custom-property assignments included.

## Asking why

When a value does not win and you want the reason, ask:

```bash
kirana-style trace src/components/card.tsx:24 padding-top
```

It prints one line per candidate declaration (value, conditions, layer), marks
the winner, and names the step that decided it, for example
`step 5 (set 1 longhand < 4)`.
