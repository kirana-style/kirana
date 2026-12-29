---
title: Installing components
description: Set a project up for a component registry, add components, and keep them up to date with kirana-style ui.
section: tooling
order: 6
keywords:
  [
    components,
    registry,
    install,
    add,
    init,
    update,
    lockfile,
    shadcn,
    coverage,
    lint,
    exclude,
  ]
---

# Installing components

`kirana-style ui` copies components from a registry into your project, as
shadcn/ui's CLI does: the files become yours. It installs one source for every
framework, rewrites its imports to your aliases, adds the packages it needs, and
records what it wrote so it can update it later without losing your edits.

The commands live in their own package:

```bash
npm install --save-dev @kirana-style/registry
```

In a folder with nothing installed yet, the package runs on its own, as
`npx @kirana-style/registry <command>`, the same commands under another name.

## Setting a project up

```bash
npx kirana-style ui init
```

`init` works on a new app or one you already have:

- it sets Kirana up where the project lacks it, as `kirana-style init` does;
- it maps the `@/*` alias in `tsconfig.json` when the project has none, inside
  what that tsconfig compiles, and tells Vite to read it;
- it installs the registry's design system and wires it in: its configuration in
  `kirana.config.ts`, its reset beside Kirana's stylesheet, its styles on
  `<html>`.

Where the alias points, and what `init` writes for it, follows the framework:

| Project                          | `@/*` points to | `init` writes                                                                                                           |
| -------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Vite, TanStack Start, SolidStart | `src/`          | `paths` in the tsconfig, `resolve.tsconfigPaths` in Vite's configuration                                                |
| React Router                     | `app/`          | the same: its tsconfig compiles `app`, not the project's root                                                           |
| Astro                            | `src/`          | `paths` in the tsconfig, which Astro resolves itself                                                                    |
| Laravel with Inertia             | `resources/js/` | nothing: its starter's tsconfig maps `@/*` there, as `laravel-vite-plugin` does                                         |
| JavaScript Next.js               | the root        | the `tsconfig.json` Next.js would write, and TypeScript, since the components are TypeScript                            |
| Nuxt                             | `app/`          | Nuxt's own alias: the `tsconfig.json` Nuxt's starter has, and its `postinstall`, `nuxt prepare`, which writes the rest  |
| SvelteKit                        | `src/`          | the `tsconfig.json` SvelteKit's starter has, with `paths` and its `.svelte` files, and its `prepare`, `svelte-kit sync` |

Around the alias, `init` also:

- adds to the tsconfig's `include` the folders it leaves out, and Vue or Svelte
  files where its patterns take scripts only: Vite resolves no alias in a file
  its tsconfig does not compile;
- runs Nuxt's or SvelteKit's script once the packages are in, since each writes
  the tsconfig the project's extends on its first run; every later `ui` command
  that installs packages runs it again, since an install can remove what it
  wrote;
- lists the reset beside Kirana's stylesheet in the `css` of `nuxt.config.ts`,
  where Nuxt has it, and imports it in the `<script>` of SvelteKit's
  `src/routes/+layout.svelte`, where SvelteKit imports Kirana's stylesheet; a
  font a design names goes in the same place;
- in an Inertia app, sets the design system's classes on `<html>` only where
  there is a document, since the same entry runs on the server, and keeps the
  classes your view wrote there;
- on the Angular CLI, lists the reset and the fonts in the `styles` of
  `angular.json`, after `.kirana/kirana.css`: Angular bundles a stylesheet a
  script imports as code, without loading its fonts.

In an app whose pages are server templates (Blade, Twig, ERB), `init` stops before
it writes anything: the components are React, Vue or Svelte code, so the pages
need Inertia first. [Server templates](/docs/frameworks/server-templates) use
Kirana itself.

To start from nothing, take one of Kirana's examples, as the release you run has
it:

```bash
npx @kirana-style/registry init --template vite-react my-app
```

The project it makes runs `kirana-style ui` by itself: `init` adds
`@kirana-style/registry` beside Kirana's other packages, each at the release you
ran, written as that exact version.

A registry can offer its own templates, an app with its tooling or a workspace
around it, by name or by an archive's URL:

```bash
npx @kirana-style/registry init --template @acme/vite-react--turbo my-app --registry @acme=https://acme.dev/r/{name}.json
npx @kirana-style/registry init --template https://acme.dev/r/templates/shop.tgz
```

To set up a repository you already created and cloned, name its folder as `.`.
A folder that holds only the clone's git data and what an editor or a coding
agent keeps there takes the template; anything else stops it, named, so none of
your files is replaced.

```bash
npx @kirana-style/registry init --template vite-react .
```

`init` unpacks the template, installs it with the package manager you ran it
with, written as the root's `packageManager` where the template asks, and goes on
in the app the template names (`apps/web` in a workspace) as in any project.
`--dry-run` cannot start from a template. How a registry lists them is in
[publishing a registry](/docs/tooling/registries#templates).

Under Deno, run it as `deno run -A npm:@kirana-style/registry init --template …`
and the template installs with `deno install`.

When the install fails, the template stays in its folder and `init` prints one
command line that goes on from there:

- the install again, after `pnpm approve-builds` where pnpm stopped at build
  scripts nobody approved;
- then `init` in the app, with the flags you gave.

Start with a design by its preset code, which a design system's site gives you:

```bash
npx kirana-style ui init --preset k2bS6
```

The fonts and the icon library it names are installed with it, so an icon of
your own can come from the same library before any component draws one.

Name the framework or the base when the project depends on more than one, or a
component has several:

```bash
npx kirana-style ui init --framework react --base aria
```

Without `--base`, `init` writes the registry's default base for your framework
to `ui.base` when its index names one, and says so. Your project keeps that base
when the registry changes its default later.

A registry can say that a base runs on one major of its framework only, as
Solid on ui-sdk or on Kirana Primitives needs Solid 2. Then `init` refuses, before it writes anything:

- a template on another runtime than the base you get from `--preset`, `--base`
  or the registry's default, and names the registry's template that fits:

  ```console
  $ npx @kirana-style/registry init --template @acme/vite-solid --base uisdk --registry @acme=https://acme.dev/r/{name}.json
  @acme/vite-solid is on solid1, and @acme's solid/uisdk base needs solid2: nothing written; start from @acme/vite-solid2, on solid2
  ```

- a project of yours on another runtime, naming the bases that fit it.

A Solid project is on Solid 2 when it lists `@solidjs/web` or a `solid-js` from 2
on. How a registry says it is in
[publishing a registry](/docs/tooling/registries#bases-on-another-runtime).

Turn on the pointer cursor on buttons, or right to left, with the flags
shadcn/ui's `init` takes:

```bash
npx kirana-style ui init --pointer --rtl
```

| Flag        | Writes on `<html>` | What follows from it                                                    |
| ----------- | ------------------ | ----------------------------------------------------------------------- |
| `--pointer` | `data-pointer`     | the design system's reset gives every enabled button the pointer cursor |
| `--rtl`     | `dir="rtl"`        | every logical property in the components turns round                    |

The styles read `dir`. A component library reads the direction from a provider
instead, as Base UI, React Aria and Kirana Primitives do, so right to left it
needs one as well. Where the registry has a `direction` item for your framework
and base, `init` installs it with the design system, and puts its provider
around the app where it can be sure the edit is right:

```tsx
<body>
  <DirectionProvider direction="rtl">
    {children}
    <Scripts />
  </DirectionProvider>
</body>
```

| Your project                                                     | `init` does                                    |
| ---------------------------------------------------------------- | ---------------------------------------------- |
| Next.js, TanStack Start, React Router or Remix, written in JSX   | wraps what `<body>` holds, adds the import     |
| a page whose one script mounts a React app (Vite's template)     | wraps what the script renders, adds the import |
| any other page a script fills, a Vue, Svelte or Astro document   | prints the step, naming the file               |
| a document only the server renders (SolidStart's server entry)   | prints the step, naming the file               |
| a provider that takes a locale, or one whose module does not say | prints the step, naming the file               |

The first row is the frameworks that hydrate the document they render, so a
provider around what `<body>` holds is around the app in the browser too. The
document also needs a single body that holds `{children}` or an `<Outlet />`,
and the provider's own module must show that it takes `direction`.

The second row is a page that loads one module script, where that script
renders one element with React's `createRoot`. The provider goes inside
`<StrictMode>`, or around the element where there is none. A script that
hydrates what a server rendered is left alone: the server's render would have
no provider.

Anything else is a step by hand that names the installed file and the element
to write, never a guess. A provider that takes a locale stays one, as the Vue,
Svelte and Solid ones do: which locale is yours to say.

A provider already around the app is left as it is. `--no-rtl` takes `dir` off
and sets a provider `init` wrote to `direction="ltr"`; it stays in place.

Both attributes go in the project's root document, found in this order:

| Where `<html>` is                       | Templates                                                | `init` does         |
| --------------------------------------- | -------------------------------------------------------- | ------------------- |
| the one layout that renders it          | Next.js, React Router, TanStack Start, SolidStart, Astro | sets the attributes |
| the one component that renders `<Html>` | Nuxt, `app.vue` given a `<Html />` where none has one    | sets the attributes |
| `index.html`                            | Vite, Parcel, Bun, Ember, Analog                         | sets the attributes |
| `src/index.html`                        | Angular CLI                                              | sets the attributes |
| `src/app.html`                          | SvelteKit                                                | sets the attributes |
| `resources/views/app.blade.php`         | Laravel with Inertia                                     | sets the attributes |
| elsewhere, or in two layouts            | Rails with Inertia                                       | prints them to set  |

The design system's styles for `<html>` go:

- on the same element as `sx`, or as `:sx` on Nuxt's `<Html>`, imported in the
  component's script;
- on SolidStart, whose `<html>` is in `src/entry-server.tsx`, which only the
  server build compiles, the same; and `src/app.tsx` imports the module they come
  from, so the client's stylesheet, written before the server build, holds them;
- on Vite, from the entry, before the app renders, since a static page cannot
  take `sx`;
- on SvelteKit, whose `src/app.html` is static, from the server hook `init`
  writes, `src/hooks.server.ts`, which adds the classes to every page it renders.
  A project with a hook of its own keeps it: its own handle runs after the one
  added, and only a handle exported another way is left as a step by hand
  ([SvelteKit](/docs/frameworks/sveltekit));
- on the Angular CLI, from `src/document.ts`, a module the entry imports: the
  builders compile every module but the entry, and `src/index.html` is static.

Where a script gives `<html>` its classes (Vite, the Angular CLI, Laravel with
Inertia), the page has no colour scheme until the script has run, and in a dev
server the stylesheets wait for it too. So `init` also puts a colour scheme tag
in the static page, after its charset:

```html
<meta name="color-scheme" content="light dark" />
```

A reader on a dark system gets a dark first frame, not a white one. It is the
design system's own scheme until the page picks one; once the classes arrive,
their colour scheme wins over the tag. A page with such a tag already keeps its
own.

Neither is kept in the `ui` settings: the components need no rewriting for
them, so `<html>` is the one place that says what the project has. On a project
already set up, `preset` takes the same flags, and their `--no-` forms take one
off:

```bash
npx kirana-style ui preset k2bS6 --pointer
```

## Adding components

```bash
npx kirana-style ui add button dialog
```

Each component comes with the components it needs, in order. Its files land under
your alias for their type, `@/components/ui` for components by default, and its
icons are drawn with your icon library. The packages it needs are installed with
your package manager, Kirana's own (`@kirana-style/states`) at the release your
project is on, and Kirana checks what was written before your next build.

<!-- consistency: subset -->

It installs on React, Vue, Svelte, Solid and Angular, each component's markup for
your framework and base: `ui.base`, else the component's only base, else the
registry's default for your framework. An icon is your library's own component
where the library has a package for your framework:

<!-- consistency: subset -->

| Icon library | React, Vue | Svelte  | Solid   | Solid 2 | Angular |
| ------------ | ---------- | ------- | ------- | ------- | ------- |
| Lucide       | package    | package | package | package | package |
| Tabler       | package    | package | package | inline  | inline  |
| Hugeicons    | package    | package | inline  | inline  | inline  |
| Phosphor     | package    | package | inline  | inline  | inline  |
| Remix Icon   | package    | inline  | inline  | inline  | inline  |

A Hugeicons icon is imported from its own file
(`import Search02Icon from "@hugeicons/core-free-icons/Search02Icon"`), so a
bundler puts it in the chunk of the page that draws it. Imported by name from
the package's root, every icon an app draws loads with its first page since
Hugeicons 4.5.1.

A project that lists `@solidjs/web` is on Solid 2: Lucide comes from
`@lucide/solid`, its package for Solid 2, and Tabler, whose Solid package needs
Solid 1, is drawn inline. A base its registry says needs the other Solid is
refused before anything is written, with the bases that fit:

```console
$ npx kirana-style ui add @acme/dialog
@acme/dialog: @acme's solid/uisdk base needs solid2, and the project is on solid1: set ui.base to a base on solid1 (ark)
```

Elsewhere it is written into the file as an inline `<svg>`, read at install from
the library's own published data at the version your Kirana release names, and
the file keeps the library's licence notice in a comment. The icons are read
eight at a time, and one that fails to arrive is tried up to three times before
the install stops and names its address. An Angular component
gets the `<svg>` in its template in place of the placeholder directive, which is
dropped from its imports.

- An inline `<svg>` is decorative, as a library's own icon component is: it is
  hidden from screen readers unless the placeholder gives it a name or a role.
- A package's icon is imported under the name the package exports. Vue's
  Phosphor package names `CaretDownIcon` `PhCaretDown`; Svelte's has an icon
  Phosphor renamed only under its new name.

On Angular, Lucide's icon is `@lucide/angular`'s component on the same
element, `<svg lucideSearch>`, which joins the component's imports in place of
the placeholder directive; an icon that package does not have yet is drawn
inline. Tabler's and Hugeicons' Angular packages draw an element of their own in
its place, which a parent's styles for its icons no longer reach, so those two
are drawn inline. A part that is itself the icon, such as a spinner on the
caller's `<svg>`, is drawn inline in every library: it becomes a component whose
template is the icon.

`add` never changes a file you changed unless you pass `--overwrite`. A
component's file you left as it was installed is not yours to keep: adding the
component again writes the registry's over it, marked `+` and said to be updated.
`--dry-run` shows what it would do.

### Your own changes

The installed files are yours to edit, and a theme you changed does not stop the
next component. An item that only the named ones need is left as it is while
the registry has nothing new for it: the lockfile records it from the same
registry at the registry's version, for the framework, base and design your
project gets now. Its files are not compared, and one line names it:

```console
$ npx kirana-style ui add @acme/card
installed as the registry has them, left as they are: @acme/kit, @acme/sx
@acme/card 1.0.0 · react/base
  + src/components/ui/card.styles.ts
  + src/components/ui/card.tsx
format: npx prettier --write --ignore-unknown on 2 file(s)
kirana-style.lock.json: 1 item(s) recorded
```

Name an item to have it placed again, whatever the lockfile says.

A file you changed can still be in the way: its item has a new version in the
registry, or the file was yours before the item. `add` then marks it `!` and
writes nothing. There are two ways on. `--overwrite` replaces your file with the
registry's. `--keep` keeps yours and writes everything else:

```console
$ npx kirana-style ui add @acme/dialog --keep
installed as the registry has them, left as they are: @acme/sx
installed, not as the registry has them now, updated: @acme/kit
@acme/kit 1.0.0 → 1.1.0
  ~ src/lib/kit/axes.ts: yours, kept
  = app/globals.css
@acme/dialog 1.0.0 · react/base
  + src/components/ui/dialog.styles.ts
  + src/components/ui/dialog.tsx
1 file(s) the project changed (~) are kept: kirana-style ui diff shows them against the registry's
format: npx prettier --write --ignore-unknown on 2 file(s)
kirana-style.lock.json: 2 item(s) recorded
```

The lockfile records a kept file as the registry's file with your change on it.
So `ui diff` shows your lines against the registry's, `ui update` keeps the file
and stops only when the registry changes it too, and `ui remove` leaves it. The
two flags answer the same question, so passing both is refused.

### Installed items an add updates

An item says which others it needs, not which version of them it was written on.
So where the registry has a newer version of an installed item the new one needs,
`add` updates it too. It names those items first, and shows the version you have
and the one you get on each one's own line:

```console
$ npx kirana-style ui add @acme/card --dry-run
installed as the registry has them, left as they are: @acme/sx
installed, not as the registry has them now, updated: @acme/kit
@acme/kit 1.0.0 → 1.1.0
  + src/lib/kit/axes.ts: updated
  = app/globals.css
@acme/card 1.0.0 · react/base
  + src/components/ui/card.styles.ts
  + src/components/ui/card.tsx
to update what is installed first, on its own: kirana-style ui update @acme/kit
dry run: nothing written
```

A file it writes over says `updated`; one it adds says nothing. To look at the
update apart from the new component, run the command `--dry-run` gives, commit
it, then add the component.

An installed item is also placed again, under the same version, when your project
now gets it for another framework, base or design, or from another registry.

### Components for a newer Kirana

A registry moves to new releases of Kirana before your project does. A component
says which release it is built for, and where that is later than yours, `add`
writes nothing:

```console
$ npx kirana-style ui add @acme/card
installed, not as the registry has them now, updated: @acme/kit
@acme/kit 1.0.0 → 1.1.0
  + src/lib/kit/axes.ts: updated
@acme/card 1.0.0 · react/base
  + src/components/ui/card.tsx
built for Kirana 0.5.0 or later, and this project has 0.4.13: @acme/kit, @acme/card
nothing written; --allow-newer writes them all the same
to update Kirana first: npm install --save-exact -D kirana-style@0.5.0 @kirana-style/registry@0.5.0 @kirana-style/vite@0.5.0
```

The last line is ready to run, with your package manager. It moves every Kirana
package your project lists, since they are released together. In a workspace it
goes through each `package.json` that lists one, your other apps' included, since
they may compile the same components. Read the
[release notes](/changelog), run it, then add the component.

`--allow-newer` writes the files as they are. Parts of them may not compile until
you update, the installed components they share a module with included, and the
check that follows says which. `update`, `preset` and `init` stop the same way and
take the same option.

### Your formatter's changes

Once Prettier, Biome, Oxfmt or `vp fmt` has reformatted an installed file, it is
no longer byte for byte what was installed, but its code is. Kirana compares the
code with the formatting set aside: quotes, semicolons, trailing commas,
indentation and line breaks, the parentheses a formatter adds or drops, comments,
JSX text as React reads it, the order of imports and of export lists, and
Svelte's shorthand (`bind:value` for `bind:value={value}`). A file that differs
only there is marked `~`, kept as you have it, and recorded as installed:

```console
$ npx kirana-style ui add @acme/card
@acme/button 1.2.0 · react/base
  ~ src/components/ui/button.tsx
@acme/card 1.0.0 · react/base
  + src/components/ui/card.tsx
1 file(s) differ only in formatting (~): kept as the project has them
format: npx prettier --write --ignore-unknown on 1 file(s)
kirana-style.lock.json: 2 item(s) recorded
```

Every command that writes components also formats what it wrote, once the
packages are in, so the project passes its own format check and the files still
read as installed. A preset's settings and document are formatted too:

- with the formatter your project lists (Vite+, Biome, Oxfmt or Prettier), on
  those files alone;
- else with your `format` script;
- looked for in the project, then in the app it installs from, then at your
  workspace's root, where a monorepo usually lists it, and run from there;
- a formatter you list but have not installed is named for you to run instead,
  and when none of them lists one, it says so;
- `--no-format` skips the step.

A file whose code you changed is marked `!` and stops the command, as before:
`--overwrite` replaces it and `--keep` keeps it, and the ones you only
reformatted stay either way. Scripts,
JSON, CSS, SCSS and Less, and the markup of Vue, Svelte, Astro and Angular
components (with an Angular component's inline `template`) are compared this way;
any other kind of file is compared byte for byte.

Each command that writes components ends by checking the scripts it wrote with
Kirana. Errors and warnings are printed in full. Infos are notes for whoever
wrote a file, so those in the files the command just wrote stay with the
registry, which checked them before publishing. An info in one of your own files
comes as one line with the command that prints it, from the project's root:

```console
1 info(s) not shown; kirana-style check src/lib/brand.ts shows them
1 diagnostic(s), 0 error(s)
```

A relation is anchored in one file and read in another, and a command may write
only one of the two: `update` rewrites the files the registry changed, and
`init --base` the files the new base changes. When the scripts it wrote report a
relation as never read or never anchored, the command runs
`kirana-style check` on your whole project and prints only what that check
reports too. A relation one of your files reads is not reported, and one nothing
reads still is:

```console
check: kirana-style check on 1 file(s)
check: a relation may be anchored or read in a file not written: kirana-style check on the project
0 diagnostic(s), 0 error(s)
```

Only the relations the written scripts report are looked at again: a read in one
of your files whose anchor an update removed is reported by `kirana-style check`
on your project, not by the command.

`--no-check` skips the check, for a project whose configuration cannot load until
its packages are installed; `--no-format` skips the formatter.

A font (`ui add font-lora`) is a package and the stylesheet that loads it, which
`add` imports after Kirana's stylesheet: in Next.js, in the layout that imports
the CSS file holding `@kirana;`.

## In a monorepo

In a Turborepo or any other workspace, the components can live in a package that
every app imports, as shadcn/ui's monorepo template has them. Run `init` in the
app, with the package's folder from the workspace's root:

```bash
cd apps/web
npx kirana-style ui init --workspace packages/ui
```

The package needs a `package.json` with its name. Its aliases start with that
name, so the app imports `@workspace/ui/components/button`. `init` makes the
package a Kirana project and wires the app to it:

<!-- ::start:files -->

- apps/
  - web/: Kirana's own setup, and in the app's entry the reset and the `<html>` styles
    - kirana.config.ts: `ui.workspace`, and the design system's configuration
    - tsconfig.json: `"@workspace/ui/*": ["../../packages/ui/src/*"]`, read by Vite
- packages/
  - ui/
    - src/
      - components/: where `ui add` writes the components
    - kirana.config.ts: the `ui` settings, and the design system's configuration
    - kirana-style.lock.json: what is installed
    - tsconfig.json: `"@workspace/ui/*": ["./src/*"]`; a new one takes the app's JSX options

<!-- ::end:files -->

A tsconfig a framework generates is never edited: a Nuxt app gets the package as
an alias in its Nuxt configuration instead, which Nuxt writes into the tsconfigs
it generates and gives Vite ([Nuxt](/docs/frameworks/nuxt#in-a-workspace)).

```ts file="apps/web/kirana.config.ts"
import { defineConfig } from "@kirana-style/core/config"
import { installConfig } from "../../packages/ui/src/lib/kirana/kirana.ts"

export default defineConfig({
  ...installConfig,
  ui: { workspace: "../../packages/ui" },
})
```

Every later command run in the app reads `ui.workspace` and works on the package:

```bash
npx kirana-style ui add button
```

- the button lands in `packages/ui/src/components`, and its packages are
  installed in the package;
- the package's lockfile records it, and the package's configuration checks it;
- a font, and the attributes `preset` sets, still go into the app, which loads
  the stylesheets and renders `<html>`.

The app's `ui` holds `workspace` alone. The other settings are the package's, a
registry given as a path among them.

The app's build compiles the package's files with the app's configuration,
which is why both spread the design system's. Run from the workspace's root,
`kirana-style check apps/web/src packages/ui/src` reads each folder's own, as
the lint plugin does when `settings.kirana.root` is left unset.

## The lockfile

`kirana-style.lock.json` records each installed component: the registry it came
from, its version, the framework and base, and for each file its hashes. One is
of the registry's content, one of what was written, and one of its code with the
formatting set aside (`code`). Commit it.

The hashes are how the later commands tell the registry's change from yours, and
a file you only reformatted from one you changed:

```bash
npx kirana-style ui outdated
npx kirana-style ui diff button
```

In a workspace, run them in the app, or at the root: there they work on the one
project below that has items installed, and say which first (`in packages/ui`).
So do `ui update`, `ui remove` and `ui preset`.

The root needs `kirana-style` alone: `@kirana-style/registry` is taken from the
app that lists it.

A component is one document for every framework and base, with one version. So
its version also moves when only another framework's files changed. `outdated`
counts such components in one line and does not call them behind, and `update`
records their new version without writing a file.

## Coverage and lint

`ui add` writes two kinds of file. The components and their style modules go
under your alias for components. The design system goes under `lib/kirana/`:
tokens, scales, themes and the `sx` types. Both are yours to edit, and the
registry has tested and linted them already.

Leave both folders out of your coverage. Part of the design system never runs in
a test: the compiler reads it, from `kirana.config.ts` and from each style, and
writes class names and custom properties in its place. A threshold that counts
those files measures the registry's code, not yours.

```ts file="vitest.config.ts"
export default defineConfig({
  test: {
    coverage: {
      exclude: ["src/components/ui/**", "src/lib/kirana/**"],
    },
  },
})
```

Jest takes regular expressions, and its own default goes when you set the list:

```js file="jest.config.js"
module.exports = {
  coveragePathIgnorePatterns: [
    "/node_modules/",
    "<rootDir>/src/components/ui/",
    "<rootDir>/src/lib/kirana/",
  ],
}
```

For lint, leave the folders out too, or turn a rule off for them. Editing an
installed file to please a rule makes it your change: `ui update` then keeps
your side, and stops where the registry changed the same file.

```js file="eslint.config.js"
import { defineConfig, globalIgnores } from "eslint/config"

export default defineConfig([
  globalIgnores(["src/components/ui/**", "src/lib/kirana/**"]),
])
```

```json file=".oxlintrc.json"
{
  "ignorePatterns": ["src/components/ui/**", "src/lib/kirana/**"]
}
```

```json file="biome.json"
{
  "linter": {
    "includes": ["**", "!src/components/ui/**", "!src/lib/kirana/**"]
  }
}
```

The paths above are the defaults. Yours follow your aliases, and
`kirana-style.lock.json` lists every installed file under its component.
`kirana-style check` still reads all of them, since they compile with the rest.

## Changing the design

A design system says which axes it has (a style, a base colour, a radius …) and
how a preset code holds them. Give a code to `init`, or change it later:

```bash
npx kirana-style ui preset k2bS6
```

`preset` writes the design to `ui.design` and sets its attributes on `<html>`,
where your design system's styles are. Then it places every installed component
again: a registry that flattened its style modules for the new design gives you
that build, with only the new style's values in it. So do its colours, fonts and
radius, where the registry built them for each value. A file you changed stops it
until you look, or pass `--overwrite`.

A code with another icon library redraws the components' icons and installs its
package. `preset` names the last library's package as unused where no file of
yours imports it, for you to remove.

To move to another base, such as from Base UI to Kirana's own primitives, run
`init` again with it:

```bash
npx kirana-style ui init --base kirana
```

In a project set up already, that switches the base: `ui.base` is set, every
installed component is placed again on the new base, its packages are installed,
and the packages only the old base needed are named for you to remove. A file you
changed stops it, as `preset` does.

To keep every design installed instead, for a theme switcher of your own, start
with `--all-designs`:

```bash
npx kirana-style ui init --preset k2bS6 --all-designs
```

It sets `ui.allDesigns`, and every later `add`, `update` and `preset` installs the
files as written, with every design in them. Icons stay your one library.

When a code picks a font the project does not have, it is installed, as `init`
installs the fonts its code names. A font no axis uses any more stays, and the
command says so.

## Updating and removing

```bash
npx kirana-style ui update
```

`update` writes what the registry changed and keeps what you changed. Where both
of you changed the same file, it stops before writing anything: `ui diff` shows
the two sides, and `--overwrite` takes the registry's. A file you only reformatted
is not a change: the registry's new one is written over it, for your formatter to
format again. A lockfile written before Kirana recorded `code` hashes tells a
reformatted file only while the registry's file is the one installed. A registry
that changes a component's files without a new version is refused.

```bash
npx kirana-style ui remove dialog
```

`remove` deletes the files you left as they were installed, or only reformatted,
and keeps the ones you changed. It refuses a component another installed one still needs.

## Your registries

Kirana UI's registry is known as `@kirana`. Name others in `kirana.config.ts`,
under [`ui.registries`](/docs/reference/config#ui), and install from them by
namespace:

```bash
npx kirana-style ui add @acme/card
```

[Publishing a registry](/docs/tooling/registries) describes the format, for
your own, and `ui build`, which writes it from your sources. An AI assistant can
search and install from your registries through
[`kirana-style ui mcp`](/docs/tooling/mcp).
