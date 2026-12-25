---
name: kirana-system
description: Build, publish and maintain a design system on Kirana (@kirana-style/core): token layers, themes, recipes and relations; an npm library apps compile (libraries in kirana.config); a component registry installed with kirana-style ui (registry.json, ui build, ui validate, design-system items, preset codes, bases per framework, templates); and keeping installed copies current (ui outdated, ui diff, ui update). Use when creating, restructuring or publishing a design system or component library on Kirana, writing registry items, or adding a framework, base, axis, preset or template to one. For styling inside one app, use the kirana skill.
---

# Design systems on Kirana

Kirana is a compiler, not a design system. A design system on it is modules of tokens, recipes and
components that each app compiles with its own styles. Read the `kirana` skill first: its rules
hold in every module here. This skill adds what changes once other projects consume your styles.

There are two ways to ship one, and they differ in what the consumer owns:

|              | An npm library                                 | A registry                                                               |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------ |
| What ships   | source modules, their `css()` calls uncompiled | static JSON: each item's files with their content and hash               |
| The consumer | lists the package in `libraries`               | runs `kirana-style ui init` and `ui add`; the files become the project's |
| Overriding   | `sx` on your components, property by property  | editing the installed files; `ui update` keeps the edits                 |
| Frameworks   | what your package is written for               | style modules once, markup per framework and base, in one item           |
| Updates      | a new package version                          | a version per item: `ui outdated`, `ui diff`, `ui update`                |

A system has six layers, each with modules of its own: scales, semantic tokens, conditions,
recipes, primitives and components (`references/layers.md`). This file holds the rules and the
commands that check your work. The references at the end hold the rest: read one when its topic
comes up.

## The rules that cause real bugs

1. **A colour is one `light-dark()` pair, in a variable group.** `color-scheme` on `<html>` picks the
   half, so one declaration covers both schemes and the halves cannot drift. A value that differs by
   mode and is not a colour (a filter, a shadow's strength) is `{ light, dark }`. There is no dark
   variant to add.
2. **Make the semantic layer variable and keep scales inlined.** Only a variable token can be
   themed: `defineTheme` on an inlined one is the error `token-not-variable`. A theme that changes a
   scale step moves every layout that uses it; theme the meaning (`theme.primary`), not `space[4]`.
3. **One namespace per token group in a package.** A second `defineTokens("theme", ...)` is
   `token-namespace-collision`. A group named like one of `@kirana-style/preset-scales`' (`space`,
   `radius`) compiles apart but reads alike, and `check` says so (`token-namespace-shared`) once
   the project imports the preset's group of that name too.
4. **A parent hands a value down through a variable token used as a key** (`[ctx.iconSize]: "0.875rem"`
   on the parent, `width: ctx.iconSize` on the icon), never through a class name a child hopes to
   read: neither side needs the other's class names.
5. **One style module per part, for every base.** Item style modules are written once for every
   framework; only the markup is per base. Write each headless library's state key side by side
   (Base UI's `[Popover.Popup.startingStyle]` beside React Aria's `[Popover.entering]`), and give the
   configuration `conditions: conditionsOf(baseUi, reactAria)`: those keys never meet on one element,
   but without it two different values under them are `ambiguous-precedence`. A key two libraries
   spell alike (`[data-disabled]`) is one key: write it once.
6. **Ship the configuration your styles need, as an export.** A library's modules and a registry's
   installed files compile with the app's configuration (its prefix, targets, layers and
   conditions), never yours. Export the object (`layers`, `conditions`) and have the app spread it:
   a registry names it in the design system's `setup.config`, and `ui init` spreads it into
   `kirana.config.ts`.
7. **A library ships source, never compiled CSS.** Build it without Kirana's plugin so the `css()`
   calls stay in the published JavaScript, and make `@kirana-style/core` a peer dependency. A library
   compiled on its own bakes its compiler version and configuration into its class names: with
   another prefix an app's override no longer replaces its value, and with an older compiler the
   same declaration ships twice. An app that does not list the package in `libraries` gets an error
   from its first `css()`.
8. **Append to a preset layout, never insert or reorder.** A preset code is a base-62 number holding
   one index into each field's `values`, from bit 0. Insert a value and every published code means
   something else. Add a value at the end of its list, a field at the end of its layout, and give a
   field the bits for the values it will grow to: an index past the list reads as its first value.
9. **Bump an item's `version` whenever its files change.** `ui outdated` and `ui update` refuse a
   registry that changed an item's files under the same version.
10. **Name an icon once for every library, in a base's files.** `<IconPlaceholder lucide=… tabler=…
    hugeicons=… phosphor=… remixicon=… />` becomes the project's own icon at install, and an install
    whose library it does not name fails. Keep the placeholder module itself as a file of an item
    (the design system's): `ui build` refuses an import that no item provides. A file every framework
    installs (`styles`, `files`) cannot draw icons. Write every name as text: `ui build` reports a
    spread, a `v-bind` object, a bound name or `h(IconPlaceholder, …)`, unless the item lists
    `icon-placeholder` in its `registryDependencies` to keep the placeholder at run time. An Angular
    part that is the icon, on its host `<svg>`, is a `@Directive` with `host: { iconPlaceholder: "",
    lucide: …, … }`, made a `@Component` with the icon as its template at install.
11. **Let `ui build` write the documents.** It writes each file's content and hash; a hand-edited
    file whose hash no longer matches fails `ui validate`, and so fails every install.

## Check your work

Run the CLI through the project's package manager (`npx kirana-style …`). The registry commands
come from `@kirana-style/registry`, a development dependency; `npx @kirana-style/registry <command>`
runs the same commands where no project has it yet.

1. **Learn the system first.** `kirana-style export` lists every token with both halves of a pair,
   each theme and what it overrides, recipes with their variants, and relations with where they are
   anchored and read. Extend what exists instead of adding a near duplicate.
2. **Check it.** `kirana-style check src --format json` until it is clean; the `kirana` skill's
   diagnostics reference explains each code. `kirana-style analyze src` reports variable tokens
   nothing reads and values bridged to runtime.
3. **A library:** install the packed tarball (`npm pack`) in a test app that lists the package in
   `libraries`, and run `kirana-style check` and the app's build.
4. **A registry:** `npx kirana-style ui build`, then `ui validate` on what it wrote, then install it
   as a consumer would before you host it: `ui init --registry @acme=<template> --dry-run` and
   `ui add @acme/button --dry-run`, then both without `--dry-run`, and build the app.
5. **Look at it.** Compare computed styles in the browser, in both schemes and under each theme.

Checks that pass do not prove that a flattened build renders what its module does, that a template
installs, or that a token's two halves are the colours meant: `references/loops.md` has each loop
step by step, and what the checks do not catch.

## The references

Read one when its topic comes up:

- `references/layers.md`: before adding a value, a recipe or a component: the six layers of a
  system and what each holds, where each need goes (a scale value, a colour per scheme, a brand's
  look, a value a parent hands down, a shared state, variants, a headless library's state, what
  every consumer's config needs, a reset, a font, a design choice, another framework or base, a
  base on another major), and what replaces a habit from elsewhere.
- `references/tokens.md`: when declaring tokens, themes or modes: every token kind, one example of
  each layer, where themes and modes go, and what the compiler checks.
- `references/loops.md`: when building or changing the system, publishing a library, publishing a
  registry, or keeping installed copies current (`ui outdated`, `ui diff`, `ui update`, `--keep`):
  each loop step by step, and what the checks do not catch.
- `references/registry.md`: when writing `registry.json`, an item, a design system item (`setup`,
  axes, presets, flattened builds), the index (`defaultBase`, `requires`) or templates, reading the
  lockfile, looking up a `ui` command and its flags, or the consumer's settings.

## More

Kirana UI (`https://ui.kirana.style`, the `@kirana` registry every project knows without naming it)
is a registry built this way at scale: shadcn/ui's design system, its style modules compiled for
React, Vue, Svelte, Solid and Angular, its markup on several headless libraries. `npx kirana-style
ui view <item> --json` prints any of its items as read. The full pages:
https://kirana.style/docs/building/design-system.md, https://kirana.style/docs/building/libraries.md,
`tooling/registries.md`, `tooling/components.md`, `tokens/semantic-tokens.md`,
`tokens/themes-and-modes.md` and `styling/states.md`. For writing styles in an app, use the `kirana`
skill; for moving a codebase to Kirana, `kirana-migrate`.
