# 10 — Compiler Architecture

**Owns:** the engine's pipeline, crate structure, source frontends, prefilter, restricted evaluator,
cross-file resolution, Style IR, atom registry, hashing and naming, source rewrite, CSS emission,
incremental graphs, parallelism, persistent cache, native and WASM bindings, and the diagnostic
catalogue.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-006, D-021 –
D-023, D-037, D-039, D-041, D-044), [08-conditions-and-cascade](./08-conditions-and-cascade.md), [09-dynamic-styles](./09-dynamic-styles.md).

## Pipeline

```mermaid
flowchart TD
    subgraph Host["Host (via Driver)"]
        IN["module id + source text"]
    end
    IN --> PF{"Prefilter<br/>KRN-CMP-002"}
    PF -->|"not style-bearing"| PASS["return unchanged<br/>(no parse)"]
    PF -->|"possibly style-bearing"| FE["Source frontend<br/>Oxc parse + semantic<br/>(SFC masking for .vue/.svelte/.astro)"]
    FE --> EV["Restricted evaluator<br/>+ cross-file resolver"]
    EV --> IR["Style IR per module"]
    IR --> NORM["Longhand expansion<br/>value normalization<br/>(08)"]
    NORM --> REG["Atom registry<br/>(refcounted, project-wide)"]
    IR --> PLAN["Rewrite plan"]
    REG --> NAMES["Hashing and names"]
    NAMES --> PLAN
    PLAN --> PRINT["Printer<br/>code + source map"]
    REG --> LADDER["Ladder sort + layer plan"]
    LADDER --> WRITE["CSS writer<br/>(minifies)"]
    WRITE --> LCSS["Lightning CSS lowering<br/>(targets below the floor only)"]
    EV --> DIAG["Diagnostics"]
    NORM --> DIAG
    PRINT --> OUT1["transformed module"]
    LCSS --> OUT2["stylesheet"]
    DIAG --> OUT3["CLI · LSP · lint"]
```

**KRN-CMP-005** — The Style IR MUST be the only representation that crosses from source frontends to
CSS backends, the rewrite planner, the language server and lint rules. No component re-derives styling
semantics from source text.

## Crates

The workspace follows a one-way tiered dependency model: a crate depends only on crates in lower tiers,
never on a sibling in its own tier unless that exception is documented in its manifest. **INFERENCE:**
this is the same discipline Panda v2 and the StyleX SWC port document, and it keeps the WASM build free
of host-only dependencies.

| Tier | Crate                | Responsibility                                                                                                                                                                       |
| ---- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0    | `kirana_shared`      | Hashing (XXH3-64), base-62 text, case conversion, the filesystem trait with OS and in-memory implementations.                                                                        |
| 0    | `kirana_diagnostics` | Diagnostic type, catalogue, rendering (human through Oxc's graphical report, JSON, GitHub), severity overrides.                                                                      |
| 1    | `kirana_css_data`    | Property index, shorthand and numeric tables, logical/physical pairs, pseudo-class tables — generated from `mdn-data`, with the properties a browser has released before it (D-137). |
| 1    | `kirana_config`      | Resolved configuration schema (serde) and validation.                                                                                                                                |
| 1    | `kirana_ir`          | Style IR: conditions and their normal form, the ladder, handles and merge, names, token/theme/keyframes definitions.                                                                 |
| 2    | `kirana_frontend`    | The prefilter; Oxc parsing and semantic analysis; SFC masking adapters later.                                                                                                        |
| 2    | `kirana_utility`     | The utility lowering: a utility string to symbolic declarations, shared by the evaluator and the Tailwind codemod (D-058).                                                           |
| 2    | `kirana_evaluator`   | Restricted evaluator, pure-function descriptors, the authoring API's semantics.                                                                                                      |
| 2    | `kirana_cascade`     | Longhand expansion, value validation and normalization, per-handle property checks (08).                                                                                             |
| 2    | `kirana_emit`        | Layer plan and the CSS writer; Lightning CSS lowering.                                                                                                                               |
| 2    | `kirana_transform`   | Rewrite planning and printing with source maps; relation placement checks.                                                                                                           |
| 3    | `kirana_project`     | Façade: project state, cross-file resolution with provenance, atom registry, project-wide checks, trace, parallel build.                                                             |
| 4    | `kirana_napi`        | Node-API binding (NAPI-RS).                                                                                                                                                          |
| 4    | `kirana_migrate`     | The codemods: `migrate stylex`, `tailwind`, `styled-components` and `css-modules` (KRN-API-013).                                                                                     |
| 4    | `kirana_lsp`         | The language server over stdio, on the same project session as the build (KRN-DX-001).                                                                                               |
| 4    | `kirana_cli`         | The `kirana-style` commands that need no Node.js; a library the binding also exposes as `runCli`.                                                                                    |

The WASI engine is `kirana_napi` built for `wasm32-wasip1`, not a crate of its own. The prefilter, token model and resolver each had one caller and under a few hundred
lines, so they live in the crates that use them rather than in crates of their own.

Rules: core crates (tiers 0–3) never depend on Node, a bundler, or an editor protocol. Crates are added
only when a real implementation needs the boundary; no empty placeholder crates.

## Source frontends

**KRN-CMP-001** — JavaScript, TypeScript and JSX MUST be parsed with Oxc (`oxc_parser`, `oxc_ast`,
`oxc_semantic`, arena allocation per module). Vue, Svelte and Astro files MUST be handled by native
adapters that mask markup into position-preserving TypeScript so every span maps back to the original
file; the script parts parse with Oxc. Kirana does not parse or maintain template grammars beyond the
syntax needed to find `sx` bindings and script blocks (D-021).

Semantic analysis is used to resolve bindings, so a local variable that shadows an imported Kirana name
is never treated as a Kirana call.

## Prefilter

**KRN-CMP-002** — Before any parse, each module MUST pass a byte-level prefilter (D-023, D-039): a scan for
`@kirana-style/`, an `sx` attribute (`sx=`, and `sx:` for Vue and Svelte binding forms, not preceded by an
identifier character), a call of a relation's read (`.within(`, `.parent(`, `.after(`, `.before(`, `.nearest(`), or a
member named `anchor` (`.anchor` before no identifier character). No match: the module is returned
unchanged with no parse.

A module that only uses imported style values needs no rewrite. Compiled handles, tokens, conditions,
`select` targets and relations are ordinary strings and objects at runtime (a condition is its canonical
text, a target the selector it styles from the element: `svg` for `select.descendant("svg")`, `> svg` for
`select.child("svg")`), so such a module runs correctly untouched; inlining them across
modules would be an optimization, never a requirement. Imported modules are still parsed on demand when an
importer that did pass the prefilter needs their exports evaluated (KRN-CMP-004). A false positive costs one
parse; a false negative is impossible because every site that must be rewritten contains `sx`, an import
of `@kirana-style/*`, or a relation's read. The read is the one case of an imported value a module must
not leave as written: a relation compiles to its name and anchor, without the methods, so a module that
reads one imported from another style module is compiled to the condition's text. A module that
names a relation's anchor applies it, which R1 and R2 count project-wide, so it is compiled too: a
component's script block that names Kirana only in its template is compiled with the template's anchors
appended and nothing else (KRN-CAS-005), and the anchor it applies was lost.

**HYPOTHESIS:** on the shadcn/ui port's apps, most modules (dependencies, routes without styles, utilities)
are rejected by stage 1, making transform cost proportional to styled modules. Tested by the build-scaling experiment.

## Restricted evaluator

**KRN-CMP-003** — The evaluator MUST compute style values without executing user code (D-022). It folds:

| Supported                                                                                                                                                     | Not supported (→ dynamic classification or diagnostic)                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| String, number, boolean, `null`, `undefined` literals; template literals                                                                                      | Calls to unknown or impure functions                                            |
| Object and array literals, static spreads, computed keys that fold                                                                                            | `this`, assignments, `delete`, `new`, `await`, generators                       |
| Unary, binary, logical and conditional operators with JavaScript coercion rules; `in` on a folded object or array                                             | Mutable `let`/`var` after reassignment                                          |
| `const` bindings; imports through the cross-file resolver; TypeScript wrappers (`as`, `satisfies`, `!`)                                                       | Globals other than `undefined`, `NaN`, `Infinity`, `Object`, `String`, `Number` |
| Member access on folded objects and arrays; optional chaining                                                                                                 | Dynamic `import()`                                                              |
| TypeScript `enum` members with literal initializers                                                                                                           | Anything exceeding the evaluation depth limit (64) or descriptor size limit     |
| Kirana values: tokens, handles, relations, conditions, keyframes, recipes                                                                                     |                                                                                 |
| **Pure-function descriptors:** arrow or function declarations with simple parameters and an expression or single `return` body, applied with folded arguments |                                                                                 |

Operators convert their operands as ECMAScript does. A string becomes a number by `StringToNumber`:
trimmed of JavaScript's white space and line terminators (a byte order mark is one, U+0085 is not),
empty as 0, `Infinity` only when spelled so, and the hexadecimal, octal and binary forms read by
their prefix, with no sign or separator; anything else is `NaN`. Two strings compare by their UTF-16
code units, and a key names an array's element only when it is the index's own text (`"01"` names
none).

A parameter may have a default, evaluated in the function's scope (earlier parameters included) when
its argument is absent or `undefined`. A key an object lacks reads as `undefined`, whatever
the object holds (a read written as a style entry's own value is reported, as `missing-key` below);
`unknown-token` is reported only for a token group, an object whose every token
sits under its own name (`space[7]` on `space`), at the expression or, inside a descriptor, at the
call. A token in `===`, `==`, `!=`, `!==` and `typeof` is the string the compiled code holds
in its place, its CSS text: a variable token never equals a keyword such as `"none"`. A token is a key
the same way, written or read: `shared[ctx.highlight]` and `ctx.highlight in shared` find what
`{ [ctx.highlight]: "green" }` wrote, as spreading it does, in a descriptor too. A condition or a
`select` target written as a key is found by the same condition or target; read by one the object
lacks, it is a runtime value.

A number becomes text by ECMAScript's `Number::toString`: the fewest digits that read back as it,
with an exponent when its magnitude is 1e21 or more or under 1e-6 (`1e+21`, `1.5e-7`), and `-0` as
`0`. A template literal, `+` with a string, a key written or read and a descriptor's body convert so,
as the same code does at run time, and a number that reaches CSS through that text keeps its
exponent: `` `${1e21}px` `` is `1e+21px`, which a length takes, while `` zIndex: `${1e21}` `` is
`invalid-value`, since `<integer>` takes no exponent. A number written as a value of its own (a
style's, a token's, a theme's, the last of `fallback()`, a `@counter-style` descriptor's) is CSS,
written in full ([08](./08-conditions-and-cascade.md#value-normalization)): `zIndex: 1e21` is
`1000000000000000000000`.

Inside a descriptor, the global `Object`'s `entries`, `keys`, `values` and `fromEntries` run on folded
values, and `array.map(callback)` runs a callback written in place as an arrow or function expression
with an expression or single `return` body, whose parameters are the item (a name, or an array pattern
of names) and the index; the callback reads the enclosing function's parameters too. A key reads back
as it was written, so a condition key stays a condition. Anything else in their place (a
callback passed by name, a default, a third parameter, a value that is not an object or an array)
leaves the call a runtime value. Outside a descriptor these globals are not folded: `Object.fromEntries()`
there still builds a plain object at runtime, which `not-evaluable` reports.

A function written in a descriptor's body, an arrow or a function expression, is a descriptor too. It
reads the parameters of the functions it is written in, with the values the call that made it held, so
it folds handed to another function (`value((v) => pick(key, v))`), returned (`(unit) => (n) => …`) or
called in place, in any module its value travels to. A parameter's default reads the parameters
before it; one that reads a later one, or a function written there that does, is not folded, since
JavaScript sets it only afterwards. An `async` function and a generator are never descriptors. What
the calls in flight nest is bounded (256 expressions, their bodies counted): past it, as in a function
handed itself (`g => g(g)`), the call is a runtime value.

A call of the global `String`, in a descriptor or not, folds to what a template literal makes of its
first argument, by the one conversion both use: `String(ROW)` is `` `${ROW}` ``, and `String()` is
the empty string. JavaScript ignores the arguments after the first; the call folds once each of them
folds too and only builds its value, so dropping the call drops nothing it does. A `String` the
module declares, takes as a parameter or imports is the author's own function. An argument that is
spread, that does not fold, or that the conversion does not take (a handle, an array, an object),
`new String(…)`, and the members of `String` leave the call a runtime value.

A call of the global `Number` folds by the same rules to what the unary `+` makes of its first
argument, by the one conversion both use: `Number("1.8")` is `+"1.8"`, and `Number()` is `0`. What the
operator does not take (a token, a handle, an array, an object) leaves the call a runtime value, and a
text that is no number gives `NaN`, reported as `invalid-value` by a property that takes none.

A function whose every `return` is an object literal builds a plain object whatever it is given. When
the evaluator cannot fold a call of it, the call is not taken for a handle: `not-evaluable` reports it
where a handle is expected (D-095), saying where folding stopped: a body of more than one
`return`, a parameter that is a pattern or a rest, a default, an argument known only at runtime or
with no parameter, or the first property whose value does not fold, with the member it could not read
(`.split` on a string: string and array methods other than `.map()` are not run).

A ternary whose test does not fold but whose branches do yields a finite-dynamic value
([09](./09-dynamic-styles.md#classification)). A position that requires a static value (token definitions,
relation names) and receives a non-foldable expression produces `not-evaluable`.

A binding whose value is not static as a whole (an object or array with one member known only at
runtime, or a namespace import of a module that exports one) is read member by member. A member read
whose own value is static is that value, whatever the members beside it hold: a static or computed
key that folds, through nested objects and arrays, an optional chain, a destructuring pattern, an
import of the binding (`export const` or `export default`), and inside a pure-function descriptor when
no parameter decides the read. An element that names such a member compiles to its class and records
its site. The binding is held to the test a static one is, `const` or a `let` or `var` never assigned
again: a reassigned binding, or what a call returns, is read at runtime whole. A read that reaches a
member known only at runtime, a key that does not fold, or the binding itself is the runtime value of
the expression as written, and reports what the binding depends on (`unresolved-import`,
`import-cycle`) as a read of the binding does; a static member depends on nothing and reports
nothing. A spread of such an object (`{ ...styles, more }`) makes the new object a runtime value: a
member known only at runtime is written where its object is declared, and no expression at the
spread stands for it. A write through a member (`styles.text = …`, `Object.assign(styles, …)`) is
not seen, for this object as for a static one: an object of styles is never written to after it is
declared.

A string that holds a lone surrogate (`"\uD800"`, which the parser keeps as written) is not folded: no
CSS value, key, class or module specifier can carry one. As a value it produces `not-evaluable`; an
import or re-export from such a specifier is a runtime value; an `enum` member named by one is left
out, its numbering kept.

## Cross-file resolution

**KRN-CMP-004** — Imports MUST be resolved with `oxc_resolver` (relative paths, extension probing,
`tsconfig` paths, `package.json` `exports` and conditions) and followed through named, namespace,
default and re-export forms and barrels (D-006). A tsconfig that cannot be loaded (what it `extends`
cannot be found, it is not JSON, it extends or references itself) MUST NOT fail the imports of the
files it governs: they resolve without it, and an import that still fails MUST say why the tsconfig
was not read, naming it. Each resolved module keeps an export entry cache:

```text
module path → (content hash,
               export name → folded value | pure-function descriptor | Kirana value,
               provenance: [(dependency path, content hash seen)])
```

Installed packages (resolved paths inside `node_modules`) are evaluated the same way only when they are
Kirana packages — named `@kirana-style/*` or declaring `@kirana-style/core` in `dependencies` or `peerDependencies` — so a
preset or design system from npm folds exactly as its workspace copy does, while icon sets and utility
libraries are never parsed. Any other installed module is a runtime value. Under Yarn's Plug'n'Play,
which writes no `node_modules`, the resolver looks each bare import up in the `.pnp.cjs` nearest at or
above the project root, as Yarn's runtime does, and the engine reads the module from the zip archive (or
the `__virtual__` path standing for one) it resolves into; such paths still hold the package as
`node_modules/<name>/`. Without a `.pnp.cjs` the lookup is off. An import that does not resolve
at all makes every value depending on it a runtime value and produces the `unresolved-import` warning, once
per import per module, where a style first reads it: that is almost always missing dependencies or an
alias the engine's resolver does not know. A value no style reads (a prop, a callee, a component's name,
a Vite virtual module's string) is a runtime value anyway and is not reported, nor is an import cycle
behind it.

A namespace import (`import * as ns`) and a named import resolve a name alike, as ECMAScript links
modules: the module's own export wins; otherwise the name comes through its `export *` re-exports,
followed through chains and ending at a cycle, and `default` never does. A name two stars bring with
different values is ambiguous: the namespace leaves it out and a named import of it is `undefined`.
Where a style reads one, the compiler reports `ambiguous-export` (a warning) at the named import, or at
each read of the namespace's member, naming the two modules that export it; the help re-exports the
one meant by name, which wins over every star. A name no style reads, or one imported as a type, is
not reported.
Two stars reaching one module, or a name re-exported by name and through a star, bring one value and
are not ambiguous; two modules declaring equal values under one name, which TypeScript rejects, count
as one too, since the engine compares values rather than bindings. `export * as ns from` is one own
export holding that module's namespace. A star whose module is not evaluated (an installed package
that is not a Kirana package, an unresolved specifier, one closing a cycle) adds no name to a
namespace; a named import of a name no evaluated module has takes that star's runtime value, and its
diagnostic. Reading a name through a star makes every module the stars reach a dependency of the
importer, so an edit there compiles it again.

A style entry whose value is written as a member read (`shared.missing`, `shared["missing"]`,
`shared[key]`, through parentheses and TypeScript's wrappers) of a whole object that lacks the key,
other than a token group, is `undefined`, and the style skips it: the compiler reports `missing-key` (a
warning) at the read, naming the key and the entry, with the nearest key as help. It is reported for
the entries of a `css()` or `recipe()` style object and of a property's conditional value, wherever
the module wrote the object (through a binding or a spread too, once however many styles use it).
The miss is noted where the read is evaluated and kept on the entry's key, found again by the
address of its string as the key's span is, so a key shared through a binding or a token
(`[hover]`, `[ctx.highlight]`) carries none and is not reported. A read used any other way is a
lookup and stays quiet: behind `??`, a conditional, a call, a template or an optional chain, in a
helper by its parameter, or in an object no style reads. An object written in another module is
reported there, by a style of that module that uses it; a name two stars make ambiguous is
`ambiguous-export` only. A miss that is meant is written `shared.missing ?? undefined`.
The same read is reported, by the same rule, when it finds no item past an array's end (`space[7]`
on six; a word read on an array is not), no member of a relation or no mode of `mode`, with the
nearest member or mode as help; and where an entry is read outside a style object, each message
saying what becomes of the entry: a `keyframes()` frame skips the declaration as a style does (an
`undefined` declaration is never written into a frame, reported or not), a recipe's `base`, slot or
variant option adds no style, a `defaultVariants` selection leaves the variant without a default,
and a `compoundVariants` selection is left out, so the compound applies whatever that variant is. An
`undefined` entry that `"*"`, `positionTry()`, `viewTransition()` or `counterStyle()` refuses is
already an error there, and is not reported twice.

An entry is reused only when its content hash and every provenance hash still match. Descriptors are
lowered while the module's AST is alive and stored as owned data, so cached modules do not pin arenas.
Type-only imports and re-exports (`import type`, `import { type … }`, `export type { … } from`,
`export type * from`, `export type * as ns from`) name no value and are never followed. A value import
that closes a cycle (the module it names is still being evaluated, further up) reads as a runtime
value: `import-cycle` (a warning) where a style reads it, naming the chain. A module's exports
computed while a cycle cut one of its imports short through a module further up are not cached: they
depend on where the evaluation started, and a cached copy would give another importer, or another
thread, a different answer.

## Style IR

```rust
/// One module's styling facts.
pub struct ModuleStyles {
    pub module: ModuleId,
    pub definitions: Vec<Definition>,      // tokens, themes, relations, keyframes, recipes, handles
    pub sites: Vec<Site>,                  // sx attributes, css()/cx()/recipe calls to rewrite
    pub exports: Vec<(ExportName, ValueRef)>,
    pub diagnostics: Vec<Diagnostic>,
}

/// An atom is the unit of CSS output and of runtime merging.
pub struct Atom {
    pub target: Target,                    // Element | PseudoElement(PseudoId) | Contextual(Selector)
    pub property: PropertyId,              // always a longhand (08), or a flagged unsplittable shorthand
    pub value: AtomValue,                  // Normalized CSS | TokenRef | BridgeVar | KeyframesRef
    pub conditions: ConditionSet,          // sorted, deduplicated SmallVec<Condition>
    pub origin: Origin,                    // Own | Contextual
}

pub enum Condition {
    PseudoClass(PseudoId, Option<Box<str>>),
    Attribute(Box<str>),
    Media(MediaQuery),
    Container(Option<Box<str>>, ContainerQuery),
    Supports(Box<str>),
    Relation { relation: RelationId, kind: RelationKind, state: Option<Box<[Condition]>> },
}
```

Conflict key of an atom = `(target, property, conditions)`; value identity = `value`. Both feed the
names below. Recipes are stored as per-option handles plus compound entries, so static calls resolve to
atom sets and runtime calls merge the chosen parts (D-043, [09](./09-dynamic-styles.md#private-runtime)).

## Atom registry

`kirana_project` keeps one registry for the whole project:

- a map from atom to reference count and name;
- per module, the set of atoms it contributes.

Replacing a module's styles decrements its old atoms and increments its new ones; atoms reaching zero
leave the stylesheet. Reads (emit, hover, analyze) borrow the registry without copying. A compile that
leaves a module's record, the token groups it reads and what it declares as they were (one compiled
again unchanged, or one with no styles and no definitions compiled for the first time) keeps the
stylesheet, the project's diagnostics and the dense codes computed before it.

## Hashing and names

**KRN-CMP-006** — Names MUST be deterministic, path-independent and fixed-width (D-037). With the default
prefix `k`, development and production use the same names:

| Output             | Name                                                                                                    | Example                   |
| ------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------- |
| Atom class         | `k` + property code + `-` target (3, if not the element) + `-` conditions (4, if any) + `_` + value (4) | `k50-KFHz_D9ur`           |
| Entry tombstone    | the atom class without its value: removes one entry in a runtime merge                                  | `k50-KFHz_`               |
| Property tombstone | `k` + property code + target + `*_`: removes every entry of the property                                | `k50*_`                   |
| Unfold             | `k` + shorthand code + `/` + kept longhand codes joined by `.` + target + `-` conditions or `*` + `_`   | `k0/1.2.3*_`              |
| Bridged variable   | `--k` + conflict-key segment                                                                            | `--k50-KFHz`              |
| Variable token     | `--kv` + hash (4) of package, namespace and key; in a dense build a code (1–2)                          | `--kvD9ur`, dense `--kv0` |
| Relation marker    | `kr` + hash (4) of package and relation name; in a dense build a code (1–2)                             | `krNMqW`, dense `kr0`     |
| Theme              | `kt` + hash (4) of package and overrides; in a dense build a code (1–2)                                 | `ktqFjY`, dense `kt0`     |
| Keyframes          | `kf` + hash (4) of package and frames; in a dense build a code (1–2)                                    | `kfA2b9`, dense `kf0`     |
| Mode marker        | `km-` + mode                                                                                            | `km-dark`                 |

- The property code is the base-62 index of the property in the table generated from `mdn-data`,
  which the properties a browser has released before it end (D-137), so they move no other code. The
  31 box families come first — each shorthand followed by its longhands, four-longhand families in
  blocks of five, then two-longhand families in blocks of three — so a family atom's code locates its
  longhands (D-045) and the most used properties take one character (`padding` is `0`). Every other
  property follows in name order. A custom property's code is a 5-character hash.
- Other segments are base-62 text of XXH3-64 hashes over normalized parts: the target text, the condition
  set's canonical text, and the value (with the longhand count when a shorthand set more than one, so
  atoms that rank differently never share a name). Inputs include the owning package name for
  definitions, never a file path.
- A definition's own part (a theme's overrides, a keyframes rule's frames, each its selector then its
  declarations in braces, a position-try fallback's declarations, a counter style's descriptors, a view
  transition's parts) is text the compiler writes itself (`kirana_ir::canonical`): a list as `[a, b]`, a
  pair as `(a, b)`, a variant by its name (`Plain("navy")`), and a string in double quotes with `\"`,
  `\\`, `\n`, `\r`, `\t` and `\0` escaped, every other control character as `\u{…}` and every other
  character as itself. Nothing in it comes from the Rust toolchain's formatting, so a compiler built with
  another Rust release gives every definition the same name. The registry compares two definitions of one
  name by the same text, and a namespace object lists its members in the order of their names written this
  way.
- Widths never change. The registry checks every class and conflict-key segment after each update; two
  different atoms with one name is the `class-name-collision` error: the build is not trusted and the
  case is reported upstream. Lengthening on collision would make a name depend on which modules compiled
  first. The project check reads the modules in path order, comparing each path's bytes with the
  separator as `\0` (the order of its components, without walking them), and checks a definition met
  again as the same shared value only until its name is found to be its own: one whose name another
  definition holds is reported each time it is met.
- Tombstones and unfold tokens travel inside class strings so a later runtime merge can apply removals
  and shorthand atoms exactly; the host element's `class` attribute never receives them. A Vue, Svelte or
  Astro template's `sx` on a component keeps them in the class it passes, which the component's own
  merge of its caller's `sx` applies; a component that lets Vue fall the class through renders
  them on its root, where no rule matches them.
- Readable names come from `kirana-style trace` and the language server, not from a second naming scheme.
- **Dense names (D-084).** A production build (`names: "dense"`, the default) renames the condition and value
  segments of every name the compiler wrote, and of the stylesheet. They become codes of 1–2
  characters, assigned from the whole build in order of use (ties in the order the stylesheet writes
  them) and kept for the session: condition codes from one space, value codes from one space per
  property family (the properties an unfold can carry a value segment between, D-045), so most
  value codes in an application are one character. The target stays, and so does the property
  code of a known property, so merging is unchanged; a custom property's five-character code
  becomes a code of three characters from a space of its own, so the runtime's box-family test,
  which reads a code of one or two, never meets it, unless it starts with a definition's kind
  letter (`v`, `p`, `f`, `c`, `r`, `t`): written bare, it would read as that definition, so it keeps
  its hash. Transforms write a `^~` mark before each name, so
  only those are renamed; renaming runs in the host's `renderChunk`. A build that writes source maps
  renames from the engine's edits, so the map follows them; one that writes none has the engine
  rename the chunk in one pass.
  - **Definitions.** Variable tokens, position-try fallbacks, keyframes, counter styles, relation
    markers and theme classes get codes too (`--kv0`, `kf0`, `kr0`, one numbering per kind), before
    any chunk is renamed: those the
    stylesheet names and those the modules' code names, marked as class names are, the most used
    first (ties in the order the stylesheet writes them, then the modules' by path). A chunk renames
    every definition that has a code wherever it names it, and so does the finished stylesheet,
    which gives codes to any definition only it holds unless the bundle names it. Another file
    of the bundle that names a coded definition in full is renamed with it: one named by its
    content takes a name of its new content if it is a stylesheet, as Kirana's does, and fails the
    build if not; one whose plugin chose its name keeps it. A token declared `runtime: true`,
    which code the compiler never sees reads, keeps its name, and so does a definition once a chunk
    or a finished stylesheet has written it in full, so nothing written earlier needs renaming.
    A relation's object names its anchor marked, as a class string does. View transitions keep
    their names.

## Source rewrite

**KRN-CMP-007** — For a style-bearing module the engine MUST return rewritten code with a source map; for
every other module it MUST return "unchanged" so the host keeps the original bytes and map. The rewrite:

1. replaces static `css()`, `cx()`, recipe and `sx` sites with class strings, class expressions, and
   bridged `style` objects ([09](./09-dynamic-styles.md));
2. replaces definitions (`defineTokens`, `relation`, `keyframes`, `recipe`) with the minimal runtime
   values their remaining consumers need (class strings, variable references, recipe tables). Every
   runtime call it writes is marked `/* @__PURE__ */`, so a bundler drops a table or a runtime instance
   whose consumers all resolved at build time. A value written as an object literal (a static
   `props()` call, fixed tokens, a relation, `mode`) is in parentheses, so it stays an expression where
   `{` would open a block, after `=>` or at the start of a statement; at the start of a statement in a
   list it also opens with `;`, so the parenthesis does not call the statement before;
3. removes Kirana authoring imports whose uses were all erased, and adds `@kirana-style/core/internal`
   imports only for runtime functions the module still uses: for the default prefix, the instance of the
   class attribute every module shares (`kClassName` or `kClass`), for another a `runtime(prefix,
   attribute)` call of its own, and `recipe` only when it resolves a recipe at runtime (D-083). It also removes an import every read of
   whose bindings it folded away, when the module it names can go unloaded (D-118): loading it and
   what it loads does nothing but declare values (a call or `new` its author marked
   `/* @__PURE__ */` among them, when its callee and arguments do not act), and compiling each adds
   nothing to the build (no
   diagnostic, rule, relation, anchor or class), so the build is the same whether the bundler would
   have loaded that module or not. Such an import of a module that declares a token `runtime: true`,
   or loads one that does, keeps only its loading (`import "./tokens"`): the build writes that token
   only from a compiled module, and TypeScript without `verbatimModuleSyntax` drops an import none
   of whose bindings is read. An import with no binding (`import "./reset.css"`), a type-only
   one, one with a binding read in the output (types included), one with no binding read at all, and
   every import of a component's script block stay as written. Before that, it removes a top-level
   `const` declaration that is not exported, holds nothing it wrote that adds to the build (a class,
   a recipe, a runtime call, or a definition its code names, such as a variable token or keyframes;
   a `select` target, a condition, a relation or fixed tokens written as a literal add nothing), and
   whose every binding is read only inside code it folded away or inside another declaration it
   removes, when each initializer only builds its value: the syntax a module that can go unloaded
   may declare, a call of a project function it applied at build time, or a call of the global
   `String` or `Number`, which act no more than a template literal or the unary `+` (D-118). A read of such a
   declaration no longer keeps an import; a component's script block keeps every declaration;
4. applies all edits in one pass with span-based string editing (`string_wizard`, from the Rolldown
   ecosystem) and emits a source map (`oxc_sourcemap`) whose `sources` entry is the module id the host
   passed in, so bundlers and coverage tools resolve it to the same file;
5. reports `sx-on-external-component` for `sx` on a component imported from an installed package the
   application does not compile (one not listed in `libraries`), which does not know the prop (D-041),
   and for `sx` on a project component that spreads its rest props, `sx` included, onto such a component
   or a host element. The imported module's analysis is part of its cached exports
   (`Exports::sx_forwarding`), so the check costs one lookup per call site.

## CSS emission

The CSS writer (D-036, D-044):

1. collects live atoms from the registry and splits contextual from own atoms
   ([08](./08-conditions-and-cascade.md#the-precedence-ladder));
2. writes the layer order statement, the token and theme layers, the contextual layer, then the single
   `kirana.atoms` layer with atoms sorted by the ladder and its deterministic tie-break;
3. wraps condition selectors in `:where()` and at-rules around rules, so every atom selector has
   specificity (0,1,0) and source order is ladder order;
4. prints minified CSS itself in production ([13](./13-output-and-performance.md)); development output is
   indented with the same order;
5. passes the stylesheet through Lightning CSS only when configured targets are below the default floor,
   for lowering. Lightning CSS's minifier is not used: it resolves `color-mix()` and rewrites colours even
   at the floor targets.

## Incremental graphs

**KRN-CMP-008** — The project MUST maintain these graphs so that work after an edit is proportional to the
edit:

| Graph          | Nodes                             | Invalidates                                          |
| -------------- | --------------------------------- | ---------------------------------------------------- |
| Module graph   | modules, content hashes           | re-extraction of the edited module                   |
| Export graph   | exported values with fingerprints | importers only when an export's fingerprint changed  |
| Token graph    | tokens, aliases, themes           | atoms whose values reference a changed token         |
| Atom registry  | atoms and per-module sets         | stylesheet regions whose atoms were added or removed |
| Relation index | anchors and reads                 | relation validation for the affected relations       |

```mermaid
sequenceDiagram
    participant H as Host
    participant P as kirana_project
    participant C as Cache
    H->>P: update(module, source)
    P->>C: lookup(content hash, provenance)
    alt cached and valid
        C-->>P: ModuleStyles
    else changed
        P->>P: prefilter → parse → evaluate → IR
    end
    P->>P: diff atom set, update refcounts
    P->>P: export fingerprints changed? → mark importers
    P-->>H: transformed code + map, affected modules, CSS changed?
```

The host re-requests affected modules through its normal transform path; the engine never calls back into
host code.

A change to a file the session has not read (a file created since, a `tsconfig.json`) or to one that is
gone can change what an import resolves to, which the resolver caches. The engine then resolves every
import again, and the modules whose last compile had an import that did not resolve are affected, at
each such change until they compile again: an import written before its file exists resolves once it
does. A component's script block (`Card.vue.setup.ts`) is never on disk and counts as there while its
component is, so saving a component is a change to a known file, as saving a module is; and an import
from a module the bundler provides (`externals`) never resolves from disk, so it is not an import that
did not resolve.

The affected modules are every module whose output read the file, transitively: a transform's
provenance and the importer edges come from one list of reads, and a compile that keeps no transform
(the prefilter's, a parse error's) takes the module's previous transform back, so no module is
answered from reads the graph no longer records. An invalidation also says whether it kept every
other module's transform (no file appeared or disappeared, no manifest changed) and how the hash
epoch moved, for a host that keeps answers of its own (below).

## Parallelism and cache

**KRN-CMP-009** — Prefiltering, parsing, evaluation and IR construction for independent modules MUST run
in parallel (candidate: `rayon`); registry updates apply in a single ordered step so results do not depend
on thread scheduling.

**In a bundler host.** A bundler calls `transform` once per module. Vite runs those hooks
concurrently, and a synchronous call compiled them one after another on its thread. The Vite and
Rolldown hosts' builds call `transformAsync`, which compiles on the Node.js worker pool instead,
while the dev server keeps one transform at a time. The Driver hands the engine the modules asked
for in one turn of the event loop together, in batches of 256 (`transformManyAsync`): Rolldown hands
over about a thousand a turn, each call into the engine wakes a worker and switches context, and the
engine compiles a batch on its own threads while the Driver hands on the one before. The esbuild,
Bun, webpack, Next.js and Parcel hosts do too, and the PostCSS host and webpack's modules restored
from a persistent cache compile every file they need at once; a 1,000-module esbuild build took 294
ms one module at a time and 147 ms so. Bun's dev server queues its writes of the live stylesheet, so
the newest is written last. Hosts whose API is synchronous keep `transform`: Node's `load` hook
(Remix), Jest's `process` and ESLint's rules. The registry is shared and the stylesheet is written
in path order, so the output is byte-identical either way. The WASI engine compiles on the calling
thread.

**KRN-CMP-010** — A persistent cache (default `node_modules/.cache/kirana`) MUST store per-module
extraction results keyed by compiler version, configuration hash, module content hash and provenance
hashes, in a compact binary encoding. Deleting the cache MUST only cost time, never change output.

**Deferred (D-049).** Every key a cache on disk has to get right is a way to serve stale CSS. The
measurement it was first deferred on (0.05 s of a 16.2 s build, 2026-09-22) no longer describes the
engine at scale (D-085); the work it would save within one session is reused in memory instead
(below). The in-memory incremental graph, which is what the dev server uses, is unaffected.

**Within one session (D-085).** A bundler session reuses a module's transform when its source and
every file its evaluation read are unchanged, so the SSR build does not compile again what the client
build compiled, and a dev server or a watch build answers a module it is sent again unchanged from
memory. A module whose last compile missed an import is compiled each time, as the file it
names may be created later. It is in memory, for the session only, and off in the language server.
The engine says of each transform whether it was the reused one, whether it would be reused, and the
hash epoch it began and ended at. The epoch moves whenever a file the session knew changes; while it
holds, a reusable transform stays the engine's answer until an invalidation or a removal of a file it
read. The Node.js `Driver` answers a module sent again with the same source from its own copy of a
reusable transform that began and ended at the latest epoch it has seen, so a build's second
environment is answered without crossing into the engine: asking copies the module across Node-API
and back for an answer the Driver already holds. A later epoch drops every copy, as do a removal, a
dense mark and a call that compiles outside a transform (a check, a trace, an export, the class map);
two transforms of one module at once keep neither, and one an invalidation overtook is not kept. A
file the session had read, saved again with no file created or deleted, drops the copies of that
file and of the modules it affects alone. A component's script blocks compile without source maps,
which the component's own map does not read, and the component's map is built only for a host that
writes one.

**A style written out in full.** A `css()` or `recipe()` call whose arguments are
only strings, numbers, `null` and objects of them, under plain keys or computed keys written the same
way, compiles once a session: a later call of the same source is answered by that source and the names
it is compiled with, in any module. The arguments may read bindings, and members of them with keys
written out (`color.red[500]`, `space[4]`, `[dark]`): the cache keeps the values those bindings held
and answers only while they hold the same ones, compared by identity for a module's export or its
namespace object (`import * as ns`, built once; each is one value for as long as that module's exports,
and those of every module its `export *` re-exports reach, stay cached) and by contents otherwise.
Each binding is read either way, so a module answered from the cache still depends on the module it imports from. What a style
compiles to holds no source position, so it is the same in any module that reads the same values; the
cache starts over past 16,384 styles, since an editor compiles every keystroke of one it types. A call
that reports a diagnostic, reads a binding not static as a whole, or names a token or rule by its
emitted name, in its source or in a value it reads (a variable token's `var(--kv…)`), compiles where
it is written, so its diagnostics keep their place and it reads what the definition declares now.

**A long session.** The language server, a dev server and a watch build keep one session for hours,
so what it remembers MUST stay bounded by the project, not by its edits: a definition name (a token
variable, keyframes, a position-try fallback, a view transition, a counter style) that no module
defines any more leaves the registry when the module defining it compiles again or is removed (a
content-hashed name changes with every edit); an import a module no longer makes stops recompiling
it; and the caches keyed by text, styles written out in full and write plans (4,096, which custom
properties typed one keystroke at a time would grow), start over past their bound.

## Configuration boundary

**KRN-CMP-013** — The engine MUST receive configuration as resolved, serializable data. Loading
`kirana.config.ts`, applying presets and resolving host options happen in the Driver
([11](./11-integrations.md#configuration)); the engine never evaluates configuration code.

## Bindings

- **Native:** `kirana_napi` exposes a long-lived `Compiler` session: `new Compiler(config)`,
  `transform(id, code, map?)` (code and map, or unchanged; diagnostics; dependencies; whether the stylesheet
  changed; `map` false leaves the source map out, for a host that writes none),
  `stylesheet(minify)`, `diagnostics()`, `invalidate(id)` (the affected importers), `remove(id)`, and `runCli(argv)`; `inspect(id,
  span)` arrives with the language server. Each transform crosses the boundary once with compact results —
  never serialized ASTs. The native engine allocates with mimalloc, and `releaseMemory()` gives what it
  freed back to the system; the Driver calls it once a session goes idle, and the language server
  after a pause (D-123).
- **KRN-CMP-012 — WASM:** the same crates MUST build for `wasm32-wasip1` (a fallback package for
  environments where native addons cannot load, such as WebContainers). In a browser (the
  playground) the same build runs with an in-memory filesystem, as `@kirana-style/compiler-browser`
  (D-113), with the language server on the same files (`project.language`) and a production
  build's dense names (`project.production()`); no
  `wasm32-unknown-unknown` build is needed.

## Diagnostics

**KRN-CMP-011** — Every diagnostic MUST have a stable code, a name, a severity, a primary span, an
explanation, and optional fixes, and MUST render identically in the CLI (human and JSON), the language
server (LSP `Diagnostic`), lint rules, and CI annotations. A diagnostic's code and name never change
meaning once released. The human rendering is Oxc's graphical report, the one Oxlint prints (D-116),
and the bundler adapters print the same text through the engine (`renderDiagnostics`). As data, a
diagnostic also carries the address of its row on the reference page (`href`) and, where its span is
exactly the entry it is about, what an editor draws over it (`tag`: `unnecessary` for an entry that
never applies, `deprecated` for a name CSS has replaced). The language server sends them as the
code's description and the diagnostic's tags; the engine's JSON holds the same two fields, so a host
that is no editor can link and draw as one does. The human rendering:

```text
  × KRN1403 relation-placement: reads field.within(…) but the anchor is on this element's sibling
    ╭─[src/components/field.tsx:42:18]
 41 │     <div sx={row}>
 42 │       <label sx={label}>
    ·                  ─────
 43 │         {children}
    ╰────
  help: move `field.anchor` to the element that wraps both, or use `field.after(…)`
```

A diagnostic names its file, and any other file its message names, relative to the project root:
`src/card.tsx` inside it, `../../packages/ui/src/card.tsx` outside it, as in another package of a
workspace. CI logs and bug reports carry these names, so they MUST NOT carry the folders above the
project; only a file no relative path reaches, on another Windows drive, keeps its absolute path. The
language server's locations stay absolute URIs, which editors open.

### Diagnostic catalogue

| Code    | Name                            | Severity | Owner doc |
| ------- | ------------------------------- | -------- | --------- |
| KRN1001 | `parse-error`                   | error    | 10        |
| KRN1101 | `not-evaluable`                 | error    | 10        |
| KRN1102 | `unsupported-syntax`            | error    | 10        |
| KRN1103 | `unresolved-import`             | warning  | 10        |
| KRN1104 | `import-cycle`                  | warning  | 10        |
| KRN1105 | `ambiguous-export`              | warning  | 10        |
| KRN1106 | `missing-key`                   | warning  | 10        |
| KRN1201 | `unknown-property`              | error    | 06        |
| KRN1202 | `invalid-value`                 | error    | 06        |
| KRN1203 | `unitless-length`               | error    | 06        |
| KRN1204 | `unsplittable-shorthand`        | warning  | 08        |
| KRN1205 | `mixed-logical-physical`        | warning  | 08        |
| KRN1206 | `invalid-fallback`              | error    | 06        |
| KRN1207 | `fallback-on-variable`          | warning  | 06        |
| KRN1208 | `invalid-position-try`          | error    | 06        |
| KRN1209 | `invalid-view-transition`       | error    | 06        |
| KRN1210 | `invalid-counter-style`         | error    | 06        |
| KRN1211 | `unknown-keyword`               | warning  | 08        |
| KRN1212 | `obsolete-property`             | warning  | 08        |
| KRN1301 | `unknown-condition`             | error    | 08        |
| KRN1302 | `ambiguous-precedence`          | warning  | 08        |
| KRN1303 | `unsupported-contextual-target` | error    | 06        |
| KRN1304 | `select-state-on-parent`        | info     | 06        |
| KRN1305 | `unreachable-entry`             | info     | 08        |
| KRN1306 | `unknown-media-feature`         | warning  | 08        |
| KRN1307 | `conditional-entry-kept`        | info     | 08        |
| KRN1401 | `relation-without-anchor`       | error    | 08        |
| KRN1402 | `relation-unused`               | warning  | 08        |
| KRN1403 | `relation-placement`            | error    | 08        |
| KRN1404 | `relation-name-collision`       | error    | 08        |
| KRN1405 | `relation-read-on-anchor`       | info     | 08        |
| KRN1501 | `unknown-token`                 | error    | 07        |
| KRN1502 | `token-namespace-collision`     | error    | 07        |
| KRN1503 | `dynamic-token`                 | error    | 09        |
| KRN1504 | `unsupported-dtcg-type`         | error    | 07        |
| KRN1505 | `token-not-variable`            | error    | 07        |
| KRN1506 | `token-namespace-shared`        | info     | 07        |
| KRN1601 | `dynamic-bridged`               | info     | 09        |
| KRN1602 | `branch-budget-exceeded`        | error    | 09        |
| KRN1603 | `dynamic-key`                   | error    | 09        |
| KRN1604 | `dynamic-spread`                | error    | 09        |
| KRN1605 | `dynamic-variant`               | info     | 09        |
| KRN1701 | `unused-sx`                     | warning  | 06        |
| KRN1702 | `utility-surface-disabled`      | error    | 06        |
| KRN1703 | `sx-on-external-component`      | warning  | 06        |
| KRN1704 | `unknown-utility`               | error    | 06        |
| KRN1705 | `unknown-utility-variant`       | error    | 06        |
| KRN1706 | `utility-not-static`            | error    | 06        |
| KRN1707 | `utility-unsupported`           | error    | 06        |
| KRN1801 | `unknown-variant`               | error    | 06        |
| KRN1802 | `unknown-slot`                  | error    | 06        |
| KRN1901 | `invalid-config`                | error    | 11        |
| KRN1902 | `target-lowering`               | info     | 13        |
| KRN1903 | `class-name-collision`          | error    | 10        |
| KRN1904 | `classes-not-static`            | error    | 11        |
| KRN1905 | `unknown-class-name`            | error    | 12        |

A part's codes run without gaps until 1.0: a diagnostic taken out of the catalogue before then gives
its code to the next one (D-132). From 1.0 a code is never given to another diagnostic.

**KRN-CMP-014** — A diagnostic whose fix is a name the compiler knows at that point MUST give it in its
help, worded `did you mean `<name>`?`, when one is near enough to be meant: at most one edit away for a
name of three to five characters, two from six on, and none for a shorter one (an edit inserts,
removes or replaces a character, or swaps two neighbours). The names are the CSS properties for
`unknown-property` (written as the property was, camel or kebab case; with those the configuration
lists in `extraProperties`, D-135), the pseudo-classes,
pseudo-elements and condition at-rules for `unknown-condition` (with the colon a pseudo-class was
written without, and the selector without nested CSS's `&`), the token group's tokens for
`unknown-token`, the recipe's slots for `unknown-slot`, its variants and their options for
`unknown-variant`, a property's keywords for `invalid-value` and `unknown-keyword` (D-131), the colour
keywords for `unknown-keyword` on a word the data does not know, the media and container features, the
keywords of a discrete feature and a `@supports` condition's properties, keywords and functions for
`unknown-media-feature`, the property that replaces an obsolete one for
`obsolete-property`, and the catalogue's names for `invalid-config` on a `diagnostics` key. The language
server's quick fix for `unknown-property` writes the same name, from the same search
(`kirana_shared::nearest`). An `unknown-property` whose name is near no property and is one
`extraProperties` may list MUST say in its help that a property newer than the data is listed there,
with the name in kebab case as the list takes it (D-135). An `unknown-keyword` near no keyword says what
the property takes instead (D-139).
