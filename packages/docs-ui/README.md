# @workspace/docs-ui

The layout of the Kirana docs framework, the part that would be `fumadocs-ui`: React components styled
with Kirana and built on `@workspace/ui` (Kirana UI on Kirana Primitives), fed by `@workspace/docs-core`. It draws the site in
the Bloom design: a white page in one neutral sans, with colour only in fields behind white panes.

- `kit/bloom.ts`: Bloom's material. The page's tones (paper, mist, ink, the one `blue`), the theme
  that puts them in the design system's tokens, the fields of colour (a colourway per subject,
  `wayOf(name)`) and the pane with its rim of glass.
- `bloom/`: the pieces built from it. `BloomCard` (a field across a card's top), `Field`, `Keycap`,
  `IconTile`, `PictureCard`, `Terminal`, and the illustration kit in `figure.tsx` (`Stage`, `Scene`,
  `Tile`, `Pill`, `Card`, `Row`).
- `accent.ts`: the accent system. An `accent.base` variable token a wrapper assigns
  (`sx={accents.lake}`), `tint(percent)` for shades mixed at the point of use, and the palette of
  `light-dark()` pairs named after the scenes. Under Bloom every scene's name holds the one blue;
  `neutral`, the foreground, is for a site without hues.
- Docs shell: one sticky bar holding the logo over the sidebar's column, the section tabs (a plate
  slides under the active one, and each tab has a small field in its colourway), the search and the
  actions; a sidebar of labelled groups with a sliding highlight; a breadcrumb (tab › section) and the
  copy-page menu above the page; a pager that lifts on hover; a table of contents with a moving marker.
- `page-context.ts`: the page being rendered, so the markdown title can show its `description` as
  the lede; a blog post provides none.
- `chrome.ts`: the height of the chrome (`DOCS_CHROME`), for anything sticky or scrolled to under it.
  The tabs are in the bar, so `TABS` is 0.
- Markdown: code blocks with install tabs; callouts as a card of the page's white with a rim of colour
  all round, a colourway per kind (note azure, tip lagoon, important orchid, warning citrus, caution
  garnet), never a stripe down one side; a numbered
  heading (`## 2. Add the plugin`) drawn as a step with its number in a marker. `MarkdownLink` and
  `MarkdownParagraph` let an embed write a sentence the way the page's prose does.
- `brand-icon.tsx`: `BrandIcon` draws a product's logo as an image of a file kept in `brands/`
  (`apps/docs/scripts/generate-svgl.ts` downloads them; nothing is hotlinked). A logo with light and
  dark files follows the site's theme through `schemeMarker`, not `prefers-color-scheme`. The install
  tabs use it for each package manager. `framework-logos.ts` and `base-logos.tsx` hold the frameworks'
  and the headless libraries' marks.
- `combination.ts` and `runtime.ts`: the framework and base a component page shows, and the chat
  runtime a chat demo runs on, each one choice for the whole site, kept in `localStorage`.
- `ThemeMenu`: the bar's theme control: an icon button showing the sun or the moon the page is in
  (it follows `schemeMarker`, so "system" shows the OS's), opening Light, Dark and System. `D` steps
  the mode.
- `ThemeToggle`: the site footer's theme control, one pill stepping through System, Light and Dark,
  with the mode's name and the `D` key in a round chip at its end. `useThemeHotkey` is the key on its
  own; one per page.
- `WidthToggle`: beside "Copy page" from `xl` up, a button the size of that one, filled in the page's
  hue while the page fills the column. Full width sets `data-wide` on the frame and lifts the
  article's width cap.
- `preferences.ts`: the page width and the collapsed sidebar, kept in `localStorage`
  (`docs-ui:wide`, `docs-ui:sidebar-collapsed`) and read with `useSyncExternalStore`, so the server
  renders the default and open tabs stay in step.
- `DocsLayout`: the bar runs the full width with no rule under it; the page passes behind it,
  blurred. Ctrl+B or the handle on the sidebar's edge folds the sidebar to a rail holding the button
  that opens it again (not the tabs' icons: the tabs are in the bar already). The sidebar's first
  label, the breadcrumb and "On this page" share one top line.
- `DocsSearch`: `variant="field"` (the bar's, from `xl`) or `variant="icon"` (among the bar's actions
  below `xl`, so search never opens on top of the menu sheet). `hotkey` says which instance answers
  ⌘K; give it to one.
- `DocsSidebar search`: `true` leads with the search field, `"filter"` with a field that filters page
  titles across every tab (words in any order, matches marked, Enter opens the first; the menu sheet
  uses it), `false` with nothing.
- `DocsConfig.railFooter` / `sidebarFooter`: optional nodes under the table of contents and pinned
  under the sidebar's list (the Kirana site puts its sponsor slots there).
- `DocsConfig.pageIcon(href)`: an optional logo for a page. The sidebar shows it beside the page, and
  a link in a table cell shows it beside the link text.

Components take `sx`, never `className`; primitives' parts receive `{...props(a, sx)}`.
