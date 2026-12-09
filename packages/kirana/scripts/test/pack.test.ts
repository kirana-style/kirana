import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { checkEngineVersion } from "../pack.ts"

const directory = mkdtempSync(path.join(tmpdir(), "kirana-pack-"))
afterAll(() => rmSync(directory, { recursive: true, force: true }))

/** A stand-in engine that answers `--version` as the real one does. */
function engine(version: string): string {
  const file = path.join(directory, `engine-${version}.cjs`)
  writeFileSync(
    file,
    `exports.runCli = (args) => [0, args[1] === "--version" ? "kirana-style ${version}\\n" : ""]\n`
  )
  return file
}

describe("checkEngineVersion", () => {
  it("accepts an engine built at the packages' version", () => {
    expect(() => checkEngineVersion(engine("0.4.6"), "0.4.6")).not.toThrow()
  })

  it("refuses an engine left from another version, and says how to rebuild it", () => {
    expect(() => checkEngineVersion(engine("0.4.5"), "0.4.6")).toThrow(
      "engine-0.4.5.cjs is 0.4.5, the packages are 0.4.6: rebuild it with `vp run engine`"
    )
  })
})
