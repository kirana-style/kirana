import { describe, expect, it } from "vite-plus/test"

import { check, hashOf } from "../src/check.ts"
import { ITEM_SCHEMA } from "../src/schema.ts"
import type { Schema } from "../src/schema.ts"
import type { RegistryFile } from "../src/types.ts"
import { validate } from "../src/validate.ts"

describe("validate: the JSON Schema subset the registry's schemas use", () => {
  it("refuses a keyword it does not implement, so a schema cannot say more than is checked", () => {
    expect(() => validate({}, { oneOf: [] } as unknown as Schema)).toThrow(
      "schema: the keyword oneOf is not supported"
    )
  })

  it("follows a $ref into the root's $defs, and throws on one it cannot resolve", () => {
    const root: Schema = {
      $defs: { name: { type: "string" } },
      properties: { a: { $ref: "#/$defs/name" } },
    }
    expect(validate({ a: 1 }, root)).toEqual([
      { pointer: "/a", message: "must be a string" },
    ])
    expect(() => validate(1, { $ref: "#/definitions/name" })).toThrow(
      "schema: unresolved $ref #/definitions/name"
    )
    expect(() => validate(1, { $ref: "#/$defs/missing" })).toThrow(
      "schema: unresolved $ref #/$defs/missing"
    )
  })

  it("checks const, type and enum, stopping at the first a value fails", () => {
    expect(validate(2, { const: 1 })).toEqual([
      { pointer: "", message: "must be 1" },
    ])
    expect(validate(1, { type: "object" })[0]!.message).toBe(
      "must be an object"
    )
    expect(validate([], { type: "object" })[0]!.message).toBe(
      "must be an object"
    )
    expect(validate({}, { type: "array" })[0]!.message).toBe("must be an array")
    expect(validate(1.5, { type: "integer" })[0]!.message).toBe(
      "must be an integer"
    )
    expect(validate("yes", { type: "boolean" })[0]!.message).toBe(
      "must be a boolean"
    )
    expect(validate(true, { type: "boolean" })).toEqual([])
    expect(validate("c", { type: "string", enum: ["a", "b"] })).toEqual([
      { pointer: "", message: "must be one of a, b" },
    ])
  })

  it("checks a string's length and pattern", () => {
    expect(validate("", { minLength: 1 })).toEqual([
      { pointer: "", message: "must have at least 1 character" },
    ])
    expect(validate("a", { minLength: 2, pattern: "^b" })).toEqual([
      { pointer: "", message: "must have at least 2 characters" },
      { pointer: "", message: "must match ^b" },
    ])
  })

  it("checks an array's length and each item, by index", () => {
    expect(validate([], { minItems: 1 })[0]!.message).toBe(
      "must have at least 1 item"
    )
    expect(validate(["a"], { minItems: 2 })[0]!.message).toBe(
      "must have at least 2 items"
    )
    expect(validate(["a", 1], { items: { type: "string" } })).toEqual([
      { pointer: "/1", message: "must be a string" },
    ])
    expect(validate([1], {})).toEqual([])
  })

  it("names each item an array of unique items repeats, where it comes again", () => {
    expect(validate(["a", "b", "a", "a"], { uniqueItems: true })).toEqual([
      { pointer: "/2", message: 'repeats "a"' },
      { pointer: "/3", message: 'repeats "a"' },
    ])
    expect(validate(["a", "b"], { uniqueItems: true })).toEqual([])
    expect(validate(["a", "a"], {})).toEqual([])
  })

  it("checks an object's required keys, size, properties, patterns and the rest", () => {
    const schema: Schema = {
      required: ["name"],
      minProperties: 2,
      properties: { name: { type: "string" } },
      patternProperties: { "^x-": { type: "integer" } },
      additionalProperties: false,
    }
    expect(validate({ "x-a": "1", other: true }, schema)).toEqual([
      { pointer: "/name", message: "is required" },
      { pointer: "/x-a", message: "must be an integer" },
      { pointer: "/other", message: "is not allowed here" },
    ])
    expect(validate({ name: "a" }, schema)).toEqual([
      { pointer: "", message: "must have at least 2 entries" },
    ])
    expect(validate({}, { minProperties: 1 })[0]!.message).toBe(
      "must have at least 1 entry"
    )
    expect(
      validate({ a: 1 }, { additionalProperties: { type: "string" } })
    ).toEqual([{ pointer: "/a", message: "must be a string" }])
    expect(validate({ a: 1 }, {})).toEqual([])
  })

  it("checks each key against propertyNames, and names the first character a pattern's set leaves out", () => {
    const schema: Schema = {
      propertyNames: { pattern: "^[a-z]+$" },
      additionalProperties: { type: "string" },
    }
    expect(validate({ ok: "1", "a-b": 2 }, schema)).toEqual([
      { pointer: "/a-b", message: "its name must match ^[a-z]+$" },
      { pointer: "/a-b", message: "must be a string" },
    ])
    // The item schema's package names, ranges and paths are each one set of characters.
    const path = ITEM_SCHEMA.$defs!.file!.properties!.path!
    expect(validate("a%b", path)).toEqual([
      { pointer: "", message: 'must not hold "%"' },
    ])
  })

  it("says why a value of a pattern's characters fails it, from the pattern's reasons", () => {
    const path = ITEM_SCHEMA.$defs!.file!.properties!.path!
    expect(validate("a/../b", path)).toEqual([
      {
        pointer: "",
        message: "must not have a segment ending in a dot, such as . or ..",
      },
    ])
    expect(validate("a/b", path)).toEqual([])
  })

  it("wants a key's companions beside it", () => {
    const schema: Schema = { dependentRequired: { a: ["b", "c"] } }
    expect(validate({ a: 1, b: 2 }, schema)).toEqual([
      { pointer: "/c", message: "is required with a" },
    ])
    expect(validate({ b: 2 }, schema)).toEqual([])
  })

  it("writes keys holding ~ and / as a JSON pointer does", () => {
    expect(
      validate({ "a/b~c": 1 }, { additionalProperties: false })[0]!.pointer
    ).toBe("/a~1b~0c")
  })

  it("lets a value with no keyword about its kind pass", () => {
    expect(validate(5, { minLength: 1, minItems: 1, required: ["a"] })).toEqual(
      []
    )
    expect(validate(null, {})).toEqual([])
  })

  it("takes any branch of anyOf, else reports the branch that fits the value's kind", () => {
    const root: Schema = {
      $defs: { template: { type: "string", pattern: "\\{name\\}" } },
      anyOf: [
        { $ref: "#/$defs/template" },
        { type: "object", required: ["url"] },
      ],
    }
    expect(validate("https://a.dev/{name}", root)).toEqual([])
    expect(validate({ url: "x" }, root)).toEqual([])
    expect(validate("https://a.dev", root)).toEqual([
      { pointer: "", message: "must match \\{name\\}" },
    ])
    const nested: Schema = {
      $defs: root.$defs,
      properties: { a: { anyOf: root.anyOf } },
    }
    expect(validate({ headers: {} }, nested)).toEqual([])
    expect(validate({ a: {} }, nested)).toEqual([
      { pointer: "/a/url", message: "is required" },
    ])
    expect(validate(5, root)).toEqual([
      { pointer: "", message: "must be a string or an object" },
    ])
    expect(validate(5, { anyOf: [{}, { type: "string" }] })).toEqual([])
    expect(validate(5, { anyOf: [{ const: 1 }, { type: "string" }] })).toEqual([
      { pointer: "", message: "must be 1" },
    ])
  })
})

describe("KRN-DX-021 a file's path and target never reach into .git or node_modules", () => {
  const unseen =
    "must not reach into .git or node_modules, whose files run unseen"
  const file = (
    type: RegistryFile["type"],
    where: string,
    target?: string
  ): RegistryFile => ({
    path: where,
    type,
    content: "x",
    hash: hashOf("x"),
    ...(target === undefined ? {} : { target }),
  })
  /**
   * What `check` says of a path under an alias and as a `file`'s target, as `ui add`, `update`,
   * `validate` and `build` read an item.
   */
  const problems = (where: string) =>
    [file("lib", where), file("file", "x.ts", where)].map(
      (placed) =>
        check({ name: "x", type: "lib", version: "1.0.0", files: [placed] })
          .problems
    )

  it("refuses a segment .git or node_modules, in any case, as a path and as a target", () => {
    for (const where of [
      ".git/hooks/pre-commit",
      ".git/config",
      ".git",
      "src/.git/config",
      ".GIT/hooks/post-checkout",
      "a/.Git",
      "node_modules/react/index.js",
      "node_modules",
      "lib/node_modules/react/index.js",
      "Node_Modules/react/index.js",
      "NODE_MODULES/.bin/vite",
    ])
      expect(problems(where)).toEqual([
        [{ pointer: "/files/0/path", message: unseen }],
        [{ pointer: "/files/0/target", message: unseen }],
      ])
  })

  it("takes a name that only holds .git or node_modules", () => {
    for (const where of [
      ".gitignore",
      ".github/workflows/ci.yml",
      "a/.gitkeep",
      "a.git/x.ts",
      ".git2/x.ts",
      "node_modules2/x.ts",
      "my_node_modules/x.ts",
      "node_modules.ts",
    ])
      expect(problems(where)).toEqual([[], []])
  })

  it("refuses .git. as a segment ending in a dot, which Windows reads as .git", () => {
    const path = ITEM_SCHEMA.$defs!.file!.properties!.path!
    expect(validate(".git./config", path)).toEqual([
      {
        pointer: "",
        message: "must not have a segment ending in a dot, such as . or ..",
      },
    ])
  })
})
