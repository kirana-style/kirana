# 08 — Conditions and Cascade

**Owns:** condition kinds and their normal form, merge semantics (`omit` versus `null`), longhand
expansion, value normalization, the precedence ladder, the layer plan, contextual styles,
pseudo-element conditions, relation compilation and validation, and precedence tracing.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-011 – D-016, D-036, D-038, D-042, D-045),
[06-authoring-api](./06-authoring-api.md).

This is the most important semantic document in the specification. Every rule here exists because the
opposite behaviour produced a real bug in the StyleX port
(the StyleX comparison).

## Condition kinds

| Kind             | Written as                                                                                       | Compiled selector or wrapper                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| **Pseudo-class** | `":hover"`, `":focus-visible"`, `":nth-child(2n)"`, `":has(> svg)"`, `":not([hidden])"`          | `.k…:where(:hover)`                                                                                                     |
| **Attribute**    | `'[data-state="open"]'`, `'[aria-invalid="true"]'`, `"[data-disabled]"`                          | `.k…:where([data-state="open"])`                                                                                        |
| **Media**        | `media("(width >= 48rem)")` or the key `"@media (width >= 48rem)"`                               | `@media (width >= 48rem) { … }`                                                                                         |
| **Container**    | `container("(width >= 28rem)", "card")` or `"@container card (width >= 28rem)"`                  | `@container card (width >= 28rem) { … }`                                                                                |
| **Supports**     | `supports("(display: grid)")` or `"@supports (display: grid)"`                                   | `@supports (display: grid) { … }`                                                                                       |
| **Relation**     | `field.within(":hover")`, `field.after(":checked")`, `field.before()`, `field.nearest(":hover")` | `.k…:where(.kr…:hover *)`, `.k…:where(.kr…:checked ~ *)`, `.k…:where(:has(~ .kr…))`, `@container style(--kv…: 1) { … }` |

A key may combine selector conditions in one string: `"[aria-haspopup]:active"` is the condition set
`{ [aria-haspopup], :active }`, exactly as if the two were nested (D-038). Under a `select` target a
selector key may begin with `&` (`"&:hover"`), the same condition set (KRN-CAS-006, D-098). A key that is
not a CSS property, a recognised condition string, or a condition value is `unknown-condition`.
Nesting conditions means **and**. A condition set is normalized — sorted and deduplicated — so
`{ [md]: { ":hover": v } }` and `{ ":hover": { [md]: v } }` produce the same atom.
A media or container query is first written in one form (D-133): `(min-width: 40rem)` as
`(width >= 40rem)`, `(max-width: 48rem)` as `(width <= 48rem)`, `(40rem <= width)` turned round to
`(width >= 40rem)`, with one space around an operator and after a feature's colon. Two spellings of one
breakpoint are then one condition, and a later entry replaces an earlier one (KRN-CAS-004).
A `@container` key is read as CSS Conditional Rules 5 writes the rule, an optional container name and
then the query: its first word names the container when it is an identifier other than `none`, `and`,
`not` and `or`, in any case (`"@container card (width >= 28rem)"`). A first word that opens a group or a
function belongs to the query, so `"@container style(--x: 1)"` and `"@container scroll-state(stuck: top)"`
name no container, whatever the function. `container(query, name?)` is the key `@container name query`,
and its query is read as that key reads the text after `@container`: `container("card (width >= 28rem)")`
names the container `card`, the same condition as `container("(width >= 28rem)", "card")` and as the key,
so one written after another replaces it. A name given both ways, even the same one, and a second
argument the grammar does not read as a name (`"none"`, `"card x"`, `""`) are `unknown-condition` at the
call, since the key they make would name another container or none. A function's argument is no media
or container feature: it gets one space after a declaration's colon and nothing else, keeping its case (a custom property's name
is case-sensitive) and its range syntax, so `style(--x:1)` and `style(--x: 1)` are one condition and
`style(min-width: 10px)` stays a query on the `min-width` property, ranked with the features other than
width (step 4), not as a width query.

**Specificity rule:** every compiled selector is exactly one class plus conditions wrapped in `:where()`,
so all atoms have specificity (0,1,0). Precedence is decided only by the ladder below, never by
selector specificity.

## Merge semantics

Merging happens when `css()`, `cx()`, `sx` arrays or recipe compositions combine styles. Conceptually,
the merged style of one element is a table keyed by **(target, longhand, condition set)**.

```mermaid
flowchart LR
    A["handle 1<br/>color: { base: gray, ':hover': black }"] --> M["merge in argument order"]
    B["handle 2<br/>color: { base: blue }"] --> M
    M --> R["color | base → blue<br/>color | :hover → black"]
```

**KRN-CAS-004** — Merge rules (D-013):

| Written in a later handle       | Effect on the merged table                                           |
| ------------------------------- | -------------------------------------------------------------------- |
| Property omitted                | Every earlier entry for that longhand is kept.                       |
| `prop: value`                   | Replaces the `base` entry; conditional entries are kept.             |
| `prop: { [condition]: value }`  | Replaces that condition entry; `base` and other conditions are kept. |
| `prop: { base: null }`          | Removes the `base` entry only.                                       |
| `prop: { [condition]: null }`   | Removes that condition entry only.                                   |
| `prop: { "*": null, …entries }` | Removes every entry not listed, then applies the listed entries.     |
| `prop: null`                    | Removes every entry for the longhand.                                |

A removal of every entry (`prop: null`, `"*": null`) of a property that holds a whole box's physical
sides (`padding`, `margin`, `inset`, `borderWidth`, `borderRadius` …) MUST also remove the box's logical
sides (`paddingInline`, `paddingBlockStart` …): in any writing mode they are the same four sides, and an
earlier logical entry would otherwise outrank the later shorthand at ladder step 5. Likewise,
when the removals of every entry in one style object hold all of a box's sides between them, logical
(`paddingBlock` and `paddingInline`, or the four `paddingInlineStart` … `paddingBlockEnd`) or physical
(the four `paddingTop` … `paddingLeft`), they MUST also remove the box's other half, shorthand included:
an earlier `padding` under a condition would otherwise outrank the later logical sides there.
The joint removal applies with the first of those removals. A removal of one side or one axis, or under
a condition, removes only what it names: which logical side a physical one is depends on the writing
mode.

The merge result is the same whether it is computed at build time or by the private runtime
([09](./09-dynamic-styles.md#private-runtime)).

Where an `sx` whose value is known at build time is passed to a component of the project whose own
styles on the element it applies `sx` to are known too, and it gives a plain value to a property the
component sets on that element only under conditions, with another value, the compiler MUST report
`conditional-entry-kept` (an info) at the `sx`: the property, the value, and the conditions it
applies outside of, two named and the rest counted (D-143). Not where the caller also writes the
property under a condition, removes its entries (`"*": null`, `prop: null`), or the component has an
entry for it without a condition: replacing a default keeps the component's states, as every merge
does.

**INFERENCE:** these rules match what Tailwind authors expect from `text-gray-500 hover:text-black
text-blue-500` and remove StyleX's "a property's conditions must all be declared together" rule.

## Longhand expansion

**KRN-CAS-001** — Merging MUST behave as if every shorthand declaration were expanded into its longhands
(D-011): per longhand, per condition set, in order, with `null` removals. The output packages a shorthand
as **one shorthand atom** where that is exact (D-045):

| Written                               | Compiles to                                          |
| ------------------------------------- | ---------------------------------------------------- |
| `padding: "0"`                        | one `padding` atom covering the four longhands       |
| `paddingInline: space[4]`             | one `padding-inline` atom                            |
| `borderRadius: radius.lg`             | one `border-radius` atom                             |
| `border: "var(--line)"`               | one `border` atom (`unsplittable-shorthand` warning) |
| `inset: offset` (a runtime value)     | one bridged `inset` atom                             |
| `padding: "1px 2px"`                  | `paddingTop` … `paddingLeft` longhands               |
| `border: "1px solid ${theme.border}"` | `borderTopWidth` … `borderLeftColor` (12 longhands)  |
| `flex: 1`                             | `flexGrow: 1`, `flexShrink: 1`, `flexBasis: 0%`      |

Rules:

1. The shorthand/longhand tables come from the engine's property data (generated from MDN's CC0
   `mdn-data`, with the properties a browser has released before it, D-137; the licensing notes).
2. Value splitting uses Lightning CSS's typed property parsers. A longhand is not parsed: once the
   grammar has checked it, its text stands as written.
3. **Box families.** The 31 shorthands whose single component sets every longhand to itself (`padding`,
   `margin`, `inset`, `gap`, `overflow`, `border-radius`, `border-width|style|color`, `place-*`,
   `overscroll-behavior`, `scroll-margin|padding` and their block/inline forms) stay one atom for a
   single component, including a nested `var()` (`calc(var(--x) * 2)`) and a bare `var()` of a project
   token whose declared values are all single components.
4. **Unsplittable values.** A shorthand the typed parsers cannot split — typically a `var()` that may hold
   several components — is one atom too, reported with `unsplittable-shorthand`: if a later style removes
   one of its longhands, the remaining longhands receive the whole value, which is only valid for a
   single component. The warning comes once per property and value in a module, at the first
   declaration, saying how many write it.
5. **Writing over atoms.** A write first unfolds every atom that shares only some of its longhands and is
   no broader than it (a removal: every such atom), narrowest first; then removes the shorthands it fully
   covers; then sets its atom or longhands. Unfolding replaces the atom, in its place in merge order, by the
   longhands it still owns with the atom's value. A longhand entry after the atom keeps its own value; one
   before it is the atom's tombstone or what a broader atom written earlier unfolded into, and is replaced.
6. **Breadth.** An atom ranks at ladder step 5 by its number of longhands; a secondary shorthand (outside
   the families, sharing only some longhands with one, such as `border-top`) ranks one above the largest
   family it overlaps.
7. **Logical and physical.** Logical and physical longhands (`paddingInlineStart`, `paddingLeft`) are
   distinct longhands, and `padding` covers only the physical ones. Which one wins is ladder step 5. Setting
   both on one element produces the `mixed-logical-physical` warning when that outcome can mislead: both set
   the same number of longhands, or the winner was written before the loser (`padding: 0` after
   `paddingInlineStart`). A later, narrower write (`padding` then `paddingInlineEnd`, Tailwind's `p-2 pe-8`)
   wins as written and is not reported. `translate` and `transform` have no logical form: an inline logical
   inset (`insetInlineStart`, `insetInlineEnd`, `insetInline`) beside a translate that moves along x by
   an amount known at build time is the same warning, since with `dir="rtl"` the inset changes side and
   the translate does not (D-098). A translate written per direction (under `:dir()` or `[dir]`) or read
   from a custom property is not reported. The same pairs are reported across a component (D-119): a
   caller's `sx` on a project component that writes `sx={[…, sx]}` on an element is merged after the
   component's own styles there, and a side the component sets that wins over the caller's is reported
   where the caller writes `sx` (`paddingTop` in the component beats a caller's `paddingBlock`, which
   keeps to its logical sides).

## Value normalization

**KRN-CAS-009** — Before atom identity is computed, values MUST be normalized: whitespace, line breaks
included, collapsed outside quoted strings, a comment read as the space it may stand for, a bare number
written in full with the fewest digits that read back as it (never with an exponent, which `<integer>`
refuses: `1e21` is `1000000000000000000000`), a value that is one zero length (`0px`, `0rem`) written `0`
where the property reads a bare `0` as that length and as nothing else (D-138), and token references
replaced by their representation ([07](./07-tokens-themes-presets.md#inlined-or-variable)). A longhand
keeps the author's text otherwise; a value produced by splitting a shorthand is printed by the typed
parser (`transparent` may print as `#0000`), and a component the shorthand does not carry is reset with
`initial`, as the shorthand itself resets it. A variable token's, a theme's and a keyframe's value and a
`counterStyle()` descriptor have the same whitespace and comments. A condition's text has its whitespace
collapsed the same way. Colours are never converted between colour functions or spaces, and `calc()` is
never simplified (the minified output may still write a constant `calc()` as the number it equals, D-044;
identity is computed first). Equal normalized atoms are one rule project-wide.

An empty value is `invalid-value`, but for a custom property's. So is any text that would reach past the
place the stylesheet writes it at and change the rules after it, wherever an author's text is written:

- an unbalanced bracket, and outside brackets a `;` (`if()` separates its branches with one). Before a
  rule's block, in a condition or a selector, a `{` outside brackets too; in a value it opens a block,
  which a custom property may hold (`--x: { a: b; }`);
- text left open: a quoted string with no closing quote on its line, a comment, an unquoted `url()` (or
  one with a quote in its address, which CSS reads as no address) and a `\` with nothing after it;
- a `</style`, in any case, outside a quoted string and an unquoted `url()`: it would end the `<style>`
  element of a page that inlines the stylesheet, and the escape the stylesheet writes inside a string
  (KRN-OUT-011) would change the tokens there.

Inside a string an escaped quote (`\"`) is a character like any other, and so is a bracket, a `;` or a run
of spaces; every reading of a value or a condition takes a string, a comment, an unquoted `url()` and an
escaped character whole.

`!important` outside a string, with or without a space in it, is refused in every value, since the
precedence ladder decides order: a custom property or a token that held one would win over each condition,
mode and theme that sets it after. Inside brackets a custom property may hold it, as a part of a block
(`--x: { a: b !important }`); a property with a grammar may not.

These rules apply to every value, a custom property's included, which is not checked otherwise, to a
token's and a theme's value and to a keyframe's selector (`invalid-value`); to a condition key, a
relation's state, the text and name of `media()`, `supports()` and `container()`, and a functional
pseudo-element's argument (`unknown-condition`); to a `select` target (`unsupported-contextual-target`);
and to a `counterStyle()` descriptor (`invalid-counter-style`). A custom property's name is an identifier,
with any other character escaped. An inlined token may hold a part of a value, one quote of a string or
one bracket of two, so it is judged in the value that uses it.

**KRN-CAS-010** — A value MUST also fit its property's grammar as `mdn-data` writes it, or as its
specification does for a property a browser has released before `mdn-data` names it (D-137)
(`kirana_css_data::grammar`), or it is `invalid-value`, naming the syntax it does not fit. The check never
rejects valid CSS, including CSS newer than the data (P11):

- **Not judged, and accepted:** a value with a keyword or function no grammar names, a dimension in a unit
  outside the data, a substitution (`var()`, `env()`, `attr()`) or a bracketed block. It may be newer
  CSS, a name of the author's own, or anything after substitution.
- **Functions by name:** a function is matched by its name alone, never by its arguments, so the hardest
  grammars (`calc()`, colour functions, gradients) cannot reject anything.
- **Undefined types:** a type the data does not define matches any one component.
- **Omitted commas:** a comma in a grammar is left out when nothing before it in its sequence matched,
  or nothing after it, as CSS Values 4 says, so `background`'s `<bg-layer>#? , <final-bg-layer>` takes
  a single layer (`background: red`, a lone gradient). A comma written there still matches.
- **Ranges:** a range on a reference (`<length-percentage [0,∞]>`) holds for the base types it expands
  to, so `padding: -4px` is rejected; a math function is never range-checked.
- **Token domains:** a value that is one project variable token is checked through each value the token
  declares, so a colour token on `padding` is `invalid-value` with no new API. An inlined token is
  checked as the value it inlines. A token an element may leave unset holds whatever it is given, so it is
  checked through what its reference falls back to: the end of a `fallback()` chain (D-117), and
  nothing for a bare `var(--k…,)`.
- **Remembered verdicts:** a verdict depends on the property and the value text alone, so the compiler
  MAY remember it for the session; a token is resolved before the check, so an edited token's new
  value is judged afresh (D-092).

**KRN-CAS-011** — A value the grammar check leaves unjudged because of one word the data does not know
MUST be `unknown-keyword` (a warning) when that word is within one or two edits of a keyword the
property's grammar names, or of a named or system colour, `currentColor` or `transparent`, and putting
that keyword in its place makes the value fit; its help names the keyword (`display: "flx"`, did you
mean `flex`?; `justifyContent: "safe centre"`, `center`; `color: "gren"`, `green`). It never
fires on a value with a substitution (`var()`), a function or unit the data does not know, a bracketed
block, a custom property or vendor-prefixed word, a CSS-wide keyword, more than one unknown word, or a
grammar that takes a word of the author's own in that place (`<custom-ident>`, a type the data does not
define), and never inside `firstThatWorks()`, which is how newer CSS is written. A value that is one such word near no keyword (`position: "abs"`) MUST be `unknown-keyword` as well,
when the word is written in ASCII letters, digits and hyphens and starts with a letter; its help names
what the property takes instead: its keywords, the first six where it has more, a colour where it takes
one, or its syntax where it takes neither (D-139). That report is not made on a vendor-prefixed
property or on the value of a token. Neither report is made on a keyword the property's specification
or the browser data names that `mdn-data` does not yet (`appearance: "base-select"`). The declaration is
still written: the word may be CSS newer than the data, so the diagnostic is a warning a project can
switch off (D-131). A known word the grammar rejects stays `invalid-value`, with the near keyword in
its help when there is one (never a colour).

**KRN-CAS-012** — A declaration of a property `mdn-data` marks obsolete that one current property
replaces exactly MUST be `obsolete-property` (a warning) whose help names the replacement, written as
the key was (`gridGap`, write `gap`; `pageBreakBefore`, write `breakBefore`, with `page` for `always`).
The declaration is still written. An obsolete property without an exact replacement (`clip`,
`font-stretch`) and a nonstandard one are not reported (D-131).

**KRN-CAS-013** — A feature of a media or container query, in a `@media` or `@container` key or in
`media()` or `container()`, that the browser does not know MUST be `unknown-media-feature` (a warning)
when a feature it knows is within one or two edits (`(widht >= 40rem)`, did you mean `width`?), and so
MUST a keyword a feature with a fixed list of values does not take, near one it does
(`(hover: hovr)`, `hover`): the browser reads either as false, so the rule never applies. The features
are Kirana's own table, from Media Queries 4 and 5 and CSS Conditional 5, with `min-` and `max-` for
the range features; a feature the table lacks and nothing in it is near is never reported, nor is a
vendor-prefixed or custom name or a function's arguments (`style()`, `scroll-state()`); a `@supports`
condition is KRN-CAS-014. The rule is still written (D-131). Two ranges of one media feature in one
unit that no value meets (`(width < 400px)` and `(width >= 800px)`) never match one element together
(D-105).

**KRN-CAS-014** — A feature of a `@supports` condition, in a `@supports` key or in `supports()`, that
the browser does not know MUST be `unknown-media-feature` (a warning) when a name it knows is within
one or two edits: a declaration's property the data does not know, near one it does
(`(dispaly: grid)`, did you mean `display`?); a word of a known property's value that the search of
KRN-CAS-011 replaces with a keyword that fits (`(display: gird)`, `grid`), which here includes a known
word the grammar rejects, since a declaration that does not fit never holds either; and a function the
grammar does not name, near one it does (`selector()`, and from CSS Conditional 5 `font-tech()`,
`font-format()` and `at-rule()`: `selctor(:has(a))`, `selector`). The condition is read through `not`,
`and`, `or` and nested groups as written. A function's arguments, a custom or vendor-prefixed
property, a property or function nothing known is near, and a group that is not a declaration are
never reported. The browser reads an unknown feature as false, so the rule never applies; the rule is
still written (D-131).

## The precedence ladder

**KRN-CAS-003** — When two atoms for the same target and longhand both match an element, the winner is
decided by this global ladder (D-014). Compare in order; the first difference decides.

| Step | Comparison                                   | Higher wins                                                                                                                                                                                                                                                                         |
| ---- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | **Origin**                                   | Element's own style beats a contextual style (D-016).                                                                                                                                                                                                                               |
| 2    | **Condition count**                          | More conditions beat fewer (`[md] + :hover` beats `:hover` beats `base`).                                                                                                                                                                                                           |
| 3    | **Strongest condition class**, then the next | `attribute` > `pseudo-class` > `relation` > `at-rule`; a `parent()` read ranks as a pseudo-class (D-104), and a `nearest()` read as a relation, though a query writes it (D-136). Compare the sorted classes of both sets from strongest down.                                      |
| 4    | **Within a class**                           | Pseudo-classes by the table below. At-rules: `@container` > `@media` > `@supports`; width queries by range (larger `min-width` wins; smaller `max-width` wins); non-width media features (`prefers-*`, `print`) above width queries. Attributes and relations: see step 6.          |
| 5    | **Declaration breadth**                      | The narrower declaration wins: a longhand beats a shorthand atom, `borderWidth` beats `border`; breadth is the number of longhands, adjusted for secondary shorthands (D-045); at an equal breadth a physical longhand beats a logical one, and both beat a shorthand atom (D-042). |
| 6    | **Deterministic tie-break**                  | Lexicographic order of the normalized condition text. This step never reflects author intent; reaching it emits `ambiguous-precedence` (below).                                                                                                                                     |

A negated width range ranks as the range it leaves at step 4: `not (width >= 40rem)` and
`not all and (min-width: 40rem)` are `(width < 40rem)`, a `max-width` query.

Pseudo-class table (low → high): structural (`:first-child`, `:last-child`, `:only-child`,
`:nth-*`, `:empty`) → `:is`/`:where`/`:not`/`:has` → `:link` → `:visited` → `:target` → `:hover` →
`:focus-within` → `:focus` → `:focus-visible` → `:active` → `:enabled` → `:checked` → `:indeterminate` →
`:placeholder-shown` → `:autofill` → `:required` → `:invalid` → `:disabled`.

**Why this order.** It reproduces what the original Tailwind components of the shadcn/ui port relied on:
state variants beat breakpoints (a `hover:` or `data-[state]:` style wins over `md:` at every width), and
attribute variants beat pseudo-class variants. The port broke exactly these cases under StyleX's
numeric priorities (U4). The ladder is
provisional pending an experiment that checks every condition combination used in the shadcn/ui port
against the Tailwind twin.

**Ambiguity diagnostic.** When one element's merged style holds two entries for the same longhand whose
condition sets tie through step 5, set different values, and can match at the same time (for example
`[data-state="open"]` and `[aria-expanded="true"]`), the compiler emits `ambiguous-precedence` and suggests
nesting one condition inside the other. Two entries with the same value are not ambiguous, since either order
renders the same. Two condition sets cannot match together when, on the element itself or on the same relation
anchor, they test one attribute for different values (`[data-size="sm"]` / `[data-size="lg"]`), test a
selector and its negation (`X` / `:not(X)`), or test different fixed positions counted from the same end
(`:last-child` / `:nth-last-child(2)`). Two `nearest()` reads of one relation with one `outside` set read one
element, the nearest anchor, so they cannot match together when their states cannot (D-136); two
`within()` reads are taken the same way. Nor can a query and the same query after `not`, in one `@media`,
`@supports` or `@container` on one container (`@media (hover: hover)` / `@media not (hover: hover)`): a
leading `not` negates all that follows it, and the legacy `not all and (…)` is `not (…)`. Only that pair is
proved, up to parentheses around a whole condition; a negation of a larger or another condition
(`not ((a) or (b))` / `(a)`), two negations and a query list are not. A pair is resolved, and not
reported, when the same style holds an
entry whose conditions include both sets: it beats each of them whenever both match, which is exactly what
nesting one condition inside the other writes. Exclusivity a library guarantees but selectors cannot express
(`[data-open]` / `[data-closed]`) is not assumed; the project declares it as `conditions.exclusive`
([11](./11-integrations.md#configuration)). A design system written for several libraries declares one
vocabulary per library as `conditions.exclusiveAcross`: two simple conditions that no vocabulary holds
together, each named by one, are exclusive, since a component is built on one library (D-099). An
attribute listed in `conditions.ownAttributes` is one the project's components write themselves, on
every library: a condition on it is named by no vocabulary for this rule, whichever names it (D-105).
`own(...attributes)` claims attributes so for one style, and every style built on its handle
(KRN-API-021), so a library's popups keep the vocabulary's meaning of the same attribute.

An entry whose own condition set holds two conditions the compiler knows never match one element
together (two values of one attribute, a selector and its `:not()`, two states of one `nearest()` read's anchor, a `conditions.exclusive` group, keys
of two `conditions.exclusiveAcross` vocabularies that no vocabulary holds together, two ranges of one media
feature in one unit that no value meets, a query and its negation) is not emitted (D-105).
The key that made it unreachable is the `unreachable-entry` info, unless only `exclusiveAcross` keeps
the pair apart: that is a style written once for several libraries, and it is left out quietly.

## Layer plan

**KRN-CAS-002** — Every emitted rule MUST be inside a named layer under `kirana` (D-012). The stylesheet
begins with a single order statement:

```css
@layer reset, base, kirana; /* user layers from config: before / after */
@layer kirana.tokens, kirana.themes, kirana.contextual, kirana.atoms;
```

| Layer               | Contains                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kirana.tokens`     | Variable-token declarations on `:root`, with the `@media (prefers-color-scheme: dark)` and mode-marker overrides of non-colour mode tokens; the custom properties relation anchors publish for `nearest()` reads (D-136). |
| `kirana.themes`     | `defineTheme` overrides, including their per-mode values.                                                                                                                                                                 |
| `kirana.contextual` | `select.*` styles, written in ladder order.                                                                                                                                                                               |
| `kirana.atoms`      | Element-own atoms (including `mode` handles' `color-scheme`), written in ladder order (D-036).                                                                                                                            |

With `layers.tiers` (D-114), `kirana.atoms` holds one sub-layer per tier of the ladder, an atom's
condition set's rank (steps 2 to 4), breadth and property rank (step 5), declared in ladder order at the
layer's start (`@layer t0, t1, …`), so a tier outranks the one before it by layer order wherever its
rules sit. Atoms of one tier keep their ladder order and share rules only within it.
`kirana.contextual` stays one block in ladder order.

Every atom selector has specificity (0,1,0), so within a layer the later rule wins and writing atoms in
ladder order is the whole precedence mechanism; no sublayer per ladder bucket is needed.

User layers named in configuration (`layers.before`, `layers.after`) are placed around `kirana` and are
the only place for global element styles such as a reset. Kirana emits no unlayered rules; this includes
custom-property assignments, which StyleX left unlayered (U3).

## Contextual styles

**KRN-CAS-006** — Styles created with `select.descendant()` or `select.child()` compile to
`.k… :where(<target>)` or `.k… > :where(<target>)` in `kirana.contextual`. Because that layer is below
`kirana.atoms`, any style the target element applies to itself wins, whatever its conditions (D-016).
Targets are one compound selector: an optional element name, classes, attribute selectors and
pseudo-classes (`span:last-child`, `a:hover`, `svg.ts-chart`; D-061) ([06](./06-authoring-api.md#select--contextual-descendant-styles)).
A condition nested in a target's style is the state of the element carrying the style, as under a
pseudo-element (KRN-CAS-007). A selector key written there with `&` before it (`"&:hover"`,
`"&[data-open]"`) says so: it is the condition set of the key without `&`, with the same merge, rank and
CSS, and is not the `select-state-on-parent` info. `&` joins the selector right after it, so `"& :hover"`
is `unknown-condition`, as is any `&` key outside a target, where only one element is styled (D-098).

**INFERENCE:** this replaces both StyleX's hand-down custom properties (A8) and Tailwind's
`[&_svg:not([class*='size-'])]` guard: the guard exists only because Tailwind's parent selector would
otherwise win.

## Pseudo-elements

**KRN-CAS-007** — Conditions inside a pseudo-element style apply to the originating element and are
emitted before the pseudo-element: `"::after": { backgroundColor: { ":hover": x } }` compiles to
`.k…:where(:hover)::after`. Attribute, relation and at-rule conditions are supported the same way, so a
position that differs per direction (`[data-swipe-direction="up"]` versus `"down"`) is one style with
per-condition values. Pseudo-element atoms form their own target in the merge table and are ranked by the
same ladder among themselves.

## Relations

### Compilation

A relation named `field` owns one marker class (`.kr…`), applied through `field.anchor`.

| Read                                  | Compiles to                          | Meaning                                                      |
| ------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| `field.within()`                      | `.k…:where(.kr… *)`                  | Reader is inside an anchor.                                  |
| `field.within(":hover")`              | `.k…:where(.kr…:hover *)`            | Reader is inside a hovered anchor.                           |
| `field.after(":checked")`             | `.k…:where(.kr…:checked ~ *)`        | Reader is a later sibling of a checked anchor.               |
| `field.before()`                      | `.k…:where(:has(~ .kr…))`            | Reader is an earlier sibling of an anchor.                   |
| `field.within(":has(:invalid)")`      | `.k…:where(.kr…:has(:invalid) *)`    | Reader is inside an anchor that contains an invalid control. |
| `field.nearest(":hover")`             | `@container style(--kv…: 1) { .k… }` | The nearest anchor above the reader is hovered.              |
| `field.nearest({ outside: content })` | `@container style(--kv…: 1) { .k… }` | Reader is inside an anchor, with no `content` anchor nearer. |

A `nearest()` read (D-136) compiles to a container style query on a custom property
the anchors publish, one per distinct read (relation, state and `outside` set) the stylesheet holds,
named as a variable token is. In `kirana.tokens`, the property is `0` on the relation's anchor and `1`
on it in the read's state (on any anchor, for a read with no state), and `0` on each `outside`
relation's anchor; every `0` rule is written before every `1` rule, all of specificity (0,1,0), so an
element that anchors both the relation and an `outside` one is the relation's. A custom property
inherits, so the value an element's parent holds is its nearest anchor's; the reader's atom is
written inside `@container style(--kv…: 1)`, on no named container, which every element is for a
style query, and which reads the parent, so an anchor reads the one above it (D-101). The query is
the innermost at-rule; several reads of one set share it (`style(--a: 1) and style(--b: 1)`), and a
size query on a named container stays its own rule around it. A stylesheet with no `nearest()` read
writes none of this. A container query is answered for the element a rule styles, so the read is
refused under a `select` target (`unsupported-contextual-target`) and a pseudo-element
(`unknown-condition`), where the element carrying the style is among that element's ancestors and an
anchor would read itself.

### Relation validation

**KRN-CAS-005** — The compiler MUST validate relations project-wide (D-015):

| Rule | Condition                                                                                                                                                                                                                                                            | Diagnostic                        |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| R1   | A relation is read but its `anchor` is never referenced anywhere in the project; not for a relation declared `{ optional: true }` (D-112).                                                                                                                           | `relation-without-anchor` (error) |
| R2   | An `anchor` is applied but the relation is never read; an exported relation only where the whole project was compiled, the configurations of one check together (D-090), and not for a relation declared `{ optional: true }` (D-112).                               | `relation-unused` (warning)       |
| R3   | In one JSX tree, a `within` or `nearest` reader has no anchor among its ancestors (a `parent` reader: on its parent) but an anchor is applied to a sibling or a descendant. A reader that carries the anchor itself reads an outer instance and is accepted (D-101). | `relation-placement` (error)      |
| R4   | In one JSX tree, an `after` reader has no earlier sibling carrying the anchor (a `before` reader: no later sibling) but one is applied elsewhere in that tree. A reader that carries the anchor itself reads another instance and is accepted (D-101).               | `relation-placement` (error)      |
| R5   | Two modules of one package declare a relation with the same name, so both share one marker.                                                                                                                                                                          | `relation-name-collision` (error) |

A `nearest()` read reads each relation it names in `outside` too: R1 reports one whose anchor is never
applied, and the read keeps it from R2. Being outside a read places nothing, so R3 does not apply to it
(D-136).

R1 is reported at the read: the property entry whose condition reads the relation first in the first
module, in path order, that reads it, or the site that writes the style when it was evaluated in another
module.

In a bundler build, R1 covers the relations whose declaring module the build compiled; one declared in a
module the build never compiled (a shared component reading an ancestor this application does not
render) is left to `kirana-style check`, which compiles every module, the script blocks of Vue, Svelte and
Astro components and Angular templates' `[sx]` included (D-062).

An element whose own `sx` carries a relation's anchor and a `within`, `parent` or `nearest` read of it with a
state (`form.within('[data-disabled="true"]')`) is accepted by R3, as an outer instance, but it never
reads the element's own state: `relation-read-on-anchor` (info) names the state and the condition key
that reads it on the element itself (D-101). A read with no state, as a group nested in its
own kind writes, and an `after` or `before` read, where a repeated part reads the one beside it, are
not reported.

Any reference to `field.anchor` counts as applying it for R1 and R2 — in an `sx` array, a component prop,
`props()` or a render prop, or a template's `sx` (Vue's, Svelte's or Astro's, Angular's `[sx]`, Ember's
`{{sx}}`), which compiles at runtime and whose `.anchor` chains the build and the lint rules read with the
module the template sees, as `kirana-style check` and the language server read its
bindings (except Ember's: neither reads a `.gjs` or `.gts` file) — because anchors routinely
travel through components. Placement that crosses
component boundaries cannot always be proven statically. Such reads produce no
diagnostic, and `kirana-style analyze` lists them as "unproven relation reads" so they can be covered by the
conformance suite.

## Precedence tracing

**KRN-CAS-008** — For any element (by source span) and longhand, the compiler MUST be able to explain the
winning value: every matching entry, the ladder step that ordered each pair, and the layer each atom
landed in. This explanation backs `kirana-style trace` and the language server's hover
([12-tooling-and-dx](./12-tooling-and-dx.md)).

```text
$ kirana-style trace src/components/drawer.tsx:88 justifyContent
justifyContent at src/components/drawer.tsx:88
  ✓ center                   @media (width >= 48rem)          kirana.atoms       step 2 (1 condition > 0)
    start                    base                             kirana.atoms
```

On a `recipe()` the explanation names the part each entry comes from (the base, a variant option or a
compound variant, and its slot). Two entries of one slot with the same key are ordered by the recipe's
merge, the later part replacing the earlier, not by the ladder (step 0, `merge`). For tools,
`kirana-style trace --format json` gives each entry as data: value, each condition with its kind
(`pseudo`, `attribute`, `media`, `container`, `supports`, `relation` with the relation's name and
placement, and for a `nearest` read the relations `outside` it), layer, target, class, recipe part, step
and reason; the text format names a relation read as it is written (`card.nearest(:hover)`). Several `file:line property` pairs are
answered in one run, each file compiled once, and `Driver.trace()` answers the same from code
(D-096).
