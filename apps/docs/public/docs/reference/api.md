# API reference
Source: https://kirana.style/docs/reference/api

Everything below is exported from `@kirana-style/core`, and every one of them is
compiled away. Calling one in a module the compiler never saw throws an error that
says exactly that.

## `css(...styles)`

```ts
css(...styles: readonly (Style | Sx)[]): StyleHandle
```

Compiles style objects, and handles you already have, into one handle. Arguments
merge left to right. [Writing styles](https://kirana.style/docs/styling/styles.md).

## `cx(...handles)`

```ts
cx(...handles: readonly Sx[]): StyleHandle
```

Merges handles, skipping `null`, `undefined` and `false`.
[Merging](https://kirana.style/docs/styling/merging.md).

## `own(...attributes)`

```ts
own(...attributes: readonly string[]): StyleHandle
```

A handle with no styles that claims attributes your component writes itself, by
name: `css(own("data-side"), {...})`. In that style, and in every style built on
it, a key on the attribute is the component's, though a library's vocabulary
names it too. [Combinations that cannot match](https://kirana.style/docs/styling/precedence.md#combinations-that-cannot-match).

## `props(...handles)`

```ts
props(...handles: readonly (Sx | string)[]): { className?: string; style?: Record<string, string> }
```

The compiled props for a component that does not read `sx`. Conventionally
imported as `props as styleProps`.

In Solid, Preact and Qwik it returns `{ class, style }`, the attribute their JSX
takes, and that framework's type entry types it so.
[Styling other people's components](https://kirana.style/docs/styling/external-components.md).

## `recipe(config)`

```ts
recipe({ slots?, base?, variants?, compoundVariants?, defaultVariants? }): Recipe
```

Variants and slots. A call with static options compiles to a constant; with a
runtime option it resolves through the runtime and reports `dynamic-variant`.
[Recipes](https://kirana.style/docs/styling/recipes.md).

## `relation(name)`

```ts
relation(name: string, options?: { optional?: boolean }): {
  name: string
  anchor: StyleHandle
  within(state?: string): Condition
  parent(state?: string): Condition
  after(state?: string): Condition
  before(state?: string): Condition
  nearest(state?: string, options?: { outside?: Relation | Relation[] }): Condition
  nearest(options: { outside?: Relation | Relation[] }): Condition
}
```

Styling by another element's state. `nearest` reads only the innermost anchor
above the reader, and `outside` names relations whose anchors end the search.
`optional: true` lets a reader be installed
without the component that applies the anchor, where the read never matches,
instead of failing `relation-without-anchor`.
[Relations](https://kirana.style/docs/styling/relations.md).

## `select.descendant(target)` · `select.child(target)`

```ts
select.descendant(target: string): SelectTarget
select.child(target: string): SelectTarget
```

Top-level keys that style elements below this one, in a layer their own styles
beat. A target is one compound selector: an element name, classes, attribute
selectors and pseudo-classes. A condition key inside a target's style is the state
of the element carrying it; write it with `&` before it (`"&:hover"`) to say so.
[Contextual styles](https://kirana.style/docs/styling/contextual.md).

## `keyframes(frames)`

```ts
keyframes(frames: Record<string, Properties & { [property: `--${string}`]: string | number }>): Keyframes
```

A name usable as `animationName` from any module.
[Animation](https://kirana.style/docs/styling/animation.md).

## `firstThatWorks(preferred, ...fallbacks)`

```ts
firstThatWorks<V>(...values: [V, ...V[]]): Fallbacks<V>
```

A property value written once per value, the preferred last, so a browser that
does not understand it keeps the one before. Values must be known at build time
and expand to the same longhands. [Fallback values](https://kirana.style/docs/styling/fallbacks.md).

## `fallback(token, ...rest)`

```ts
fallback(token: Token, ...rest: [Token | Primitive, ...(Token | Primitive)[]]): Token
```

The first token an element sets, else the next, else the last value, as one
`var()` chain read where it is used. Every token but the last must be one an
element may leave unset (`{ syntax: "*" }` with no value). The result is a value
wherever a token is, and cannot be assigned.
[Fallback values](https://kirana.style/docs/styling/fallbacks.md#a-token-else-another-fallback).

## `positionTry(block)`

```ts
positionTry(block: PositionTryBlock): PositionTry
```

An `@position-try` rule and its dashed ident, for `positionTryFallbacks`. The
block takes inset, margin, size, self-alignment, `positionAnchor` and
`positionArea`; anything else is reported.
[Anchor positioning](https://kirana.style/docs/styling/anchor-positioning.md).

## `viewTransition(parts)`

```ts
viewTransition(parts: { group?, imagePair?, old?, new?: TransitionStyle }): ViewTransition
```

Styles for a view transition's pseudo-elements. The result is a style handle for
`sx` and, at once, the `view-transition-class` name a framework's transition API
takes. [View transitions](https://kirana.style/docs/styling/view-transitions.md).

## `counterStyle(descriptors)`

```ts
counterStyle(descriptors: CounterStyleDescriptors): CounterStyle
```

An `@counter-style` rule and its name, for a list's marker or a counter. The
keys are the CSS descriptors, written as CSS text. An unknown descriptor, a
custom property or a system without the symbols it needs is reported.
[At-rules](https://kirana.style/docs/styling/at-rules.md#counter-styles).

## `defineTokens(namespace, values, derive?, options?)`

```ts
defineTokens(namespace: string, values: TokenValues, options?: TokenOptions): Tokens
defineTokens(namespace: string, values: TokenValues, derive: (tokens) => TokenValues, options?: TokenOptions): Tokens
// TokenOptions: { variable?: boolean; runtime?: boolean; when?: conditions | ((tokens) => conditions) }
```

A token group. Values may be a plain value, `{ light, dark }`, `{ value, variable }`,
or `{ value, syntax, inherits? }` to register an animatable custom property. Any
of them, or the whole group, may say `runtime: true`: its custom property is then
always written, for code the compiler never sees.
[Tokens](https://kirana.style/docs/tokens/overview.md#tokens-nothing-uses).

`derive` returns [tokens built from the group's own](https://kirana.style/docs/tokens/semantic-tokens.md#from-tokens-of-the-same-group),
and `when` gives tokens [other values under a condition on the root](https://kirana.style/docs/tokens/themes-and-modes.md#values-that-follow-an-attribute).

## `defineTheme(tokens, overrides)`

```ts
defineTheme(tokens: Tokens, overrides: ThemeOverrides): StyleHandle
```

A handle that overrides variable tokens for a subtree.
[Themes and modes](https://kirana.style/docs/tokens/themes-and-modes.md).

## `mode.system` · `mode.light` · `mode.dark`

Handles that set `color-scheme`. Apply to the root element.

## `media(query)` · `container(query, name?)` · `supports(condition)`

```ts
media(query: string): Condition
container(query: string, name?: string): Condition
supports(condition: string): Condition
```

Condition values for computed keys. [Conditions](https://kirana.style/docs/styling/conditions.md).

## Types

| Type                  | What it is                                                                              |
| --------------------- | --------------------------------------------------------------------------------------- |
| `StyleHandle`         | A compiled style. Opaque.                                                               |
| `Sx`                  | `StyleHandle \| null \| undefined \| false \| readonly Sx[]`: what `sx` and `cx` accept |
| `Style`               | A style object: CSS properties, custom properties, pseudo-elements, `select` targets    |
| `ConditionalValue<V>` | `{ base?: V, [condition]: V \| ConditionalValue<V> }`                                   |
| `Condition`           | A condition value, from `media`/`container`/`supports` or a relation read               |
| `Relation`            | What `relation()` returns; `RelationOptions` and `NearestOptions` type its options      |
| `SelectTarget`        | A contextual target, from `select.*`                                                    |
| `Token`, `Keyframes`  | A token's CSS text; a keyframes name                                                    |
| `PositionTry`         | An `@position-try` rule's dashed ident                                                  |
| `CounterStyle`        | An `@counter-style` rule's name                                                         |
| `Fallbacks<V>`        | A `firstThatWorks()` run of values `V`                                                  |
| `ViewTransition`      | A `viewTransition()` class: a `StyleHandle` that is also its class name                 |

## Entry points

| Import                                                   | What it gives                                         |
| -------------------------------------------------------- | ----------------------------------------------------- |
| `@kirana-style/core`                                     | the API above                                         |
| `@kirana-style/core/config`                              | `defineConfig` for `kirana.config.ts`                 |
| `@kirana-style/core/react`                               | the `sx` prop's types                                 |
| `@kirana-style/core/preact`, `/solid`, `/qwik`, `/remix` | the `sx` prop's JSX types in that framework           |
| `@kirana-style/core/vue`, `/svelte`, `/astro`            | the `sx` prop's template types; in Vue, `useSx()` too |
| `@kirana-style/core/class-map`                           | `classMap()`, the class map server templates read     |
| `@kirana-style/core/stylesheet.css`                      | the stylesheet entry                                  |
| `@kirana-style/core/internal`                            | the private runtime, not for application code         |
