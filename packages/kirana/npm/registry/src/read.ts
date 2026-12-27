/**
 * Reading registry documents (KRN-DX-022, KRN-DX-023, KRN-DX-026): where a reference points, a
 * registry's headers with the environment's values, and a document fetched or read from disk, afresh
 * every time (D-049). Over the network only `https:`, or `http:` from the machine itself.
 */
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { checkRead } from "./check.ts"
import type { Kind } from "./check.ts"
import type { Registry, Settings } from "./settings.ts"
import { expandItem } from "./share.ts"
import type { ItemDocument } from "./types.ts"
import { version } from "./version.ts"

/** What reading needs from the outside world; tests replace it. */
export type Io = {
  fetch?: typeof fetch | undefined
  env?: Readonly<Record<string, string | undefined>> | undefined
  /** Milliseconds a request may take; 30 seconds by default. */
  timeout?: number | undefined
  /** Milliseconds before a failed icon request is tried again, doubled each time. */
  retryDelay?: number | undefined
  /** Told what a document, named by its URL, holds that this release leaves out. */
  note?: ((document: string, what: string) => void) | undefined
}

/** A document that could not be read, or that is not what was asked for: what, and why. */
export class RegistryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RegistryError"
  }
}

export const DEFAULT_TIMEOUT = 30_000

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"])

/** A namespace and a name, from `@namespace/name`; anything else is a name in `@kirana`. */
export function parseReference(reference: string): {
  namespace: string
  name: string
} {
  const slash = reference.indexOf("/")
  return reference.startsWith("@") && slash > 0
    ? { namespace: reference.slice(0, slash), name: reference.slice(slash + 1) }
    : { namespace: "@kirana", name: reference }
}

/** Where a registry's document is: its template with the name, as a URL; a path becomes a `file:` URL. */
export function locate(template: string, name: string, root: string): URL {
  const filled = template.replaceAll("{name}", name)
  // A scheme, but not a Windows drive (`C:\`), which is a path.
  return /^[a-z][a-z0-9+.-]+:/i.test(filled)
    ? new URL(filled)
    : pathToFileURL(path.resolve(root, filled))
}

/** A registry's headers with each `${NAME}` read from the environment; one that is not set stops. */
export function expandHeaders(
  registry: Registry,
  env: Readonly<Record<string, string | undefined>>
): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [header, value] of Object.entries(registry.headers))
    headers[header] = value.replace(/\$\{(\w+)\}/g, (_, name: string) => {
      const found = env[name]
      if (found === undefined)
        throw new RegistryError(
          `${registry.namespace}: its header ${header} reads \${${name}}, which is not set`
        )
      return found
    })
  return headers
}

/** Whether a document may be read from there: disk, `https:`, or `http:` from this machine. */
function allowed(url: URL): boolean {
  if (url.protocol === "https:" || url.protocol === "file:") return true
  return url.protocol === "http:" && LOOPBACK.has(url.hostname)
}

const refusal = (url: URL) =>
  `${url.href}: only https, or http from this machine, can be fetched`

function parse(text: string, where: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new RegistryError(`${where}: not JSON: ${(error as Error).message}`)
  }
}

/** A document's response over the network, with these headers: an error unless it answered 2xx. */
async function request(
  url: URL,
  headers: Readonly<Record<string, string>>,
  io: Io
): Promise<Response> {
  const timeout = io.timeout ?? DEFAULT_TIMEOUT
  let response: Response
  try {
    response = await (io.fetch ?? fetch)(url, {
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(timeout),
    })
  } catch (error) {
    // Node's fetch says only "fetch failed"; what failed (a name not found, a refused
    // connection) is its cause.
    const cause = (error as { cause?: unknown }).cause
    const reason =
      (error as Error).name === "TimeoutError"
        ? `took longer than ${timeout / 1000} seconds`
        : `could not be fetched: ${(cause instanceof Error ? cause : (error as Error)).message}`
    throw new RegistryError(`${url.href}: ${reason}`)
  }
  const final = new URL(response.url || url.href)
  if (!allowed(final))
    throw new RegistryError(`${url.href}: redirected to ${refusal(final)}`)
  if (!response.ok)
    throw new RegistryError(
      `${url.href}: answered ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`
    )
  return response
}

/** A file's content, or a `RegistryError` naming it. */
async function readLocal(url: URL): Promise<Buffer> {
  const file = fileURLToPath(url)
  try {
    return await readFile(file)
  } catch (error) {
    throw new RegistryError(`${file}: ${(error as Error).message}`)
  }
}

/** A document's JSON, from disk or over the network, with these headers. */
export async function fetchJson(
  url: URL,
  headers: Readonly<Record<string, string>>,
  io: Io = {}
): Promise<unknown> {
  if (!allowed(url)) throw new RegistryError(refusal(url))
  if (url.protocol === "file:")
    return parse((await readLocal(url)).toString("utf8"), fileURLToPath(url))
  return parse(await (await request(url, headers, io)).text(), url.href)
}

/** A document's bytes, as `fetchJson` reads its JSON: a template's archive. */
export async function fetchBytes(
  url: URL,
  headers: Readonly<Record<string, string>>,
  io: Io = {}
): Promise<Uint8Array> {
  if (!allowed(url)) throw new RegistryError(refusal(url))
  if (url.protocol === "file:") return new Uint8Array(await readLocal(url))
  return new Uint8Array(await (await request(url, headers, io)).arrayBuffer())
}

/** A reference's registry, or the namespaces the project knows when it names none of them. */
export function registryOf(namespace: string, settings: Settings): Registry {
  const registry = settings.registries.get(namespace)
  if (registry) return registry
  throw new RegistryError(
    `${namespace} is not a registry this project knows: ${[...settings.registries.keys()].join(", ")} (ui.registries in kirana.config)`
  )
}

/**
 * A registry document as a reference names it (`@acme/card`, `button`, `@acme/index`), fetched
 * with its registry's headers, and where it came from. Not checked: `read` checks.
 */
export async function fetchReference(
  reference: string,
  settings: Settings,
  io: Io = {}
): Promise<{ url: URL; document: unknown }> {
  const { namespace, name } = parseReference(reference)
  const registry = registryOf(namespace, settings)
  const url = locate(registry.template, name, settings.root)
  const headers = expandHeaders(registry, io.env ?? process.env)
  return { url, document: await fetchJson(url, headers, io) }
}

/** What a fetched document must be: an index for `index`, else an item of that name. */
export function expectation(
  reference: string,
  document: unknown,
  kind: Kind
): string | undefined {
  const { name } = parseReference(reference)
  const wanted: Kind = name === "index" ? "index" : "item"
  if (kind !== wanted)
    return `is ${kind === "index" ? "an" : "a"} ${kind}, not the ${wanted} asked for`
  const actual = (document as { name?: unknown }).name
  if (wanted === "item" && actual !== name)
    return `is the item ${JSON.stringify(actual)}, not ${name}`
  return undefined
}

const list = (names: readonly string[]) =>
  names.length === 1
    ? names[0]!
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

/** Whether a range's first version is a later release than `own`: `0.5.0`, `^1.2.0`, `>=1.0.0 <2`. */
function isLater(range: string, own: string): boolean {
  const [found, mine] = [range, own].map((text) =>
    /(\d+)\.(\d+)\.(\d+)/.exec(text)?.slice(1).map(Number)
  )
  const at = found?.findIndex((part, index) => part !== mine![index]) ?? -1
  return at >= 0 && found![at]! > mine![at]!
}

const fieldOf = (pointer: string) => pointer.slice(pointer.lastIndexOf("/"))

/**
 * Tells `io` the fields of a document that this release does not know (D-147). One that each entry
 * of an index has, or each base of an item, is named where it comes first. `later` is the release
 * the item was built with, where it is a later one.
 */
export async function noteUnknown(
  url: URL,
  unknown: readonly string[],
  io: Io,
  later?: string
): Promise<void> {
  if (unknown.length === 0) return
  const fields = unknown.map(fieldOf)
  const first = unknown.filter(
    (pointer, index) => fields.indexOf(fieldOf(pointer)) === index
  )
  io.note?.(
    url.href,
    `left out ${list(first)}, which Kirana ${await version()} does not know${later === undefined ? "" : `; the item was built with Kirana ${later}`}`
  )
}

/**
 * A registry document, read and checked: it must be the kind and the item asked for, and valid.
 * Anything else is a `RegistryError` naming the document, and the release to update to where the
 * item was built with a later one. A field this release does not know is left out, and noted
 * (D-147). An item comes with the entries its bases share in full (D-145).
 */
export async function read(
  reference: string,
  settings: Settings,
  io: Io = {}
): Promise<{ url: URL; kind: Kind; document: unknown }> {
  const { url, document: fetched } = await fetchReference(
    reference,
    settings,
    io
  )
  const { kind, document, unknown, problems } = checkRead(fetched)
  const wrong = expectation(reference, document, kind)
  if (wrong !== undefined) throw new RegistryError(`${url.href}: ${wrong}`)
  // The kind and the name are right, so the document is an object: no problem is at its root.
  const { kirana } = document as { kirana?: unknown }
  const own = await version()
  const later =
    typeof kirana === "string" && isLater(kirana, own) ? kirana : undefined
  if (problems.length > 0)
    throw new RegistryError(
      [
        ...problems.map(
          ({ pointer, message }) => `${url.href}: ${pointer} ${message}`
        ),
        ...(later === undefined
          ? []
          : [
              `${url.href}: the item was built with Kirana ${later}, and this project has ${own}: update kirana-style and @kirana-style/registry`,
            ]),
      ].join("\n")
    )
  await noteUnknown(url, unknown, io, later)
  return {
    url,
    kind,
    document: kind === "item" ? expandItem(document as ItemDocument) : document,
  }
}
