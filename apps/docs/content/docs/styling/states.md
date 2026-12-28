---
title: Component states
description: Style a headless component's states (checked, open, the side a popup opened on) with typed condition keys, from Base UI, Radix UI, Headless UI, React Aria, Ark UI and the other headless libraries, or any library that marks state with attributes.
section: composition
order: 1.5
keywords:
  [
    states,
    data attributes,
    base ui,
    ark ui,
    react aria,
    zag,
    headless,
    checked,
    open,
    data-state,
    condition keys,
    "@kirana-style/states",
  ]
---

# Component states

A headless component library renders the behaviour and leaves the styling to you. It
tells you each part's state through data attributes: a switch's root gets
`data-checked` when it is on, a popup gets `data-side="bottom"` when it opened
below its trigger. In Kirana those are [condition keys](/docs/styling/conditions),
and `@kirana-style/states` lists them, so you pick a state instead of typing its
attribute:

```tsx
import { css } from "@kirana-style/core"
import { Select, Switch } from "@kirana-style/states/base-ui"

const styles = {
  track: css({
    backgroundColor: {
      base: "gray",
      [Switch.Root.checked]: { base: "blue", [Switch.Root.disabled]: "silver" },
    },
  }),
  thumb: css({
    translate: { base: "0", [Switch.Thumb.checked]: "1rem" },
  }),
  popup: css({
    marginTop: { [Select.Popup.side.bottom]: "4px" },
    marginBottom: { [Select.Popup.side.top]: "4px" },
  }),
}
```

- **A misspelt state is a type error.** `Switch.Root.chekced` does not exist, and
  your editor completes the states a part has.
- **Hover shows the library's own words.** Each state carries its description,
  `Present when the switch is checked.`, as Base UI writes it.
- **It is a condition like any other.** A state nests inside another, sits beside
  `media()`, reads through a [relation](/docs/styling/relations)
  (`field.within(Switch.Root.disabled)`) and goes in [recipes](/docs/styling/recipes).
  The compiler checks it as it checks every condition: above, `checked` and
  `disabled` can hold together, so the nested value says which wins.
- **Nothing ships.** Each entry is a plain string, `Switch.Root.checked` is
  `"[data-checked]"`; the compiler reads it and it leaves nothing behind.

The style is not tied to one part, so one handle can style several parts that
share a state, or the same state of your own component.

## Install

<!-- ::install packages="@kirana-style/states" -->

Apply the handles to Base UI's parts with [`props()`](/docs/styling/external-components),
since the parts do not read `sx`:

```tsx
import { props as styleProps } from "@kirana-style/core"
import { Switch as Base } from "@base-ui/react/switch"

export function Switch() {
  return (
    <Base.Root {...styleProps(styles.track)}>
      <Base.Thumb {...styleProps(styles.thumb)} />
    </Base.Root>
  )
}
```

## The vocabularies

Each one is generated from what its library publishes about its parts, so the
names are the library's own and a state the library does not document is not
there. CI regenerates them and checks every name against the library's exports.

<!-- consistency: subset -->

| Import                               | Library                                                                         | Generated from                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `@kirana-style/states/base-ui`       | Base UI                                                                         | each part's `*DataAttributes` declarations, and the open state its mapping writes                  |
| `@kirana-style/states/ark-ui`        | Ark UI, on React, Vue, Solid and Svelte                                         | `@zag-js/docs`, the reference of the Zag machines Ark UI runs on, and their code                   |
| `@kirana-style/states/react-aria`    | React Aria Components                                                           | each component's render props, by their `@selector`                                                |
| `@kirana-style/states/reka-ui`       | Reka UI, for Vue                                                                | each part's template and the objects it binds, as shipped                                          |
| `@kirana-style/states/bits-ui`       | Bits UI, for Svelte                                                             | the state classes of each part and of what it renders, by the types of their `props`               |
| `@kirana-style/states/ng-primitives` | Angular Primitives                                                              | each part's data and host bindings, its interactions, what it composes, and what its portal writes |
| `@kirana-style/states/ui-sdk`        | ui-sdk, on React, Vue, Svelte, Solid and as web components                      | each slot's `attrs`, what its `bind` writes, and the helpers both reach                            |
| `@kirana-style/states/kirana-ui`     | Kirana Primitives, on React, Vue, Svelte, Solid, Angular and as custom elements | the vocabulary the library publishes as data, `@kirana-ui/vocabulary`                              |
| `@kirana-style/states/radix-ui`      | Radix UI, for React                                                             | each part's data attributes and those of what it renders through, with the values its types fix    |
| `@kirana-style/states/headless-ui`   | Headless UI, for React                                                          | the slot each part's render writes, its transition and anchor, typed by its declarations           |
| `@kirana-style/states/kobalte`       | Kobalte, for Solid                                                              | what each part's JSX writes, through the contexts it reads and the components it renders           |
| `@kirana-style/states/ariakit`       | Ariakit, for React                                                              | each component's hook and the hooks it composes, by the ARIA and data attributes they write        |
| `@kirana-style/states/melt`          | Melt, for Svelte                                                                | each builder's parts, what their getters return, and the side its positioning writes               |
| `@kirana-style/states/spartan-ng`    | spartan's brain, for Angular                                                    | each part's bindings, those of what it extends and composes, and what its code writes              |
| `@kirana-style/states/angular-aria`  | Angular Aria                                                                    | each directive's host bindings, ARIA ones included, by the types of what they read                 |

They differ where the libraries do:

- **Base UI and Ark UI** have parts: `Select.Popup.side.bottom`,
  `Switch.Thumb.state.checked`. Ark UI marks most states with one attribute's
  values (`data-state="checked"`), so `state` holds one key per value.
- **Ark UI's orientation**, which Zag describes only in prose, takes its values
  from Zag's own type, as Base UI's does: `Tabs.Root.orientation.vertical`.
- **Ark UI's parts** also have what their prop getter in Zag's code sets where
  the reference leaves it out, as on Radio Group's items:
  `RadioGroup.Item.state.checked`. Segment Group runs Radio Group's machine and
  has the same parts.
- **An Ark UI part built on another part's getter** has that getter's states:
  `Menu.CheckboxItem.state.checked` takes the option item's, and
  `DatePicker.TableCellTrigger.today` the day cell's. A root provider has no
  entry: it renders the root's element, which `Root`'s keys style.
- **React Aria** names a component per part, with no namespace:
  `Button.focusVisible`, `ListBoxItem.selected`. A state a component inherits
  from another's render props is there too.
- **ui-sdk** writes the same attributes in every framework, since one core
  writes them, so one vocabulary serves every adapter, its web components
  included. A component with one part has its states at the top, as Base UI's
  Button: `Button.pending`.
- **ui-sdk's parts** also have what their component writes on them as they
  change, such as the item a menu highlights (`Menu.Item.highlighted`), and a
  state's values come from ui-sdk's types where its code computes them:
  `Tabs.Root.orientation.vertical`, `Toast.Root.swipeDirection.left`.
- **ui-sdk's states** are its data attributes: where ui-sdk marks a navigation
  menu's current link `aria-current="page"`, it writes `data-current` beside it,
  `NavigationMenu.Link.current`.
- **An element ui-sdk creates** and names with a `data-slot` of its own is a
  part too, with what its code writes on it: each token's host in a token
  input, `TokenInput.Host.selected`.
- **Kirana Primitives** publishes its vocabulary as data, generated from the
  part definitions its core runs on, the same on every framework and on its
  custom elements, so `@kirana-style/states/kirana-ui` is a copy of it, its
  exclusive groups included (a value's name camelCased as in every vocabulary
  here: `side.inlineStart`), and also names each part's custom properties:
  `variables.Popover.Positioner.transformOrigin`. It writes Base UI's attribute
  names (`sharesNamesWith`), so a style written with Base UI's keys holds for its
  parts.
- **Reka UI, Bits UI and Angular Primitives** document their states only in
  prose, so their vocabularies are read from the code the packages ship, with
  no descriptions. A value the code computes rather than writes, such as Reka
  UI's `side`, is its attribute's presence.
- **Reka UI's `state`** is never a bare presence: Reka always writes it with a
  value, so each part has a key per value, also where the code computes it:
  - through the helper or the context the part reads, as
    `Progress.Indicator.state.loading` and `Dialog.Content.state.open`;
  - through the component a part renders its element with, as
    `RadioGroup.Item.state.checked` from the radio inside it;
  - the tooltip's content and trigger write `delayed-open` or `instant-open`
    as they open, and share `open`, `[data-state$="open"]`, matching either.
- **Bits UI's parts** have the states of the components they render, however
  deep. Every floating content has the side and alignment its floating layer
  places it at, as its arrow has the side: `Popover.Content.side.bottom`,
  `Select.Content.align.start`, `DropdownMenu.SubContent.side.right`. A
  `ContentStatic` part, which nothing positions, has neither.
- **Angular Primitives** keys the primitive named for its component
  (`ngpPopover`) as `Root`, and lists the interactions a primitive turns on
  (hover, press, focus) as its states. Two directives, Combobox and Toast, bind
  their attributes in their `host` instead, which is read too:
  - a state set or left off is a presence, as elsewhere;
  - a boolean is written as text, so it has two keys:
    `Toast.Root.visible.true` is `[data-visible="true"]`, since a hidden toast
    still carries the attribute.

  A state whose type fixes its values has one key per value, from the
  library's own types: `Tabs.Tabset.orientation.vertical`,
  `Menu.Trigger.placement.bottomStart`, `Avatar.Root.status.loaded`.

  A part built on another primitive has that primitive's states too, at any
  depth:
  - the accordion's item, trigger and content call the collapsible's, so
    `Accordion.Trigger.disabled` is `[data-disabled]`;
  - a menu item calls the button's (`Menu.Item.hover`), and a checkbox the
    form control's (`Checkbox.Root.invalid`);
  - a directive has its host directives' states, as the dialog has its focus
    trap's (`Dialog.Root.focusTrap`).

  A state written both empty and with a value has a key per value, and `any`
  for the attribute's presence, whatever its value:
  - the button writes `data-disabled="soft"` when it is disabled but
    focusable, and an empty one when it is fully disabled;
  - so `Button.Root.disabled.soft` is `[data-disabled="soft"]`, and
    `Button.Root.disabled.any` is `[data-disabled]`;
  - every part built on the button has both, as `Menu.Item.disabled.any` for a
    disabled menu item.

  The portal marks the elements it renders as they come and go, with
  `data-enter` and `data-exit`, which no directive binds; the parts it renders
  have them too:
  - an overlay's content, the part placed where the overlay positions it
    (`Popover.Root.enter`, `Select.Dropdown.exit`), with the overlay's
    `instant` as well;
  - a toast (`Toast.Root.exit`), and a dialog and its overlay, through the
    exit animation they host (`Dialog.Overlay.enter`).

- **Radix UI** writes most states as values of `data-state`, as in
  `Dialog.Content.state.open`. A part has the states of what it renders
  through:
  - menu, popover, select and tooltip content carry the popper's `side` and
    `align`;
  - items carry the `orientation` their roving focus writes;
  - the tooltip's `state.open` matches either delay, as Reka UI's does.
- **Headless UI and Ariakit** export each piece as a component of its own, so
  their vocabularies have no parts, as React Aria's: `MenuItems.open`,
  `Select.expanded`.
- **Headless UI** writes a state while its render prop's field is true:
  - the transition states when a part has `transition`;
  - `anchor` while a panel is anchored, as `MenuItems.anchor.bottomStart`;
  - a panel entering has `closed` beside `open`, so it exports no
    `exclusive` pair.
- **Ariakit and Angular Aria** mark most states with ARIA attributes. A key
  names the attribute and matches its `"true"` value:
  - `Select.expanded` is `[aria-expanded="true"]`;
  - a key per value where there are more, as `Checkbox.checked.mixed`;
  - Ariakit's `focus` is the item a composite marks while focus stays on the
    composite.
- **Kobalte** says open as `expanded` and `closed`, and a toast as `opened`:
  - `Dialog.Content.expanded` is `[data-expanded]`;
  - every part of a form control, its label and messages included, carries
    the control's validity, `required`, `readonly` and `disabled`;
  - its popper content writes no side.
- **Melt's** components are its builders, each part named by the marker Melt
  puts on it: `accordion.getItem(i).trigger` is `Accordion.Trigger`. A select
  option's selection, which Melt marks only with `aria-selected`, has no key.
- **spartan's brain** writes an overlay's state on the overlay's pane and
  backdrop, the elements its content's and overlay's class reaches:
  - `Dialog.Content.state.open` is `[data-state="open"]`;
  - a state Angular writes as `"true"` or `"false"` has one key matching
    `"true"`, as `Switch.Root.disabled`;
  - its toasts, which brain does not export, have no entry.

| State                     | Example                       | Selector                     |
| ------------------------- | ----------------------------- | ---------------------------- |
| Present or absent         | `Switch.Root.checked`         | `[data-checked]`             |
| One of a set of values    | `Select.Popup.side.inlineEnd` | `[data-side="inline-end"]`   |
| Present with any value    | `Button.Root.disabled.any`    | `[data-disabled]`            |
| Values that end alike     | `Tooltip.Content.state.open`  | `[data-state$="open"]`       |
| Free text or a number     | `Accordion.Item.index`        | `[data-index]`, its presence |
| A component without parts | `Toggle.pressed`              | `[data-pressed]`             |

How states are named:

- **Values are in camel case:** `inlineEnd` for `inline-end`.
- **React Aria's states are named for its render props, without `is`:**
  `isFocusVisible` is `focusVisible`.

## States that never hold together

A part is checked or unchecked, open or closed, never both. Two values of one
attribute say so on their own, but Base UI marks those with two attributes
(`data-checked`, `data-unchecked`), and nothing in the selectors proves they
exclude each other. So a property set under both is reported as
`ambiguous-precedence`, a warning that the order between them is left to chance.

Each vocabulary exports the groups its library sets one at a time. Give them to
[`conditions.exclusive`](/docs/reference/config) in your configuration, and the
compiler knows:

```ts file="kirana.config.ts"
import { defineConfig } from "@kirana-style/core/config"
import { exclusive } from "@kirana-style/states/base-ui"

export default defineConfig({ conditions: { exclusive } })
```

The groups are what the library documents: a state and its opposite, both on one
part.

| A state         | and its opposite |
| --------------- | ---------------- |
| `checked`       | `unchecked`      |
| `open`          | `closed`         |
| `startingStyle` | `endingStyle`    |
| `valid`         | `invalid`        |

Ark UI and React Aria mark those with one attribute's values or not at all, so
their lists are empty.

### One look for several libraries

A design system that writes each component once for several libraries spreads
every library's key for a state: Base UI's `[data-starting-style]` and React Aria's
`[data-entering]` for a popup's first frame. A component is built on one library,
so those keys never meet on an element, but nothing in the selectors says so, and
each pair is reported. `conditionsOf()` gives the compiler each library's
exclusive states and one vocabulary per library; two keys that no single library
sets are then exclusive:

```ts file="kirana.config.ts"
import { defineConfig } from "@kirana-style/core/config"
import { conditionsOf } from "@kirana-style/states"
import * as baseUi from "@kirana-style/states/base-ui"
import * as reactAria from "@kirana-style/states/react-aria"

export default defineConfig({
  conditions: conditionsOf(baseUi, reactAria),
})
```

It returns `exclusive`, every vocabulary's groups once, and `exclusiveAcross`,
which `exclusiveAcross()` from the same package also gives on its own.

Keys that both libraries set, such as `[data-disabled]`, still meet as they would
on any element, so a vocabulary that shares another's attribute names, as Kirana
Primitives shares Base UI's, can stand beside it. A library that publishes its
states in this shape works as a vocabulary too: `@kirana-ui/vocabulary/keys` is
one.

## Other libraries, and your own components

A vocabulary is a plain object of selectors, so writing one takes a few lines. Any
library that marks state with attributes works, as do the components you write
yourself (`data-state="open"`). Put it in a module of your project:

```ts file="src/states.ts"
export const Dialog = {
  Content: {
    open: '[data-state="open"]',
    closed: '[data-state="closed"]',
  },
} as const
```

```tsx
import { css } from "@kirana-style/core"
import { Dialog } from "./states"

const content = css({
  opacity: { base: 1, [Dialog.Content.closed]: 0 },
  scale: { [Dialog.Content.open]: 1, [Dialog.Content.closed]: 0.95 },
})
```

`as const` is what makes a misspelt state an error. The compiler knows two values
of one attribute never hold together, so `open` and `closed` need no nesting.

## Next

<!-- ::start:cards -->

- [Conditions](/docs/styling/conditions): Every key a condition can be.
- [Relations](/docs/styling/relations): Style an element from another element's
  state.

<!-- ::end:cards -->
