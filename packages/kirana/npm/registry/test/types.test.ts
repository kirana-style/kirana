import { spawnSync } from "node:child_process"
import path from "node:path"

import { describe, expect, it } from "vite-plus/test"

const workspace = path.resolve(import.meta.dirname, "../../../../..")
const tsrs = path.join(workspace, "node_modules/.bin/tsrs")

// A project of its own, as a strict consumer is: the option cannot be on for this package alone.
describe("option types", () => {
  it("take undefined for an option left out, under exactOptionalPropertyTypes", () => {
    const run = spawnSync(
      tsrs,
      ["-p", path.join(import.meta.dirname, "types", "exact-optional")],
      { encoding: "utf8" }
    )
    expect(run.stdout + run.stderr).toBe("")
    expect(run.status).toBe(0)
  })
})
