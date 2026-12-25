# Editor support
Source: https://kirana.style/docs/tooling/editor

<!-- ::editor-banner -->

Object styles move the CSS out of the markup: you read `sx={styles.card}`, not a
class list. The Kirana language server brings it back where you are reading, and
answers questions a class list never could: **which value wins, and why**.

It is `kirana-style lsp`, a command of the compiler you already installed. It runs on the
same compiler session as your build, so what the editor tells you is what the build
does, never an approximation of it.

## Light through every line of your styles

A Tailwind class list shows what an element gets; object styles hid it. The
language server puts it back on every line, coloured by kind, and answers the rest
on hover. Pick a feature to see what it shows: every picture is the server's real
output for one file.

<!-- ::editor-showcase -->

## Pick your editor

- [VS Code](https://kirana.style/docs/tooling/editor.md#vs-code-and-its-forks): Extension
- [Cursor](https://kirana.style/docs/tooling/editor.md#vs-code-and-its-forks): VS Code extension
- [Windsurf](https://kirana.style/docs/tooling/editor.md#vs-code-and-its-forks): VS Code extension
- [Antigravity](https://kirana.style/docs/tooling/editor.md#vs-code-and-its-forks): VS Code extension
- [Zed](https://kirana.style/docs/tooling/editor.md#zed): Extension
- [Neovim](https://kirana.style/docs/tooling/editor.md#neovim): vim.lsp.config
- [Helix](https://kirana.style/docs/tooling/editor.md#helix): languages.toml
- [Any LSP editor](https://kirana.style/docs/tooling/editor.md#any-other-editor): kirana-style lsp over stdio

Every editor runs your project's own `node_modules/.bin/kirana-style lsp`, from the
`kirana-style` package. Upgrading Kirana upgrades the editor with it; there is no
extension version to keep in step. A project still on 0.1.0 has `kirana` there
instead, and the extensions find that too.

### VS Code and its forks

VS Code, Cursor, Windsurf and Antigravity take the same extension. It finds the
server in your project, walking up to a monorepo's root, and starts it for
TypeScript, JavaScript, Vue, Svelte, Astro and HTML files (HTML for Angular
templates).

Install **Kirana** from the
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kirana-style.kirana)
in VS Code, or from [Open VSX](https://open-vsx.org/extension/kirana-style/kirana)
in Cursor, Windsurf, Antigravity and VSCodium: search "Kirana" in the
Extensions view. In a remote workspace (WSL, SSH, a container), install it on
the remote side, where your project and Node.js live.

If your project has no `node_modules/.bin/kirana-style` (a checkout of Kirana itself,
say), point the extension at a binary or script:

```json
{ "kirana.server.path": "packages/kirana/npm/cli/bin/kirana-style.ts" }
```

A relative path is resolved against the workspace folder; a `.js` or `.ts` path
runs with `node` (22.18 or later).

### Zed

The Kirana extension registers the server for TypeScript, TSX and JavaScript, for
Vue, Svelte and Astro components once Zed's extensions for them are installed, and
for HTML in Angular templates.
Until it is published, add it with **zed: install dev extension** from
`packages/kirana/editors/zed`.

It finds the server in this order:

- the binary named in Zed's settings, below;
- the project's own, when the `package.json` of the folder Zed opened lists
  `kirana-style`;
- a `kirana-style` on `PATH`.

Zed does not let an extension look inside `node_modules`, so in a monorepo whose
root does not list the package, name the binary in the settings:

```json
{
  "lsp": {
    "kirana": {
      "binary": { "path": "/path/to/kirana-style", "arguments": ["lsp"] }
    }
  }
}
```

### Neovim

Neovim 0.11 and later:

```lua
vim.lsp.config("kirana", {
  cmd = { "node_modules/.bin/kirana-style", "lsp" },
  filetypes = {
    "typescript", "typescriptreact", "javascript", "javascriptreact",
    "vue", "svelte", "astro", "html",
  },
  root_markers = { "kirana.config.ts", "kirana.config.js", "kirana.config.json" },
})
vim.lsp.enable("kirana")
```

### Helix

In `languages.toml`:

```toml
[language-server.kirana]
command = "node_modules/.bin/kirana-style"
args = ["lsp"]

[[language]]
name = "tsx"
language-servers = ["typescript-language-server", "kirana"]

[[language]]
name = "vue" # and "svelte", "astro", "html"
language-servers = ["vuels", "kirana"]
```

### Any other editor

Run `kirana-style lsp` in the project, at its root or in any folder under it, and
connect over stdio. It runs beside the TypeScript server and answers styling
questions only: property names, and a token group's keys once you have typed its
name, are TypeScript's, through `@kirana-style/core`'s types.

### What each feature needs

With `kirana-style` in the project and the server running, hovers, diagnostics, quick
fixes, colours and navigation work with no setting. The rest needs one thing more:

| Feature                                                                       | What it needs                                                                     |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [Inline summary](#inline-summary)                                             | Inlay hints on in the editor, as below.                                           |
| Counts above `css()`                                                          | Code lenses on in the editor, as below.                                           |
| Convert Tailwind classes to `css()`                                           | The [scales preset](https://kirana.style/docs/reference/config.md#presets) in `kirana.config.ts`.        |
| Completion in `sx="…"` strings                                                | The same preset, or a [grammar](https://kirana.style/docs/reference/config.md#utilities) of your own.    |
| [Server templates](#server-templates)                                         | The [`classes`](https://kirana.style/docs/reference/config.md#classes) setting of `kirana.config.ts`.    |
| [Vue, Svelte and Astro](#vue-svelte-and-astro)                                | The editor's own extension for the framework, so it knows the file's language.    |
| [Style Inspector](#style-inspector-vs-code), compiled CSS, explain precedence | VS Code or one of its forks.                                                      |
| [Style Fold](#style-fold-vs-code)                                             | VS Code or one of its forks, with `kirana.fold.enabled`, which is off by default. |

VS Code shows inlay hints and lenses by default, and cuts a hint at 43 characters.
These settings show the whole summary, in a fork that hides hints too:

```json
{ "editor.inlayHints.enabled": "on", "editor.inlayHints.maximumLength": 0 }
```

Zed, Neovim and Helix start with inlay hints off. In Zed's `settings.json`, which
turns the lenses on as well:

```json
{ "inlay_hints": { "enabled": true }, "code_lens": "on" }
```

In Neovim, beside the configuration above:

```lua
vim.lsp.inlay_hint.enable(true)
vim.lsp.codelens.enable(true) -- the counts; Neovim 0.12 and later
```

In Helix's `config.toml`:

```toml
[editor.lsp]
display-inlay-hints = true
```

### An editor in a web page

A playground or a web IDE runs the same server in the page, on the in-memory
project the browser engine compiles. `project.language` takes the requests an
editor sends over LSP, as objects, and hands back what the server answers:

```ts
import { createProject } from "@kirana-style/compiler-browser"

const project = createProject({ files: { "src/Card.tsx": source } })
const hints = project.language.request("textDocument/inlayHint", {
  textDocument: { uri: project.language.uri("src/Card.tsx") },
  range: { start: { line: 0, character: 0 }, end: { line: 999, character: 0 } },
})
```

The answer holds the hints in `range`, as an editor asks for the lines it shows; a
request without one gets the whole file's.

The server starts on the first request, and every file the project writes reaches
it as an editor's change would.

A playground that shows what a site ships asks for `production()`: the project's
files compiled as a production build compiles them, in a session of their own, with
[dense names](https://kirana.style/docs/building/output.md#dense-names), the stylesheet minified and the
tokens nothing names left out. `transform` and `stylesheet` keep the readable
names, so the page can show both.

```ts
const { modules, stylesheet } = project.production()
// modules["src/Card.tsx"]: the code with dense class names, which `stylesheet` defines
```

## What you get

### The style card

Hover an element's `sx`, a `css()` call or a recipe and you get its card, laid out
the way you read a style:

- **What it is**: the expression (`styles.card`) and the handles it merges, each a
  link to where it is defined, as in `Merges 2 handles: base + wide if on`.
- **The box model**, drawn as DevTools draws it: margin, border, padding and
  content nested, each side's value on its side, the content's size and layout in
  the middle, the corners rounded by the border radius.
- **Resolved**: every property that applies, in source order within layout, box,
  size, colour, type, border, effects and motion, with `rem` in pixels, the token
  a value reads, and a swatch for each colour, split light and dark for a pair. A
  shorthand that sets longhands it does not write reads as the shorthand:
  `background: red` is one row, not the nine longhands it compiles to.
- **When**: the values that depend on a breakpoint (`md`), a state (`:hover`), a
  pseudo-element, or a guard in the `sx`, shown as `if on`.
- **Compiled CSS**: the rules the stylesheet carries, with their size.

A large recipe can run to hundreds of conditional values and rules: the card shows
the first 32 of each and counts the rest, with a link to the Style Inspector, which
lists them all.

Hover a **property** or its value instead and you get its rules, cut at 32 as in
the card, and its entries in precedence order, with the ladder step that put each
one where it is: the answer [`kirana-style trace`](https://kirana.style/docs/tooling/cli.md) gives on the
command line. The longhands a shorthand sets without writing them are named on
one line under the rules, not given a rule each. Below them are its `rem` values
in pixels, the tokens it reads with their values in both colour modes, and a link
to the property's page on MDN. A key no rule is written for, such as a recipe's
`variants`, a variant's name or one of its options, shows the card. Hover a
**token** for its value in both colour modes, in pixels for a length and as a
swatch for a colour, with a link to its entry in `defineTokens` and whether a
theme can reassign it.

A token is the same written with brackets (`space[4]`, `color["ink"]`) or under
another name, whether the import renames it or a module on the way re-exports it
(`export { space as spacing }`), for hover, go to definition, references and its
swatch.

VS Code draws the box model as a picture in your theme's colours, with the
properties beside it, each property name in its group's colour: layout blue, box
green, size cyan, colour orange, type yellow, border purple. Other editors show the
same card with a text drawing and the properties below it.

### Inline summary

At the end of every element's line, a muted hint says what it ends up with, in the
vocabulary of a class list: `▦ grid · gap 1rem · p 1rem · m 0.5rem 1rem · +4`.
Hover the hint for the card.

- The mark is the layout: `▦` for grid, `⇶` for flex.
- Margin and padding read as their shorthand, and so does a shorthand that sets
  longhands it does not write: `background red`, not nine longhands.
- A value under a guard leads with it: `on: p 2rem`.
- A `{...props(a, b)}` spread is summarised too, from the handles it names.

In VS Code each part is coloured by its group, as the card colours properties:
layout blue, box green, size cyan, colour orange, type yellow, border purple. There
is no red, which reads as an error, and the colours are your theme's own. Kirana's
icon leads the hint; `kirana.inlayHints.icon` and `kirana.inlayHints.opacity` tune
it. Other editors show it in the hint colour.

Above each `css()` and `recipe()`, a code lens counts declarations, conditional
entries and bridged values, and **used by N elements** counts the elements whose
`sx` names it, in its own file and in every file that imports it. In VS Code,
clicking the counts opens the compiled CSS beside the file, read-only, in one
reused tab, and clicking **used by** lists the elements. Other editors show the
lenses as titles.

An element counts however much of the style a later one in its `sx` replaces,
and a component given the style counts as well (`<Card sx={styles.row}>`), which
applies it on an element of its own. A name counts for the style it names most
closely, so `other.row` is not `styles.row`, and a file's own binding of a name
hides one it imports.

### Style Inspector (VS Code)

**Kirana: Open Style Inspector** opens a panel in the Explorer that follows the
cursor. It draws the box model, the layout, the colours with a light and dark
switch, and every declaration with its source. Its chips turn conditions and
guards on and off (`:hover`, `md`, `on`), and the values that apply then are the
compiler's answer, not a guess: the server simulates the cascade for exactly that
set.

### Style Fold (VS Code)

With `kirana.fold.enabled` (or **Kirana: Toggle Style Fold**), a long one-line
`css({ … })` reads as its summary, after Kirana's icon, until the cursor is on its
line: Tailwind Fold, for object styles. In `dim` mode the text stays and its opacity
drops instead, and a minimum length keeps short objects as written; the settings
are [below](#settings). **Kirana: Fold Styles** folds every multi-line style object
with the editor's own folding.

### Colours

Colour literals and colour tokens get a swatch. A `light-dark(…, …)` pair gets one
per mode, and the picker edits that mode alone. The picker writes the format the
colour is written in, so an `oklch()` stays `oklch()`; click the colour at the top
of the picker to switch to hex or `rgb()`. It edits literals only, never a token
reference, so a theme stays the source of a token's colour. A token's swatch shows
its light value, and hover shows both.

### Completion

Where TypeScript cannot help:

- **Condition keys** inside a property's value (pseudo-classes, attributes,
  `@media`, `@container`, `@supports` and `base`), listed weakest to strongest, the
  order the [precedence ladder](https://kirana.style/docs/styling/precedence.md) applies them. That is the
  one place a condition compiles: at the top of a style, in a pseudo-element's
  object or in a recipe's parts, a string key is offered only as a pseudo-element.
- **`select.`** offers `descendant` and `child`.
- **Keyword values** for the property you are writing (`alignItems: "cen` →
  `center`), from the CSS specification's own grammar.
- **Tokens** as a property's value, before you type a group's name: those of every
  group the file imports, written as the file reads them (`spacing[4]`,
  `color.ink`), each with its value, and a swatch for a colour. Only the tokens the
  property can take are listed, so `padding` lists no colour. A token made from
  others shows their values.
- **Utility strings** in `sx="…"`: your grammar's variants, roots and scale keys,
  each with its value.

A token of a group the file does not import yet is not offered. A value the
property's grammar cannot judge, such as one that reads a `var()` of your own, is
offered wherever more than a colour is accepted.

Keys and values are offered only inside a style, in the arguments of `css()`,
`recipe()` or another call that takes style objects, even while the file does not
compile yet. Any other string, such as another call's argument, an array item or a
`style` prop, is left to TypeScript.

### Diagnostics, fixes and refactorings

Every [compiler diagnostic](https://kirana.style/docs/tooling/diagnostics.md) appears as you type, at the
property it is about. A diagnostic that names its fix offers it as a quick fix: a
unit for a length without one, and the name for every misspelling whose help reads
"did you mean `name`?". The fix replaces the misspelt word and nothing else, and is
offered only where that word is written once in what the diagnostic underlines.
Where the help names several, each gets its own fix.

A condition written as a style's key, where it does not compile, gets **Move
:hover into its properties**. Each declaration under it moves into the value of the
property it sets, beside the value the style already gives that property:

```tsx
// before
css({ color: "red", ":hover": { color: "blue", opacity: 0.8 } })
// after
css({ color: { base: "red", ":hover": "blue" }, opacity: { ":hover": 0.8 } })
```

The key stays as you wrote it, `[md]` or `[breakpoint.md]` included. The fix is not
offered where moving could change the style: a spread or a comment inside the
condition, a spread beside it, a property written twice, or a key the text does not
name.

| Diagnostic          | You wrote          | The fix             |
| ------------------- | ------------------ | ------------------- |
| `unitless-length`   | `width: 5`         | `width: "5px"`      |
| `unknown-property`  | `colr: "red"`      | `color: "red"`      |
| `unknown-keyword`   | `display: "flx"`   | `display: "flex"`   |
| `unknown-condition` | `hover: "green"`   | `":hover": "green"` |
| `unknown-token`     | `theme.primray`    | `theme.primary`     |
| `unknown-variant`   | `{ tone: "gost" }` | `{ tone: "ghost" }` |
| `unknown-utility`   | `sx="flx"`         | `sx="flex"`         |

Code actions also offer:

- **Extract to `css()`** on an inline `css({…})` in an element's `sx`: a named
  handle above the component.
- **Inline** a handle used once.
- **Vary at md** and **Vary on :hover** on a plain value: it becomes
  `{ base: …, "@media (width >= 48rem)": … }`, ready to change. Where the file
  already imports the breakpoint, it writes that name instead, `[md]` or
  `[breakpoint.md]`. A declaration with an error is not offered either.
- **Convert Tailwind classes to `css()`** on a `className` string, with the engine
  of [`kirana-style migrate tailwind`](https://kirana.style/docs/migration/from-tailwind.md). Put the
  cursor in the classes and open the quick fix menu (Ctrl+. or ⌘.). It converts one
  element at a time. It needs the [scales preset](https://kirana.style/docs/reference/config.md#presets) in
  `kirana.config.ts`. Without one the action says so, and choosing it shows what to
  add.
- **Show compiled CSS** and **Explain precedence** for the property under the
  cursor, in VS Code, which opens what they return beside the file. Other editors
  would drop it, so the server leaves these two out there.

### Structure and navigation

The outline lists a file's styles, recipes, tokens and relations. With the cursor
on a key, every element in the file that receives it is highlighted, and on an
element, the keys it receives. Go to definition on a token opens its entry in
`defineTokens`; on a relation read (`card.within(…)`, `card.nearest(…)`) it goes
to where the anchor is applied. On an element's `sx`, or a name in a server template, it goes to the
handles the element merges, the links the card's header holds; on one handle's
name, to that handle; on a key, to where its value comes from. Find references
lists a token's or relation's uses, and workspace symbols search every token and
relation in the project.

A token's references are the places that name it, read as the compiler reads
them: through an import that binds its group under any name, or through a module
that re-exports it. A string, a comment, a local of the same name and a generated
file (`*.gen.ts`, `src/generated/`, `dist/`, `node_modules`) are not references.
Every source file of the project is searched, with the files open in the editor
and the packages whose compile read the token's file; the declaration is listed
with them when the editor asks for it.

**Rename** changes a token's last key: put the cursor on the `4` of `space[4]`, or
on the key in `defineTokens`, and give it a new name. The declaration, every use
and every theme that sets the token change together, each written as the new key
needs. Comments and strings are left alone.

| New name | A use becomes  |
| -------- | -------------- |
| `md`     | `space.md`     |
| `5`      | `space[5]`     |
| `1.5`    | `space["1.5"]` |

A rename is whole or it is refused, with the reason. The server compiles the files
that read the token again with the edits, and offers none if any style, diagnostic
or token value would differ. It also refuses when:

- the token is declared outside the project, in an installed package or in a
  generated file, or one of those files uses it;
- its key is not written in the file that calls `defineTokens`, or two groups are
  made from the same object;
- its group already has the new key, or the name holds a quote, a bracket or a dot
  that is no decimal point;
- a file reads the group with a key worked out at run time (`space[n]`) or gives it
  another name (`const s = space`);
- two files declare a token of the same name, and a file that uses it may read
  either;
- `kirana.config.*` names the token in a string.

In a workspace, the packages beside the project are searched as well, and a use
there refuses the rename. Two things are not seen: a type that lists the keys as
strings, and a group passed to a function in code that is no style. Run the type
checker after a rename for both.

### Vue, Svelte and Astro

Components get all of it. Script blocks compile as the build compiles them, and
each template binding gets its hint, card and colours, inside a loop too:

| Framework | Binding   | Loop      |
| --------- | --------- | --------- |
| Vue       | `:sx="…"` | `v-for`   |
| Svelte    | `sx={…}`  | `{#each}` |
| Astro     | `sx={…}`  | `.map()`  |

A diagnostic in a script lands on its line in the component.

### Server templates

In Blade, Twig, ERB, HEEx and Edge files, each name passed to `kirana(…)` gets
the same hover, colours and summary as an `sx`, from the class map's modules (the
`classes` setting of your configuration). A name no module exports is underlined
as `unknown-class-name`, before the helper would fail on it at runtime. The editors
send these files to the server as:

| Editor  | Languages                                             |
| ------- | ----------------------------------------------------- |
| VS Code | `blade`, `php`, `erb`, `twig`, `phoenix-heex`, `edge` |
| Zed     | PHP, Blade, HTML/ERB, Twig, HEEX                      |

### Angular

`[sx]="…"` bindings get the same hint, card and colours, in a component's inline
`template` and in the `.html` file its `templateUrl` names. A template reaches the
handles through a member of the same name, which the server reads as the module's
own handles:

```ts
protected readonly styles = styles
```

An HTML file that no component names as its template is left alone.

### Status bar and commands (VS Code)

The status bar shows Kirana while the server runs and, after you save a file, the
size of the stylesheet the project compiles to: its rule count and kilobytes.
Clicking it restarts the server. A warning sign there means no server was found,
an error sign that it stopped ([troubleshooting](#troubleshooting)).

The command palette lists the extension's commands under **Kirana**. Three are also in
the editor's right-click menu, where they act on the place you clicked:

| Command                                                 | Right-click menu |
| ------------------------------------------------------- | ---------------- |
| **Open Style Inspector**                                | Yes              |
| **Show Compiled CSS**, of the whole file                | Yes              |
| **Explain Precedence of the Property Under the Cursor** | Yes              |
| **Toggle Style Fold**                                   |                  |
| **Fold Styles**                                         |                  |
| **Convert Tailwind Classes to css()**                   |                  |
| **Restart Language Server**                             |                  |

All but the restart show only while the server runs, so a project without Kirana does
not see them. The menu and the commands that read the open file also need that file to
be in a language the server answers for.

The extension binds no key, so it takes none of your editor's own, in VS Code or a fork.
To give a command one, such as **Toggle Style Fold** or **Open Style Inspector**, search
for "Kirana" in **Preferences: Open Keyboard Shortcuts**.

## Settings

| Setting (VS Code)               | Default | What it does                                                                 |
| ------------------------------- | ------- | ---------------------------------------------------------------------------- |
| `kirana.server.path`            | empty   | The binary to run; empty is the project's own. `.js`/`.ts` runs with `node`. |
| `kirana.inlayHints.enabled`     | `true`  | The summary after `sx`.                                                      |
| `kirana.inlayHints.maxLength`   | `100`   | The longest summary, in characters; `0` for every declaration.               |
| `kirana.inlayHints.colors`      | `true`  | Colour the summary by group; off, VS Code's one-colour hint.                 |
| `kirana.inlayHints.icon`        | `true`  | Kirana's icon before each summary.                                           |
| `kirana.inlayHints.opacity`     | `0.85`  | How strongly the summary reads, from `0.1` to `1`.                           |
| `kirana.codeLens.enabled`       | `true`  | The counts above `css()` and `recipe()`.                                     |
| `kirana.hover.diagrams`         | `true`  | Draw the box model as a picture; off, a text drawing.                        |
| `kirana.rootFontSize`           | `16`    | Pixels per `rem`, for the pixel equivalents.                                 |
| `kirana.inspector.followCursor` | `true`  | The Style Inspector shows what the cursor is on.                             |
| `kirana.fold.enabled`           | `false` | Style Fold for long one-line style objects.                                  |
| `kirana.fold.mode`              | `fold`  | `fold` writes the summary in place; `dim` lowers the object's opacity.       |
| `kirana.fold.opacity`           | `0.4`   | The opacity of a dimmed object.                                              |
| `kirana.fold.minLength`         | `40`    | Shorter objects stay as written.                                             |
| `kirana.fold.icon`              | `true`  | Kirana's icon before a folded summary.                                       |
| `kirana.trace.server`           | `off`   | Log the protocol messages to the **Kirana** output channel.                  |

A change to a setting applies at once, without restarting the server; only
`kirana.server.path` starts another one.

Other editors pass the same switches as `initializationOptions`:

| Option                   | What it does                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `"summary": false`       | Turns the inline summary off.                                                                                   |
| `"summaryLength": 100`   | The longest summary, in characters; `0` for every declaration.                                                  |
| `"codeLens": false`      | Turns the counts above `css()` off.                                                                             |
| `"rootFontSize": 16`     | Pixels per `rem`.                                                                                               |
| `"images": true`         | For a client that renders `data:` images in hovers.                                                             |
| `"theme": "dark"`        | The colours the pictures are drawn in, `light` (the default) or `dark`.                                         |
| `"html": true`           | For a client that renders VS Code's safe HTML in hovers: the card's box and properties side by side, in colour. |
| `"commandLinks": true`   | For a client that runs trusted `command:` links.                                                                |
| `"commandResults": true` | For a client that shows what a command returns: the two code actions and clickable lenses.                      |
| `"restart": true`        | For a client that restarts the server on the `kirana/restart` notification.                                     |

A `kirana/options` notification takes the same keys while the server runs, and the
server then asks the editor for its hints and lenses again; VS Code sends it when a
setting changes. `kirana/theme` takes `{ "theme": … }` when the editor's theme
changes.

## Files changed outside the editor

The server asks the editor to watch the files it reads: scripts and components,
the HTML of Angular templates, `kirana.config.*`, every `package.json` and every
`tsconfig*.json`. A git checkout or a script that rewrites `tokens.ts` then
reaches every open file's hovers, colours and diagnostics. VS Code, Zed and Helix
watch them; Neovim does on macOS and Windows, and on Linux offers language servers
no file watching, so there a change made outside Neovim is read when you open the
file or restart the server.

A change to `kirana.config.*` needs a new server, since the configuration is
evaluated in JavaScript when it starts. VS Code restarts it; other editors show a
message saying so, and you restart it there (in Zed, **editor: restart language
server**; in Neovim with nvim-lspconfig, `:LspRestart`).

## How fast

On our shadcn/ui port (`packages/ui` and three applications, indexed in 166 ms, with
61 component files open), a hover answers in **1.2 ms** at the 95th percentile,
diagnostics refresh **7.1 ms** after an edit, and the server holds **65 MB**. The
budgets are 50 ms, 200 ms and 300 MB.

## Limits

- **Components are read by a scanner.** The build parses Vue, Svelte and Astro with
  their own compilers (and Angular's templates are its own, merged at runtime); the server, which cannot load them, scans the same blocks and
  bindings, and a test over every example holds the scan to the frameworks' parsers. A
  template binding that reads only a Svelte `<script module>` handle gets no hint.
- **The summary shows what the compiler knows at build time.** A value returned
  by a function it cannot see into (`sx={mergeSx(a, b)}`, a hand-written variant
  helper) has nothing to summarise, where the same values as an array,
  `sx={[a, b]}`, do. A recipe called with a variant known only at run time
  (`button({ variant })`) is not summarised yet, and `sx` passed to one of your
  components is summarised inside it, on the element that receives it.
- **One project per server.** The root is your workspace folder or
  `kirana.config.*`'s directory, and a multi-root workspace compiles every folder
  under the first one's configuration; editing `kirana.config.*` needs a new server
  (see [above](#files-changed-outside-the-editor)).
- **A relation's references are found in what the server compiled.** Its anchors
  and reads are matched by their written names in the files the compiler records
  for it. A token's references are searched in every source file.

## Troubleshooting

- **The status bar shows Kirana with a warning sign.** No binary was found:
  install `kirana-style` in the project, or set `kirana.server.path`. The sign
  shows only in a project that uses Kirana: one with a configuration file, or
  whose `package.json` lists a Kirana package.
- **The server stops as soon as it starts.** `kirana.config.*` failed to load. The
  server writes the file and what failed in it to standard error, never into the
  protocol, and exits with code 2. VS Code shows it in the **Kirana** output
  channel, with Kirana and an error sign in the status bar, and starts the server
  again when you save the file. Zed shows it in the language server's log, and
  Neovim warns that the client quit and names its log; once the file loads,
  restart the server there (in Zed, **editor: restart language server**).
- **The server reads no configuration.** It reads the nearest `kirana.config.*`
  at or above the folder your editor starts it in, as `kirana-style check` does,
  and indexes the project from that file's folder. Started above it, at a
  monorepo's root when only `apps/web` has one, it reads none: open the app's
  folder, or start the server there (Neovim's `cmd_cwd`).
- **Answers look stale after changing the configuration.** Run **Kirana: Restart
  Language Server**.
- **No hint after `sx={…}`.** Check that your editor shows inlay hints at all
  ([what each feature needs](#what-each-feature-needs)): Zed, Neovim and Helix start
  with them off, and some forks of VS Code show them only while you hold Ctrl+Alt.
- **No Tailwind conversion on a `className`.** The cursor must be inside the string,
  and the project needs the [scales preset](https://kirana.style/docs/reference/config.md#presets).
- **The summary ends in `…`.** VS Code cuts every inlay hint at 43 characters. Set
  `editor.inlayHints.maximumLength` to `0` and Kirana's own limit applies
  (`kirana.inlayHints.maxLength`), counting what it leaves out at the end.
- **The card is taller than the hover.** VS Code fixes a hover's height at a quarter
  of the editor, at least 250 px; no extension can change that. Drag the hover's
  edge once and it keeps that size until the window reloads. Or open the Style
  Inspector, which has the whole height of the sidebar.
- **You want to see what is said.** Set `kirana.trace.server` to `verbose` and open
  the **Kirana** output channel.
