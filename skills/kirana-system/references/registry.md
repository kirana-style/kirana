<!-- Condensed from https://kirana.style/docs/tooling/registries.md, tooling/components.md and tooling/cli.md; those pages are the source of truth. -->

# Registries

A registry is static JSON anyone can host: one document per item at a URL template holding `{name}`,
and an index (the item named `index`). The schemas are exported by `@kirana-style/registry/schema`
and served at their ids, which a document names in `$schema`:
`https://kirana.style/schema/registry-item.json`, `registry-index.json`, `registry-templates.json`,
`lockfile.json` and `settings.json` (the consumer's `ui` key).

## The source, `registry.json`

```json
{
  "name": "Acme",
  "homepage": "https://acme.dev",
  "defaultBase": { "react": "base" },
  "items": [
    {
      "name": "kit",
      "type": "design-system",
      "version": "1.0.0",
      "files": [
        "src/lib/tokens/scales.ts",
        "src/lib/tokens/theme.ts",
        "src/lib/tokens/context.ts",
        "src/lib/kit/config.ts",
        "src/lib/kit/document.ts",
        "src/lib/icon-placeholder.tsx",
        "src/ui/reset.css"
      ],
      "design": {
        "axes": {
          "radius": {
            "attribute": "data-radius",
            "values": ["default", "none"]
          }
        },
        "presets": {
          "k": [{ "axis": "radius", "values": ["default", "none"], "bits": 2 }]
        }
      },
      "setup": {
        "config": {
          "module": "@/registry/lib/kit/config",
          "export": "kitConfig"
        },
        "stylesheets": ["@/registry/ui/reset.css"],
        "document": {
          "module": "@/registry/lib/kit/document",
          "export": "htmlStyles"
        }
      }
    },
    {
      "name": "button",
      "type": "component",
      "title": "Button",
      "description": "Displays a button.",
      "version": "1.0.0",
      "styles": ["src/ui/button.styles.ts"],
      "frameworks": { "react": { "base": { "files": ["src/ui/button.tsx"] } } }
    }
  ]
}
```

An item is written as the item document is, but each file names the source it is read from. A file's
type comes from the deepest folder in its path that names one, and its installed path from what
follows that folder; where the folders do not say, write the file as
`{ "source": …, "type": …, "path": …, "target": … }`.

| Folder                   | Type        | Installs under the consumer's alias                                       |
| ------------------------ | ----------- | ------------------------------------------------------------------------- |
| `ui/`                    | `ui`        | `@/components/ui` by default                                              |
| `lib/`                   | `lib`       | `@/lib`                                                                   |
| `hooks/`                 | `hook`      | `@/hooks`                                                                 |
| `components/`, `blocks/` | `component` | `@/components`                                                            |
| `pages/`                 | `page`      | `ui.aliases.page`, which has no default: `add` asks the project to set it |

A file in no such folder needs its `type`, and a `file` (installed at its own `target`, from the
project's root) always does. A file the project is meant to rewrite (its brand, its theme) says
`"owner": "project"` in the same object: it is written where the project has none, and never read,
replaced or recorded after.

`ui build --share` writes a base's markup or build equal to another's beside it as that base's key
(`"aria": "base"`), which every command reads whole. Use it once the projects served are on 0.4.12 or
later: an older release refuses the item. `registry.json` may name a base the same way, with or
without `--share`.

What `ui build` does with each file:

- an import of another of the registry's files (`../lib/utils`) becomes `@/registry/lib/utils`, or
  `./name` beside it, and the item holding that file becomes a registry dependency (of the base, for
  a base's file);
- an import of a file another registry installed in the folder that holds `registry.json` (Kirana
  UI's `button`, added there with `ui add`) is written the same way, whether the source names it by
  the project's alias (`@/components/ui/button`), a relative path or `@/registry/ui/button`, and
  that item becomes a registry dependency by its full name, `@kirana/button`. The folder's
  `kirana-style.lock.json` says which item installed each file; `ui add` of the built item then
  installs the other registry's item first, from its own registry;
- a package it imports becomes a dependency at the range the registry's `package.json` gives
  (`catalog:` and `catalog:<name>` resolved), unless the item names one; a base's own
  `bases/<framework>-<base>/package.json` comes first, so two bases can take two majors of one
  package. React, React DOM, Vue, Svelte, `solid-js`, `@solidjs/web`, `@angular/core`, `kirana-style`
  and `@kirana-style/*` are never dependencies: every project has them. Name one a project may lack
  (`@kirana-style/states`) in the item yourself: it is installed at the project's release, whatever
  version you name;
- `name`, `homepage`, `defaultBase` and `requires` go into the index as they are; `flattened` is
  copied as written, never read from a source;
- every item, then the index, is checked as `ui validate` checks it. On any problem nothing is
  written: an import of no file of the registry, an `@/registry/…` import no item provides, a
  package with no range, a missing file, an item named `index`, a default base or runtime for a base
  no item has.

A builder of your own uses the same functions:

```ts
import { readFileSync } from "node:fs"

import { buildRegistry, versionsFrom } from "@kirana-style/registry"
import type { SourceRegistry } from "@kirana-style/registry"

const source = JSON.parse(
  readFileSync("registry.json", "utf8")
) as SourceRegistry
// A fourth argument, `installedFrom(".", aliases)`, builds on another registry's installed items.
const built = buildRegistry(source, ".", versionsFrom("."))
if (built.problems.length > 0) throw new Error(built.problems.join("\n"))
// built.items, built.index: write each as <name>.json, and index.json
```

## An item

| Field                  | Holds                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `name`                 | lower case words joined by `-`; never `index`                                                                                  |
| `type`                 | `component`, `block`, `chart`, `lib`, `hook`, `font` or `design-system`                                                        |
| `title`, `description` | what `ui search` and the MCP server's `search_items` match, with the name                                                      |
| `version`              | a semantic version; a new one whenever a file changes                                                                          |
| `kirana`               | the Kirana versions its files compile on, as a range (`>=0.4.12`); a project on an earlier one is stopped before it is written |
| `registryDependencies` | items it needs: `name` in the same registry, or `@namespace/name`                                                              |
| `dependencies`         | npm packages and ranges every base needs                                                                                       |
| `axes`                 | the design axes its styles read                                                                                                |
| `styles`               | its style modules, one source for every framework                                                                              |
| `files`                | other files every framework installs                                                                                           |
| `frameworks`           | `react`, `vue`, `svelte`, `solid`, `angular`: each base by name, `{ files, dependencies?, registryDependencies? }`             |
| `font`                 | a font item's `{ family, import }`; `import` from a package in `dependencies`                                                  |
| `design`, `setup`      | a design system's axes and presets, and its wiring                                                                             |
| `flattened`            | style modules built per value of one axis and per base, files per base alone, files per value of other axes                    |
| `meta`                 | anything else, unread                                                                                                          |

Each file is `{ path, type, target?, owner?, content, hash }`: `target` only on a `file`, and `hash`
is `sha256-` and the base64 SHA-256 of the content. List every framework and base the item supports,
and only those.

`owner: "project"` gives the file to the project: `ui add`, `ui init`, `ui update` and `ui preset`
write it only where the project has no file at its place, leave the one it has whatever it holds
(`--overwrite` too), and never record it in the lockfile, so `ui diff`, `ui outdated` and
`ui update` do not see it and `ui remove` leaves it. Your other files may import it, so keep what
they read from it the same across versions: the project's copy is never updated. An older
`@kirana-style/registry` reads an item with the field as invalid.

A project on 0.4.12 or later leaves out a field its release does not know, says so in one line and
installs the rest, so a newer field can be published before every project has updated. Not so a field
of a file, or a new kind of value in a field it knows: those are refused, and the message names the
release to update to where the item's `kirana` does. An earlier release refuses any field it does not
know, `design.iconPackages` and `setup.utilities` among them. `ui build` and `ui validate` refuse one
too, which finds a misspelt field.

## A design system item

| Entry                 | What `ui init` does with it                                                                                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup.config`        | spreads the export into the project's `kirana.config.ts`                                                                                                                                                                                                       |
| `setup.stylesheets`   | imports each where the project imports Kirana's stylesheet, after it                                                                                                                                                                                           |
| `setup.document`      | puts the export on `<html>` as `sx`, or sets its classes from the entry of a static page                                                                                                                                                                       |
| `setup.utilities`     | writes `scales` (`{ color: [{ module, export, arbitrary? }] }`, a module `@/registry/<type>/<path>` or a package's) to the project's `utilities`, with `presets: [scales()]` where it has none, so `bg-primary` and `migrate tailwind` use the design's tokens |
| `design.axes`         | each axis: the `data-*` attribute it writes on `<html>`, its values (the first the default), and `items` a value installs (a font per family)                                                                                                                  |
| `design.flatten`      | the axis your items carry flattened style modules for                                                                                                                                                                                                          |
| `design.presets`      | layouts by a code's first letter: fields from bit 0, each `{ axis, values, bits }`                                                                                                                                                                             |
| `design.iconPackages` | the range each icon library's package installs at (`"lucide-react": "^1.0.0"`), for every framework you serve; with it `ui init` installs the project's library without a preset too                                                                           |

`ui init` installs the first design system in the index (`--design <item>` picks another). A preset
code is the layout's letter and a base-62 number holding one index per field; with the layout above,
`k0` is `radius: default` and `k1` is `radius: none`. Append values and fields, never insert: a
published code keeps its indexes. A flag that names another framework or base than the code carries
stops `ui init --preset` before it writes anything.

A font item:

```json
{
  "name": "font-lora",
  "type": "font",
  "version": "1.0.0",
  "dependencies": { "@fontsource-variable/lora": "^5.2.0" },
  "font": {
    "family": "'Lora Variable', serif",
    "import": "@fontsource-variable/lora"
  }
}
```

Flattened builds, which the installer takes as they are for the project's design (prove each renders
as the module written does for that value):

```json
"flattened": {
  "axis": "style",
  "builds": { "vega": { "base": [{ "path": "button.styles.ts", "type": "ui", "content": "…", "hash": "sha256-…" }] } },
  "axes": { "baseColor": { "stone": [{ "path": "kit/base-colors.ts", "type": "lib", "content": "…", "hash": "sha256-…" }] } }
}
```

`axis` and `builds` come together; `axes` can stand alone. Each axis under `axes` builds its own
file, never one per combination of axes, and a build must replace a file the item installs.

A build can be empty (`"base": []`): nothing installs in place of `styles`, which can then hold what
only a project keeping every design reads. Files that differ by base alone go in `bases`
(`"bases": { "base": [ … ] }`), once per base: with `axis`, installed beside the build for the
project's value and base, never for a value without one; without `axis`, in place of `styles`.
A key `<framework>/<base>` (`"react/kirana"`) under a build or `bases` holds the files for that
framework's markup on the base; a project on that framework takes it before the base's own key.
`ui.allDesigns` (`ui init --all-designs`) takes none of them and installs `styles`.

## The index

```json
{
  "$schema": "https://kirana.style/schema/registry-index.json",
  "name": "Acme",
  "defaultBase": { "react": "base", "solid": "ark" },
  "requires": { "solid": { "uisdk": "solid2" } },
  "items": [
    {
      "name": "dialog",
      "type": "component",
      "version": "1.0.0",
      "frameworks": { "react": ["base", "aria"], "solid": ["ark", "uisdk"] }
    }
  ]
}
```

- `defaultBase`: the base a project gets when it sets no `ui.base`. `ui init` writes it into the
  project's `ui.base`, so changing it later affects only projects set up after. A framework whose
  bases need different runtimes takes a list in order of preference (`"solid": ["uisdk", "ark"]`):
  a project gets the first that runs on its runtime, the first of all where its packages do not say
  which, and where none runs the first is refused with the others named. An older `kirana-style`
  reads an index with a list as invalid.
- `requires`: the runtime a base needs, by a name you give it. A base the field leaves out needs the
  framework's default; a framework it does not name is never checked. Kirana tells Solid's apart:
  `solid2` where a project lists `@solidjs/web` or a `solid-js` from 2 on, else `solid1`.
- Each base either field names must be one an item lists, which `ui validate` checks.

## Templates

`templates/index.json`, beside the index, lists whole projects to start from:

```json
{
  "$schema": "https://kirana.style/schema/registry-templates.json",
  "templates": [
    { "name": "vite-react", "file": "vite-react.tgz" },
    {
      "name": "vite-solid2",
      "framework": "solid",
      "runtime": "solid2",
      "file": "vite-solid2.tgz"
    }
  ]
}
```

- Each archive is a gzipped tar with the project under one top folder, at a path relative to
  `templates/index.json`; `files` keyed by package manager (`pnpm`, `deno`, …, as the schema lists
  them) replaces `file` for one archive each.
- A root `package.json` with `"packageManager": "{packageManager}"` gets the one running `init`; a
  workspace names its app in `"kirana-template": { "project": "apps/web" }`.
- `{run}`, `{exec}`, `{dlx}` and `{manager}` in the root `README.md` (or the files
  `kirana-template.substitute` lists) become the installing package manager's words: `{run} dev` is
  `pnpm dev` under pnpm, `deno task dev` under Deno. One archive then serves every package manager.
- `"kirana-template": { "items": ["button"] }` names the items the template's files import; `init`
  adds them after the design system, a bare name from your registry, and refuses one your index does
  not list for the framework and base before writing anything.
- `"kirana-template": { "options": { "ci": { "title": "CI", "files": [".github/workflows/ci.yml"] } } }`
  declares files written only with `init --template … --with ci` (`--with ci,zed` for several),
  their placeholders filled as the README's; an option the archive does not declare stops `init`
  before anything is written. The index entry's `options` (title and description) let a picker list
  them.
- `runtime` needs `framework`. `init` refuses a template on another framework or runtime than the
  base the project gets, naming your closest template that fits.
- `ui build` writes no template, and `ui validate` does not read this file.

## The lockfile, in the consumer

`kirana-style.lock.json`, committed:

```json
{
  "lockfileVersion": 1,
  "items": {
    "@acme/button": {
      "registry": "https://acme.dev/r/{name}.json",
      "version": "1.0.0",
      "framework": "react",
      "base": "base",
      "files": {
        "src/components/ui/button.tsx": {
          "source": "sha256-mL+u01BWzzeO7ZcLqQAs8s0HWDv9Y97c4Ntqd47gNEw=",
          "written": "sha256-mL+u01BWzzeO7ZcLqQAs8s0HWDv9Y97c4Ntqd47gNEw=",
          "code": "sha256-nLxpGdCB6Iu+lcdwpieHk+DVDv5x/ACAUBSWlGmuaNM="
        }
      }
    }
  }
}
```

`source` is the registry's content, `written` what was written, `code` the code with formatting set
aside: how later commands tell the registry's change from the project's, and a reformatted file from
a changed one.

## The commands

| Command                                | Reads                                | Writes                                                                                 | Exit                                                                         |
| -------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `ui build [registry.json] --out <dir>` | the source and its files             | `<dir>/<name>.json` and `index.json` (`public/r` by default), nothing on a problem     | 1 on a problem                                                               |
| `ui validate <document…>`              | files, URLs or `@ns/name` references | nothing: each schema problem and hash mismatch                                         | 1 on a problem, 2 with no document                                           |
| `ui search [query] --registry @ns`     | every index                          | nothing (`--json`)                                                                     | 1 when a document cannot be read                                             |
| `ui view <item…>`                      | items                                | nothing (`--json` prints them as read)                                                 | 1 when a document cannot be read                                             |
| `ui init`                              | the index, the design system         | Kirana's setup, `ui` settings, aliases, the design system and its wiring, the lockfile | 1 when a file of the project's would change, or an item needs a later Kirana |
| `ui add <item…>`                       | items and what they need             | files at the aliases, packages, the lockfile; then `kirana-style check`                | 1 when a file of the project's would change, or an item needs a later Kirana |
| `ui outdated [item…]`                  | the lockfile and the registry        | nothing                                                                                | 1 when an item is behind                                                     |
| `ui diff [item…]`                      | the lockfile and the registry        | nothing: the lines between the project's file and what installing now would write      |                                                                              |
| `ui update [item…]`                    | the lockfile and the registry        | the registry's changes, keeping the project's; a file both changed stops it            | 1 when refused                                                               |
| `ui preset <code>`                     | the design system's layouts          | `ui.design`, `<html>`'s attributes, every installed item placed again                  | 2 for another framework's code                                               |
| `ui remove <item…>`                    | the lockfile                         | deletes files left as installed, unless another item needs it                          |                                                                              |
| `ui mcp`                               | the project's registries             | nothing: a Model Context Protocol server over stdio                                    |                                                                              |

`init`, `add`, `update`, `preset` and `remove` take `--dry-run`; all but `remove` take
`--overwrite` (replace files the project changed; one left as installed is replaced without it),
`--no-check`, `--no-format` (skip the project's formatter they run on what they wrote) and
`--allow-newer`. An item whose `kirana` starts at a later release than the project's stops them before
they write, with the command that updates Kirana; `--allow-newer` writes it all the same, and parts of
it may not compile. `add`
also takes `--keep`: each file the project changed is kept and the rest written, the kept file
recorded as an installed file the project edited, which `ui diff` shows and `ui update` keeps. An
item `add` only needs, recorded in the lockfile at its registry's version for the project's
framework, base and design, is left as it is and named in one line; naming it places it again. One
recorded otherwise is updated: named first in one line, its own line with both versions
(`@acme/kit 1.0.0 → 1.1.0`), its files written over marked `updated`; `--dry-run` gives the `ui update` command that takes it alone. In a
project set up already, `init --base <base>` switches its base, every installed item placed again. `init` also takes `--registry
@ns=<template>`, `--design`, `--framework`, `--base`, `--preset`, `--all-designs`, `--template`,
`--workspace`, `--pointer` and `--rtl`. Each command's own help: `kirana-style ui <command> --help`.

`ui build --installed` and `ui validate --installed` also compile each item as `ui add` installs
it, on each framework and base it lists and in each design it is flattened for; `--item <name>`
and `--on <framework[/base]>` limit the check and `--as-written` keeps to the files as written.

## The consumer's settings

```ts
import { defineConfig } from "@kirana-style/core/config"

export default defineConfig({
  ui: {
    registries: {
      "@acme": "https://acme.dev/r/{name}.json",
      "@private": {
        url: "https://private.dev/r/{name}.json",
        headers: { Authorization: "Bearer ${TOKEN}" },
      },
      "@local": "../acme/public/r/{name}.json",
    },
  },
})
```

A template is a URL, a path from the configuration's folder, or a `file:` URL; a header reads an
environment variable as `${NAME}` and is never printed. `@kirana` is Kirana UI's registry, known
without being named.
