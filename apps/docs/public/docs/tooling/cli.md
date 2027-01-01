# The CLI
Source: https://kirana.style/docs/tooling/cli

The `kirana-style` command, by what it does:

| What it does                            | Commands                              |
| --------------------------------------- | ------------------------------------- |
| Sets a project up, and checks the setup | `init`, `doctor`                      |
| Compiles without a bundler              | `build`, `dev`                        |
| Reports                                 | `check`, `analyze`, `export`, `trace` |
| Rewrites other styling systems          | `migrate`                             |
| Serves your editor                      | `lsp`                                 |
| Installs components from a registry     | `ui`                                  |

In a project without Kirana, run it without installing anything: your package
manager's runner fetches it for one run, as `npx shadcn@latest` does.

```bash
# npm
npx kirana-style@latest init
# pnpm
pnpm dlx kirana-style@latest init
# yarn
yarn dlx kirana-style@latest init
# bun
bunx --bun kirana-style@latest init
# vp
vpx kirana-style@latest init
# deno
deno run -A npm:kirana-style@latest init
```

Once it is installed, the package manager runs the project's own copy:

```bash
# npm
npx kirana-style check
# pnpm
pnpm exec kirana-style check
# yarn
yarn kirana-style check
# bun
bunx kirana-style check
# vp
vp exec kirana-style check
# deno
deno run -A npm:kirana-style check
```

`init` adds `kirana-style` to the project's dev dependencies, so every later run
uses the version the project pins, and the editor's language server comes from the
same install.

### A shorter name

The command is `kirana-style` everywhere: npm does not give out the plain name
`kirana`, so a bare `npx kirana` cannot run Kirana. For a shorter
name in your own project, add a script:

```json file="package.json"
{
  "scripts": {
    "kirana": "kirana-style"
  }
}
```

Then `npm run kirana -- check src`; pnpm, Yarn and Bun run scripts the same way. In your shell,
`alias kirana="npx kirana-style"` does the same for every project.

In this repository the binary runs through its entry script:

```bash
node packages/kirana/npm/cli/bin/kirana-style.ts <command>
```

### What it keeps between runs

Under Node.js the command turns on Node's compile cache: the code Node compiled for the command,
and for a `kirana.config.ts`, is kept in `node-compile-cache` under the system's temporary folder,
and the next run reads it instead of compiling again. It holds compiled JavaScript only, never
your styles or anything a build wrote. `NODE_COMPILE_CACHE=<folder>` moves it, and
`NODE_DISABLE_COMPILE_CACHE=1` turns it off.

`--version` and `--help` read no configuration, so they answer beside one that does not load.

## `kirana-style init`

Set a project up: the configuration file, the adapter in your bundler's
configuration, the stylesheet, and the types for `sx`.

```bash
kirana-style init             # show the changes, ask, write them
kirana-style init --dry-run   # only show them
kirana-style init --yes       # write without asking
kirana-style init --install   # also run the install command
kirana-style init --preset    # with the scales preset (utilities)
```

It reads `package.json` and the lockfile to find the framework, the bundler and
the package manager (npm, pnpm, Yarn, Bun, or Deno from a `deno.lock`), then prints
every change as a diff before it writes anything:

```console
$ kirana-style init --dry-run
Next.js · turbopack · npm · TypeScript

+ config: create kirana.config.mts
+ adapter: add @kirana-style/next to next.config.ts, add @kirana-style/postcss to postcss.config.mjs
+ stylesheet: add @kirana; to app/globals.css
+ types: create kirana.d.ts

--- next.config.ts
  import type { NextConfig } from "next";
+ import { withKirana } from "@kirana-style/next";
  …
- export default nextConfig;
+ export default withKirana(nextConfig);
```


It knows Next.js (Turbopack and webpack), vinext, Nuxt, SvelteKit, Astro, TanStack Start,
Qwik, Angular (the CLI, whose `angular.json` builders it swaps, and Analog), React
Router, Gatsby, Ember, Meteor and Parcel; React, Preact, Solid, Vue, Svelte or
plain DOM on Vite, Rsbuild, Rspack, webpack and Rolldown; and the server frameworks
Laravel, Symfony, Rails, Phoenix and AdonisJS, which get a class map and a starter
style module. A server framework whose pages Inertia renders is set up as its
front end on Vite, and TanStack Start on Solid as on React.

How it edits a file:

- an edit follows the file's own quotes and semicolons;
- a plugin goes first in the list your configuration has, written out or returned
  by the function Vite+'s `lazyPlugins` takes;
- a key the configuration has already is never written a second time: for a shape
  it cannot edit safely (a plugin list built elsewhere, two configurations to
  choose from), it prints the step to do by hand instead of guessing;
- the types for `sx` go in a folder your `tsconfig.json` compiles.

The install command is your package manager's own (Deno's takes each
package as `npm:…`), printed, never run unless you pass `--install`, so your
lockfile stays yours.

Its last line names the next command the way your package manager runs it, such
as `pnpm exec kirana-style doctor`.

Its setups were checked the way the examples are: examples stripped of Kirana and
set up again by `kirana-style init`, built from packed tarballs and styled exactly
like the hand-written ones in a browser.

## `kirana-style doctor`

Check a project's setup, and say what is missing.

```bash
kirana-style doctor
kirana-style doctor --json
kirana-style doctor --report
kirana-style doctor --report bug.md --trace src/card.tsx:12 minHeight
```

```console
$ kirana-style doctor
✓ engine       native (linux-x64)
✓ packages     @kirana-style/core@0.4.13, @kirana-style/next@0.4.13, kirana-style@0.4.13
✓ config       kirana.config.mts, prefix "k"
✓ project      Next.js · turbopack · npm · TypeScript
✓ adapter      next.config.ts, postcss.config.mjs
✓ stylesheet   app/globals.css
✓ types        kirana.d.ts
✓ cache        none on disk: every build compiles from source

All good.
```

It reports the engine in use (native, or the WebAssembly fallback), every
installed `@kirana-style/*` version and whether they match, whether the configuration
loads, and whether the adapter, stylesheet and types are in place, which it learns
by running `kirana-style init`'s plan without writing. An adapter your configuration
imports but never runs fails too: nothing calls it, or a second `plugins` key
replaces the one it is in, which no bundler reports. The exit code is 1 when something fails.
There is no cache to clear: Kirana keeps nothing on disk between builds.

In a monorepo, run it in the app. A setup the app takes from the workspace counts:

- the adapter, from a shared config package its own config imports
  (`vite.config.ts, through @workspace/vite-config`);
- the types for `sx`, from a shared UI package that imports them;
- `kirana-style` and the adapter's package, listed at the workspace's root or in that
  shared package.

### A bug report

`--report` writes `kirana-report.md` (or the file after the flag): an issue body
with a place at the top for what happened and the smallest reproduction, then what
Kirana collected:

- the engine version, Node.js and OS, the framework and the bundler;
- every `@kirana-style/*` version, and the doctor's checks;
- each diagnostic code, how often it occurred and where first;
- the stylesheet's size and the resolved configuration.

`--trace <file>:<line> <property>` adds `kirana-style trace` output, and `--json` prints
the same data instead of writing the file.

```console
$ kirana-style doctor --report --trace src/card.tsx:12 minHeight
wrote kirana-report.md: describe what happened and add a reproduction at the top, read the rest, then paste it into an issue
```

The report is safe to paste. It contains no source code, the project directory
reads `<project>`, the home directory `~` and your user name `<user>`,
configuration values under keys that name a secret are masked, and no environment
variable is read. Read it before you post it anyway.

## `kirana-style dev`

Watch mode for projects without a bundler: plain HTML, web components, server
templates.

```bash
kirana-style dev src --out public/kirana.css
kirana-style dev --minify
```

It compiles every script under the paths (`src`, or the project when there is
none), writes the stylesheet (`kirana.css` unless `--out` says otherwise), and on
each change recompiles that file and the modules that read a value from it. The
stylesheet is rewritten only when it changed, and diagnostics print as they
appear:

```console
$ kirana-style dev src --out public/kirana.css
✓ public/kirana.css (4780 bytes, 8 file(s), 9 ms)
watching src
✓ public/kirana.css (4802 bytes, src/card.ts, 2 ms)
```

## `kirana-style check`

Report diagnostics without writing anything.

```bash
kirana-style check src
kirana-style check src --format json
kirana-style check src --format github --max-warnings 0
```

It walks the paths you give it, skipping `node_modules`, `dist`, dotfiles and
`.d.ts` files. With none, it walks the project:

- the folder `kirana-style check` runs in, with the configuration there or the
  nearest one above it;
- at a workspace's root, which has no configuration of its own, each package
  that has one (`apps/web`, `packages/ui`), each read with its own.

A check that finds no script or component to compile says so above its count,
so a check of nothing never reads as a clean project. A path that does not
exist fails with exit code 2 and its name, so a misspelt `scr` never passes CI.
It compiles:

- each script as a module;
- each Vue, Svelte and Astro component as the build does: every script block,
  the one the template sees with the template's `sx`;
- each Angular component's script with its template's `[sx]`, written inline or
  in its own file.

A component's diagnostics are reported in it, at their line, and a relation
anchored or read only in a component counts.

Human output is the report Oxlint prints: the code and the message, the lines
around the mistake with it underlined, and the help line. In a terminal it is in
colour; `NO_COLOR` turns colour off, and `FORCE_COLOR` turns it on where the
output is not a terminal.

```console
$ kirana-style check src

  ⚠ KRN1703 sx-on-external-component: a component from "@base-ui/react/menu" receives `sx`, which it does not read
    ╭─[src/menu.tsx:14:21]
 13 │       <Menu.Portal>
 14 │         <Menu.Popup sx={popup} />
    ·                     ──────────
 15 │       </Menu.Portal>
    ╰────
  help: spread the compiled props instead: {...props(styles.root, sx)}

1 diagnostic(s), 0 error(s), 1 warning(s)
```

The last line counts the diagnostics and the errors, and the warnings when there
are some.

An info is a note for whoever wrote the file. In a component installed with
[`kirana-style ui`](#kirana-style-ui) that is the registry, which checked it
before publishing, so `check` counts those infos and does not print them:

```console
$ kirana-style check src
7 info(s) in installed components not shown; --all-infos shows them
7 diagnostic(s), 0 error(s)
```

- `--all-infos` prints them with the rest.
- Once you edit the code of an installed file it is yours, and its infos are
  printed. A file your formatter only laid out otherwise still counts as
  installed. Telling the two apart needs `@kirana-style/registry` in the project;
  without it, any change to the text counts as an edit.
- Errors and warnings are always printed, wherever they are.
- `--format json` and `--format github` always give every diagnostic.

Kirana reads `kirana-style.lock.json` beside the configuration to know which
files were installed. Without it, every info is printed.

`--format json` prints the same diagnostics as one array, for an agent, an editor
or a script. The exit code is 1 when anything is an error:

```console
$ kirana-style check src/card.tsx --format json
[{"code":"KRN1201","name":"unknown-property","severity":"error","file":"src/card.tsx","span":{"start":89,"end":102},"message":"colr is not a CSS property","help":["did you mean `color`?"],"href":"https://kirana.style/docs/tooling/diagnostics#unknown-property","line":5,"column":3,"endLine":5,"endColumn":16}]
```

Each entry has these fields:

| Field                  | What it holds                                                                    |
| ---------------------- | -------------------------------------------------------------------------------- |
| `code`, `name`         | The diagnostic's stable code and its name                                        |
| `severity`             | `error`, `warning` or `info`                                                     |
| `file`                 | The file, relative to the project root (`../` for one outside it)                |
| `line`, `column`       | Where the mistake starts, counted from 1                                         |
| `endLine`, `endColumn` | Where it ends                                                                    |
| `span`                 | The same place as byte offsets in the file                                       |
| `message`              | What is wrong                                                                    |
| `help`                 | What to do: for a misspelt property, condition or keyword, the nearest valid one |
| `tag`                  | `unnecessary` on an entry that never applies, `deprecated` on an obsolete name   |
| `href`                 | The diagnostic's row on the [reference page](https://kirana.style/docs/tooling/diagnostics.md)          |

A diagnostic that belongs to no place in a file has no position fields. A
configuration that does not validate, or a `kirana.config.*` that fails to load,
is one `KRN1901` entry of the array, with exit code 2, its `file` the
configuration file; `--format github` gives it as one annotation on that file.

The message names the key by its path, such as `classes.out is required`, and a
misspelt key or value gets the one it most likely meant as its help.

`--format github` prints one GitHub Actions workflow command per diagnostic, which
annotates the line in the pull request's diff: errors as errors, warnings as
warnings, infos as notices. Paths are relative to the project root, or to the
working directory when the paths read
[a configuration elsewhere](#which-configuration), so run it from the repository
root.

`--max-warnings <n>` fails the run, exit code 1, when there are more than `n`
warnings; `0` makes every warning block a merge, without re-levelling them in the
configuration.

`--stats` adds a line saying how much work the engine did: the modules it saw,
those its prefilter rejected, those it parsed, and those it parsed only for their
imports. Under `--format json` the line goes to standard error, so the output
stays one array.

```yaml
# .github/workflows/ci.yml
- run: npx kirana-style check src --format github --max-warnings 0
```

### Which configuration

Each path reads the nearest `kirana.config.*` above it, so `check` at a workspace
root checks each app with its own configuration, as its build and the editor do.
Paths that share a configuration are checked together. When a group reads a
configuration other than the working directory's, or there are several, the human
output names which file each group read, and ends with the total:

```console
$ kirana-style check apps/web/src packages/ui/src
apps/web/kirana.config.ts: apps/web/src
0 diagnostic(s), 0 error(s)
no kirana.config: packages/ui/src
1 diagnostic(s), 0 error(s), 1 warning(s)
1 diagnostic(s), 0 error(s), 1 warning(s) in 2 configurations
```

A path that starts with `-` is typed as `./-components/card.tsx`, or after `--`
(`kirana-style check -- -components/card.tsx`). Either way it reads its own
configuration.

Beside that:

- files are named from the working directory, in every format, so the
  `src/card.tsx` of one package and of another stay apart, and a GitHub
  annotation finds its file;
- `--max-warnings` counts the warnings of every group together;
- `--config <file>` makes every path read that file instead;
- `--format json` stays one array however many configurations are read;
- `trace` groups its locations the same way;
- `export` reads one configuration, and asks for `--config` when its paths would
  read several.

## `kirana-style build`

Compile files and write the stylesheet.

```bash
kirana-style build src --out dist/kirana.css
kirana-style build src --out dist/kirana.css --minify
kirana-style build src --out dist/kirana.css --source-map
```

With no paths it compiles the project root, as `check` does; a path that does
not exist fails with exit code 2. Useful when a bundler is not in the picture: a
library build, a check in CI, or looking at the CSS for yourself. Applications
normally let the [Vite plugin](https://kirana.style/docs/integrations/vite.md) do this.

`--source-map` also writes `dist/kirana.css.map` and ends the stylesheet with the
comment that names it, so the browser's devtools show the property key behind
each rule ([debugging](https://kirana.style/docs/tooling/debugging.md#which-key-wrote-this-rule)).
`kirana-style dev` takes the flag too. Without it nothing else is written, and the
stylesheet is the same.

## `kirana-style analyze`

What the stylesheet holds, and why.

```bash
kirana-style analyze src
kirana-style analyze src --json
kirana-style analyze src --html report.html
```

```console
$ kirana-style analyze src
58 module(s), 1607 site(s), 851 atom(s), 39.2 kB stylesheet

Stylesheet by layer
  order                      91 B
  kirana.tokens            1.7 kB
  kirana.atoms            37.3 kB

Atoms by the number of sites applying them
  1          86 atom(s)
  2–4       518 atom(s)
  5–9       103 atom(s)
  10+       144 atom(s)

Most reused
   477 site(s) in  42 module(s)  k5P_fqMV  display: grid
   263 site(s) in  44 module(s)  k50_6mrG  color: var(--kviZP2)
```

That is this documentation site. The report goes on with the largest modules (the
bytes of their rules, and of the rules only they use, which is what deleting them
would save), then values bridged to runtime, recipes resolved at runtime,
themes and the tokens they override, relation reads no anchor proves, and tokens
your project declares that nothing reads. `--json` prints all of it;
`--html` writes one self-contained page, readable in light and dark. With no
paths it reads the project root, and a path that does not exist fails, as with
`check`. The exit code is the same as `check`'s.

## `kirana-style export`

The design system, as JSON: every token with its value (and both halves of a
`light-dark()` pair), each theme and the tokens it overrides, each recipe with
its variant groups, options and defaults, every relation and where it is
anchored and read, and the keyframes, `positionTry`, `viewTransition` and
`counterStyle` names.
Each comes with the file and line that declares it.

```bash
kirana-style export                       # print it
kirana-style export src --out design-system.json
```

```json file="design-system.json"
{
  "schema": 1,
  "engine": "0.4.13",
  "prefix": "k",
  "tokens": [
    {
      "identity": "color.brand",
      "package": "app",
      "value": "light-dark(#000, #fff)",
      "light": "#000",
      "dark": "#fff",
      "variable": true,
      "origin": "src/tokens.ts:2"
    }
  ],
  "themes": [
    {
      "name": "ocean",
      "origin": "src/design.ts:3",
      "class": "kt9fBs",
      "overrides": ["color.brand"]
    }
  ],
  "recipes": [
    {
      "name": "button",
      "origin": "src/design.ts:4",
      "variants": { "size": ["sm", "md"], "tone": ["quiet"] },
      "defaults": { "size": "md" },
      "compoundVariants": 1
    }
  ],
  "relations": [
    {
      "name": "field",
      "declaredIn": ["src/design.ts"],
      "anchoredIn": [],
      "readIn": []
    }
  ],
  "keyframes": [
    { "name": "spin", "origin": "src/design.ts:11", "css": "kfMMUp" }
  ],
  "positionTries": [
    { "name": "below", "origin": "src/design.ts:12", "css": "--kpd1Rq" }
  ],
  "viewTransitions": [
    { "name": "slide", "origin": "src/design.ts:13", "css": "kwTyjU" }
  ],
  "counterStyles": [
    { "name": "check", "origin": "src/design.ts:14", "css": "kcLn6a" }
  ]
}
```

It is what a coding agent should read before writing a style (the tokens and
recipes that exist, by their real names), and what a design tool or a review needs
to see what a change did to the system. Names, values and project-relative
locations only, never source text; everything is sorted, so the file diffs cleanly
when it is committed. `schema` changes only when a field does. The exit code is
1 when the project has errors, as for `check`, and 2 for a path that does not
exist.

A token's identity is what code writes (`color.brand`), and `package` names the
package that declares it, left out for a file outside any package. Packages may
each declare a group of one name: their tokens compile apart, and `package` tells
them apart here. The compiler points such a pair out with an info,
`token-namespace-shared`.

### Definitions

`--definitions` adds what each exported style and recipe evaluates to, for a tool
that would otherwise run a second evaluator of its own:

- `styles` lists every exported `css()` handle, and each one inside an exported
  object (as `styles.root`);
- each recipe gets its `parts`: the base first, then each variant option and
  compound variant, slot by slot.

```bash
kirana-style export src --definitions --out design-system.json
```

```json file="design-system.json"
{
  "styles": [
    {
      "name": "styles.root",
      "origin": "src/styles.ts:5",
      "entries": [
        {
          "property": "color",
          "value": "var(--kvMob9)",
          "conditions": [],
          "tokens": ["color.brand"],
          "class": "k50_sxqm"
        },
        {
          "property": "color",
          "value": "red",
          "conditions": [{ "kind": "pseudo", "text": ":hover" }],
          "class": "k50-KFHz_D9ur"
        }
      ],
      "anchors": ["field"]
    }
  ]
}
```

Each entry carries:

- its property and value;
- its conditions, each with its kind, and a relation by its name and where the
  reader sits;
- its `select` target or pseudo-element;
- the tokens it reads, constant ones included, and the token it assigns, by
  identity;
- the keyframes it names and the class it compiles to;
- its key path and its value as written.

The key path (`path`) lists the object keys from the top of the style down to the
value, in the order you wrote them, so a tool can write the style back as source.
The value as written (`written`) is the value before it is compiled.

| In your source                       | In the export                             |
| ------------------------------------ | ----------------------------------------- |
| `color: { [lyra]: { ":hover": x } }` | `["color", "[data-base=lyra]", ":hover"]` |
| `color: { ":hover": { [lyra]: x } }` | `["color", ":hover", "[data-base=lyra]"]` |
| a condition as a key                 | `{ "conditions": [...] }`                 |
| `[select.child("svg")]`              | `{ "select": "> svg" }`                   |
| `[color.muted]`                      | `{ "token": "color.muted" }`              |
| `zIndex: 0`                          | `0`                                       |
| `padding: space[2]`                  | `{ "token": "space.2" }`                  |
| a template literal that reads tokens | `{ "template": [...] }`                   |
| `firstThatWorks("100dvh", "100vh")`  | `{ "firstThatWorks": [...] }`             |

A `null` that removes a property when styles merge is an entry whose value is
`null`, with no conditions when it removes the property under every condition.

A removal under every condition has no key path, and no removal has a value as
written. A template literal names its tokens when it is written in the module
that exports the style; one imported from another module reads as its text.

## `kirana-style trace`

Explain which declaration wins for a property, and why.

```bash
kirana-style trace src/components/card.tsx:24 padding-top
```

It prints one line per candidate: a marker for the winner, the value, the
conditions, the layer, and the ladder step that decided it.

```console
$ kirana-style trace src/components/card.tsx:24 padding-top
padding-top at src/components/card.tsx:24
  ✓ 2px   base   kirana.atoms   step 5 (set 1 longhand < 4)
    1px   base   kirana.atoms
```

The property may be written the way you wrote it (`paddingTop`) or the way CSS
does (`padding-top`). Give it the line the style is on.

This is the tool for "why is this not applying". It answers from the compiled
result, not from reading the source.

On the line of a `recipe()`, each candidate says in brackets which part of the
recipe it comes from: `base`, a variant option (`size: sm`), or a compound variant,
after its slot when the recipe has slots. Where two parts of one slot set the same
entry, the recipe's merge decides rather than the cascade: the later part replaces
the earlier one.

```console
$ kirana-style trace src/components/button.ts:2 height
height at src/components/button.ts:2
  ✓ 1.5rem   base [size: sm]   kirana.atoms   merge (size: sm replaces base)
    2rem     base [base]       kirana.atoms
```

### For a tool

`--format json` prints an answer per question, and several `file:line property`
pairs are answered in one run, each file compiled once:

```bash
kirana-style trace src/button.ts:2 height src/card.tsx:9 color --format json
```

```json
[
  {
    "file": "src/button.ts",
    "line": 2,
    "property": "height",
    "entries": [
      {
        "value": "1.5rem",
        "conditions": [],
        "layer": "kirana.atoms",
        "class": "k6W_5QUl",
        "part": { "options": { "size": "sm" }, "compound": false },
        "step": 0,
        "reason": "merge (size: sm replaces base)"
      }
    ]
  }
]
```

Nothing has to be parsed out of a line of text:

- each condition comes with its kind: a pseudo-class, an attribute, a media,
  container or supports query, or a relation;
- a pseudo-element or `select` target is under `target`;
- `step` is the ladder step that ranks an entry above the next one, or 0 where a
  recipe's merge decides.

## Exit codes

| Code | Meaning                                                            |
| ---- | ------------------------------------------------------------------ |
| 0    | No errors                                                          |
| 1    | At least one error diagnostic, or a file could not be written      |
| 1    | `doctor`: something failed; `init`: you said no                    |
| 1    | `check --max-warnings n`: more than `n` warnings                   |
| 2    | Bad configuration, one that fails to load, or a malformed argument |
| 2    | A path that does not exist, or an option without its value         |

`kirana-style ui` exits with its package's code, or 1 when the project does not
have that package.

## `kirana-style migrate`

Rewrite another styling system's sources into Kirana, and report what it will
not decide for you.

```bash
kirana-style migrate tailwind src                    # print the diff and the report
kirana-style migrate tailwind src --write            # apply it
kirana-style migrate tailwind src --report todo.txt  # also save the report
kirana-style migrate stylex src --write
kirana-style migrate styled-components src --write   # also named `emotion`
kirana-style migrate css-modules src --write
```

Nothing is written without `--write`. The diff is a unified diff, each change
with three lines of context, so an import added at the top leaves the rest of the
file unchanged in it. A renamed file's diff goes from the old name to the new.

The report is printed either way: each line is a file position and something a
person has to do, and the utility it is about is also left in a comment beside
the style it belongs to. Files are named from the project's root, in the diff,
the report and the `--report` file, as diagnostics are.

```console
$ kirana-style migrate stylex src
--- src/card.tsx
+++ src/card.tsx
@@ -1,9 +1,9 @@
-import * as stylex from "@stylexjs/stylex"
+import { css } from "@kirana-style/core"

-const styles = stylex.create({
-  root: { color: "red" },
-})
+const styles = {
+  root: css({ color: "red" }),
+}

 export function Card() {
-  return <div {...stylex.props(styles.root)} />
+  return <div sx={[styles.root]} />
 }
1 file(s), 1 to rewrite, 0 report item(s)
```

A run with report items left still exits with 0: the report is work for a
person, not a failure.

`migrate tailwind` needs a [utility grammar](https://kirana.style/docs/styling/utilities.md) (the preset
and your theme's scales), and reads `@custom-variant` and `@utility` from any CSS
file among its paths. See
[migrating from Tailwind](https://kirana.style/docs/migration/from-tailwind.md#the-codemod).

In those CSS files it reports each `@apply` and `theme()`, which have no Kirana
counterpart.

`migrate styled-components` reads every file that imports styled-components or
Emotion, and renames a `.ts` file that gains a component to `.tsx`. See
[migrating from styled-components](https://kirana.style/docs/migration/from-styled-components.md#the-codemod).

`migrate css-modules` converts every `*.module.css` among its paths into a module
of handles beside it, then rewrites the scripts that import one. Pass both
together. See [migrating from CSS Modules](https://kirana.style/docs/migration/from-css-modules.md#the-codemod).

## The same answers from code

`trace`, `export` and the Tailwind lowering are calls on the compiler's `Driver`
too, from `@kirana-style/compiler`, for a tool that asks many times and should
compile once:

```ts
import { Driver } from "@kirana-style/compiler"

const driver = await Driver.create({ root: process.cwd() })

const answers = driver.trace([
  { file: "src/button.ts", line: 2, property: "height" },
  { file: "src/card.tsx", line: 9, property: "color" },
])
const system = driver.export(["src"], { definitions: true })
const lowered = driver.lowerTailwind(
  "h-7 gap-1 px-2.5 text-xs",
  "src/report.tsx"
)
```

`trace` returns what `--format json` prints, and `export` what the command prints.
The Tailwind call lowers one class string the way `migrate tailwind` lowers a class
attribute in that file, and throws without a utility grammar. It returns:

- `style`, the `css()` call;
- `module`, a file holding it with the imports, relations and per-mode tokens it
  needs;
- `anchors`, the relations the element anchors;
- `left`, each utility it left out, with the reason.

## `kirana-style lsp`

Start the language server on stdin and stdout. Editors run it for you (see
[editor support](https://kirana.style/docs/tooling/editor.md)), but any LSP client can:

```bash
kirana-style lsp
```

It loads `kirana.config.*` like every other command, indexes the project, and then
answers hover, colour, completion, inlay-hint, code-lens, definition, reference
and code-action requests from the same compiler session the build uses.

## `kirana-style ui`

The component registry's commands. They live in their own package,
`@kirana-style/registry`, so the compiler every project installs carries no
registry client: `kirana-style ui …` runs the project's copy of that package with
the arguments after `ui`.

```bash
npm install --save-dev @kirana-style/registry
```

Without it, the command says so and exits 1:

```console
$ kirana-style ui add button
kirana-style ui needs @kirana-style/registry, which this project does not have: add it as a development dependency, or start a new project with npx @kirana-style/registry init --template <example> <directory>
```

Where no project exists yet, run the package itself: `npx @kirana-style/registry`
takes the same commands as `kirana-style ui`.

| Command                                 | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kirana-style ui init`                  | Set a project up for a registry: Kirana where it is missing, the `ui` settings, the aliases in `tsconfig.json` (and Vite's `resolve.tsconfigPaths`) when there are none, inside what it compiles (Nuxt's and SvelteKit's starter `tsconfig.json` and the script that generates theirs, run once installed), and the registry's design system installed and wired in. `--framework`, `--base` (else the registry index's `defaultBase` for the framework, written to `ui.base`), `--registry @acme=<template>`, `--design <item>`, `--template <name> [directory]` to start from one of Kirana's examples, a registry's template (`@acme/vite-react--turbo`) or a template's archive by URL, `--with <option,…>` to add the files of the template's options it names (`--with ci`), `--preset <code>` to start with a design, its fonts and its icon library installed (a `--framework` or `--base` naming another than the code carries stops it, as does a template of another framework than the preset or `--framework` gives, or a framework other than the one the project's packages name, before anything is written), `--all-designs` to keep every design installed (`ui.allDesigns`), `--pointer` (`data-pointer` on `<html>`, the pointer cursor on buttons) and `--rtl` (`dir="rtl"` on `<html>`, and the registry's `direction` item installed, its provider put around the app where the document is one a framework hydrates or a page whose script mounts a React app, else named in a step by hand), `--workspace <package>` (from the workspace's root, `packages/ui`) to install into a package of the workspace, named in the app's `ui.workspace`, `--dry-run`, `--overwrite`, `--allow-newer` (writes items built for a later Kirana than the project's, which stop it otherwise), `--no-check` (skips the `kirana-style check` it runs on what it wrote), `--no-format` (skips the project's formatter it runs on what it wrote). In a project set up already, `--base <base>` switches its base, every installed item placed again for it. Kirana's packages, the registry among them, are installed at the release's version, written exactly. |
| `kirana-style ui add <item…>`           | Install items and every item they need, each with the markup of `ui.base` (else its only base, else its registry index's `defaultBase` for your framework): each file under your alias for its type, its imports pointed at your aliases, the npm packages added with your package manager (Kirana's own at your project's release), each item recorded in `kirana-style.lock.json`; in an app whose `ui.workspace` names a package, all of it in that package but a font's import and its package, which go into the app. `--dry-run` writes nothing. An item only needed, installed as its registry has it, is left as it is. A file you changed stops it: `--overwrite` replaces it, `--keep` keeps it and writes the rest; a file your formatter only reformatted is kept either way. An item [built for a later Kirana](https://kirana.style/docs/tooling/components.md#components-for-a-newer-kirana) than your project's stops it before it writes, with the command that updates Kirana; `--allow-newer` writes it all the same. It formats what it wrote with the project's formatter (`--no-format` skips that), then checks it with `kirana-style check`: errors and warnings in full, and infos in your own files (not in those it wrote) counted with the command that shows them (`--no-check` skips that).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `kirana-style ui outdated [item…]`      | List your installed items whose registry has a new version or changed files, from `kirana-style.lock.json`. Exit 1 when one does. An item whose new version changes nothing in your project is counted, not listed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kirana-style ui diff [item…]`          | For each installed file the registry or you changed since it was installed, the lines between your file and what installing it now would write.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `kirana-style ui update [item…]`        | Write what the registry changed since an item was installed and keep what you changed; a file both changed stops it until you look (`ui diff`) or pass `--overwrite`. Items an update newly needs are installed with it. One built for a later Kirana stops it, as `add`, unless `--allow-newer`. `--dry-run`; `--no-check` skips the `kirana-style check` it runs on what it wrote, `--no-format` the project's formatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `kirana-style ui remove <item…>`        | Delete the files of an item you left as installed and drop it from the lockfile, unless another installed item needs it. `--dry-run`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `kirana-style ui preset <code>`         | Change your project's design: the code read with the design system's own layouts, `ui.design` and `<html>`'s attributes set, and every installed component placed again for it, its style modules the registry's flattening for the new design, the icon library it names installed and the last one's package named where no file imports it. A code for another framework than the project's (`ui.framework`, else its packages') stops it with exit 2. A file you changed stops it until you pass `--overwrite`, and an item built for a later Kirana until you pass `--allow-newer`. `--pointer` and `--rtl` set `init`'s attributes on `<html>`, `--rtl` with the direction provider as `init` gives it, `--no-pointer` and `--no-rtl` take them off. `--dry-run`; `--no-check` skips the `kirana-style check` it runs on what it wrote, `--no-format` the project's formatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `kirana-style ui view <item…>`          | Show what an item is: its version, type and description, the Kirana versions it was checked with, its dependencies, its style modules, each framework's bases with their files, and the files every framework installs. `--json` prints the items as read.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `kirana-style ui search [query]`        | List the items of your registries' indexes whose name, title or description holds every word of the query; without one, every item. `--registry <namespace>` searches only that registry (repeatable), `--json` prints the results.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kirana-style ui validate <document…>`  | Check registry items, indexes and lockfiles: each against its schema, every file's hash against its content, and an item's icon placeholders the installer cannot draw. A document is a file, a URL, or an item of your registries. `--installed` (or `--item`, `--on`) also compiles the valid items as `ui add` installs them, as `build --installed` does, from the folder it runs in. Exit 1 on a problem or an error as installed, 2 without a document, for an unknown option or with unusable settings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `kirana-style ui build [registry.json]` | Build a registry from its source: each item's files read, imports between the registry's files written as an installed project names them, packages and the items each needs found (at a base's own `bases/<framework>-<base>/package.json` range first), hashed and checked (an icon placeholder the installer cannot draw is reported by file and line), into `--out <dir>` (`public/r`). `--share` writes what several bases share once, for projects on a release that reads it. `--installed` also compiles each item as `ui add` installs it, on each framework and base it lists and each design its flattened builds give, with the items it needs and your design system, and an error there is a problem: `--item <name>` and `--on <framework>[/<base>]` limit it, `--as-written` checks the files as written alone, `--namespace <@ns>` is the namespace your items name each other by. Nothing is written on a problem; exit 1. See [building a registry](https://kirana.style/docs/tooling/registries.md#building-it) and [as installed](https://kirana.style/docs/tooling/registries.md#as-installed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `kirana-style ui mcp`                   | A Model Context Protocol server over stdio, for AI assistants: your registries, searching and viewing items, their files and the `add` command. See [registries for AI assistants](https://kirana.style/docs/tooling/mcp.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

A registry is static JSON: one document per item at a URL template holding
`{name}`, and an index, the item named `index`. An item carries its style modules
as written, one source for every framework, and its markup per framework and
base, and every file carries a SHA-256 hash of its content. What a project
installed is recorded in `kirana-style.lock.json`.

The schemas are exported by `@kirana-style/registry/schema`, and served at their
ids for editors and other tools; a document names its schema with `$schema`:

- [an item](https://kirana.style/schema/registry-item.json)
- [an index](https://kirana.style/schema/registry-index.json)
- [the lockfile](https://kirana.style/schema/lockfile.json)
- [a registry's templates](https://kirana.style/schema/registry-templates.json)
- [the `ui` settings](https://kirana.style/schema/settings.json)

```console
$ kirana-style ui validate public/r/card.json
public/r/card.json: /name must match ^[a-z0-9]+(-[a-z0-9]+)*$
public/r/card.json: /frameworks/react/base/files/0/hash does not match the content, whose hash is sha256-…
```

Your registries are named in `kirana.config.*` under [`ui`](https://kirana.style/docs/reference/config.md#ui),
which the compiler accepts and never reads. An item of one is named with its
namespace, and a name alone is Kirana UI's:

```console
$ kirana-style ui validate @acme/card @acme/index
@acme/card: a valid item
@acme/index: a valid index
$ kirana-style ui validate @acme/private
@acme/private: @acme: its header Authorization reads ${ACME_TOKEN}, which is not set
```

Each document is fetched afresh, over `https:` (or `http:` from your own
machine), or read from disk for a path; a request gives up after 30 seconds.

`init` starts a project. In a fresh Vite app:

```console
$ kirana-style ui init --base base
kirana: config: create kirana.config.ts
kirana: adapter: add @kirana-style/vite to vite.config.ts
kirana: stylesheet: import the stylesheet in src/main.tsx
kirana: types: create src/kirana.d.ts
@kirana/kirana 0.0.0
  + src/lib/kirana/axes.ts
  …
setup: tsconfig.app.json: paths "@/*": ["./src/*"]
setup: vite.config.ts: resolve: { tsconfigPaths: true }
setup: kirana.config.ts: ui {"framework":"react","base":"base"}
setup: kirana.config.ts: spreads installConfig (./src/lib/kirana/kirana.ts)
setup: src/main.tsx: imports @/components/ui/reset.css
setup: src/main.tsx: sets <html>'s classes from htmlStyles
packages: npm install @kirana-style/core@0.4.13 …
kirana-style.lock.json: 1 item(s) recorded
```

The design system says what a project needs from it, and `init` puts each part
where Kirana's own setup put Kirana:

- its configuration, spread into `kirana.config.ts`;
- its scales, when it names them, as the ones
  [Tailwind's utilities](https://kirana.style/docs/styling/utilities.md) read, with the scales preset;
- its stylesheets, imported after Kirana's, or listed after it in
  `angular.json`'s `styles` on the Angular CLI;
- its styles for `<html>`, as `sx` on the `<html>` element where a layout renders
  one (Next.js, TanStack Start), or set from the entry in an app whose
  `index.html` is static;
- on the Angular CLI, whose builders compile no entry, its styles for `<html>`
  from `src/document.ts`, a module the entry imports before the app's own.

What it cannot change safely, it prints as a step to do by hand. A template's own
styles of `:root` and `body` (Vite's `src/index.css`) still apply over the design
system's: remove them, as you would for shadcn/ui.

`add` installs an item after the items it needs, and stops before writing
anything when a file you already have would change:

```console
$ kirana-style ui add button
@kirana/kirana 0.0.0
  + src/lib/kirana/axes.ts
  …
@kirana/sx 0.0.0 · react/base
  + src/lib/kirana/sx.ts
@kirana/button 0.0.0 · react/base
  + src/components/ui/button.styles.ts
  + src/components/ui/button.tsx
packages: npm install @base-ui/react@^1.9.0
kirana-style.lock.json: 3 item(s) recorded
```

Each line says what happens to a file: `+` it is new, `=` you have it as it is,
`~` yours differs only in formatting and is kept, `!` your code differs. The
lockfile keeps the registry's hash per file, what was written's and its code's
with the formatting set aside, which is how later commands tell a registry's
change from yours, and a reformatted file from a changed one.

A component names each icon once for every library, and you get your library's
own component in its place, from its package (`ui.iconLibrary`, Lucide by
default), or an inline SVG drawn from the library's data where it has no package
for your framework ([which](https://kirana.style/docs/tooling/components.md#adding-components)).

`view` shows an item without its files' content, before you install it:

```console
$ kirana-style ui view @acme/button
@acme/button 1.2.0 · component
Button: Displays a button.
from https://acme.dev/r/button.json

  kirana      ^0.4.13
  registry    @acme/spinner, separator
  packages    @kirana-style/core ^0.4.13
  axes        style, radius
  styles      ui/button.styles.ts
  react/base  ui/button.tsx · @base-ui/react ^1.0.0
  react/aria  ui/button.tsx
  vue/ark     ui/button/Button.vue, ui/button/index.ts
  files       lib/utils.ts, app/globals.css
```

`search` reads every registry's index, each entry with the bases of each framework
it supports:

```console
$ kirana-style ui search --registry @acme
@acme/button    1.2.0   component  Button  react base, aria · vue ark
@acme/note      0.1.0   lib
@acme/login-01  0.10.0  block      Login   react base
$ kirana-style ui search login form
@acme/login-01  0.10.0  block  Login  react base
```

A document that cannot be read is named with what failed, after what could be
shown, and the command exits 1. With `--json`, each prints one object:

| Command  | Prints                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------- |
| `view`   | `{ items, failures }`: each item as read                                                          |
| `search` | `{ results, failures }`: each index entry with its `reference` (`@acme/login-01`) and `namespace` |

Each failure is `{ document, message }`.
