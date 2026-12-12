import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { checkEngineVersion, runtimeDeclarations } from "../pack.ts"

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

describe("runtimeDeclarations", () => {
  it("declares everything compiler-browser's runtime module exports", () => {
    const source = readFileSync(
      new URL("../../npm/compiler-browser/src/runtime.ts", import.meta.url),
      "utf8"
    )
    const declared = runtimeDeclarations(source)
    for (const name of ["kClass", "kClassName", "recipe", "runtime"])
      expect(declared).toMatch(new RegExp(`\\b${name}\\b`))
    expect(declared).toMatch(/from "@kirana-style\/core\/internal"\n$/)
    expect(declared).not.toContain("/**")
  })

  it("refuses a runtime module that re-exports nothing", () => {
    expect(() => runtimeDeclarations("export const x = 1\n")).toThrow(
      "compiler-browser's runtime re-exports nothing"
    )
  })
})
