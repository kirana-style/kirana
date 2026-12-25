# The loops

Building or changing a system, publishing it as a library or as a registry, and keeping installed
copies current, each step by step; then what the checks do not catch.

Run the CLI through the project's package manager (`npx kirana-style …`). The registry commands
come from `@kirana-style/registry`, a development dependency; `npx @kirana-style/registry <command>`
runs the same commands where no project has it yet.

## Build or change the system

1. `kirana-style export` lists every token with both halves of a pair, each theme and what it
   overrides, recipes with their variants, relations with where they are anchored and read, each
   with its file and line (`--definitions` adds what each exported style evaluates to). Extend what
   exists instead of adding a near duplicate.
2. Write it layer by layer, scales up to components.
3. `kirana-style check src --format json` until it is clean; the `kirana` skill's diagnostics
   reference explains each code.
4. `kirana-style analyze src` reports variable tokens nothing reads, each theme with the tokens it
   overrides, values bridged to runtime, recipes resolved at runtime and relation reads no anchor
   proves. Delete the dead, and turn a bridged value with known options into a variant.
5. Compare computed styles in the browser, in both schemes and under each theme.
6. `kirana-style export src --out design-system.json`, committed: it is sorted, so a review sees
   what a change did to the system.

## Publish a library

1. Build the package with `tsc`, `tsdown` or any bundler, without Kirana's plugin, and ship no CSS.
   Apply styles with `props(styles.root, sx)`, which compiles in plain JavaScript; `sx` on elements
   needs JSX, so ship `.tsx` or `.jsx` to keep it.
2. `@kirana-style/core` in `peerDependencies`; export the tokens apps may use, and the
   configuration of rule 6 (ship the configuration your styles need).
3. In a test app, install the packed tarball (`npm pack`), add `libraries: ["@acme/ui"]` to its
   `kirana.config.ts` (with Next.js, the package in `transpilePackages` too), and run
   `kirana-style check` and the app's build. Vite needs nothing more.

## Publish a registry

Shapes and every command are in `references/registry.md`.

1. Write `registry.json`: each item with its `styles`, its shared `files`, and its markup under
   `frameworks.<framework>.<base>.files`, each file by the path it is read from. Name a design
   system item (`type: "design-system"`) with its `setup` and `design`; `ui init` installs the first
   one in the index.
2. `npx kirana-style ui build` (or `ui build registry.json --out dist/r`) writes one document per
   item and `index.json`, or prints every problem and writes nothing (exit 1).
3. `npx kirana-style ui validate public/r/button.json public/r/index.json`, in your registry's CI too.
4. Install it as a consumer would before you host it. In a test app:
   `npx kirana-style ui init --registry @acme=../acme/public/r/{name}.json --dry-run` (add
   `--preset <code>` to check a layout), then `npx kirana-style ui add @acme/button --dry-run`, then
   both without `--dry-run`, and build the app. `ui search` and `ui view @acme/button` show what
   your index and items say.
5. Host the folder as static files; a project names it in `ui.registries` with a `{name}` template.
6. Templates: pack each archive with your own build (`ui build` writes none), list them in
   `templates/index.json` beside the index, and try each with
   `npx @kirana-style/registry init --template @acme/<name> my-app --registry @acme=<template>`
   (`--dry-run` cannot start from a template).

## Keep installed copies current

Change a file, bump the item's `version`, `ui build`, `ui validate`, publish. In each consuming
project: `npx kirana-style ui outdated` lists items whose registry has a new version or changed
files (exit 1 when one does), `ui diff [item]` shows the lines between the project's file and what
installing it now would write, and `ui update [item] --dry-run`, then without it, writes the
registry's changes and keeps the project's. A file both sides changed stops `update` until someone
reads `ui diff`; `--overwrite` takes the registry's. A file a formatter only reformatted is not a
change. An item has one version for every framework and base: where a new version changes no file,
package or needed item of the project, `ui outdated` counts it in one line without listing it, and
`ui update` records the version and writes nothing. `ui add` leaves an installed item the new ones
need as it is while its version is the registry's, so a project's edits to your design system do not
stop its next component. Once you publish a new version of it, `add` stops on a file the project
changed until it passes `--keep` (the project's file stays, the rest is written) or `--overwrite`.
A file your item marks `"owner": "project"` (a brand, a theme) is written once and is the project's
after: no command reads, replaces or records it, so keep what your other files read from it the
same across versions.

## What the checks do not catch

`ui build` and `ui validate` prove each document's shape, its hashes, a font item's package, an
axis's items, and that every `defaultBase` and `requires` names a base an item has. They do not
prove that a flattened build renders what the module as written does for that value: `ui build`
copies `flattened` as you wrote it and reads no source for it, so compare computed styles in the
browser before you publish one. `ui validate` reads items, indexes and lockfiles; it reads
`templates/index.json` as an item and fails, so give that file its `$schema` for your editor and try
each template with `init --template`. And `kirana-style check` passing says a token exists, not that
both its halves are the colours meant: read them in `kirana-style export`.
