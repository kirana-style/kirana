/**
 * Checks a document against one of `schema.ts`'s schemas, in the subset of JSON Schema they use:
 * `type`, `properties`, `patternProperties`, `propertyNames`, `additionalProperties`, `required`,
 * `dependentRequired`, `minProperties`, `items`, `minItems`, `uniqueItems`, `enum`, `const`,
 * `pattern`, `minLength`, `anyOf`, and `$ref` into the root's `$defs`.
 * A keyword outside it throws, so a schema cannot say more than this checks.
 */
import { CHARACTERS, CLOSED, REASONS } from "./schema.ts"
import type { Schema } from "./schema.ts"

/**
 * One thing wrong with a document: where (a JSON pointer, `""` for the root) and what. `unknown` is a
 * field the schema does not name, which a reader leaves out (`readable`).
 */
export type Problem = { pointer: string; message: string; unknown?: true }

/** Keywords that only describe, and the ones checked. */
const KEYWORDS = new Set([
  "$id",
  "$schema",
  "$defs",
  "title",
  "description",
  "$ref",
  "type",
  "properties",
  "patternProperties",
  "propertyNames",
  "additionalProperties",
  "required",
  "dependentRequired",
  "minProperties",
  "items",
  "minItems",
  "uniqueItems",
  "enum",
  "const",
  "pattern",
  "minLength",
  "anyOf",
])

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const TYPES: Record<
  NonNullable<Schema["type"]>,
  (value: unknown) => boolean
> = {
  object: isObject,
  array: Array.isArray,
  string: (value) => typeof value === "string",
  integer: Number.isInteger,
  boolean: (value) => typeof value === "boolean",
}

/** A key as a JSON pointer writes it (RFC 6901). */
export const escape = (key: string) =>
  key.replaceAll("~", "~0").replaceAll("/", "~1")

const plural = (count: number, noun: string, nouns = `${noun}s`) =>
  `${count} ${count === 1 ? noun : nouns}`

/**
 * What a string that fails `pattern` is told: the first character it holds that the pattern's
 * characters leave out (`CHARACTERS`), else the first of the pattern's `REASONS` it meets, else
 * the pattern.
 */
function mismatch(value: string, pattern: string): string {
  const allowed = CHARACTERS.get(pattern)
  if (allowed !== undefined)
    for (const character of value)
      if (!allowed.test(character))
        return `must not hold ${JSON.stringify(character)}`
  for (const [test, reason] of REASONS.get(pattern) ?? [])
    if (test.test(value)) return reason
  return `must match ${pattern}`
}

export function validate(document: unknown, root: Schema): Problem[] {
  const problems: Problem[] = []
  const report = (pointer: string, message: string, unknown?: true) =>
    problems.push({ pointer, message, ...(unknown && { unknown }) })

  function resolve(reference: string): Schema {
    const name = reference.startsWith("#/$defs/")
      ? reference.slice("#/$defs/".length)
      : undefined
    const target = name === undefined ? undefined : root.$defs?.[name]
    if (!target) throw new Error(`schema: unresolved $ref ${reference}`)
    return target
  }

  function visit(value: unknown, schema: Schema, pointer: string) {
    for (const keyword of Object.keys(schema))
      if (!KEYWORDS.has(keyword))
        throw new Error(`schema: the keyword ${keyword} is not supported`)
    if (schema.$ref !== undefined) {
      visit(value, resolve(schema.$ref), pointer)
      return
    }
    if (schema.anyOf !== undefined) {
      visitAny(value, schema.anyOf, pointer)
      return
    }
    if (schema.const !== undefined && value !== schema.const) {
      report(pointer, `must be ${JSON.stringify(schema.const)}`)
      return
    }
    if (schema.type !== undefined && !TYPES[schema.type](value)) {
      report(
        pointer,
        `must be ${/^[aeiou]/.test(schema.type) ? "an" : "a"} ${schema.type}`
      )
      return
    }
    if (schema.enum !== undefined && !schema.enum.includes(value as string)) {
      report(pointer, `must be one of ${schema.enum.join(", ")}`)
      return
    }
    if (typeof value === "string") {
      if (schema.minLength !== undefined && value.length < schema.minLength)
        report(
          pointer,
          `must have at least ${plural(schema.minLength, "character")}`
        )
      if (
        schema.pattern !== undefined &&
        !new RegExp(schema.pattern).test(value)
      )
        report(pointer, mismatch(value, schema.pattern))
    } else if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems)
        report(pointer, `must have at least ${plural(schema.minItems, "item")}`)
      // Strings and numbers, which are all a list of this subset holds, are the same when equal.
      if (schema.uniqueItems)
        for (const [index, item] of value.entries())
          if (value.indexOf(item) < index)
            report(`${pointer}/${index}`, `repeats ${JSON.stringify(item)}`)
      if (schema.items !== undefined)
        for (const [index, item] of value.entries())
          visit(item, schema.items, `${pointer}/${index}`)
    } else if (isObject(value)) {
      visitObject(value, schema, pointer)
    }
  }

  /**
   * `anyOf`: valid when one branch is. Otherwise the problems of the first branch whose type the
   * value has (a template string, or the object form), else what the value had to be.
   */
  function visitAny(
    value: unknown,
    branches: readonly Schema[],
    pointer: string
  ) {
    const tries = branches.map((branch) =>
      validate(value, { $defs: root.$defs, ...branch })
    )
    if (tries.some((found) => found.length === 0)) return
    const types = branches.map(
      (branch) =>
        (branch.$ref === undefined ? branch : resolve(branch.$ref)).type
    )
    const fitting = types.findIndex(
      (type) => type === undefined || TYPES[type](value)
    )
    if (fitting < 0) {
      const kinds = types.map(
        (type) => `${/^[aeiou]/.test(type!) ? "an" : "a"} ${type}`
      )
      report(pointer, `must be ${kinds.join(" or ")}`)
      return
    }
    for (const problem of tries[fitting]!)
      report(`${pointer}${problem.pointer}`, problem.message, problem.unknown)
  }

  function visitObject(
    value: Record<string, unknown>,
    schema: Schema,
    pointer: string
  ) {
    for (const name of schema.required ?? [])
      if (!(name in value)) report(`${pointer}/${escape(name)}`, "is required")
    for (const [name, companions] of Object.entries(
      schema.dependentRequired ?? {}
    ))
      if (name in value)
        for (const companion of companions)
          if (!(companion in value))
            report(
              `${pointer}/${escape(companion)}`,
              `is required with ${name}`
            )
    const keys = Object.keys(value)
    if (
      schema.minProperties !== undefined &&
      keys.length < schema.minProperties
    )
      report(
        pointer,
        `must have at least ${plural(schema.minProperties, "entry", "entries")}`
      )
    for (const key of keys) {
      const at = `${pointer}/${escape(key)}`
      if (schema.propertyNames !== undefined)
        for (const problem of validate(key, {
          $defs: root.$defs,
          ...schema.propertyNames,
        }))
          report(at, `its name ${problem.message}`)
      const own = schema.properties?.[key]
      const patterns = Object.entries(schema.patternProperties ?? {}).filter(
        ([pattern]) => new RegExp(pattern).test(key)
      )
      if (own) visit(value[key], own, at)
      for (const [, matched] of patterns) visit(value[key], matched, at)
      if (own || patterns.length > 0) continue
      if (schema.additionalProperties === false)
        report(
          at,
          "is not allowed here",
          // A map's keys are names of the document's own: one its pattern refuses is not a field.
          schema.patternProperties === undefined && !CLOSED.has(schema)
            ? true
            : undefined
        )
      else if (schema.additionalProperties)
        visit(value[key], schema.additionalProperties, at)
    }
  }

  visit(document, root, "")
  return problems
}

/** `document` without the values at these pointers, each to a key of an object in it. */
function without(document: unknown, pointers: readonly string[]): unknown {
  const copy = structuredClone(document)
  for (const pointer of pointers) {
    const keys = pointer
      .split("/")
      .slice(1)
      .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"))
    const last = keys.pop()!
    const parent = keys.reduce(
      (value, key) => value[key] as Record<string, unknown>,
      copy as Record<string, unknown>
    )
    delete parent[last]
  }
  return copy
}

/**
 * A document as a reader of a registry takes it (D-147): without the fields this release does not
 * know, whose pointers are in `unknown`, and what is wrong with the rest. What writes or checks a
 * document for its author uses `validate`, which reports such a field.
 */
export function readable(
  document: unknown,
  schema: Schema
): { document: unknown; unknown: string[]; problems: Problem[] } {
  const found = validate(document, schema)
  const unknown = found
    .filter((problem) => problem.unknown)
    .map((problem) => problem.pointer)
  return {
    document: unknown.length === 0 ? document : without(document, unknown),
    unknown,
    problems: found.filter((problem) => !problem.unknown),
  }
}
