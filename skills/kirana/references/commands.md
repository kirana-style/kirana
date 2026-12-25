# The commands

Run the CLI through the project's package manager (`npx kirana-style …`, `bunx kirana-style …`); the
command is `kirana-style`, never a bare `kirana` (npm does not give out that name). Exit code 1 means
an error diagnostic, 2 a bad configuration or argument.

## The loop

0. **Setting a project up:** `npx kirana-style@latest init --dry-run` prints every change as a diff
   (the adapter, the config, the stylesheet import) without writing; run it without `--dry-run` once
   the user agrees, and `--install` only when they want the install run for them. Then
   `kirana-style doctor`.
1. **Learn the project first.** `kirana-style export` prints the design system as JSON: every token
   with its value and file, themes, recipes with their variants and options, relations, keyframes,
   `positionTry`, `viewTransition` and `counterStyle` names (`--definitions` adds what each exported
   style and recipe evaluates to, with each entry's keys and value as written). Use the tokens and
   recipes that exist instead of inventing values. `kirana-style doctor` says whether the engine,
   packages and wiring are right.
2. **Write the style** with the API in `references/patterns.md`. Look up a signature in
   `references/api.md`.
3. **Check it.** `kirana-style check src` prints every diagnostic as a severity mark (`×` error,
   `⚠` warning, `☞` info) and `KRN1234 name: message`, with the location and a `help:` line
   (infos in unedited components from a registry are one count unless `--all-infos`);
   `--format json` gives you
   `{ code, name, severity, file, line, column, endLine, endColumn, span, message, help, href }`
   to act on (`href` is the code's row in the reference), and `--max-warnings 0` fails on any
   warning. For a misspelt name, `help` is the fix: the nearest valid property, condition, token,
   recipe variant or keyword (``did you mean `color`?``); apply it and check again. Fix every error;
   `references/diagnostics.md` explains each code. In CI, `--format github` annotates each line of
   the pull request. Do not silence a warning by re-levelling it in config unless the user agrees.
   In a monorepo, run it from the root over every app's sources: each path reads its nearest
   `kirana.config.*`.
4. **Lint.** If the project has `@kirana-style/eslint-plugin` (ESLint or Oxlint) or
   `@kirana-style/biome-plugin` (Biome), run its linter; `references/lint.md` lists the rules.
5. **When it compiles but looks wrong:** `kirana-style trace src/card.tsx:12 padding` prints every
   candidate value for that property at that line, the winner, and the precedence step that decided
   it. Give it the line the style is on; the property may be `paddingTop` or `padding-top`. It
   answers from the compiled result, so trust it over reading the source. `--format json` answers
   several `file:line property` pairs in one run, each entry with its conditions by kind, its layer
   and the ladder step: read that rather than parsing the text. Then compare **computed styles** in
   the browser, not screenshots, in both colour schemes.
6. **After a refactor, or before adding a token:** `kirana-style analyze src` reports the stylesheet by
   layer, the most reused atoms, what each module costs, values bridged to runtime, and tokens
   nothing reads (`--json` for all of it). Delete the dead tokens; a bridged value that could be a
   finite set is a candidate for rule 7 (prefer a finite set).
7. **When it looks like a Kirana bug:** `kirana-style doctor --report` writes `kirana-report.md`, a redacted
   issue body (versions, environment, diagnostics by code, configuration; no source text, no paths
   or user names). Add `--trace file:line property` for the trace. Ask the user before filing it.

## What the compiler does not catch

`check` passing means every property, condition, token, state key and relation exists, every length
has its unit and every value fits its property's grammar. It does not mean the style is the one
meant. An unknown keyword is a warning only where the property takes a fixed list of keywords
(`display: "flx"`, `unknown-keyword`); in a property that also takes names of your own
(`transitionProperty: "opactiy"`, `animationName`, `gridArea`) any word is valid CSS and passes. A
nested `prefers-color-scheme` query compiles; only the lint plugin flags it. So after `check`, read
the result with `trace` (step 5) and in the browser before calling a style done.
