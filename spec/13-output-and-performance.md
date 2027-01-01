# 13 — Output and Performance

**Owns:** the output contract (artifacts, minification, browser targets, determinism, dead-style
elimination), performance targets expressed as hypotheses, and engineering rules for performance work.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-020, D-026,
D-036, D-037, D-039, D-044), [08-conditions-and-cascade](./08-conditions-and-cascade.md), [10-compiler-architecture](./10-compiler-architecture.md),
[14-benchmark-methodology](./14-benchmark-methodology.md).

## Artifacts

| Artifact              | When                                         | Contents                                                                                                                      |
| --------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Transformed modules   | every build                                  | Class strings, class expressions, bridged `style` objects, `@kirana-style/core/internal` imports, source maps.                |
| Stylesheet            | every build                                  | One CSS file per application build: layer order statement, tokens, themes, contextual styles, atoms.                          |
| Stylesheet source map | where the host's source map setting is on    | Maps each atom rule to the property key that wrote it, beside the stylesheet or inline, as the host writes maps.              |
| Class map             | `kirana-style build` or `dev` with `classes` | Every exported handle's class string, for server templates (D-069). A published library ships no artefact of its own (D-054). |
| Name map              | development only                             | Class name → source spans, for the language server and future devtools.                                                       |

## Output requirements

**KRN-OUT-001 — Minified by default.** Production builds MUST emit minified CSS without any configuration
in Kirana or the host (D-026). The engine's own writer minifies (D-044). Development output is unminified.
Minifying MAY write a top-level `calc()` of numbers and dimensions of one unit as the dimension it
equals, only where the result is exact in binary floating point, fits the property's grammar, and is
not negative unless the property takes any length (D-044).

**KRN-OUT-002 — Explicit targets.** Output MUST be lowered for the configured browser targets only. The
default floor is Chrome 123, Safari 17.5, Firefox 120 — the floor at which `light-dark()`, `oklch()`,
`color-mix()`, cascade layers, `:has()` and range media queries are emitted as written. When configured
targets require lowering, the engine lowers through Lightning CSS and reports each lowered feature once
with `target-lowering`. Colour functions and colour spaces are never rewritten unless a target lacks
support for them. What no lowering can write for an older browser, such as the container style query
a relation's `nearest()` read compiles to (Chrome 111, Safari 18, Firefox 151; D-136), is written as it
is and the rest is still lowered.

**KRN-OUT-003 — One layer order statement.** The stylesheet MUST begin with the complete layer order
declared in [08](./08-conditions-and-cascade.md#layer-plan), so every rule's position is fixed before
any rule appears, regardless of how hosts split or concatenate CSS. With `layers.tiers`, the atoms'
tiers are sub-layers declared at the start of `kirana.atoms` (D-114).

**KRN-OUT-004 — Names.** Class and variable names MUST contain no file paths, component names or other
source text, in development as in production (D-037). Formats are owned by
[10](./10-compiler-architecture.md#hashing-and-names).

**KRN-OUT-005 — Atomic recipes.** Recipes MUST compile to atoms shared with every other style; there is
no per-recipe class output (D-020).

**KRN-OUT-006 — Determinism.** For identical sources, configuration, lockfile and compiler version, the
stylesheet, class names and transformed modules MUST be byte-identical across operating systems,
architectures, thread counts and repeated runs.

**KRN-OUT-007 — Dev and production share order.** Development output MUST use the same layer plan, class
names and atom order as production; the only differences are source maps and minification (D-037).

**KRN-OUT-012 — Stylesheet source map.** When a host asks for it, the compiler MUST give a source map
(version 3) of the stylesheet's final text, after lowering and minifying. Each selector of an atom's
rule, and each declaration the rule holds, MUST map to the property key that wrote the atom: of every
key that writes it, the first by module path, then by place in the module, so a site that only applies
a style never outranks the key that declares it. An atom no recorded key writes (a key built by code)
maps to the first `css()`, `sx` or recipe site that produces it, in the same order. A rule shared by
several atoms maps each selector to its own atom and its declarations to the first. Entries record
where their keys were written only when a map is asked for. A token's `:root` and mode declarations and its `@property` rule MUST map to its entry in
`defineTokens`. Every other rule MUST start an unmapped segment, so that it never reads as the rule
before it. Sources MUST be named relative to the folder the map is served from and carry their text,
as a transformed module's map does, so the map is byte-identical under KRN-OUT-006. Without the
request nothing is collected or written, and the stylesheet is byte-identical to one built without it;
production writes none unless asked.

The request is the host's own source map setting, in development and in a build alike, never an
option of Kirana's: the CLI's `--source-map`, Vite's `dev.sourcemap.css` and `build.sourcemap`,
Rolldown's `output.sourcemap`, webpack's and Rspack's `devtool`, esbuild's and Bun's `sourcemap`, and
PostCSS's `map`, which a host that runs PostCSS sets when it wants a map (each adapter's in
[11](./11-integrations.md)). The map is written where the host writes its own: a
`.map` file beside the stylesheet linked from a comment at its end, the file without the comment
(`"hidden"`, `"external"`), or the map inline in the comment. Where the stylesheet shares its file with
other CSS, the map MUST keep the host's own map of that CSS, moved past the stylesheet, or leave it
unmapped where the host writes none. A stylesheet the adapter names by its content (Vite, Astro) takes
the name of its text without the comment, so a build names it the same with and without a map. A dense stylesheet (D-084)
maps each rule as the rule it was renamed from.

**KRN-OUT-009 — One rule per declaration body.** The writer MAY give one rule the selectors of
several atoms that carry the same declaration, and MUST do so only when no rule between them decides
a competing property (D-087). Two properties compete when:

- they are the same longhand;
- one is a shorthand or a legacy alias that sets the other (`padding` and `padding-left`,
  `white-space` and `text-wrap-mode`, `word-wrap` and `overflow-wrap`);
- they share a flow group and one of them is flow-relative, in any writing mode: `margin-inline-start`
  competes with all four physical margins, `inline-size` with `width` and `height`.

A shorthand whose longhands are not all known (`border`, which also resets `border-image`), and any
vendor-prefixed property, compete with every property. A merge that could reorder two competing
declarations is forbidden, because within a layer source order is the ladder (D-036). The writer MAY
likewise fold a rule's condition compound into a relation's `:where()` when the two match the same
elements at the same specificity, and write a compound that is exactly one `:is()` as the `:where()`
of its list. In `kirana.themes`, the rules that declare a keyed token's readers again (D-134) MAY share
one rule when they declare the same readers under the same at-rules: every such declaration states
the token's declared value, so which of them wins never changes a value. The declarations of `:root`
MAY go in the order of their values, since each names a different custom property.

**KRN-OUT-010 — Order within a conflict key.** In `kirana.atoms`, the writer MAY order the atoms that
share a conflict key in any way, since a merge leaves an element at most one of them (D-087), and
SHOULD choose the order that lets adjacent keys share a rule, the other atoms by value. It MUST keep ladder order for atoms of
`kirana.contextual` that share a key: two ancestors can each give one descendant such an atom.

**KRN-OUT-008 — Dead-style elimination.** The stylesheet MUST contain only atoms referenced by modules
that are part of the host's build graph (or the CLI's included files). Tokens, keyframes and relations
that no emitted atom references MUST NOT be emitted.

**KRN-OUT-011 — Safe to inline.** Stylesheet text the compiler writes MUST NOT contain `</style` in
any ASCII case: a page that inlines the stylesheet in a `<style>` element ends the element there, and
reads the rest as markup (the HTML standard's restrictions on the contents of raw text elements).
Inside a quoted string or a `url()` it is written `<\/style`, an escaped `/` that leaves the text the
same to CSS. The escape is the writer's last step, after minifying and after lowering (Lightning CSS
prints `\/` back as `/`), and covers the whole stylesheet, its definitions included, and each atom's
rule as `kirana-style analyze` measures it; the inspection API shows the text as authored. Anywhere
else the escape would change the tokens, so every text of the author's that the stylesheet writes is
refused where it is written when it holds `</style` there: a style's or a keyframe's value and a
custom property ([08](./08-conditions-and-cascade.md#value-normalization)), a token's or a theme's
value and a keyframe's selector (`invalid-value`), a condition key, a relation's state, the text and
name of `media()`, `supports()` and `container()` and a functional pseudo-element's argument
(`unknown-condition`), a `select` target and a `counterStyle()` descriptor. Each is reported once:
a refused token stays a token, so a use of it is no second error, but its value is never written and
a use reads a custom property no rule sets; a theme leaves the token as it was; a keyframe's frame is
left out; a condition a helper refused makes the value it keys report nothing more. Text left open (a
string, a comment, a `url()`, a last `\`) is refused in the same places, since it would take in the rules
after it ([08](./08-conditions-and-cascade.md#value-normalization)), and minifying changes nothing
inside a string, an unquoted `url()` or an escape. Any other text,
such as `</b>` or `<!--`, is written as authored, and a stylesheet holding no `</` costs one search
and no copy.

### Class and variable names

Summary of [10](./10-compiler-architecture.md#hashing-and-names): classes look like `k50-KFHz_D9ur`
(prefix, property code, condition hash, 4-character value hash); definition names — relation markers,
theme classes, keyframes and variable tokens — are the prefix, a kind letter and 4 characters
(`--kvD9ur`), and in a dense build a code of 1–2 characters (`--kv0`, `kr0`, D-084) unless a token is
declared `runtime: true`; bridged values use `--k` plus the conflict key. A custom property's
five-character code takes three characters in a dense build. Development builds use the same names;
`kirana-style trace` explains them.

The value hash is four characters because three is not enough for the values one property carries in
a real application: measured over the shadcn/ui port's three applications, three left a 1.5–3.1 % chance
per build that two values would name one atom, which is `class-name-collision` and no output at all.
The evidence, the alternatives and the byte cost are in
`packages/kirana/design-notes/class-names.md`.

## Performance targets

Every target below is a **HYPOTHESIS** until the named experiment reports on the corpus and method in
[14-benchmark-methodology](./14-benchmark-methodology.md). Targets are stated relative to the baseline in
the measured baseline so they stay valid as hardware changes.

| ID               | Target                                                                                                                                                               | Experiment                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| **KRN-PERF-001** | Production build of the shadcn/ui port's apps with Kirana is faster than the StyleX port and within 25 % of the Tailwind twin.                                       | build scaling                |
| **KRN-PERF-002** | The prefilter rejects at least 80 % of transformed modules in the shadcn/ui port's apps without parsing them.                                                        | build scaling                |
| **KRN-PERF-003** | CSS for the ported slice is no larger (gzip) than the StyleX port's CSS for the same UI, with longhand expansion's merge semantics.                                  | static output, longhand cost |
| **KRN-PERF-004** | After a single-file style edit in development, the updated stylesheet is available within 50 ms (p95).                                                               | build scaling                |
| **KRN-PERF-005** | Peak engine memory while building all three apps stays below 200 MB.                                                                                                 | build scaling                |
| **KRN-PERF-006** | On the large-DOM benchmark, Kirana's style recalculation per interaction is at parity with the StyleX port's, and a whole-page restyle is within 15 % of it (D-048). | large-DOM runtime            |

Advisory measurements for the slice, including KRN-PERF-003 (17.22 kB against 17.61 kB gzip after D-045),
are kept in `packages/kirana/design-notes/benchmark-results.md`. KRN-PERF-006 is measured by the runtime benchmark
(`bench/runtime.ts` in the benchmark repository): the same route in all three builds, grown to six thousand
elements, driven through each build's own colour-scheme switch and through hovers with the CPU
throttled, reading style recalculation and frame times from the renderer itself.

The private runtime size limit (1.1 kB min+gzip, D-083) is a requirement, not a hypothesis, and is owned by
[09](./09-dynamic-styles.md#private-runtime) as KRN-DYN-005.

## Engineering rules

These rules guide implementation; changing a default requires benchmark data recorded next to the code.

1. **Measure before optimizing.** Performance-sensitive choices carry a `// PERF:` comment stating the
   measured reason; reviewers who want to change one bring data (convention adopted from Panda v2's
   `PERF(port)` markers — ).
2. **One parse per module**, one arena per module, released after IR construction; no AST crosses a crate
   boundary into caches.
3. **Non-cryptographic hash maps** (for example `rustc-hash`) for all internal maps; inputs are not
   adversarial.
4. **Write-once data is immutable and compact:** boxed strings for atom text, small inline vectors for
   condition sets.
5. **One native boundary crossing per module transform**, returning compact results; no JSON
   serialization on hot paths, no per-module JavaScript callbacks.
6. **Batch APIs for cold builds** so parallel extraction is not throttled by per-call overhead.
7. **The stylesheet is written once per change**, not per module, and Lightning CSS runs only when targets
   require lowering ([10](./10-compiler-architecture.md#css-emission)).
8. **Instrumentation:** `tracing` spans around every pipeline stage, exportable as a Chrome trace from
   `kirana-style build --trace`, and disabled at zero cost in release builds unless requested.
9. **The native engine allocates with mimalloc** and gives the memory it freed back once a session goes
   idle (D-123); the WASI engine keeps wasi-libc's allocator.
10. **Opening a session reads no file:** what only resolution needs (the resolvers, whether a Yarn
    Plug'n'Play manifest governs the root) is made the first time an import resolves, since a host
    that opens a session per file pays whatever opening one costs on every file.
