# Dense names

## Summary

A production build through the Vite or Rolldown host gives the condition and value hashes in every
class name codes of one or two characters. The codes are assigned from the whole build:

- `k50-KFHz_D9ur` becomes `k50-b_a`;
- the property code and the target segment stay, so the runtime merges exactly as before and no
  table ships; a custom property's five-character code becomes three characters (below);
- only names the compiler wrote are renamed.

It is `names: "dense"`, the default of a production build since 2026-11-03 (D-084); `names: "hashed"`
keeps the structured names, and so does a project with a class map. The other hosts always write the
structured names.

## Context <!-- requirements and decisions implemented: KRN-CMP-006, D-037, D-084 -->

[class-names.md](class-names.md) measured the floor: sequential names would cut the three apps' CSS
by about a quarter in gzip. It ruled them out for two reasons:

- **at transform time**, a name that depends on what else compiled breaks incremental builds;
- **an opaque name** loses the conflict key the runtime reads.

Dense names avoid both:

- **renaming happens after the whole build is known**, when chunks render, so transforms and the dev
  server keep D-037's names;
- **only the two hash segments are replaced**, so the key keeps its structure.

## Design

- **`kirana_ir::dense`** holds the map and the tokenizer.
  - It recognises every form a name takes: atom, entry tombstone, property tombstone, unfold, and
    bridged variable.
  - Segments are read by length: 3 is a target, 4 a hash, and 1–2 an assigned code.
- **Condition codes** skip length 3, so the runtime can still tell a target from a condition.
  `scoped()` in `npm/core/src/internal.ts` now accepts a condition segment of any length but 3. The
  runtime is 1,087 of its 1,100 bytes.
- **Value codes are one space per property family, not one per key and not one for the build.** An
  unfold builds a longhand's name at runtime from the shorthand atom's value segment (D-045), so a
  code must mean the same value under the shorthand's key and under its longhands', and nowhere
  else. Per-key codes would let the same code mean two values under one longhand key; one space for
  the build (the first version, until 2026-11-04) gave most values in an application two-character
  codes where their property carried fewer than 62 values. The family is the connected component of
  "shorthand → the longhands it unfolds into" over the property table, the same table the unfolds
  come from (`kirana_cascade::value_family`, from `shorthand_table`): `padding` and its four sides are
  one family, every `border-*` property one, and a property no shorthand reaches (`color`, `display`,
  a custom property) is a family of its own. `dense::names` reports the property segment of each
  name so a rename knows the family; the runtime does not change.
- **Codes are assigned in order of use.** `Project::assign_dense` counts every op of every handle
  across modules, plus the unfold siblings the stylesheet adds. Ties go in hash order. A code, once
  given, never changes for the session; later segments are appended. This is why the client build
  and the SSR build, which share one Driver session in Vite, agree.
- **Capacity.** At 62 + 62² codes per kind, the map stops. A segment without a code keeps its hash,
  which is longer than any code, so a miss costs bytes, never a wrong merge.
- **Marks.** A dense build turns on `Project::mark_dense` at `buildStart`.
  - From then on the transform writes `^~` before every name it puts into code (`Names::written`).
  - `renderChunk` renames only marked names and removes every mark, with magic-string so source maps
    hold (`Driver.dense`).
  - Text that only looks like a name stays exactly as written: a documentation page quoting
    `k50-KFHz_D9ur`, or a user's string.
- **The stylesheet** is the compiler's alone and is renamed unmarked, when it is filled
  (`stylesheet(true, dense)`). Its rules keep their order: the ladder's last tie-break uses the hashed
  name, and renaming happens after the stylesheet is written.
- **Not with a class map.** The server-template helpers (D-069) carry their own copy of the merge
  rules and read hashed names, so a project with `classes` configured builds hashed names by
  default, and `names: "dense"` with it fails at `buildStart`.

## Definitions

Amended 2026-11-03, 2026-12-09 and 2026-12-11 (D-084).

- **Codes.** Variable tokens (`--kv`), position-try fallbacks (`--kp`), keyframes (`kf`), counter
  styles (`kc`), relation markers (`kr`) and theme classes (`kt`) get codes of 1–2 characters after
  the kind letter, one numbering per kind, in the same order of use as class names. Markers and
  theme classes joined on 2026-12-11: the elements' class strings already marked them, and a
  relation's object now marks its anchor too.
- **Given before any chunk is renamed**, with the class codes, to the definitions the stylesheet
  names and those the modules' code names: transforms mark a definition name they write into code
  (a token object's values, a keyframes name), as they mark class names. A chunk renames every
  definition that has a code wherever it names it, and the finished stylesheet does too.
- **Other files of the bundle.** One that names a coded definition in full is renamed with it: a
  stylesheet named by its content takes a name of its new content, as Kirana's does; any other file
  named by its content fails the build, which `runtime: true` on the token or `names: "hashed"`
  resolves; one whose plugin chose its name keeps it.
- **What keeps its name.** A token declared `runtime: true`, since code the compiler never sees
  reads it; a definition once a chunk or a finished stylesheet has written it in full, so nothing
  written earlier changes; view-transition classes.
- **Before 2026-12-09** a definition any chunk named kept its name, which on the docs site was nearly
  every token, since its theme object is read at runtime. Giving codes first took the docs site's
  stylesheet from 24,089 to 23,667 bytes in gzip (−1.8 %) and 19,441 to 18,987 in brotli (−2.3 %).

## Custom property codes

Amended 2026-12-11 (D-084). A custom property's code is five characters of hash, in every class,
tombstone and bridged variable of it. The dense build gives it a code of three characters, from a
space of its own, counted as the other segments are. Three, not one or two: the runtime decodes a
head of one or two characters as a known property's index to find a box family's longhands, so a
shorter code would make it delete longhands of whichever family that index named. A hash that starts
with a definition's kind letter keeps it, since its bare forms (`--kvAbCd`, `kfAbCd*_`) are spelt as
a definition's name and the two passes must never both rename one span.

## Rejected

- **Renaming every name-shaped string.** The first version did this. On this repository's docs site
  it renamed the playground's example output, `.ka_Elck` to `.ka_12`, and with it the documented
  naming scheme. Marks fixed it: 60 pages, identical text.
- **A map from whole names.** It needs every tombstone and unfold token ever written, which the
  registry does not keep. A segment map covers all of them by construction.
- **Frequency per output file.** The client and the server would disagree.

## Measured

**The lab's `apps/web` (Kirana 0.2.2 build, simulated with a script that renames its classes):**

- CSS: −19.5 % gzip, −20.3 % brotli;
- JS: −2.0 % gzip.

**This repository's docs site, built both ways with this code:**

| Asset                                          | Gzip    | Brotli  |
| ---------------------------------------------- | ------- | ------- |
| The Kirana stylesheet                          | −12.7 % | −12.9 % |
| All client CSS (with globals and highlighting) | −9.0 %  | −9.0 %  |
| All client JavaScript                          | −1.2 %  | −1.4 %  |

- **Build:** 3.72 s → 3.89 s, two builds each.
- **Correctness:** both builds served with `wrangler dev`, 41 routes in light and dark, every computed
  property of every element and its `::before` and `::after` (143,706 per run). There were
  73 differences, all from scripted animation. The hashed build compared with itself gave 71 and 74.
  The visible text of all 60 linked pages was identical.

## Tests

- `kirana_ir::dense` unit tests: every form, what is not a name, code order, marks, capacity, one
  space per family (`value_codes_are_one_space_per_family`).
- `kirana_cascade` `value_families_follow_the_unfold_table`: every shorthand the cascade can unfold
  shares its family with each of its longhands.
- **Merge vectors.** `fixtures/merge/dense-vectors.json` holds the 400 merge vectors renamed by the
  Rust map, and `npm/core/test/merge-vectors.test.ts` replays them through the runtime. With the old
  `scoped()`, 97 fail.
- `kirana_project/tests/project.rs`:
  - a dense build's modules and stylesheet agree;
  - an unmarked lookalike string is kept;
  - codes survive a later module.
- **`npm/rolldown/test/rolldown.test.ts`:**
  - no hash left anywhere;
  - the same rules in the same order;
  - every atom a chunk names has its rule;
  - a chunk with no names passes through;
  - a class map is refused.
- `npm/vite/test/vite.test.ts`: a client build and an SSR build with one plugin give identical names,
  all in the client's stylesheet.

## Related

[class-names.md](class-names.md), [runtime-merge.md](runtime-merge.md), [shorthand-atoms.md](shorthand-atoms.md).
