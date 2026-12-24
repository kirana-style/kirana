# 09 — Dynamic Styles

**Owns:** how runtime-dependent values compile — the static / finite-dynamic / open-dynamic
classification, class-expression lowering and the branch budget, the CSS-variable bridge, the surface
rules for dynamic input, and the private runtime.
**Depends on:** [00-glossary](./00-glossary.md), [20-decisions](./20-decisions.md) (D-017, D-018, D-037,
D-043),
[06-authoring-api](./06-authoring-api.md), [08-conditions-and-cascade](./08-conditions-and-cascade.md).

## Classification

**KRN-DYN-001** — The restricted evaluator ([10](./10-compiler-architecture.md#restricted-evaluator))
MUST classify every style value, property key, spread and handle argument:

| Class              | Definition                                                 | Example                                                        |
| ------------------ | ---------------------------------------------------------- | -------------------------------------------------------------- |
| **Static**         | Fully resolved at build time.                              | `gap: space[2]`                                                |
| **Finite dynamic** | Chosen at runtime among alternatives that are each static. | `color: isError ? theme.danger : theme.fg`, `cond && styles.x` |
| **Open dynamic**   | Only known at runtime.                                     | `inlineSize: \`${value}%\``, `color: props.color`              |

```mermaid
flowchart TD
    V["Style value, key, spread or handle"] --> E{"Evaluator result"}
    E -->|"static"| S["Atom in stylesheet<br/>constant class string"]
    E -->|"finite dynamic"| F{"Branch budget ok?"}
    F -->|yes| FX["Atoms for every branch<br/>+ class expression"]
    F -->|no| ERR1["branch-budget-exceeded"]
    E -->|"open dynamic value"| B["CSS-variable bridge"]
    E -->|"open dynamic key or spread"| ERR2["dynamic-key / dynamic-spread"]
```

An open-dynamic handle argument is merged at runtime (`css(base, props.sx)`), so the evaluator cannot
reject what it cannot read. One that can only be a plain object, never a handle, is an error:
`not-evaluable` MUST be reported where a call to `Object.fromEntries`, `Object.assign`,
`Object.create`, `JSON.parse` or `structuredClone` (not shadowed by a binding of the module), or a
binding of one, reaches a `css()` or `cx()` argument or an `sx` value (D-095). So MUST a call the
evaluator cannot fold of a project function whose every `return` is an object literal, naming where
folding stopped. Read anywhere else (`tones.brand` in a value), such a call stays an
open-dynamic value.

**KRN-DYN-004** — Whatever the class, Kirana MUST NOT generate, inject or modify CSS rules at runtime
(D-017). Every rule that can apply exists in the build's stylesheet.

## Finite dynamic

**KRN-DYN-002** — Finite-dynamic values MUST compile to class expressions whose every branch is a
precomputed class string:

```tsx
// source
<p sx={css({ color: isError ? "red" : "black", fontWeight: 500 })} />
// output
<p {...__k.sx([isError ? "k50_9ur" : "k50_0yl", "k6y_7Fq"])} />
```

On a host element the runtime `sx` call also merges the element's `className`, `style` and spreads
(KRN-API-014), given as two more lists, each left out when it and the one after it are empty; a site
with nothing to merge at runtime compiles to a plain `className` string.

- Conditional **values** lower per property: independent conditionals concatenate linearly and never
  form a cross product.
- Conditional **objects or handles** (`cond ? a : b`, `cond && b`, `sx={[a, cond && b]}`) lower to one
  branch per alternative, merged with the runtime merger when branches conflict.
- The **branch budget** limits the alternatives one site may expand to; the default is 16 and the
  configuration key is `dynamic.branchBudget` ([11](./11-integrations.md#configuration)). Exceeding it
  is the `branch-budget-exceeded` error, which names the conditionals to split into separate handles.
  There is no runtime fallback, because there is no runtime style engine.

## Open dynamic: the CSS-variable bridge

**KRN-DYN-003** — An open-dynamic value MUST compile to a static atom that reads a custom property, plus
a runtime assignment of that property on the same element:

```tsx
// source
<div sx={css({ inlineSize: { base: `${value}%`, [md]: `${wide}%` } })} />
```

```css
/* stylesheet (one atom per longhand and condition set, shared by every site) */
@layer kirana.atoms {
  .k60_4ko {
    inline-size: var(--k60);
  }
  @media (width >= 48rem) {
    .k60-0w85_zMA {
      inline-size: var(--k60-0w85);
    }
  }
}
```

```tsx
// output
<div
  {...__k.sx([
    __k.b("k60_4ko", "--k60", `${value}%`),
    __k.b("k60-0w85_zMA", "--k60-0w85", `${wide}%`),
  ])}
/>
// renders className="k60_4ko k60-0w85_zMA" style={{ "--k60": "40%", "--k60-0w85": "80%" }}
```

Rules:

1. The variable name derives from the longhand and condition set only, so the bridge atom is shared by
   every site that bridges the same longhand under the same conditions.
2. The runtime always writes the variable on the element that carries the atom. A `null` or `undefined`
   value is written as `initial`, which makes the declaration invalid at computed-value time so the
   property falls back normally — an ancestor's value can never leak into a descendant.
3. Bridged assignments are merged with any existing `style` prop, Kirana's variables last
   (KRN-API-014).
4. Every bridged site produces the `dynamic-bridged` informational diagnostic, which the language server
   shows inline so authors see which values are runtime-bound ([12](./12-tooling-and-dx.md)).

## Surface rules

| Surface                                     | Finite dynamic                                           | Open dynamic                                                                                                            |
| ------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `css()` value at a call site                | Class expression                                         | Bridge                                                                                                                  |
| `css()` property key (`[key]: v`)           | Class expression when the key's alternatives are static  | `dynamic-key` error                                                                                                     |
| Spread into a style object (`...obj`)       | Resolved when the object is finite                       | `dynamic-spread` error                                                                                                  |
| `sx` / `cx()` / `props()` handle arguments  | Class expression, merged at runtime if branches conflict | Handles from props, and spreads of handle arrays (`...variants(options)`), merge at runtime (they are already compiled) |
| `recipe()` variant options                  | Class expression per option                              | Parts merged at runtime (`dynamic-variant` info)                                                                        |
| `defineTokens` / `defineTheme` values       | `dynamic-token` error: tokens are static by definition   | `dynamic-token` error                                                                                                   |
| `relation`, `select`, `keyframes` arguments | Resolved when finite                                     | `dynamic-key` error                                                                                                     |

**KRN-DYN-006** — Every error above MUST carry the source span, the reason, and at least one concrete fix
(for example "move `props.color` into a variant", "declare the property explicitly instead of spreading").
The span of a `dynamic-key` or `dynamic-spread` is the key or the spread itself. An object holding one,
bound to a name and then used as a style (`css(keyed)`, `sx={keyed}`, `{ ...keyed }`), is reported the
same way, at the key where it is written; imported from another module, it is reported where the style
uses it, naming that module. Such a binding is never merged at runtime as a handle, which would apply
nothing. When what a `dynamic-spread` spreads is a call of a project function that did not fold, or a
binding with a member that is one, its help says where folding stopped, as `not-evaluable` does: the
member, the function, the part of its body or of a function it is given or calls, and the module that
is in when it is another.

## Private runtime

**KRN-DYN-005** — The private runtime a merging module imports (the merge and the ready-made instances,
without `recipe`) MUST stay at or below **1.1 kB minified and gzipped** (D-083), and
MUST expose no public API (D-018). The compiler imports it from the subpath `@kirana-style/core/internal` as a
real package export, so every host resolves it without virtual modules. For the default prefix a module
imports the ready-made instance of its class attribute (`kClassName` or `kClass`), which every module of
the build shares with one cache; for another prefix it creates its own (`runtime("ds", "className")`).
An instance provides:

| Function | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cx`     | Merges handles with the semantics of [08](./08-conditions-and-cascade.md#merge-semantics). A handle is a class string, or `{ c, v }` when it carries bridged variables. Every Kirana class name carries its conflict key before the last underscore ([10](./10-compiler-architecture.md#hashing-and-names)), so merging is "last class per key wins" with no per-handle metadata shipped; a `…_` tombstone removes one key and a `…*_` tombstone every key of a property. A box-family atom also removes its longhands, whose codes follow its own, and a `{shorthand}/{codes}…_` token unfolds earlier shorthand atoms into the longhands they still own (D-045). Classes without the build's prefix (from other libraries or another Kirana build) pass through unchanged and in order. |
| `sx`     | The props of a host element or `props()` call: merges the element's own class names first, then the handles; strips tombstones, except where a component template's binding passes the class on to a component's own merge; merges `style` objects with bridged variables last.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `b`      | A bridged handle: an atom class plus its variable assignment, with `null` and `undefined` written as `initial`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `recipe` | A separate export, `recipe(instance, table)`, which only a module that resolves a recipe at runtime imports: resolves a recipe call with runtime options, the base, the chosen option of each variant group and the matching compound entries, merged per slot with the instance's `cx` (D-043, D-083).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

**INFERENCE:** encoding the conflict key in the class name keeps runtime merging as cheap as a string scan
and makes server and client output identical, which suits server components and streaming SSR
([11](./11-integrations.md#ssr-and-server-components)).
