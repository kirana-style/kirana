# @kirana-style/states

Component states as [Kirana](https://kirana.style) condition keys, for Base UI, Ark UI, React Aria,
Reka UI, Bits UI, Angular Primitives, ui-sdk, Kirana Primitives, Radix UI, Headless UI, Kobalte,
Ariakit, Melt, spartan and Angular Aria. A headless UI library tells
its parts' states through data attributes (`data-checked`, `data-side="bottom"`); this package lists
them, per component and part, as the selectors Kirana's conditions already take. A misspelt state is
a type error, and the editor shows the library's own description of each one.

```ts
import { css } from "@kirana-style/core"
import { Select, Switch } from "@kirana-style/states/base-ui"

export const track = css({
  backgroundColor: {
    base: "gray",
    [Switch.Root.checked]: { base: "blue", [Switch.Root.disabled]: "silver" },
  },
})

export const popup = css({
  marginTop: { [Select.Popup.side.bottom]: "4px" },
})
```

Each entry is a plain string (`Switch.Root.checked` is `"[data-checked]"`), so it works wherever a
condition does: nested in another, beside `media()`, in a relation (`field.within(Switch.Root.disabled)`)
and in recipes. The package has no runtime: the compiler reads the strings and they leave nothing
behind.

<!-- consistency: subset -->

| Subpath           | Library                                                                                                   | Generated from                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./base-ui`       | [Base UI](https://base-ui.com) (`@base-ui/react`)                                                         | each part's published `*DataAttributes` module, and the open state its mapping writes                                                                                  |
| `./ark-ui`        | [Ark UI](https://ark-ui.com), on React, Vue, Solid and Svelte                                             | `@zag-js/docs`, the data attributes of Zag's machines, and their code                                                                                                  |
| `./react-aria`    | [React Aria Components](https://react-spectrum.adobe.com/react-aria/)                                     | each component's render props, by their `@selector`                                                                                                                    |
| `./reka-ui`       | [Reka UI](https://reka-ui.com), for Vue                                                                   | each part's template and the objects it binds, as shipped                                                                                                              |
| `./bits-ui`       | [Bits UI](https://bits-ui.com), for Svelte                                                                | the state classes of each part and of what it renders, by the types of their `props`                                                                                   |
| `./ng-primitives` | [Angular Primitives](https://angularprimitives.com) (`ng-primitives`)                                     | each part's data and host bindings, its interactions, those of what it composes, and what its portal writes                                                            |
| `./ui-sdk`        | [ui-sdk](https://ui-sdk.dev) (`@ui-sdk/core`), on React, Vue, Svelte, Solid and as web components         | each slot's `attrs`, what its `bind` writes, and the helpers both reach                                                                                                |
| `./kirana-ui`     | Kirana Primitives (`@kirana-ui/vocabulary`), on React, Vue, Svelte, Solid, Angular and as custom elements | the vocabulary the library publishes as data, its exclusive groups and custom properties included                                                                      |
| `./radix-ui`      | [Radix UI](https://radix-ui.com/primitives) (`radix-ui`), for React                                       | each part's data attributes, and those of the components and `asChild` wrappers it renders through, with the values its declared types fix                             |
| `./headless-ui`   | [Headless UI](https://headlessui.com) (`@headlessui/react`)                                               | the slot each part's render writes, the transition and anchor helpers it calls and what it renders through, typed by its declarations                                  |
| `./kobalte`       | [Kobalte](https://kobalte.dev) (`@kobalte/core`), for Solid                                               | what each part's JSX writes on its element, through the contexts it reads and the components it renders, with values from its declared types                           |
| `./ariakit`       | [Ariakit](https://ariakit.com) (`@ariakit/react`)                                                         | each component's hook and the hooks it composes, by the `aria-*` and data attributes they write                                                                        |
| `./melt`          | [Melt](https://next.melt-ui.com) (`melt`), for Svelte                                                     | each builder's parts, the data attributes their getters and methods return through the helpers and items they reach, and the side and alignment its positioning writes |
| `./spartan-ng`    | [spartan](https://spartan.ng)'s brain (`@spartan-ng/brain`), for Angular                                  | each part's host and template bindings, those of what it extends and composes, and what code writes on its element                                                     |
| `./angular-aria`  | [Angular Aria](https://www.npmjs.com/package/@angular/aria) (`@angular/aria`)                             | each directive's host bindings, ARIA ones included, by the declared types of what they read                                                                            |

Each subpath also exports `exclusive`: the states its library sets one at a time (`checked` and
`unchecked`, `open` and `closed`), for `conditions.exclusive` in `kirana.config`, so a property set
under both is not `ambiguous-precedence`:

```ts
import { defineConfig } from "@kirana-style/core/config"
import { exclusive } from "@kirana-style/states/base-ui"

export default defineConfig({ conditions: { exclusive } })
```

A design system that writes each component once for several libraries passes `conditionsOf()`, from
the package's root, the vocabularies its components are built on. It returns every vocabulary's
`exclusive` groups once, and `exclusiveAcross`, one vocabulary per library: two state keys no single
library sets never meet on an element, so their pairs are not reported either.

```ts
import { conditionsOf } from "@kirana-style/states"
import * as baseUi from "@kirana-style/states/base-ui"
import * as reactAria from "@kirana-style/states/react-aria"

export default defineConfig({ conditions: conditionsOf(baseUi, reactAria) })
```

`exclusiveAcross(...vocabularies)` alone gives the second. A library's own module of keys in this shape
(its components as capitalised exports, beside `exclusive`) is a vocabulary too: Kirana Primitives'
`@kirana-ui/vocabulary/keys` is one, and `./kirana-ui` is a copy of it, a value's name camelCased as in
every vocabulary here (`side.inlineStart` where the library writes `side["inline-start"]`). Each
vocabulary's first line names the release of its library it was generated from.

A state that takes values (`side`, `align`, `orientation`) has one key per value, in camel case
(`Select.Popup.side.inlineEnd` is `'[data-side="inline-end"]'`). A state whose value is free text or
a number (`index`) is its attribute's presence. Angular Primitives' states take their values from
the type of what they bind (`NgpOrientation`, `NgpPlacement`, `NgpAvatarStatus`), so
`Tabs.Tabset.orientation.vertical` is `'[data-orientation="vertical"]'`, and a part built on another
primitive has its states too (`Accordion.Item.open` from the collapsible it calls, `Menu.Item.hover`
from the button). A state written both empty and with a value has a key per value and `any`, the
attribute's presence whatever its value: Button writes `data-disabled="soft"`, or an empty
`data-disabled` when it is fully disabled, so `Button.Root.disabled.any` is `"[data-disabled]"` and
`Button.Root.disabled.soft` `'[data-disabled="soft"]'`, as on every part built on the button
(`Menu.Item.disabled.any`). The elements Angular Primitives' portal renders have the `enter` and
`exit` it marks them with as they come and go: an overlay's content (`Popover.Root.enter`,
`Select.Dropdown.exit`, with the overlay's `instant`), a toast, and a dialog and its overlay. Reka
UI's `state` always has its values, read through the helper or the context a part reads
(`Progress.Indicator.state.loading`) and the component it renders its element with
(`RadioGroup.Item.state.checked`); the tooltip's `delayed-open` and `instant-open` share `open`,
`'[data-state$="open"]'`. Ark UI's `orientation` takes its values from Zag's
`Orientation` type (`@zag-js/types`), since Zag's reference describes it in prose. Ark UI's parts
also have what their prop getter in Zag's code sets and the reference leaves out, through the helpers
it spreads: Radio Group's `Item`, `ItemText` and the item states of its `ItemControl`. Segment Group,
which runs Radio Group's machine, has the same parts under its own name. A part whose component merges
another part's getter onto its element has that getter's states: `Menu.CheckboxItem` and
`Menu.RadioItem` the option item's, Date Picker's `TableCell` and `TableCellTrigger` those of the
day, month and year cells, and a part that mounts and unmounts the `open` and `closed` Ark UI's
presence writes (`Tabs.Content.state.open`). `RootProvider` has no entry: it renders `Root`'s
element, which `Root`'s keys style. A ui-sdk part also has what its component writes on it as it
changes, as the item a menu highlights (`Menu.Item.highlighted`), and a state's values come from
ui-sdk's types where its code computes them (`Tabs.Root.orientation.vertical`,
`Toast.Root.swipeDirection.left`). Its states are its data attributes: a navigation menu's current
link, which ui-sdk marks `aria-current="page"`, is `NavigationMenu.Link.current`, the
`data-current` it writes beside it. An element ui-sdk creates and names with a `data-slot` of its own
is a part too, with what its code writes on it: each token's host in a token input
(`TokenInput.Host.selected`).

Radix UI writes most states as values of `data-state` (`Dialog.Content.state.open`), and a part has
the states of what it renders through: menu, popover, select and tooltip content carry the popper's
`side` and `align`, and items the `orientation` roving focus writes. Its tooltip's `state.open`
matches either delay, as Reka UI's does. Headless UI and Ariakit export each piece as a component of
its own, so their vocabularies are flat, as React Aria's is (`MenuItems.open`, `Select.expanded`).
Headless UI writes a state while its render prop's field is true, the four transition states when a
part has `transition`, and `anchor` while a panel is anchored (`MenuItems.anchor.bottomStart`); a
panel entering has `closed` beside `open`, so it exports no `exclusive` pair. Ariakit marks most
states with ARIA attributes: a key names the attribute and matches its `"true"` value
(`Select.expanded` is `'[aria-expanded="true"]'`), with a key per value where there are more
(`Checkbox.checked.mixed`), and `focus` is the item a composite marks while focus stays on the
composite. Kobalte says open as `expanded` and `closed` (`Dialog.Content.expanded`), a toast as
`opened`; every part of a form control carries `valid`, `invalid`, `required`, `disabled` and
`readonly`, and its popper content writes no side. Melt's components are its builders, each part named
by the marker Melt puts on it (`accordion.getItem(i).trigger` is `Accordion.Trigger`); a select
option's selection, which Melt marks only with `aria-selected`, has no key. spartan's brain writes an
overlay's `data-state` on the overlay's pane and backdrop, the elements its content's and overlay's
`class` reaches (`Dialog.Content.state.open`); a state Angular writes as `"true"` or `"false"` has
one key matching `"true"` (`Switch.Root.disabled`), and its toasts, which brain does not export, have
no entry. Angular Aria marks its states with ARIA attributes, keyed as Ariakit's are
(`Accordion.Trigger.expanded`).

For another library, or your own components, write the same shape in a module of your own; see
[States](https://kirana.style/docs/styling/states).

The files in `src/` are generated by `bun run gen:states` in `packages/kirana` from each library at
the version `packages/kirana/package.json` pins: `@base-ui/react`, `@zag-js/docs` with Zag's machines
at the Zag version Ark UI depends on and `@ark-ui/react`, `react-aria-components`, `reka-ui`,
`bits-ui`, `ng-primitives`, `@ui-sdk/core`, `@kirana-ui/vocabulary`, `radix-ui`, `@headlessui/react`,
`@kobalte/core`, `@ariakit/react`, `melt`, `@spartan-ng/brain` and `@angular/aria`.

## Credits and license

The component and part names, the state names and their descriptions come from Base UI 1.10.0, used
under the MIT License:

> MIT License
>
> Copyright (c) 2019 Material-UI SAS
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction,
> including without limitation the rights to use, copy, modify, merge, publish, distribute,
> sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
> NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
> OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
> CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The Ark UI vocabulary's component and part names, state names and descriptions come from Zag 1.49.2
(`@zag-js/docs` and the `@zag-js/*` machines Ark UI depends on), used under the MIT License:

> MIT License
>
> Copyright (c) 2021 Chakra UI
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction,
> including without limitation the rights to use, copy, modify, merge, publish, distribute,
> sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
> NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
> OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
> CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The Ark UI vocabulary also reads Ark UI's own components (`@ark-ui/react` 5.40.3, Copyright (c) 2024
Chakra UI, under the same MIT License): its part names, the states of its Field and Fieldset, the
getters each part merges and the `open` and `closed` its presence writes.

The React Aria vocabulary's component names, state names, selectors and descriptions come from
`react-aria-components` 1.23.0, Copyright 2019 Adobe, used under the Apache License 2.0, whose full
text ships in this package as `licenses/react-aria-components.txt`. They are reorganised here as
condition keys; the selectors and descriptions are otherwise as React Aria writes them.

The descriptions of some states come from the libraries' own declarations, each used under the MIT
License, whose full text with its copyright notice ships in this package's `licenses/`: Ariakit's
(`@ariakit/react` 0.4.44, Copyright (c) 2025-present Ariakit FZ-LLC, `licenses/ariakit.txt`),
Kobalte's (`@kobalte/core` 2.1.1, `licenses/kobalte.txt`), spartan's (`@spartan-ng/brain` 1.11.3,
Copyright (c) 2024 ROBIN GOETZ, `licenses/spartan-ng.txt`) and Angular Aria's (`@angular/aria`
22.3.4, Copyright (c) 2026 Google LLC, `licenses/angular-aria.txt`).

This package is not affiliated with Base UI, MUI, Chakra UI, Ark UI, Adobe, WorkOS, Tailwind Labs,
Kobalte, Ariakit, Melt, spartan or Google. Kirana itself is MIT
licensed.
