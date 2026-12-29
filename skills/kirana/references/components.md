# Components from a registry

When `kirana.config` has a `ui` key or the project has `kirana-style.lock.json`, install components
with the registry instead of writing them or copying their source:

```bash
npx kirana-style ui search dialog          # what the project's registries offer
npx kirana-style ui view dialog            # its files, dependencies and style modules
npx kirana-style ui add dialog --dry-run   # what it would write; then without --dry-run
```

`ui add` installs every item the component needs, points its imports at the project's aliases, and
runs `kirana-style check` on what it wrote. The installed files are the project's own, so edit them:
`ui diff` shows what changed since, and `ui update` brings the registry's changes in while keeping
yours.

A component `ui add` installed for one design may hold attribute strings and literal sizes: it is
written out for that design. A style of the project's own uses the keys and the scales.

## Formatting

`init`, `ui add`, `ui update` and `ui preset` run the project's formatter on what they wrote, and
formatting the files later is fine too: a file the project's formatter only reformatted is kept and
read as installed (`~`), so never pass `--overwrite` for it, which replaces real edits (`!`).

## Icons

A component's icons come from the project's library (`ui.iconLibrary`), and one you write comes from
the same package: import it as an installed component does. `ui init` installs the package with a
preset's design. Where the project lists none, the library has none for the framework: an installed
component's icons are then `<svg>` elements in its file, and so are yours.

## Your own changes

When `ui add` stops on a file the project changed (`!`), pass `--keep`: the project's file stays and
the rest is written, and `ui diff` then shows the project's lines against the registry's. An
installed item the new ones only need is left as it is while its registry has nothing new for it,
so an edited theme does not stop the next component. One its registry has a newer version of is
updated with them. `ui add <item> --dry-run` names those items first and gives the
`ui update` command that takes them alone: run it as a change of its own where the update matters.

When it stops on a component built for a later Kirana, run the update command it prints, check the
project, then add the component. `--allow-newer` writes files this Kirana may not compile, installed
components' shared modules among them: do not reach for it to get past the message.

## Another base, a new project, a monorepo

To move a project to another base, run `kirana-style ui init --base <base>` again: it places every
installed component on the new base. The commands come from `@kirana-style/registry`, a development
dependency; a project started from nothing uses
`npx @kirana-style/registry init --template <name> <directory>`, the name one of Kirana's examples,
a registry's template (`@acme/vite-react--turbo`) or an archive's URL.

In a monorepo whose app's `kirana.config` has `ui: { workspace: "../../packages/ui" }`, run the
commands in the app: they install into that package, which the app imports by its package name
(`@workspace/ui/components/button`), never into the app's own `@/components`.

A base that needs a runtime the project is not on (a Solid 2 base in a Solid 1 project) is refused
by `ui init` with the reason: choose a base or a template that matches, do not force it.

## For an agent that takes tools

`kirana-style ui mcp` serves the same registries over the Model Context Protocol (searching and
viewing items, their files, the `add` command), for an agent that takes tools rather than a shell.

## The pointer cursor and right to left

The pointer cursor on buttons and right to left are attributes on `<html>`, `data-pointer` and
`dir="rtl"`, which `ui init --pointer --rtl` (or `ui preset <code> --pointer`) writes: never a
`cursor: "pointer"` in a component's styles, and never a physical property for right to left.
The components read their direction from a provider, not from `dir`: `--rtl` also installs the
registry's `direction` item and puts its provider around the app where the root document is
hydrated (Next.js, TanStack Start, React Router, Remix) or a page's one script mounts a React app
(Vite). Elsewhere it prints the step to do by hand,
with the file and the element to write: do it, or menus and sliders stay left to right.
