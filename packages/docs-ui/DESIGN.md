# The docs framework: design note

Kirana's documentation site runs on two packages, split in the way `fumadocs-core` and `fumadocs-ui`
split the work: the engine, published as `@kirana-docs/core` from the `kirana-docs` repository, and this
frame. This note records how they divide it, the contract between them and an app, and the decisions that
are not obvious from the code.

## The split

| Package               | Owns                                                                                                                                                                                                                                                                    | Knows about React? |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `@kirana-docs/core`   | Content: frontmatter, the markdown parse and its build-time extensions, highlighting, the manifest (pages, nav, posts), the search index and scorer, `llms.txt`, `llms-full.txt` and a markdown twin per page, and `createPages` and `createDocuments` for lazy loading | No                 |
| `@workspace/docs-ui`  | Presentation: the docs frame (top bar, section tab row, sidebar, page, table of contents), search dialog, copy-page menu, markdown components, accents, brand icons                                                                                                     | Yes                |
| the app (`apps/docs`) | The site: routes, the site header and footer, marketing pages, the content itself, and the configuration that binds the two                                                                                                                                             | —                  |

The engine runs at build time (`generate()`), writes plain files into the app, and has no runtime of its own
beyond `createPages`, `createDocuments` and `search`. docs-ui never reads the file system; everything it shows comes through
`DocsProvider`.

## The contract: `DocsConfig`

An app renders `<DocsProvider value={config}>` once, near the root. docs-ui reads nothing else.

| Field      | What the app supplies                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `Link`     | Its router's link, taking `href` and `sx`. docs-ui never imports a router.                          |
| `nav`      | The generated nav groups, each with a `slug` so tabs can claim sections.                            |
| `pages`    | The generated page list.                                                                            |
| `tabs`     | Section tabs: `id`, `label`, `href`, the section slugs each owns, an accent name, an optional icon. |
| `search`   | A function from query to hits — normally the engine's scorer over the generated index.              |
| `navigate` | Client-side navigation to a docs href, hash included (search results use it).                       |
| `siteUrl`  | Where the markdown twins are served, for the copy-page menu.                                        |
| `siteName` | The product's name, used in the prompt the copy-page menu sends to an assistant.                    |
| `pageIcon` | Optional: a logo for a page (a framework's), shown in the sidebar and beside links in table cells.  |

The optional rest serve a site that documents components as well as Kirana UI's does: `tabGroups` (a second
product's tabs under the same URLs, with its own badge), `loadSearch` (search records loaded when search
opens), `railFooter`, `sidebarFooter` and `sidebarHeader`, and for component pages `combinations` with
`defaultCombination`, `previewSrc`, `frameQuery`, `registryItem`, `codeStyle`, `demoCode`, `iconLibrary` and
`rtlGuide`. Their contracts are in `provider.tsx`.

Tabs map existing sections; they never change a URL. A page belongs to the tab whose `sections` list its
section.

## Markdown

- The engine parses with `@tanstack/markdown` and highlights with `@tanstack/highlight` **at build time**; a
  code block reaches the browser as markup plus its source for the copy button. No highlighter ships.
- Components are HTML comments: `<!-- ::name attr="…" -->`, or a block with `::start:` / `::end:`. The
  app registers what each renders (`createMarkdownComponents({ … })`); `install` is built in and renders
  package-manager tabs, while the markdown twins expand it into plain `npm install` lines for language
  models.
- Any other comment on a line of its own is a note for tools (`<!-- prettier-ignore -->`) and is dropped
  before parsing. The formatter runs with `semi: false` and would otherwise put `;` before a JSX line that
  follows an import.

## Styling decisions

- **Kirana throughout.** Components take `sx`; primitives' parts and `motion` elements get
  `{...styleProps(…)}`, since installed components do not read `sx`.
- **Bloom.** The page is white (night in the dark scheme) in one neutral sans, and colour lives in one
  place: fields of several colours run into each other, drawn in CSS (`kit/bloom.ts`), behind white panes
  with a rim of glass. Each subject keeps a colourway of its own (`wayOf(name)`), so a page, a tab or a card
  draws the same field every time.
- **Accents are one variable token.** `accent.base` is assigned on a subtree (`sx={accents.lake}`); the
  frame takes the active tab's accent, and every shade is mixed where it is used (`tint(percent)`), because
  a variable token's default is resolved on `:root` and cannot be pre-mixed per subtree. The palette keeps
  the scenes' names (forest, tea, crater, lake, terracotta, ochre, dusk); under Bloom each holds the one
  blue, a `light-dark()` pair checked against WCAG AA by `apps/docs/scripts/check-contrast.ts`, and `SUN`
  does too. `neutral` is the foreground, for a site without hues. Which tab and page stands in which
  scene: `apps/docs/src/brand/scenes.ts`.
- **The chrome is one bar.** It holds the logo over the sidebar's column, the section tabs from `lg` up
  (a plate slides under the active one), the full-text search as a field from `xl` up and the actions; the
  page passes behind it, blurred. The sidebar, the table of contents and every heading a link scrolls to
  sit under it (`DOCS_CHROME` in `chrome.ts`). Below `lg` the tabs are in the menu sheet.
- **The sidebar is flat.** Each section is a labelled group (mono, uppercase: the site's label voice),
  with no collapsible sub-groups; a reference page carries a quiet mono tag (`api`, `cli`), the same on
  every tab. The highlight follows the row under the pointer and returns to the current page as soon as
  the pointer is between rows, so it never rests on a page you are not on.
- **Callouts** take a hue per kind and tint the whole surface and its hairline, never a stripe down one
  side; their role is `note`, not `alert`. **Steps** are a guide's numbered headings, drawn with the
  number in a marker, so no frontmatter is needed.
- **Brand logos** are files kept in `brands/`, from svgl.app first, then LogoForge or the brand's own site,
  downloaded by `apps/docs/scripts/generate-svgl.ts` and drawn as images, never hotlinked. A logo with light
  and dark files renders both, and `schemeMarker` shows the one for the site's theme, so it follows the
  theme switch rather than the OS's scheme.

## Motion

`motion` moves three things: the plate under the active tab (shared layout), the sidebar's highlight (a spring
to a measured row) and the table-of-contents marker. Every one reads `useReducedMotion()` and uses a zero-length
transition when it is set. Nothing animates on its own.

## Accessibility

- The sidebar is a `nav` with `aria-current="page"` on the current row. Doc links match their route
  exactly, so `/docs` is not marked current on every page.
- Search opens with ⌘K / Ctrl+K and is a dialog (`@workspace/ui` Command).
- Checked by hand on 2026-09-29 across the site's routes: every Tab stop shows a focus ring; no CSS or Web
  Animation keeps running under reduced motion; no horizontal overflow at 390, 768 and 1280 px in either
  scheme. The section tabs move into the menu sheet below 1024 px, where the tabs and the actions do not
  fit on one bar; there the current tab is one row that unfolds the others in place, above a field that
  filters the pages by title.
- Below 1024 px search opens from its own button in the bar, not from inside the sheet, so the dialog
  never stacks on another modal.

## Before it can be published

- A package boundary with a build (both packages are consumed from source today).
- `DocsConfig` for i18n and versioned docs, which the site does not need yet.
