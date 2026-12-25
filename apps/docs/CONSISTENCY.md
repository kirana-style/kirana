# Consistency

A page that says Kirana has 41 diagnostics when it has 45, lists six frameworks when there are
sixteen, or shows a box icon where StyleX's logo belongs tells a reader the rest may be stale too.
Every one of those happened. This file is how the site keeps from saying two things.

## The rule: state a fact once, read it everywhere

| Fact                                            | Its source                                                                                                                           | How a page uses it                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Diagnostics: codes, names, count                | `crates/kirana_diagnostics` → `src/generated/diagnostics.gen.ts`                                                                     | `DIAGNOSTICS`, `COUNTS.diagnostics`; markdown `{{fact:diagnostics}}`                                                        |
| Lint rules: names, configs, Biome               | `npm/eslint-plugin`, `npm/biome-plugin` → `src/generated/lint.gen.ts`                                                                | `LINT`, `COUNTS.lintRules`, `COUNTS.biomeRules`; `{{fact:lint-rules}}`, `{{fact:biome-rules-word}}`                         |
| Packages and versions                           | `npm/*/package.json` → `src/generated/packages.gen.ts`                                                                               | `PACKAGES` (the home page's groups, `/ecosystem`)                                                                           |
| `kirana` commands, `@kirana-style/core` exports | `crates/kirana_cli`, `npm/compiler/src/cli.ts`, `npm/core/src/index.ts` → `src/generated/cli.gen.ts`                                 | `COMMANDS`, `API`; `{{fact:api}}`                                                                                           |
| Frameworks, server frameworks, bundlers         | the install guides, `src/data/frameworks.ts`                                                                                         | `LISTS.*` with `sentence()`; `{{fact:frameworks}}`, `{{fact:libraries}}`, `{{fact:server-frameworks}}`, `{{fact:bundlers}}` |
| Linters                                         | `src/data/tooling.ts` (`LINTERS`)                                                                                                    | `LISTS.linters`; `{{fact:linters}}`, `{{fact:linters-or}}`                                                                  |
| What agents get                                 | `src/data/facts.ts` (`LISTS.agents`)                                                                                                 | `{{fact:agents}}`                                                                                                           |
| The agent skills' names                         | `skills/` → `SKILLS` in `src/generated/packages.gen.ts`                                                                              | `LISTS.skills`, `COUNTS.skills`; `{{fact:skills}}`, `{{fact:skills-word}}`                                                  |
| Brand logos                                     | `scripts/generate-svgl.ts` → `SVGL`                                                                                                  | `BrandIcon`, `Tile brand=`, a tool's `logo`                                                                                 |
| Compare cells                                   | `src/data/compare.ts`, each with its source                                                                                          | the `/compare` table                                                                                                        |
| Measured numbers and claims                     | kirana-lab's newest run → `src/data/benchmarks.json` (`scripts/take-benchmarks.ts`, the `benchmarks` workflow)                       | `METRICS`, `HEADLINES`, `CLAIMS`; `{{fact:bench-build-stylex}}` and the other `bench-` facts; `<!-- ::benchmarks -->`       |
| The runtime's size                              | KRN-DYN-005, asserted in `npm/core/test/internal.test.ts` → `RUNTIME_SIZE` in `src/data/benchmarks.ts`                               | `RUNTIME_SIZE`; `{{fact:runtime-size}}`                                                                                     |
| Whether the packages are on npm                 | `npm/*/package.json` (`private`) → `PUBLISHED` in `src/data/release.ts`                                                              | the `<!-- ::npm-status -->` embed (`kind="helpers"` on a server framework's guide), from `src/data/npm-status.ts`           |
| The mental model's ideas                        | its numbered headings (`## 1 · …`) in `content/docs/start/mental-model.md`                                                           | the number is checked wherever a page says "N ideas"                                                                        |
| The sites' addresses                            | `SITE_URL`, `PLAYGROUND` and `UI_SITE` in `src/data/links.ts`                                                                        | the same names, and `UI_PAGES` for Kirana UI's pages                                                                        |
| Kirana UI's frameworks and bases                | kirana-ui's `FRAMEWORK_BASES` (`packages/builder/src/items.ts`), copied in its order into `UI_FRAMEWORKS` in `src/data/kirana-ui.ts` | `UiFrameworks`, `UI_STATUS`                                                                                                 |
| The examples                                    | the folders of `packages/kirana/examples`                                                                                            | each named on its guide (the frameworks table's last column, a bundler's page)                                              |
| The Node.js floor                               | `NODE` in `packages/kirana/scripts/pack.ts` → `NODE_FLOOR` in `src/generated/packages.gen.ts`                                        | `{{fact:node-floor}}`                                                                                                       |
| Developer-machine figures                       | `packages/kirana/design-notes/benchmark-results.md`, copied into `NOTED` in `src/data/benchmarks.ts`                                 | `NOTED`; `{{fact:hover-p95}}`                                                                                               |
| The Tailwind codemod's measurement              | `MIGRATION` in `src/data/benchmarks.ts`                                                                                              | `MIGRATION`; `{{fact:migrate-items}}`, `{{fact:migrate-fixes}}`, `{{fact:migrate-routes}}`, `{{fact:migrate-routes-split}}` |

`src/data/facts.ts` gathers the counts and lists. Components import `COUNTS`, `LISTS` and
`sentence()`; markdown writes `{{fact:name}}`, which the content generator fills in from `FACTS` —
an unknown name fails the build, and a new diagnostic or rule changes every page on the next build.

The links every page's header and footer carry (`GITHUB`, `NPM`) live in `src/data/links.ts`, and
the release (`VERSION`, `PUBLISHED`) in `src/data/release.ts`. `facts.ts` re-exports both, but a
component on every page imports them from there: `facts.ts` reads the diagnostics, the benchmark
runs and the framework guides, and whatever imports it puts them in that page's first download.

## The check

`vp run check` and CI's `verify:generated` run `apps/docs/scripts/check-consistency.ts`. It fails
on:

- **a count written by hand** — "45 diagnostics", "45 checks with codes", "four rules", "20 packages",
  "sixteen examples";
- **a number of ideas** other than the mental model's own;
- **the runtime's size written by hand** ("under 1 kB") instead of `{{fact:runtime-size}}`;
- **"not on npm" anywhere** once `PUBLISHED` is true, so publishing cannot leave a stale notice
  behind (the note's own source, `npm-status.ts`, is exempt: no page shows it then);
- **an em dash** in a page, a blog post, the site's copy, any README or the contributor's guide
  (code is exempt): a comma, a colon, brackets or a full stop says it better;
- **a paragraph or list item with more than four inline code spans** in the docs: make it a list, a
  table or a code block;
- **a description written as metadata** ("X - y"): it is the page's lede, shown under its title;
- **the command under its old name** in pages, components, showcase snippets, READMEs, the agent
  skills, the specification, the design notes and the examples' commands (their `package.json`
  scripts and `kirana-example` arrays, each array read as the command line it starts): a subcommand
  after a bare `kirana`, `npx`, `bunx`, `pnpm dlx` or `yarn dlx` given a bare `kirana`, or
  `node_modules/.bin/kirana`. The command is `kirana-style` everywhere (D-082): npm does not give out `kirana`, so a
  runner would fetch whatever has that name;
- **a partial list that reads as complete** — half or more of the frameworks, component layers,
  server frameworks, bundlers, linters or `@kirana-style/core` exports, but not all of them;
- **agents offered llms.txt without the skills**, and **the skills named by hand** (two or more of
  their names in one sentence) where `{{fact:skills}}` or `LISTS.skills` says them;
- **a menu item in another scene than its page**: the header's icons wear the hue of the page they
  lead to, so an item's `scene` in `nav.ts` must be the one its page's `<Page scene>` names, and a
  docs link's hue its tab's;
- **a product's name beside a generic icon** in a heading, where its logo belongs;
- **a lint rule missing** from the lint page, the rule cards, spec 12 or a plugin README;
- **a command missing** from the CLI page, its description or spec 12.
- **a `/docs/<page>#<heading>` link** to a page or a heading that does not exist, in a page, a
  component or a document (a README, a skill, the spec, a design note, written there with the
  domain); in markdown, a `/docs/<page>` link with no heading to a page that does not exist;
- **a diagnostic's link** that reaches nothing: every diagnostic carries `PAGE` of
  `kirana_diagnostics` with its name as the fragment (`href`), which an editor shows as the code's
  link, so that page must draw the table, each row must carry its name as its id, and no heading may
  take it;
- **a document's relative link** (`[decisions](./20-decisions.md#d-054)`) to a file or a heading
  that does not exist;
- **a Markdown path in backticks with its folder** (`` `design-notes/dense-names.md` ``) in a
  document that is in no folder of this repository: beside the document, from the root, or as the
  end of a path here. A note in another repository is named in words or linked in full. A bare name
  is left alone, since it is as often a file a command writes (`kirana-report.md`) or a token;
- **a private id** in a page or a document: consumer feedback, a tracker item, or an experiment,
  risk or open question. They resolve to nothing in this repository, so the sentence says what was
  decided, and "after consumer feedback" where the provenance
  matters. Decisions (`D-…`) and requirements (`KRN-…`) are public, in `spec/`;
- **a scales colour written flat** (`color.zinc500`) where the preset nests it by hue (`color.zinc[500]`).
- **an entry point of `@kirana-style/core`** (its `exports`) missing from the API page's table, or
  from the core README's subpaths;
- **an example no page names**, or a row of the frameworks table naming an example that is not in
  `packages/kirana/examples` (the fixture registry, `examples/registry`, is not an app);
- **a configuration key** `kirana_config` reads with no section on the configuration page, or a
  nested key its parent's section does not name;
- **a Node.js floor** ("Node.js ≥ 22.18", "Node.js 22.18 or later", "`node` (22.18 or later)") other
  than the one every package declares in `engines` (`NODE` in `packages/kirana/scripts/pack.ts`), and
  **the installation page without it** (`{{fact:node-floor}}`);
- **a developer-machine figure** in `NOTED` (`src/data/benchmarks.ts`) that the benchmark-results
  design note does not hold as written;
- **an editor window's hint** (`//:`) on a line of its own, or a lone `{" "}`: the formatter's damage
  when the block has no `<!-- prettier-ignore -->`;
- **a package in no group** of `/ecosystem`'s cards, or in two, or a group naming no package;
- **a site's address written outside `src/data/links.ts`**: `play.`/`ui.kirana.style`, or a
  `workers.dev` address, which is where a Worker answers for a preview and is never linked;
- **a `cloudflare.config.ts` that does not serve the site's address**, the one every canonical link
  names;
- **a peer range an example contradicts**: a range in a package's `peerDependencies` that shares no
  version with the range an example installs that peer at, for every Kirana package the example
  lists and every sibling those depend on (`examples/meteor` reaches the Rspack peer of
  `@kirana-style/webpack` through `@kirana-style/rspack`). The examples install without a lockfile,
  so their range is what they run on;
- **a share card missing from `public/share`**, for a page (`src/data/share-cards.ts`) or a blog
  post, or a picture there that neither has: `scripts/share-cards.ts` draws them by hand, so a new
  post would otherwise be shared with a picture that is not there;
- **headers that differ**: `public/_headers` gives every static file its security headers, and
  `src/lib/response-headers.ts` gives them to what the Worker answers itself;
- **a file in `public/assets`**: `public/_headers` lets a browser keep `/assets/*` for a year,
  which is right for what the build writes there, named after its content, and wrong for a file
  copied as it is, whose name outlives a change.
- **a plain `<input>` inside `<Command>`** in the docs frame: the search dialog's foot names the
  arrow keys and Enter, and those go through the command's own input part.

A list that is deliberately partial (the frameworks with single-file components, the hosts with hot
updates) is marked on the line before it: `<!-- consistency: subset -->` in markdown,
`// consistency: subset` above a string in a component, or inline at the end of a table cell. A
passage about the past (a finished sprint) takes `<!-- consistency: history -->`; a count of
something else (CSS rules in a code lens) takes `consistency: ignore`. The changelog and the blog
are dated, so they are exempt.

In a component the check reads the string literals, with comments skipped in the same pass: a
backtick in a comment once opened a false template literal that hid the real strings after it.

## When you add something

1. Add it where it is owned (a guide in `frameworks.ts`, a rule in the plugin, a command in the CLI);
   the generated data and `FACTS` follow.
2. Write about it with `{{fact:…}}` or `LISTS`, never a typed count or list.
3. A product it names shows its logo; add the logo to `generate-svgl.ts` if the site lacks it.
4. Run `vp run check`. Fix what it reports rather than marking it, unless the list really is a
   subset.

## What was found, 2026-10-12

Every mismatch found in the review that led to this file, so the patterns are visible.

| #   | Where                                                                          | What it said                                                                           | What was true                                                       |
| --- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | Home, "Connect" — Lint card                                                    | Oxlint and ESLint, in the drawing and the text                                         | Biome too (`@kirana-style/biome-plugin`)                            |
| 2   | Home, "Connect" — Language models card                                         | llms.txt only                                                                          | the agent skills too                                                |
| 3   | Home, "Connect" — CLI card                                                     | build, check and trace                                                                 | export, and GitHub annotations                                      |
| 4   | 404 page, Lint link                                                            | "in Oxlint or ESLint"                                                                  | Biome too                                                           |
| 5   | Home, "Written well by agents"                                                 | llms.txt only; no `kirana-style export`                                                | skills and export                                                   |
| 6   | Home FAQ, "Can my AI tools read these docs?"                                   | llms.txt only                                                                          | the skills too                                                      |
| 7   | Header menu, footer                                                            | no Agent skills page; no Lint link                                                     | both exist                                                          |
| 8   | `/ecosystem` tooling, `integrations/ecosystem`                                 | no export, `doctor --report`, Biome or skills                                          | all built                                                           |
| 9   | Roadmap, `/changelog`                                                          | stopped before sprints 10 and 11                                                       | both done                                                           |
| 10  | `/migrate`, both migration guides                                              | no mention of the migrate skill                                                        | it exists                                                           |
| 11  | Status, Why Kirana, the brand wording                                          | 41 diagnostics                                                                         | 45                                                                  |
| 12  | Migrating from StyleX                                                          | 39 codes                                                                               | 45                                                                  |
| 13  | Home, Packages                                                                 | no lint packages; the adapters card missed Gatsby, Angular, Ember, Parcel and AdonisJS | 20 packages, all listed                                             |
| 14  | `/ecosystem` package count                                                     | 18 packages                                                                            | 20 (the generator skipped the lint plugins)                         |
| 15  | Spec 15, decision on lint                                                      | parity for Oxlint and ESLint; "nine rules"                                             | Biome parity; eleven rules                                          |
| 16  | `/migrate`, before and after                                                   | plain grey code boxes                                                                  | the homepage's editor scene                                         |
| 17  | `/migrate`, codemod commands                                                   | a plain BASH box without prompts                                                       | a terminal window (the snippet generator highlighted shell as code) |
| 18  | `/why`, `/compiler`, the benchmark chart                                       | raw `<code>`                                                                           | highlighted inline code                                             |
| 19  | `/compare` header                                                              | Kirana's tile with an accent border the others lack; StyleX's logo faint at 16 px      | one tile style; logos at 20 px                                      |
| 20  | `/migrate`, From StyleX                                                        | a generic package icon                                                                 | StyleX's logo, as Tailwind's beside it                              |
| 21  | Docs home                                                                      | frameworks without React Router and Gatsby; a partial bundler list                     | all of them, from the guides                                        |
| 22  | Why Kirana                                                                     | frameworks without Ember; bundlers without Parcel                                      | all                                                                 |
| 23  | Migrating from StyleX, "Hosts and frameworks"                                  | six frameworks, no Parcel                                                              | all                                                                 |
| 24  | Status                                                                         | the API without `firstThatWorks`, `positionTry`, `viewTransition`; `sx` without Ember  | every export, every layer                                           |
| 25  | API reference keywords                                                         | no `media`, `container`, `supports`                                                    | all exports                                                         |
| 26  | CLI page description                                                           | no `lsp`                                                                               | every command                                                       |
| 27  | Home FAQ, brand wording                                                        | frameworks without Ember; bundlers without Rsbuild and Parcel                          | all                                                                 |
| 28  | Lint docs, status, roadmap, `/compare`, `/ecosystem`, the ESLint plugin README | "four rules" typed in six places; "eight rules" for the skill                          | from `COUNTS` / `{{fact:…}}`, or no number                          |

The causes repeat: a list typed in prose when the feature landed and never revisited (11–14, 21–27);
a new capability added to its own page but not to the summaries that list capabilities (1–10); and a
page that drew its own version of a shared component (16–20).

## What was found, 2026-10-30: guides, hosts, tooling and summaries

| #   | Where                                                            | What it said                                                                                                         | What was true                                                                   |
| --- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 29  | Symfony guide, server templates                                  | `kirana-style build --minify`                                                                                        | `build` needs `--out` (and the paths), so that line fails                       |
| 30  | Next.js guide, the webpack README                                | CSS hot updates "not implemented" for webpack                                                                        | the adapter rewrites a live file and webpack sends the hot update (KRN-INT-009) |
| 31  | Next.js guide                                                    | a link to `bundlers#nextjs`                                                                                          | no such section                                                                 |
| 32  | Status, `/migrate`                                               | links to a Tailwind section under an old heading                                                                     | `#measured-the-tailwind-original-of-our-shadcn-ui-port`                         |
| 33  | The npm-status note's tarball link                               | `#install-from-tarballs`                                                                                             | `#from-tarballs`                                                                |
| 34  | `docs/project/ecosystem`, `/ecosystem`                           | frameworks without Next.js, Remix, Waku, Vike, Docusaurus, SolidStart, VitePress; no Storybook; no `kirana-style ui` | every guide, and the registry commands                                          |
| 35  | Status                                                           | the command line without `analyze` or `ui`                                                                           | both built                                                                      |
| 36  | `/compiler`, the CLI card                                        | build, check, export and trace                                                                                       | init, doctor, dev, analyze, migrate and ui too                                  |
| 37  | `/ecosystem`, package groups                                     | no `@kirana-style/remix`, `states` or `registry`; "the kirana command"                                               | 24 packages, all listed; the command is `kirana-style`                          |
| 38  | CLI page                                                         | `check` without `--stats`                                                                                            | the flag exists                                                                 |
| 39  | The compiler README                                              | `check --format human\|json`; `bun run kirana:build` "through Turbo"                                                 | `github` too; `vp run engine`, and there is no Turbo                            |
| 40  | The core README                                                  | no `own()`; "feasibility phase", TypeScript source                                                                   | `own()` is exported; the package ships JavaScript and declarations              |
| 41  | The Vite README, the registry README                             | no `names: "dense"`; `ui init` without `--preset`, `--overwrite`, `--no-check`                                       | all are options                                                                 |
| 42  | Root README                                                      | `node_modules/.bin/kirana`                                                                                           | the binary is `kirana-style`                                                    |
| 43  | The `kirana` skill's frameworks reference, the agent-skills page | bundlers without PostCSS; the linters typed as a list                                                                | PostCSS too; `{{fact:linters-or}}`                                              |

Again a summary written when a feature landed and not revisited (34–37, 43), a README left behind
by its package (39–41), and a link to a heading since renamed (31–33).

## What was found, 2026-10-30: start, styling, tokens, configuration and reference

| #   | Where                                                | What it said                                                                                  | What was true                                                                                   |
| --- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 44  | Semantic tokens, themes and modes, the scales preset | `color.zinc50`, `color.amber500`, `color.violet500`                                           | `color` is grouped by hue: `color.zinc[50]`                                                     |
| 45  | Utility strings, the object a string stands for      | `paddingInline: { default: … }`                                                               | the unconditional key is `base`; `default` is StyleX's                                          |
| 46  | Configuration reference, scale rule options          | `iconLibrary` and `design` among a scale rule's options                                       | both are `ui` keys, read by `kirana-style ui`                                                   |
| 47  | Configuration reference, `ui`                        | `ui: { preset: "k0" }`; `framework` as package names (`solid-js`, `@angular/core`)            | no `preset` key (`ui preset` writes `design`); the values are `solid`, `angular` …              |
| 48  | Configuration reference, `conditions.ownAttributes`  | a link to `api#ownattributes`                                                                 | `#own-attributes`                                                                               |
| 49  | API reference                                        | `defineTokens` options without `runtime`; no `CounterStyle`; four entry points                | `runtime: true` (D-086); `CounterStyle` is exported; the framework type entries and `class-map` |
| 50  | Layers, tiers                                        | `@layer t0, t1, t2;` for two tiers; "2.3 % gzipped on this site"                              | tiers are numbered by the ones used, so `t0, t1`; a measure with no source in the data          |
| 51  | Your first component                                 | "thirteen classes", typed                                                                     | fifteen rules; the Classes tab counts only the unconditional ones                               |
| 52  | Mental model, the editor window                      | the hint on `<article>` pushed to its own line by the formatter, after a `{" "}`              | `<!-- prettier-ignore -->` keeps a hint on its element's line                                   |
| 53  | Why Kirana                                           | editors: VS Code, Zed, Neovim and Helix; "published" as something StyleX has and Kirana lacks | its forks and any LSP editor too (`EDITORS`); every package is on npm                           |
| 54  | Component states                                     | Reka UI and Bits UI among the libraries without a vocabulary                                  | both have one                                                                                   |
| 55  | The scales preset                                    | exports without `textShadow`; "7,391 utilities", typed                                        | `textShadow` is exported; the test asserts no count                                             |
| 56  | Anchor positioning                                   | `--kp9KfV` for a block without `width`                                                        | the name is the fixture's, whose block sets `width: anchor-size(width)`                         |
| 57  | Tokens                                               | `el.style.gap = space.lg`, on a page whose `space` has no `lg` and is not variable            | a variable token of that page, `theme.text`                                                     |

The causes: an access path or key written from memory rather than from the package (44, 45, 57),
rows filed under the wrong key (46, 47), and numbers typed into prose (50, 51, 55).

## What was found, 2026-11-20: Kirana UI on every base, and what shipped after 0.4.1

Kirana UI finished its last base, and Solid 2, the Angular CLI's `ui init`, `ui build`'s ranges per
base and the states vocabularies shipped. The summaries were read against kirana-ui's `origin/main`
and against the code.

| #   | Where                                                                  | What it said                                                                                                     | What was true                                                                                                               |
| --- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 58  | `/ui`, the homepage's components chapter (`UI_FRAMEWORKS`)             | React on Kirana UI Primitives "(being ported)"; Vue, Svelte, Solid and Angular without it; Solid on Ark UI alone | every base whole (kirana-ui's `PORTING_BASES` is empty): Kirana UI Primitives on all five, ui-sdk on Solid too (on Solid 2) |
| 59  | Installing components                                                  | the reset, the fonts and `<html>`'s classes placed for Nuxt, SvelteKit and Vite only                             | on the Angular CLI, listed in `angular.json`'s `styles` after Kirana's, and the classes set in `src/document.ts`            |
| 60  | CLI page, `ui build`                                                   | packages at the registry's ranges                                                                                | a base's own `bases/<framework>-<base>/package.json` first, as the registries page and the README say                       |
| 61  | Frameworks overview, Ember's row                                       | `cx` in templates                                                                                                | the `sx` helper (`@kirana-style/ember`)                                                                                     |
| 62  | The core README                                                        | subpaths `react`, `config`, `stylesheet.css` and `internal`                                                      | the framework type entries (`/solid` for Solid 1 and 2) and `class-map` too                                                 |
| 63  | Homepage, "Each page stands in its own place", Migrate                 | "a codemod for Tailwind and one for StyleX"                                                                      | codemods for Tailwind, StyleX, styled-components, Emotion and CSS Modules                                                   |
| 64  | `/ecosystem` tooling, `/compare` agent skills, roadmap M3, root README | the skills' names and "Two skills" typed                                                                         | `LISTS.skills`, `Word(COUNTS.skills)`, `{{fact:skills}}`; the README no longer lists them                                   |
| 65  | `/compare`, headless component states                                  | typed keys from Base UI's declarations only                                                                      | one vocabulary per library in `@kirana-style/states`                                                                        |
| 66  | Ecosystem and status, configuration keys not built                     | `presets` "fails validation today"                                                                               | it is read, and carries a utility grammar; a preset's tokens are not composed yet                                           |
| 67  | CLI page, `init`                                                       | "sixteen examples", a count from one check with no source                                                        | no count                                                                                                                    |
| 68  | Utility strings                                                        | `examples/vite-utilities` named on no page                                                                       | its tested example                                                                                                          |
| 69  | The registry README, the `kirana` skill's frameworks reference         | Solid without Solid 2; no word on the Angular CLI's uncompiled entry                                             | Solid 2's names and Lucide's `@lucide/solid`; `props()` in a module the entry imports                                       |
| 70  | Kirana UI's product entry (`data/products.ts`)                         | "any framework"                                                                                                  | the five frameworks of `UI_STATUS`                                                                                          |

The causes are the ones before: a status list written when a base was in progress and not revisited
(58, 70), a feature's own page updated but not the guide that summarises it (59, 60, 69), a README
left behind by its package (62), and lists typed where the data had them (63, 64, 67).

## What was found, 2026-12-09: private ids, the Bloom design, and what shipped after 0.4.6

The sweep read the docs, the spec, the design notes, the skills and every README against the code,
after the base switch, the Nuxt workspace alias, the icon retries, the formatter runs, `--with`,
the states for Bits UI 2.23 and ui-sdk beta.24, and the site's move to the Bloom design.

| #   | Where                                                             | What it said                                                                                                                                                                    | What was true                                                                                                                                        |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 71  | Spec 06 to 20, the design notes, the browser compiler's README    | 337 private ids (310 in the spec): consumer feedback, tracker items, experiments, risks and questions, and pointers to notes and scripts outside this repository                | the rule or the date alone, "after consumer feedback" where it mattered; nothing a reader cannot open                                                |
| 72  | docs-ui's README and design note                                  | a bar over a tab row; seven scene hues and a gold sun; simple-icons logos in their colour; callouts in lake, forest, dusk, ochre, red; `accents.blue`; search a field from `lg` | Bloom: one bar holding the tabs; every scene's name the one blue; logo files from svgl.app and LogoForge; callout colourways; no `blue` accent; `xl` |
| 73  | docs-ui's design note, `DocsConfig`                               | the required fields and `pageIcon`                                                                                                                                              | the optional fields a component site sets too (`tabGroups`, `loadSearch`, `combinations` …)                                                          |
| 74  | Roadmap, M5                                                       | "all 7,391 utilities", typed                                                                                                                                                    | the test asserts no count (as 55 found on the preset's page)                                                                                         |
| 75  | `docs/project/ecosystem`                                          | "eight" native targets, typed; the tooling table without `ui mcp`                                                                                                               | `{{fact:native-targets-word}}`; the MCP server has its page                                                                                          |
| 76  | Agent skills page                                                 | `styleProps` for installed components, as if an export                                                                                                                          | `props()` (which the skills import as `styleProps`)                                                                                                  |
| 77  | Root README, Scripts                                              | no `test:kirana`, `test:docs` or `zed`; badges in the old green                                                                                                                 | every task in `run.tasks`; the mark's blue                                                                                                           |
| 78  | The `kirana` skill                                                | entry points without the framework type entries or `class-map`; "`init --base`"                                                                                                 | all of them; `kirana-style ui init --base`, since `kirana-style init` has no `--base`                                                                |
| 79  | The states README                                                 | generated from three libraries; Zag 1.45.0 and Ark UI 5.39.3                                                                                                                    | nine libraries at the versions `packages/kirana/package.json` pins; Zag 1.49.0, Ark UI 5.40.1                                                        |
| 80  | Spec 12's `build` row, spec 13's artefacts, spec 11's `libraries` | `build [--library]` writing `kirana.manifest.json`, a library consumed "by manifest"                                                                                            | withdrawn by D-054: `build [paths] --out <file> [--minify]`, a library compiled by the app, the class map the only extra artefact                    |
| 81  | Spec 12's `export` and `trace` rows                               | no `--config`                                                                                                                                                                   | both take it                                                                                                                                         |
| 82  | Design note on benchmark results                                  | a link to `README.md`                                                                                                                                                           | the harness's README is in another repository                                                                                                        |
| 83  | docs-core's README                                                | three em dashes, in a README the em-dash rule did not read                                                                                                                      | the rule reads every README now                                                                                                                      |
| 84  | `docs/project/ecosystem`, its description                         | "what is planned, and which milestone each thing belongs to"                                                                                                                    | the page lists what exists and sends planned work to the roadmap                                                                                     |

The causes: ids that resolve outside this repository, written as provenance (71); a redesign that
changed the code and left the package's notes describing the old site (72, 73); a list typed when a
feature landed (74, 75, 79); a flag withdrawn in one spec document and kept in two others (80); and
a rule whose file list missed some of the files it was meant for (83). Rules now catch 71, 82 and 83.

## What was found, 2026-12-11: codes before 1.0, dense names by host, and the Node floor

An audit read the docs, the skills and the spec against the code and against each other after
0.4.x renumbered the token codes (D-132), dense names became the default and the packages declared
their Node.js floor.

| #   | Where                                                                                                    | What it said                                                                                      | What was true                                                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 85  | Diagnostics reference, release policy; "stable codes" on status, `/compiler`, `/compare`, the home cards | codes and names never change once released                                                        | names are stable; before 1.0 a code taken out gives its number to the next in its part (D-132 moved four); the configuration takes names |
| 86  | The `kirana` skill, its generated diagnostics reference                                                  | `check` prints `severity[KRN1234] name: message`                                                  | a severity mark (`×`, `⚠`, `☞`), then `KRN1234 name: message`, as `render_human` writes it                                               |
| 87  | The `kirana` skill, step 6                                                                               | a bridged value is a candidate for rule 6                                                         | the finite-set rule is 7; rule 6 is dark mode                                                                                            |
| 88  | The `kirana` skill's API reference                                                                       | `defineTokens` options without `runtime`                                                          | `runtime?: boolean` on the group and on a token (D-086)                                                                                  |
| 89  | Status, roadmap M2, spec 10                                                                              | no persistent cache because the engine is 0.05 s of a 16 s build                                  | D-085 superseded that figure (581 ms of a 2.4 s profile at 1,000 components); the reason left is stale CSS, and a session reuses         |
| 90  | Design note on dense names                                                                               | opt-in; a class map with dense names fails                                                        | the default since 2026-11-03 (D-084), on Vite and Rolldown; a class map builds hashed unless `names: "dense"` asks; definitions too      |
| 91  | D-029                                                                                                    | Node.js LTS                                                                                       | 22.18 or later, which every package declares in `engines`                                                                                |
| 92  | D-064, D-082                                                                                             | editors start `node_modules/.bin/kirana lsp`; `kirana init`                                       | the bin is `kirana-style`; `kirana-style init`                                                                                           |
| 93  | D-084, D-085, spec 15, D-046's harness pointer, the benchmark-results note                               | `research/compiler-algorithm.md`, `conformance/README.md`                                         | neither is in this repository: the first dropped, the second linked in full in kirana-lab                                                |
| 94  | Build output, dense names                                                                                | nothing on a non-CSS asset named by its content hash that names a token in full                   | it stops the build; `runtime: true` or `names: "hashed"` resolves it                                                                     |
| 95  | Build output, tokens: dense names and pruning                                                            | "a production build"                                                                              | a production build with Vite or Rolldown; the other hosts and `kirana-style build` keep the names and write every token                  |
| 96  | The Rolldown page and README                                                                             | options without `names` (the page with none but `fileName`)                                       | `root`, `config`, `reportInfo`, `fileName` and `names`                                                                                   |
| 97  | Installation                                                                                             | no Node.js floor                                                                                  | `{{fact:node-floor}}`, from `NODE`                                                                                                       |
| 98  | Status, roadmap, `/migrate`, the Tailwind guide; `/compiler` and its scene; roadmap M3                   | 38, 189 and 199 typed in four places; 99.3 %, 7,747, 0.05 s, 370, 44 MB, 36.8 ms and 1.2 ms typed | `MIGRATION` and `NOTED` in `src/data/benchmarks.ts`, the figures the design note holds, dated                                            |

The causes: a promise written before the catalogue first changed (85), a format described from memory
(86), a list renumbered under its references (87, now caught by `generate-skills.ts --check`), a
measurement superseded in the spec and kept in the summaries (89), a default changed in the decision
and not in its note (90), and figures typed where data had them (98). Rules now catch 92 (the bin's
name, in the spec and the design notes too), 93 (a path in backticks that is in no folder here), 97,
and a figure in `NOTED` the design note does not hold.

## What was found, 2026-12-11: peer ranges against what the packages run on

An audit of the npm packages read every peer range against the package's own dependencies and the
examples that build with it.

| #   | Where                                   | What it said                                                              | What was true                                                                                                                            |
| --- | --------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 99  | `@kirana-style/webpack`, `@rspack/core` | `^2.2.8`                                                                  | Meteor's example builds with Rspack 1.7 through `@kirana-style/rspack`, whose own peer admits it: `^1.7.0 \|\| ^2.2.8` in both           |
| 100 | `@kirana-style/astro`, `astro`          | `>=5.0.0`                                                                 | it gives Astro's Vite the plugin of `@kirana-style/vite`, which peers Vite 8; Astro 5 depends on Vite 6 and Astro 6 on Vite 7: `>=7.0.0` |
| 101 | `@kirana-style/states`                  | optional peers on three of its eight libraries, behind the generated pins | the tables are strings that import nothing from any library, so no version of one is needed: no peers                                    |

The causes: a sibling's peer narrowed without the package that re-exports it (99), a floor written
before the Vite adapter moved to Vite 8 (100), and peers that described the generator's inputs, not
what the package needs (101). The rule above catches 99.

## What was found, 2026-12-17: after the launch

Every page, the site's copy, the READMEs and the spec read again against the code, once the packages were
public and the launch had passed.

| #   | Where                                                                                                     | What it said                                                                                                  | What was true                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 102 | API reference; the StyleX guide                                                                           | a relation has four reads                                                                                     | five: `nearest`, with `outside`                                                                                              |
| 103 | Installation, status, roadmap; the Next.js, Qwik and Angular guides                                       | every change is installed with every package manager on every OS                                              | Linux on a change; macOS and Windows before a release; examples with npm                                                     |
| 104 | Frameworks overview                                                                                       | a table without eleven guides                                                                                 | vinext, Remix, Waku, Vike, Docusaurus, SolidStart, VitePress, Electron, Tauri, Electrobun and Capacitor have tested examples |
| 105 | Sponsors, open source, showcase                                                                           | "at launch", "once Kirana is published"                                                                       | it is published; GitHub Sponsors is not open yet                                                                             |
| 106 | Showcase                                                                                                  | four applications, all in the repository                                                                      | this site is; the other three are in kirana-lab                                                                              |
| 107 | `/compare`                                                                                                | two links into Panda's `main`                                                                                 | its branch is `v2`; the old links are dead                                                                                   |
| 108 | The CLI's `trace` sample, the config page's `jsx` table, where `<html>` is, semantic tokens, contributing | a format without its header, Qwik 2 only, Blade views, a moved file, `bun dev`                                | what `kirana_cli` prints, both Qwik packages, Rails with Inertia, `src/lib/kirana/tokens.ts`, `vp run dev`                   |
| 109 | How it works, precedence, output, the Next.js timing                                                      | Lightning CSS minifies every build; every named layer sits below; one figure for gzip and brotli; "this site" | it runs for older targets; `layers.after` sits above; 12.7 % and 12.9 %; the shadcn/ui port's site                           |
| 110 | Spec 00, 06 and 10; the READMEs                                                                           | utilities deferred, `kirana_lsp` planned, a `shell` package, Base UI                                          | built, built, removed, Kirana Primitives                                                                                     |

The causes: copy written for the launch and not read after it (105, 106), a feature added to its own page
and not to the lists that name its kind (102, 104), and CI split into tiers without its summaries (103).

## What was found, 2026-12-25: the search dialog's keys

Found while the changed pages were pressed through with the keyboard.

| #   | Where                    | What it said                 | What was true                                                                                                                  |
| --- | ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 111 | The search dialog's foot | "↑ ↓ to navigate, ↵ to open" | the keys did nothing: the input was a plain one, and on Kirana Primitives the command's own input part is what moves and opens |

The cause: the dialog was written when the command's root took the keys, and kept its plain input
when the components moved to Kirana Primitives, whose command listens on its input part.
