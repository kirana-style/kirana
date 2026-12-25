---
title: Relations
description: Style an element from another element's state, as group and peer variants do, with the anchor stated in the source.
section: composition
order: 2
keywords:
  [
    relation,
    group,
    peer,
    anchor,
    within,
    parent,
    after,
    before,
    nearest,
    outside,
    state,
  ]
---

# Relations

Sometimes an element's style depends on _another_ element's state: a label that
dims when its field is disabled, an icon that rotates when its menu is open.

A relation names that connection once, and both ends refer to it:

```tsx
import { css, relation } from "@kirana-style/core"

export const field = relation("field")

const styles = {
  root: css({ display: "grid", gap: "0.25rem" }),
  label: css({
    opacity: {
      base: 1,
      [field.within('[data-disabled="true"]')]: 0.5,
    },
  }),
}

export function Field({ disabled, children }) {
  return (
    <div data-disabled={disabled} sx={[field.anchor, styles.root]}>
      <label sx={styles.label}>{children}</label>
    </div>
  )
}
```

`field.anchor` marks the element whose state is read. `field.within(state)` reads
it from a descendant.

<!-- ::figure-relation -->

## The four reads

| Read             | Means                                | Tailwind equivalent  |
| ---------------- | ------------------------------------ | -------------------- |
| `within(state?)` | the anchor is an **ancestor**        | `group-*`            |
| `parent(state?)` | the anchor is the **parent**         | `*:`, from the child |
| `after(state?)`  | the anchor is an **earlier sibling** | `peer-*`             |
| `before(state?)` | the anchor is a **later sibling**    | none                 |

The `state` argument is any selector the anchor may match, such as
`'[data-open]'`, `":hover"` or `'[data-size="lg"]'`. Omit it to mean "the anchor exists", which is
how you style by structure rather than state.

## The nearest anchor

`within` reads any anchor above the element, and anchors nest. A dark surface
inside a light one inside a dark one gives a paragraph in the innermost both the
dark and the light value, and the stylesheet's order picks one. `nearest(state?)`
reads only the nearest anchor above the element:

```tsx
import { css, relation } from "@kirana-style/core"

export const tone = relation("tone")

const styles = {
  surface: css(tone.anchor, {
    backgroundColor: { base: "white", '[data-tone="dark"]': "black" },
  }),
  text: css({
    color: {
      base: "black",
      [tone.nearest('[data-tone="dark"]')]: "white",
      [tone.nearest('[data-tone="light"]')]: "black",
    },
  }),
}

export function Surface({ tone: value, children }) {
  return (
    <section data-tone={value} sx={styles.surface}>
      {children}
    </section>
  )
}

// White: the nearest surface is dark, whatever is around it.
;<Surface tone="dark">
  <Surface tone="light">
    <Surface tone="dark">
      <p sx={styles.text}>Fine print</p>
    </Surface>
  </Surface>
</Surface>
```

The one nearest anchor cannot be dark and light at once, so the two values need
no order between them, and a key that asks for both is `unreachable-entry`.

### Where the search stops

`outside` names relations whose anchors end the search, one or an array. A card
pads its own parts but not the content slotted into it, until a card inside that
content starts again:

```tsx
const card = relation("card")
const content = relation("content")

const styles = {
  part: css({
    padding: { base: 0, [card.nearest({ outside: content })]: "1rem" },
  }),
}
```

An element that anchors both is a card to what is inside it. With neither a
state nor `outside`, the read is `within()`.

### How it compiles

Each anchor publishes the read in a custom property, `0` on the anchor and `1` in
the read's state, and an `outside` anchor sets it back to `0`. A custom property
inherits, so an element sees its nearest anchor's value, and the read is a
container style query on it:

```css
@layer kirana.tokens {
  .kr7anx {
    --kvxQnF: 0;
  }
  .kr7anx:where([data-tone="dark"]) {
    --kvxQnF: 1;
  }
}
@layer kirana.atoms {
  @container style(--kvxQnF: 1) {
    .k50-FLz0_4U33 {
      color: white;
    }
  }
}
```

The query reads the value the element's parent holds, so an anchor that reads
its own relation reads the one above it, as `within` does. Style queries on
custom properties need Chrome 111, Safari 18 and Firefox 151; for older targets
the stylesheet keeps them as written and the read never matches there.

A container query is answered for the element a rule styles, which under a
`select` target is the target and under a pseudo-element is the pseudo-element.
The element carrying the style is among its ancestors there, so an anchor would
read itself: the read is refused in both places, as
`unsupported-contextual-target` and `unknown-condition`.

## Why declare it at all

Because the compiler checks it. Two errors you get for free:

- **`relation-without-anchor`**: a style reads a relation, but nothing applies
  its anchor. In a class-string system this is a `group-hover:` that silently
  never fires. An application's build checks the relations whose module it
  compiled, so a shared component may read an ancestor that only some
  applications render; `kirana-style check` checks every relation in the project.
- **`relation-placement`**: the anchor cannot be proven to be in the right
  position: `after()` used where the anchor is not an earlier sibling, for
  example.

A relation that is anchored and never read is reported too (`relation-unused`),
so dead relations do not accumulate, unless it is optional (below). One that its module keeps to itself is
checked in every build. One that is exported is checked where the whole project
is compiled, by `kirana-style check` and in your editor: a bundler build compiles
only the modules it reaches, so a shared component's reader may simply not be
in this application. In a workspace, check from its root: the configurations
checked together are one project, so a relation a package exports and only an
app reads is read. Checked alone, the package reports it. And because a relation is identified by its
package and name, two modules of one package that both write `relation("card")`
would share one marker without meaning to: `relation-name-collision` names both
files. Export the relation from one module and import it where it is read.

A module that holds only the reads, with no `css()` of its own, compiles them too.
A relation named in a `nearest()` read's `outside` is read too: its anchor must
be applied somewhere, and the read keeps it from `relation-unused`.

A component set installed one item at a time can have a reader whose anchor's
component is not installed: a select that fills the Field it sits in, in a
project without Field. It can also have an anchor whose readers are not
installed: a Tooltip that anchors a relation for the Kbd inside it, in a project
without Kbd. Declare that relation optional, and the read is left alone where no
anchor exists, where it never matches, and the anchor where nothing reads it:

```ts
export const fieldScope = relation("field", { optional: true })
```

Where both are installed, an optional relation is placed and checked like any
other; only the missing anchor or the missing reader is not reported.

### Nested in its own kind

A component can read its own relation to know it sits inside another of its
kind: shadcn/ui's FieldGroup tightens a group directly inside another group. The
group anchors the relation and reads it from the parent:

```tsx
const group = relation("field-group")

const styles = {
  group: css(group.anchor, {
    gap: { base: "1.75rem", [group.parent()]: "1rem" },
  }),
}
```

An element that carries an anchor and reads it can only mean an outer one, so the
placement check accepts it, for both kinds of ancestor read. A parent read reaches
the anchor's children only, where `within` reaches any depth: a port of `*:w-full`
written with `within` would also widen a grandchild inside a wrapper.

A read with a state there, such as a form that reads
`form.within('[data-disabled="true"]')`, is reported as `relation-read-on-anchor`,
an info: it never sees the form's own state, which a plain condition key reads.

The same holds beside it. shadcn/ui's `ItemContent` keeps its width when it
follows another, and its caller is the one that repeats it, so the part anchors
the relation and reads it `after()`:

```tsx
const content = relation("item-content")

const styles = {
  content: css(content.anchor, {
    flex: { base: "1 1 0%", [content.after()]: "none" },
  }),
}
```

The placement check accepts an `after()` or `before()` read on an element that
carries its own anchor: another instance beside it, which only the caller's tree
holds.

## Anchors are placed, not guessed

The anchor must sit on the element whose state you are reading. That sounds
obvious, and it is the most common mistake when porting: the state lives on the
root, the anchor gets attached to an inner wrapper, and the read never matches.

```tsx
// The attribute and the anchor belong on the same element.
<div data-state={open ? "open" : "closed"} sx={[menu.anchor, styles.root]}>
```

## `:has()` is not a relation

Styling a parent by its children is a plain condition, because the selector does
it on its own:

```tsx
css({
  paddingBlockEnd: { ":has([data-slot='footer'])": "0.5rem" },
})
```

Relations exist for the other direction (a descendant or sibling reading state
that lives elsewhere), where CSS needs the two ends to agree on a class.

## Precedence

A relation read is its own condition class, ranked below attributes and
pseudo-classes on the element itself, and above at-rules
([ladder](/docs/styling/precedence), step 3). So an element's own `:hover` beats a
value that depends on an ancestor's `:hover`, which is what an author usually
means.

A `nearest()` read ranks as `within()` does: the query that writes it is not an
at-rule condition on the ladder.

A parent read is the exception: it ranks as a pseudo-class, as the
`:where([data-slot] > *)` selector it replaces does. A group inside another group
takes the nested gap over a style's wider one without restating it under every
style.
