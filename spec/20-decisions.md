# 20 — Decision Log

**Owns:** every product and architecture decision, its rationale, and the document that elaborates it.
**Depends on:** [00-glossary](./00-glossary.md).

Other documents cite decisions by ID (`per D-014`) and never restate them as new decisions. A
decision changes only by editing this file: mark the old entry `Superseded by D-NNN` and add the new
one. Status values: **Accepted** (binding for the feasibility phase), **Provisional** (binding, but
reopened by a named experiment).

## Identity and licensing

### D-001 — Working name, domain and namespaces

- **Status:** Provisional — reopened by trademark clearance (the licensing notes).
- **Decision:** The product is **Kirana**, tagline **"Styling, compiled."** Canonical domain
  `kirana.style`. `kirana.build` and `kirana.tools` are defensive registrations only. npm scope
  `@kirana`, CLI binary `kirana`, Rust crates `kirana_*`, GitHub organisation `kirana`. The npm
  names and the binary are superseded by D-082: scope `@kirana-style`, command `kirana-style`.
- **Rationale:** `.style` states the category and separates the name from its Indian retail meaning.
- **Elaborated in:** the brand notes.

### D-002 — License

- **Status:** Accepted.
- **Decision:** All Kirana code, presets and documentation are released under the **MIT** license.
- **Rationale:** Matches StyleX, Panda, Tailwind and the StyleX SWC port, so permissive reuse with
  notices stays simple for users and contributors.
- **Elaborated in:** the licensing notes.

## Product shape

### D-003 — Independent API, migration by codemod

- **Status:** Accepted.
- **Decision:** Kirana has its own authoring API and semantics. It is not source-compatible with
  StyleX, Panda or Tailwind. Existing projects migrate through one-shot codemods
  (`kirana-style migrate stylex`, `tailwind`, `styled-components` and `css-modules`).
- **Rationale:** Compatibility would bind Kirana to another project's release cadence — the exact
  problem the community StyleX SWC port lives with — and would import the API frictions recorded in
  the StyleX comparison.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-004 — Authoring surfaces

- **Status:** Accepted.
- **Decision:** v0.1 ships object styles (`css`) and recipes (`recipe`) as first-class surfaces. The
  utility surface is specified as reserved syntax and ships at milestone M5.
- **Rationale:** Both surfaces compile to one Style IR; proving the IR on objects first keeps the
  first milestones small without closing the door on Tailwind-style readability.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md).

### D-005 — Empty engine, optional presets

- **Status:** Accepted.
- **Decision:** The engine ships no tokens, scales, breakpoints or colours. Vocabulary arrives only
  from the user's definitions or opt-in presets. The first first-party preset is
  `@kirana-style/preset-scales`.
- **Rationale:** This repository proved that an unopinionated engine plus a Tailwind-derived
  vocabulary works; keeping vocabulary out of the engine keeps enterprise design systems first-class.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md).

### D-006 — Styles and tokens may live anywhere

- **Status:** Accepted.
- **Decision:** No special file extension. Tokens, relations, keyframes and styles may be declared in
  any module and imported with any import form (named, namespace, default re-export, barrel).
- **Rationale:** StyleX's `.stylex.ts` and named-import rules caused recurring build failures in this
  repo; a project-wide resolver removes the need for them.
- **Amended (2026-12-13):** a namespace import holds what ECMAScript's module namespace holds: the
  module's own exports and every name its `export *` re-exports bring, followed through chains and
  cycles, and a named import of a name resolves the same way. It held the module's own exports only,
  so `ns.x` for an `x` a barrel re-exported with `export *` was `undefined` and its declaration was
  dropped without a word.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [10-compiler-architecture](./10-compiler-architecture.md).

### D-007 — Types come from source, never from code generation

- **Status:** Accepted.
- **Decision:** TypeScript types for tokens, recipes and relations are inferred from their definitions.
  Kirana never generates a types directory. Tokens are referenced as imported values (`space[4]`), not
  string paths, in objects and recipes.
- **Rationale:** Generated type graphs were a documented editor-cost problem for Panda and a stated
  dislike of the founder; inference keeps types in lock-step with source at no build cost.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md).

### D-008 — Inline or variable is the compiler's choice

- **Status:** Superseded by D-035.
- **Decision:** There is one token API. The compiler inlines a token's literal value unless the token
  is themed, has modes, is overridden in a scope, or is declared `variable: true`, in which case it
  emits a CSS custom property.
- **Rationale:** StyleX forces authors to choose `defineConsts` or `defineVars` up front; the choice is
  derivable from usage.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md).

### D-009 — Modes use `light-dark()`

- **Status:** Accepted.
- **Decision:** Colour modes compile to `light-dark()` values selected by `color-scheme` on the root
  element. Non-colour per-mode values and custom themes compile to scoped variable overrides.
- **Rationale:** Proven in the StyleX comparison build: one value per token, derived tokens follow the
  mode automatically, and the root scheme also fixes scrollbars and iframe canvases.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md).

### D-010 — Tailwind-compatible data ships as a preset under a neutral name

- **Status:** Accepted.
- **Decision:** Scale data compatible with Tailwind CSS v4 (spacing, palette, type ramp, radii,
  shadows, breakpoints) ships as `@kirana-style/preset-scales`, with MIT attribution. No Kirana package name
  contains a competitor's mark.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md), the licensing notes.

## Semantics

### D-011 — Longhand expansion in the IR

- **Status:** Accepted for merge semantics; the output packaging is superseded by D-045.
- **Decision:** Shorthands are expanded to longhands in the Style IR. Merging, deduplication and
  precedence operate on longhands only.
- **Rationale:** Removes the "shorthand loses to longhand regardless of order" class of bugs.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-012 — Every rule is layered

- **Status:** Accepted.
- **Decision:** Every rule Kirana emits, including custom-property assignments, lives inside a named
  cascade layer under the `kirana` root layer. Kirana emits no unlayered rules.
- **Rationale:** StyleX's unlayered lowest-priority group made plain custom-property defaults beat
  layered conditions.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-013 — Omitted keeps, `null` removes

- **Status:** Accepted.
- **Decision:** Inside a conditional value, an omitted `base` keeps the earlier merged value; `null`
  explicitly removes it.
- **Rationale:** The natural spelling does the natural thing; the destructive operation must be
  written on purpose.
- **Amended (2026-12-13):** an entry whose value is `undefined` is skipped wherever it is written,
  as an omitted one is (KRN-API-008), and silently, since leaving a value out is the author's choice.
  A name that is `undefined` only because two `export *` re-exports of its module bring it with
  different values (ECMAScript leaves such a name out) is skipped the same way, but the author wrote a
  value there: `ambiguous-export` (a warning) reports it where a style reads it, naming both modules.
  A key an object read does not have is not reported: reading a table by a key it may lack is how
  lookups over per-library tables and fallbacks behind `??` are written.
- **Amended (2026-12-14):** one read of a key an object lacks is reported: a member read written as a
  style entry's own value (`color: shared.missing`), on a whole object that is not a token group. It
  is not a lookup but the value the author meant, and the entry is skipped: `missing-key` (a warning)
  reports it at the read. A read used any other way stays quiet, as above: behind `??` or a
  conditional, in a helper by its parameter, in an object no style reads. A miss that is meant is
  written `shared.missing ?? undefined`, which is not a bare read. The rule holds for every entry
  the compiler reads from an object the module wrote, not only a style's: a keyframe's declaration,
  a recipe's base, slots, variant options, defaults and compound selections. It covers a read that
  finds nothing where the evaluator knows every member: an index past an array's end, a member a
  relation lacks, a mode `mode` lacks. A compound selection dropped as `undefined` widens the
  compound to every option of that variant, which is worse than a skipped entry, so it is said so.
  A keyframe's `undefined` declaration is skipped as a style's entry is, however it came to be, and
  not written into the stylesheet as `undefined`.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-014 — One global precedence ladder

- **Status:** Provisional — reopened by the cascade-ladder experiment.
- **Decision:** Atom precedence is decided by one documented, global ladder: more conditions beat
  fewer; at equal count, state conditions (pseudo-class, attribute, relation) beat at-rule conditions;
  at-rules order by query range; pseudo-classes order by a fixed table.
- **Rationale:** Atomic CSS cannot honour per-call-site source order; a global ladder that matches
  what Tailwind authors expect (state beats breakpoint) is predictable and explainable.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-015 — Relations are declared and validated

- **Status:** Accepted.
- **Decision:** Group/peer/has relationships are declared with `relation()`. The compiler validates,
  project-wide, that every relation read is applied somewhere and every applied relation is read, and
  that the anchor sits on the element the condition describes.
- **Rationale:** 36 silent no-op markers in the StyleX port; these checks lived in a hand-written
  script instead of the compiler.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-016 — Contextual styles lose to own styles

- **Status:** Accepted.
- **Decision:** Kirana supports ancestor-to-descendant styles for element-type and data-attribute
  selectors. They are emitted in a layer below every element's own styles, so a descendant's own style
  always wins.
- **Rationale:** Removes the context-variable workaround StyleX forced and the
  `:not([class*='size-'])` hacks Tailwind components used.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-017 — Dynamic values never inject CSS at runtime

- **Status:** Accepted.
- **Decision:** Values are classified static, finite dynamic, or open dynamic. Finite dynamic lowers to
  class expressions within a branch budget; open dynamic uses the CSS-variable bridge. Kirana never
  generates or injects CSS rules at runtime.
- **Elaborated in:** [09-dynamic-styles](./09-dynamic-styles.md).

### D-018 — Private runtime only

- **Status:** Accepted.
- **Decision:** The only runtime code is a class joiner and a variant lookup, imported from a private
  module the compiler controls. There is no public runtime styling API.
- **Elaborated in:** [09-dynamic-styles](./09-dynamic-styles.md).

### D-019 — `sx` is compiler-native

- **Status:** Accepted.
- **Decision:** `sx` is recognised in any style-bearing module without an import. On host elements it
  compiles to `class` and `style`; on components it passes through as a prop. Merge order is argument
  order.
- **Rationale:** StyleX compiled `sx` only in files importing `@stylexjs/stylex`, silently shipping
  uncompiled props elsewhere.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md).

### D-020 — Recipes compile to atoms

- **Status:** Accepted; the runtime variant table is superseded by D-043.
- **Decision:** Recipes always compile to atoms. Statically known variant selections resolve to a
  class string at build time; runtime selections use a precomputed variant table. There is no grouped
  per-variant class output, because grouped classes could not be merged per longhand with `sx`
  overrides.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [13-output-and-performance](./13-output-and-performance.md).

## Compiler

### D-021 — Rust engine on Oxc

- **Status:** Accepted.
- **Decision:** The engine is written in Rust. JavaScript/TypeScript parsing, semantic analysis, module
  resolution and source maps use Oxc crates. Babel and SWC are not used.
- **Rationale:** VoidZero-first toolchain (Oxc, Rolldown, Vite, Oxlint, Oxfmt); Panda v2 validates Oxc
  for this workload. Rust/Oxc is a baseline, not a differentiator (the landscape notes).
- **Amended (2026-11-30):** `oxc_resolver` is built with its `yarn_pnp` feature, on only when a
  `.pnp.cjs` sits at or above the project root (with it on and no manifest, every bare import fails).
  Files the resolver answers inside Yarn's zip archives are read through its own Plug'n'Play reader;
  every other file through the project's file system, as before.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md).

### D-022 — The compiler never executes user code

- **Status:** Accepted.
- **Decision:** Style values are computed by a restricted evaluator over a closed JavaScript subset and
  pure-function descriptors. Anything else is a diagnostic or goes through the dynamic path. The only
  user code Kirana runs is the configuration file, evaluated once by the JavaScript Driver, never by
  the engine.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md).

### D-023 — Prefilter, then parse only style-bearing modules

- **Status:** Provisional — reopened by the prefilter experiment.
- **Decision:** Every module passes a byte-level prefilter; only possible style-bearing modules are
  parsed. A module crosses the native boundary at most once per transform.
- **Rationale:** `@stylexjs/unplugin` ran its transform 8,800 times in the StyleX port's build
  (the measured baseline).
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md).

### D-024 — Deterministic, path-independent class names

- **Status:** Superseded by D-037.
- **Decision:** A class name is a prefix (`k` by default, configurable), a conflict-key segment, `_`,
  and a value segment, each
  base-62 text taken from a 64-bit hash of the normalized atom's parts (target, longhand and condition
  set; value). A project-wide collision check lengthens segments deterministically. Hash inputs never
  include file paths.
- **Rationale:** Deterministic names across machines; the conflict-key segment lets the private runtime
  merge classes without shipping metadata ([09-dynamic-styles](./09-dynamic-styles.md#private-runtime)).
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md).

### D-025 — Own CSS writer, Lightning CSS as a dependency

- **Status:** Superseded by D-044.
- **Decision:** The engine writes CSS from the Style IR itself and uses Lightning CSS, unmodified, for
  target lowering and minification.
- **Rationale:** Reuses a mature CSS backend; Lightning CSS is MPL-2.0, so it is consumed only as a
  dependency (the licensing notes).
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md).

### D-026 — Minified by default, explicit targets

- **Status:** Accepted.
- **Decision:** Production output is minified without configuration. Browser targets are explicit with
  a default floor of Chrome 123, Safari 17.5, Firefox 120; the compiler lowers syntax only when targets
  require it and never changes colour spaces otherwise.
- **Rationale:** In this repo the CSS was unminified until Vite and the plugin were configured, and
  default targets rewrote `oklch()` to `lab()` and polyfilled `light-dark()`.
- **Elaborated in:** [13-output-and-performance](./13-output-and-performance.md).

### D-027 — Dev and production share cascade order

- **Status:** Superseded by D-037.
- **Decision:** Development output differs from production only in readable class names, source maps
  and minification. Layer order and precedence are identical.
- **Elaborated in:** [11-integrations](./11-integrations.md), [13-output-and-performance](./13-output-and-performance.md).

## Integration and tooling

### D-028 — Driver plus thin host adapters; Vite and Rolldown first

- **Status:** Accepted.
- **Decision:** One shared Driver owns orchestration; host adapters only translate host APIs. Vite and
  Rolldown are P0 hosts. Turbopack is deferred until a host can aggregate emitted CSS.
- **Elaborated in:** [11-integrations](./11-integrations.md).

### D-029 — Distribution without install scripts

- **Status:** Accepted. Amended 2026-12-09: the Node.js floor is 22.18, which every package declares
  in `engines`, since it is the first Node.js to import a `kirana.config.ts` without a flag.
- **Decision:** Native binaries ship as per-platform packages selected through `optionalDependencies`,
  with a WASI build as fallback. No package runs a postinstall script. npm, pnpm, Yarn and Bun are
  supported package managers; Node.js 22.18 or later, Bun and Deno are supported runtimes.
- **Elaborated in:** [11-integrations](./11-integrations.md), the repository notes.

### D-030 — Language-server-first editor tooling

- **Status:** Accepted.
- **Decision:** Editor features come from a Rust language server speaking LSP. Kirana ships no
  tsserver plugin.
- **Rationale:** TypeScript 7, which this repo uses (as tsrs, its Rust port), does not support the
  classic tsserver plugin API.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-031 — Lint rules come from the compiler

- **Status:** Accepted.
- **Decision:** Lint rules ship as `@kirana-style/eslint-plugin`, an ESLint-compatible plugin loaded by Oxlint
  (`jsPlugins`) or ESLint. Rules read the compiler's inspection output and release in lock-step with
  the compiler. Kirana ships no formatter.
- **Rationale:** StyleX's `valid-styles` rule lagged its compiler and reported about 150 false positives
  in the StyleX port.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

## Process

### D-032 — Correctness before performance claims

- **Status:** Accepted.
- **Decision:** No performance claim is published until the conformance suite passes on the same
  corpus. Every published number follows the claims policy.
- **Elaborated in:** [14-benchmark-methodology](./14-benchmark-methodology.md), [15-testing-and-conformance](./15-testing-and-conformance.md).

### D-033 — Feasibility inside this monorepo

- **Status:** Accepted.
- **Decision:** The feasibility phase lives under `packages/kirana/` in this repository, validated
  against our shadcn/ui port's StyleX packages and its Tailwind twin.
- **Elaborated in:** the repository notes, the roadmap.

### D-034 — VoidZero-first project tooling

- **Status:** Superseded by D-040.
- **Decision:** Kirana's own repository uses Oxlint, Oxfmt, Vite/Vitest and Rolldown-based packaging for
  JavaScript, and `rustfmt`, Clippy and `cargo-deny` for Rust.
- **Elaborated in:** the repository notes.

## Implementation (Sprint 1)

Decisions adopted while building M0 and M1.

### D-035 — The definition decides a token's representation

- **Status:** Accepted; amended by D-086 (a variable token is declared only where something uses it) and
  D-134 (a theme or a keyed token declares again the tokens built from it).
- **Decision:** A token's own definition decides how it compiles. A plain value is inlined. A
  `{ light, dark }` colour is inlined as `light-dark()`. A token declared `variable: true` (per token, or
  for the group with `defineTokens(namespace, values, { variable: true })`) and every non-colour mode
  value is a custom property. `defineTheme` overrides only variable tokens (`token-not-variable`). A
  variable token used as a computed key assigns its custom property: `{ [ctx.iconSize]: "1rem" }`.
  Read back (`sizes[ctx.iconSize]`, `ctx.iconSize in sizes`), such a key is the token's CSS text, as
  the compiled code holds it, so it finds the entry written under it.
- **Rationale:** Choosing by project-wide usage (D-008) made a module's output depend on which other
  modules had compiled, which breaks incremental builds and determinism, and it left runtime token
  values without fixed text.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md), [06-authoring-api](./06-authoring-api.md).

### D-036 — One atoms layer in ladder order

- **Status:** Accepted; elaborated by D-087 (order within a conflict key).
- **Decision:** The layer plan is `@layer {before}, kirana, {after}` with sublayers `kirana.tokens`,
  `kirana.themes`, `kirana.contextual` and `kirana.atoms`. Atoms are written into the single
  `kirana.atoms` layer in ladder order, and every atom selector has specificity (0,1,0) through
  `:where()`.
- **Rationale:** With equal specificity, source order already is the ladder; one sublayer per ladder
  bucket only added bytes.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md), [13-output-and-performance](./13-output-and-performance.md).

### D-037 — Fixed-width class names, identical in development

- **Status:** Accepted; amended by D-084 (dense names in production, the default since 2026-11-03).
- **Decision:** A class name is
  `{prefix}{property code}[-{target 3}][-{conditions 4}]_{value 4}`. The property code is the base-62
  index of the longhand in the generated property table, or a 5-character hash for a custom property.
  Definition names — relation markers, theme classes, keyframes and variable tokens — are the prefix,
  a kind letter and a 4-character hash, and two definitions that take one name are the same error as
  two atoms that do.
  The other segments are base-62 text from XXH3-64 hashes of the normalized target, condition set and
  value; the value hash includes the longhand count when a shorthand set more than one. Widths never
  change: a collision is the `class-name-collision` error. Tombstones `{prefix}{key}_` and
  `{prefix}{property}*_` carry `null` removals into runtime merges and never reach the DOM. Development
  and production use the same names and the same cascade order; they differ only in source maps and
  minification. Hash inputs never include file paths.
- **Rationale:** Lengthening names on collision (D-024) made a name depend on which modules compiled
  first. Readable names now come from `kirana-style trace` and the language server. The value segment is
  four characters, not the three first shipped: measured over the three applications, three left a
  1.5–3.1 % chance per build of a collision, which fails the build with nothing the author can do
  about it, and widening is the only fix that keeps a name a function of its own atom
  (`packages/kirana/design-notes/class-names.md`).
- **Amended (2026-12-14):** a definition's hash is taken from text the compiler writes, not from the
  Rust toolchain's `Debug` formatting. That formatting escapes characters by Unicode tables that change
  between releases (Rust 1.97 and 1.98 already write U+3164 differently), so a toolchain upgrade could
  rename a theme, keyframes rule, position-try fallback, counter style or view transition, and reorder
  a namespace object's members. The written form keeps the shape and the escapes names were first
  hashed from, so no name in the fixtures, the examples, the site or Kirana UI moved; a definition
  holding a non-ASCII character that `Debug` escaped (a non-ASCII space, a combining mark, a format,
  private-use or unassigned code point) now hashes that character as itself.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md), [09-dynamic-styles](./09-dynamic-styles.md#private-runtime), [13-output-and-performance](./13-output-and-performance.md).

### D-038 — Compound condition keys and `relation().before`

- **Status:** Accepted.
- **Decision:** A condition key may be a compound selector (`"[aria-haspopup]:active"`); it splits into a
  condition set. Relations gain `.before(state)` for a reader that precedes its anchor as a sibling.
- **Rationale:** Both occur in the ported components (StyleX `siblingAfter`).
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-039 — One-stage prefilter

- **Status:** Accepted; amended 2026-10-28: the scan also passes a relation's read; amended
  2026-11-10: and a relation's anchor.
- **Decision:** The prefilter is one byte scan for `@kirana-style/`, an `sx` attribute, a call of a
  method named as a relation's read (`.within(`, `.parent(`, `.after(`, `.before(`, `.nearest(`), or a member named
  `anchor`. Modules that only use imported style values are left untouched; imported modules are parsed
  on demand when an importer needs their values evaluated.
- **Rationale:** Compiled style values are ordinary runtime strings and objects, so static inlining
  across modules is an optimization, never a correctness requirement. A relation's reads are the
  exception: the relation compiles to its name and anchor, without methods, so a module that imports
  one from another style module and reads it must be compiled, or the read throws when the module
  loads. A DOM `node.after(…)` passes the scan too; it costs one parse and rewrites nothing. An anchor
  named in a module applies it, which the relation checks count project-wide: a Svelte part whose script
  imports nothing from Kirana (`class={className} sx={[scope.anchor, own]}` needs no `Sx` cast since
  D-122) is compiled with only its template's anchors appended, and a scan without `.anchor` skipped it,
  so the relation's reads were reported unanchored.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md), [13-output-and-performance](./13-output-and-performance.md).

### D-040 — TypeScript source packages during feasibility

- **Status:** Accepted; refined by D-050 (packages are compiled at pack time, and relative imports now
  carry their extension).
- **Decision:** During the feasibility phase `@kirana-style/*` npm packages export their TypeScript source,
  run directly by Node.js type stripping, Bun and Vite, with extensionless relative imports so consumer
  `tsconfig`s type-check them. Packaging with Rolldown-based tooling returns with distribution at M4.
  The rest of D-034 stands: Oxlint, Oxfmt, Vite/Vitest, `rustfmt`, Clippy and `cargo-deny`.
- **Rationale:** Every consumer lives in this monorepo; a JavaScript build step would only add stale
  output.
- **Elaborated in:** the repository notes.

### D-041 — `sx` on external components is reported

- **Status:** Accepted.
- **Decision:** `sx` given to a component imported from an installed package is the
  `sx-on-external-component` warning; the fix is `{...props(...)}`.
- **Rationale:** Such components do not know the prop; the port's first render left every Base UI
  primitive unstyled without a message.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [10-compiler-architecture](./10-compiler-architecture.md).

### D-042 — Narrower declarations win at ladder step 5

- **Status:** Provisional — reopened by the cascade-ladder experiment.
- **Decision:** Between atoms that tie through ladder step 4, the declaration that set fewer longhands
  wins; at equal count a physical longhand beats a logical one.
- **Rationale:** `borderWidth` followed by `borderInlineStartWidth: 0` must end with the narrower
  override winning, as in StyleX and Tailwind; a fixed logical/physical rank inverted it.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-043 — Recipes merge their parts at runtime

- **Status:** Provisional — reopened by the dynamic-model experiment.
- **Decision:** A runtime recipe call merges the base, the chosen option of each variant group and the
  matching compound entries through the private runtime. No mixed-radix variant table is precomputed.
- **Rationale:** Same semantics with output linear in the number of options; a table grows with their
  product.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [09-dynamic-styles](./09-dynamic-styles.md).

### D-044 — The writer minifies; Lightning CSS lowers

- **Status:** Accepted. Amended 2026-12-11: a `calc()` of numbers of one unit is folded.
- **Decision:** The engine writes CSS from the Style IR itself, minified by its own printer. Lightning CSS
  (unmodified, MPL-2.0, a dependency only) splits shorthands into typed longhands and lowers syntax
  when configured targets are below the default floor.
  - Amended 2026-12-11: the minified output writes a `calc()` at the top of a value that holds only
    numbers and dimensions of one unit as the dimension it equals: `calc(.5rem*-1)` as `-.5rem`,
    `calc(calc(4rem + 0rem) + 1rem)` as `5rem`. A browser simplifies such a `calc()` to that number when
    it parses it (CSS Values 4), so the two differ only where a `calc()` is clamped to the property's
    range and a bare number outside it is invalid. The fold therefore needs the folded value to fit
    the property's grammar, and a negative result is folded only for the margins, the insets and
    `translate`, which CSS defines as taking any length: MDN's grammars leave some ranges out
    (`row-gap`), so their accepting a negative proves nothing. Kept as written: a custom property's
    value; a `calc()` inside another function, whose argument ranges the grammar does not judge; one
    holding a percentage, a substitution, a keyword, an exponent or two units; one with no unit; and
    one whose numbers, a step on the way or the result a binary floating-point number cannot hold
    exactly, so the browser's arithmetic and the literal never round apart. Class names hash the
    authored text, so they do not change, and development output keeps the `calc()`.
- **Rationale:** Lightning CSS's minifier resolves `color-mix()` and rewrites colours even at the floor
  targets, which D-026 forbids. The fold is the one simplification whose result is the same number
  in every browser, and it is a minifier's step, not the value's identity (KRN-CAS-009 still never
  simplifies a `calc()` before hashing).
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md), [13-output-and-performance](./13-output-and-performance.md), the licensing notes.

### D-045 — Shorthand atoms with exact merging

- **Status:** Accepted (closes the longhand-cost experiment's packaging question). Amended 2026-10-29 and 2026-10-30.
- **Decision:** A box-family shorthand with one component, a shorthand the typed parsers cannot split, and
  a bridged shorthand compile to **one shorthand atom** that covers its longhands; typed multi-component
  values still expand. Merging stays per longhand (D-011): a write unfolds partially overlapping atoms no
  broader than itself (all of them for a removal), narrowest first; removes the shorthands it covers; and
  sets the atom. `Unfold` replaces an earlier atom, in its place, by the longhands it still owns, reusing the
  atom's value segment; only longhand entries after the atom keep their values. Ladder step 5 compares **breadth** — the number of longhands, with a secondary shorthand ranked
  one above the largest box family it partly overlaps (amends D-042). The property table lists the 31 box
  families first, each shorthand followed by its longhands, so a family atom's code locates its longhands
  and removes them without tombstones (amends D-037's code assignment). A removal of every entry of a
  property that holds a whole box's physical sides removes the box's logical sides too: `"*": null` on
  `padding` drops an earlier `paddingInline`, which ladder step 5 would otherwise rank above the later
  `padding`, leaving the sides padded. The removals of one style object that hold a whole box
  between them remove its other half too: `paddingBlock` and `paddingInline`, both `"*": null`, drop an
  earlier `padding`, whose entry under a condition would otherwise outrank the later sides there; one
  axis alone keeps to what it names.
- **Rationale:** Expansion cost 434 extra rules and 2.0 kB gzip on the demo. Keeping shorthands whole
  mirrors StyleX's `property-specificity` and Panda's property order; clearing longhands mirrors StyleX's
  `application-order`; unfold, breadth and derived codes make the result exact where both StyleX modes are
  not, at 0 bytes of runtime tables.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#longhand-expansion),
  [09-dynamic-styles](./09-dynamic-styles.md#private-runtime), [10-compiler-architecture](./10-compiler-architecture.md#hashing-and-names),
  `packages/kirana/design-notes/shorthand-atoms.md`.

### D-046 — Conformance is arbitrated by the third implementation

- **Status:** Accepted (2026-09-15).
- **Decision:** A conformance run compares Kirana with one baseline and uses the other as arbiter. Against
  the StyleX port, a difference where Kirana matches the Tailwind original is a correction; against the
  original, a difference the StyleX port shares with the same value is inherited. Anything else fails.
  Routes are crawled from each app, each is loaded once per implementation, and a difference must repeat
  on a second capture. The expected-differences list is kept for exceptions neither arbiter explains.
- **Rationale:** With blocks and examples back, the port differs from the original in thousands of
  (route, element, property, setting) places, and Kirana corrects the port in some. A hand-kept list could
  not follow either; the arbiter states the goal itself — render like the port, or like the original where
  the port is wrong.
- **Elaborated in:** [15-testing-and-conformance](./15-testing-and-conformance.md#browser-conformance-suite),
  [the conformance harness's README](https://github.com/kirana-style/kirana-lab/blob/main/packages/harness/conformance/README.md)
  in kirana-lab.

### D-047 — Registered tokens and `sx` forwarding checks

- **Status:** Accepted (2026-09-15).
- **Decision:** A token written `{ value, syntax, inherits? }` is registered with `@property` (KRN-TOK-011);
  variable tokens are keyframe keys. `sx-on-external-component` also reports `sx` given to a project
  component that spreads it, unread, onto an installed component or a host element (KRN-API-016).
- **Rationale:** The full port needed an animatable custom property (StyleX's `stylex.types`), and it had
  two wrappers that silently dropped their callers' styles, which type-checking cannot see because every
  element's attributes carry `sx`.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md),
  [06-authoring-api](./06-authoring-api.md), [10-compiler-architecture](./10-compiler-architecture.md).

### D-048 — What "not slower at runtime" means

- **Status:** Accepted.
- **Decision:** KRN-PERF-006 is measured per operation, not as one total. Kirana's style
  recalculation **per interaction** must be at parity with the StyleX port's, and a **whole-page
  restyle** — switching colour scheme — must be within 15 % of it. The large-DOM experiment's exit criterion follows.
- **Rationale:** The first measurement (2026-09-21) put Kirana 9.2–11.3 % behind the StyleX
  port on a lumped total, and splitting it showed where: a colour-scheme switch costs 848 ms against
  6 ms for hovers, so the total _was_ the scheme switch and said nothing about the interactions a
  person actually performs. Per hover the two are level (6.0 ms against 4.6 ms at 4× throttling,
  7.0 against 6.9 at 6×) and both are 4–5× ahead of Tailwind. The remaining gap is 10 % more rules
  in the document from longhand expansion, which is what buys merging per entry — the same trade as
  the raw-CSS gap, and not something to hold a requirement open against. A bar of "never one per
  cent worse at anything" cannot be met by a design that chose different semantics, and would have
  been carried open forever.
- **Elaborated in:** [13-output-and-performance](./13-output-and-performance.md),
  the roadmap, `packages/kirana/design-notes/benchmark-results.md`.

### D-049 — No persistent cache until something is waiting on it

- **Status:** Accepted; its measurement is amended by D-085 (one compile per module in a build).
- **Decision:** KRN-CMP-010 (a per-module cache under `node_modules/.cache/kirana`) is deferred out
  of M2 and not scheduled. The in-memory incremental graph stays: it is what the dev server and a
  watch build use, and it is not affected.
- **Rationale:** The engine is **0.05 s** of a **16.2 s** production build of the three applications
  (2026-09-22). A cache whose whole purpose is to skip that work cannot save time anyone can
  measure, and it is not free: the key has to carry the compiler version, the configuration hash,
  every module's content hash and its provenance hashes, and missing any one of them produces wrong
  CSS from a stale entry — against a requirement that says deleting the cache must never change
  output. Turborepo already replays an unchanged build in 1.7 s, which is the saving people actually
  wanted. Revisit if the engine's share ever becomes visible; the measurement to re-run is
  `kirana-style check --stats` and the corpus benchmark.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md),
  the roadmap.

### D-050 — Source in the workspace, compiled output in the package

- **Status:** Accepted. Refines D-040.
- **Decision:** The workspace keeps consuming `@kirana-style/*` as TypeScript source (D-040 stands for
  everything inside this repository). What a user installs is built at pack time by
  `scripts/pack.ts` in a staging copy: each source file compiles to one ESM file with its
  declaration (`vite-plus/pack`, declarations by tsrs), `exports` point at `{ types, default }`,
  `workspace:` and `catalog:` versions are resolved, development fields are dropped, and `npm pack`
  writes the tarball. Relative imports therefore carry their `.ts` extension, which is what makes
  the rewrite produce imports Node resolves (D-040's extensionless imports are withdrawn; a workspace consumer that type-checks the source sets `allowImportingTsExtensions`, as every one here does). The native
  engine ships as `@kirana-style/compiler-<triple>`, one per KRN-INT-007 target, listed in
  `@kirana-style/compiler`'s `optionalDependencies`; the Driver loads that package first, falls back to a
  `kirana.<triple>.node` next to itself only when the package is not installed (the workspace case),
  and rethrows when it is installed but fails to load. Linux gnu builds link against glibc 2.17,
  their C (mimalloc, D-123) is compiled against that glibc's headers, and the build fails when an
  engine needs a symbol glibc 2.17 lacks.
- **Rationale:** A one-to-one compile needs no bundler, so `tsdown` (doc 11's original choice) would
  add a dependency to do what the TypeScript compiler already does — and a package that is compiled
  file by file keeps its module graph, which is what a consumer's own bundler tree-shakes. Keeping
  source in the workspace keeps D-040's benefit (no stale output) where every consumer lives, while
  the install tests prove the built form. A broken installed engine is reported instead of
  masked, because falling back to a different binary would hide the one fault a user can act on.
  Building on the runner's glibc (2.39 on `ubuntu-24.04`) would refuse to load on Debian 12,
  Ubuntu 22.04 and RHEL 9. 0.4.0 did, through its C alone: napi's cross toolchain reaches cc-rs
  through `TARGET_CC`, which cc-rs reads only when the target is not the host, so mimalloc was
  compiled by the runner's gcc, whose C23 headers turned `strtol` into glibc 2.38's
  `__isoc23_strtol`. The link succeeded and the engine failed to load.
- **Elaborated in:** [11-integrations](./11-integrations.md#package-managers-and-distribution),
  the repository notes.

### D-051 — Ecosystem before developer experience

- **Status:** Accepted.
- **Decision:** The milestones run M4 (ecosystem), M5 (utility surface), then M3 (developer
  experience). Language-server support for utility strings moves from M5 to M3, because the language
  server does not exist before M3. M4 includes installation and compatibility tests in CI: packed
  tarballs installed with every supported package manager on every supported OS, and every host
  example built and checked in a browser.
- **Rationale:** An engine nobody can install outside this repository cannot be evaluated by anyone
  else, and the adapters and frameworks are what decide whether it can be adopted at all; editor
  support improves the experience of people who have already adopted it. Proving installation on
  every change, rather than at release, catches the platform- and package-manager-specific failures
  that only show up there — Yarn resolving every optional platform package is one, found while
  building the matrix.
- **Elaborated in:** the roadmap.

### D-052 — How a host without Vite finishes the stylesheet

- **Status:** Accepted.
- **Decision:** Every adapter compiles modules the same way and differs only in where the finished
  stylesheet goes:
  - **Rolldown alone** does not bundle CSS: the adapter emits the stylesheet as an asset of its own
    (`kirana.css`, configurable) and the import of `@kirana-style/core/stylesheet.css` yields that name.
  - **webpack and Rspack** treat the entry as ordinary CSS; the loader answers it with the
    placeholder, and the plugin writes the finished stylesheet into the emitted asset at
    `processAssets`' optimize stage — after every module, before the CSS minimizer, and before
    `realContentHash` renames the file by its real content.
  - **Bun** loads the entry as the placeholder and rewrites the emitted CSS file in `onEnd`.
  - Every compiler that builds one project — root and configuration — shares one Driver.
- **Rationale:** Rebuilding the stylesheet module once every module is built (`finishModules` +
  `rebuildModule`) would let the host hash the right content from the start, and works on webpack,
  but Rspack 2 panics doing it under Rsbuild's CSS extraction ("should have event sender"); filling
  the asset works on both, and `realContentHash`, on by default in production in both, keeps the
  name honest. Sharing the Driver is what makes Next.js work: a server component is compiled only by
  the server compiler, and the stylesheet is written by the client one.
- **Consequences:** With `realContentHash` off, or a Bun `naming` pattern that hashes CSS, the file
  name carries the placeholder's hash. Development servers other than Vite's rewrite the stylesheet
  on every watch build but send no CSS hot update yet.
- **Elaborated in:** [11-integrations](./11-integrations.md#bundlers-and-build-tools).

### D-053 — Components compile their scripts; template bindings merge at runtime

- **Status:** Accepted.
- **Decision:** Vue, Svelte and Astro components are compiled when the host reads them: each script
  block is compiled by the engine as a module of its own, and each `sx` binding in the template
  becomes a spread of the private runtime's `sx()` with the `class` attribute (Vue
  `v-bind="…"`, Svelte and Astro `{...…}`, the element's own `class` and `style` folded in). The
  framework's own parser finds the blocks and bindings. Astro users install `@kirana-style/astro`, which
  renames the finished stylesheet after Astro has written its pages.
- **Rationale:** Compiling after the framework would mean reading each framework's private output;
  one TSX module per component cannot express template scope (`{#each}` items, slot props). Merging
  at runtime costs one call per bound element and uses the same merge as dynamic `sx` in JSX, so the
  classes are the ones JSX would produce. Compiling at `load` rather than `transform` is what works
  on Astro, whose plugin compiles `.astro` files ahead of every user plugin. Full comparison:
  `packages/kirana/design-notes/sfc-masking.md`.
- **Consequences:** `css()` inside a template expression is not compiled (it throws when run);
  template bindings get no element diagnostics; every bound element merges at runtime.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks).

### D-054 — Published libraries ship styles uncompiled

- **Status:** Accepted. Supersedes the `kirana-style build --library` manifest in KRN-INT-008.
- **Decision:** A published Kirana library ships its `css()` calls uncompiled and no CSS; an
  application lists it in `libraries`, and every adapter compiles that package's modules from
  `node_modules` with the application's own. `kirana-style build --library` and `kirana.manifest.json`
  are withdrawn.
- **Rationale:** A precompiled library bakes its compiler version and configuration into class
  names. Through the real runtime, `cx(libraryStyle, appOverride)` keeps both classes when the
  prefixes differ (`"ds50_aaaa k50_bbbb"`), so the override wins only by stylesheet order; and a
  library built before this repository's hash widening (`b527766`) ships the same declaration twice
  beside the application's. Compiling in the application costs nothing measurable — 106 files in
  63 ms — and gives exact deduplication, one configuration and cross-package tokens with no manifest
  format to version. Evidence and the rest of the comparison:
  `packages/kirana/design-notes/published-libraries.md`.
- **Consequences:** An application without Kirana cannot use a Kirana library. A library that is not
  listed throws at its first `css()` with a message naming `libraries`.
- **Elaborated in:** [11-integrations](./11-integrations.md#monorepos-and-published-libraries).

### D-055 — The WASI engine is the fallback, and must match native byte for byte

- **Status:** Accepted.
- **Decision:** The engine is also built for `wasm32-wasip1-threads` (napi-rs with emnapi) and
  published as `@kirana-style/compiler-wasm32-wasi` (`cpu: ["wasm32"]`, so only a WebContainer or an
  explicit install gets it). The Driver loads it when no native addon is installed, when one is
  installed but fails to load (with a warning), or when `KIRANA_FORCE_WASI=1`; `Driver.engine` says
  which is running. CI installs it, forces it, builds an example and requires the stylesheet to be
  byte-identical to the native engine's.
- **Rationale:** KRN-INT-006. Measured on the demo and component library (106 files), the WASI engine
  wrote the same 79,443-byte stylesheet and the same compiled code as native, 2.2× slower (136 ms
  against 63 ms) — acceptable for a fallback. napi-rs 3 links against emnapi 2, which is still a
  prerelease (`2.0.0-alpha.5`); it is a build-time library and pinned.
- **Elaborated in:** [11-integrations](./11-integrations.md#runtimes).

### D-056 — Conformance on every host means the same atoms as on Vite

- **Status:** Accepted. Restates M4's exit criterion "full three-way conformance passes on every host".
- **Decision:** Conformance is measured on Vite, where the three applications are built and compared
  with the StyleX port and the Tailwind original. Every other host must compile the same source to
  the same Kirana atoms: CI builds one React example on Vite, Rolldown, webpack, Rsbuild, Next.js,
  Bun and esbuild and requires identical class-name sets (`examples/compare-atoms.ts`); since dense
  names became the default on the Vite and Rolldown hosts, identical among the examples of
  each kind of name, and of the same shape across the two. The three applications are not rebuilt
  with every bundler.
- **Rationale:** An adapter only passes a module's source to the one engine and places its output
  (D-028); what styles a page is the engine's output, whose byte-for-byte determinism across
  platforms and thread counts is already checked on the full corpus. What an adapter can still get
  wrong — dropping a module, compiling one twice, losing the atoms of a compiler it did not see
  (Next.js's server components, found this way) — shows as a different atom set. Rebuilding
  TanStack Start applications with webpack, Rspack, esbuild and Bun would mean porting their
  routing and server rendering to each, which tests the port, not Kirana.
- **Elaborated in:** the roadmap,
  [11-integrations](./11-integrations.md#bundlers-and-build-tools).

### D-057 — Utilities lower to the object a person would write

- **Status:** Accepted. Answers where the utility surface belongs; builds KRN-API-012.
- **Decision:** String values of `sx` are utilities. A preset declares a utility grammar as data —
  where scale values come from (module and export), what each utility root sets, what each variant
  is — and the engine lowers a string to the style object it stands for, reading scale values
  through the same import resolution a real `import` uses, then passes that object to the function
  `css()` uses. Strings only, no template tags; a template literal with substitutions is
  `utility-not-static`. `@kirana-style/preset-scales/preset` ships Tailwind v4's names over its scales.
- **Rationale:** One style path means the utility and object forms produce the same atoms by
  construction, and every diagnostic applies to both; a property test generated from the grammar
  (6,915 utilities) holds that. Keeping the vocabulary as data keeps compiler code out of presets
  (KRN-TOK-008) and lets an application point a scale at its own semantic tokens. Template tags add
  a function the type checker cannot help with for nothing a string does not already give.
- **Consequences:** `!important`, `group-*`/`peer-*` and arbitrary selector variants are not
  utilities (`utility-unsupported`, pointing to the cascade, `relation` and `select`). The preset is
  imported from its own entry, since a configuration file runs uncompiled.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#the-utility-surface),
  `packages/kirana/design-notes/utility-surface.md`.

### D-058 — The Tailwind codemod shares the utility lowering

- **Status:** Accepted. Builds the second row of KRN-API-013.
- **Decision:** `kirana-style migrate tailwind` has no Tailwind parser of its own. The utility lowering moves
  into `kirana_utility`, which describes values symbolically (a token by module, export and path;
  negation, alpha, text around tokens); the engine renders them as IR, the codemod as source
  (`color.blue[600]`, `` `calc(${space[2]} * -1)` ``). What a string cannot say but an object can —
  relations, contextual targets, arbitrary properties, `dark:` as `light-dark()` — is the codemod's own.
  The grammar grows the mechanisms the Tailwind original needed, as data: numbers that are not keys,
  `(--x)`, pseudo-element variants, Tailwind's built-in variant forms, and composed utilities through
  `{scale.key}` token references, with the preset's `compose` tokens registered `inherits: false`.
- **Rationale:** one lowering makes the codemod's output compile to the atoms of the string it
  replaced (a test compares them), and every vocabulary fix helps both surfaces. The codemod departs
  from those atoms in one place: on a host element whose one static class list is all it is
  styled with, and that no contextual rule in the project can reach with a layer, a composed property
  is written resolved (`` boxShadow: `0 0 0 1px ${theme.border}` ``, `borderStyle: "solid"`), since no
  other class can add a layer there and the resolved value is what a hand port writes; components,
  recipes and joined styles keep the layers, which Tailwind combined across their classes. Measured on the
  Tailwind original of the shadcn/ui port: 1,183 report items with the first grammar, 535 after these additions, with 8
  compile errors left, all reported (`design-notes/migrate-tailwind.md`).
- **Consequences:** filters are not composed yet (Tailwind's chain relies on empty `var(--x,)`
  fallbacks, which a token cannot express); the `tw-animate-css` plugin's utilities are not in the
  preset; `cn` conflict deletions and wrapper defaults are not detected. A grammar's relative modules
  are resolved from the project root when the configuration is read.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#migration-codemods),
  `packages/kirana/design-notes/migrate-tailwind.md`.

### D-059 — Unset registered tokens; the animation vocabulary in the scales preset

- **Status:** Accepted. Extends KRN-TOK-011 and D-058. Amended 2026-12-09: an inheriting one gets no
  `@property`.
- **Decision:** A registered token of the universal syntax may have no value: `@property` without
  `initial-value`, and references written `var(--k…,)`; when it also inherits, no `@property` at all.
  `@kirana-style/preset-scales` composes Tailwind's filter and backdrop-filter chains through such
  tokens, and carries tw-animate-css's vocabulary
  (`animate-in`/`out`, `fade-*`, `zoom-*`, `spin-*`, `blur-in`/`out`, `slide-in-from-*`,
  `slide-out-to-*`, the accordion, collapsible and caret animations) with Tailwind's `spin`, `ping`,
  `pulse` and `bounce`, as keyframes and registered layers whose initial values are the plugin's
  fallbacks. `duration-*` and `ease-*` also set the animation's duration and easing layers, and
  `delay-*` the animation delay, as the plugin's utilities do.
- **Rationale:** Tailwind's filter chain is `var(--tw-blur,) var(--tw-brightness,) …`; a token that
  always has a value could only give an identity (`blur(0)`), which computes to a different `filter`
  than the original. With unset tokens the output has the same shape. Such a token that inherits is
  what an unregistered custom property already is (any value, inherited, starting unset), so its rule
  registered nothing: this repository's docs site carried twelve, 528 bytes of its stylesheet. It
  stays off `:root` either way, so it still starts unset. The animation utilities were 163
  of 535 report items on the Tailwind original, and shadcn/ui depends on the plugin, so they belong
  with the preset its users adopt; the plugin is MIT and credited.
- **Consequences:** `slide-in-from-start`/`end` (direction-dependent declarations) are not in the
  grammar. `animation-duration-*` and `duration-*` set the same layer, so the later one in a string
  wins where Tailwind would prefer `animation-duration-*`; the accordion animations keep the plugin's
  0.2 s default and do not follow `duration-*`.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md), `packages/kirana/design-notes/utility-surface.md`.

### D-060 — Uniform box utilities lower to both logical axes

- **Status:** Accepted. Refines D-057.
- **Decision:** `p-*`, `m-*`, `scroll-p-*`, `scroll-m-*` and `inset-*` lower to their two logical axes
  (`paddingBlock` and `paddingInline`), not the physical shorthand (`padding`).
- **Rationale:** the value is the same on all four sides, so both forms compute identically in every
  writing mode. What differs is merging: shadcn/ui relies on `cn()` (tailwind-merge) deleting an
  earlier `py-4` when a caller passes `p-0`, and under Kirana's ladder a physical `padding` loses to a
  narrower logical `paddingBlock` whatever the order (KRN-CAS-008 rule 7). Written as the axes, a
  later `p-0` replaces the earlier `paddingBlock` entry for entry. Measured on the migrated Tailwind
  original's `web` page: the tooltip trigger's `Card` (`p-0` over the card's `py-4`) was 96 of 843
  differences, all gone.
- **Consequences:** `p-4` is two atoms instead of one. `pt-4` after `p-0` still wins (narrower), as in
  Tailwind; `pt-4` before `p-0` also wins, where tailwind-merge would have deleted it.
- **Elaborated in:** `packages/kirana/design-notes/utility-surface.md`.

### D-061 — A contextual target may carry pseudo-classes and classes

- **Status:** Accepted. Extends KRN-CAS-006. Amended 2026-10-30: classes.
- **Decision:** `select.child()` and `select.descendant()` take one compound selector: an optional
  element name, classes, attribute selectors and pseudo-classes (`span:last-child`, `a:hover`,
  `svg:not([data-icon])`, `.ts-chart__grid`, `svg.ts-chart:hover`). A class is a plain CSS identifier,
  without escapes. Combinators, pseudo-elements and IDs stay errors, and a refused target is reported
  once, as `unsupported-contextual-target`, not again as the `dynamic-key` its call becomes.
- **Rationale:** a pseudo-class is as verifiable as an attribute — it names the target's own state or
  position, not markup the compiler cannot see — and contextual rules live in their own layer, below the
  target's own styles, so the ladder is unaffected. shadcn/ui's `[&>span:last-child]:truncate` and
  `*:hover:…` had no Kirana form: 58 of the migrated Tailwind original's report items were targets or
  target states. Classes were left out because Kirana's own class names are hashes and a handwritten
  class is markup the compiler cannot see, but a data attribute is just as unseen, and the ban held
  nothing: `[class~="x"]` and `:not(.x)` were already accepted. A class is the only hook a library's
  markup offers (TanStack Charts' `<g class="ts-chart__grid">`; upstream shadcn reaches into Recharts
  with `[&_.recharts-cartesian-grid_line]`), and it changes nothing Kirana relies on: the target is
  hashed into the atom's class, written inside `:where()` in `kirana.contextual`, and never read by the
  merge or the class map (D-069).
- **Consequences:** a target naming one of Kirana's own classes compiles but breaks when the hash
  changes; such a target is written as a relation or a data attribute instead. `migrate tailwind`
  lowers `[&_.foo]:` and `*:[.foo]:`; a class followed by a combinator (`[&_.a_b]`) is still reported.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-062 — A build checks R1 only for relations it compiled

- **Status:** Accepted. Narrows R1 (08) in a bundler build; `kirana-style check` is unchanged.
- **Decision:** in a build, a relation read whose declaring module the build never compiled is not
  reported as `relation-without-anchor`. `kirana-style check`, which compiles every module of the project,
  still reports it when no module anywhere applies the anchor.
- **Rationale:** a style's import of a relation is removed with the style, so the declaring module
  enters the build only when something else imports it. A shared component reading an ancestor that
  only some applications render — the migrated `InputGroup` reading `in-data-[slot=combobox-content]`
  in `apps/web`, which renders no combobox — failed the build although the read is correct and simply
  never matches there. When the declaring module is compiled, R1 applies as before: a relation declared
  and read with no anchor anywhere in the build is still an error (fixture `relations-project-wide`,
  and `relations-declared-outside-build` for this case).
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-063 — The M3 lint rule set

- **Status:** Accepted. Resolves the candidate rules of KRN-DX-009.
- **Decision:** `@kirana-style/eslint-plugin` ships nine rules (eleven since `no-dark-variant` and
  `no-class-helpers`; Biome in D-079). `recommended` (problems that lose styles or
  that the build reports): `diagnostics`, `sx-last`, `no-conflicting-props`,
  `override-keeps-conditions`, `no-classname-on-sx`, `no-unused`. `strict` adds the stylistic and
  advisory ones: `sort-properties`, `prefer-token`, `finite-bridge`. Of the candidates, unused handles
  and variants became `no-unused` and a `className` reaching an `sx` component became
  `no-classname-on-sx`; restricted overrides (`Sx<"color">`) are a type-level feature of
  `@kirana-style/core`, not a lint rule, and are not built; the codemod's "outranks a contextual rule"
  report stays a migration report. Two rules were added: `no-conflicting-props` (StyleX has the same
  rule for `stylex.props`) and `override-keeps-conditions`, the carried "plain value after a
  component's conditional entries" item, reported only for structural (attribute) conditions so a
  component's `:hover` over a caller's plain value — usually intended — is not flagged.
- **Rationale:** each rule either prevents a style that silently never applies or relays the compiler;
  none re-implements CSS validation, which `diagnostics` already carries at the property's span. The
  repository lints itself with `recommended`; on first run it found 19 ambiguous-precedence warnings in
  `packages/ui` that were declared exclusive in `uiConfig` but invisible to a tool run inside the
  package (it now has `kirana.config.ts`), three real ambiguous-precedence ties, an unsplittable
  shorthand, and 21 unused style handles in the docs
  app (19 removed, two kept for a commented-out logo mark).
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#lint).

### D-064 — Editors live under `editors/`, and run the project's own engine

- **Status:** Accepted. Settles doc 16's `packages/vscode` against doc 22's `editors/vscode`. The
  command's name follows D-082.
- **Decision:** the VS Code and Zed extensions live in `packages/kirana/editors/`. Neither bundles the
  engine: both start the project's own `node_modules/.bin/kirana-style lsp`, falling back to a
  configured path, so the editor runs the exact engine release the build does (KRN-DX-001).
- **Rationale:** an extension that bundled its engine would disagree with the build the day the
  project upgrades Kirana, which is the failure the language server exists to prevent.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#language-server),
  the repository notes.

### D-065 — Turbopack through a loader and a PostCSS plugin

- **Status:** Accepted. Closes the risk that Turbopack stays unsupported.
- **Decision:** Next.js with Turbopack is supported by two packages. `@kirana-style/next` exports
  `withKirana`, which adds a Turbopack loader rule for the project's scripts and keeps the webpack
  plugin for `next build --webpack`; `@kirana-style/postcss` replaces the `@kirana;` directive in a global
  stylesheet with the stylesheet of the whole project. `@kirana-style/webpack/next` stays for webpack-only
  projects.
- **Rationale:** Turbopack runs loaders and PostCSS, not bundler plugins, so nothing sees every module's
  atoms in one place. Tailwind CSS v4 and StyleX solve the same problem the same way. Kirana needs no
  coordination between the two sessions because a class name never depends on build order (D-037).
- **Trade-off:** the plugin compiles every script of the project, so atoms of a component nothing
  imports are emitted, and the project is compiled twice. Measured in `design-notes/turbopack.md`
  (53 ms for the 104 scripts of `apps/docs` cold, 5 ms after an edit).
- **Elaborated in:** [11-integrations](./11-integrations.md#bundlers-and-build-tools).

### D-066 — `kirana-style init` edits after showing a diff, and never installs unasked

- **Status:** Accepted.
- **Decision:** `kirana-style init` detects the framework, bundler and package manager, then writes
  `kirana.config.ts`, wires the adapter into the host's configuration and adds the stylesheet. It shows
  every change as a diff and asks before writing (`--yes` skips the question, `--dry-run` only shows).
  It prints the install command and runs it only with `--install`. Where a configuration file is not in
  a shape it recognises, it prints the step to do by hand instead of guessing. It reads the
  configuration's own keys, comments, strings and nested objects aside, and never writes one that is
  there already: the later of two keys wins and no bundler says so. `doctor` reports an adapter in a
  replaced key, or imported and never used, for the same reason.
- **Rationale:** setup touches files a project owns; a diff makes the change reviewable, and a printed
  command keeps the package manager's lockfile under the user's control.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#cli).

### D-067 — Qwik is a JSX mode, on Qwik 2

- **Status:** Accepted.
- **Decision:** `jsx: "qwik"` compiles `sx` to `class`, detected from `jsxImportSource`
  `@qwik.dev/core` or `@builder.io/qwik`. Supported on Qwik 2, which runs on Vite 8.
  `@kirana-style/core/qwik` types `sx`. The Vite adapter gains a second plugin, `kirana:late`, that fills
  stylesheet assets added after its first `generateBundle` pass.
- **Rationale:** Qwik's JSX differs from Solid's only in its runtime; the attribute and the source are
  the same, so a mode is enough and no framework engine is added. Qwik 1 supports Vite 7 and older,
  and `@kirana-style/vite` requires Vite 8.
- **Trade-off:** Qwik 2 was a release candidate (2.0.0-rc.0) when this landed; the example pins it.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks).

### D-068 — Angular through a runtime directive, and builders for the CLI

- **Status:** Accepted; amended 2026-10-29.
- **Decision:** `@kirana-style/angular` styles Angular templates with `SxDirective` (`[sx]`), which merges
  handles with the private runtime. Analog compiles after Angular, through the Vite adapter with
  `enforce: "post"`. The Angular CLI uses Kirana's builders, which hand Angular a compiled mirror of
  the sources (`.kirana/`) through `fileReplacements`. The directive's partial declarations
  (`ɵɵngDeclareFactory`, `ɵɵngDeclareDirective`) are written by hand under `src/fesm2022/`. A part
  merges its own handles with its caller's through `partSx(own, sx)` and provides `SX_PART`
  (`provideSxPart()`), and `SxDirective` on its element applies nothing.
- **Rationale:** a template reaches only component members, so a compile-time rewrite of `sx` would
  need Angular's template compiler, a framework engine D-028 rules out. Angular reads sources from
  disk through its own TypeScript host in both `@angular/build` and Analog, so a source transform
  before it is impossible; Analog emits one module per file, which can be compiled after, and the CLI
  honours `fileReplacements`, which redirects module resolution. The declarations are hand-written
  because this workspace's TypeScript 7 has no JavaScript API for `ngc`; under `fesm2022/` because
  Analog's linker processes only files on such a path.
  A part and `SxDirective` both read the one `[sx]` binding, and a class the directive added was
  dropped when the part's `[class]` binding changed; making the part host `SxDirective` instead
  fails, since Angular refuses a directive matched twice on one element (`DUPLICATE_DIRECTIVE`) and
  the template imports it. `props()` does not serve a part either: the CLI builders type-check the
  compiled copy, where the caller's handles are class strings `props()`'s `Sx` refuses.
- **Trade-off:** the merge runs in the browser (the private runtime, under 1.1 kB gzipped) instead of at
  build time, and the CLI compiles the source root twice (once into the mirror, once by Angular). A
  part merges its own styles with the caller's, as a component does everywhere else.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks),
  `design-notes/angular.md`.

### D-069 — Server templates read a class map

- **Status:** Accepted.
- **Decision:** `classes: { modules, out }` in `kirana.config` makes `kirana-style build` and `kirana-style dev`
  write a class map: every handle the modules export, by name (dotted inside objects), as its class
  string, with the prefix and the two box-family bounds. Template helpers in PHP (Laravel's `@kirana`,
  Symfony's Twig `kirana()`), Ruby (Rails' `kirana`), Elixir (Phoenix's `kirana/1`) and Node.js
  (AdonisJS's Edge `kirana()`) merge named strings with the runtime's rules. A recipe or runtime
  value among the exports is `classes-not-static`; a name the editor cannot find is
  `unknown-class-name`.
- **Rationale:** a server template cannot call `css()`, and these frameworks render most of their
  pages from templates. Class names already carry their merge rules, so a template needs only the
  strings and a port of the merge, not the engine.
- **Trade-off:** every exported style is emitted whether a template uses it or not, and the merge is
  ported to four languages; each port is held to `fixtures/merge/vectors.json`.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks), `design-notes/class-maps.md`.

### D-070 — Parcel through a transformer and the PostCSS plugin

- **Status:** Accepted.
- **Decision:** `@kirana-style/parcel-transformer` compiles scripts in Parcel's workers; `@kirana-style/postcss`
  writes the stylesheet where `@kirana;` stands, as for Turbopack (D-065). Parcel requires
  transformer packages to be named `parcel-transformer-*`.
- **Rationale:** Parcel has no hook that sees every module, as Turbopack has none.
- **Elaborated in:** [11-integrations](./11-integrations.md#bundlers-and-build-tools).

### D-071 — Gatsby through its webpack stages

- **Status:** Accepted.
- **Decision:** `@kirana-style/gatsby` is a Gatsby plugin whose `onCreateWebpackConfig` adds the webpack
  plugin to every stage; the stages share one session, as Next.js's compilers do.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks).

### D-072 — Ember after Embroider; `externals` for bundler-provided modules

- **Status:** Accepted.
- **Decision:** `@kirana-style/ember/vite` runs the Vite adapter after Embroider (`enforce: "post"`) and
  takes `.gjs`/`.gts` modules, so `css()` works in template-tag components; templates merge handles
  with the `sx` helper, a plain function over the runtime. A new configuration key, `externals`,
  lists specifier prefixes a bundler provides and Node.js resolution cannot find; imports from them
  are runtime values without `unresolved-import`. `kiranaEmber()` adds `@ember/`, `@glimmer/` and
  `@embroider/virtual/`; a Meteor app sets `meteor/`.
- **Rationale:** a template-tag module is not JavaScript until Embroider compiles it, and Ember's own
  modules exist only in Embroider's resolver; without `externals` every component warned.
- **Elaborated in:** [11-integrations](./11-integrations.md#frameworks).

### D-073 — Meteor through its Rspack integration; cached modules are compiled from disk

- **Status:** Accepted.
- **Decision:** Meteor 3.4+ bundles app code with Rspack, so `@kirana-style/rspack` is its adapter
  (`rspack.config.js`, peer `@rspack/core` `^1.7.0 || ^2.2.8`). The webpack/Rspack plugin compiles,
  at `finishModules`, every script module the compilation holds that its loader did not compile in
  this process — a persistent cache restores modules without running loaders — before it writes the
  stylesheet.
- **Rationale:** Meteor turns Rspack's persistent cache on for every build; without the pass a cached
  build wrote a stylesheet with no atoms. Any webpack or Rspack project with `cache: { type:
  "filesystem" }` had the same gap.
- **Elaborated in:** [11-integrations](./11-integrations.md#bundlers-and-build-tools).

### D-074 — `firstThatWorks()`: one atom, the preferred value last

- **Status:** Accepted.
- **Decision:** `firstThatWorks(preferred, ...fallbacks)` compiles to one atom whose value carries every
  member, joined by a record separator that cannot occur in a CSS value; the writer emits one
  declaration per member, the preferred last. Members expand and validate one by one and must set the
  same longhands. Members must be static; there is no runtime fallback. One member is that member.
- **Rationale:** one atom keeps merging, class names and deduplication unchanged, and the order of the
  arguments matches StyleX and `var()`. A run whose members expand differently (a `var()` shorthand
  against a splittable value) would leave a browser with a fallback on some longhands and the preferred
  value on others, so it is an error rather than a surprise.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#firstthatworks).

### D-075 — `positionTry()` is a definition, and its block is checked

- **Status:** Accepted.
- **Decision:** `positionTry(block)` is a named definition like `keyframes()`: a dashed ident hashed from
  the block, an `@position-try` rule in `kirana.tokens` emitted only when referenced (by value, by
  string, or across modules). The block accepts only the properties `@position-try` applies — inset,
  margin, sizing, self-alignment, `position-anchor`, `position-area` — with plain values.
- **Rationale:** a browser drops any other declaration in the block silently, which is the failure
  Kirana reports instead (P6). A fallback has no state of its own, so conditions are rejected rather
  than ignored.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#positiontry).

### D-076 — `viewTransition()`: the handle is the class name

- **Status:** Accepted.
- **Decision:** `viewTransition(parts)` returns a handle with one marker class that names itself as
  `view-transition-class`; its runtime value, a class string, is therefore both a style for `sx` and the
  name a framework's transition API takes. Parts style `::view-transition-*(*.class)` under `media()` and
  `supports()` only. Kirana never assigns `view-transition-name`.
- **Rationale:** Kirana elements take `sx`, not `className`, while React's `<ViewTransition>` and
  StyleX-shaped code want a class name. One value serves both without a separate `.name`. A
  transition name must be unique per element, so it belongs with the data that makes it unique.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#viewtransition).

### D-077 — `kirana-style doctor --report`: a bug report that is safe to paste

- **Status:** Accepted.
- **Decision:** `kirana-style doctor --report` writes a Markdown issue body (or JSON with `--json`) from the
  doctor's checks, the engine's hidden `kirana-style report` (version, work counts, stylesheet size, each
  diagnostic code with its count and first location) and, with `--trace`, `kirana-style trace` output. It
  never includes source text; the project root, home directory and user name are replaced, and
  configuration values under keys that name a secret are masked.
- **Rationale:** a bug report should carry what CONTRIBUTING asks for without a second round trip, and
  a dump of source and absolute paths is something people should not have to scrub before posting.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#cli).

### D-078 — Agent skills live in the repository, and their references are generated

- **Status:** Accepted.
- **Decision:** two skills, `kirana` and `kirana-migrate`, in `skills/` at the repository root, installed
  with `npx skills add`. A skill holds rules and a workflow, and links to the markdown docs instead of
  copying them. Its diagnostics and lint references are generated from the compiler's catalogue and the
  lint plugins; what to do about each diagnostic is written once in the generator, which fails when a
  code has no line.
- **Rationale:** `llms.txt` explains Kirana when an agent asks; a skill is loaded by the agent itself
  when the task matches, which is what stops Tailwind habits. References copied by hand would drift from
  the compiler; generated ones cannot.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#agent-skills).

### D-079 — Biome gets the syntactic rules; the compiler's reach Biome through `check`

- **Status:** Accepted.
- **Decision:** `@kirana-style/biome-plugin` ships the four rules a GritQL pattern can express exactly, held to
  the ESLint originals' reports by a test. Rules that need the compiler or another file, and the two
  whose analysis GritQL cannot express (`no-unused`, `sort-properties`), are not approximated.
- **Rationale:** an approximate rule that disagrees with the ESLint one would undo the promise that lint
  and build never disagree. `kirana-style check --format github` gives a Biome project the compiler's own
  diagnostics in CI.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#lint).

### D-080 — `kirana-style export`, schema 1

- **Status:** Accepted.
- **Decision:** the design system as JSON, from the session's own records: tokens from the token
  catalogue, themes, recipes and named definitions from modules' evaluated exports, relations from the
  relation registry. A field is added without changing `schema`; renaming or removing one changes it.
- **Rationale:** an agent or a design tool should use the names a project has, without parsing its
  source; a sorted, stable file diffs cleanly in review.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#design-system-export).

### D-081 — `check --format github` and `--max-warnings`

- **Status:** Accepted.
- **Decision:** `github` prints one workflow command per diagnostic (`::error file=…,line=…,col=…,title=KRN… name::message`,
  infos as notices, `%`, CR and LF escaped, and `:` and `,` in properties); `--max-warnings n` exits 1
  above `n` warnings. An unknown `--format` is a usage error, not human output.
- **Rationale:** CI should fail on warnings without re-levelling them in configuration, and show each one
  on the line it concerns.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#cli).

### D-082 — One command name, `kirana-style`

- **Status:** Accepted.
- **Decision:** The command line is the unscoped npm package `kirana-style`, and its binary is
  `kirana-style`, the same name everywhere: `npx kirana-style@latest init` for a first run, then the
  project's own install for every other command. `kirana-style init` adds `kirana-style` to the dev
  dependencies; `@kirana-style/compiler` no longer declares a binary, and the Rust standalone binary
  is `kirana-style` too. The editor extensions look for `node_modules/.bin/kirana-style` and then
  `kirana`, the 0.1.0 name.
- **Rationale:** npm refuses the unscoped `kirana` as a typosquat of an existing package and will not
  make an exception, so `npx kirana` can never run Kirana. Two names (`kirana-style` for the first
  run, `kirana` after it) taught a command that only worked half the time; one name works in every
  context, and a project that wants a shorter one adds a script.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#cli).

### D-083 — The runtime merge is cached, and its budget is 1.1 kB

- **Status:** Accepted (2026-10-17). Amends KRN-DYN-005 (1.0 kB to 1.1 kB). Amended 2026-12-11:
  one shared instance for the default prefix, and `recipe()` apart; 2026-12-12: the Angular and
  Ember adapters merge with it.
- **Decision:** `sx()` in `@kirana-style/core/internal` keeps the props it merged, keyed by
  `JSON.stringify` of its arguments, and answers the same inputs from that cache with a copy; the
  cache starts over at 4,096 entries. The private runtime's budget becomes 1,100 bytes minified and
  gzipped; with the cache it is 1,075.
  - Amended 2026-12-11: the module exports one ready-made instance per class attribute for the
    default prefix, `kClassName` and `kClass`, and a compiled module (and a component's template)
    imports the one it needs instead of calling `runtime("k", …)` itself, so a build carries one
    instance and one cache. A module with another prefix still creates its own. `recipe(instance,
    table)` is its own export, in its own file, which only a module that resolves a recipe at runtime
    imports. The budget counts what every merging module imports: the merge and the two instances,
    998 bytes; `recipe()` adds 138 when a module brings it in (the test bounds it at 150). Measured as
    a real Rolldown bundle, minified: the runtime and one instance call went from 1,139 bytes gzip to
    985 without recipes and 1,135 with them, and the docs site's client JavaScript no longer repeats
    the instance call in every module that merges.
  - Amended 2026-12-12: the adapters that merge at runtime, Angular's `[sx]` and `partSx` and
    Ember's `sx`, take `kClassName` for the default prefix instead of an instance of their own:
    neither framework has JSX, so it is the instance their projects' compiled modules import, and
    the attribute only names the key `sx()` returns the classes under. An Angular page whose
    modules merge or bridge a value held two instances and two caches, and now holds one; the
    examples' client JavaScript grows by 4 to 15 bytes gzip for it.
- **Rationale:** kirana-lab's large-dom corpus measured Kirana behind StyleX, StyleX (SWC) and Tailwind
  CSS on a table of thousands of rows (filter 1.11–1.25×, heap 1.12–1.26×) with style recalculation
  and layout level or better: the cost was `sx()` merging a component's class string afresh on every
  render. With the cache, in one session on one machine, Kirana ÷ StyleX went to 0.962 on the filter,
  0.977 on rendering every row again and 0.947 on the heap. The 1.0 kB budget was a first plan, not a
  limit anything was measured against; 76 bytes for that is worth it.
- **Trade-off:** 76 bytes in every module that uses the runtime. A faster key (walking the handles)
  was measured and rejected: 146 bytes for no difference a page shows. Splitting the runtime so that
  a module imports only what it uses (147 bytes of `recipe()`) is the way to win room back; it was
  taken on 2026-12-11. One shared cache also shares its bound: 4,096 entries for the build, where each
  module had its own.
- **Elaborated in:** [09-dynamic-styles](./09-dynamic-styles.md#private-runtime),
  `design-notes/runtime-merge.md`.

### D-084 — Dense names: production renames the hashes after the build

- **Status:** Accepted (2026-10-19); the default of a production build since 2026-11-03,
  with `names: "hashed"` to keep the structured names. Definitions amended 2026-11-03,
  2026-12-09 and 2026-12-11; custom property codes amended 2026-12-11. Amends D-037: development and production share the cascade order and the names'
  structure, and a dense build differs only in the two hash segments.
- **Decision:** A production build on the Vite or Rolldown host renames every class name the compiler
  wrote, and the stylesheet, unless the host is given `names: "hashed"` or the project has a class map
  (which `names: "dense"` refuses).
  - Each 4-character condition hash becomes a code of 1–2 characters, never 3.
  - Each 4-character value hash becomes a code of 1–2 characters from the space of its property's
    family: a shorthand, the longhands it unfolds into (D-045) and every shorthand that reaches one
    of them share one space, since an unfold copies a value segment between exactly those. A
    property no shorthand reaches, and a custom property, has a space of its own (amended
    2026-11-04; before, one space served the whole build, so most codes in a large application took
    two characters where one would do).
  - The property code and the target segment stay, except a custom property's (amended 2026-12-11):
    its five-character hash becomes a code of three characters, from a space of its own, in its
    classes, its tombstones and its bridged variable. Three characters, because the runtime decodes a
    property code of one or two to find a box family, and a known property's code never has more.
    A hash that starts with a definition's kind letter (`v`, `p`, `f`, `c`, `r`, `t`) keeps it:
    written bare (`--kvAbCd`, `kfAbCd*_`), the name reads as that definition, and only one of the two
    may be renamed there.
  - Codes go to the most used segments first and never change within a session, so the client and the
    SSR build agree. Segments used as often go in the order the stylesheet writes them (amended
    2026-10-29), so a property's rules carry codes in sequence: with D-087's order by value, the
    docs site's dense stylesheet is 1.4 % smaller in gzip and 2.5 % in brotli, kirana-ui's 0.7 % and
    1.4 %.
  - Transforms mark every name they write (`^~`). Chunks are renamed in `renderChunk`, before content
    hashes and with source maps, and only marked names change.
  - A segment past the 3,906 codes keeps its hash.
  - The runtime's condition test accepts any condition segment but a 3-character one.
  - Not available with a class map (D-069).
  - **Definitions (amended 2026-11-03, 2026-12-09).** Variable tokens (`--kv`), position-try
    fallbacks (`--kp`), keyframes (`kf`) and counter styles (`kc`) get codes of 1–2 characters
    after the kind letter, one numbering per kind, in the same order of use. They are given with
    the class codes, before any chunk is renamed, to the definitions the stylesheet names and those
    the modules' code names: transforms mark a definition name they write into code (a token
    object's values, a keyframes name), as they mark class names. A chunk renames every definition
    that has a code wherever it names it, and the finished stylesheet does too, giving codes to
    any definition only it holds unless the bundle names it (what D-086 already collects).
    Another file of the bundle that names a coded definition in full is renamed with it: one named
    by its content, if a stylesheet, takes a name of its new content, as Kirana's stylesheet does,
    and if not, fails the build; one whose plugin chose its name keeps it. A token declared
    `runtime: true` keeps its name, since code the compiler never sees reads it, and so does a
    definition once a chunk or a finished stylesheet has written it in full, so nothing written
    earlier changes. Codes never change in the session, so the client and SSR builds agree.
    Relation markers (`kr`) and theme classes (`kt`) are definitions too (amended 2026-12-11): the
    stylesheet's rules read them and the modules write them in class strings, marked, and in a
    relation's object, now marked as well, so they get codes by the same rules, and a file of the
    bundle that names one in full follows its code or stops the build, as for a token.
    View-transition classes keep their names.
    - Until 2026-12-09 a definition any chunk named kept its name, which on the docs site was
      nearly every token, since its theme object is read at runtime. Giving codes before the
      chunks are renamed takes the docs site's stylesheet from 122,031 to 120,793 bytes (24,089 to
      23,667 in gzip, −1.8 %; 19,441 to 18,987 in brotli, −2.3 %) and its client JavaScript 323
      bytes smaller in gzip; computed styles are unchanged on six routes in both schemes.
- **Rationale:**
  - **Size.** The hash segments are most of what a structured name costs; class-names.md measured
    sequential names at about a quarter off the CSS gzip. Renaming after the build avoids what ruled
    them out under D-024: transforms and the development server keep D-037's self-contained names.
  - **Merging.** Keeping the property code and target keeps the runtime merge, and the 400 merge
    vectors replay unchanged in dense names.
  - **Measured on the docs site:**
    - the stylesheet is 12.7 % smaller in gzip and 12.9 % in brotli;
    - the client JavaScript is 1.2–1.4 % smaller;
    - the build takes 4 % longer;
    - computed styles are identical across 41 routes in both schemes, within the site's animation noise.
- **Trade-off:**
  - **Opaque production names.** They cost debugging, which `kirana-style trace` answers in development.
  - **Cache churn.** A name can change between deploys when a new segment outranks an old one, so
    chunks that did not change may get new content hashes. A names manifest that keeps codes across
    builds is the remedy if that shows up in practice.
  - **Runtime size.** 12 bytes of runtime (1,087 of 1,100).
  - **Definitions everywhere they are named.** A coded definition is renamed wherever a chunk names
    it, even in text that only quotes it, such as this build's own token names in a documentation
    page's example; a file named by its content that is not a stylesheet and names one stops the
    build, which `runtime: true` or `names: "hashed"` resolves.
  - **Opt-in at first, then the default.** kirana-lab's 0.3.7 run measured it across the corpora,
    with conformance comparing both builds: CSS gzip 0.88× on the three apps, CSS and JavaScript 0.98×
    (0.96× at 10,000 components), the HTML of the 1,000-row table 0.83× and its `class` attributes
    0.64×, which turns them from 1.27× StyleX's into 0.80×; builds 1.00× at 100 components to 1.04× at
    10,000. That made it the default.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md#hashing-and-names),
  `design-notes/dense-names.md`.

### D-085 — A one-shot build compiles each module once

- **Status:** Accepted (2026-10-19). Amends D-049's premise, not its decision: there is still no
  persistent cache. Amended 2026-10-29: a dev server and a watch build reuse too. Amended 2026-12-11:
  webpack, Rspack and Next.js on webpack reuse too.
- **Decision:** In a one-shot build, a transform of a module whose source, parse mode and naming
  mode are unchanged returns its previous transform.
  - "Unchanged" includes every file its evaluation read, each checked against the hash it had then,
    the export cache's own provenance test.
  - The Vite and Rolldown hosts turn this on at `buildStart`, in a dev server and a watch build too.
    The webpack host, and Rspack and Next.js on webpack through it, turns it on when its session's
    Driver opens: every file a watch rebuild changed or deleted reaches the engine at `watchRun`,
    before any module compiles, and Next.js's server, client and edge compilers share the Driver, so a
    module they all compile is compiled once. Turbopack's loader does not reuse: no hook tells it
    which files changed, and it checks a module's files only as that module compiles.
  - A module whose last compile missed an import is never reused.
  - `invalidate()`, `remove()` and a changed `package.json` drop the reused transforms.
  - The language server and `kirana-style check` never reuse.
- **Rationale:** Vite compiles the same modules for the client and again for the SSR build, and
  D-049's measurement (0.05 s of a 16.2 s build) no longer described the engine at scale.
  - **Profile:** on kirana-lab's scale curve at 1,000 components, the native transform was 581 ms of a
    2.4 s CPU profile, the largest single item.
  - **Measured:** compiling once took the lab's Kirana scale-curve build from 2.40 s to 2.14 s at
    1,000 components and from 13.99 s to 11.38 s at 10,000, the median of three cold builds each.
- **Trade-off:** One stored transform per module for the session's lifetime, replaced when the
  module changes. It was off in a dev server and a watch build, since a file created later could
  change how an import resolves, which provenance does not see. A created file now makes the session
  resolve every import again and drops the reused transforms
  ([10](./10-compiler-architecture.md#incremental-graphs)), and a module that missed an import is
  never reused, so it is on there too, where hosts sent unchanged modules again and each was a full
  compile (149.6 µs against Panda's 0.8 µs). The language server still never reuses: it
  compiles what the editor holds as it changes.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md#parallelism-and-cache).

### D-086 — A variable token is declared only where something uses it

- **Status:** Accepted (2026-10-19). Amends D-035: the definition still decides how a token compiles,
  but a variable token is declared only when used. Amended 2026-10-29: the names a bundle holds are
  each environment's from its latest build, so a watch rebuild forgets a token it no longer names.
- **Decision:** A Vite or Rolldown production build writes a variable token's declaration, or its
  `@property` registration, only when one of these holds:
  - a rule reads it;
  - the finished bundle (its chunks and other files) still names it;
  - it is declared `runtime: true`, a new option per token or per `defineTokens` group that implies
    `variable: true`.

  A chunk rendered after the stylesheet that names a token the stylesheet left out, as a
  server-only component can, fails the build, naming the token and `runtime: true`. Builds without
  a finished bundle declare every variable token their code names, as before (KRN-TOK-012).

- **Rationale:** A definition module compiles to an object naming every token it defines, so that
  plain code can read them at runtime, and that object kept every token in the stylesheet. Compiled
  components resolve their tokens at build time, so the bundler drops the object, and the tokens
  were declared for nothing.
  - **Lab web app:** 35 of 47 `@property` registrations and 18 `:root` declarations were never read.
  - **This repository's docs site:** 48 token declarations and 35 `@property` rules go; the
    stylesheet is 3.9 % smaller raw, 3.1 % in gzip, 3.4 % in brotli.
  - **Rendering:** computed styles are unchanged across the docs site's 41 routes in both schemes,
    within its animation noise.
- **Trade-off:** A token read only by code the compiler never sees, and absent from the client
  bundle, needs `runtime: true`. The server build reports the case when it renders after the client,
  as in TanStack Start; a host whose server build renders first keeps such tokens anyway, since
  their names reach the bundle before the stylesheet does.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md#inlined-or-variable).

### D-087 — Atoms of one conflict key are ordered to share rules; competition ignores writing mode

- **Status:** Accepted (2026-10-19). Elaborates D-036. Amended 2026-10-29: the atoms between the
  shared ends go by value.
- **Decision:** In `kirana.atoms`, the writer orders the atoms that share a conflict key so that a
  declaration ending one key's atoms starts the next key's, and the two share a rule (KRN-OUT-010).
  The atoms between go by value, so like declarations sit side by side for the compressor.
  The ladder still orders the keys. Whether a rule may move past another to share a declaration is
  decided by what each one sets, whatever the writing mode (KRN-OUT-009):
  - a flow-relative longhand competes with every physical longhand of its group;
  - a box shorthand, and a short list of others whose longhands are complete in their
    specifications, compete with their longhands;
  - legacy aliases compete with what they stand for;
  - other shorthands and vendor-prefixed properties compete with everything.
- **Rationale:**
  - **Same-key atoms never meet.** A merge leaves an element one value per conflict key, so their
    mutual order cannot change a winner. The docs say that joining two compiled class strings by
    hand is undefined.
  - **The old check assumed left-to-right text.** It took a logical longhand's counterpart from
    horizontal, left-to-right writing, so in right-to-left text a `margin-right` rule could move past
    a `margin-inline-start` one and win where the ladder says it loses. It also treated a shorthand
    that Lightning CSS does not split (`text-wrap`, `columns`) as a longhand of its own name.
  - **By value between the shared ends** (2026-10-29): hash order scattered a property's values,
    which gzip and brotli then match less well. Measured, raw bytes unchanged: the docs site's
    stylesheet 0.8 % smaller in gzip and 1.9 % in brotli, kirana-ui's 0.24 % and 0.7 %.
  - **Measured on Kirana's docs site:** the stylesheet is 0.6 % smaller raw, 0.14 % in
    gzip and 0.37 % in brotli, with 31 fewer rules. Of the merges the research script counted, 4
    remain free of a competing rule in between, worth 85 bytes: the script ignored competitors in
    other at-rule blocks, so its estimate of 2.5 kB on the lab's web app was too high.
  - **Rendering:** computed styles are unchanged on the docs site's 60 routes in both schemes and
    both directions, within its animation noise.
- **Trade-off:** None for output that comes from Kirana's merges. A box shorthand atom can now share
  a rule, which it never did, and a shorthand the writer cannot split still blocks every merge
  across it.
- **Elaborated in:** [13-output-and-performance](./13-output-and-performance.md#output-requirements).

### D-088 — Component states are condition keys, generated from each library's declarations

- **Status:** Accepted (2026-10-21).
- **Decision:** A headless library's part states ship as data in `@kirana-style/states`, one subpath per
  library: `Switch.Root.checked` is `"[data-checked]"`, `Select.Popup.side.bottom` is
  `'[data-side="bottom"]'`. Each entry is a plain string that is already a condition key (KRN-CAS-004),
  generated from the library's own published declarations. Base UI is first (`./base-ui`, from each
  part's `*DataAttributes` module, named by the library's exports). The format is documented, so any
  library or a project's own components can have a vocabulary of a few lines.
- **Rationale:**
  - **Nothing new to learn or compile.** Conditions already take attribute selectors, and computed keys
    already fold from installed packages that depend on core. A state is a condition, so it nests,
    combines with `media()`, reads through relations and goes in recipes, and the compiler's checks
    (`ambiguous-precedence`, exclusivity of one attribute's values) apply unchanged.
  - **Not bound to a component.** A style is not declared for one part, so one handle serves every part
    with that state, and the same mechanism serves any library on any framework.
  - **Generated, so it cannot drift.** Names come from the library's exports and descriptions from its
    own documentation. CI regenerates the file and fails on a difference, and a test checks every
    component and part against the library's runtime exports.
- **Trade-off:** A vocabulary is not checked against the part a style is applied to: a `Switch.Root`
  state on a `Select.Popup` compiles. The selector is still correct CSS, and the name says which part
  it is for.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md), [11-integrations](./11-integrations.md).

### D-089 — Values are checked against mdn-data grammars, rejecting only what the data can judge

- **Status:** Accepted (2026-10-21). Closes deviation 7.
- **Decision:** Every declared value is matched against its property's grammar from `mdn-data`
  (KRN-CAS-010). It is `invalid-value` only when every keyword and function in it is one the data names
  and the grammar still does not fit. A function is matched by name, not by its arguments. A value
  that is one variable token is checked through each value the token declares.
- **Rationale:**
  - **The common mistakes are top-level words.** `padding: red`, `display: center`, `width: -4px` and a
    colour token on a length are all a known word in the wrong place, which the data judges reliably.
  - **Never lagging CSS (P11).** Lightning CSS returns the same untyped tokens for invalid and for newer
    valid syntax, which is why deviation 7 accepted both. Leaving unknown words and functions unjudged,
    and never judging arguments, keeps newer CSS compiling: `calc-size()`, `anchor-center` and a
    keyword newer than the data all pass.
  - **Token domains without an API.** Tokens already carry their values, so checking through them finds
    a colour token on `padding` with nothing to declare.
- **Measured:** no new diagnostic on the golden fixtures (one placeholder value aside), the docs site,
  `packages/ui`, the lab's three apps and its UI package, or kirana-ui.
- **Trade-off:** A mistake inside a function's arguments, or one made with a word the data does not
  know, is not caught.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#value-normalization).

### D-090 — A build checks R2 only for relations their module keeps to itself

- **Status:** Accepted (2026-10-21). Narrows R2 (08) in a bundler build, as D-062 narrows R1.
- **Decision:** `relation-unused` is reported for a relation its module does not export in every
  build. A relation some module exports is reported only where the project was compiled whole
  (`compile_paths`: `kirana-style check` and the language server).
- **Rationale:** a bundler build compiles only the modules it reaches. A shared component library
  anchors a relation in one component and reads it in another; an application that renders the first
  and not the second (the docs site's theme menu, a `DropdownMenu` without an `Item`) builds the
  anchor with no reader in sight, and the build reported a relation the library reads. An exported
  relation's readers can be anywhere, so only a project compiled whole can say none is. A relation
  kept to its module is read in that module or nowhere, which every build sees.
- **Trade-off:** an exported relation that nothing reads is no longer reported by a bundler build;
  `kirana-style check` and the editor still report it.
- **Amended (2026-12-25):** configurations checked together are one project. A `kirana-style check`
  that runs several (at a workspace's root, or over paths under more than one `kirana.config.*`)
  reports an exported relation only when no configuration of the run reads it: a workspace's package
  exports and anchors a relation that only its app reads, and the package's own check reported it.
  Each configuration names the relations it reads and those it left; a relation left that no other
  reads is reported by its own configuration, checked again. A configuration checked alone, and the
  one the editor reads, is still the whole project.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-091 — `counterStyle()` is a definition; `@font-face`, `@page` and `@custom-media` stay CSS

- **Status:** Accepted (2026-10-22).
- **Decision:** `counterStyle(descriptors)` is a named definition like `keyframes()` and `positionTry()`:
  a custom ident hashed from the descriptors, an `@counter-style` rule in `kirana.tokens` emitted only
  when referenced (by value, by string, across modules, through `fallback` or `extends`). The
  descriptors are checked: known names, static values, no `var()`, and the symbols the system needs.
  `@font-face`, `@page` and `@custom-media` get no helper; the documentation shows them in a
  stylesheet, and a named media query as a `media()` constant.
- **Rationale:** a counter style written in a global stylesheet has a global name, ships when nothing
  uses it, and a misspelt name in `listStyleType` falls back to `decimal` without a word; the helper
  removes all three, as `keyframes()` does for animations. A browser also drops an unknown descriptor,
  a `var()` in one, and a rule with no symbols, silently (P6). `@font-face` reads font files whose
  `url()` the bundler resolves and fingerprints in a stylesheet, which a value inside a module cannot
  reach, so a helper would be worse than the CSS it replaces. `@page` styles the printed page, not an
  element, and has no name to hash. `@custom-media` is not in browsers yet, and a `media()` condition in
  a constant is already a named, shared query.
- **Measured:** an unused `counterStyle()` emits nothing; the golden fixtures' sizes are unchanged.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#counterstyle).

### D-092 — Grammar verdicts are remembered

- **Status:** Accepted (2026-10-22). Refines D-089's check (KRN-CAS-010).
- **Decision:** each thread remembers the verdict of every property and value text it has judged, up to
  32,768 pairs, then starts over.
- **Rationale:** matching a value against a long grammar is the most expensive part of a declaration:
  `<color>` alone took 3.1 µs for `#fff`, against 0.09 µs for Lightning CSS to parse the same value.
  Applications repeat values (the zyzz benchmark corpus's 300 components write 1,839 declarations with
  114 distinct pairs), so most checks are repeats. A verdict depends on the two strings alone and a token
  is resolved before the check, so an edited token's new value is a new key, and nothing can go stale.
- **Measured:** the transform of 1,000 styles of eight declarations each went from 33.7 ms to 19.7 ms;
  the grammar check alone from 12.85 ms to 0.89 ms per 8,000 declarations. Stopping the matcher at its
  first full match was considered and left out: with the cache it could save under 0.9 ms of the 19.7,
  against a change to how every grammar is walked.
- **Trade-off:** a few megabytes at most per thread in a long editor session.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-093 — `restricted-properties` and `use-logical-properties` are opt-in rules

- **Status:** Accepted (2026-10-22).
- **Decision:** two lint rules a project turns on itself, in neither preset. `restricted-properties`
  reports the properties, or the literal values of a property, the project's options rule out.
  `use-logical-properties` reports a side or corner of the inline axis written physically
  (`marginLeft`) and suggests the logical property; Biome runs it too.
- **Rationale:** both encode a project's own policy. A rule list belongs to the project, and a page that
  is only ever left-to-right loses nothing to physical sides, so neither can be on by default. Only the
  inline axis is reported: top, bottom and sizes change only in vertical writing. The rename is a
  suggestion, never an autofix, because the two properties agree only in left-to-right text. The pairs
  follow the compiler's own `physical_counterpart`, which `mixed-logical-physical` reads.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-094 — A keyframes rule only code names needs the bundle to name it

- **Status:** Accepted (2026-10-23). Extends D-086 from variable tokens to keyframes.
- **Decision:** in a finished bundle, a keyframes rule that no rule reads, and that only a module's
  code names (an exported `keyframes()`), is written only when the bundle's chunks or other files still
  name it. The hosts collect `{prefix}f…` names beside `--{prefix}v…`; a later chunk that names one left
  out fails the build, saying to apply it in a style that build compiles.
- **Rationale:** a library's module is compiled whole when any of its exports is imported, so every
  animation it declares reached the stylesheet: kirana-ui imported only scales from
  `@kirana-style/preset-scales` and shipped its eleven keyframes, 1,632 of 35,830 bytes. The bundler
  already drops the unused exports; the stylesheet now follows it, as it does for tokens.
- **Trade-off:** only hosts that report the finished bundle prune (the Rolldown adapter, under Vite
  8 and Rolldown); the others keep every keyframes rule, as they keep every token.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md).

### D-095 — An argument that can only be a plain object is not a handle

- **Status:** Accepted (2026-10-23). Narrows KRN-DYN-001's open-dynamic handle. Amended
  (2026-11-02): a helper of the project's own that only ever builds an object is one too.
- **Decision:** a call to `Object.fromEntries`, `Object.assign`, `Object.create`, `JSON.parse` or
  `structuredClone` (a global, not a binding of the module), or a binding of one, is reported as
  `not-evaluable` where it reaches a `css()` or `cx()` argument or an `sx` value. So is a call the
  compiler cannot fold of a function the project writes whose every `return` is an object literal
  (an expression body that is one, through parentheses, `as` and `satisfies`), read by its name from
  this module or an import; the report says where folding stopped: a body of more than one `return`,
  a parameter that is a pattern or a rest, a default, an argument known only at runtime or with no
  parameter, or the property whose value does not fold, with the member it could not read. Anywhere
  else such a call stays an open-dynamic value.
- **Rationale:** an unreadable argument is merged at runtime, because a handle can be known only then
  (`css(base, props.sx)`), so `css(Object.fromEntries(entries))` compiled to a merge of an object, which
  applies nothing, with no word from the build. Those calls can never return a handle, so they can be
  rejected without rejecting composition.
- **Trade-off:** a helper that may return a handle on one path (`if (on) return a; return { … }`) is
  still taken for a handle, and so is one reached through an object or a namespace (`h.reveal()`).
  Before 2026-11-02 every helper of the author's own was: `css(reveal(…))` with a body the compiler
  could not fold compiled to a merge of an object, which crashed a server render.
- **Elaborated in:** [09-dynamic-styles](./09-dynamic-styles.md).

### D-096 — Tools ask the compiler, as data, in one compile

- **Status:** Accepted (2026-10-24). Answers consumer feedback.
- **Decision:** `trace --format json` gives each entry as data (conditions by kind, target, recipe part,
  step) and answers several `file:line property` pairs in one run; `export --definitions` gives each
  exported style's and recipe part's entries; `Driver.trace()`, `Driver.export()` and
  `Driver.lowerTailwind()` on `@kirana-style/compiler` answer the same from code, from one session. On a
  recipe, two entries of one slot with the same key are ordered by the recipe's merge (step 0), since
  the merge keeps only the later one. Exported tokens name their package.
- **Rationale:** kirana-ui's registry builder parsed `trace`'s aligned text, could not tell a recipe's
  variants apart in it, compiled the file again for each of 3,484 questions (43 s), and ran an evaluator
  of its own to learn what a style evaluates to; the Tailwind lowering was reachable only as a command
  that rewrites files. Each answer now comes from the compiled result the build uses, so a tool holds
  no second copy of the rules to drift from the compiler's.
- **Trade-off:** the JSON shapes are a contract: a field changes only with `schema` (export) or a
  release note (trace). An inlined token reaches a definition as its value, so only variable tokens are
  named; entries carry no source span of their own, only their definition's `origin`.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md),
  [12-tooling-and-dx](./12-tooling-and-dx.md), [06-authoring-api](./06-authoring-api.md).

### D-097 — A path reads the nearest configuration above it

- **Status:** Accepted (2026-10-24). Answers consumer feedback; amended 2026-10-29.
- **Decision:** `kirana-style check`, `trace` and `export` group their paths by the nearest
  `kirana.config.*` above each, as TypeScript finds a `tsconfig.json`, falling back to the working
  directory's; `--config <file>` forces one. A host's Driver whose root has no configuration looks up
  to the package root (the nearest directory with a `package.json`), and the directory where it finds
  one is the project root: Vite's `root` is often a folder of the package, and `kirana-style ui init`
  writes the configuration beside `package.json`. The configuration is still loaded by Node.js without a
  bundler, and a failure names the file and the missing module instead of printing Node's stack.
- **Rationale:** run at a workspace root, `check` read no app's configuration: kirana-ui saw 30
  diagnostics there and 11 from the app, the extra 19 being warnings the app's `conditions.exclusive`
  settles, with nothing saying which configuration was used. The build and the editor already read
  each app's own.
- **Trade-off:** bundling the configuration, as Vite does, would accept extensionless imports, but
  would put a bundler on the path of every command; the message says what to change instead. `build`
  and `analyze` still read the working directory's configuration, since each writes one result. A host
  stops at the package root, so an app inside a workspace never reads the workspace's configuration
  by accident; a folder that holds its own keeps it.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-098 — Two traps a port falls into are said

- **Status:** Accepted (2026-10-24). Answers consumer feedback. Amended (2026-11-29): a key
  written with `&` under a target is the element's own state, without the info.
- **Decision:** a pseudo-class nested under a `select` target is the `select-state-on-parent` info
  (KRN1304), suggesting the target form (`select.child("a:hover")`). When the element's own state is
  meant, a key under the target written with `&` before it (`"&:hover"`, `"&:has(> x)"`) says so: it
  parses to the conditions of the key without `&` (same merge, rank and CSS) and is not reported; the
  info's help names this spelling. `&` joins the selector right after it (`"& :hover"` is rejected,
  with `"&:hover"` as the fix), and outside a target, where one element is styled, a key is the
  selector alone and `&` stays `unknown-condition`. An inline logical inset beside a
  `translate` or `transform` that moves along x by an amount known at build time is
  `mixed-logical-physical` (KRN1205), unless the translate is written per direction or read from a
  custom property.
- **Rationale:** both compiled silently to something the author did not mean. kirana-ui ported
  `*:[a]:hover:` to a parent's hover, and five of its styles centred with `insetInlineStart: "50%"` and
  `translate: "-50% …"`, each its own width off centre in right-to-left text (the dialog 384px); this
  repository's port had the same, in the dialog, alert dialog, radio dot, carousel, message scroller,
  sidebar rail and two site figures. A nested state keeps its meaning, the parent's, as under a
  pseudo-element; only the note is new, so it is an info. The help first sent the parent's state to a
  relation read, which cannot express it: under a target a read applies to the element carrying the
  style, and a reader carrying the anchor reads an outer instance (D-101). kirana-ui's field
  (`has-[>[data-slot=field-content]]:[&>[role=checkbox]]:mt-px`) meant the parent's state and had no
  silent spelling. `&` is nested CSS's word for the element the rule is written on, so it
  reads as meant; a self call (`select.self(…)`) would have added an API for one key.
- **Trade-off:** a translate read from a custom property is not judged, so a runtime value that moves
  along the inline axis goes unreported; a swipe offset, the common case, is physical and right. Two
  spellings now compile to one rule under a target, `":hover"` and `"&:hover"`; only the bare one asks.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-099 — Steps between the scale's, and libraries that never meet

- **Status:** Accepted (2026-10-24). Answers consumer feedback.
- **Decision:** `@kirana-style/preset-scales` exports `spacing(n)`, a quarter of a rem per unit, which the
  evaluator folds like any imported pure function. `conditions.exclusiveAcross` takes one vocabulary per
  library, and two simple conditions that no vocabulary holds together, each named by one, are exclusive;
  `exclusiveAcross(...vocabularies)` in `@kirana-style/states` builds them.
- **Rationale:** shadcn/ui spaces between Tailwind's named steps (`pl-9.5` 51 times), which kirana-ui
  wrote as literals the scale no longer explained. kirana-ui's popup slide, written once for Base UI,
  React Aria and Ark UI, gave 72 `ambiguous-precedence` warnings that only pairs listed by hand settled;
  the libraries' state keys produce about six thousand such pairs, too many to list, while the
  vocabularies say the same in a few hundred keys.
- **Trade-off:** `spacing()` takes any number, quarter steps or not, and the utility grammar's `pl-9.5`
  is still not a value; a style object writes `spacing(9.5)`. A key both libraries set still meets
  itself; one no vocabulary names is untouched.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md), [11-integrations](./11-integrations.md).

### D-100 — A component takes its caller's `sx`, and a workspace component hot-reloads

- **Status:** Accepted (2026-10-24). Answers consumer feedback; amended 2026-11-03 and
  2026-11-04.
- **Decision:** `useSx()` in `@kirana-style/core/vue` (now a runtime entry, with `vue` an optional peer)
  gives a component the caller's `:sx` as a class string and its other fallthrough attributes; the
  component turns `inheritAttrs` off and merges `[own, sx]` in its root's `:sx`. Svelte and Astro need
  no helper: the root writes `class={className} sx={own}`, and since D-122 the compiled binding merges
  the classes an element is given after its own handles, so the caller's class merges last with no
  cast to `Sx` (amended 2026-11-04; the form was `sx={[own, className]}`, which Svelte's
  `ClassValue` did not type). The `class` and `style` of a spread written before the `sx` are given
  too, in the order written.
  The adapters' component `load` calls `addWatchFile` on the component. A template's `sx` on a
  component (Vue, Svelte, Astro) keeps the caller's removals in that class string, as a handle carries
  them, so the component's merge applies them.
- **Rationale:** Vue concatenated a caller's classes with the root's, so `<Button :sx="tall">` carried
  two classes per property and the stylesheet's order chose. The merge needs the app's prefix, which the
  root's compiled `:sx` already has, so the helper only moves the caller's classes there. Vite watches a
  file outside the root only when Vite reads it, and the adapter reads components itself, so a
  workspace package's `.vue` file never reported a change.
- **Trade-off:** a caller's removal (`{ padding: null }`, `"*": null`) crosses the component boundary
  only as tombstone classes: a component that lets Vue fall the class through, or spreads Svelte's
  `class` onto an element, renders them on that element, where no rule matches them. Until 2026-11-03 it did
  not cross at all (what fell through was the classes an element renders), so a port's override lost to
  the component's state entries for the property.
- **Elaborated in:** [11-integrations](./11-integrations.md).

### D-101 — A parent read, and a reader that carries its own anchor

- **Status:** Accepted (2026-10-24). Answers consumer feedback; amended 2026-10-29.
- **Decision:** a relation has a fourth read, `parent(condition?)`, compiled to
  `:where(.anchor[condition] > *)`: the reader is a child of the anchor. R3 accepts a `within` or
  `parent` read on an element that also carries the anchor, which can only mean an outer instance.
  R4 accepts an `after` or `before` read on such an element in the same way: another instance
  beside it, which a part its caller repeats has only where it is used.
- **Rationale:** shadcn/ui's FieldGroup tightens a group directly inside another
  (`*:data-[slot=field-group]:gap-4`); written as the group anchoring and reading its own relation, R3
  reported it, though `within` compiles to a strict ancestor and is well defined across component
  boundaries. And `within` reaches any depth where Tailwind's `*:` means the parent: a port of
  `*:w-full` widened a label inside a wrapper and broke a login form's layout. kirana-ui fell back to raw
  `:where(… > *)` conditions, which the relation checks never see.
- **Trade-off:** in one tree, R3 can no longer catch an anchor put on the reader by mistake when the
  author meant a wrapper, nor R4 one meant for a sibling; R1 still reports a relation never anchored.
  A `within` or `parent` read with a state on such an element is the likeliest mistake (a form that
  reads its own disabled state through its relation), so it is reported as an info,
  `relation-read-on-anchor`, which a nested group's stateless read does not meet.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-102 — Vocabularies read from code a library ships

- **Status:** Accepted (2026-10-24). Amended 2026-11-04: Angular Primitives' host bindings;
  2026-11-05: a binding's values from the type it reads; 2026-11-09: a part
  has the states of what it composes; 2026-11-09: a state written both empty
  and with a value has `any`, and what the portal writes with `setAttribute` is read; 2026-11-10:
  Reka UI's `data-state` followed to its values, and a key for values that end alike;
  2026-11-10: a Bits UI part has the states of every library component it renders, at any
  depth, so a floating content has its floating layer's `side` and `align`; 2026-11-15:
  ui-sdk is read the same way, from each `definePrimitive` slot's `attrs` and `bind` in the shipped
  code, one vocabulary for its four frameworks, pinned exactly while it is a beta; 2026-12-20: Radix UI,
  Headless UI, Kobalte, Ariakit, Melt, spartan's brain and Angular Aria, with ARIA states.
- **Decision:** `@kirana-style/states` adds Reka UI, Bits UI and Angular Primitives, generated like the
  others by `gen-states.ts` from the pinned packages, but read from their code: Reka UI's shipped
  templates, Bits UI's state classes' `props` types, Angular Primitives' `dataBinding` calls and the
  `host` bindings of the directives written without them (Combobox, Toast, Radio's indicator). A value
  the code computes rather than writes is its attribute's presence, and the entries carry no
  descriptions. A host binding is read by its expression: a presence (`? "" : undefined`); a boolean,
  which Angular writes as text, as its two values (`Toast.Root.visible.true`); a declared union of
  literals as its values. Toast's position is computed from its placement, so the generator lists
  those values itself, and it stops on a binding it cannot read. A `dataBinding` that returns no
  literal takes the values of the type it reads, through aliases and string enums in any entry point
  (`orientation?: Signal<NgpOrientation>`, `signal(NgpAvatarStatus.Idle)`): one key per value, as
  Ark UI's and Base UI's `orientation` have. A boolean, a number or free text stays a presence. A part
  is an exported directive, and its states are those its class binds and those of everything it
  composes, followed to any depth: a primitive's function it calls (`ngpAccordionItem` calls
  `ngpCollapsible`, which binds `data-open` on the item), an `ngp…` function (`ngpFormControl`,
  `ngpFocusVisible`) and a directive in its `hostDirectives` (Dialog's `NgpFocusTrap`), each state
  with the values the composed code gives it. `attrBinding` of a `data-*` attribute is read like
  `dataBinding` (Menu's placement, Separator's orientation), except the hints Password writes for
  password managers. A `dataBinding` that returns a literal on one branch and anything else on the
  other (Button's `softDisabled() ? 'soft' : hardDisabled()`) writes the attribute empty too, so the
  state has `any`, the attribute's presence whatever its value, beside one key per value
  (`Button.Root.disabled.any` and `.soft`); a part composing it keeps both, and a value named `any`
  stops the generator. What the library sets with `setAttribute` rather than a binding
  is read from its code too: a function that sets a presence on the element it is given
  (`setupExitAnimation`'s `data-enter` and `data-exit`) gives it to the unit that calls it (Dialog
  hosts `NgpExitAnimation`); what the functions the portal's `NgpPortal` classes call as they attach
  an element set, and what the overlay sets on its portal's elements (`data-instant`), go to the parts
  a portal renders: an overlay's content, the part that places itself where the overlay positions it
  (`overlay.position()`), and a toast, which registers itself through the hook its portal is created
  with. The generator stops when the portal no longer writes them. Reka UI writes `data-state`
  always with a value, so a binding that returns no literal is followed to what it reads: a helper or
  a variable wherever it is declared (`getOpenState` from `@/Menu/utils`), by the type it is created
  with (`ref<ResizeHandlerState>(…)`) or the literals and string enum members it returns, and a
  context's member (`itemContext.dataState.value`) by the type its context's interface declares,
  through aliases and enums (`Ref<StepperState>`); a `data-state` none of these reads stops the
  generator. A part's element is also the one a component it renders as itself passes on with
  `as-child` (`RadioGroupItem`'s `<RovingFocusItem as-child>` renders `Radio`), and an attribute a
  tag sets on a component wins over the component's own, as Vue's fallthrough does (Rating's
  indicator writes `data-state="active"` over the radio item's `checked`). Values that end in the
  same word, two or more where none is the word itself, add a key for that word matching each by its
  ending: the tooltip writes `delayed-open` or `instant-open`, so `Tooltip.Content.state.open` is
  `[data-state$="open"]`, the one key Reka does not write literally. Other attributes keep a value
  only from a literal (`orientation` from a context stays a presence).
- **Rationale:** the three document their states only in prose on their sites, so there is no
  declaration to read as there is for Base UI, Zag and React Aria; the code is what sets the attributes,
  pinned and regenerated in CI like the rest.
- **Amended (2026-12-20):** seven more libraries are read the same way, each by a module of its own
  that `gen-states.ts` loads only when its vocabulary is written (`bun run gen:states radix-ui`):
  Radix UI (`radix-ui`), Headless UI (`@headlessui/react`), Kobalte (`@kobalte/core`), Ariakit
  (`@ariakit/react`), Melt (`melt`), spartan's brain (`@spartan-ng/brain`) and Angular Aria
  (`@angular/aria`). A component and its parts are named by the library's exports: a namespace's
  members (Radix UI, Kobalte), a directive's class (spartan, Angular Aria), a builder and the marker it
  puts on each part (Melt), or one flat entry per exported component (Headless UI, Ariakit, as React
  Aria). Ariakit and Angular Aria mark most states with ARIA attributes, so `aria-*` attributes are
  states there: a key names the attribute and matches its `"true"` value (`Select.expanded` is
  `[aria-expanded="true"]`), with a key per value where the values say more (`aria-checked`'s
  `mixed`, `aria-orientation`); spartan's `data-*` attributes Angular writes as `"true"` or `"false"`
  are keyed the same way. A reader may give its library's own `exclusive` groups in place of the
  inferred ones: Headless UI's, empty, since a panel entering has `data-closed` beside `data-open`,
  and Kobalte's, whose `data-expanded` and `data-opened` are the negation of its `data-closed`, which
  its test holds to the code. `enter` and `leave` join the pairs inferred for every vocabulary.
  A state's description is copied only from the library's own declarations, and the licences of the
  four that have some (Ariakit, Kobalte, spartan, Angular Aria) ship in the package's `licenses/`.
- **Trade-off:** a state set in a way the reader does not follow (an attribute spread from an object, a
  value computed through a type) is missing or presence-only until the reader learns it; each
  vocabulary's test checks every name against the package and spot-checks known states. A state a
  library writes on an element it does not export (spartan's toasts) has no entry.
- **Elaborated in:** [11-integrations](./11-integrations.md).

### D-103 — The component registry is a package `kirana-style ui` loads

- **Status:** Accepted (2026-10-24). For kirana-ui's registry (its decision to install with Kirana's
  own CLI rather than shadcn/ui's).
- **Decision:** `kirana-style ui …` runs the project's `@kirana-style/registry`: the CLI resolves the
  package from the project and calls its `main(argv, cwd, write)` with the arguments after `ui`. The
  registry's settings live in `kirana.config.*` under `ui`, which the Driver accepts and keeps from the
  engine. The command and the key ship before the package does, which says so when it is missing.
- **Rationale:** a registry client (fetching, a lockfile, per-framework transforms, flattening a
  design system at install) would grow the compiler package every Kirana project installs, for the
  projects that use it only. The engine refuses configuration keys it does not know
  (`invalid-config: unknown field`), so without the key a project could not hold the registry's
  settings before the compiler that knows them is released; shipping the entry point and the key
  first lets the package be built and tried against a released compiler.
- **Trade-off:** the command exists before what it runs; until the package is released it only
  explains. The package and the compiler release together, at one version, like every Kirana package.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-104 — A parent read ranks as a pseudo-class

- **Status:** Accepted (2026-10-25). Answers consumer feedback.
- **Decision:** a `parent()` read (D-101) is in ladder step 3's pseudo-class class, not the relation class.
- **Rationale:** `parent()` replaced kirana-ui's raw `:where([data-slot="field-group"] > *)` keys, which
  rank as pseudo-classes; as a relation it tied with a style's `within()` read on the same property
  (`ambiguous-precedence`, decided by the tie-break), so a nested group lost its gap to Vega's. It
  compiles to a selector on the element's parent, as the raw key does, and now ranks like it.
- **Trade-off:** an element's own pseudo-class and a parent read are one class, ordered by step 4's
  table, where a parent read ranks with the structural pseudo-classes.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-105 — Entries no element can match are left out

- **Status:** Accepted (2026-10-25). Answers consumer feedback; amended 2026-10-26, 2026-10-27
  and 2026-10-29.
- **Decision:** an entry whose condition set holds two conditions the compiler proves exclusive (what
  `ambiguous-precedence` already proves of two sets) is not emitted; the key is the `unreachable-entry`
  info (KRN1305), except when only `conditions.exclusiveAcross` makes the pair exclusive, which is left
  out without one.
- **Rationale:** with `exclusiveAcross`, a style written once for several libraries nests one state
  helper in another without a warning, but every combination still compiled: +994 B raw for kirana-ui's
  popup slide, rules no element can match, so it kept writing one block per library by hand.
- **Trade-off:** a key the author nests on purpose for a library that does set both (outside what the
  configuration declares) is still emitted; only what the compiler proves is left out. An info for
  each pair `exclusiveAcross` keeps apart reported the design itself (ten for kirana-ui's popup
  slide), so such pairs are pruned in silence; a typo in one vocabulary is then pruned
  silently too, and so is an attribute a component writes itself that a vocabulary also names (a
  sheet's `data-side`, Base UI's popups' too): the project lists such attributes in
  `conditions.ownAttributes`, which the across rule never takes for a vocabulary's. A
  warning for every pruned pair was the other answer, but it would report the design again, as
  consumer feedback found. The list is project-wide, so listing `data-side` for the sheet also took Base UI's
  popups' side out of the vocabulary and kept their rules no element matches: `own("data-side")`
  claims it for one component's style instead, carried by its handle into every style built on it
  (KRN-API-021). A claim on a key was the other answer, but a key claimed in one place and
  plain in another would be two conditions with one selector.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-106 — A definition says how each entry was written

- **Status:** Accepted (2026-10-25). Answers consumer feedback; narrows D-096's trade-off.
- **Decision:** with `--definitions`, each entry also gives its `path`, the object keys from the top
  of the style object down to its value in the order they were written (a computed key as its
  condition, `select` target or token), and `written`, its value as the source spells it: a number,
  a string, a token, a template literal's text and tokens, or a `firstThatWorks()` run. `tokens` now
  names every token the value reads, constant ones included. The record rides on the entry's key and
  takes no part in its identity, so merging, class names and the stylesheet do not change.
- **Rationale:** kirana-ui's registry builder writes a flattened style back as readable source. A
  definition gave it `"0.5rem"` for `space[2]`, `"0"` for the number `0`, and one condition set for
  `{ [lyra]: { ":hover": x } }` and `{ ":hover": { [lyra]: x } }`, so it kept an evaluator of its own
  for structure beside Kirana's answers.
- **Trade-off:** a template literal names its tokens only when it is written in the module that
  exports the style; one imported from another module reads as its text. A removal of a property
  under every condition (`padding: null`) has no path, and a keyframes, position-try or counter-style
  value has no `written`, as it is named by its rule.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-107 — Registry items in Kirana's own format, with a lockfile

- **Status:** Accepted (2026-10-25). For kirana-ui's installer; the format third-party registries
  use too. Amended 2026-10-29, 2026-11-15 and 2026-12-25.
- **Decision:** a registry item is one JSON document of Kirana's own (KRN-DX-021): its style modules
  as written, one source for every framework, and its markup per framework and base, which
  installation flattens for the project's design. Registries are URL templates by namespace, with
  `@kirana` built in, and private ones send headers read from the environment. Every file carries a
  SHA-256 integrity hash, and a project's installs are recorded in `kirana-style.lock.json`. The
  format is published as JSON Schema by `@kirana-style/registry/schema` and checked by the package's
  own reading of those schemas. A `font` item carries `font`: the family its design's tokens write and
  the stylesheet that loads it, a module of a package it depends on, which `ui add` imports in the
  app's entry. A design system's axis names the item each value installs (`items`), which
  `ui init --preset` and `ui preset` add. A registry's index may name a default base per framework
  (`defaultBase`): `ui add` takes it from an item with several bases when the project sets no
  `ui.base`, and `ui init` writes it to `ui.base`.
- **Rationale:** shadcn/ui's format holds one copy per framework and style, flattened ahead, and its
  CLI installs React only: kirana-ui would need a copy per combination (12 today), and could not
  install a design it did not build ahead. Carrying the unflattened styles once and the markup per
  framework lets one registry serve every framework and any design. Hashes and a lockfile give
  integrity, `diff` and `update`, which a copy-in model without a record lacks. JSON Schema lets
  editors and other tools check items without Kirana; checking with the schemas themselves keeps one
  definition. The default base is the registry's to choose, so making a new base the default (Kirana
  UI's own primitives) is a change to its index, not a release of the CLI; it lives in the index,
  not in each item, because `init` needs it before it has read an item with markup, and one field
  switches the whole registry. `init` writes it to `ui.base` so that a project keeps the base it
  started with when the registry changes its default, and never mixes two.
- **Trade-off:** shadcn/ui's CLI cannot read these items, so kirana-ui keeps a shadcn export for
  React users who stay on it. The lockfile is one file more in a project; it is plain JSON, named for
  the command that writes it, not for a registry, since one project installs from several. A
  family's item is named per value rather than found by a `font-<value>` convention: a value such as
  `inherit` names none, and a registry names its items as it likes. `ui preset` does not remove a
  family no value names any more: the project may use it elsewhere, so it says so instead. A project
  that sets no `ui.base` and was not set up by `init` follows the registry's default as it changes,
  for the items it adds next; the lockfile keeps each installed item's base, which `update` and
  `ui preset` keep. A style module without markup still takes its build for `ui.base` alone.
- **Amended (2026-12-25):** a framework's `defaultBase` is a name, as before, or a list of names in
  order of preference: `{ "solid": ["kirana", "ark"] }`. A project that names no base takes the
  first that runs on its runtime (D-111), wherever the default is read: `ui init` in a project,
  `ui init --template` (the template's runtime) and `ui add` without `ui.base`. Where the runtime
  is not known, or the index names none for the framework, nothing is refused and it is the first.
  Where none runs, the first is refused as a named base is, and the refusal names the others. One
  default per framework could not serve a framework with two runtimes: a registry whose preferred
  Solid base needs Solid 2 would have had every Solid 1 project that names no base refused, so it
  named the older base and Solid 2 projects got that one too. A list, not a base per runtime's
  name: the index already says which runtime each base needs (`requires`), so the order is the only
  new fact, and a registry adds a runtime without rewriting its defaults. Trade-off: a
  `@kirana-style/registry` from before reads an index that holds a list as invalid, so a registry
  writes one only once the projects it serves are on a release that reads it.
- **Amended (2026-12-25):** a file may say `"owner": "project"`. It is a starting point the registry
  gives the project: written where the project has no file at its place, as any new file is, and
  the project's own from then on. Where the project has one it is left as it is, whatever it holds:
  never read or compared, never a refusal, not replaced by `--overwrite`, and not recorded in the
  lockfile, so `diff`, `outdated` and `update` do not see it and `remove` leaves it. Every command
  that places files follows it (`add`, `init`, `update`, `preset`, a base switch), other files may
  import it, and `ui build` passes the field through from the source. Every file an item listed was
  the registry's: placed again by each command and refused where the project had changed it, with
  `--overwrite` or `--keep` (D-142) to answer every time. A design system's place for a project's
  own choices (its brand, its theme) is a file the project is meant to rewrite, and it could come
  only from a template, so a project set up without one never had it. Not recorded, rather than
  recorded with a mark: the lockfile's format does not change, an earlier release reads it as
  before, and there is nothing to hash in a file that is the project's. Trade-offs: the registry
  cannot change such a file once a project has it, so what its other files read from it has to
  stay; a project that deletes it gets it back when its item is placed again; a file the registry
  had installed and gives away in a new version is the project's as it stands, even one it never
  touched; and a `@kirana-style/registry` from before reads an item that has the field as invalid,
  so a registry writes it only once the projects it serves are on a release that reads it.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-108 — Installed files name each other through the project's aliases

- **Status:** Accepted (2026-10-25). For `kirana-style ui add`. Amended 2026-11-24,
  2026-12-03, 2026-12-04, 2026-12-08 and 2026-12-24.
- **Decision:** a registry file names another installed file as `@/registry/<type>/<path>`, its
  type and path exactly as the item lists that file. Installation rewrites the prefix to the
  project's alias for the type (`ui.aliases`, defaulting to shadcn/ui's `@/components/ui`, `@/lib`,
  `@/components`, `@/hooks`), and writes each file in the directory the project's `tsconfig.json`
  maps that alias to. Two files installed in one directory may import each other relatively. A
  command that would change a file the project already has, with other code, changes nothing
  unless told to overwrite. A file the project has not changed is not one: a file of an installed
  item whose text is what the lockfile says was written, or that code laid out otherwise, is
  replaced (`+`) as `update` replaces it, so placing an item again for another base asks for no
  `--overwrite` (where a project that had changed nothing saw 23 files marked `!`). A file whose code is the same with other formatting is kept as the
  project has it and said apart (`~`, not `!`): Kirana compares a canonical form of the code, its
  tokens without whitespace and comments and with what formatters choose freely written one way
  (quotes, semicolons, trailing commas, optional parentheses, JSX text as React reads it, the order
  of imports and of export lists, Svelte's shorthand), for scripts, JSON, CSS and the markup of Vue,
  Svelte, Astro and Angular components; any
  other file byte for byte. The lockfile records the hash of that form beside the other two
  (`code`), so `update`, `diff` and `remove` read a reformatted file as installed. Once they have
  written, `init`, `add`, `update` and `preset` run the project's formatter on the files they
  wrote or edited (`update` and `preset` since 2026-12-07, when a project was found failing its
  `format:check` after `ui preset`): the one
  it lists (Vite+, Biome, Oxfmt, Prettier, the first found), installed under `node_modules`, run
  by its package manager on those files, else its `format` script; a formatter listed and not
  installed is named instead, and `--no-format` skips it. The formatter is looked for in the
  project, the app it installs from, then the root of the workspace they are in, and run from where
  it is found; none found is said. A file the formatter only laid out
  otherwise is recorded as the project has it.
- **Rationale:** a registry cannot know a project's layout, and a project already says it once, in
  its `paths`; reading it there keeps one source and makes the written imports resolve as the
  project's own do. Naming a file by its type and path keeps the import tied to the file the item
  carries, so the installer can check that every such import is installed. Refusing before writing
  anything leaves a project whole: half an item is worse than none. A project's formatter rewrites
  the files it installs, on save or before a commit, and a refusal over that taught one project to
  pass `--overwrite` every time, which would also replace a real edit. Comparing a form
  Kirana computes itself, in the registry package, needs no formatter to be installed, configured
  or run, gives every command the same answer offline, and is the same whichever formatter the
  project uses. Running the project's formatter on what is written instead would spawn it on every
  command that compares, depend on its configuration matching the editor's, and still fail where
  the project formats in a way Kirana does not run. That holds for comparing, which every command
  does; running the formatter once on what `init` and `add` just wrote is another use: a
  new project otherwise fails its own `format:check`, and a reader told nothing concludes that the
  installed files must not be formatted. Running a binary already installed, on the files written
  alone, keeps it from fetching a package (`npx` would) or touching the rest of the project, and a
  formatter that fails leaves the files as written, so it never stops an install. A monorepo lists
  its formatter once, at the workspace's root, with the configuration it runs with, so looking
  only in the package and the app skipped it in the common layout, and silently: a reader told
  nothing again concluded the files were not to be formatted. Printing the code with Oxc's codegen through
  the native engine would cover scripts only, add a dependency and a napi export, and change the
  recorded hashes with every Oxc release.
- **Trade-off:** a project without `paths` for its aliases must add them (the message says which),
  as shadcn/ui asks. `@/registry/` is reserved in registry files. The form sets aside a few edits
  that are not formatting (a comment, the spaces in a line of JSX text, the order of imports), so
  such a file is kept rather than replaced, never lost. `--overwrite` replaces only files whose code
  differs. A lockfile written before `code` hashes reads a reformatted file as installed only while
  the registry's file is the one installed; `add` records the hashes again for every item it
  touches. Changing the form changes the hashes lockfiles hold: a later change is a decision.
  The change of 2026-12-24 sets aside what three formatters were found to rewrite in a registry of
  22,878 files: a run of export lists sorted, the lists for one source merged (Biome's
  `check --write`); the brackets around a ternary's whole test and a branch's doubled ones
  (Prettier's `experimentalTernaries`); a type predicate's leading `|`; Svelte's directive shorthand
  (`bind:value` for `bind:value={value}`); and a script's type parameters wrapped over lines, in
  Svelte's `generics` as in Vue's `generic`. It alters the form of 1,292 of those files, each one
  that ends in export lists, so the form before it stays readable: a hash that a release up to
  0.4.9 recorded still says reformatted. The reader holds that one earlier form, not every one.
  Running the formatter spawns a process per install and depends on the project's configuration;
  a formatter Kirana does not know (dprint, a script under another name) is not run, and under
  Yarn's Plug'n'Play, with no `node_modules`, the formatter is named rather than run.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-109 — A design system says how a project wires it

- **Status:** Accepted (2026-10-25). For `kirana-style ui init`.
- **Decision:** a design-system item carries `setup`: the module and export of the configuration a
  project spreads into its own, the stylesheets the app imports (a reset), and the module and export
  of the styles `<html>` takes (its tokens and relation anchors). `ui init` installs the item and
  makes those three edits in the project, each where Kirana's own setup put Kirana: the
  configuration file, the module that imports Kirana's stylesheet, the `<html>` element. It may also
  name its scales (`setup.utilities`, 2026-12-27), which `ui init` writes to the project's `utilities`
  with the scales preset, so a Tailwind class lowers to the design's token.
- **Rationale:** what a design system needs from a project is data the design system knows and the
  installer cannot guess, while where it goes is what Kirana's own `init` already finds per
  framework. Splitting them that way keeps the installer free of any one design system, so a
  third-party registry's design system installs the same way, and `<html sx={…}>` uses the
  compiler's own element prop, which every React framework's document already renders.
  The scales are the project's configuration and not the spread one: a relative module there resolves
  from the project's root, which a file shared by every layout cannot name, and a project's own
  `utilities` would replace the spread ones whole.
- **Trade-off:** an app whose document is static HTML (a Vite SPA) gets its `<html>` classes set at
  run time in its entry, one line, since HTML cannot take `sx`. An Inertia app's entry is also its
  server's, so there the classes are added only where there is a document. A layout the installer cannot edit
  safely is printed as a step to do by hand. Nuxt writes the document itself, from the `<Html>` a
  Vue component renders, so that component takes the attributes and `:sx` (one added to `app.vue`
  where none renders it); SvelteKit's `app.html` is static and Svelte has no
  `<svelte:html>`, so a server hook `init` writes adds the classes to every rendered page.
  The Angular CLI takes global stylesheets in `angular.json`'s `styles`, not from a script, and its
  builders (D-068) compile every module but the entry: there the stylesheets are listed after
  Kirana's, and the classes are set in a module the entry imports.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-110 — Registries ship their flattenings, a design system describes its axes

- **Status:** Accepted (2026-10-25). For `kirana-style ui add` and `ui preset`; revises D-107's
  "installation flattens".
- **Decision:** a design system describes itself as data (`design`): each axis is an attribute on
  `<html>` with its values, one axis is the one registries flatten for, and its preset layouts are
  fields with their bits and values. An item carries its style modules flattened by its registry for
  each value of that axis and each base (`flattened`), beside the modules as written; installation
  takes the build for the project's design and keeps the modules as written for a design the
  registry did not build. `ui preset` decodes a code with the layouts, writes the design, sets the
  attributes and places every installed item again.
- **Rationale:** a flattened module is only worth installing if it renders what the live one does,
  and the check that proves it (the round trip and the winners through Kirana's trace) is the
  registry builder's: Kirana UI's runs it for every combination it ships. Moving that builder into
  the installer would put a thousand lines and their checks on every user's machine to produce what
  the registry already produced and proved. The other axes are tokens the design system assigns
  under attributes, so setting the attributes is the whole change for them; describing the axes and
  the codec as data keeps the installer free of any one design system.
- **Trade-off:** items grow by one small module per style and base. A registry that builds no
  flattening installs every style compiled, which is correct and larger. A preset's rules between
  axes (Kirana UI's square corners for Lyra) are the design system's site's to apply when it makes a
  code; the installer decodes what the code says.
- **Amended (2026-10-31):** an item may also carry `flattened.axes`: for each other axis,
  each value's build of the files that read that axis alone, each replacing the item's file of the
  same type and path. Installation takes each axis's build for the project's value, beside the style
  build, so a design system's colours, fonts and radius install as the project chose them, and the
  stylesheet holds that design alone. `ui.allDesigns` (`ui init --all-designs`) takes no build at
  all and keeps every design, for a project with a theme switcher of its own. Builds are per axis,
  not per combination: every combination of seven axes would be millions of builds, while a file
  that reads one axis alone has one build per value. A file reading two axes (a radius that depends
  on the style) stays as written unless the registry splits it. There is no `ui add --all-designs`:
  `update` and `preset` place items again from the settings, so a choice made for one install would
  be undone by the next; the setting is the one place. Icons stay the project's one library either
  way.
- **Amended (2026-11-29):** a build may be empty, so `styles` can hold what only a project
  keeping every design installs (a module naming every design, every base's state keys) while a
  project keeping one installs nothing there. And `flattened.bases` holds the files built for each
  base alone: beside the build for the project's value and base when the item flattens for an axis,
  in place of `styles` when it flattens for none, so a file that differs by base alone is written
  once per base, not once per value and base. With `ui.allDesigns` neither applies.
- **Amended (2026-11-29):** a base on several frameworks has markup that reads different
  parts of one style module, so a build or a `bases` entry may be keyed `<framework>/<base>`
  (`react/kirana`), taken before the base's own key by a project on that framework. The plain key
  stays the fallback, so a registry that writes none keeps working, and a project on a framework the
  registry built nothing for gets the base's own files. The lockfile's design label names the key
  taken (`base=react/kirana`).
- **Amended (2026-12-12):** a registry checks its items as they install. A build for a base keeps
  only that base's entry of a module that holds one per base, so markup copied from another base
  that reads that base's entry compiles from the module as written, passed every check a registry
  ran (the schema, the hashes, a compile of its sources), and stopped `ui add` with
  `KRN1603 dynamic-key` on the base whose build lacks it: a reader's install was the first place
  to see it. `ui build --installed`, `ui validate --installed` and `checkInstalled` in
  `@kirana-style/registry` place each item as `ui add` would, with `add`'s own planning and
  placing rather than a copy, for each framework and base it lists and each design its flattenings
  give (none set, every design kept, each value of each axis an item of the install is flattened
  for, each value of the item's own `flattened.axes`), with the items it needs and the design
  system, and compile each project with `kirana-style check` as `ui add` checks what it wrote: the
  key is the registry's error, named by item, framework, base, design, file and line. Errors fail
  it, as they fail `ui add`; warnings are said; infos are left to the author's own check of the
  sources. It fetches and installs nothing: the projects are assembled under the registry's
  folder, so the packages their files import resolve from its `node_modules`, as its own build
  resolves them (one missing there is `unresolved-import`, a warning, as in a project that lacks
  it), and icons are drawn without their data, which Kirana does not compile. It is off unless
  asked, because it compiles a project per item, framework, base and design, sharing only
  identical ones: Kirana UI's registry (229 items on 18 frameworks and bases) took 79 s as written
  alone (3,713 installs) and 9 minutes in every design (38,174 installs, 24,348 projects), and one
  item in every design 6 s; `--item` and `--on` limit it to what a change touched, `--as-written`
  drops the flattened designs. Combinations of axis values are not checked, for the reason they
  are not built: each value of an axis is checked once, the other axes as written.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-111 — The registry runs on its own, and init leaves a project that can run it

- **Status:** Accepted (2026-10-26). Answers consumer feedback; keeps D-103. Amended 2026-11-09:
  `--template` also takes a registry's template or an archive's URL. Amended 2026-11-23:
  a template and a base name their runtime, and `init` and `add` refuse a mismatch. Amended
  2026-11-25: `init` refuses flags its preset disagrees with, and a template of another
  framework than it records; `init` and `ui preset` refuse a code or flag for another framework than
  the project's. Amended 2026-11-29: `init --template` knows Deno, and a failed install
  says how to go on. Amended 2026-11-29: a template's README names the installing
  package manager's commands through placeholders. Amended 2026-12-29: a package of Kirana's an item
  names is installed at the project's release.
- **Decision:** `@kirana-style/registry` has one bin, `kirana-style-ui`, which runs its own `main`, so
  `npx @kirana-style/registry init --template vite-react my-app` starts from an empty folder. The
  `kirana-style` CLI still runs the project's copy (D-103). `ui init` installs Kirana's packages,
  the registry among them, at its own release with the package manager's exact flag; a named import
  it adds joins an existing import of the module; the check after writing leaves out
  `relation-unused` for a design system's own relations; the help lists every option. Since 2026-11-09,
  `--template @acme/<name>` starts from a registry's template, listed in its `templates/index.json`
  beside its index, and any other value that is not an example's name from a template's archive by
  URL or path. The archive says what `init` fills in: `"packageManager": "{packageManager}"` in its
  root `package.json` becomes the package manager running `init` at its version, and
  `kirana-template.project` names the folder `init` goes on in (`apps/web` in a workspace). The
  index may give an archive per package manager (`files`), and `init` takes the running one's.
- **Rationale:** kirana-ui's install test found that the documented `npx kirana-style ui init
  --template …` could not run in an empty folder (the CLI needs the project's registry), that the
  project it made could not run `kirana-style ui` by itself, that `kirana-style` was added as
  `^0.3.3` beside exact `@kirana-style/*` packages, and that every new project printed a
  `relation-unused` warning no build reports. Later feedback: kirana-ui composes project skeletons (an app,
  its tooling, a Turborepo or Vite+ workspace) and its Get Code wrote three commands (`giget`, the
  install, `init` in `apps/web`) where shadcn/ui's `init --template` is one. The placeholder, not a
  field left out for `init` to add, because `init` cannot tell a project that needs the field (a
  Turborepo) from one that does not, and an archive by URL has no index to say so; and because the
  version written is the one the reader runs, so a skeleton is packed once instead of once per
  package manager, with no table of package manager releases to keep current.
- **Trade-off:** two ways in: `npx @kirana-style/registry` before a project exists, `kirana-style ui`
  inside one. Bundling the registry into the CLI would give one, at the cost D-103 refused: a
  registry client in every project's compiler install. A template's archive opened with `giget`
  keeps `{packageManager}` as written; a registry that serves `giget` too packs one per package
  manager under `files`.
- **Amended (2026-11-23):** a registry says which runtime, a major of a framework only some
  templates and bases run on (Solid 2), each needs: a template entry its `framework` and `runtime`,
  the registry's index `requires`, per framework and base (`{ solid: { uisdk: "solid2" } }`), a base
  it leaves out being on the framework's default. `init --template` reads the template (its entry,
  else its app's packages) and the base the preset, the flags or the index's default give before
  writing anything, and refuses a mismatch, naming the registry's template of the framework on the
  runtime needed whose name is closest; `init` in a project and `add` refuse a project on another
  runtime, naming the bases that fit. Names, not package ranges: a registry names a runtime once and
  kirana-ui's catalog already does (`RUNTIMES`, `BASE_RUNTIMES`); comparing a project's listed range
  with a required one would need range intersection over `catalog:`, `workspace:` and `latest`, and a
  template entry would have to list its packages for `init` to name one that fits. Kirana tells a
  project's runtime apart for Solid only (`@solidjs/web`, or `solid-js` from 2 on), so every
  check needs both sides known: a project or a template whose runtime nothing says, or an index
  whose `requires` does not name the framework, is not checked, and an index without the field
  installs as before. In the index, not each item, for `defaultBase`'s reason: a base runs on one
  runtime across the registry, and `init` needs it before it has read an item with markup.
  Trade-off: a framework other than Solid is checked on templates alone, by the names its registry
  writes; `ui preset` changing a project's base does not check it (its items are placed again from
  the lockfile); a workspace package that lists its framework as a peer only is not checked.
- **Amended (2026-11-25):** a preset code that carries a framework or a base wins over
  nothing silently. `init` with a `--framework` or `--base` naming another than the code carries
  stops with exit 2 before writing anything, naming both and the two ways out (a code for the
  flags' framework and base, or no flag); a flag that agrees, or names what the code leaves open, is
  taken. `init --template` holds the template to the framework it would record, by the same reading
  as the runtime check (the preset's, else `--framework`, else the template's own): a template of
  another framework is refused before it is written, with exit 2, naming the registry's template of
  that framework whose name is closest. Refused rather than resolved by letting one side win and
  saying so: a kirana-ui prompt that encoded another design than its choices produced a Vue app with
  React's `ui` and exit 0, and either winner would still leave one of the two inputs wrong, while
  the user who typed both is the one who knows which was meant. The framework a code or
  `--framework` names is also held to the project's: `init` in a project whose packages name one
  framework, and `ui preset` in a project whose `ui.framework` or packages name one, refuse a code or
  flag for another with exit 2, nothing written. Trade-off: a project whose packages name no
  framework or two (a workspace's root, an Astro site with islands of two) is not checked, and a
  project moving to another framework edits `ui.framework` and its packages by hand first.
- **Amended (2026-11-29):** the package manager running `init` is read from
  `npm_config_user_agent`, which `deno run npm:` sets to `deno/<version>` as the others set theirs,
  else from `Deno.version` when Deno runs it without one; so `{packageManager}` becomes
  `deno@<version>`, `files` takes a `deno` archive and the template installs with `deno install`.
  `vpx` needs nothing of its own: it runs a package through `vp dlx`, which hands it to one of the
  others. A failed template install stops `init` as before and prints one command line that goes
  on: `cd` into the template, its install again (after `pnpm approve-builds` where pnpm stopped at
  build scripts nobody approved), then `init` without `--template` in the folder it goes on in,
  with the same flags, by the runner that started it at the same release. Not a `--skip-install`
  flag: `init` without `--template` in that folder already is the resume, and a flag would be one
  more to document for a failure that needs a person anyway (approving builds, a network, a
  registry's credentials). Ignored builds are told from pnpm's `node_modules/.modules.yaml`, where
  `pnpm approve-builds` reads them, rather than from the install's output, which streams to the
  terminal as it runs and is not kept. Trade-off: the line is written for a POSIX shell (quoted
  with `'`), so on Windows `cmd` a path with spaces needs its quotes changed.
- **Amended (2026-11-29):** a template's README says how to run the project, which differs
  per package manager, and the only way to say it in the reader's words was an archive per manager.
  `init --template` now fills `{manager}`, `{run}`, `{exec}` and `{dlx}` in the root `README.md`, or
  in the files `kirana-template.substitute` lists, from the manager that installs the template, as
  it fills `{packageManager}` in `package.json`. Only those files are read: a placeholder anywhere
  else stays as written, so code that happens to hold `{run}` is never touched.
- **Amended (2026-12-04):** a template's page could import only what `init` writes (the
  design system's tokens and scales), never a component, since components came with a later `ui add`:
  a registry's starter drew its buttons by hand where the registry has Button. `kirana-template.items`
  names the items its files import, and `init` adds them in the same plan as the design system, so
  they follow the chosen style and are formatted and recorded with it. A bare name is the template's
  registry's, the registry it is published with. An item the index does not list for the framework
  and base is refused before anything is written, as a template on the wrong runtime is.
  Trade-off: an item from another registry, or from a registry whose index cannot be read, is
  checked only when the plan reads it, after the template is written.
- **Amended (2026-12-06):** a file only some projects want (a CI workflow, an editor's
  settings) needed an archive per combination, doubling a registry's archives with each one; kirana-ui
  already serves 319. `kirana-template.options` declares options by name and the files each writes,
  packed in the one archive, and `init --template … --with <name>` writes them; an option not asked
  for leaves nothing. The archive declares the files, since it is what `init` unpacks; the index
  entry lists only titles and descriptions, for a picker, so the two cannot disagree on files. An
  option the archive does not declare is refused before anything is written. Trade-off: an option
  adds files only. One that changes a file every project has (a script in `package.json`) is another
  archive, or written by the option's own instructions.
- **Amended (2026-12-29):** `init`, `add`, `update` and `preset` install a package of Kirana's that an
  item names at the project's release, exactly, whatever version the item names. `init` took the
  design system's version, and the others the item's, which is the one the registry was built with:
  a project on another release got `@kirana-style/states` at one and its compiler at the other,
  each with its own core. Since D-148 a registry serves projects on several releases, and it cannot
  say theirs: a range would install the latest. An item that needs a later one says so in `kirana`.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md).

### D-112 — A relation may be read where its anchor is not installed

- **Status:** Accepted (2026-10-27). Answers consumer feedback. Amended 2026-10-29: `optional` covers
  an anchor without its readers too.
- **Decision:** `relation(name, { optional: true })` declares a relation whose readers may be installed
  without the component that applies its anchor. R1 (`relation-without-anchor`) leaves its reads alone;
  such a read compiles as any other and never matches where no element carries the anchor. The same
  holds from the other side: R2 (`relation-unused`) leaves alone an anchor applied where no component
  reads it, as Tooltip anchors a relation for a Kbd the project may not install. The options take
  `optional` and nothing else, a boolean; anything more is `not-evaluable`.
- **Rationale:** a registry installs its items one at a time. kirana-ui's select fills a vertical Field
  it sits in, read through Field's relation in a module both share; a project with the select and no
  Field (every Vue project, Ark UI's slice having no Field) failed `kirana-style check` with R1, an
  error, though the read is well defined there: it never matches, as the raw
  `:where([data-slot="field"][data-orientation="vertical"] > *)` it fell back to never does.
- **Trade-off:** an optional relation whose anchor is forgotten in a project that has both components
  is no longer an error, nor one whose reads are forgotten a warning. The relation checks still see its reads (R3, R4, `kirana-style analyze`),
  which the raw key hid; a warning for registry files alone was the other choice, but the compiler
  cannot tell an installed file from one the project wrote.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-113 — The browser engine is the WASI build with an in-memory project

- **Status:** Accepted (2026-10-28). Answers consumer feedback; amended 2026-10-29 and
  2026-11-26.
- **Decision:** the engine runs in a browser as the `wasm32-wasip1-threads` build (D-055) whose
  browser loader mounts an in-memory file system (napi-rs's `wasm.browser.fs`), published as
  `@kirana-style/compiler-browser`: no `cpu` field, its loader, worker, runtime packages and the
  Kirana runtime compiled modules import bundled beside the `.wasm`, so a page or a proxy serves its
  files as they are. `createProject({ config, files })` writes the project to the volume, builds the
  engine's JSON with the Driver's own pure step (`@kirana-style/compiler/engine-json`) and wraps the
  `Compiler` session; diagnostics come with line and column. The project's language server runs
  there too: the binding's `LanguageServer` holds `kirana_lsp::Server` and is asked in process, JSON
  in and out (`request`, `notify`), indexing the project one file after another, since a page's main
  thread may not block on the threads a parallel build waits for; `project.language` opens each file
  the project writes in it,
  so a web editor shows the summary, the code lens and hovers the desktop editors show. A
  project's `production()` compiles its files in a dense session of its own (D-084), as a build
  starts one, and gives their code and the finished stylesheet (D-086) as the build writes them;
  the project's own session keeps the readable names `transform` and `stylesheet` give. CI serves the
  packed tarball to Chromium from a cross-origin-isolated page and requires its output, the
  summaries among it, to match the native engine's byte for byte. No `wasm32-unknown-unknown` build
  (KRN-CMP-012).
- **Rationale:** the WASI build already matches native, and the in-memory file system lets a
  module's imports, its tokens and the configuration's scale modules resolve as on disk, which a
  second target would have to rebuild. Measured on 2026-10-28 (headless Chromium, warm cache): the
  engine starts in about 260 ms and compiles a three-file project in 14 to 28 ms.
- **Trade-off:** the page must be cross-origin isolated (COOP `same-origin`, COEP `require-corp`),
  since the engine's memory is a `SharedArrayBuffer`, and the `.wasm` is 9.1 MB (2.7 MB compressed).
  The configuration arrives evaluated: the page runs `kirana.config.ts` itself, and presets that are
  npm packages are its to provide. The language server is a second session on the same files, which
  indexes the project when it starts: it starts on the first question, not with the project.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md),
  [11-integrations](./11-integrations.md#runtimes).

### D-114 — Ladder tiers as sub-layers, opt-in

- **Status:** Accepted (2026-10-29). Takes the first step towards a stylesheet split by route, which consumer feedback asked for.
- **Decision:** with `layers.tiers: true`, `kirana.atoms` holds one sub-layer per tier of the
  precedence ladder (an atom's condition set's rank, its breadth and its property rank), declared in
  ladder order by one statement at the layer's start (`@layer t0, t1, …`). Atoms within a tier keep
  their ladder order, and rules merge within a tier only. `kirana.contextual` stays whole. Off by
  default: the output is unchanged unless a project turns it on.
- **Rationale:** a stylesheet split by route or chunk (the split consumer feedback proposed) can load its parts in any
  order, and an atom then outranks another by its place in a file. Under layers, the order statement
  ranks the tiers wherever their rules sit. Kirana refuses `!important`, so layer order alone
  decides. Measured on 2026-10-29: the docs site renders the same with tiers on all 119 routes in
  both schemes (137,518 elements; the 2 that differ are an animation mid-fade, as between two
  identical builds), and style recalculation is within noise (a page's load and 20 colour-scheme
  switches on four routes, median of nine alternating runs, headless Chromium).
- **Trade-off:** the docs site's stylesheet grows 2.3 % gzipped (21.3 to 21.8 KB, 69 tiers): a
  declaration shared by atoms of two tiers is written twice. Tier names are positions in this
  sheet's ladder, so two sheets built apart still rank by load order across sheets; a split
  stylesheet must declare every tier of the build in its shared part. The contextual layer keeps
  its order by position, since two ancestors can bring one key's atoms to a descendant. Opt-in until
  kirana-lab's conformance and recalculation runs confirm it on kirana-ui's site.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#layer-plan),
  [13-output-and-performance](./13-output-and-performance.md).

### D-115 — A grammar names a design system's conditions and handles

- **Status:** Accepted (2026-10-30), amended (2026-12-27). Answers consumer feedback on `migrate
  tailwind` against a design system.
- **Decision:** a utility grammar's variant is a condition key or an export holding one,
  `{ module, export, path? }`, read as an import reads it, as a scale names its source.
  `utilities.handles` maps a utility name to an exported style handle in the same shape (the
  proposal's `from` and `name` became `module` and `export`, the keys a scale source already uses).
  `kirana-style migrate tailwind` writes an exported variant as that export, a computed key it
  imports (`[breakpoint.md]`, `[DARK]`), and a handle as an import placed first in the element's
  `sx`. A string `sx` lowers an exported variant to the condition the export holds and applies a
  handle before its own declarations. `@kirana-style/preset-scales` declares its breakpoints and
  container queries as its `breakpoint` and `containerQuery` exports, and adds Tailwind 4's
  `pointer-*` and `any-pointer-*` media variants. With a `dark` variant configured, `dark:` is that
  condition for every property, colours included; without one, colours stay `light-dark()` pairs
  and other properties per-mode tokens.
- **Rationale:** a ported design system already has its conditions and its shared styles as code,
  and output that writes their values out reads unlike a hand port and stops following them when
  they change. Naming an export reuses the import resolution scales use, so a project's own
  breakpoints replace the preset's by redeclaring one variant. A configured dark condition is the
  project's own theme switch (a `data-mode` attribute, a scheme query), which `light-dark()` does
  not follow when the switch is not `color-scheme`; and one condition for every property keeps a
  value's light and dark halves in one place. A handle composes; a `static` rule copying its
  declarations would drift from it, so a utility that only sets declarations stays a `static` rule
  and one the design system has as a handle names it.
- **Trade-off:** a configured `dark` ranks as its kind of condition on the ladder, so a media query
  loses to `aria-expanded:`, where Tailwind printed `dark:` last; the `light-dark()` path keeps that
  order and remains the default. A relation's condition (`ui.within('[data-mode="dark"]')`) has no
  key text: the codemod writes it, a string `sx` reports it (`utility-unsupported`). A handle applies
  whole, so under a variant, negated, with `!` or inside a recipe it is reported. A dark mode that
  is a compound of two conditions (the system's scheme unless the page chose light, or the page's
  dark) is not one export; such a project exports one condition for `dark:` or keeps the default.
  A variant's export is read only when used, so a wrong one is reported where it is used, not when
  the configuration is read.
- **Amended (2026-12-27):** a scale's source may name a function its module exports, `arbitrary`,
  which every bracketed value a rule on that scale takes is passed to: `text-[0.8rem]` is
  `fontSizeOf("0.8rem")`, which the codemod writes as that call. A design system whose steps are
  computed (a type scale over one token) had its steps follow the token and the sizes between them
  not. It is on the scale and not on a rule, so a design system that points `fontSize` at its own
  module says both in one place and keeps the preset's `text` root, colours and alignment included;
  a rule option would have had it restate the root, since a grammar replaces roots whole. The
  function takes every bracketed value, a relative one (`1.2em`) too: what it makes of each is its own.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#the-utility-surface),
  [07-tokens-themes-presets](./07-tokens-themes-presets.md#presets).

### D-116 — Diagnostics print as Oxc's graphical report

- **Status:** Accepted (2026-10-31).
- **Decision:** a human diagnostic is rendered by `oxc_diagnostics`' graphical report handler, the
  one Oxlint prints: the severity's mark (`×`, `⚠`, `☞` for an info), the code and name, the message,
  then the span underlined among the line before and after it in a frame headed
  `file:line:column`, then each help line. The command line, `kirana-style dev`, `ui add` and every
  bundler adapter print it; the adapters through the engine (`renderDiagnostics`), so there is one
  renderer. Colour is for a terminal: the binaries colour when standard output is one, `FORCE_COLOR`
  (unless `0` or `false`) forces it and a non-empty `NO_COLOR` turns it off. A host's warnings and
  errors stay uncoloured. The header's column counts characters, as every other location Kirana
  prints. A diagnostic with a file and no span names the file after its message.
- **Rationale:** a bundler's overlay showed a one-line `error[KRN1603] dynamic-key: … (file:86:13)`
  with no source, while the command line drew a caret under one line; the two disagreed, and a
  reader had to open the file to see what the span covered. Oxc's handler is already compiled into
  the engine (the parser depends on it), so the frame costs no dependency, matches the lint output
  a project running Oxlint sees beside it, and reads one file's line index once for all of its
  reports.
- **Trade-off:** the frame prints whole lines, so a line over a thousand bytes, the span's own or
  one beside it, is left out and the location follows the message instead (minified or generated
  code). A span over more than six lines is underlined on its first line, which hides how far it
  reaches. The handler counts its header's column in bytes; the renderer rewrites it in
  characters. The summary line keeps Kirana's wording (`1 diagnostic(s), 0 error(s)`).
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md#diagnostics),
  [12-tooling-and-dx](./12-tooling-and-dx.md#cli).

### D-117 — `fallback()`: a token, else the next, else a value

- **Status:** Accepted (2026-10-31).
- **Decision:** `fallback(token, ...rest)` compiles to one `var()` chain read where it is used:
  `fallback(fade.top, fade.size, "2.5rem")` is `var(--kv…, var(--kv…, 2.5rem))`. Every argument
  but the last is a token an element may leave unset, a registered token of the universal syntax with
  no value (D-059); the last is any static CSS value, token or chain. The result is a token whose
  CSS is the chain, so it is accepted wherever a token is (`css()`, conditional values, recipes,
  `keyframes()` frames, template literals, a token's default) and is its text outside a style. It is
  not a variable, so it cannot be assigned. An unset token on a property is judged by what it falls
  back to (KRN-CAS-010), so a chain's end is checked against the property and a bare unset token is
  not judged at all.
- **Rationale:** a component with per-edge settings over a shared one (a scroll fade's top depth,
  else its depth, else a default) needs the browser to pick the first one an element set. A
  variable token's default resolves on `:root` (KRN-TOK-004), so a default that reads another token
  sees the root's value, not the element's; `firstThatWorks()` picks by what the browser parses,
  not by what is set. Kirana UI wrote the custom properties and the chain by hand, which
  gave up typing, hashing and the unused-token check. A token with a value never falls back, so a
  chain that starts with one is dead past it and is refused (`invalid-fallback`).
- **Trade-off:** the knobs must be declared `{ syntax: "*" }` with no value, which neither
  interpolates nor checks what an element assigns; a knob that must animate is read through a
  registered token that is assigned the chain (`[fade.depth]: fallback(…)`). A chain's default is
  resolved where it is read: as a variable token's default it resolves on `:root`, as any default
  does. `firstThatWorks()` cannot end a chain, since it writes one declaration per value.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#fallback),
  [07-tokens-themes-presets](./07-tokens-themes-presets.md),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md).

### D-118 — Imports the compiler folded away are removed

- **Status:** Accepted (2026-11-02). Amended 2026-11-29, 2026-12-09, 2026-12-14 and 2026-12-19.
- **Decision:** the rewrite removes an import when every read of its bindings is inside code the
  compiler replaced and wrote none of back, and the module it names can go unloaded along with
  everything that module loads:
  - loading each does nothing but declare values: every top-level statement is an import or
    re-export, a declaration whose initializers call nothing but Kirana's API and what their author
    marked `/* @__PURE__ */`, a function, a type or an empty statement. A cycle, an installed package Kirana does not evaluate and a module that does
    not resolve count as acting;
  - compiling each adds nothing to the build: no diagnostic, rule, variable declaration, relation,
    anchor or class. Kirana compiles it for the answer without recording it, once a session and again
    after an edit. A module whose exports, evaluated for the import, defined a variable token,
    keyframes, a position-try fallback, a view transition, a counter style or a relation acts without
    that compile: its definitions go into the build. An installed package the application
    does not compile adds nothing.

  A component's script block (`Card.vue.setup.ts`) keeps every import: its template reads bindings
  the compiler never sees.

- **Rationale:** a component that reads tokens imports their modules, and once its styles are class
  strings it reads none of their bindings. Whether such an import still loads its module depends on
  the project. TypeScript without `verbatimModuleSyntax` drops it, which D-062 relies on: a relation's
  module enters the build only through a reader that still loads it. JavaScript and
  `verbatimModuleSyntax` keep it, and the bundler resolves, loads and compiles the module from every
  importer. A module whose compile adds nothing makes the two the same build, so the rule needs no
  knowledge of the project's TypeScript setup. 10,000 components of kirana-lab's scale curve
  (`verbatimModuleSyntax`) built in a median of 9.2 s over six builds, and 7.6 s with these imports
  gone, with the same stylesheet and scripts.
- **Trade-off:** a module whose compile writes anything (a variable token's declarations, a rule, a
  relation) keeps its import, since a bundler compiles it in one setup and never loads it in the
  other; so does one whose compile reports a diagnostic, which the bundler's compile reports.
  Purity is judged from the syntax: a getter read at load, or a call of a project function that only
  builds a value, makes a module count as acting. An import whose bindings are never read is the
  author's and stays, as does one read only in a type. The compiled module no longer names the modules
  dropped from it, so a host that walks imports finds them through the transform's `dependencies`
  (the plugins register those for their watchers already).
- **Amended (2026-11-29):** the code a style was written from goes too. A top-level
  `const` that is not exported, holds no compiled style, and is read only inside folded code or inside
  another such declaration is removed when its initializers only build values: the syntax above, or a
  call of a project function the evaluator applied at build time, which lowers only a single `return`
  of reads, literals and such calls and so acts on nothing. Its reads then keep no import. A bundler
  keeps a property read or a call it cannot prove free of effects, so a style module written once for
  every base (`opacity: { ...when(overlay.starting, 0) }`) kept its helper and every state vocabulary
  it named in kirana-ui's site (70 KB in a chunk every page loads) after its styles had become class
  strings. A declaration holding a compiled style stays: it is a class string a bundler drops, and its
  handle is what puts the style in the build.
- **Amended (2026-12-09):** a call or `new` its author marked `/* @__PURE__ */` (or `#__PURE__`)
  only builds its value, as a bundler reads the mark, when its callee and arguments do not act
  either, so a module whose calls are all so marked can go unloaded. Before, any call but Kirana's
  made a module act. kirana-ui's states module re-exports a separator's states from its
  configuration, which walks the vocabularies in one call marked pure for the bundler; every style
  module reading a state kept its import, and with it every vocabulary, on every page of its site:
  a page reading one state from one style module shipped 75,270 bytes of them minified, 88 without.
  The mark is the author's promise, which a bundler already keeps by dropping the call unread; a
  marked call that does act goes with its module. A function marked `/* @__NO_SIDE_EFFECTS__ */` is
  not read: each of its calls needs the mark.
- **Amended (2026-12-14):** a constant the compiler folded to a literal goes too. The rewrite writes
  a `select` target as its selector, a condition as its text, a relation as its name and anchor and
  fixed tokens as an object of their values, and a declaration holding any of them counted as one
  holding a compiled style: it stayed, a literal nothing read once its readers were class strings,
  and so did every import read only there. Such a literal adds nothing to the build: no class,
  recipe or runtime call, and no definition the module's record lists from its code, while the
  relation is recorded by evaluating the module, written out or not. kirana-ui's registry dropped
  109 such constants from 37 style modules, and with them 3 imports of its scales: 9,655 bytes of
  compiled source, with the same stylesheet and the same 16,711 diagnostics. A constant whose
  folded value names a variable token, keyframes, a position-try fallback, a view transition or a
  counter style stays, as one holding a compiled style or a runtime call does: the module's record
  lists what its code names, and the build declares that from the record.
- **Amended (2026-12-19):** an import every read of whose bindings was folded away, of a module
  that declares a token `runtime: true` or loads one that does, keeps only its loading
  (`import "./tokens"`). D-086 writes such a token whatever reads it, but only from a module the
  bundler compiled, and TypeScript without `verbatimModuleSyntax` drops an import none of whose
  bindings is read: a token that only code the compiler never sees reads, from a module that only
  compiled code imported, was left out of the stylesheet. Any other import that stays is kept as
  written. Keeping the loading of each would compile the relation modules a shared component
  imports, and fail the build of an app that never renders their anchor, which D-062 lets through
  where TypeScript drops the import.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md#source-rewrite).

### D-119 — A component's physical side that beats a caller's logical one is reported

- **Status:** Accepted (2026-11-02). Answers consumer feedback without changing the merge.
- **Decision:** a project component that writes `sx={[…, sx]}` with its own `sx` prop on an element
  exports the handle of what comes before `sx` there, when the build knows it (`Exports::sx_roots`). A
  caller's `<Card sx={…}>` whose value the build knows is merged after it, and every logical and
  physical pair across the two (one side from the component, the other from the caller) that the
  component's side wins is `mixed-logical-physical` (KRN1205) at the caller's `sx`, naming the
  component and the sides: `Card sets padding-top and padding-bottom on the element it applies sx to,
  and they win over padding-block-start and padding-block-end here`. A pair the caller wins, or one
  within either side, is not this report.
- **Rationale:** consumer feedback asked for `paddingBlock: { "*": null }` to remove a component's `paddingTop`
  and `paddingBottom`, as `padding` does. One logical axis keeps to what it names because which physical
  sides it is depends on the writing mode (08): in vertical text the block axis is left and
  right. So the merge stays, and the override that silently loses is reported where it is written,
  where the fix is (set the physical sides, as the component does).
- **Trade-off:** only a component whose root styles before `sx` are known at build time, imported
  from project source, is checked; a component that merges `sx` elsewhere (`props(styles.root, sx)`)
  or reads its root styles from props is not. The caller's value must be known at build time too.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#merge-semantics).

### D-120 — styled-components and Emotion become components that apply their handles

- **Status:** Accepted (2026-11-03). Builds the third row of KRN-API-013.
- **Decision:** `kirana-style migrate styled-components` (also named `emotion`) rewrites the two
  runtime CSS-in-JS libraries. A styled component (`styled.tag`, `styled("tag")`, `styled(Component)`,
  with `.attrs({…})`, styled by a template, an Emotion object or a function returning one) becomes a
  `css()` handle declared before it and a component of the shape a Kirana component has: it takes
  `sx`, spreads its other props onto the element and applies `sx={[handle, …, sx]}`
  (`{...styleProps(…)}` on a component from an installed package). A value read from props stays in
  the component as a `css()` of its own in that array, `p.$x` read as the `$x` the component takes
  out of its props; a block chosen by props (`${(p) => p.$on && css`…`}`) becomes a handle listed
  after the style. `css` and `keyframes` become Kirana's; Emotion's `css` prop, `className={css…}`
  and `cx(…)` become `sx`, and `css(a, b)` an array. A nested block becomes a condition in each
  property it sets, a pseudo-element's block or a `select` target. A template's CSS is read by a
  parser of the codemod's own, which only splits declarations and blocks, every interpolation a
  placeholder until the parts are written out as JavaScript.
- **Rationale:** both libraries build and inject CSS while a page renders, on the server and again in
  the browser, which is the cost a compiled style removes. Their authoring is already styles in
  JavaScript next to the component, and a component that takes `sx` keeps every call site as it was
  (`<Button $tone="quiet">`), so a project migrates a file at a time.
- **Trade-off:** a mixin or a block chosen by props written after declarations now wins over them,
  since it is listed after the style in `sx`; the codemod reports each one. Reported and left as
  comments: the theme (`p.theme`, `ThemeProvider`), a component selector (`${Icon}:hover &`), a class
  on the element itself (`&.active`), sibling combinators, `!important` (dropped). Left as they are,
  with `styled` still imported: `.withConfig()`, `styled()`'s options, `.attrs()` with a function, a
  style function with a body. `createGlobalStyle` and `Global` stay: Kirana writes no global rules.
  The `as` prop is not carried: the component always renders its element, and an `as` passed to it in
  the same file is reported. A ref reaches the element as a prop, which needs React 19. A prop a style
  reads that is not a `$` prop still reaches the element, as styled-components 6 passes it; Emotion
  dropped those that are not HTML attributes.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#migration-codemods),
  [12-tooling-and-dx](./12-tooling-and-dx.md), `packages/kirana/design-notes/migrate-styled.md`.

### D-121 — A CSS module becomes a module of handles beside it

- **Status:** Accepted (2026-11-03). Builds the fourth row of KRN-API-013.
- **Decision:** `kirana-style migrate css-modules` converts every `*.module.css` among its paths into
  a module of handles beside it (`Button.module.css` → `Button.styles.ts`, `.js` without a
  `tsconfig.json` above it): one exported `css()` per class, named as css-loader's camel case names
  it (`icon-only` → `iconOnly`, a reserved word with `Style` after it). A rule's pseudo-classes and
  attributes become conditions inside each property, `@media`, `@supports` and `@container` too; a
  pseudo-element a block; `.a svg` and `.a > svg` a `select` target; nesting is read as CSS nesting.
  `composes` becomes the handles the `css()` starts from (`css(focusable, {…})`), imported from the
  other module of handles; `@keyframes` becomes an exported `keyframes()`, and a value naming it reads
  the constant. A script's import of the module imports the module of handles; `className` holding
  its classes becomes `sx` on an element, beside any plain class names, and compiled props on a
  component (`{...styleProps(…)}`), which may not read `sx`; a class list (a template, `clsx`, `cn`,
  `[…].join(" ")`) becomes an `sx` array; any other read of a class becomes `styleProps(…).className`,
  the class string it was. A joiner imported alone and no longer called is removed.
- **Rationale:** a CSS module is already styles scoped to a component, compiled to a stylesheet with
  no runtime; what it lacks is what Kirana adds (types, tokens, conditions checked at build time,
  precedence that does not depend on file order). Writing the module of handles beside the CSS keeps
  every import a one-line change, so a project migrates a module at a time.
- **Trade-off:** which of two classes on one element won was decided by their order in the file;
  `sx` decides by their order in the list. The codemod reports each pair listed the other way that
  sets the same property. Reported and left as comments: a rule that names no class or two (`h1`,
  `.a.b`), `:global` and `:local`, a class inside another (`.a .b`, a relation by hand), a descendant
  only in a state (`.a:hover svg`), sibling combinators, custom properties, `@font-face`, `@import`
  and other at-rules, `!important` (dropped); a relative `url()` is kept and reported, since the
  stylesheet Kirana writes is elsewhere. Sass, Less and Stylus modules are not read: compile them to
  CSS first.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#migration-codemods),
  [12-tooling-and-dx](./12-tooling-and-dx.md), `packages/kirana/design-notes/migrate-css-modules.md`.

### D-122 — A class an element is given merges after its own `sx`

- **Status:** Accepted (2026-11-03). Amends KRN-API-014. Answers consumer feedback.
- **Decision:** when `sx` compiles on a host element that is also given a class (`className` or
  `class`, as an attribute or through a spread), the runtime merges that class per entry after the
  element's own `sx`, as a caller's `sx`: where both set a key, the given class wins, and the
  element's own removals do not reach it. Foreign classes (not Kirana's) pass through, after the
  element's. Style objects merge as before, Kirana's bridged variables last.
- **Rationale:** a class an element is given comes from outside it: a headless library's render
  prop hands the outer part's classes to the element it renders (`<ButtonGroupText render={<Label />}>`),
  and `{...styleProps(…)}` hands a caller's. Vue already treats a given `class` as the caller's `sx`
  (`useSx`), which wins, so the same port rendered two ways; shadcn/ui's components write
  `cn(own, className)`, which lets the given class win too. Before, the given class merged first,
  so the element's own `sx` won, and the Tailwind codemod had to pass `className` last through
  `styleProps` to keep the original's result.
- **Trade-off:** a component whose own styles were meant to override what a render prop hands it
  now loses those keys; give the element the style through `sx` from the outside, or take the class
  out of the props. Kirana's classes in the attribute come before the foreign ones.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md).

### D-123 — The native engine allocates with mimalloc and gives memory back when idle

- **Status:** Accepted (2026-11-03). Option 3 of the allocator study.
- **Decision:** every native engine (`kirana_napi`, which every host loads) allocates with mimalloc,
  with local-dynamic TLS on Linux, since the engine is loaded with `dlopen` (on musl from the start,
  on glibc since 2026-11-11). On Linux it is built
  with arenas committed on demand (`MI_DEFAULT_ARENA_EAGER_COMMIT=0`, passed by
  `scripts/build-native.ts` in `CFLAGS_<target>`) and, since mimalloc 3.7.3 (2026-12-24), with
  transparent huge pages allowed but not kept whole (`MI_DEFAULT_ALLOW_THP=1`, mimalloc's default
  before 3.5). A `Compiler` session has `releaseMemory()`
  (`mi_collect(true)`, for the whole process), and each long session calls it once it goes idle: the Driver a second after
  its last compile, invalidation, removal or stylesheet, on a timer that keeps no process alive; the
  Rolldown plugin (and Vite through it) in `buildEnd`; the language server about a second after its
  workspace index or a message, once per pause. The WASI engine, and the browser engine built from
  it, keep wasi-libc's allocator, and `releaseMemory()` is a no-op there. `kirana_cli`'s own binary
  is unchanged.
- **Rationale:** allocation and frees are about a quarter of a compile. In the study's harness and
  through Node, mimalloc cut a compile by 13 to 26 % on one thread (zyzz `unique` 7.10 against
  9.58 ms, an edit in a session 0.391 against 0.505 ms) and by 5 to 15 % on four threads. Alone it
  held 16 to 65 MB more resident memory in a long session, since it keeps freed pages to reuse them.
  A collect when the session goes idle, with eager commit off, gives that back: an editor's session
  ended at 15.0 against 18.9 MB, a four-thread build at 139.7 against 138.7 MB, the Node process at
  80.1 against 82.6 MB. The collect costs under a millisecond, and the edit after it stays faster
  than the system allocator's. Through the Driver as built (median of 10 interleaved runs): zyzz
  `unique` 8.82 against 9.71 ms (−9 %); kirana-ui's registry, 1,969 modules, loaded cold in 684
  against 742 ms (−8 %), then edited 4,000 times at 4.23 against 4.47 ms an edit (−5 %), the Node
  process ending at 324.8 against 320.6 MB resident (+1.3 %; 329.0 MB without the collect).
- **Trade-off:** memory is at the system allocator's level only after an idle second: during a
  burst of compiles a session holds more than it would. A session opened right after a collect
  faults its memory in again, so a fresh build per second gains nothing. Worker threads keep their
  own free pages, which no collect on the main thread reaches; eager commit off is what closes most
  of that gap. Every native target now compiles C: each job in `packages.yml` needs a C toolchain
  for its target (the runner's gcc against napi's glibc 2.17 sysroot for gnu, `zig cc` for musl,
  Apple's clang, MSVC on both Windows targets), and the `.node` grows by about 146 KB (+1.1 %, 47 KB gzipped).
  mimalloc 3.7.3 keeps huge pages whole unless told otherwise and then gives memory back only 2 MiB
  at a time: the site's modules compiled three times left a session 3 to 4 MB above mimalloc 3.3's
  after `releaseMemory()` (131 against 127 MB), and level with it once a purge may split a huge page.
  Local-dynamic TLS costs a compile 1 to 3 % against initial-exec, which glibc engines used until
  2026-11-11: initial-exec marked the engine `STATIC_TLS`, its 952-byte TLS block took most of the
  1,664 bytes glibc keeps for libraries loaded late, and a second engine in the process failed to
  load. `scripts/build-native.ts` fails a Linux engine marked `STATIC_TLS`.
- **Elaborated in:** [10-compiler-architecture](./10-compiler-architecture.md#bindings),
  [13-output-and-performance](./13-output-and-performance.md#engineering-rules), the allocator study.

### D-124 — The language server handles a burst of messages as one

- **Status:** Accepted (2026-11-05). From the editor sweep on kirana-ui.
- **Decision:** `serve` takes every message the client has sent since the last one it handled and
  `handle_messages` handles them in order as one burst: a request the burst also cancels
  (`$/cancelRequest`) is answered `RequestCanceled` without being computed; of a document's changes
  only the last is applied, each carrying the whole text (`textDocumentSync.change: 1`); and the
  documents' diagnostics are published once the client has paused: after a burst that left
  diagnostics to publish, the server waits up to 50 ms for more of it and handles what arrives
  first, so the hover and the hints a keystroke is followed by are answered before the project is
  checked again, whether they arrived with the change or a few milliseconds behind it; a client
  that never pauses gets them after 250 ms at the latest. A request is never dropped or reordered.
  The in-process path (`Server::notification`, which the browser's serial server uses)
  publishes after each notification, as before. The server stays single-threaded.
- **Rationale:** an editor sends a change, a hover, the hints and the lenses in one burst per
  keystroke, and the server took them one at a time, checking the whole project and publishing its
  diagnostics after the change before it looked at the hover. On kirana-ui (5,900 files), a keystroke
  in `button.styles.ts` with the hover, the hints and the lenses behind it had the hover answered in
  56 ms rather than 376 and its last answer in 137 ms rather than 539 (with the sweep's other changes;
  medians of three rounds), and an open with three keystrokes published twice rather than four times.
  A worker thread per request would not run in the browser and would need the project's lock around
  every answer.
- **Trade-off:** a change's diagnostics arrive after the burst's last answer and a 50 ms pause
  rather than before its first answer, and several changes in quick succession get one
  publication; an editor paints them a few hundred milliseconds later. A client that sends a cancel
  after the server has started the request still waits for it: the server reads its queue between
  bursts, not during a request.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#language-server).

### D-125 — A hover shows the first rules and conditional values and counts the rest

- **Status:** Accepted (2026-11-05). From the editor sweep on kirana-ui.
- **Decision:** the style card (KRN-DX-013) lists at most 32 rows of its When table and 32 rules of
  its compiled CSS, in the order it listed them all, and ends each with how many more there are and,
  when the client takes command links, a link to the Inspector (`kirana.inspect`), which shows every
  entry. A style with 32 or fewer of either shows all of them, as before. Nothing else in the card
  changes.
- **Rationale:** the recipe in kirana-ui's `button.styles.ts` hovered as 136 kB: 380 conditional
  values and 444 rules, for a window that shows about thirty lines, with 21 `data:` images. With the
  cut the same hover is 16 kB, 32 of each and 4 images, and every other answer of an editor's session
  is the same bytes. The Inspector (KRN-DX-015) is the view made for every entry, and the card
  already linked to it.
- **Trade-off:** the one answer the sweep changes: a hover on a style with more than 32 rules or
  conditional values no longer carries them all. The cut is a constant, not an option, so two
  clients see the same card.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#features).

### D-126 — An icon with no package for the framework is written inline from its library's data

- **Status:** Accepted (2026-11-06). The maintainer's choice, for kirana-ui on Svelte, Solid and
  Angular (KRN-DX-033). Amended 2026-11-29: Lucide on Angular from `@lucide/angular`, a
  part drawn on its host, and placeholders named at run time. Amended 2026-12-24: a Hugeicons icon
  is imported from its own module. Amended 2026-12-27: a design's library is installed with it.
- **Decision:** an icon placeholder becomes the icon library's own component where the library
  publishes a maintained package for the framework (Lucide and Tabler everywhere but Angular,
  Hugeicons and Phosphor on React, Vue and Svelte, Remix Icon on React and Vue). Elsewhere, and for
  every library on Angular, it becomes an inline `<svg>`, drawn as the library's package draws it
  (its root's attributes and its shapes; Hugeicons with its packages' stroke of 2, Phosphor at
  `1em`), read at install from the library's own published data at a version the release pins
  (`lucide-static`, `@tabler/icons`, `@hugeicons/core-free-icons`, `@phosphor-icons/core`,
  `remixicon`) over jsDelivr, with the library's notice in a comment of the file. On Angular the
  placeholder is a directive on the `<svg>` itself, which is filled in place.
- **Rationale:** a project's icon library is a design axis, and every library must work on every
  framework the registry installs; three of the five have no package for Solid, Remix Icon none for
  Svelte, and Angular's packages each wrap the icons in their own component API. Filling the `<svg>`
  the placeholder already is keeps it the flex item and the target of `[sx]`, with no `imports`
  array to edit. Pinning the data's version makes an install reproducible; the notice keeps the
  licences' terms.
- **Amendment:** on Angular, Lucide's icon is `@lucide/angular`'s component on the `<svg>`
  itself (`<svg lucideSearch>`, joining the component's `imports`), checked against the package's
  declarations at a pinned version as the icons are read, and inline for an icon it lacks. Tabler's
  and Hugeicons' Angular packages stay unused: each renders an element of its own in the `<svg>`'s
  place, which a parent's `> svg` rules no longer reach, and binds the icon from a field of the
  component's class. `@lucide/angular` binds the host's whole `class` attribute, so `SxDirective`
  adds back after each view check a class it applied that the element lost. A part that is the icon
  itself, on its host `<svg>` (a spinner), names the placeholder in its decorator's `host` and is
  drawn inline in every library: Lucide's icons are components, which `hostDirectives` refuses
  (NG0310) and which cannot share the element with the part's own component. A `@Directive` has no
  template, so the part becomes a `@Component` whose template is the icon's shapes and whose host
  carries the icon's `<svg>` attributes. A placeholder named at run time (a spread, a `v-bind`
  object, a bound name, the placeholder as a value) stops the install, and `ui build` and `validate`
  report it by file and line, unless the item lists `icon-placeholder` in its `registryDependencies`:
  keeping the placeholder at run time is the item's choice, never a fallback. The placeholder's own
  import no longer makes an item depend on it in `ui build`, since the install drops it.
- **Trade-off:** installing an inline icon needs the network, and a pinned icon set changes only
  with a Kirana release. An icon bound at runtime (`[lucide]="name()"`) cannot be resolved at
  install; it is left to the placeholder directive only in an item that keeps it. Inline icons are
  bytes in the project's source, not a shared package. A project on an older `@lucide/angular` than
  the pinned one can lack an icon the check found.
- **Amendment (2026-12-08):** a page of icons was one request per icon, all at once, and one
  dropped request would fail the install. Requests now run eight at a time, each answer and its body
  within one deadline, and a request that met a network error, a timeout, a 429 or a 5xx is made
  again, three attempts in all with a growing wait; a 404 is an answer and is not. The body is raced
  against the deadline as well, so a body that stops arriving fails whatever the `fetch` does with
  its signal. Trade-off: an install whose network is down now fails after the retries, a second and
  a half later than before. The reported stall itself (an install idle for minutes after `check:
  kirana-style check on 156 file(s)`, with connections to jsDelivr open) was not reproduced: idle
  pooled connections do not keep Bun or Node running, and a stalled body was already aborted.
- **Amendment (2026-12-24):** on React, Vue and Svelte a Hugeicons icon is imported from its own
  module (`import Search02Icon from "@hugeicons/core-free-icons/Search02Icon"`), where every icon
  of a file was one named import from the package's root. Since 4.5.1 that root is a single module
  holding every icon for every bundler but webpack, and a bundler keeps a module in one chunk: an
  icon only a lazily loaded page draws moved into the chunk every page loads. A module per icon
  splits in any bundler, whatever the root does next, and every release of the package exports it
  (`./*`). A short name (`SearchIcon`) is the root's other name for `Search01Icon` and has no
  module, so it is imported from the one it names, under the name the placeholder gives. The short
  names are a table in the package (679 of them), generated from the index of the version this
  repository installs and held fresh by CI; a name that does not end in `Icon` follows no rule and
  stays a named import from the root. Trade-off: one import line per icon, and the table is one
  version's. It is the same for 4.3.5, 4.4.0, 4.5.0 and 4.5.1, and every short name in it has its
  module in each release compared back to 1.2.0. Seven names were short names in 4.0.0 and are
  icons of their own since (`LinkIcon`, `MenuIcon`): a project held on a release that old meets an
  import that does not resolve for those, which its build reports, where the root's named import
  resolved.
- **Amendment (2026-12-27):** a design's icon library is installed with the design. `ui init` and
  `ui preset` install the packages of the library the preset names, for the project's framework, as
  they install its fonts; before, a library arrived with the first component that drew an icon, so
  an icon the project wrote first had no package to import, and whoever wrote it had to know which
  (two for Hugeicons, none for most libraries on Solid and Angular). The table that draws the
  placeholders says which, so a registry writes nothing for it. A design system may name the range of
  each icon package (`design.iconPackages`), which every command that installs one takes: the inline
  drawings are pinned by the release, and the packages took whatever was newest. The ranges are in the
  design system, which every styled item already depends on, so `ui add` reads them with no request
  more. A design system that names them says that its design draws icons, so `init` then installs the
  project's library without a preset too; one that does not keeps `init` from adding Lucide, the
  setting's default, to a design without icons. In a workspace the package and the app both get the
  library, since an isolated linker resolves an icon the app's page draws from the app alone.
  `ui preset` names the last library's packages for the project to remove, and only where no script
  imports them: the project may draw icons of its own from them. Rejected: an item per icon library
  on an axis, as the fonts have, which needs an `<html>` attribute no style reads and a base entry
  with packages and no file, on every framework, for a fact Kirana already holds. Trade-off: a
  `@kirana-style/registry` from before reads a design system with `iconPackages` as invalid, so a
  registry writes it only once the projects it serves are on a release that reads it.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#component-registry).

### D-127 — `ui build` builds a registry from a source that names its files

- **Status:** Accepted (2026-11-06). The maintainer's choice: grown from Kirana UI's own builder
  (KRN-DX-034). Amended 2026-11-20.
- **Decision:** a registry's source is `registry.json`, the item schema's items with each file named
  by where it is read from in place of its content. `ui build` reads each file, writes its imports
  of the registry's files as `@/registry/<type>/<path>`, takes its packages and the items it needs
  from its imports, hashes it, checks every item and writes the documents and the index, or nothing
  when a problem is found. Its API (`buildRegistry`) is exported, so a registry with its own needs
  (Kirana UI's flattened designs, its shadcn/ui export) calls it and adds its own parts. A package's
  range is asked per framework and base for a base's files (`versions(name, { framework, base })`),
  read from `bases/<framework>-<base>/package.json` when it names the package, else from the
  registry's; a package the item's shared files import is the item's when every base takes one
  range, else each base's.
- **Rationale:** a registry author writes components, not JSON with their source escaped into it,
  and the imports between files, the dependencies and the hashes are exactly what goes stale when
  written by hand. Kirana UI had grown this in its builder; the generic part belongs with the
  format. One range per package named `solid-sonner` 0.3 in every Solid item, so Kirana UI's Solid 2
  base would have installed a Solid 1 package. The item format already had dependencies per
  base, which `add` installs over the item's, so the documents keep their shape: a registry with no
  base `package.json`, an item built before, and a callback that reads the name alone build and
  install as before.
- **Trade-off:** a dependency is found only through a static import; one loaded otherwise is named in
  the item's `dependencies`. A file's type from its folder is a convention a source can override,
  not a rule. A base's `package.json` is found by its folder's name, `bases/<framework>-<base>`, a
  convention (Kirana UI's layout) the source cannot point elsewhere.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#component-registry).

### D-128 — `ui mcp` is a read-only MCP server over stdio with no dependency

- **Status:** Accepted (2026-11-06) (KRN-DX-035).
- **Decision:** `kirana-style ui mcp` speaks the Model Context Protocol's JSON-RPC over stdio itself
  (`initialize`, `ping`, `tools/list`, `tools/call`), with five tools that read: the project's
  registries, search, view, an item's files and the `ui add` command. It installs nothing: the
  assistant runs the command it is given, which writes as `ui add` always does.
- **Rationale:** the protocol's stdio transport is newline-delimited JSON-RPC, a few dozen lines to
  answer, where its SDK would add a dependency and its validation library to every project that has
  the registry package. Installing through the command keeps one path that writes files, with its
  checks, the lockfile and its refusals, and leaves the assistant's own approval of commands in
  charge.
- **Trade-off:** only tools, no resources or prompts, and only stdio: a remote server is not part of
  it. A new revision of the protocol is followed by hand.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#component-registry).

### D-129 — In a workspace, `ui` installs into a package the app names

- **Status:** Accepted (2026-11-09) (KRN-DX-026, KRN-DX-029).
- **Decision:** an app's `kirana.config` may say `ui: { workspace: "../../packages/ui" }`, a package
  of its workspace from the configuration's directory; `ui init --workspace packages/ui`, run in the
  app with the folder from the workspace's root, writes it. Every `ui` command run in the app then
  works on that package: its own `kirana.config` holds the other `ui` settings, its aliases start
  with its `package.json` name (`@workspace/ui/components`, `@workspace/ui/lib`,
  `@workspace/ui/hooks`), and the items' files, packages, lockfile and check are its. The app keeps
  what only it can have: Kirana's own setup, the stylesheets and fonts its entry loads, the `<html>`
  styles and attributes, and `paths` from the package's name to its source in its tsconfig. A font
  item's packages are the app's as well, installed with the app's package manager where they are
  missing from its `package.json`, because the app's entry imports the font's stylesheet and an
  isolated linker (pnpm's, Bun's) resolves an import only from the packages its importer lists. Both
  configurations spread the design system's.
- **Rationale:** shadcn/ui's monorepo template is the layout users bring: `apps/web` imports
  `@workspace/ui/components/button` from a `packages/ui` that holds the components. Making the
  package a Kirana project of its own is what the compiler, `kirana-style check` and the lint plugin
  already expect of a folder with styles: each reads the nearest `kirana.config`, so the package's
  files check alike from the package, from the workspace's root and in the editor, with no root
  setting to keep. The app names the package, not the other way round, because the commands run
  there and one package can serve several apps. The app's build still compiles the package's files
  with the app's configuration, one per build; spreading the same design-system configuration in
  both keeps the two readings equal without a configuration per file.
- **Amended (2026-12-08):** the app's `paths` went into the first tsconfig with compiler
  options, which in a Nuxt app is `.nuxt/tsconfig.app.json`: `nuxt prepare` writes it again without
  the entry, and `nuxt typecheck` then failed on every import of the package. `init` never edits a
  tsconfig under a folder a framework generates (`.nuxt`, `.svelte-kit`, `.astro`, `.output`,
  `node_modules`). A Nuxt app gets the package as `alias` in `nuxt.config.*`, which Nuxt puts into
  every tsconfig it writes and gives Vite; elsewhere the step is reported by hand. Trade-off: until
  `nuxt prepare` runs again (the app's `postinstall`, `dev`, `build`), TypeScript and Kirana do not
  resolve the alias.
- **Trade-off:** the package must exist with a name before `init`; the app's `ui` holds `workspace`
  alone, and a package never names another. A configuration option the app sets beyond the design
  system's (a class prefix, `libraries`) applies to the package's files in the app's build and not in
  the package's own check. A path template in `ui.registries` is read from the package's folder,
  where its configuration is. A `file` item's `target` lands in the package, as every file does.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md#component-registry).

### D-130 — A library that publishes its vocabulary is read from its data, and a configuration lists vocabularies

- **Status:** Accepted (2026-11-15).
- **Decision:** `@kirana-style/states/kirana-ui` is generated by `gen-states.ts` from the data Kirana
  Primitives publishes, `@kirana-ui/vocabulary`'s `vocabulary.json` (format `version: 1`), pinned
  exactly as a development dependency: no reading of the library's code, and no generator rule of
  its own. Its `exclusive` groups are the library's, by state name, with the values of one valued
  state as a group; the module also exports `sharesNamesWith` and each part's custom properties
  (`variables`). A test holds it equal, key for key, to the package's own `keys` module, a value's
  name camelCased as in every other vocabulary (`inline-start` → `inlineStart`, which the library's
  module keeps as written from 0.2.0). The
  package's root adds `conditionsOf(...vocabularies)`, which returns each vocabulary's `exclusive`
  groups once and, from two vocabularies up, `exclusiveAcross`, so `conditions: conditionsOf(baseUi,
  kiranaUi)` replaces listing both. `exclusiveAcross` and `conditionsOf` read a vocabulary's
  capitalised exports as its components, so a library's own keys module in this shape
  (`@kirana-ui/vocabulary/keys`) works as one.
- **Rationale:** every generator that reads a library's declarations or code has missed what they
  do not say. A library that generates its vocabulary from
  the definitions its parts run on states it whole, exclusivity included, so the reading becomes
  a copy with a test. The dependency points from Kirana to the library, at Kirana's build, so the
  library never depends on Kirana. Two vocabularies that share attribute names (Kirana UI writes
  Base UI's) stay two in `exclusiveAcross`: each lists what its library writes, and a key both write
  is held together by both, so no alias is needed in the compiler; the alias matters to the
  registry's flattening of styles per base, which is the registry builder's.
- **Trade-off:** the vocabulary moves only with a Kirana release that bumps the pin; components the
  library added since its last release are absent until then. A format version Kirana does not read
  stops the generator rather than guessing.
- **Elaborated in:** [11-integrations](./11-integrations.md#component-libraries).

### D-131 — A word an edit or two from a keyword is a warning with the keyword, when the grammar takes no other word there

- **Status:** Accepted (2026-11-26). Amended 2026-12-11: colours, media and container features,
  obsolete properties. Amended 2026-12-12: `@supports` features. Extended by D-139: a word near no
  keyword.
- **Decision:** a value the grammar check leaves unjudged (D-089) because of one word the data does not
  know is `unknown-keyword` (KRN1211, a warning) when the word is one or two edits from a keyword the
  property's grammar names, and putting that keyword in its place makes the value fit (KRN-CAS-011).
  The help names the keyword. Every other component of the value must be one the data judges, and the
  grammar must refuse a word in that place, so a `<custom-ident>`, a type the data does not define, a
  substitution, an unknown function, a vendor value, a custom property, a CSS-wide keyword and a
  `firstThatWorks()` member never qualify. The same search gives `invalid-value` the keyword near a
  known word the grammar rejects.
- **Rationale:**
  - **The commonest mistake passed.** `display: "flx"` and `justifyContent: "centre"` compiled with no
    word, and TypeScript's CSS types take any string; the declaration then did nothing in the browser.
  - **Sound by construction.** The value is judged twice by the same grammar, with the word as written
    and with the keyword: only a grammar that refuses the first and takes the second qualifies, so a
    word the grammar could take as a name of the author's own is never reported.
  - **A warning, not an error.** A word the data does not know may be newer CSS than the data (P11); an
    error cannot be switched off (doc 11), a warning can, and the declaration is still written.
- **Measured:** no new diagnostic on the golden fixtures, the 54 examples, the docs site, kirana-ui's
  registry and apps, or kirana-lab's apps and packages.
- **Trade-off:** a misspelt keyword more than two edits away, or one among two unknown words, still
  passes; so does a misspelt name the grammar takes as the author's own.
- **Amended (2026-12-11):** the same rule, a name the browser does not know that is an edit or two from
  one it does, reaches three more mistakes, each a warning:
  - **Colours.** The keywords a word the data does not know is compared with include the named and
    system colours, `currentColor` and `transparent` (`color: "gren"`, did you mean `green`?). The
    grammar still decides, so a colour is offered only where the property takes one. The completion
    list (`keywords()`) still leaves colours out, and a known word the grammar rejects is offered none
    (`color: "bold"` stays `invalid-value` without `gold`). The deprecated system colours are never
    offered.
  - **Media and container features** (`unknown-media-feature`, KRN1306): a feature of a `@media` or
    `@container` key, `media()` or `container()` the browser does not know (`(widht >= 40rem)`), or a
    keyword its feature does not take (`(hover: hovr)`), when one it knows is near. The browser reads
    the feature as false, so the rule never applies. `mdn-data` lists no media features, so the table is
    Kirana's own, written from Media Queries 4 and 5 and CSS Conditional 5. It only ever silences: a
    feature it lacks is reported only when it is near one it has. A vendor-prefixed or custom name, a
    function (`style()`, `scroll-state()`) and `@supports` are not looked at. It is a code of its own
    because `unknown-condition` is an error, which a feature newer than the table must never be.
  - **Obsolete properties** (`obsolete-property`, KRN1212): a property MDN marks obsolete that one
    current property replaces exactly (`gridGap`, `gap`; `pageBreakBefore`, `breakBefore`). The
    declaration is still written, since browsers still apply the old name. An obsolete property with
    no exact replacement (`clip`, which the visually-hidden pattern still writes; `font-stretch`, whose
    new name browsers do not take yet) and every nonstandard one are not reported.
  - Two ranges of one media feature in one unit that no value meets (`(width < 400px)` around
    `(width >= 800px)`) never match together, so an entry under both is `unreachable-entry` (D-105).
  - **Measured:** none of the new warnings on the golden fixtures, the examples, the docs site with
    its UI packages, kirana-ui's registry and apps, or kirana-lab's Kirana corpus.
- **Amended (2026-12-12):** `@supports` conditions, which the amendment before left out, are read the
  same way (KRN-CAS-014), in a key and in `supports()`:
  - **What is looked at.** A declaration's property the data does not know, near one it does
    (`(dispaly: grid)`); a word of a known property's value, through the search a style's value goes
    through (`(display: gird)`); and a function the grammar does not name, near `selector()`,
    `font-tech()`, `font-format()` or `at-rule()` (`selctor(:has(a))`). `mdn-data` names
    `selector()` only, so the functions are Kirana's own list, from CSS Conditional 4 and 5. `not`,
    `and`, `or` and nested groups are read as written; a function's arguments, a custom or
    vendor-prefixed property and a group that is not a declaration are not.
  - **The same code.** The grammar calls a declaration or a function in a supports condition a
    feature, and the mistake is the one `unknown-media-feature` (KRN1306) reports: a feature the
    browser reads as false, so the rule never applies. `unknown-property` is an error, which a
    property newer than the data must never be in a condition written to test for it, and
    `unknown-keyword` is about a declaration that is written, not a condition. A known word the grammar
    rejects is reported here too, where in a style it is `invalid-value`: a declaration that does not
    fit makes the condition false the same way.
  - **Measured:** none of the new warnings on the other golden fixtures, the examples, the docs site
    with its UI packages, kirana-ui's registry or kirana-lab's Kirana corpus.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#value-normalization),
  [10-compiler-architecture](./10-compiler-architecture.md#diagnostic-catalogue).

### D-132 — `variable-default-scope` is retired, never emitted

- **Status:** Accepted (2026-11-26). Amends KRN-TOK-004. Amended 2026-12-09.
- **Decision:** `variable-default-scope`, catalogued as KRN1503, leaves the catalogue. Before 1.0 the
  codes after it in its part move up one (`dynamic-token` is KRN1503 to `token-namespace-shared`
  KRN1506), so a reader of the table finds no gap to look up, and a configuration that names it is an
  unknown diagnostic like any other. From 1.0 a code taken out is never given to another diagnostic.
- **Rationale:** it was catalogued for the StyleX lesson of a variable default that reads a library's
  element-level variable, and never emitted: where a custom property is set is decided at runtime, by
  the page's own CSS or a headless library, which the compiler cannot see. A check would guess, and a
  diagnostic that is counted but never reported overstates what the compiler catches.
- **Trade-off:** such a default still resolves to nothing on `:root`; the documentation says to assign
  the value on the element that owns it. A configuration names diagnostics, never codes, so none
  changes meaning; a log or a search from 0.4 that names KRN1504 to KRN1507 now finds the neighbour.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md),
  [10-compiler-architecture](./10-compiler-architecture.md#diagnostic-catalogue).

### D-133 — A media or container query is written in one form before it is a condition

- **Status:** Accepted (2026-12-04). Amends the normal form of [08](./08-conditions-and-cascade.md#condition-kinds).
- **Decision:** a media or container query, from a key or from `media()` and `container()`, is
  rewritten before it becomes a condition: whitespace collapsed, a `min-` or `max-` feature in range
  syntax (`(min-width: 40rem)` is `(width >= 40rem)`), a range with its value first turned round, one
  space around an operator and after a feature's colon, feature names in lower case. A prefixed feature
  (`-webkit-min-device-pixel-ratio`), a two-sided range and anything else keep their spelling.
- **Rationale:** the condition's text is its identity. `@kirana-style/preset-scales` spells breakpoints
  `(width >= 40rem)`, a project's own tokens often `(min-width: 40rem)`, and the two were two conditions:
  merged, both entries stayed, tied on the ladder (same class, same width) and the tie-break chose,
  silently. A consumer's search dialog kept the registry's narrow width this way. In one form
  the later entry replaces the earlier, as with one spelling.
- **Trade-off:** development output now writes a `min-width` query in range syntax, which the minified
  output already did (D-044), and the class names of those atoms change. Range syntax is within the
  default targets (D-026); lower targets are lowered as before. `ambiguous-precedence` for two at-rules
  that tie was the other way, and would have left the merge keeping both.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#condition-kinds).

### D-134 — A theme declares again the tokens built from what it overrides

- **Status:** Accepted (2026-12-05). Amends D-035 and KRN-TOK-006.
- **Decision:** where a theme overrides a variable token, every written variable token whose value reads
  it, through any number of steps, is declared again on the theme's element, with its value as
  declared; a token assigned as a computed key does the same on its own box, under its own conditions.
  A token the theme states itself keeps the stated value. These declarations sit in `kirana.themes`
  before every theme's stated values, with mode markers inside `:where()`, so a value a theme on the
  same element states, or a token the element assigns as a key in `kirana.atoms`, wins over one
  derived there.
- **Rationale:** a custom property whose value holds `var()` is resolved on the element that declares
  it and inherited as a finished value. A token built from another (`alpha.primary80` from
  `theme.primary`) is declared on `:root`, so a theme lower down that changed `primary` left it the
  page's: in a consumer's cards, the button's hover turned the page's near white under a pale label. Writing each mix where it is read would fix one registry, not a project's own derived
  tokens; the compiler holds every token's value and so the graph.
- **Trade-off:** a theme costs one declaration more per token built from what it overrides (per mode
  for a mode pair), and only for tokens the stylesheet writes; a theme on a token nothing reads costs
  nothing more. An inner theme's derived value replaces one an outer theme stated, since the inner one
  changed what it is built from. A token a library assigns at runtime still leaves what is built from it
  the page's (KRN-TOK-004).
- **Amended (2026-12-26):** a token declared again keeps the values `when` gives it (D-144). It is
  declared again under each of its conditions too, with that condition's value, after every value as
  declared and before every stated one, the condition on the root inside `:where()`. Declared again
  with its own value alone, a heading's face that a design sets to `serif` by an attribute went back
  to `sans` under any theme on either face, since `kirana.themes` outranks the condition's rule in
  `kirana.tokens`. It costs one more declaration per condition for such a token.
- **Amended (2026-12-27):** a mode marker inside a themed box shows the theme's value for its mode. The
  marker's rule declares every mode pair on the marker itself, so a dark section of a branded page went
  back to the token's default. No selector can say "the nearest of the theme and the marker", and
  inheritance does: the box hands each mode's value on under a second name, which the marker reads
  before the default. It costs two declarations for each pair a theme states or a style assigns, and
  nothing for any other token. Colours are unchanged: `light-dark()` is resolved where it is read.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md#modes-and-themes),
  [13-output-and-performance](./13-output-and-performance.md).

### D-135 — A property the data does not know is listed in the configuration

- **Status:** Accepted (2026-12-14). Amends KRN-API-001's keys and the configuration of
  [11](./11-integrations.md#configuration).
- **Decision:** the configuration's `extraProperties` lists CSS properties, in kebab case, that the
  property table generated from `mdn-data` does not know (`["box-shadow-offset", "wrap-after"]`). While
  a module of the project is evaluated, a listed property is known: written in camel or kebab case,
  under any condition, it compiles to its own atom with no `unknown-property`. It travels the way a
  vendor-prefixed property does: a longhand no shorthand covers or overlaps, ranked as a physical
  longhand unless its name is flow-relative, its value checked structurally (KRN-CAS-009) and for a bare
  number (`unitless-length` unless `0`) but not against a grammar, which the data has none of, and its
  class names carrying a five-character hash of its name in place of a table index (D-037), which
  cannot meet a table code. Each name must be a kebab-case property name that is not custom,
  vendor-prefixed, listed twice or known to the table; any other is `invalid-config`. The list is the
  project's own: it is set around each module the project evaluates and each file the StyleX,
  styled-components and CSS Modules codemods convert, and nowhere else, so another
  project compiled in the same process does not know the property, and an expansion or write plan of a
  listed property is never kept past the compile. `@kirana-style/core` exports an empty
  `ExtraProperties` interface the project augments with each listed property's values, which style
  objects and keyframes then take and check. Amended 2026-12-18: an `unknown-property` whose name is
  near no known property, and is a name the list may hold, says in its help that a property newer than
  the data is listed in `extraProperties`, so the setting is found from the error; a misspelling keeps
  its `did you mean`.
- **Rationale:** `unknown-property` is an error and cannot be re-levelled, and the table only moves
  with a Kirana release that bumps the pinned `mdn-data`, which itself lags what browsers ship. The
  only ways round it were a custom property (which a browser does not read as the real one) or a
  vendor prefix that does not exist. A list in the configuration names each property once, says
  where it came from, and keeps every other unknown name an error. The alternatives were worse:
  accepting any name with a prefix (a new syntax for authors, and every typo with it compiles),
  a raw declaration escape (no atom, no merge, no conflict key), or letting `unknown-property` be
  turned down (every misspelt property in the project would compile to CSS the browser drops).
- **Trade-off:** no shorthand covers a listed property, so a shorthand that resets it in the browser
  (`box-shadow` resets `box-shadow-offset`) neither removes it when merged nor is ordered before it;
  setting both on one element is left to the tie-break. Its values are not checked beyond their
  structure, and the editor completes only the CSS-wide keywords for them and links no MDN page. When
  a `mdn-data` upgrade names the property, the configuration rejects the entry, and its class names
  change from the hashed name to the table index, as every class name may at a data bump (D-037).
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#css--styles),
  [11-integrations](./11-integrations.md#configuration).

### D-136 — A relation reads its nearest anchor

- **Status:** Accepted (2026-12-15). Adds a read to KRN-API-010.
- **Decision:** a relation has a read `nearest(state?, { outside? })`: the nearest anchor of the
  relation above the element is in `state`, and, with `outside` (a relation or an array of them), no
  anchor of those relations is nearer. Each anchor publishes every distinct read of its relation the
  stylesheet holds in a custom property of its own, named as a variable token is from the relation,
  the state and the `outside` set: `0` on the relation's anchor (`.kr…{--kv…:0}`), `1` in the state
  (`.kr…:where(state){--kv…:1}`), or on any anchor for a read with no state, and `0` on each
  `outside` relation's anchor. Every `0` rule precedes every `1` rule, all of specificity (0,1,0), so
  an element that anchors both the relation and an `outside` one is the relation's to what is inside
  it. The rules sit in `kirana.tokens`, beside the custom properties the compiler declares, and a
  stylesheet with no such read writes none. The reader's atom is written in
  `@container style(--kv…: 1)`, on no named container and inside the set's other at-rules; several
  reads in one set share one query (`style(…) and style(…)`). Every element is a style container and
  the query reads the parent's computed value, so an anchor reads the one above it, as `within` does
  (D-101). The read ranks as `within` (ladder step 3, the relation class; nothing about precedence
  comes from the query), counts as a `within` read for R1 to R4 and `relation-read-on-anchor`, and
  reads each `outside` relation for R1 and R2. Two reads of one relation with one `outside` set are
  exclusive when their states are. With neither a state nor `outside`, the read is `within()`. It is
  refused under a `select` target (`unsupported-contextual-target`) and a pseudo-element
  (`unknown-condition`): a container query is answered for the element the rule styles, whose
  ancestors there include the element carrying the style, so an anchor would read itself.
- **Rationale:** anchors nest: a dark surface inside a light one inside a dark one. Under `within`,
  an element in the innermost matches the dark and the light rule, and the stylesheet's order
  decides; no selector can say which of two anchors is nearer, but an inherited custom property is
  the nearest setter's. `@scope` was the other way to write it and was dropped: in one layer a scoped
  rule beats every unscoped rule of equal specificity wherever it is written, so a read would outrank
  atoms the ladder puts above it unless every tier became a layer, which costs the docs site's
  stylesheet 16,019 to 16,360 bytes gzipped (+2.1 %) and `packages/ui`'s 16,984 to 17,541 (+3.3 %);
  and it recalculates slower. A style query is an ordinary rule, so the ladder's order holds as it is.
  Measured on 2026-12-15, headless, the median of 15 runs of a page of 6,000 elements, each under 20
  properties in two states, below 120 anchors nested four deep, in milliseconds: everything
  recalculated, Chromium 160 35.1 for `within`, 47.8 as `@scope`, 33.3 as a style query, WebKit 27.2
  53, 124 and 91; one outer anchor changing state, Chromium 0.90, 1.40 and 0.40, WebKit 3, 6 and 5.
- **Trade-off:** style queries on custom properties need Chrome 111, Safari 18 and Firefox 151, and no
  lowering writes them for older browsers, so for targets below those a read never matches there.
  WebKit recalculates a whole page with the reads slower than with `within` (91 against 53 ms above).
  Each read costs its anchors two declarations and its readers an at-rule around their rules. A
  `select` target or a pseudo-element cannot read the nearest anchor of the element that carries the
  style. Firefox was not measured.
- **Elaborated in:** [06-authoring-api](./06-authoring-api.md#relation--styling-by-another-elements-state),
  [08-conditions-and-cascade](./08-conditions-and-cascade.md#relations).

### D-137 — A property a browser has released is known before MDN's data names it

- **Status:** Accepted (2026-12-18). Extends the property table of
  [10](./10-compiler-architecture.md) and KRN-CAS-010's grammars; narrows what D-135's list is for.
- **Decision:** after every property `mdn-data` documents, the property table holds each property
  that a specification defines with a grammar, as `@webref/css` extracts it, and that
  `@mdn/browser-compat-data` records as released under its own name in a stable version of Chrome,
  Firefox or Safari: on the standards track, not deprecated, with no flag, prefix or other name, not
  in part, and not removed since. A version that is a beta or only planned is not a release. Such a
  property is known as any other is. Its grammar, its keywords and whether it takes a bare number
  are its specification's, with the named syntaxes that grammar reads and `mdn-data` lacks; a
  property its specification gives longhands is a shorthand whose cover is not known, as every
  shorthand outside the listed ones is (D-045); and `@kirana-style/core` types it from the same
  grammar until the CSS types name it. `mdn-data`'s own entry of a name always stands. The
  released properties end the table, sorted, so their arrival moves the code of no property
  `mdn-data` documents, and with it no class name. Both packages are pinned, and the generated
  files are checked against them in CI as the table always was.
- **Rationale:** `unknown-property` is an error, and a property a browser already has was refused
  until an `mdn-data` release named it: the gap decorations (`row-rule`, `rule-color` and their kin)
  were in a stable Chrome for months and unknown here. `extraProperties` (D-135) carries such a
  property, but each project has to find the setting and repeat the list, and the property travels
  as a longhand with no grammar, so a wrong value of it compiles. Neither source is the rule by
  itself. Specifications define properties no browser has, and taking them all would compile
  declarations every browser drops. The browser data has no grammar, and files under its properties
  things that are not one. A property in both is real and does something for someone. The table is
  still generated and never written by hand, so `unknown-property` stays a statement about data,
  not about what the authors remembered.
- **Trade-off:** one engine is enough, so a known property may do nothing in the other two, as is
  already true of many `mdn-data` names. What is released is the browser data's word at the pinned
  version, at least a week old when it is taken. A project that lists such a property in
  `extraProperties` gets `invalid-config` on the upgrade, and that property's class names change from
  a hashed name to a table code: D-135's own trade-off, met sooner. When `mdn-data` comes to name
  one, it moves into the sorted block and the codes after it shift, as at any data bump (D-037). A
  released shorthand's cover is not known, so setting it beside one of its longhands is ordered by
  the ladder's rank and not by which longhands it resets.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#value-normalization),
  [10-compiler-architecture](./10-compiler-architecture.md),
  [11-integrations](./11-integrations.md#configuration).

### D-138 — A zero length is one atom however it is written

- **Status:** Accepted (2026-12-22). Amends KRN-CAS-009's normal form.
- **Decision:** a value that is one zero in a length unit (`0px`, `0rem`, `0.0em`, a unit in any
  case) is written `0`, the text a number `0` already compiles to, before atom identity is computed,
  where the property reads a bare `0` as that length and as nothing else. That is proved from the
  property's grammar in the CSS data: the grammar accepts the value; it takes no bare number; and,
  followed through every type and property it names, it names no `<number>`, `<integer>` or
  `<dimension>` and no type or property the data leaves undefined. A function's arguments are not
  followed, since a value of one component is never among them. Everything else keeps its text: a
  property that takes a number (`line-height: 0` is a factor and `0px` a length, `flex: 0` a grow
  and `0px` a basis, and `tab-size`, `stroke-width`, `border-image-width`, `columns`), a
  percentage, a time, an angle, a flex, a resolution, a zero inside a function (`calc()`, `max()`, a
  `var()` fallback), a value of several components, a custom property's value, and a property with
  no grammar (vendor-prefixed, or listed in `extraProperties`, D-135). A shorthand of several
  components split by the typed parser is printed by it as before, which already writes a zero
  length `0`.
- **Rationale:** CSS Values 4 lets a zero length leave out its unit, and reads a bare `0` as a
  `<number>` wherever the grammar also takes one; where it takes none, `0` and `0px` are one
  computed value. Kirana compiled them to two atoms, two class names and two rules: the lab's web
  application held six such pairs (`padding: 0` in one style, `padding: "0px"` in another), each a
  rule and a class the stylesheet did not need. The grammar, not a list of properties, decides, so
  a property the data adds is judged the same way, and one a bare `0` could mean something else on
  is never touched.
- **Trade-off:** the class names of atoms written with a zero length change, as at any change of
  the normal form. Development output writes `0` where the author wrote `0px`. A property whose
  grammar takes a number anywhere, even in a branch a single zero would never reach, keeps both
  spellings apart; so does a zero in a value of several components on a longhand
  (`translate: "0px 0px"`), which the normal form does not split.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#value-normalization).

### D-139 — A lone word a property never takes is a warning, however far it is from a keyword

- **Status:** Accepted (2026-12-23). Extends D-131 and KRN-CAS-011.
- **Decision:** a value that is one word the data does not know, near no keyword, is `unknown-keyword`
  (KRN1211, a warning) when the property's grammar refuses a word in its place (`position: "abs"`).
  The help names what the property takes: its keywords, the first six where it has more, a colour
  where it takes one, or its syntax where it takes neither. The declaration is still written, and
  the word is reported only where the data can be sure:
  - **The value** is one word in ASCII letters, digits and hyphens that starts with a letter. A
    CSS-wide keyword, a vendor value (`-webkit-box`), a placeholder (`__SIZE__`) and a value of several
    components are not reported, and neither are a token's value or a `firstThatWorks()` member.
  - **The property** has a grammar here and no vendor prefix. A `<custom-ident>` or a type the data
    does not define takes any word, so a grammar that reaches one there reports nothing.
  - **The word** is no keyword that the property's specification names, as `@webref/css` extracts it,
    or that `@mdn/browser-compat-data` files under the property. The generated table holds those that
    `mdn-data` lacks (`base-select` for `appearance`, `grid-lanes` for `display`, `sideways-right` for
    `text-orientation`). D-131's near miss reads the table as well, so `position-area: "self-x-end"`
    is no longer taken for `self-end`.
- **Rationale:** a browser drops `position: "abs"` as it drops `display: "flx"`, and only the second
  was reported, so a mistake passed the more easily the further it was from the word meant. Nearness
  was never what made D-131 sound: the grammar refusing the word is. What nearness did was keep a
  word newer than the data quiet, and the two other sources, already pinned for D-137, do that by name.
- **Measured:** no new diagnostic on the docs site, its two UI packages, or kirana-ui's registry and
  site. Of the keywords the CSS types list for every property, one is reported: `margin-trim:
  in-flow`, which no specification or browser has.
- **Trade-off:** a keyword newer than all three sources warns until they name it: `firstThatWorks()`
  is the way to write one, and the code can be switched off. A keyword a specification names and no
  browser has yet passes without a word. A far word in a value of several components still passes.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md#value-normalization),
  [10-compiler-architecture](./10-compiler-architecture.md#diagnostic-catalogue).

### D-140 — A chunk that names the stylesheet is named after it too

- **Status:** Accepted (2026-12-24).
- **Decision:** under a host that bundles CSS (Vite), the adapter answers `augmentChunkHash` for
  every chunk that holds the stylesheet entry's module, imported for its side effect, by a lazily
  loaded module or as `?url`, with the hash of the stylesheet as it stands: finished from the names
  every rendered chunk holds, in the dense codes given so far (`Driver.stylesheetSoFar`, which
  changes nothing). The chunk's name then follows the stylesheet's content, and the chunks that
  import it follow through the bundler's own hashing.
- **Rationale:** the host names the stylesheet's asset from the placeholder, and the adapter can
  write the finished stylesheet only in `generateBundle`, once every chunk is rendered and the
  bundle's other assets can be read (D-086): there it renames the asset by its content and points
  the chunks that name it at the new name. Chunk names are settled before `generateBundle`. So a
  build that changed the stylesheet alone (a token's value, a global style, a compiler that writes
  other CSS for the same classes) gave the chunk holding the stylesheet's URL, or the preload list
  naming it, other bytes under the same name, and files a build names by content are served as
  immutable: a browser that held the chunk went on linking the stylesheet of the build before.
  Vite has no such gap for a stylesheet of its own, which it names in `renderChunk`. Every
  `renderChunk` has run by `augmentChunkHash`, on every Rolldown the adapters support, so the names
  the stylesheet is finished from are known there. Rolldown 1.6's `renderBundle` hook answers the
  same problem, and is experimental and missing from Vite before 8.4.6; nothing here needs it.
- **Measured:** the docs site built twice, one token's value changed in between. Before, two files
  kept their names with other content, the main chunk and its source map; now none does, and 71 of
  its 192 chunks take new names with the stylesheet (the main chunk and the chunks that import it).
  The hash takes 2 to 3 ms of a 10 s build: the stylesheet it reads is the one `generateBundle`
  writes, which the engine keeps.
- **Trade-off:** a change to the stylesheet alone now renames the chunk that imports it and that
  chunk's importers, as a change to any CSS a chunk imports does in Vite. The hash reads the
  stylesheet before the bundle's other assets are read: a token or keyframes that only another
  plugin's stylesheet names is not in it, so a build that changes only whether such a file names
  one can still leave the chunk its name. Rolldown alone writes the stylesheet under a name the
  project chooses, with no hash to follow. The engine gained one function for it, a stylesheet
  renamed in the codes given so far that gives none: the finished stylesheet's own renaming gives
  the remaining definitions their codes and keeps the others' names for the session, which has to
  wait for the bundle's assets.
- **Elaborated in:** [11-integrations](./11-integrations.md#stylesheet-entry).

### D-141 — A registry is built on another registry's items through its own lockfile

- **Status:** Accepted (2026-12-25).
- **Decision:** `kirana-style ui build` reads the lockfile of the folder that holds
  `registry.json`. A file that lockfile records as installed belongs to another registry's item. An
  import of it, by a relative path, by the project's alias or as `@/registry/<type>/<path>`, is
  written as `@/registry/<type>/<path>`, the place read back from the folder's aliases, and the
  item is added to `registryDependencies` by its full name (`@kirana/kbd`). Nothing is fetched.
  `buildRegistry` takes what is installed as a fourth argument, from `installedFrom`.
- **Rationale:** installation already crosses registries: `ui add @acme/pager` installs an item
  named in full from its own registry, on the project's framework and base, rewrites
  `@/registry/ui/kbd` to the project's alias, records both items in the lockfile, and `ui remove`
  refuses the one the other needs. Only the builder stopped there. It refused
  `@/registry/ui/kbd` as an import no item provides, and left the project's alias
  (`@/components/ui/kbd`) in the built file as written, with no dependency, which is right only in
  a project that keeps shadcn/ui's aliases. A registry of components drawn with another's (a docs
  layout on Kirana UI's tabs, buttons and menus) could not be built without a builder of its own.
  The lockfile is where a project already records which item installed which file, so the builder
  needs no list kept by hand that could name the wrong item, and no network to ask the other
  registry. The author imports the other registry's components as every installed file does, and
  type-checks and runs the sources in place.
- **Measured:** a one-item registry whose file imports Kirana UI's `kbd`, `button` and
  `scope-styles`, one each way, in a project set up from Kirana UI's `vite-react` template on
  Kirana Primitives. The published builder: two problems, nothing written. Now: the three imports
  written as `@/registry/ui/…` and the three items named in full. Added to a second new project
  from that output, `ui add` installs `@kirana/kbd` before the item, keeps the two already there,
  and `kirana-style check` reports no error.
- **Trade-off:** the lockfile records a file's path, not its type, so the place is read back from
  the aliases: where two types share a folder (a workspace package's `ui` and `component`, D-129)
  the first type is taken, and the author names the type by writing `@/registry/<type>/<path>`. A
  file installed under no alias cannot be imported. The check of items as installed (D-110) reads
  only the registry's own items, so it still skips an item that needs another registry's, and
  says so: such items are checked in a project that installs them.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md) (KRN-DX-034).

### D-142 — `ui add` leaves what is installed and unchanged, and `--keep` keeps a project's file

- **Status:** Accepted (2026-12-25).
- **Decision:** two changes to `kirana-style ui add`.
  - An item that only the named items need is left as it is when the lockfile records it from the
    same registry, at the registry's version, for the framework, base and design the project gets
    now. None of its files is compared or written and its lockfile entry stays. It still provides
    what the other items import, and no other item may install at its place. The command names the
    items it left in one line. A named item is placed as before.
  - Amended (2026-12-28): one the lockfile records otherwise is updated, and the command names
    those items first, in one line. An installed item's own line shows its version and the
    registry's, a file written over an installed one says it is updated, and `--dry-run` gives the
    `ui update` command that takes those items alone.
  - `--keep` keeps each file the project has with other code and writes the rest. The lockfile
    records a kept file with the hashes of what installing it would have written, as if the
    registry's file had been installed and the project had then changed it. `--keep` with
    `--overwrite` is refused (exit 2). The refusal without either names both.
- **Rationale:** a project that changes its design system's files (its theme) is the common case,
  and the files are the project's to change (D-108). Every `add` planned every needed item again,
  so the theme came up on every run, and the run stopped: nothing was written until
  `--overwrite` replaced the theme, which the project then restored by hand. Where the registry's
  version of an item is the one the lockfile records, the registry has nothing new for it, so
  whatever differs in its files is the project's own change and there is nothing to decide. Where
  the registry does have something new, or the file was the project's before the item, the choice
  was all or nothing, and `--keep` is the other half: the project's file stays and everything else
  is written. Recording a kept file as an installed file the project changed needs no new field in
  the lockfile, and gives it the life such a file already has: `ui diff` shows it against the
  registry's, `ui update` keeps it and stops only where the registry changes it too, and
  `ui remove` leaves it. An item that is behind is updated and not left, since an item names the
  ones it needs without the version it was written on: left behind, one may lack what the new files
  import from it. The update is named first because, listed like the new files, it went unseen.
- **Trade-off:** `add` no longer brings an installed item back to the registry's text as a side
  effect of adding another: a file of it the project deleted stays deleted, and one written for
  another icon library or alias stays as it is, until the item is named. A file kept
  with `--keep` may not fit the items written beside it (a theme without a token a new component
  reads); the check `add` runs on what it wrote reports that in the importing file, and `ui diff`
  shows what the registry's has.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md) (KRN-DX-028).

### D-143 — A plain value over a property a component sets only under a condition is said

- **Status:** Accepted (2026-12-25).
- **Decision:** a new info, `conditional-entry-kept` (KRN1307). Where `sx` is passed to a component
  of the project and gives a property one entry with no condition, and the component's own styles on
  the element it applies `sx` to set that property only under conditions, to another value, the
  compiler says at the `sx` that the component's entries stay and the value applies outside them. It
  is not reported where the caller writes the property under a condition too or removes its entries,
  nor where the component has an entry for the property without a condition.
- **Rationale:** a merge replaces entries, not properties (D-013). A caller who passes
  `alignSelf: "auto"` to a component that sets `alignSelf` under `[data-orientation="vertical"]`
  gets its value while the component is horizontal and the component's when it is vertical, and
  nothing at the call shows why: the component has no default there to replace, so the caller does
  not know it sets the property at all. The reason was found only in the component's source, or by
  `trace` once the property to ask about was known. The compiler already knows a component's own
  handle at the call (the handle `mixed-logical-physical` reads there), so it can say so where the
  value is written.
- **Trade-off:** only that case. Replacing a component's default while its states stay (a
  background passed to a button that keeps its hover colour) is what a merge is for, and the same
  rule written over every such call was measured on a component registry of four bases: 333 notes,
  against 58 for this one, nearly all of the first kind meant. A caller who is surprised there still
  reads it with `trace`. An info, so nothing fails, and `diagnostics` re-levels it.
- **Elaborated in:** [08-conditions-and-cascade](./08-conditions-and-cascade.md) (KRN-CAS-004),
  [10-compiler-architecture](./10-compiler-architecture.md).

### D-144 — `defineTokens` gives tokens values by a condition on the root, below every theme

- **Status:** Accepted (2026-12-25).
- **Decision:** `defineTokens(namespace, values, { when })`: `when` maps a condition on the root
  element (attributes, pseudo-classes, `@media`, `@supports`) to the values tokens of the group take
  while it holds, shaped as a theme's overrides. They are declared in `kirana.tokens`, after the
  tokens' own, on `:root` with the condition in `:where()`, in the order written, so a later
  condition wins over an earlier one and every theme wins over both.
- **Rationale:** a design system lets a page choose a look by an attribute on `<html>`
  (`data-theme="blue"`). The only way to write that was a style on `<html>` with each token as a
  key, whose entries are atoms: `kirana.atoms` outranks `kirana.themes`, so a `defineTheme` on the
  same element lost to the design's choice, a project's own theme had to sit one element down, and
  `<html>`'s background and font had to be drawn again on `<body>` to follow it. A design's choice
  is a default, not a component's style: it belongs where the tokens' defaults are. In the
  definition, not a call of its own, for `defineTheme`'s reason turned round: a theme is applied
  somewhere, which brings its module into the build, while a condition's values are applied nowhere
  and would be missing whenever nothing imported their module. In an option, not as a token's
  value, because a group's value is already an object of tokens: a key such as `[data-theme]`
  beside them would read as one.
- **Trade-off:** only what the root element itself can meet; a design that varies by an ancestor
  inside the page still assigns its tokens there, in a style. Two conditions that hold together
  are decided by the order they are written in, with no `ambiguous-precedence`: a design system's
  axes overlap by design (a colour and a radius), and the order is in one object.
- **Amended (2026-12-26):** a mode marker states a condition's per-mode value on the root or anywhere
  below it, and a single value of a token that is a pair elsewhere is stated on both markers. A marker
  inside the page declares a pair again on its own element, with the token's own value, so a dark
  section of a page under `[data-theme="rose"]` took the default's dark value. The marker's rule is
  scoped by the root (`:where(:root[…], :root[…] *)`), so an element that carries a marker and the
  attribute itself, below another root, no longer takes the value.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md) (KRN-TOK-013).

### D-145 — A registry item writes what its bases share once

- **Status:** Accepted (2026-12-27). Answers consumer feedback on the size of a registry's items.
- **Decision:** in an item's maps by base (`frameworks.<framework>`, each value of
  `flattened.builds`, `flattened.bases`) an entry may be the key of another entry of the same map:
  `"aria": "base"`. The entry named is written out, so one lookup resolves any key. A document is
  expanded where it is read, and nothing past that meets a key. `ui build --share` writes keys;
  `shareItem` and `expandItem` do it for a registry with a builder of its own.
- **Rationale:** a component's markup is often one file on every base of a framework, and a style
  module whose bases read the same state keys flattens to the same text on each. Kirana UI's 232
  items were 49.7 MB, of which 27.3 MB repeated an entry of the same map. An item stays one
  document, fetched once, which files shared across documents (a content address, a second request)
  would end. A key is a string where an entry is an object or a list, so neither can be taken for
  the other.
- **Trade-off:** sharing between the values of an axis too would save 1.3 MB more there, for a
  reference that names a value and a base; it is left out. A `@kirana-style/registry` from before this
  reads a key as invalid, so `ui build` writes them on request alone, and a registry asks once the
  projects it serves are on a release that reads them. Compression already hides most of the
  repetition over the network (3.1 MB to 2.3 MB for all items); what shrinks is what a registry
  stores and deploys, and what a command parses.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md) (KRN-DX-021, KRN-DX-034).

### D-146 — A function reads a token group's own tokens

- **Status:** Accepted (2026-12-27). Answers consumer feedback on a design system's token groups.
- **Decision:** `defineTokens(namespace, values, derive, options)`: `derive` is given the group its
  values make and returns the tokens built from it. `when` may be a function of the whole group.
- **Rationale:** a group's binding holds nothing until its call returns, so `heading: font.sans`
  among `font`'s own values fails in TypeScript and at runtime. The way round it was a second group for
  each token that reads the first, joined into one object afterwards, which put the reason for the
  split into the tokens' identities and their variables' names. A function's parameter is typed from
  the values before its body is checked, so a misspelt token is an error and nothing is declared
  twice. It is an argument, not an option: beside a `when` written as an object, TypeScript does
  not infer an option's result, and the order of two options would decide what the second could name.
  A reference by name, `self("sans")`, is a string path, which D-007 refuses.
- **Trade-off:** a derived token cannot read another derived one; the values it needs are written
  out, or read through the first. Tokens that read each other under two conditions that never hold
  together would work in CSS and are refused, since the compiler does not know that they never do.
- **Elaborated in:** [07-tokens-themes-presets](./07-tokens-themes-presets.md) (KRN-TOK-014).

### D-147 — A project leaves out a registry's fields it does not know

- **Status:** Accepted (2026-12-27). Answers consumer feedback on moving a registry to newer fields.
- **Decision:** a command that reads an item, an index or a list of templates takes it without the
  fields its release does not know, and says which. A field of a file is refused, and so is a value
  the schema does not allow; the message names the release the item is built for (`kirana`), where
  it is a later one. `ui build`, `ui validate` and the lockfile stay strict.
- **Rationale:** the schemas are closed so that a misspelt field is found, and the installer read them
  the same way. One new field in a design system, which every component depends on, then stopped
  `ui add` in every project on an earlier release, and a registry has one address for all of them. The author's
  checks find the misspelling; the installer has only to be safe, and what is left is checked as
  before: hashes, paths, packages.
- **How the format grows from here:** a field an earlier release may pass over is added as a field.
  One it must not pass over is added on a file, or as a new kind of value where there is one
  already, which that release refuses. A file's fields say where its content goes and whose it is:
  a release that passed over `owner: "project"` would take the project's own theme for the
  registry's, and stop on it or replace it.
- **Rejected:** a minimum release named by the index. Releases before this one refuse the index that
  names it, and one number stops a project for the sake of an item it does not install.
- **Trade-off:** releases before this one still refuse every new field, so a registry publishes this
  release's own (`design.iconPackages`, `setup.utilities`, shared entries) once its projects have moved.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md) (KRN-DX-037).

### D-148 — An item built for a later Kirana stops the command before it writes

- **Status:** Accepted (2026-12-29). Answers consumer feedback on a registry that moves to a new release.
- **Decision:** an item's `kirana` is the range of releases its files compile on, and starts at the
  oldest. A command that would write a file of an item whose range starts later than the project's
  release writes nothing, names the items and the release, and gives the command that updates the
  project's Kirana packages, in a workspace every package's: another app may compile the same files.
  `--allow-newer` writes them all the same.
- **Rationale:** D-147 lets a project install from a newer registry's documents, but the code in an
  item's files is compiled by the project's own Kirana. A design system that used something new was
  written over the installed one that every component reads, the project stopped compiling, and the
  check that said so came after the files, naming no release. The project cannot tell from the code
  what it would need; the registry knows, and had a field for it.
- **Rejected:**
  - A field of its own for the oldest release, beside the one an item was built with. `kirana` is a
    range already, and what built an item changes nothing for who installs it. Releases before
    0.4.12 would refuse the new field.
  - Only a warning: it scrolls past above the files, and what it warns of breaks components that
    were not named.
  - Compiling the files before they are written: it finds what does not compile, not the release
    that would, and an installed component a new design system breaks shows only when the whole
    project is compiled with it.
- **Trade-off:** a registry that names its own release at every bump stops every project behind it,
  so its authors have to keep the range honest; `ui validate --installed`, run at the release the
  range starts at, checks it. Releases before this one do not compare.
- **Elaborated in:** [12-tooling-and-dx](./12-tooling-and-dx.md) (KRN-DX-038).

## Index by document

| Document                                                      | Decisions                                                                                                                                                                                                                                           |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the brand notes                                               | D-001                                                                                                                                                                                                                                               |
| [06-authoring-api](./06-authoring-api.md)                     | D-003, D-004, D-006, D-019, D-020, D-035, D-038, D-041, D-043, D-047, D-057, D-058, D-060, D-061, D-074, D-075, D-076, D-088, D-091, D-094, D-096, D-098, D-101, D-112, D-115, D-117, D-120, D-121, D-122, D-135, D-136                             |
| [07-tokens-themes-presets](./07-tokens-themes-presets.md)     | D-005, D-007, D-008, D-009, D-010, D-035, D-047, D-057, D-058, D-059, D-086, D-099, D-115, D-117, D-132, D-134, D-144, D-146                                                                                                                        |
| [08-conditions-and-cascade](./08-conditions-and-cascade.md)   | D-011, D-012, D-013, D-014, D-015, D-016, D-036, D-038, D-042, D-061, D-062, D-089, D-090, D-092, D-096, D-098, D-099, D-101, D-104, D-105, D-112, D-114, D-117, D-119, D-131, D-133, D-136, D-137, D-138, D-139, D-143                             |
| [09-dynamic-styles](./09-dynamic-styles.md)                   | D-017, D-018, D-037, D-043, D-083, D-084, D-095                                                                                                                                                                                                     |
| [10-compiler-architecture](./10-compiler-architecture.md)     | D-006, D-021, D-022, D-023, D-024, D-025, D-037, D-039, D-041, D-044, D-045, D-084, D-085, D-113, D-116, D-118, D-123, D-131, D-132, D-137, D-139, D-143                                                                                            |
| [11-integrations](./11-integrations.md)                       | D-027, D-028, D-029, D-050, D-052, D-053, D-054, D-055, D-065, D-067, D-068, D-069, D-070, D-071, D-072, D-073, D-099, D-100, D-102, D-113, D-130, D-135, D-137, D-140                                                                              |
| [12-tooling-and-dx](./12-tooling-and-dx.md)                   | D-003, D-030, D-031, D-063, D-064, D-066, D-077, D-078, D-079, D-080, D-081, D-082, D-093, D-096, D-097, D-103, D-106, D-107, D-108, D-109, D-110, D-111, D-116, D-120, D-124, D-125, D-126, D-127, D-128, D-129, D-141, D-142, D-145, D-147, D-148 |
| [13-output-and-performance](./13-output-and-performance.md)   | D-020, D-026, D-027, D-036, D-037, D-039, D-044, D-048, D-083, D-087, D-114, D-123, D-134                                                                                                                                                           |
| [14-benchmark-methodology](./14-benchmark-methodology.md)     | D-032                                                                                                                                                                                                                                               |
| [15-testing-and-conformance](./15-testing-and-conformance.md) | D-032, D-046                                                                                                                                                                                                                                        |
| the repository notes                                          | D-029, D-033, D-034, D-040, D-050, D-064                                                                                                                                                                                                            |
| the licensing notes                                           | D-002, D-010, D-025, D-044                                                                                                                                                                                                                          |
| the roadmap                                                   | D-033, D-051, D-056                                                                                                                                                                                                                                 |
