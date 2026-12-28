# The site's design

What makes kirana.style look like itself, in one folder: the design (Bloom), the brand's mark and the
logos of the products the site names. The components are Kirana UI's and the docs frame is Kirana Docs',
both installed as source in `packages/ui`; this folder gives them their look and draws the rest.

| Where                                | What                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `kit/bloom.ts`                       | the page's tones, the theme that puts them in Kirana UI's tokens, the fields of colour (one colourway for each subject, `wayOf(name)`) and the pane                |
| `kit/`                               | tokens, type, icons, recipes, the chart, the theme's provider                                                                                                      |
| `bloom/`                             | the pieces built from it: cards, fields, key caps, icon tiles, the terminal, and the drawing kit in `figure.tsx`                                                   |
| `accent.ts`                          | `accent.base`, a token a wrapper assigns (`sx={accents.lake}`), and `tint(percent)`, mixed where it is used: a variable token's default is resolved on `:root`     |
| `provider.tsx`                       | a docs section's tab and its colourway                                                                                                                             |
| `brand/`, `wordmark.tsx`             | the mark, and the name beside it                                                                                                                                   |
| `brands/`, `brand-icon.tsx`          | other products' logos, downloaded by `scripts/generate-svgl.ts` and never hotlinked; one with light and dark files follows the site's theme through `schemeMarker` |
| `theme-menu.tsx`, `theme-toggle.tsx` | the theme's control in the bar and in the footer                                                                                                                   |

Nothing here imports from the rest of the site. A component that needs the site's router or data is in
`src/components`.

Components take `sx`, never `className`; primitives' parts receive `{...props(a, sx)}`. Run
`bun scripts/check-contrast.ts` in `apps/docs` after touching a colour.
