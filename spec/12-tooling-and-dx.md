# 12 — Tooling and Developer Experience

**Owns:** the language server and editor features, the CLI, the component registry's format, lint
rules, formatter compatibility, editor latency budgets, and the browser devtools direction.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-003, D-030, D-031),
[08-conditions-and-cascade](./08-conditions-and-cascade.md), [10-compiler-architecture](./10-compiler-architecture.md).

## The readability promise

> **Readable at the source, optimized at runtime.**

Tailwind's strongest DX property is that styles are readable where they are used: the class list is in the
tag, colours are visible, and hover shows the CSS. Object styles move that information into a definition
elsewhere. Kirana brings it back through tooling instead of through verbose class names in the DOM, which
would cost deduplication and bytes.

```mermaid
flowchart LR
    SRC["sx={[styles.card, active && styles.active]}"] --> LSP["Kirana language server"]
    LSP --> H["Hover: generated CSS,<br/>token values per mode,<br/>class names"]
    LSP --> C["Colour swatches<br/>next to tokens"]
    LSP --> I["Inline summary:<br/>grid · gap 1rem · p 1.5rem · md:cols 2"]
    LSP --> D["Diagnostics + quick fixes"]
    ENG["Same engine release as the build"] --> LSP
```

## Language server

**KRN-DX-001** — Editor features MUST be provided by `kirana_lsp`, a Rust language server speaking LSP
over stdio, built on the same `kirana_project` crate as the build (D-030). It runs next to the
TypeScript language server and only answers styling questions; it never duplicates type completions
TypeScript already provides.

| Editor                    | Delivery                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| VS Code, Cursor, Windsurf | Thin extension that downloads or locates the `kirana` binary and starts `kirana-style lsp` |
| Zed                       | Extension registering the language server                                                  |
| Neovim, Helix             | Documented `lspconfig` / language configuration                                            |
| JetBrains IDEs            | LSP client plugin                                                                          |
| An editor in a web page   | `@kirana-style/compiler-browser`'s `project.language`: the same server in process          |

Built (sprint 6): VS Code and Zed extensions under `packages/kirana/editors/`, both starting the
project's own `node_modules/.bin/kirana-style lsp` (D-064; Zed finds it through the root `package.json`,
since it does not index `node_modules`); Neovim and Helix configurations are documented. The VS Code
extension offers its commands (command palette, editor context menu) only while its server
runs, and the restart whenever the extension is active. It binds no key: its
keys would win over the editor's, and none is known free in every fork.
The server answers for TypeScript and JavaScript, Vue, Svelte and Astro components (KRN-DX-016),
Angular templates (D-068) and server templates (D-069).

Server behaviour: reads the nearest `kirana.config.*` at or above the folder it starts in, as `check` does
(KRN-DX-019), and takes that file's directory as the project's root, else the folder itself; a
configuration that fails to load is written to standard error, never to the protocol's standard output,
and the server exits with code 2 (the VS Code extension starts it again when a `kirana.config.*`
changes). It keeps an in-memory project updated
from open-document changes plus file-watch events, and publishes the same diagnostics as `kirana-style check`
([10](./10-compiler-architecture.md#diagnostics)). The file-watch events are the server's to ask for: once
the client is initialized, a client that supports dynamic registration of
`workspace/didChangeWatchedFiles` is asked to watch the files the server reads (its script and component
extensions, `.html`, `kirana.config.*`, `package.json` and `tsconfig*.json`), so every editor that honours
the registration sends them, once each (the VS Code extension sends none of its own). A change to
`kirana.config.*` sends `kirana/restart`, and, to a client that does not say it restarts the server on it
(`restart`), a `window/showMessage` asking for a restart. The server has one root: a multi-root
workspace compiles every folder under the configuration of the folder it starts in.
It handles the messages a client sent in one burst as one (D-124): a request the burst also cancels is
answered as cancelled without being computed, only the last of a document's changes is applied, and the
diagnostics are published once the client has paused. The workspace is indexed after `initialize` is
answered and before the first request is read, so a "used by" count and an origin are right from the first
answer; no progress is reported while it indexes.

### Features

| Requirement    | Feature           | LSP surface                                                       | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ----------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **KRN-DX-002** | Hover             | `textDocument/hover`                                              | On a style handle, `sx` value, recipe call, token, relation or condition: the generated CSS grouped by condition, resolved token values for both modes, class names, bridged variables, and a one-line precedence note linking to `kirana-style trace`. On a property or a string holding its value: its rules, `rem` values in pixels at the client's root font size, the tokens it reads with their values, and a link to its MDN page when it is a known property. On a token: its values in pixels and as a swatch for a colour, and a link to its entry. Every list a hover holds is cut as the card's are (D-125).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **KRN-DX-003** | Colour decorators | `textDocument/documentColor`, `colorPresentation`                 | Swatches next to colour tokens and colour literals; a `light-dark()` literal gets one per mode. Mode tokens show the light value with both values on hover. The colour picker edits literals only, never token references, and offers the format the colour is written in first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **KRN-DX-004** | Style summary     | `textDocument/inlayHint`, `textDocument/codeLens`                 | After `sx={…}`, a compact summary of what the element receives (`grid · gap 1rem · p 1.5rem · md: cols 2`), written with a preset's vocabulary when one maps the values, otherwise short CSS. On `css()` and `recipe()` definitions, a code lens with declaration, condition and bridged-value counts. Both are configurable, as are the summary's length, the pixels per `rem` and the hover's pictures: through `initializationOptions`, and while the server runs through the `kirana/options` notification, after which it sends `workspace/inlayHint/refresh` and `workspace/codeLens/refresh` to a client that supports them. A setting never restarts the server.                                                                                                                                                                                                                                                                                                                                                                                              |
| **KRN-DX-005** | Completion        | `textDocument/completion`                                         | Where TypeScript cannot complete: CSS keyword values, condition strings (`":focus-visible"`, attribute selectors), `select.*` targets, and — at M5 — utility strings. Token and variant keys are completed by TypeScript through inferred types (D-007).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **KRN-DX-006** | Navigation        | `references`, `definition`, `workspace/symbol`                    | Find every use of a token, recipe variant, relation or atom; jump from a relation read to where its anchor is applied; from an element's `sx` or a server template's style name to the handles it merges (the card's sources), from one handle's name to that handle, and from a key to the source of its entry; workspace symbols for tokens, recipes, relations and keyframes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **KRN-DX-007** | Code actions      | `textDocument/codeAction`, `workspace/executeCommand`             | Quick fixes attached to diagnostics: a unit for `unitless-length`, and for any diagnostic whose help reads "did you mean `name`?" (one fix per name it offers) the misspelt word the message names, found exactly once as a whole word in the diagnostic's range and replaced by the name, quoted when it replaces an unquoted key with a name that is no identifier; no fix when the word is not found exactly once. "Extract to `css()`"; "Inline style handle"; "Vary at md" and "Vary on :hover" on a plain value; "Convert Tailwind classes to `css()`" on a selection (the migration engine), and where the configuration has no utility grammar and the classes read as Tailwind's, the same action titled "needs the scales preset", whose command changes nothing and answers with a `window/showMessage` that says what to add; "Show compiled CSS" and "Explain precedence" (trace), offered only to a client that says it shows a command's result (`commandResults`), as the code lenses carry their commands only for one: for another they are titles. |
| **KRN-DX-013** | Style card        | `textDocument/hover`, `inlayHint/resolve`                         | On an element's `sx`, a `css()` or a recipe: the expression and the handles it merges (with their `sx` guards and links to their definitions); the box model drawn as DevTools draws it (an SVG `data:` image in the client's theme when the client sends `images` and `theme`, a text drawing otherwise); the resolved properties by group in source order with pixel equivalents, tokens and colour swatches; the values under conditions, targets and guards; what is overridden; the compiled CSS, with the When table and the rules cut at 32 rows each and the rest counted, with a link to the Inspector (D-124). The inline summary's tooltip is the same card, resolved lazily. A value is attributed to the handle the `sx` names, in the same file first (`Project::origins`).                                                                                                                                                                                                                                                                             |
| **KRN-DX-014** | Structure         | `documentSymbol`, `documentHighlight`, `foldingRange`, `codeLens` | The outline lists styles, recipes, tokens and relations; a key highlights the elements in the file that receive it and an element the keys it receives; style objects fold with their summary as the folded text; a "used by N elements" lens opens the elements whose `sx` names the definition, a component's tag included and however much of it a later style replaces: in the definition's own module, and, when its binding is exported, in the files whose compile read its file. Of two definitions a name fits, the one it names more closely wins (`other.row` is not `styles.row`), then the file's own, then the one whose classes the element receives more of. Each inline summary carries its parts and their groups, so a client can colour it as the card colours properties.                                                                                                                                                                                                                                                                        |
| **KRN-DX-015** | Client views      | `kirana/inspect`, `kirana/styleRanges`, `kirana/stats`            | Requests for a client's own views: the resolved style at a position and the entries that hold under a given set of conditions and guards (simulated from each atom's ladder rank, `SiteAtom.rank`); each style object's range and summary; the stylesheet's size. VS Code builds the Style Inspector, Style Fold and its status bar on them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **KRN-DX-016** | Components        | every feature                                                     | Vue, Svelte and Astro: script blocks compile under the build's module ids (`Card.vue.setup.ts`); the template's `sx` bindings are appended to the block the template sees as JSX, so each is a site; every span maps back into the component. A scanner (`kirana_frontend::sfc`) finds blocks and bindings; `sfc-scan.test.ts` holds it to the frameworks' parsers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

**KRN-DX-011 — Latency budgets (met):** on our shadcn/ui port, hover p95 ≤ 50 ms,
diagnostics refreshed ≤ 200 ms after an edit, and server memory ≤ 300 MB after indexing all three apps.
Measured by `bench/lsp.ts` in the benchmark repository (2026-10-02): hover p95 1.2 ms, diagnostics p95 7.1 ms,
65 MB.
Measured again on kirana-ui (5,900 files, 12 threads, 2026-11-05, medians of three rounds): an `sx`
hover 1 to 41 ms, a 444-declaration recipe's hover 57 ms and the Inspector on it 59 ms, a keystroke to
its hover, hints and lenses 137 ms, and the first answers 0.8 to 1 s after the workspace is indexed.

**KRN-DX-001 — What a diagnostic carries:** a published diagnostic's `code` is its name, and its
`codeDescription.href` MUST be that name's row in the site's diagnostics reference
(`https://kirana.style/docs/tooling/diagnostics#<name>`). An `unreachable-entry` MUST be tagged
`Unnecessary` and an `obsolete-property` `Deprecated`, but only where the range is the entry's own: a
range that falls back to the code around the entry (a key read through a binding, an object from
another module) has no tag, and neither has an unreachable entry of an object declared outside the
style, since another style may apply it. `unused-sx` and `relation-unused` have none: what they
underline still has an effect.

**KRN-DX-007 — Quick fixes without `data`:** a quick fix does not depend on the client returning a
diagnostic's `data`. The server finds the fix from its own diagnostic for the document's current text
at the request's range, with the request's code (`data.code` or `code`) when it gives one, and never
reads the help a client sends back: a client that drops `data` or builds the diagnostic itself gets the
same fixes as one that echoes it, and a diagnostic the server does not have for the current text
(published before an edit, or made up) gets none.

**KRN-DX-013 — Where a card's style comes from:** the handles a card names, and the places `definition`
answers from an element, are looked for in the document and in the files its compile read, never in
every module that produces one of the element's classes. Equal declarations share a class, so a common
one is produced in most of a project's modules, and a module the document does not read is not where
its style is written. Measured on kirana-ui's `registry` (22,838 files, 12 threads, 2026-12-23): a
hover on an element read about 5,900 files and took 24 to 150 ms; it now reads the files the document
imports and takes under 1 ms, a definition 5 ms (145 ms), and a keystroke to its hover, hints and
lenses 4 to 5 ms (357 to 375 ms). The first hover of a session still builds the index of where every
class is produced, 120 to 140 ms there.

## CLI

**KRN-DX-008** — The `kirana` binary MUST provide:

| Command                                                                                                      | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kirana-style init [--yes] [--dry-run] [--install] [--preset]`                                               | Detect framework, bundler and package manager (npm, pnpm, Yarn, Bun, Deno); create `kirana.config`; wire the host adapter (Next.js with Turbopack: `withKirana`, the PostCSS plugin, `@kirana;`), the stylesheet and the `sx` types; show every edit as a diff and write on a yes; print the install command (D-066). A configuration key it would write that is there already, in any form, is a step by hand, never a second key. Built.                                                                                                                                                                                                                                                                                                                                                     |
| `kirana-style build [paths] --out <file> [--minify] [--source-map]`                                          | Compile without a bundler and write the stylesheet; a published library ships its `css()` calls uncompiled instead ([11](./11-integrations.md#monorepos-and-published-libraries)). With `classes`, also writes the class map for server templates (D-069). With `--source-map`, also writes `<out>.map` and names it at the stylesheet's end (KRN-OUT-012).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `kirana-style dev [paths] [--out] [--minify] [--source-map]`                                                 | Watch mode for bundler-less projects: recompile what changed and what read from it, rewrite the stylesheet when it changed; with `classes`, rewrite the class map and watch its modules too. Built. With `--source-map`, keeps `<out>.map` beside it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `kirana-style check [paths] [--config file] [--format human\|json\|github] [--max-warnings n] [--all-infos]` | Diagnostics only, for CI; exit code reflects errors, and warnings over `--max-warnings`. Without paths, the project: the working directory under its configuration or the nearest above, else, at a workspace's root, each package with a `kirana.config.*` under its own; a relation one configuration exports and another of the same check reads is read (D-090); a check that compiles nothing says so. Scripts compile as modules; Vue, Svelte, Astro and Angular components as the editor compiles them, a block's diagnostics in the component. `human` is Oxc's graphical report, coloured on a terminal (D-116); `github` prints workflow commands that annotate the changed lines (D-081). Infos in installed components are counted, `--all-infos` prints them (KRN-DX-028). Built. |
| `kirana-style analyze [paths] [--json\|--html <file>]`                                                       | Atoms and reuse, CSS bytes by layer and by module (exclusive bytes too), bridged sites, runtime recipes, themes and the tokens they override, unproven relation reads, the project's tokens never read. Built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `kirana-style export [paths] [--out file] [--definitions] [--config file]`                                   | The design system as JSON (KRN-DX-017). Built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `kirana-style trace <file:line> <property>… [--format json] [--config file]`                                 | Explain the winning value for a property on an element ([08](./08-conditions-and-cascade.md#precedence-tracing)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `kirana-style doctor [--json] [--report [file]] [--trace]`                                                   | Engine in use (native or WASI), installed versions, configuration resolution, detected host and whether the adapter, stylesheet and types are wired (an adapter imported and never used, or in a key a later one replaces, is a failure), cache state (none, D-049). Exit 1 on a failure. `--report` writes a redacted bug report: versions, checks, diagnostics by code, stylesheet size, configuration, optional `kirana-style trace` output; no source text (D-077). Built.                                                                                                                                                                                                                                                                                                                 |
| `kirana-style migrate stylex\|tailwind\|styled-components\|css-modules`                                      | The codemods of [06](./06-authoring-api.md#migration-codemods), with a dry-run unified diff (three lines of context) and a report file, files named from the project root; `tailwind` also reports `@apply` and `theme()` in its CSS files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `kirana-style lsp`                                                                                           | Start the language server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kirana-style ui <command>…`                                                                                 | The component registry's commands, run from the project's `@kirana-style/registry` (KRN-DX-020, D-103; the format in [Component registry](#component-registry)). `validate`, `view`, `search`, `add`, `init`, `outdated`, `diff`, `update`, `remove`, `preset`, `build` and `mcp`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

There is no `kirana cache clean`: Kirana keeps no persistent cache (D-049), so there is nothing to
clear, and `kirana-style doctor` says so.

**KRN-DX-036** — `kirana-style --help` MUST list every command above with one line, the ones the
`kirana-style` package runs in Node.js (`init`, `dev`, `doctor`, `ui`) as well as the engine's, and
`--help` (or `-h`, or `kirana-style help <command>`) MUST print the help of every command and
subcommand, `ui`'s included, without loading the project's configuration. `ui --help` in a project
without `@kirana-style/registry` says what `ui` is and how to get it. No help, error or diagnostic
text names a requirement or decision id of this specification. A test holds the list in `--help`
equal to the commands the CLI dispatches, so a new command cannot be left out of it. `check
--format json` writes each diagnostic as `{ code, name, severity, file, span, message, help, href }`,
with `tag` on one that has it (KRN-CMP-011), and
`line`, `column`, `endLine` and `endColumn` (1-based, in characters, as the terminal report counts
them) for one with a span in a file; its output is that array alone, a configuration that fails
being a KRN1901 entry of it and `--stats` going to standard error. A path given to `check`, `build`,
`analyze` or `export` that does not exist exits 2, naming it; `build` and `analyze` without paths
read the project root, as `check` and `export` do.

**KRN-DX-019** — `check`, `trace` and `export` MUST read, for each path, the nearest `kirana.config.*` above
it, or the working directory's when there is none, and `--config <file>` MUST make every path read that
file (D-097). Paths sharing a configuration run together; the human output names the configuration of
each group when it is not the working directory's or there are several, and `--format json` stays one
array. When `check` runs in groups, every format names files from the working directory, the human
output ends with the total, and `--max-warnings` caps the warnings of all groups together; the human
summary counts warnings when there are some. `export` reads one configuration and asks for `--config`
when its paths read several. A configuration that fails to load is reported as the file and the module
it could not find, with exit code 2; a relative import without its extension is called out, since
Node.js loads the configuration without a bundler. A configuration that does not validate names the
configuration file and the key by its path (`classes.out`), never a position in the JSON the engine
receives, with the nearest key or value as help.

**KRN-DX-020** — `kirana-style ui <argv…>` MUST resolve `@kirana-style/registry` from the project
(as Node.js resolves a dependency from its `package.json`) and call its exported
`main(argv, cwd, write)`, which returns the exit code, with the arguments after `ui`. When the project
does not have the package, when it fails to load, or when it exports no `main`, the command MUST say
which and exit 1. At a workspace's root with neither the package nor a `kirana.config` at or above it,
`ui mcp` (KRN-DX-035), the commands on installed items (KRN-DX-030) and the help MUST run with the
package of the first folder below it that has a `kirana.config` and the package; any other command
works on the folder it runs in, so it MUST name that folder as where to run it, and exit 1. The configuration key `ui` belongs to that package: the Driver MUST accept it and
MUST NOT pass it to the engine (D-103). The package MUST also run as a command of its own
(`kirana-style-ui`, its one bin), so `npx @kirana-style/registry <command>` works in a folder with
nothing installed (D-111); the message for a project without the package names it.

## Component registry

`kirana-style ui` installs components from registries: static JSON anyone can host, in a format of
Kirana's own (D-107). `@kirana-style/registry` implements the commands and publishes the format as
JSON Schema (`@kirana-style/registry/schema`: `ITEM_SCHEMA`, `INDEX_SCHEMA`, `LOCKFILE_SCHEMA`,
with ids under `https://kirana.style/schema/`, where the documentation site serves each), which its
own checks read, so the format has one definition.

**KRN-DX-021** — A registry item MUST be one JSON document, valid against the item schema:

| Field                | Holds                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| name                 | lower case and hyphens, unique in its registry                                                                                                                                                                                                                      |
| type                 | `component`, `block`, `chart`, `lib`, `hook`, `font` or `design-system`                                                                                                                                                                                             |
| version              | the item's semantic version, which the lockfile records                                                                                                                                                                                                             |
| title, description   | for listings                                                                                                                                                                                                                                                        |
| kirana               | the Kirana versions its files compile on, as a range that starts at the oldest (KRN-DX-038)                                                                                                                                                                         |
| registryDependencies | other items: `name` in the same registry, or `@namespace/name`                                                                                                                                                                                                      |
| dependencies         | npm packages every framework needs, with version ranges                                                                                                                                                                                                             |
| axes                 | the design axes its styles read, which installation flattens (`style`, `menuColor` …)                                                                                                                                                                               |
| styles               | its style modules as written: one source for every framework                                                                                                                                                                                                        |
| frameworks           | per framework (`react`, `vue`, `svelte`, `solid`, `angular`), per base (`base`, `aria`, `ark` …): the markup files, and the packages and items only that base needs                                                                                                 |
| files                | files every framework installs alike (a library, a stylesheet)                                                                                                                                                                                                      |
| setup                | a design system's wiring: the configuration it spreads, the stylesheets the app imports, the styles `<html>` takes, each by `module` and `export` or an `@/registry/` path; and `utilities.scales`, its scales as the configuration's `utilities.scales` takes them |
| font                 | a font item's `family` (the stack a design's tokens write) and `import`, the stylesheet that loads it, from a package in `dependencies`                                                                                                                             |
| design               | a design system's axes: the `<html>` attribute, its values (the first the default), the item each installs (`items`); the flattened axis; presets; `iconPackages`' ranges                                                                                           |
| flattened            | its style modules flattened for each value of that axis and each base (`builds.vega.base`), which installation takes for the project's design; files per base (`bases`)                                                                                             |
| meta                 | free data, for documentation and provenance                                                                                                                                                                                                                         |

`name`, `type` and `version` are required. A file is `{ path, type, content, hash }`: `type` says
where it installs, under the project's alias for `ui`, `component`, `lib`, `hook` or `page`, or for
`file` at its own `target`, relative to the project's root; `path` is relative to that place and
never leaves it; `hash` is `sha256-` and the base64 SHA-256 of `content`'s UTF-8 bytes, as
subresource integrity writes it. A file MAY say `owner: "project"`: it is then the project's own
once written (KRN-DX-028, D-107), and no other owner is a value. An item MUST list every framework and base it supports, and only
those, each with at least one file. In a map by base (a framework's bases, a value of `flattened.builds`,
`flattened.bases`) an entry MAY be the key of another entry of the same map, which stands for it
(D-145): that entry MUST be written out, not a key itself, and every command that reads an item MUST
take the entry it names, as if written in full. A `font` item MUST have a `font`, and only a font item has one;
its `import` is in a package its `dependencies` lists. An axis's `items` name items only for its own
values. A package's name is one npm takes for a new package; its range is a semver range, a tag or a
protocol's (`workspace:`, `catalog:`, `npm:`), in letters, digits, `. + ^ ~ * : @ / < > = |` and
spaces; a file's `path` and `target` are in letters, digits and `@ . _ + - = ~ $ / ( ) [ ] { }`
(the routers' file names: `[id=integer]`, `$postId`, `{-$locale}`, `-components`), segment by
segment, none empty or ending in a dot, not starting with `/` or `~`, naming no Windows device
(`con`, `nul.tsx`) or short name (`~1`), and with no segment `.git` or `node_modules` in any letter
case: a file there runs with nobody looking (git reads a `.git` folder's `config` and `hooks` on its
next command, and Node takes a module in `node_modules` for the package of that name), and neither
shows in the diff a person reviews. The commands pass these to the package manager, the
formatter and `kirana-style check` as arguments, with no shell between (on Windows cmd.exe, each
argument quoted and escaped), and a path that starts with `-` as `./-…`.

**KRN-DX-022** — A registry MUST be addressable as a URL template holding `{name}`, and its index
is the item named `index`: `{ name, homepage, defaultBase, requires, items }`, each entry with the
item's `name`, `type`, `title`, `description`, `version` and its frameworks' bases. `defaultBase`
names, per framework, the base a project without `ui.base` gets from an item with several: a name,
or a list of one name at least, each once, in order of preference (D-107). Of a list the project
MUST get the first base that runs on its runtime, as `requires` says below: the first of all where
its runtime is not known or `requires` does not name the framework, and where none runs the first,
refused as a named base is, with the others named. Each MUST be a base an entry lists for that
framework, which `validate` checks. `requires` names,
per framework and then per base, the runtime the base needs (`{ "solid": { "uisdk": "solid2" } }`):
a major of the framework only some templates and bases run on, by a name the registry gives it
(D-111). A base of a framework `requires` names, and that it does not list, needs the
framework's default runtime; a framework it does not name is never checked. Each base MUST be one an
entry lists for that framework, which `validate` checks. A project names registries in
`ui.registries` by namespace, `"@acme": "https://acme.dev/r/{name}.json"`, or as
`{ url, headers }`. `@kirana`, Kirana UI's `https://ui.kirana.style/r/{name}.json`, is known
without configuration and can be redefined. A template may also be a path (from the configuration's
directory) or a `file:` URL, for registry authors.

**KRN-DX-023** — A registry's `headers` MAY read the environment as `${NAME}`. A variable that is
not set MUST stop the command, naming the variable; a header's value MUST never be printed.

**KRN-DX-024** — Installation MUST refuse a file whose `hash` does not match its `content`.
`kirana-style ui validate <document…>` MUST report, for an item, an index or a lockfile (told apart
by `$schema`, else by shape), every schema violation by JSON pointer, and for an item every file
whose hash does not match and every `target` on a file of another type or missing from a `file`;
it exits 1 when there is one, 2 when it is given nothing or an option it does not know. A document
is a file, a URL, or an item as KRN-DX-026 resolves it (`@acme/card`, or `@acme/index` for an
index). With `--installed` (or `--item`, `--on`, with `--as-written` and `--namespace`, as
KRN-DX-034's), once every document is valid, `validate` MUST check the items among them as
installed, as `ui build --installed` does, from the working directory, an index among them giving
`requires`; an error there exits 1.

**KRN-DX-026** — Reading a registry: `ui` MUST be read from the nearest `kirana.config.*` at or
above the working directory, with the compiler's own loader, and `ui.registries` checked before
anything is fetched (each key a namespace, each template holding `{name}`). A `ui.workspace` there
(D-129) MUST be followed: the settings are then the `ui` of the `kirana.config.*` in that folder,
from the configuration's directory, a package whose `package.json` has a name, and that package is
the project every `ui` command works on; a `ui` holding other keys beside `workspace`, a package
without a configuration or a name, or a package whose `ui` names a workspace too, stops the command
with exit 2. `@namespace/name`
reads that namespace's registry; a name alone reads `@kirana`'s. A document MUST be fetched over
`https:`, or `http:` only from the machine itself (`localhost`, `127.0.0.1`, `[::1]`), including
after redirects; a path or `file:` URL is read from disk. Each document is read afresh, never
cached (D-049), and a request that takes longer than 30 seconds fails. A failure MUST name the
document and say what failed: the status of an answer that is not a success, a body that is not
JSON, a document of another kind, an item whose `name` is not the one asked for, or the problems
`validate` reports but for the fields KRN-DX-037 leaves out.

**KRN-DX-037** — A field of an item, an index or a list of templates that the schema does not name
MUST NOT stop a command that reads the document (D-147): the document is taken without it, every
other check made on what is left, and the command MUST say which fields it left out and its own
version, once for the documents that have them, and never within `--json` output or `ui mcp`'s
protocol. A file's field MUST be refused, and so MUST a key that a map's pattern does not match and a
value the schema does not allow. Where an item is refused and its `kirana` starts at a later version
than the command's, the message MUST name that version and say to update. `ui validate`, `ui build` and the reading of a
lockfile MUST report every field the schema does not name.

**KRN-DX-038** — `ui add`, `ui update`, `ui preset` and `ui init` MUST compare the `kirana` of each
item they are about to write a file of with the project's version, before they write anything
(D-148): the command's own, or the earliest a Kirana package the project lists is at, where that is
earlier, as installed, else as listed where that is one version. Where its range starts at a later
version, the command MUST name the item and that version, write nothing and exit 1, with `--dry-run`
as without it, unless `--allow-newer`, which MUST still name them. It MUST then give the commands
that move the project: every package of Kirana's that the project's `package.json` lists at an
earlier version, or in a workspace its root's and any of its packages', installed exactly at the
latest of those versions, each in its own folder and as the kind of dependency it is, ending in the
folder they start in; the ones a catalog sets named to change by hand; and where none is listed at
an earlier one, this package at that version. An item without `kirana`, one whose range names no
version, and one no file of which is written MUST NOT stop a command.

**KRN-DX-027** — `kirana-style ui view <item…>` MUST read each item as KRN-DX-026 does and show its
name, version, type, title and description, its Kirana range, its registry and npm dependencies, its
axes, its style modules, each framework's bases with their files and packages, and the files every
framework installs; never a file's content. `kirana-style ui search [query]` MUST read the index of
every registry the project knows, or only of each `--registry <namespace>`, and list the entries
whose name, title or description holds every word of the query, ignoring case, each as
`@namespace/name` with its version, type, title and frameworks' bases; without a query it lists
every entry. With `--json` each prints one JSON object: `view` its `items` as read, `search` its
`results` (each entry with its `reference` and `namespace`), and both their `failures`, each
`{ document, message }`. A document that cannot be read MUST be named with what failed while the
others are still shown, and the command exits 1; `view` without an item, or either command with
settings it cannot use, exits 2.

**KRN-DX-028** — `kirana-style ui add <item…>` MUST install each item and, before it, every item it
needs: its `registryDependencies` and its base's, a bare name read from the same registry, each item
read once (KRN-DX-026). The project's settings under `ui`:

| Key         | Holds                                                                                                                                                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| framework   | the framework whose markup is installed; else the one of `react`, `vue`, `svelte`, `solid-js` and `@angular/core` the project depends on, directly or through an adapter that has it as a peer (Astro's islands, Inertia's client, TanStack Start) |
| base        | the base whose markup is installed; else the framework's only base in the item, else its registry index's `defaultBase` for the framework when the item has that base                                                                              |
| aliases     | the import specifier for each file type: `ui`, `lib`, `component`, `hook`, `page`; `@/components/ui`, `@/lib`, `@/components` and `@/hooks` by default                                                                                             |
| iconLibrary | the library each `<IconPlaceholder>` is drawn with: `lucide` (the default), `tabler`, `hugeicons`, `phosphor` or `remixicon`                                                                                                                       |
| design      | the design system's axis values the project uses (`{ style: "vega", baseColor: "stone" }`), which `ui preset` writes                                                                                                                               |
| allDesigns  | `true` to install style modules and design files as written, every design kept, not the registry's builds for `design`                                                                                                                             |
| workspace   | in an app, the package of its workspace that `ui` installs into, from the configuration's directory, and the only key of the app's `ui` (D-129)                                                                                                    |

Solid 2's DOM runtime, `@solidjs/web`, has `solid-js` as its peer and names Solid as the adapters do;
`ui build` never makes it an item's dependency, as it never makes `solid-js` one.

An item with `frameworks` and none for the project's framework, or several bases, no `ui.base` and
none its registry's index names as the default for the framework, MUST stop the command, naming what
the item supports; the index is read only then, once per registry, and one that cannot be read
names no default. An item's style modules MUST be its
`flattened` build for `ui.design`'s value of the build's axis and the project's base when the item
has one, and as written otherwise (D-110); an empty build installs none. The item's `flattened.bases`
build for the project's base MUST install beside that build, or, for an item that flattens for no
axis, in place of its style modules. Under a build or `flattened.bases`, a
`<framework>/<base>` key MUST be taken before the base's own for a project on that framework. Each of its `flattened.axes` MUST then replace, for
`ui.design`'s value of that axis, each file of the same type and path with the value's build; a
value without a build keeps the files as written. With `ui.allDesigns`, no build is taken. Each file is written in the directory the
project's `tsconfig.json` (its `extends` and `references` followed) maps its type's alias to, or at
its `target` for a `file`; its `@/registry/<type>/<path>` imports become the alias (D-108). A file
the project already has with other code MUST stop the command before anything is written, unless
`--overwrite`; one whose code is the same with other formatting MUST be kept as the project
has it, marked `~` and said apart from a changed one (`!`), with or without `--overwrite`. A file of
an installed item that the project left as its lockfile entry says it was written, or only
reformatted, is not a change of the project's: it MUST be replaced, marked `+` and said updated,
without `--overwrite`. With `--keep` (D-142), a file the project has with other code MUST be kept as the
project has it, marked `~` and said kept, and every other file written; the lockfile MUST record it
with the hashes of what installing it would have written, so that `ui diff`, `ui update` and
`ui remove` read the project's text as its change to an installed file. `--keep` with `--overwrite`
MUST be refused, with exit 2. An item that only the named ones need, which the lockfile records from
the same registry at the registry's version and for the framework, base and design the project gets
now, MUST be left as it is (D-142): none of its files is compared or written, its lockfile entry
stays, it still provides what the other items import and holds its place, and the command names it
in one line. One the lockfile records otherwise is placed as the registry has it now, and the command
MUST name it as updated, in one line before the items' own. `--dry-run` MUST then give the `ui update` command
that takes those items alone. An installed item's own line MUST show both versions where they
differ. A named item is always placed. A file that says `owner: "project"` (D-107) MUST be
written only where the project has no file at its place, as any new file is, marked `+` and said to
be the project's from then on; where the project has one, that file MUST be left as it is, whatever
it holds: it is not read or compared, never stops the command, is not replaced by `--overwrite`,
and is marked `~` and said to be the project's. Written or left, it MUST NOT be recorded in the
lockfile; it still provides what other files import, it stays the project's in whichever
`flattened` build of it installs, and an info in it is the project's own. `init`, `update` and
`preset` place it the same way, `update` and `preset` for each item they place again. Code is
compared as tokens without whitespace or comments, a string by its value, a number by its value, no
semicolons or trailing commas, no parentheses a formatter adds or drops (around JSX, around a whole
`return` value, arrow body, assigned value, spread or ternary branch, around an arrow's one
parameter), no leading `|` or `&` of a type, an object key without the quotes it does not need, JSX
text as React reads it, and the imports and their names sorted; for scripts, JSON, CSS, SCSS and
Less, and the markup of Vue, Svelte, Astro and Angular components (each script and style block, each
expression, an Angular component's inline `template`). Any other file, or one its kind cannot read,
is compared byte for byte. `--dry-run` writes and installs nothing. Each icon placeholder MUST be drawn with
the project's icon library (KRN-DX-033), under the name its package exports (Vue's Phosphor
`Ph<Name>`, Svelte's the new name of a renamed icon); an icon written inline MUST carry
`aria-hidden="true"` unless the placeholder gives it a name or a role; a placeholder that names no icon for the library stops the
command, and so does one that names its icons at run time, at its file and line, unless the
item keeps the placeholder. A base on another runtime than the project's MUST stop the command before
anything is written, naming the runtime the base needs (KRN-DX-022), the project's, and the item's
bases for the framework on the project's runtime (`ui.base` to set). Kirana tells a project's
runtime apart for Solid alone: `solid2` where it lists `@solidjs/web` or a `solid-js` range whose
first number is 2 or more, `solid1` (Solid's default) for one below; the index is read for it only
then, once per registry, and a project whose packages do not say, an index that cannot be read or
one whose `requires` does not name the framework, is not checked.
The npm packages the items and their icons need and the project does not list are installed with its
package manager, Kirana's own at the project's version (KRN-DX-038), recorded exactly, whatever
version an item names (D-111), an icon library's at the range a design system among the items read names for it
(`design.iconPackages`), else at its newest release, and each item is recorded in the lockfile
(KRN-DX-025) with the hashes of every file. A font item's `import` MUST be imported once
in the script that imports Kirana's stylesheet, after it; where a stylesheet of the project's holds it
(a PostCSS `@kirana;` directive), in each script that imports that stylesheet, by its path or an
alias; a project whose scripts import neither is told to import it by hand. Before the lockfile is written, `init`, `add`,
`update` and `preset` MUST run the project's formatter on the files they wrote or edited, unless `--no-format`: the one
it lists (Vite+, Biome, Oxfmt, Prettier, the first found), when it is installed under
`node_modules`, run by its package manager on those files, else its `format` script; one listed and
not installed MUST be named, not run. The formatter is looked for in the project, then the app it
installs from, then the root of the workspace they are in, and run from where it was found, a file
outside that folder given by its absolute path; none found MUST be said. A formatter that fails MUST leave the files as written and not
stop the command, and a file it only laid out otherwise MUST be recorded as the project has it
(D-108). For `preset` the files are the items it placed again, the settings file it set and
the app's files it edited (the document, a font's import); `remove` writes no file and runs none. Then `kirana-style check` MUST run on the
scripts written, from the project's root, an error in them exiting 1; `--no-check` skips it. A
relation is anchored in one file and read in another, and a write may leave one of the two as it
was, so a relation the scripts written report as unread or unanchored (`relation-unused`,
`relation-without-anchor`) MUST be judged by `kirana-style check` on the whole project, run then,
and printed only when that check reports it too (D-090). The check's
errors and warnings are printed in full and its infos as one count with the `kirana-style check`
command that shows them, since an info is a note to the files' author; an info in a file
the command wrote, or in an installed file that is still what was written, or only reformatted (KRN-DX-025),
MUST NOT be counted, since that file's author is the item's, who checked it. `kirana-style check`
follows the same rule on its own: in a project with `ui` settings, its human output MUST say the
infos in such files, among the paths it was given, as one count, naming `--all-infos`, which prints them, and MUST count
them in its summary, so the total is the one `--format json` gives. It MUST print every error and
warning, every info in a file whose code was edited since it was installed, and every diagnostic in the `json` and
`github` formats, and its exit code does not depend on what it left out. A file whose text differs from what was written
MUST be judged by the installer's own function, `@kirana-style/registry/against-installed`, loaded
from the project; without that package, or with one that lacks the entry, the file counts as edited. Each configuration it reads
has its own lockfile, beside it; a missing one, or one that cannot be read, MUST leave every info
printed and MUST NOT fail the check. Exit 1
when an item cannot be read or installed, 2 without an item or with settings it cannot use.

**KRN-DX-029** — `kirana-style ui init` MUST set a project up for a registry: Kirana itself where it
is missing (what `kirana-style init` does), the `ui` settings in `kirana.config.*` (`--framework`,
`--base`, and `--registry @namespace=<template>` for each registry to name; without a base, the
design system's registry index's `defaultBase` for the framework, when it names one, is written as
`ui.base` and said, of a list the first that runs on the project's runtime), and the registry's
design-system item (`--design <item>`, else the index's first item of that type) installed as `add`
installs it. Its `setup` is then wired in (D-109): the configuration spread first into
`defineConfig`, imported by relative path with its extension (a tsconfig that type-checks the
configuration and emits nothing then allows `.ts` imports); its scales (`setup.utilities.scales`)
written as the configuration's `utilities`, an installed file by the project's alias, with
`presets: [scales()]` and `@kirana-style/preset-scales` where neither the project nor the design
system's configuration has presets, and a step by hand where the project has `utilities` that do not
name them; each stylesheet imported after
Kirana's stylesheet; the `<html>` styles on the `<html>` element as `sx`, or, in an app whose
document is static HTML, set on `document.documentElement` beside Kirana's stylesheet import (in an
Inertia app, whose entry the server may run too, only where there is a document, and added to the
classes the server's view wrote); that
static page (the root document `ui preset` writes the attributes to) then gets
`<meta name="color-scheme" content="light dark">` after its charset, unless it has one, so the frames
before the script has run follow the reader's scheme. In a
Nuxt app they go on Nuxt's `<Html>` as `:sx`, and where no Vue component renders one a
self-closing `<Html />` goes first in `app.vue`'s template; in a SvelteKit app, whose
`app.html` is static, a `src/hooks.server.ts` it writes sets them in `handle`'s
`transformPageChunk`. A server hook the project has MUST be added to and its `handle` kept: one
declared and exported in one statement (`export const handle`, `export function handle`, `async`
or not) becomes a local binding, unchanged otherwise, and the file ends with a handle that sets the
classes and `export const handle`, SvelteKit's `sequence()` of that one and the project's, with the
imports the file lacks; a hook with no `handle` gets the one a new hook has. It MUST stay a step by
hand where `handle` is exported another way (a list, a re-export, `let`, a statement that declares
more), where the hook names `handle` anywhere else, and where a name the edit needs means something
else in it. In a
SolidStart app, whose `<html>` is in `src/entry-server.*`, which only the server build compiles and
after the client's, the stylesheet's entry also imports the `<html>` styles' module, so the client's
stylesheet holds them. In an
Angular CLI app the stylesheets, and the font items' (`add`, `preset`), are listed in `angular.json`'s
build `styles` after `.kirana/kirana.css` (the reset by its path, a font package as its `index.css`),
the `<html>` styles are set in a `document.ts` beside the entry, which the entry imports before
the modules it imports by name, and the configuration's `.ts` import is allowed with
`rewriteRelativeImportExtensions`. A
change it cannot make safely MUST be printed as a step to do by hand. Every change is planned before
anything is written, and `--dry-run` writes and installs nothing. In a server framework's app that
lists no front-end framework it MUST stop before anything else and say that the templates take no
component (exit 1), unless `--framework` or `ui.framework` names one. Exit 1 when a document cannot be
read or the setup cannot be written, 2 for an unknown option or settings it cannot use. With
`--template <example> [directory]` it MUST first write one of Kirana's examples, as the release
being run has it, into a new or empty directory (the example's name by default; a directory that
holds only `.git` and the folders editors and coding agents keep, `.agents`, `.claude`, `.codex`,
`.cursor`, `.gemini`, `.idea`, `.vscode`, `.zed`, counts as empty while the template writes nothing
into them, and any other entry stops it, named): the release's
source archive read once, the example's `package.json` named after the directory with every
`@kirana-style/*` package and `kirana-style` at the release's version. `--template @namespace/name`
MUST instead read that registry's `templates/index.json` (the document its URL template gives for
`templates/index`, valid against `registry-templates.json`) and take the entry's archive for the
package manager running it (`files.<manager>`, the manager read from `npm_config_user_agent`, which
`deno run npm:` sets to `deno/<version>`, else Deno when Deno runs it, npm when nothing names one), else its `file`, each relative to the index; a name the index does not list
exits 1 saying so. Any other value is a template's archive by URL or path. An archive is a gzipped
tar whose files sit under one top folder, which is left out, as `giget` leaves it; a path that would
leave the directory stops it. Its root `package.json` is named after the directory; a
`packageManager` of `{packageManager}` becomes the running package manager at its version (exit 1
when nothing says which runs); `kirana-template.project` names the folder `init` goes on in (the
root by default) and is dropped. In the root `README.md`, or in the files `kirana-template.substitute`
lists (each one of the archive's, else exit 1), `{manager}`, `{run}`, `{exec}` and `{dlx}` MUST
become the installing package manager's name and its own words for running a script, a binary the
project installed, and a package it does not install (`pnpm`, `pnpm exec`, `pnpm dlx`), and
`{name}` the project's name, as its `package.json` gets it. `kirana-template.items` lists
the registry items the template's files import (each a name or `@namespace/name`, else exit 1); a
bare name is the template's registry's, or for an archive the design system's. Before anything is
written, an item of the design system's registry that its index does not list, or lists without code
for the framework and base `init` goes on with, MUST stop it (exit 1), naming the item; `init` then
adds the items after the design system, as `ui add` adds them, so they are placed, installed,
formatted and recorded with it. `kirana-template.options` declares the template's options
by name (lower case and hyphens), each with a `title`, perhaps a `description`, and the archive's
`files` it writes, at least one (else exit 1). An option's files MUST be written only when
`--with <name>` asks for it (comma-separated or repeated; a file two options list comes with
either), with the README's placeholders filled; `--with` without `--template`, or a name that is no
option's, exits 2, and an option the archive does not declare (a Kirana example declares none) MUST
stop it before anything is written (exit 1), naming the options it has. An index entry's `options`
list them, title and description, for a picker; the archive's declaration is the one followed. The template is installed at its root with the package manager its
`packageManager` names, else the running one, and `init` then goes on in that folder as in any
project, its `--preset`, `--pointer`, `--rtl` and `--registry` included. A failed install
MUST stop it (exit 1), naming the directory and the command line that goes on: the install again,
after `pnpm approve-builds` where pnpm's `node_modules/.modules.yaml` lists ignored builds, then
`init` without `--template`, in the folder it goes on in, with the same flags, by the runner that
started it at the same release. A template
on another runtime than the base the project gets needs (KRN-DX-022) MUST stop it before
anything is written (exit 1), naming the two runtimes and, from a registry's template, the entry of
its index of the same framework on the needed runtime that shares the most `--` parts of its name in
place with the one asked, then the longest start of it (else saying none is listed; from an example
or an archive's URL, that a template on that runtime is needed). The template's runtime is its
entry's `runtime`, else what its app's packages say as `add` reads them, else, for an entry that
names its `framework`, the framework's default; the base is the preset's, else `--base`, else the
design system's registry index's `defaultBase` for the framework (of a list, the first that runs on
the template's runtime), read as `init` goes on to read them. A template whose runtime nothing says, no base yet, or a document that cannot be read leaves
it to what follows. A template of another framework than the preset gives, else `--framework`, MUST
stop it the same way (exit 2), naming the template's framework and the one asked for and, from a
registry's template, the entry of that framework that fits as above; its framework is its
entry's, else what its app's packages say. `init` in a project MUST refuse a base on
another runtime than the project's as `add` does, before anything is written, naming the index's
bases for the framework on the project's runtime. `--dry-run`
cannot start from a template (exit 2). It then checks what it wrote, as `add` does. Kirana's packages it installs, `@kirana-style/registry` among them when the project
lacks it, MUST be at the project's version (KRN-DX-038), whatever version the design system names, and recorded
exactly, with the package manager's exact flag, so the project can run `kirana-style ui` alone
(D-111). A named import it adds joins the module's existing named import of the same module; in
an Astro component it goes into the frontmatter, and in a Svelte or Vue component into
its script, indented as its imports (Vue's `<script setup>`, else the first that is not Svelte's
`<script module>`); the module that imports Kirana's stylesheet may be such a component, as
SvelteKit's `+layout.svelte` is.
`--all-designs` MUST write `allDesigns: true` to the `ui` settings, so this and every later command
keeps every design installed. The
check after writing (for `init`, `add`, `update` and `preset`) MUST leave out `relation-unused` for a
relation declared in a file of a design-system item it installed: the items that read it come
later. A Next.js app without a `tsconfig.json` (a JavaScript one, as Next.js writes its tsconfig
only on its first run) MUST get one: the options Next.js requires, `noEmit` and the `@/*` alias,
with `typescript`, `@types/react` and `@types/node` installed, since the items are TypeScript. `--pointer` and `--rtl`, spelled as shadcn/ui's, MUST set `data-pointer` (the attribute a
design system's reset reads for `cursor: pointer` on buttons) and `dir="rtl"` on `<html>` in the
root document: the one script, or Astro, Svelte or Vue component, that renders `<html>` in its code
(a mention in a comment or a string, as a SvelteKit server hook's, is none), or in a Nuxt
app the Vue component that renders Nuxt's `<Html>`, else the first of
`index.html`, `src/index.html`, `src/app.html` and `resources/views/app.blade.php` (the view Inertia
renders into on Laravel) the project has; with none, or several layouts, the attributes
are printed as a step by hand. A components' library reads the direction from a provider, not from
`dir`, so `--rtl` MUST give it one too. Where the index of the design system's registry lists an
item named `direction` for the project's framework and base (for the framework's one base where
the project names none), `init` MUST install it with the design system, and MUST put its
`DirectionProvider` around what `<body>` holds, with `direction="rtl"` and its import by the
project's alias, only where all of this holds: the root document is a script, not a server's entry,
of an app whose framework hydrates the document it renders (it lists Next.js, vinext, TanStack
Start, or React Router's or Remix's packages); the document has one `<body>` with a closing tag,
which holds `{children}`, `{props.children}` or an `<Outlet>`; nothing else in the file names
`DirectionProvider`; and the provider's own module shows that it takes `direction` (it declares an
optional `direction` prop, or passes on, under that name, the `DirectionProvider` of Kirana
Primitives or Base UI). Where the root document is a static HTML page, a script fills it, so the
provider MUST go around what that script renders instead, with the same attribute and import, only
where all of this holds: the page loads exactly one module script by `src`, a JSX file of the
project, from the page's folder; that script imports `react-dom/client` and does not name
`hydrateRoot` (what a server rendered would be hydrated around a provider the server never had); it
has one `.render(` call, whose argument is one JSX element; nothing else in the file names
`DirectionProvider`; and the provider takes `direction` as above. It goes inside `<StrictMode>` or
`<React.StrictMode>` where that element is the whole argument and holds something, else around the
argument. A provider already in `<body>`, or in what the script renders, MUST be left as it is, its
`direction` set where it is a literal that says the other direction. Anywhere else the edit MUST NOT
be made: a
step by hand names the element to write (`<DirectionProvider direction="rtl">`, or one given a
locale where the provider's module shows it takes a locale, which is the project's to choose), its
import and the installed file. Without such an item the step names the project's base's library
and the registry's `DirectionProvider` (`ui add direction`), or the library by no name without a
base. A project whose scripts render the provider already is told nothing. `--no-pointer` and
`--no-rtl` take the attributes off, and `--no-rtl` MUST set a provider written this way to
`direction="ltr"`, which stays in place; a flag given with
its `--no-` exits 2. Neither is written to the `ui` settings: no later command rewrites an item for
them, so `<html>` stays the one place that holds them. `--workspace <folder>`, a package
of the workspace from its root (the folder whose `package.json` has `workspaces`, or that holds
`pnpm-workspace.yaml`), MUST make that package the project, for an app that is not the root (D-129):
the package gets Kirana's configuration, the `ui` settings with aliases from its `package.json`
name (`<name>/components` for `ui` and `component`, `<name>/lib`, `<name>/hooks`), `paths` from
`<name>/*` to `./src/*` in its tsconfig (one with the app's `jsx` and `jsxImportSource`, read with
what the app's tsconfig extends, when it has none), the design system's files, packages and
lockfile, the core its files import, and the check; the app gets Kirana's own setup and its
packages, `ui.workspace` and the configuration spread in its `kirana.config.*`, the same `paths`
to the package's source in its tsconfig with Vite
told to read them, and the stylesheets, the fonts with their packages, and the `<html>` styles and
attributes. A tsconfig a framework writes again (under `.nuxt`,
`.svelte-kit`, `.astro`, `.output` or `node_modules`) MUST NOT be edited, for the entry is gone at
the next `nuxt prepare` or `svelte-kit sync`: a Nuxt app MUST get the package as `alias` in its
`nuxt.config.*` instead (`"<name>": fileURLToPath(new URL("<path>/src", import.meta.url))`, with the
import), which Nuxt writes into `.nuxt`'s tsconfigs and gives Vite, an alias of that name already
there left as it is. Nuxt type-checks that configuration with no `types`, and neither Nuxt nor its
starter brings Node's, so where `init` writes the alias and neither the app's `package.json` nor the
workspace root's lists `@types/node` in any dependency field, the app MUST get it for development
with its other packages, by name alone as Next.js's `@types/node` is, and a step by hand that gives
the alias MUST name it beside the import. Outside Nuxt, the step MUST be reported by hand, naming
the generated file. A stylesheet listed in a configuration the framework resolves itself (Nuxt's `css`) is
named from the app's root, `~~/` and the path to the package's file, not by the alias: Nuxt resolves
the list without it, and imports each entry from `.nuxt/`, where a relative path does not reach. Where either tsconfig's `include` takes scripts only, the framework's `.svelte` or
`.vue` files are added to it, as a single app's are, since Vite resolves the aliases in no file it
leaves out. What the app gets is reported with `app: ` before it. In an app whose
`ui.workspace` names a package already, `init` works on that package, and a `--workspace` naming
another stops it (exit 2). `add`, `update` and `preset` run in such an app work on the package as
well; the fonts `add` and `preset` install are imported in the app, their packages (and `update`'s)
are installed there with the app's package manager, and `preset` sets the app's `<html>`.

**KRN-DX-030** — `kirana-style ui outdated [item…]` and `ui diff [item…]` MUST read each installed
item (every one in the lockfile by default) again from its registry, place it as installing it now
would write it, for the framework and base the lockfile records, and compare each file by the
lockfile's hashes: the registry changed, added or removed it (`source`), and the project changed
or removed it (`written` against the file), or only reformatted it (its code's hash, `code`, else the
code of what installing writes now when that is exactly what was written), which is not a
change. `outdated` lists the items whose version or files
changed, saying when files changed under the same version, which updating refuses, and exits 1 when
one did. An item is one document for every framework and base and has one version, so a change to
another framework's files moves it: an item whose version changed while every file of it here is as
the registry has it, and whose packages and items the project already has, is not behind.
A file the item gives the project (`owner: "project"`) is no installed file: neither command reads
it, and an item is not behind for one the project changed or deleted. `outdated` counts such items in one line and does not exit 1 for them. `diff` shows, for each file either side changed, the lines between the project's file and
what installing the item now would write.

At a workspace's root, with neither a configuration at or above it nor a lockfile in it, `outdated`,
`diff`, `update`, `remove` and `preset` MUST work on the one project below it that has a lockfile,
read through the app that names it in `ui.workspace` when one app does, and print that project's
folder first (`in packages/ui`). Several with a lockfile stop the command with their folders: exit 2.
Only a configuration beside a lockfile, or one that writes `workspace`, is loaded to find it.

**KRN-DX-031** — `kirana-style ui update [item…]` (every outdated item by default) MUST write each
file the registry changed or added, and delete each it removed, where the project left the file as
it was installed or only reformatted it; keep each file the project changed that the registry did not; and, where both
changed a file, stop before writing anything, unless `--overwrite`, which takes the registry's. An
item whose files changed under the same version MUST be refused (KRN-DX-025). The items an update
newly needs are installed with it, the lockfile records the new versions and hashes, and what was
written is checked as `add` checks it. For an item whose new version changes nothing in the project
(KRN-DX-030), `update` records the version and writes nothing. A file an updated item gives the
project (`owner: "project"`) is written where the project lacks it and left where it has one; a
version that gives the project such a file it lacks, or one the lockfile records as installed, is a
change in the project, and the file leaves the lockfile as it stands. `remove` leaves such a file. `kirana-style ui remove <item…>` MUST refuse an item another
installed item needs, as its registry has it now; otherwise it deletes each file of the item the
project left as installed or only reformatted, keeps the rest, and drops the item from the lockfile. For these commands,
`outdated` and `diff`, a name alone names the one installed item of that name, else `@kirana`'s.

**KRN-DX-032** — `kirana-style ui preset <code>` MUST change a project's design: the code decoded
with the installed design system's preset layouts (its first letter names the layout, the rest is a
base-62 number holding one index per field from bit 0, an index past a list's end reading as its
first value), the result written to `ui.design`, with the `framework`, `base` and `iconLibrary`
fields to their own settings; the design's axes set as attributes on `<html>` in the root document,
found as `init --pointer` finds it, beside a font's import where one file takes both; and every
installed item placed again for the new design, as `update` writes it, on the base `ui.base` names,
else the one the lockfile records where the framework is the same: a file the project left as
installed is replaced, one it changed stops the command unless `--overwrite`, and the lockfile
records the new design and hashes. The items the new values name in their axis's `items` that are
not installed MUST be installed as `add` installs them, a font's stylesheet imported; an installed
one no value names any more is reported for `ui remove`, not removed. The packages the icon library
the code names has for the project's framework (KRN-DX-033) MUST be installed where the project does
not list them, whether or not a file draws from them, and those of the library it replaces MUST be
named for the project to remove where it lists them and no script, as `preset` leaves the project,
imports them. `init --preset <code>` starts a project with a design, installing the items its values
name and its icon library's packages; where no preset names a library, `init` MUST install those of
the project's `ui.iconLibrary` when the design system has `design.iconPackages`, and none otherwise.
In a workspace (D-129) both the package and the app get them. A `--framework` or `--base` naming
another framework or base than the code carries MUST stop it before anything is written (exit 2),
naming the code's and the flags' and asking for a code for the flags' or no flag. A framework
the code or `--framework` names that is not the one the project's packages name, when they name one,
MUST stop `init` the same way, and a code for another framework than the project's (its
`ui.framework`, else its packages') MUST stop `ui preset` with exit 2, nothing changed: either would
place one framework's code into the other's project. `--pointer`, `--rtl`,
`--no-pointer` and `--no-rtl` MUST act as `init`'s on the same document, each attribute the tag has
replaced in place (bare, quoted or a JSX expression), never doubled; without them the tag keeps
what it has. `--rtl` MUST give the direction provider as `init` does, installing the registry's
`direction` item where the lockfile has none. What was written is checked as `add` checks it, unless `--no-check`.
`--dry-run` writes nothing. Exit 1 for a code no layout reads or a project without a design system
installed, 2 for an unknown option, settings it cannot use or a code for another framework.
`init --base <base>` in a project whose settings have `ui` and whose lockfile records an item, with a
base other than `ui.base`, MUST switch the project's base rather than leave it to an edit by hand:
`ui.base` set, every installed item placed again for the base as `preset` places it, the base's
packages installed, those only the old base needed named for the project to remove, and the
lockfile recording each item's base; it takes `--dry-run`, `--overwrite`, `--no-check` and
`--no-format`, and any other flag exits 2. The root document, and the script that imports
Kirana's stylesheet, are looked for in the folder a Vite configuration names as its `root` (a string
`root: "viewer"`) when it names one, not elsewhere in the project.

**KRN-DX-033** — `ui add` and every command that places an item MUST draw each icon placeholder
in React, Vue, Svelte, Solid and Angular markup with the project's icon library (D-126). In React,
Vue and Solid markup (`<IconPlaceholder … />`) and Svelte's, it becomes the library's own component
where the library has a package for the framework, every other attribute kept, its import added and
the placeholder's dropped (an import whose module names the placeholder, or that imports only
`IconPlaceholder`). A Hugeicons icon MUST be imported from its own module of
`@hugeicons/core-free-icons` (`…/Search02Icon`) and not from the package's root, a short name
(`SearchIcon`, which has no module) from the one it names (`…/Search01Icon`); a name that does not
end in `Icon` stays a named import from the root. In Angular markup (the `iconPlaceholder` directive on an `<svg>` in a component's
template), Lucide's icon MUST become `@lucide/angular`'s component on that `<svg>`
(`<svg lucideSearch>`, `Lucide` and the placeholder's name without its `Icon` suffix), added to the
component's `imports` and imported, when the package's declarations at the version the release pins
export it, read once per install. Where the library has no package, for Tabler, Hugeicons,
Phosphor and Remix Icon in Angular markup, and for a Lucide icon `@lucide/angular` lacks or one
outside a component's decorator, the element MUST become an inline `<svg>` drawn as the library's
package draws it, its other attributes kept, from the library's own published data at the version
the release pins, read once per install over the network: at most eight requests at once, each
answer and its body within one deadline (30 seconds by default), and a request that met a network
error, a timeout, a 429 or a 5xx made again up to three times in all with a growing wait (half a
second, then a second), never after a 404; one that still fails stops the command, naming its
address and the attempts; the directive and its entry in the
component's `imports` are dropped where no placeholder is kept, and the file MUST carry the library's
notice (its name, home, licence and copyright) in a comment. An Angular part drawn on its host names
the placeholder in its decorator's `host` (`host: { iconPlaceholder: "", lucide: "…", … }`): it MUST
be drawn inline in every library, the decorator made a `@Component` whose `template` is the icon's
shapes in Angular's SVG namespace (`<svg:path … />`) and whose `host` carries the icon's `<svg>`
attributes but those it already sets, in place of the placeholder's entries; such a part with a
`template` of its own stops the command. A placeholder that names its icons at run time (a spread, a
`v-bind` object, a bound name such as `:lucide` or `[lucide]`, the placeholder used as a value such as
`h(IconPlaceholder, …)`) MUST stop the command unless its item, or the base it is in, lists the
placeholder's item (`icon-placeholder`) in its `registryDependencies`, which keeps it as written with
its import. A placeholder in a comment is left as it is. An icon the pinned data does not have stops
the command before anything is written. `ui build` and `ui validate` MUST refuse a range in
`design.iconPackages` for a package no icon library has; a command that installs MUST NOT, since the
registry's release may know a library the project's does not. A project that lists `@solidjs/web` is
on Solid 2, whose packages are not Solid 1's: Lucide's is `@lucide/solid`, and Tabler, whose Solid
package has Solid 1 as its peer, is drawn inline.

**KRN-DX-034** — `kirana-style ui build [registry.json] [--out <dir>]` MUST build a registry from its
source (D-127): the item schema's items, each file named by the path it is read from (a string, or
`{ source, type?, path?, target?, owner? }`, `owner` written to the item as given), its type from its deepest folder that names one (`ui/`, `lib/`,
`hooks/`, `components/`, `blocks/`, `pages/`) unless given, and its path what follows that folder.
Each file MUST be read, each relative import of another of the registry's files written as
`@/registry/<type>/<path>` (or `./<name>` for a file of the same type and folder), the item holding
that file added to the importing item's (or base's) `registryDependencies` (not the
`icon-placeholder` item for the placeholder's own import, which installation drops), each
package it imports
added to its `dependencies` at the range the item (or base) names, else, for a base's files, the
range `bases/<framework>-<base>/package.json` gives, else the registry's `package.json`
(a workspace `catalog:` or `catalog:<name>` read from the nearest manifest above with catalogs; a
`workspace:` range, which no project outside the workspace can install, written as a package manager
publishes it: `*`, `^` and `~` with the version of the package linked there, a range after the
protocol as that range, and any other form, or a package that is not linked or has no version, a
package without a range), the
framework's own packages and Kirana's left out; a package the item's shared files import MUST go into
the item's `dependencies` when every base of the item takes one range, else into each base's; its line endings made `\n` and its hash taken. The source's `name`,
`homepage`, `defaultBase` and `requires` MUST be written into the index. With `--share`, an entry
equal to an earlier one of its map by base MUST be written as that one's key where the key is shorter
(KRN-DX-021); without it every entry is written in full. The source MAY itself name a base beside
another, which is then built from that one's files. Every item, then the index
once the items are valid, MUST be checked as `validate` checks it, and `<out>/<name>.json` and
`<out>/index.json` written (`public/r` by default), nothing at all when a problem is found (an
import of no file of the registry or of no item, a package without a range, a missing file, an item
named `index`, a default base or a runtime for a base no item has, an icon placeholder `ui add` cannot
draw for some library, reported at its source's file and line): exit 1. Exit 2 for a
malformed command. `validate` MUST report an item's icon placeholders the same way, at each file's
content and line.

Where the source's folder holds a lockfile (KRN-DX-025) that records installed items, `ui build`
MUST build on them (D-141). It reads the folder's settings as KRN-DX-026 reads a project's, and
places each recorded file by the aliases: under the deepest folder an alias of `ui.aliases` stands
for (shadcn/ui's by default, each resolved through `tsconfig.json`), its type that alias's and its
path what follows the folder; two types that share a folder give the first of `ui`, `lib`,
`component`, `hook`, `page`, and a file under no alias has no place. An import of a placed file
MUST be written as an import of the registry's own file is, whether the source names it by a
relative path, by the project's alias for its type (`@/components/ui/kbd`) or as
`@/registry/<type>/<path>`, and the item the lockfile records the file under MUST be added to the
importing item's (or base's) `registryDependencies` by its full name (`@kirana/kbd`), which
KRN-DX-028 installs from that namespace's registry. The placeholder's own import adds no item here
either: installation drops it, whichever registry's `icon-placeholder` it names. An alias import of
a file nothing installed is left as written, as before. A lockfile or settings that cannot be read MUST stop the build before
anything is written: exit 1. A source built through `buildRegistry` takes what is installed as an
argument (`installedFrom`). The `--installed` check still skips an item that needs another
registry's.

With `--installed`, or `--item <name>` or `--on <framework>[/<base>]` (each repeatable or a comma
list, limiting it), `ui build` MUST also check each built item as `ui add` installs it (D-110),
before anything is written: for each framework and base the item lists (each one the registry has,
for an item that lists none), the files `ui add` places, planned as KRN-DX-028 plans them, with the
registry's first `design-system` item before the item and every item they need, read from the build
and never fetched, in a project of their own in a folder made under the source's directory and
removed afterwards. The project's `tsconfig.json` maps `@/` to `src/`, its aliases are shadcn/ui's,
its `package.json` lists the framework (on Solid 2 where the index's `requires` names `solid2` for
the base), and its `kirana.config.ts` spreads the design system's `setup.config`. Each project MUST
be compiled with `kirana-style check` from its root, as `ui add` checks what it wrote, a project
whose files are those of one compiled already not again; the packages its files import resolve
from the registry's directory upwards, and one not installed there is the engine's
`unresolved-import`. Each is planned with `ui.design` unset, with `ui.allDesigns`, for each value of
each axis an item of the project is flattened for, and for each value of each of the item's own
`flattened.axes`; `--as-written` keeps the first alone. Icons are drawn with Lucide, without its
data. Each error and warning (not an info, nor a design system's `relation-unused`) MUST be
printed once, with the item whose file it is in (and the item installed, when another), the file
from the project's root with its line and column, its code and name, and each framework, base and
design it was found in (none where it was found in every design checked); an install that stops is
an error of the item installed, and an item needing another registry's item is skipped and said.
An error stops the build with exit 1. `--namespace <@ns>` names the registry as its items name one
another in full (`@registry` by default). `@kirana-style/registry` MUST export the check as
`checkInstalled(items, options)`, and a finding's line as `installedLine(problem)`. An option that
is `undefined` MUST be one left out, at runtime and in the types (under
`exactOptionalPropertyTypes` too), for every options object the functions of
`@kirana-style/registry` and `@kirana-style/compiler` take: a caller hands on a value that may not
be set as it has it.

**KRN-DX-035** — `kirana-style ui mcp` MUST be a Model Context Protocol server over stdio (D-128):
each line of stdin a JSON-RPC 2.0 message, each answer one line of stdout, nothing else written
there, with no dependency beyond the package. It answers `initialize` (the revision the client asks
for when it speaks it, else its newest; the `tools` capability), `ping`, `tools/list` and
`tools/call`; a notification is not answered; malformed JSON is `-32700`, a message that is not a
request `-32600`, an unknown method `-32601`, an unknown tool or arguments that are not an object
`-32602`. Its tools, each reading the project's settings afresh: `list_registries` (each namespace
and URL template, never its headers, and the project's folder, framework, base and icon library),
`search_items` (as `ui search`; an empty query is every item), `view_items` (as `ui view`),
`get_item_files` (an item's files with their content) and `get_add_command` (the `ui add` command).
A tool that fails answers with its message and `isError`. It writes nothing to the project. Exit 0
when stdin ends, 2 when given an argument.

The project is the one every `ui` command reads from the folder the server started in. With no
`kirana.config` at or above that folder and folders below it that have one (a workspace's root,
where an assistant's server list is), it MUST be the app among them whose `ui.workspace` names a
package (D-129), else the only one; several MUST stop every tool with their names.
`get_add_command` MUST give the command as that folder runs it: `vp exec`, or `vp -C <folder> exec`
from outside the folder `ui add` runs in, where the project, its app or the workspace's root lists
Vite+; else the package manager's own, after `cd <folder> &&` from outside it.

`search_items`, `view_items` and `get_item_files` MUST answer for the project's framework and base
where it has them: a search without the items that have markup but none for them, a view and the
files with that markup only. `framework` and `base` ask for others, `all` for every one; the
project's base is taken only with the project's framework. An item with markup and none for what
was asked MUST be said with what it has: an error from `get_item_files`, a line in `view_items`.
`search_items` MUST page its results (`limit`, 50 by default, and `offset`), with the scope it
answered for, the `total` and, while more remain, the `next` offset.

**KRN-DX-025** — The lockfile MUST be `kirana-style.lock.json`, at the project's root:
`{ lockfileVersion: 1, items }`, each item by `@namespace/name`, with the registry template it came
from, its version, the framework and base, the builds it was flattened for (`style=vega`, or several:
`style=vega, base=base, baseColor=stone`, `base=` naming a build for the base alone), and for
each installed file, by its path in the project, the hash of the registry's content (`source`), of
what was written (`written`: the project's own text where `add` kept a file it only reformatted), and,
for a file whose kind has one, of its code with formatting set aside (`code`). A file an item gives
the project (`owner: "project"`) is not an installed file and has no entry. A changed
`source` under the same version MUST be refused; `source` and `written` tell a registry's change from
the project's own edit, and `code` a reformatted file from a changed one. A lockfile without `code`
hashes, as earlier releases wrote, MUST still be read.

## Lint

**KRN-DX-009** — Lint rules MUST ship as `@kirana-style/eslint-plugin`, an ESLint-compatible plugin that Oxlint
loads through `jsPlugins` and ESLint loads through flat config (D-031):

- Rules read the Driver's inspection API; they never re-implement validation. The package pins the exact
  `@kirana-style/compiler` version it was released with.
- The project is inspected once per lint run, then rule visitors only look up results. Its project-wide
  diagnostics are read once per session while each file is linted as the session checked it; a file
  linted with other text (an editor's unsaved buffer) or changed on disk since is compiled again and the
  project-wide diagnostics read again, so the edit counts.
- **FACT:** Oxlint's JavaScript plugin support is documented as alpha
  ([Oxlint JS plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins.html)); the plugin also works
  under ESLint so teams are not blocked on it.

| Rule                               | Config      | What it does                                                                                                                                                                        |
| ---------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kirana/diagnostics`               | recommended | Reports every compiler diagnostic at its span (warnings and errors by default), so a lint-only CI still sees them; a template's anchors count.                                      |
| `kirana/sx-last`                   | recommended | A forwarded `sx` should be the last entry of an `sx` array or `props()` call so callers can override; other handed-down values may follow. Autofix.                                 |
| `kirana/no-conflicting-props`      | recommended | `className` or `style` next to a `{...props()}` spread on one element: JSX keeps one of them.                                                                                       |
| `kirana/override-keeps-conditions` | recommended | A plain `sx` value for a property the component sets under a structural condition, which keeps winning there. Suggestions: the same condition, or `{ "*": null, base }`.            |
| `kirana/no-classname-on-sx`        | recommended | `className` given to a project component that reads `sx` and does not spread its props.                                                                                             |
| `kirana/no-unused`                 | recommended | A module-local style handle or recipe option nothing applies. Not in Vue, Svelte or Astro files, whose templates the linter does not see.                                           |
| `kirana/no-dark-variant`           | recommended | A `prefers-color-scheme` condition in a style, or a Tailwind `dark:` class in a class or `sx` string: dark mode the page's chosen mode never reaches.                               |
| `kirana/sort-properties`           | strict      | Canonical property order (layout → box → typography → visual → other → custom properties → blocks); conditional values `base`, then ladder step 3's classes weakest first. Autofix. |
| `kirana/prefer-token`              | strict      | A literal equal to a token's value suggests the token, with its import.                                                                                                             |
| `kirana/finite-bridge`             | strict      | A bridged value only ever called with a few literals in its file suggests variants instead.                                                                                         |
| `kirana/no-class-helpers`          | strict      | An import of `clsx`, `classnames`, `tailwind-merge` or `class-variance-authority`: joined class strings do not merge.                                                               |
| `kirana/restricted-properties`     | off         | A property, or a literal value of one, the project's options rule out (`{ float: { reason }, display: { values } }`). Matched as written; tokens pass.                              |
| `kirana/use-logical-properties`    | off         | A side or corner of the inline axis written physically (`marginLeft`); suggests the logical property (`marginInlineStart`). Never an autofix (D-093).                               |

The candidate rules were decided at M3 (D-063): unused handles and variants are `no-unused`, a
`className` reaching an `sx` component is `no-classname-on-sx`; restricted overrides are a type-level
feature, not a rule, and the contextual-rule report stays in the codemod. The project root is the
nearest `kirana.config.*` above the linted file, or `settings.kirana.root`. Results are identical under
Oxlint and ESLint, reports and fixes alike (`npm/eslint-plugin/test/parity.test.ts`). In a Vue, Svelte
or Astro component, Oxlint hands a rule one script block and ESLint's component parsers
(`vue-eslint-parser`, `svelte-eslint-parser`, `astro-eslint-parser`) the whole file; each script block
is compiled as its own module either way and reported at its place in the file. The two rules
marked `off` encode a project's own policy and are in neither preset (D-093).

**Biome.** `@kirana-style/biome-plugin` MUST carry, as Biome GritQL plugins, the rules that need no compiler:
`sx-last`, `no-conflicting-props`, `no-dark-variant`, `no-class-helpers` and `use-logical-properties`, with
`recommended` and `strict` presets that mirror the ESLint configs (D-079); `use-logical-properties` is in
neither, as in ESLint. A GritQL plugin matches syntax only — it cannot read the
Driver or another file — so the compiler-backed rules reach a Biome project through `kirana-style check --format
github --max-warnings 0` in CI and the language server in the editor. The plugins report what their ESLint
originals report, line, column and message (`npm/biome-plugin/test/biome.test.ts`); they match the
documented local names (`styleProps`, `css`, `recipe`, `media`) rather than resolving imports. The sx-last
reorder is an ESLint autofix only. **FACT:** Biome's GritQL grammar may change between releases
([Biome GritQL](https://biomejs.dev/reference/gritql/)); the tests pin the version.

## Design system export

**KRN-DX-017** — `kirana-style export [paths] [--out file]` MUST print the project's design system as JSON
(D-080): `schema` (1), the engine version and class prefix; every token with its identity, value, both
halves of a `light-dark()` pair or a per-mode value, whether it is a variable, and `file:line`; each
exported theme with its class and the tokens it overrides; each exported recipe with its slots, variant
groups and options in declaration order, defaults and compound count; every relation with the files that
declare, anchor and read it; and the exported keyframes, `positionTry` and `viewTransition` names. Origins
are project-relative; no source text is included; every list is sorted. The exit code follows `check`.
Each token also names its package, so two packages' groups of one name stay apart (the
`token-namespace-shared` info points such a pair out when the project uses both).

With `--definitions` it MUST also give what each exported `css()` handle (and each one inside an exported
object) and each part of each exported recipe evaluates to (D-096): its entries in merge order, each with
its property, value (`null` for a removal), conditions by kind, target, the tokens it reads (constant
ones included) and the token it assigns by identity, the keyframes it names and its class; the object
keys down to it in the order they were written and its value as the source spells it (D-106); and the
relations it anchors.
`Driver.export()` returns the same JSON from code.

## Agent skills

**KRN-DX-018** — The repository MUST ship agent skills in `skills/` at its root, in the format the
`skills` CLI installs (`npx skills add`): `kirana` (writing and fixing styles), `kirana-system`
(building and publishing a design system: libraries and registries) and `kirana-migrate` (from Tailwind,
StyleX, styled-components, Emotion or CSS Modules) (D-078). Each `SKILL.md` keeps the rules, the commands that check the work — `kirana-style export`,
`check`, lint, `trace` — and an index of its `references/`, where the detail goes: an agent reads a
`SKILL.md` whole before it writes anything. The diagnostics and lint
references are generated from the compiler's source by `apps/docs/scripts/generate-skills.ts`, which
fails on a diagnostic without a stated fix, on a broken reference or docs link, on a "rule N" that
names no rule of its skill, and on a `SKILL.md` over 12 000 bytes; the script can list a skill as
still to be split, and lists none. CI runs it with `--check`.

## Formatter

**KRN-DX-010** — Kirana MUST NOT ship a formatter. Source is formatted by Oxfmt or Prettier; rewritten
output is formatted by whatever the host does with transformed modules. Property ordering is a lint
autofix (`kirana/sort-properties`). The conformance suite includes a check that Oxfmt and Prettier output
of Kirana fixtures compiles to identical CSS.

## Browser devtools (later)

**KRN-DX-012** — After 1.0, a browser extension MAY map class names back to source spans using development
names and a build-time name map, showing for a selected element its atoms, their layer and ladder bucket,
and the source that produced each. It is not part of the feasibility phase.
