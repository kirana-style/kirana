# The layers of a system

What a design system on Kirana is made of, where each new thing goes, and what replaces a habit
from elsewhere.

## What a design system is made of

The docs name six layers. Give each its own modules, so a new value has one home:

| Layer          | Holds                                                                        | Written with                                                               |
| -------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1 · Scales     | palette, spacing, type ramp, radii, durations; inlined, free when unread     | `defineTokens("space", {...})`, or `@kirana-style/preset-scales`           |
| 2 · Semantic   | what the scales mean (`background`, `primary`, `border`); themes override it | `defineTokens("theme", {...}, { variable: true })`, colours `light-dark()` |
| 3 · Conditions | shared relations, context tokens a parent hands down, keyframes              | `relation()`, a variable token used as a key, `keyframes()`                |
| 4 · Recipes    | each component's variants, and shared chrome (focus ring, overlay surface)   | `recipe({ base, variants, compoundVariants, defaultVariants, slots })`     |
| 5 · Primitives | thin elements (`Box`, `Stack`, `Text`) carrying the system's defaults        | components taking `sx`                                                     |
| 6 · Components | the real parts, each taking `sx` last                                        | `sx={[styles.root, sx]}`                                                   |

Themes are `defineTheme(tokens, overrides)` handles on a subtree; the mode is `mode.system`,
`mode.light` or `mode.dark` on `<html>`. Every token kind, with an example each, is in
`references/tokens.md`.

## Where things go

What you need, then what to write:

- **A scale value:** the scales module, inlined
- **A colour that changes with the scheme:** the semantic group, `{ variable: true }`, as a
  `light-dark()` pair
- **A non-colour value per mode:** `{ light, dark }` in a variable group
- **A brand or a section's look:** `defineTheme(theme, overrides)`, applied as `sx` on the subtree
- **The page's mode:** `mode.system` on `<html>`; in a registry, the design system's
  `setup.document` export
- **A value a parent hands to its children:** a variable token in the conditions layer, set as a
  key, read as a value
- **A group or peer state components share:** `relation(name)` in one module; `{ optional: true }`
  when the anchor's component may not be installed
- **A component's variants:** `recipe()` in the component's style module
- **A headless library's state:** its typed key from `@kirana-style/states/<library>`, one module
  for every base, `conditionsOf` in config
- **What every consumer's config needs:** an exported object: the design system's `setup.config`, or
  spread by the library's users
- **A reset or `@font-face`:** a stylesheet in a layer before Kirana's, named in `setup.stylesheets`
- **A font a design picks:** a `font` item per family, named by its axis's `items`
- **A design choice (style, radius, base colour):** an axis in the design system's `design.axes`, an
  attribute on `<html>`, and a preset layout
- **Markup for another framework or library:** another base under `frameworks.<framework>`, and its
  default in the index's `defaultBase`
- **A base on another major of its framework:** the index's `requires`
  (`{ "solid": { "uisdk": "solid2", "kirana": "solid2" } }`), and
  `bases/<framework>-<base>/package.json`
- **A default base for each of those majors:** a list in `defaultBase`
  (`{ "solid": ["kirana", "ark"] }`): a project gets the first that runs on its runtime

## What not to write

| Habit from elsewhere                                    | On Kirana                                                             |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| a compiled `dist/styles.css` in the library's package   | the `css()` calls left in the JavaScript; apps list it in `libraries` |
| a `.dark` block repeating every colour                  | one `light-dark()` pair per semantic token                            |
| a theme that overrides `space[4]`                       | a theme over the semantic layer                                       |
| one style module per headless library for one part      | one module, each library's key side by side, `conditionsOf` in config |
| a new preset value inserted mid-list                    | appended at the end of the field's `values`                           |
| changed files republished under the same item version   | a new `version` on the item                                           |
| `content` and `hash` edited by hand in a published item | `ui build` from the sources                                           |
| an icon imported from one icon library in a component   | `<IconPlaceholder>` naming all five                                   |
| `diagnostics: { "ambiguous-precedence": "off" }`        | `conditions: conditionsOf(...)`, or nest the winning condition        |
