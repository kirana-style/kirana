---
title: Publishing a registry
description: The component registry format kirana-style ui reads, and how to host, check and wire a design system for it.
section: tooling
order: 7
keywords: [registry, publish, format, schema, items, design system, hash]
---

# Publishing a registry

A registry is static JSON anyone can host: one document per item at a URL that
holds the item's name, and an index. A project names it in `ui.registries`, and
`kirana-style ui` reads it as it reads Kirana UI's.

## An item

An item is one document, valid against
[its schema](https://kirana.style/schema/registry-item.json). Its style modules
are written once, for every framework, and its markup is given per framework and
base:

```json
{
  "$schema": "https://kirana.style/schema/registry-item.json",
  "name": "button",
  "type": "component",
  "version": "1.0.0",
  "registryDependencies": ["kit"],
  "styles": [
    {
      "path": "button.styles.ts",
      "type": "ui",
      "content": "…",
      "hash": "sha256-…"
    }
  ],
  "frameworks": {
    "react": {
      "base": {
        "files": [
          {
            "path": "button.tsx",
            "type": "ui",
            "content": "…",
            "hash": "sha256-…"
          }
        ],
        "dependencies": { "@base-ui/react": "^1.9.0" }
      }
    }
  }
}
```

List every framework and base the item supports, and only those. A base names
the packages and items only it needs beside its files.

`kirana-style ui add`, `update`, `preset` and `init` hand an item's packages to
the project's package manager and its files to the project's formatter, so
these fields are held to what those commands take:

| Field                        | Holds                                                                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A package's name             | What npm takes for a new package: lower-case letters, digits, `-`, `.`, `_` and `~`, an optional `@scope/`, at most 214 characters                                                               |
| Its range                    | A semver range (`^1.9.0`, `>=1.2.0 <2`, `1.x \|\| 2.x`), a tag, or a protocol's (`workspace:*`, `catalog:`, `npm:other@^1`): letters, digits, spaces and `. + ^ ~ * : @ / < > = \|`              |
| A file's `path` and `target` | Letters, digits and `@ . _ + - = ~ $ / ( ) [ ] { }`: the file names routers read, such as `app/[slug]`, `(group)`, `+page.svelte`, `[id=integer]`, `$postId.tsx`, `{-$locale}` and `-components` |
| Never in a path              | An empty segment, a segment that ends in a dot (`.` and `..` too), a leading `/` or `~`, or a name Windows keeps: a device (`con`, `nul.tsx`) or a short name (`PROGRA~1`)                       |
| Never a segment              | `.git` or `node_modules`, in any letter case. A file there runs unseen: git reads a folder's config and hooks, and Node takes a module for the package                                           |

An item that breaks one is refused by name, with the field and the character
or the rule: `/dependencies/left-pad must not hold ";"`. Neither the package
manager nor the formatter runs through a shell, except cmd.exe on Windows, where
each argument is quoted and escaped. A path that starts with `-` reaches the
formatter and `kirana-style check` as `./-components/…`, never as an option.

## Files and imports

A file's `type` says where it installs:

| Type                                     | Installs                                     |
| ---------------------------------------- | -------------------------------------------- |
| `ui`, `component`, `lib`, `hook`, `page` | under the project's alias for that type      |
| `file`                                   | at its own `target`, from the project's root |

Every file carries `hash`, the base64 SHA-256 of its content after `sha256-`.

A file names another installed file by the type and path the item lists it with:

```ts
import { axes } from "@/registry/lib/kit/axes"
```

Installation rewrites that to the project's alias, such as `@/lib/kit/axes`. A
component that draws an icon names it once for every library, as shadcn/ui's do:

```tsx
<IconPlaceholder
  lucide="ChevronDownIcon"
  tabler="IconChevronDown"
  hugeicons="ArrowDown01Icon"
/>
```

On Angular the placeholder is a directive on the `<svg>` itself,
`<svg iconPlaceholder lucide="ChevronDownIcon" …></svg>`. A part that is the icon
itself, drawn on its host `<svg>`, names the placeholder in its `host`:

```ts
@Directive({
  selector: "svg[kitSpinner]",
  host: {
    iconPlaceholder: "",
    lucide: "Loader2Icon",
    tabler: "IconLoader",
    hugeicons: "Loading03Icon",
    phosphor: "SpinnerIcon",
    remixicon: "RiLoaderLine",
    role: "status",
  },
})
export class Spinner {}
```

Installation makes it a `@Component` whose template is the icon's shapes, with
the icon's `<svg>` attributes added to `host` where it sets none of its own. A
directive has no template, which is why it changes; a part written as a
`@Component` stays one, and must have no template of its own.

Each placeholder names every library as written text. `ui build` reports, by
file and line, a placeholder the installer cannot draw:

- one missing a library's name;
- a spread or a `v-bind` object;
- a bound name, such as `:lucide` or `[lucide]`;
- the placeholder used as a value, as in `h(IconPlaceholder, …)`.

An item that keeps the placeholder to draw such icons at run time says so by
listing `icon-placeholder`, the item holding the placeholder, in its
`registryDependencies`. The placeholder's own import makes no item depend on it,
since installation drops that import.

### A file the project owns

Every file an item lists is the registry's. An update writes its new text, and a
project that changed it is asked what to do. A design system's place for a
project's own choices, such as its brand colours, is another kind of file: the
project is meant to rewrite it, and the registry must never write over that.

Such a file says `"owner": "project"`:

```json
{
  "path": "brand.ts",
  "type": "lib",
  "owner": "project",
  "content": "…",
  "hash": "sha256-…"
}
```

It is a starting point, written once:

- where the project has no file at its place, it is written as any file is, its
  imports pointed at the project's aliases, and laid out by the project's
  formatter;
- where the project has one, that file stays as it is, whatever it holds.
  Nothing compares it, no command stops on it, and `--overwrite` leaves it;
- the lockfile does not record it, so `ui diff`, `ui outdated` and `ui update`
  never see it, and `ui remove` leaves it.

The list of files says which it was:

```console
$ npx kirana-style ui add @acme/kit
@acme/kit 1.0.0
  + src/lib/kit/root.ts
  + src/lib/brand.ts: yours from now on
```

A later run that places the item again says
`~ src/lib/brand.ts: yours, left as it is`. To have the registry's text again,
delete the file and add the item.

The item's other files can import it, as `root.ts` here imports
`@/registry/lib/brand`, whether it was written now or was there before. The
project's file is never updated, so keep what they read from it the same from
one version to the next.

Three things follow from that:

- a file the registry installed before and gives away in a new version is the
  project's from the update on, as it stands, and leaves the lockfile;
- a project that deleted its file gets it back when the item is placed again:
  named in `ui add`, or updated to a new version;
- an older `@kirana-style/registry` reads an item with the field as invalid, so
  write it once the projects you serve are on a release that reads it.

## A design system

An item of type `design-system` carries its wiring in `setup`, which
`kirana-style ui init` follows:

```json
"setup": {
  "config": { "module": "@/registry/lib/kit/config", "export": "kitConfig" },
  "stylesheets": ["@/registry/ui/reset.css"],
  "document": { "module": "@/registry/lib/kit/document", "export": "htmlStyles" },
  "utilities": {
    "scales": {
      "color": [
        { "module": "@/registry/lib/kit/tokens", "export": "theme" },
        { "module": "@kirana-style/preset-scales", "export": "color" }
      ],
      "fontSize": [
        { "module": "@/registry/lib/kit/tokens", "export": "fontSize", "arbitrary": "fontSizeOf" }
      ]
    }
  }
}
```

What each entry is for:

| Entry         | What `init` does with it                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `config`      | spreads it into the project's `kirana.config.ts`                                                    |
| `stylesheets` | imports each where the project imports Kirana's stylesheet, or lists each beside it in Nuxt's `css` |
| `document`    | puts it on `<html>` as `sx`, or sets the classes from a static app's entry                          |
| `utilities`   | writes its scales to the project's `utilities`, with `presets: [scales()]` where it has no presets  |

With `utilities`, a project's [Tailwind utilities](/docs/styling/utilities) read
your tokens from the start. `bg-primary` is your `theme.primary`, both in a string
`sx` and in what the codemod for Tailwind writes. The scales take the shape they
have in [the configuration](/docs/reference/config), with two differences:

- a file your item installs is named `@/registry/<type>/<path>`, and `init` writes
  the project's own alias for it;
- a module by a relative path is refused, since a project's folders are its own.

What to know before you write it:

- a scale you name replaces the preset's, so list the preset's too to keep its
  keys, as `color` does above;
- a project that has `presets` keeps them;
- a project that has `utilities` keeps those, and `init` prints the scales to add
  by hand;
- a release before 0.4.12 refuses an item with the field: see
  [newer fields](#newer-fields).

## Its design, and flattened builds

A design system also says, in `design`, what `kirana-style ui preset` reads: each
axis as the attribute it sets on `<html>`, with its values (the first the
default); the axis your registry flattens for; and the layouts of its preset
codes.

```json
"design": {
  "axes": {
    "style": { "attribute": "data-style", "values": ["nova", "vega"] },
    "radius": { "attribute": "data-radius", "values": ["default", "none"] }
  },
  "flatten": "style",
  "presets": {
    "k": [
      { "axis": "style", "values": ["nova", "vega"], "bits": 5 },
      { "axis": "radius", "values": ["default", "none"], "bits": 3 }
    ]
  }
}
```

A code is the layout's letter and a base-62 number holding one index per field,
from bit 0. Fields may also set `framework`, `base` and `iconLibrary`.

When `ui init --preset` is given a flag that names another framework or base
than its code carries, it stops before it writes anything: pass a code for that
framework and base, or drop the flag.

An axis can name the item each of its values installs, in `items`. A font axis
names a font item per family, and a value with nothing to install, such as a
heading that inherits the body's font, names none:

```json
"fontHeading": {
  "attribute": "data-font-heading",
  "values": ["inherit", "lora"],
  "items": { "lora": "font-lora" }
}
```

`ui init --preset` installs the items its values name, and `ui preset` installs
the ones a new code names. An item no value names any more stays installed, and
`preset` says it can go with `ui remove`.

### Its icon library

A preset that names an `iconLibrary` brings that library's package for the
project's framework: `ui init --preset` and `ui preset` install it before a
component draws an icon from it, so an icon someone writes on their own page has
its package too. Say which versions you built and checked with in
`iconPackages`, a range for each package your registry's frameworks draw from:

```json
"design": {
  "axes": { "style": { "attribute": "data-style", "values": ["nova"] } },
  "iconPackages": {
    "lucide-react": "^1.0.0",
    "@lucide/vue": "^1.0.0",
    "@hugeicons/react": "^1.1.0",
    "@hugeicons/core-free-icons": "^4.5.0"
  }
}
```

- `init`, `preset`, `add` and `update` install an icon package at its range, and
  one you give no range at its newest release;
- with `iconPackages`, `ui init` installs the project's `ui.iconLibrary` (Lucide
  by default) without a preset too. Leave it out if your design draws no icons;
- a framework whose icons are written
  [inline](/docs/tooling/components#adding-components) has no package to install;
- `ui build` and `ui validate` refuse a package no icon library has.

A release before 0.4.12 refuses an item with this field: see
[newer fields](#newer-fields).

## Fonts

An item of type `font` names its family, the stack your tokens write, and the
stylesheet that loads it, from a package it lists in `dependencies`:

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

`ui add font-lora` installs the package and imports the stylesheet once, where
the project imports Kirana's stylesheet, after it. Where Kirana's stylesheet is
`@kirana;` in a stylesheet of the project (Next.js's `globals.css`), that is the
script that imports the file: `app/layout.tsx`, or each root layout that does. A
project whose scripts import neither, such as one whose HTML page links the
stylesheet, is told to add the import by hand.

The checks refuse a font item without its `font`, a `font` on any other item, and
an `import` from a package the item's dependencies do not list.

An item can carry its style modules flattened for each value of that axis and
each base, beside the modules as written. Installation takes the build for the
project's design, and the modules as written for a design you did not build:

```json
"flattened": {
  "axis": "style",
  "builds": {
    "vega": { "base": [{ "path": "button.styles.ts", "type": "ui", "content": "…", "hash": "sha256-…" }] }
  }
}
```

Build them with the checks that prove a flattened module renders what the module
as written does for that design: the installer takes them as they are.

The other axes are flattened per file. A file that reads one axis alone, such as a
palette of base colours, can carry a build for each value of that axis under
`axes`, and installation replaces the file with the build for the project's value.
`axes` sits beside `axis` and `builds`, which always come together, or alone in an
item with no style modules, such as a design system's colours:

```json
"flattened": {
  "axes": {
    "baseColor": {
      "stone": [{ "path": "kit/base-colors.ts", "type": "lib", "content": "…", "hash": "sha256-…" }]
    }
  }
}
```

Each axis has its own builds, never one per combination of axes, so give each axis
its own file. A file that reads two axes stays as written. A value you did not
build keeps the file as written, and the checks refuse a build that replaces no
file of the item.

A build can be empty: the project installs nothing in place of `styles` for that
design and base. `styles` can then hold what only a project keeping every design
reads, such as a module listing every base's states.

Files that differ by base alone go under `bases`, written once per base rather
than under every value of the axis. Beside `axis` and `builds`, a base's files
install with the build for the project's design and base, and not for a design
you did not build. Without them, a base's files replace `styles`, and an empty
list installs nothing:

```json
"flattened": {
  "bases": {
    "base": [{ "path": "kit/kirana.ts", "type": "lib", "content": "…", "hash": "sha256-…" }],
    "aria": []
  }
}
```

One base can carry several frameworks' markup, each reading other parts of the
same style module. A key `<framework>/<base>` under a build or under `bases`
(`"react/kirana"`) holds the files built for that framework's markup on the base.
A project on that framework takes it before the base's own key, which every other
framework keeps:

```json
"bases": {
  "react/kirana": [{ "path": "kit/kirana.ts", "type": "lib", "content": "…", "hash": "sha256-…" }],
  "kirana": [{ "path": "kit/kirana.ts", "type": "lib", "content": "…", "hash": "sha256-…" }]
}
```

With `ui.allDesigns` (`ui init --all-designs`), none of these builds applies:
`styles` installs as written, with every design.

## The index

The index is the item named `index`, valid against
[its schema](https://kirana.style/schema/registry-index.json): your registry's
name and each item's name, type, version and bases. `kirana-style ui search`
reads it.

When your items have several bases for a framework, the index can name the one a
project gets when it sets no `ui.base`, per framework:

```json
{
  "name": "Acme",
  "defaultBase": { "react": "base", "vue": "ark" },
  "items": [
    {
      "name": "button",
      "type": "component",
      "version": "1.0.0",
      "frameworks": { "react": ["base", "aria"], "vue": ["ark"] }
    }
  ]
}
```

- `kirana-style ui add` installs that base from an item that has several. An
  item with one base for the framework installs it, and one whose bases do not
  include the default still asks for a base.
- A project's own `ui.base` always wins.
- `kirana-style ui init` writes the default into the new project's `ui.base`, so
  the project keeps its base when you change the default later. Changing it is
  an edit to the index, and only projects set up after it get the new one.
- Each default must be a base an item lists for that framework, which
  `kirana-style ui validate` checks.

### Bases on another runtime

Some bases run on one major of their framework only: a Solid base on ui-sdk
needs Solid 2, where Ark UI's is on Solid 1. The index says so in `requires`,
per framework, then per base, by a name you give the runtime:

```json
{
  "defaultBase": { "solid": "ark" },
  "requires": { "solid": { "uisdk": "solid2" } },
  "items": [
    {
      "name": "dialog",
      "type": "component",
      "version": "1.0.0",
      "frameworks": { "solid": ["ark", "uisdk"] }
    }
  ]
}
```

- A base of that framework the field leaves out needs the framework's default
  runtime: here `ark` is on Solid 1. A framework the field does not name is
  never checked, so an index without it installs as before.
- `kirana-style ui init --template` refuses a template on another runtime than
  the base the project gets, before it writes anything, and names one of your
  templates that fits.
- `kirana-style ui add` and `kirana-style ui init` refuse a project on another
  runtime, and name the bases that fit it.
- Kirana tells Solid's two runtimes apart in a project: `solid2` where it lists
  `@solidjs/web`, or a `solid-js` from 2 on, else `solid1`, Solid's default. A
  project on other packages, or whose Solid range has no number, is not checked.
- Each base must be one an item lists for that framework, which
  `kirana-style ui validate` checks.

One default cannot serve a framework with two runtimes: whichever base you
name, the projects on the other runtime are refused. Give that framework a list
instead, in your order of preference:

```json
{
  "defaultBase": { "solid": ["uisdk", "ark"] },
  "requires": { "solid": { "uisdk": "solid2" } }
}
```

- A project that names no base gets the first of the list that runs on its
  runtime: `uisdk` on Solid 2 here, `ark` on Solid 1. A project started from
  one of your templates gets the first that runs on the template's.
- Where the project's packages do not say which runtime it is on, it gets the
  first.
- Where no base of the list runs on the project, the first is refused as a
  named base is, and the message names the others.
- A list has one name at least, each written once. A name alone still means
  what it meant.
- A `kirana-style` from before lists reads an index that holds one as invalid,
  so write a list once the projects you serve are on a release that reads it.

## Templates

A registry can offer whole projects to start from: an app in the layout you
support, its tooling, a workspace around it. List them in `templates/index.json`,
beside the index (the document your URL template gives for `templates/index`),
valid against
[its schema](https://kirana.style/schema/registry-templates.json):

```json
{
  "$schema": "https://kirana.style/schema/registry-templates.json",
  "templates": [
    { "name": "vite-react", "file": "vite-react.tgz" },
    {
      "name": "vite-react--turbo",
      "title": "Vite in a Turborepo",
      "file": "vite-react--turbo.tgz"
    }
  ]
}
```

An entry can name the framework its app is on, and the runtime when it is not
the framework's default, as the index's `requires` names it:

```json
{
  "$schema": "https://kirana.style/schema/registry-templates.json",
  "templates": [
    { "name": "vite-solid", "framework": "solid", "file": "vite-solid.tgz" },
    {
      "name": "vite-solid2",
      "framework": "solid",
      "runtime": "solid2",
      "file": "vite-solid2.tgz"
    }
  ]
}
```

A template's framework and runtime are its entry's, else what the packages its
app lists say. A `runtime` needs its `framework`. Before it writes anything,
`init` refuses:

- a template on another runtime than the base needs, naming your template of
  the same framework on that runtime whose name is closest: `vite-solid2--turbo`
  for `vite-solid--turbo`;
- a template of another framework than the preset gives, else `--framework`,
  naming your template of that framework the same way: a Vue app with React's
  components is never what was asked for.

Each archive:

- is a gzipped tar with the project's files under one top folder, as `giget`
  and `npm pack` read one, at a path relative to `templates/index.json`;
- can be one per package manager: `files` in place of `file`, keyed by the
  package manager's name, and `init` takes the one it runs under (Deno's too);
- is enough alone when its root `package.json` asks for the package manager with
  `"packageManager": "{packageManager}"`, which `init` fills with the one
  running it, at its version (a Turborepo needs the field).

In a workspace, the root `package.json` names the app `init` sets up:

```json
{
  "name": "my-app",
  "private": true,
  "packageManager": "{packageManager}",
  "workspaces": ["apps/*", "packages/*"],
  "kirana-template": { "project": "apps/web" }
}
```

```bash
npx @kirana-style/registry init --template @acme/vite-react--turbo my-app --registry @acme=https://acme.dev/r/{name}.json --preset k2bS6
```

From there `init`:

1. unpacks the archive into `my-app` and names the root package after the folder;
2. installs the workspace with the package manager its root names, else the one
   running `init`; when that install fails, it stops and prints the line that
   goes on, the install again and then `init` in the app with the same flags
   (after `pnpm approve-builds` where pnpm stopped at build scripts nobody
   approved);
3. sets `apps/web` up as it sets up any project, with the design system from your
   registry, a preset, and the pointer and right-to-left flags, and adds the items
   the template asks for.

A template whose page imports components names them in
`"kirana-template": { "items": ["button", "badge", "dropdown-menu"] }`. `init`
adds them after the design system, as `ui add` would, so they follow the chosen
style and are formatted and recorded with it. A bare name is an item of your
registry. An item your index does not list for the framework and base stops
`init` before anything is written, naming it.

### Options

A file only some projects want, such as a CI workflow or an editor's settings,
is an option of the template rather than another archive. The archive holds the
file, and its root `package.json` declares the option:

```json
{
  "kirana-template": {
    "options": {
      "ci": {
        "title": "CI",
        "description": "Runs the project's checks on every push",
        "files": [".github/workflows/ci.yml"]
      }
    }
  }
}
```

`init` writes an option's files only when `--with` names the option, and leaves
no trace of one it was not asked for:

```bash
npx @kirana-style/registry init --template @acme/vite-react my-app --with ci
```

- Several options are `--with ci,zed`, or `--with` given twice.
- A file two options list is written when either is asked for.
- An option's files take the same placeholders as the README, so a workflow can
  run `{run} check` in the reader's package manager.
- An option the archive does not declare stops `init` before anything is
  written, naming the options it has.

So a picker can offer the options without reading the archive, the index entry
lists them too, with their title and description:
`"options": { "ci": { "title": "CI", "description": "…" } }`. The archive's
declaration is the one `init` follows.

An archive's URL works the same without an index:
`--template https://acme.dev/r/templates/vite-react.tgz`. `kirana-style ui build`
writes no template: pack each with your own build, beside what `build` writes.

The archive's README can tell the reader how to run the project with their own
package manager. `init` fills these placeholders in the root `README.md`, or in
the files `kirana-template.substitute` lists (`["README.md", "apps/web/README.md"]`),
with the package manager that installs the template:

| Written             | npm           | pnpm               | Yarn             | Bun           | Deno                     |
| ------------------- | ------------- | ------------------ | ---------------- | ------------- | ------------------------ |
| `{run} dev`         | `npm run dev` | `pnpm dev`         | `yarn dev`       | `bun run dev` | `deno task dev`          |
| `{exec} eslint`     | `npx eslint`  | `pnpm exec eslint` | `yarn eslint`    | `bunx eslint` | `deno run -A npm:eslint` |
| `{dlx} giget`       | `npx giget`   | `pnpm dlx giget`   | `yarn dlx giget` | `bunx giget`  | `deno run -A npm:giget`  |
| `{manager} install` | `npm install` | `pnpm install`     | `yarn install`   | `bun install` | `deno install`           |

`{name}` in the same files is the project's name, the one its `package.json` gets
from the folder: `# {name}` titles the README after the project.

One archive then serves every package manager; keep `files` for archives that
differ in more than their text, such as pnpm's `pnpm-workspace.yaml`.

## Building it

Write your registry's source as items whose files name where they are read
from, in a `registry.json`, and `kirana-style ui build` writes the documents:

```json
{
  "name": "Acme",
  "homepage": "https://acme.dev",
  "defaultBase": { "react": "base" },
  "items": [
    {
      "name": "button",
      "type": "component",
      "version": "1.0.0",
      "styles": ["src/ui/button.styles.ts"],
      "frameworks": {
        "react": { "base": { "files": ["src/ui/button.tsx"] } }
      }
    },
    {
      "name": "utils",
      "type": "lib",
      "version": "1.0.0",
      "files": ["src/lib/utils.ts"]
    }
  ]
}
```

```bash
npx kirana-style ui build                       # registry.json into public/r
npx kirana-style ui build registry.json --out dist/r
```

A file's type comes from the deepest folder in its source's path that names one,
and its path in the project from what follows that folder:

| Folder                   | Type        |
| ------------------------ | ----------- |
| `ui/`                    | `ui`        |
| `lib/`                   | `lib`       |
| `hooks/`                 | `hook`      |
| `components/`, `blocks/` | `component` |
| `pages/`                 | `page`      |

Where the folders do not say, give the file as an object:
`{ "source": …, "type": …, "path": …, "target": … }`. The object is also where
[a file the project owns](#a-file-the-project-owns) says so, with
`"owner": "project"`.

Each file is read and hashed, and its imports are written for an installed
project:

- an import of another of the registry's files (`../lib/utils`) becomes
  `@/registry/lib/utils`, or `./name` beside it, and the item holding that file
  becomes a registry dependency, unless it is the icon placeholder's own import
  from `icon-placeholder`, which installation drops;
- a package it imports becomes a dependency, at the range your `package.json`
  gives it (a workspace's `catalog:` and named `catalog:<name>` included),
  unless the item names one. The framework's own packages and Kirana's are left
  out: every project has them.

A package linked from your own workspace is written as a package manager
publishes it, since no other project can install a `workspace:` range:

| In your `package.json` | In the item, for a package at 1.2.0 |
| ---------------------- | ----------------------------------- |
| `workspace:^`          | `^1.2.0`                            |
| `workspace:~`          | `~1.2.0`                            |
| `workspace:*`          | `1.2.0`                             |

For a registry only that workspace installs from, name the range in the item: it
is kept as written.

`name`, `homepage`, `defaultBase` and `requires` go into the index as they are.

### What several bases share

A component's markup or a flattened build is often the same on several bases, and
an item repeats it for each. With `--share`, an entry equal to an earlier one
beside it is written as that one's key:

```bash
npx kirana-style ui build --share
```

```json
"frameworks": {
  "react": {
    "base": { "files": [{ "path": "badge.tsx", "type": "ui", "content": "…", "hash": "…" }] },
    "aria": "base",
    "ark": "base"
  }
}
```

- it holds in each framework of `frameworks`, each value of `flattened.builds`
  and `flattened.bases`, where a key names one beside it that is written out;
- your `registry.json` may say it too: `"aria": "base"` builds the aria markup
  from the files of `base`, with or without `--share`;
- `ui add`, `ui view`, `ui validate` and the MCP server read the item whole, so a
  project installs the same files;
- an item without shared entries stays valid, and `--share` is never the default:
  a release before 0.4.12 refuses a shared entry. Use it once the projects you
  serve have updated.

A builder of your own writes the same with `shareItem(item)` from
`@kirana-style/registry`, and `expandItem(document)` gives the item back.

### On another registry's components

Your items can be built from another registry's: a docs layout drawn with
Kirana UI's tabs and buttons, a set of blocks on a design system you did not
write. Install those items where your registry is written, in the folder that
holds `registry.json`, and import them as that project does:

```bash
npx kirana-style ui add kbd button
```

```tsx
import { Kbd } from "@/components/ui/kbd"
import { Button } from "./ui/button"
```

`ui build` reads the folder's `kirana-style.lock.json`, which says which item
installed each file, and writes every such import as it writes one of your own:

```json
{
  "name": "pager",
  "registryDependencies": ["@kirana/button", "@kirana/kbd"],
  "files": [
    {
      "path": "pager.tsx",
      "type": "component",
      "content": "import { Kbd } from \"@/registry/ui/kbd\"\n…",
      "hash": "sha256-…"
    }
  ]
}
```

- The other registry's item is named in full, `@kirana/kbd`, so
  `kirana-style ui add @acme/pager` installs it from its own registry, on the
  project's framework and base, and then yours. A project names both registries
  in `ui.registries`; Kirana UI's is known already.
- The import can be the project's alias, a relative path, or
  `@/registry/<type>/<path>` written out. All three name the same place, read
  from the folder's `ui.aliases` (shadcn/ui's, when it sets none) and its
  `tsconfig.json`.
- An installed file no alias reaches, such as a configuration file, is still an
  import of no file of the registry.
- Where two types share one folder, as `ui` and `component` do in a workspace
  package, a file there is taken for the first of them in this order: ui, lib,
  component, hook, page. Write `@/registry/<type>/<path>` to say which you mean.
- The packages the other item needs stay its own: your item lists only what
  your files import.

Without a lockfile beside `registry.json`, nothing is read and the build is as
before. `--installed` still skips an item that needs another registry's, and
says so.

Every item, then the index, is checked as `validate` checks it, and nothing is
written when a problem is found: an import of no file of the registry, a package
with no range, a file that is not there, a default base or a runtime for a base
no item has, or an icon placeholder the installer cannot draw, reported by file
and line:

```console
$ npx kirana-style ui build
menu: src/ui/menu.tsx:12: an <IconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder
build: 1 problem(s), nothing written
```

### As installed

A flattened build of a style module keeps only its base's entry of an object
that holds one per base. Markup copied from another base that reads that base's
entry (`OPEN.base` in a `uisdk` file) compiles from the module as written, and
stops `ui add` on the base whose build lacks it. With `--installed`, the build
compiles each item as it installs, so such a key is your build's error, not your
reader's:

```bash
npx kirana-style ui build --installed
npx kirana-style ui build --installed --item nav --on react/aria   # one item, one base
```

For each framework and base an item lists (an item that lists none: each one
your registry has), the check plans the files `ui add` would write, with the
items it needs and your design system, as `ui add` plans them. It compiles them
with `kirana-style check` in a project of their own, in each design a project can
have:

- with no `ui.design`, and with `ui.allDesigns`: the files as written;
- each value of each axis that the item, or an item it needs, is flattened for
  (`style=nova`);
- each value of each axis the item builds files for itself (`flattened.axes`).

Projects whose files are the same are compiled once. An error stops the build,
and nothing is written:

```console
$ npx kirana-style ui build --installed
installed: nav: src/components/nav.tsx:4:41: error KRN1603 dynamic-key: a property or condition key must be known at build time [react/aria (style=plain, style=bold)]
installed: 20 install(s), 9 project(s) compiled, 1 error(s), 0 warning(s)
build: 1 error(s) as installed, nothing written
```

Each finding is said once, with the item whose file it is in (and the item being
installed, when that is another), the file as the project has it, and every
framework, base and design it was found in; one found in every design checked
names none. Errors stop the build; warnings are printed and do not; infos are
not printed, since your own `kirana-style check` on the sources shows them. An
install that stops (an item needs one with no markup for the base) is an error
too.

The check fetches nothing and installs nothing:

- the projects are assembled in a folder beside `registry.json`, removed
  afterwards, so the packages their files import resolve from your registry's
  `node_modules`, as your own build resolves them. Install there every package
  your items import: one that is not installed is a warning,
  `KRN1103 unresolved-import`, and a value read from it compiles as a runtime
  value, which can then be an error (a key read from it);
- icons are drawn as with Lucide, without its data;
- an item that needs another registry's item is skipped, and said.

Each project has these files of its own, beside the ones placed under
shadcn/ui's aliases:

| File               | Holds                                                                              |
| ------------------ | ---------------------------------------------------------------------------------- |
| `tsconfig.json`    | `@/` mapped to `src/`                                                              |
| `package.json`     | its framework, on Solid 2 where your index's `requires` names it for the base      |
| `kirana.config.ts` | your first `design-system` item's `setup.config`, spread into it as `ui init` does |

A project is compiled for each item, framework, base and design, so the check is
off unless asked, and these options limit it:

| Option                                        | Checks                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `--item <name>`                               | that item alone (repeatable, or a comma list)                             |
| `--on <framework>`, `--on <framework>/<base>` | those frameworks or bases alone (repeatable, or a comma list)             |
| `--as-written`                                | the files as written alone, in no flattened design                        |
| `--namespace <@ns>`                           | with your items naming one another in full by it (`@registry` by default) |

A builder of your own calls the same check, with the items it built:

```ts
import { checkInstalled, installedLine } from "@kirana-style/registry"

const report = await checkInstalled(items, {
  root: "registry", // where its packages are installed
  namespace: "@acme",
  requires: index.requires,
  items: ["nav"], // optional, as --item
  combinations: ["react/aria"], // optional, as --on
  designs: "written", // optional, as --as-written
})
for (const problem of report.problems) console.log(installedLine(problem))
```

An option that is `undefined` is one left out, so a builder passes on a flag that
may not have been given as it has it, with TypeScript's
`exactOptionalPropertyTypes` too.

### Two bases on two majors

Two bases of one framework can need two majors of one package: a Solid base on
Solid 1 takes `solid-sonner` 0.3 where a base on Solid 2 takes 1.0. Give such a
base its own `package.json` at `bases/<framework>-<base>/package.json`, beside
`registry.json`. A package it names takes that range in that base's files; a
package it does not name takes your registry's.

```json
{
  "dependencies": {
    "solid-js": "catalog:solid2",
    "solid-sonner": "^1.0.0"
  }
}
```

A package an item's shared files import goes into the item's `dependencies`
when every base takes the same range, and into each base's `dependencies` when
the ranges differ. `kirana-style ui add` installs the item's packages and those
of the project's base, the base's range first, so a Solid 2 project gets
`solid-sonner` 1.0 and a Solid 1 project 0.3. Items built before install as they
did.

A builder of your own reads the same ranges through `@kirana-style/registry`:
`versionsFrom(root)` returns a function that takes a package's name and, for a
base's files, the framework and base,
`versions("solid-sonner", { framework: "solid", base: "uisdk" })`.
`buildRegistry(source, root, versions)` asks yours the same way, and one that
reads the name alone still works.

To build
[on another registry's components](#on-another-registry-s-components), pass
what is installed as the fourth argument: `installedFrom(root, aliases)` returns
it from the folder's lockfile, placed by the aliases you give.

## Checking

```bash
npx kirana-style ui validate public/r/button.json public/r/index.json
```

`validate` checks each document against its schema and each file's hash, and an
item's icon placeholders as `build` does, by file content and line. Run it
in your registry's CI before you publish, on what `build` wrote or on documents
you write yourself.

With `--installed`, and the options [`build`'s](#as-installed) takes, it then
compiles the valid items as they install, from the folder it runs in, with the
`requires` of an index among them:

```bash
npx kirana-style ui validate public/r/*.json --installed --on react/aria
```

## The Kirana an item needs

Each release of Kirana adds something your modules may want to use, and a project
on an earlier one cannot compile it. Say in an item's `kirana` which releases its
files compile on, as a range:

```json
{
  "name": "kit",
  "version": "1.1.0",
  "kirana": ">=0.4.12"
}
```

The range starts at the oldest release that will do. `ui add`, `update`, `preset`
and `init` compare it with the project's before they write. In a project on an
earlier one they write nothing, and say
[how to update](/docs/tooling/components#components-for-a-newer-kirana).

- Raise it when a file starts to use something new, not at every release you build
  with. An exact version (`0.4.12`) stops every project that is behind yours, even
  where the files would compile.
- An item without `kirana` stops no project.
- Each item says its own. A component need not repeat what its design system
  needs: `add` compares every item it writes.
- A package of Kirana's in an item's `dependencies` (`@kirana-style/states`) is
  installed at the project's release, whatever version you name. Kirana's packages
  are released together, and a project needs all of them at one.

To check the release you name, compile the built items on it:

```bash
npx @kirana-style/registry@0.4.12 validate public/r/*.json --installed
```

Projects do both from 0.4.13 on. An earlier one installs the item, and Kirana's
packages at the versions you name, and its check then reports what does not
compile.

## Newer fields

Kirana adds fields to these documents, and the projects you serve do not all
update on the same day. From 0.4.12 on, a project installs from a document that
has a field its release does not know. The field is left out, the rest is
installed, and the command says so in one line:

```console
$ npx kirana-style ui add @acme/card
https://acme.dev/r/kit.json: left out /setup/example, which Kirana 0.4.12 does not know; the item is built for Kirana 0.5.0
```

Three things still stop a project until it updates:

- a field of a file, which may say how the file is written, as `owner` does;
- a new kind of value in a field it knows, such as a list in `defaultBase`;
- any newer field, in a project on a release before 0.4.12. Of the fields above,
  that is the icon packages of a design, the scales in its `setup`, and shared
  bases: publish them once the projects you serve are on 0.4.12.

The message for an item that cannot be read names the release to update to, from
the item's [`kirana`](#the-kirana-an-item-needs).

`ui build` and `ui validate` refuse a field they do not know, so a misspelt one is
found before you publish.
