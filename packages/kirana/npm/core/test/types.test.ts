import { spawnSync } from "node:child_process"
import path from "node:path"

import { describe, expect, it } from "vite-plus/test"

const workspace = path.resolve(import.meta.dirname, "../../../../..")
const tsrs = path.join(workspace, "node_modules/.bin/tsrs")

/** Type checks the project in `types/<name>`, which must pass without a word. */
function check(name: string): void {
  const run = spawnSync(
    tsrs,
    ["-p", path.join(import.meta.dirname, "types", name)],
    {
      encoding: "utf8",
    }
  )
  expect(run.stdout + run.stderr).toBe("")
  expect(run.status).toBe(0)
}

// Each project is type checked on its own, as an app with that type entry is: the entries declare
// for the whole program, so they cannot share the package's tsconfig.
describe("type entries", () => {
  it.each(["react", "solid", "preact", "qwik"])(
    "types props() with the class key %s compiles to",
    check
  )

  it("types the properties a project lists in ExtraProperties", () =>
    check("extra-properties"))

  it("types a property a browser has released before the CSS types name it", () =>
    check("released-properties"))

  it("types a relation's reads, nearest() with its options", () =>
    check("relations"))

  it("takes a component's own optional props under exactOptionalPropertyTypes", () =>
    check("exact-optional"))

  it("types the tokens a condition of defineTokens' when gives a value", () =>
    check("tokens-when"))

  it("types the tokens that read others of their own group", () =>
    check("tokens-own-group"))

  // One entry for both: Preact 11 moved its elements' types out of the `JSX` namespace.
  it.each(["preact10-elements", "preact11-elements"])(
    "types sx on the elements of %s with @kirana-style/core/preact",
    check
  )

  // One entry for both: Solid 1's JSX is `solid-js`'s, Solid 2's is `@solidjs/web`'s.
  it.each(["solid-elements", "solid2-elements"])(
    "types sx on the elements of %s with @kirana-style/core/solid",
    check
  )
})
