/**
 * `kirana-style ui mcp` (KRN-DX-035): the project's registries for an AI assistant, as a Model
 * Context Protocol server over stdio. Each line on stdin is a JSON-RPC 2.0 message, each answer one
 * line on stdout; nothing else is written there. It answers `initialize`, `ping`, `tools/list` and
 * `tools/call`, with no dependency: the tools list the project's registries, search them, view an
 * item, read its files and give the `ui add` command that installs items. It reads; it installs
 * nothing. Settings are read again for every call, so a changed `kirana.config` is seen.
 *
 * An assistant starts it where its own configuration is, which in a workspace is the root: with no
 * `kirana.config` at or above that folder, the project is the one configured below it. The answers
 * are for that project: its framework and base unless a call asks for others, and the add command
 * as the folder the server started in runs it.
 */
import path from "node:path"

import {
  configuredBelow,
  findConfigAbove,
  runCommand,
} from "@kirana-style/compiler"

import { failureLine, parseArgs } from "./command.ts"
import type { Options } from "./command.ts"
import { frameworkOf, onVitePlus, readProject } from "./project.ts"
import { RegistryError, registryOf } from "./read.ts"
import { REFERENCE_PATTERN } from "./schema.ts"
import { searchRegistries } from "./search.ts"
import type { Result } from "./search.ts"
import { loadSettings, SettingsError } from "./settings.ts"
import type { Settings } from "./settings.ts"
import type { Framework, RegistryFile } from "./types.ts"
import { version } from "./version.ts"
import { describe, fits, readItem } from "./view.ts"
import type { Scope } from "./view.ts"
import { workspaceRootOf } from "./workspace.ts"

/** The protocol's revisions this server speaks, newest first. */
export const PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/** A tool's description, as `tools/list` gives it. */
type Tool = {
  name: string
  title: string
  description: string
  inputSchema: {
    type: "object"
    properties: Record<string, Json>
    required?: string[]
  }
}

const STRINGS = { type: "array", items: { type: "string" } } as const

/** What a call writes for a framework or a base to have every one. */
const ALL = "all"

/** The framework and base an answer is for, as every tool that names markup takes them. */
const SCOPE = {
  framework: {
    type: "string",
    description: `react, vue, svelte, solid or angular, or ${ALL} for every framework; the project's when left out.`,
  },
  base: {
    type: "string",
    description: `A base of that framework (base, aria, ark, ng), or ${ALL} for every base; the project's when left out and the framework is the project's.`,
  },
} as const

/** How many results `search_items` gives when the call names no `limit`. */
const PAGE = 50

export const TOOLS: Tool[] = [
  {
    name: "list_registries",
    title: "List registries",
    description:
      "The registries this project installs from (each namespace and its URL template), and the project's folder, framework, base and icon library. Started at a workspace's root, the server reads the workspace's app.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "search_items",
    title: "Search items",
    description:
      "Items whose name, title or description holds every word of the query, from every registry or those named; an empty query lists every item. Only items the project's framework and base have, unless the call asks for others. A page of results from offset, with the total and, when more remain, the next offset.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for." },
        registries: {
          ...STRINGS,
          description:
            "Namespaces to search (@kirana, @acme); every registry when left out.",
        },
        ...SCOPE,
        limit: {
          type: "integer",
          minimum: 1,
          description: `How many results to give; ${PAGE} when left out.`,
        },
        offset: {
          type: "integer",
          minimum: 0,
          description:
            "How many results to pass over first: the next an answer gave.",
        },
      },
    },
  },
  {
    name: "view_items",
    title: "View items",
    description:
      "What each item is and what installing it brings: its version, the items and packages it needs, and where each file installs, for the project's framework and base unless the call asks for others.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          ...STRINGS,
          description: "References: @namespace/name, or a name for @kirana's.",
        },
        ...SCOPE,
      },
      required: ["items"],
    },
  },
  {
    name: "get_item_files",
    title: "Get an item's files",
    description:
      "An item's files with their content, as its registry publishes them: its styles and shared files, and those of the project's framework and base unless the call asks for others. Installing writes them with the project's aliases and icon library; a file with owner project is the project's own once written, and installing leaves the one the project has.",
    inputSchema: {
      type: "object",
      properties: {
        item: {
          type: "string",
          description: "A reference: @namespace/name, or a name for @kirana's.",
        },
        ...SCOPE,
      },
      required: ["item"],
    },
  },
  {
    name: "get_add_command",
    title: "Get the add command",
    description:
      "The command that installs items into this project, written for the folder this server was started in: the package manager's, or Vite+'s where the project lists it. Run it there to install them.",
    inputSchema: {
      type: "object",
      properties: {
        items: { ...STRINGS, description: "References to install." },
      },
      required: ["items"],
    },
  },
]

const INSTRUCTIONS =
  "Kirana UI's registries for this project. Search for items, view them and read their files; to install, run the command get_add_command gives from the folder this server was started in."

/** A tool's answer: its text, and whether it is an error the assistant should see. */
type Answer = { text: string; isError?: true }

class ArgumentError extends Error {}

/** A string argument, or `undefined` when it is optional and left out. */
function stringArgument(
  values: Record<string, unknown>,
  name: string,
  required: boolean
): string | undefined {
  const value = values[name]
  if (value === undefined && !required) return undefined
  if (typeof value !== "string" || value === "")
    throw new ArgumentError(`${name} is a string`)
  return value
}

/** A list of strings, or `undefined` when it is optional and left out. */
function stringsArgument(
  values: Record<string, unknown>,
  name: string,
  required: boolean
): string[] | undefined {
  const value = values[name]
  if (value === undefined && !required) return undefined
  if (
    !Array.isArray(value) ||
    (required && value.length === 0) ||
    value.some((entry) => typeof entry !== "string")
  )
    throw new ArgumentError(
      `${name} is a list of strings${required ? ", not empty" : ""}`
    )
  return value as string[]
}

/** A whole number of at least `least`, or `fallback` when it is left out. */
function wholeArgument(
  values: Record<string, unknown>,
  name: string,
  fallback: number,
  least: number
): number {
  const value = values[name]
  if (value === undefined) return fallback
  if (!Number.isInteger(value) || (value as number) < least)
    throw new ArgumentError(`${name} is a whole number, ${least} or more`)
  return value as number
}

const json = (value: unknown) => JSON.stringify(value, null, 2)

/** Where an item's file installs, as `view` names it. */
const placeOf = (file: RegistryFile) =>
  file.type === "file" ? file.target! : `${file.type}/${file.path}`

/** The project's framework: its settings', else the one its `package.json` lists. */
const projectFramework = (settings: Settings): Framework | undefined =>
  settings.framework ?? frameworkOf(readProject(settings.root))

/** `to` from `from` as a command or an answer writes a folder: forward slashes, `.` for itself. */
const relative = (from: string, to: string) =>
  path.relative(from, to).split(path.sep).join("/") || "."

/**
 * The project the server answers for, and the folder its commands run in: where the server started
 * when a configuration is at or above it, as every command reads one. With none there and
 * configured folders below (a workspace's root), the app whose `ui.workspace` names a package,
 * else the only configured folder; several stop the call, which cannot choose between them.
 */
async function projectOf(
  cwd: string,
  options: Options
): Promise<{ settings: Settings; directory: string }> {
  const below = findConfigAbove(cwd) === undefined ? configuredBelow(cwd) : []
  if (below.length === 0)
    return { settings: await loadSettings(cwd, options.load), directory: cwd }
  const found = await Promise.all(
    below.map(async (folder) => {
      const directory = path.join(cwd, folder)
      return {
        settings: await loadSettings(directory, options.load),
        directory,
      }
    })
  )
  const apps = found.filter(({ settings }) => settings.app !== undefined)
  const projects = apps.length > 0 ? apps : found
  if (projects.length > 1)
    throw new SettingsError(
      `kirana-style ui mcp: ${projects.length} projects are under this folder (${projects
        .map(({ directory }) => relative(cwd, directory))
        .join(", ")}): start the server in one of them`
    )
  return projects[0]!
}

/**
 * The framework and base a call's answer is for: those it names (`all` is every one), else the
 * project's. The project's base is a base of its own framework, so another framework has every
 * base unless the call names one.
 */
function scopeOf(values: Record<string, unknown>, settings: Settings): Scope {
  const own = projectFramework(settings)
  const asked = stringArgument(values, "framework", false)
  const base = stringArgument(values, "base", false)
  const framework = asked === ALL ? undefined : (asked ?? own)
  const ownBase =
    asked === undefined || asked === own ? settings.base : undefined
  const chosen = base === ALL ? undefined : (base ?? ownBase)
  return {
    ...(framework === undefined ? {} : { framework }),
    ...(chosen === undefined ? {} : { base: chosen }),
  }
}

/** A folder as a shell reads one word: quoted where it holds more than a path's plain characters. */
const word = (folder: string) =>
  /^[\w./@+-]+$/.test(folder) ? folder : JSON.stringify(folder)

/** A tool's work: the answer, or the error that stops it. */
export async function callTool(
  name: string,
  values: Record<string, unknown>,
  cwd: string,
  options: Options
): Promise<Answer> {
  const { settings, directory } = await projectOf(cwd, options)
  switch (name) {
    case "list_registries":
      return {
        text: json({
          project: relative(cwd, directory),
          root: settings.root,
          framework: projectFramework(settings) ?? null,
          base: settings.base ?? null,
          iconLibrary: settings.iconLibrary,
          // Headers stay out: they may carry a token.
          registries: [...settings.registries.values()].map((registry) => ({
            namespace: registry.namespace,
            url: registry.template,
          })),
        }),
      }
    case "search_items": {
      // Empty is every item, as the tool says.
      const query = values.query ?? ""
      if (typeof query !== "string")
        throw new ArgumentError("query is a string")
      const namespaces = stringsArgument(values, "registries", false) ?? [
        ...settings.registries.keys(),
      ]
      const scope = scopeOf(values, settings)
      const limit = wholeArgument(values, "limit", PAGE, 1)
      const offset = wholeArgument(values, "offset", 0, 0)
      for (const namespace of namespaces) registryOf(namespace, settings)
      const words = query.toLowerCase().split(/\s+/).filter(Boolean)
      const { results, failures } = await searchRegistries(
        namespaces,
        words,
        settings,
        options
      )
      // An item with markup is one the scope's framework and base have; one without is anyone's.
      const kept = results.flatMap((result): Result[] => {
        const markup = Object.entries(result.frameworks ?? {})
        if (markup.length === 0) return [result]
        const frameworks = markup
          .map(
            ([framework, bases]) =>
              [
                framework,
                bases.filter((base) => fits(scope, framework, base)),
              ] as const
          )
          .filter(([, bases]) => bases.length > 0)
        return frameworks.length === 0
          ? []
          : [{ ...result, frameworks: Object.fromEntries(frameworks) }]
      })
      const page = kept.slice(offset, offset + limit)
      const next = offset + page.length
      return {
        text: json({
          framework: scope.framework ?? null,
          base: scope.base ?? null,
          total: kept.length,
          offset,
          results: page,
          ...(next < kept.length ? { next } : {}),
          failures,
        }),
        ...(kept.length === 0 && failures.length > 0 ? { isError: true } : {}),
      }
    }
    case "view_items": {
      const references = stringsArgument(values, "items", true)!
      const scope = scopeOf(values, settings)
      const outcomes = await Promise.allSettled(
        references.map((reference) => readItem(reference, settings, options))
      )
      const texts: string[] = []
      const failures: string[] = []
      outcomes.forEach((outcome, index) => {
        const reference = references[index]!
        if (outcome.status === "fulfilled")
          texts.push(
            describe(reference, outcome.value.url, outcome.value.item, scope)
          )
        else
          failures.push(
            failureLine({
              document: reference,
              message: (outcome.reason as Error).message,
            })
          )
      })
      return {
        text: [...texts, failures.join("")].filter(Boolean).join("\n"),
        ...(texts.length === 0 ? { isError: true } : {}),
      }
    }
    case "get_item_files": {
      const reference = stringArgument(values, "item", true)!
      const scope = scopeOf(values, settings)
      const { item } = await readItem(reference, settings, options)
      const markup = Object.entries(item.frameworks ?? {})
      const named = markup.find(([framework]) => framework === scope.framework)
      if (scope.framework !== undefined && markup.length > 0 && !named)
        throw new RegistryError(
          `${reference} has no ${scope.framework} markup: it has ${markup.map(([framework]) => framework).join(", ")}`
        )
      const kept = markup.flatMap(([framework, bases]) =>
        Object.entries(bases)
          .filter(([base]) => fits(scope, framework, base))
          .map(([base, entry]): [string, RegistryFile[]] => [
            `${framework}/${base}`,
            entry.files,
          ])
      )
      // Only a base can leave markup out now: its framework is there, or every one is asked for.
      if (markup.length > 0 && kept.length === 0)
        throw new RegistryError(
          named
            ? `${reference} has no ${scope.framework} base ${scope.base}: it has ${Object.keys(named[1]).join(", ")}`
            : `${reference} has no base ${scope.base}: it has ${markup.map(([framework, bases]) => `${framework} ${Object.keys(bases).join(", ")}`).join(" · ")}`
        )
      const groups: [string, RegistryFile[]][] = [
        ["styles", item.styles ?? []],
        ["files", item.files ?? []],
        ...kept,
      ]
      return {
        text: json({
          name: item.name,
          version: item.version,
          files: groups.flatMap(([group, files]) =>
            files.map((file) => ({
              group,
              installsAt: placeOf(file),
              // The project's own once written: installing leaves the one the project has.
              ...(file.owner === undefined ? {} : { owner: file.owner }),
              content: file.content,
            }))
          ),
        }),
      }
    }
    case "get_add_command": {
      const references = stringsArgument(values, "items", true)!
      const wrong = references.filter(
        (reference) => !REFERENCE_PATTERN.test(reference)
      )
      if (wrong.length > 0)
        throw new ArgumentError(
          `${wrong.join(", ")}: not an item (@namespace/name, or a name for @kirana's)`
        )
      const command = `kirana-style ui add ${references.join(" ")}`
      // `ui add` runs in the app, which in a workspace is not the package it installs into.
      const project = readProject(settings.root)
      const app =
        settings.app === undefined ? project : readProject(settings.app.root)
      const top = workspaceRootOf(app.root)
      const folder = relative(cwd, directory)
      // Vite+ runs what a project installed whichever package manager it has, from any folder.
      if (
        onVitePlus([
          project,
          app,
          ...(top === undefined ? [] : [readProject(top)]),
        ])
      )
        return {
          text: `vp ${folder === "." ? "" : `-C ${word(folder)} `}exec ${command}`,
        }
      return {
        text: `${folder === "." ? "" : `cd ${word(folder)} && `}${runCommand(app.manager, command)}`,
      }
    }
  }
  throw new ArgumentError(
    `no tool ${name}: ${TOOLS.map((tool) => tool.name).join(", ")}`
  )
}

type Message = {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602

const reply = (id: Json, result: Json) => ({ jsonrpc: "2.0", id, result })
const failure = (id: Json, code: number, message: string) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
})

/** A JSON-RPC message's answer, or `undefined` for a notification, which has none. */
export async function handle(
  message: unknown,
  cwd: string,
  options: Options
): Promise<Json | undefined> {
  const { jsonrpc, id, method, params } = (message ?? {}) as Message
  const valid =
    typeof message === "object" &&
    !Array.isArray(message) &&
    jsonrpc === "2.0" &&
    typeof method === "string" &&
    (id === undefined || typeof id === "string" || typeof id === "number")
  if (!valid) {
    const known = typeof id === "string" || typeof id === "number" ? id : null
    return failure(known, INVALID_REQUEST, "not a JSON-RPC 2.0 request")
  }
  // A notification (`notifications/initialized`, `notifications/cancelled` …) is not answered.
  if (id === undefined) return undefined
  const values = (params ?? {}) as Record<string, unknown>
  switch (method) {
    case "initialize": {
      const asked = values.protocolVersion
      return reply(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked as string)
          ? (asked as string)
          : PROTOCOL_VERSIONS[0]!,
        capabilities: { tools: {} },
        serverInfo: {
          name: "kirana-style-ui",
          title: "Kirana UI",
          version: await version(),
        },
        instructions: INSTRUCTIONS,
      })
    }
    case "ping":
      return reply(id, {})
    case "tools/list":
      return reply(id, { tools: TOOLS as unknown as Json })
    case "tools/call": {
      const { name, arguments: given } = values as {
        name?: unknown
        arguments?: unknown
      }
      if (typeof name !== "string" || !TOOLS.some((tool) => tool.name === name))
        return failure(id, INVALID_PARAMS, `no tool ${String(name)}`)
      if (
        given !== undefined &&
        (typeof given !== "object" || given === null || Array.isArray(given))
      )
        return failure(id, INVALID_PARAMS, "arguments is an object")
      let answer: Answer
      try {
        answer = await callTool(
          name,
          (given ?? {}) as Record<string, unknown>,
          cwd,
          options
        )
      } catch (error) {
        // The assistant reads what went wrong and can try again.
        answer = { text: (error as Error).message, isError: true }
      }
      return reply(id, {
        content: [{ type: "text", text: answer.text }],
        ...(answer.isError ? { isError: true } : {}),
      })
    }
  }
  return failure(id, METHOD_NOT_FOUND, `no method ${method}`)
}

/**
 * `kirana-style ui mcp`: answers each line of `input` (stdin) until it ends, then 0; 2 when given
 * an argument. Answers are written as they are ready, so a slow registry holds up no other call.
 */
export async function runMcp(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options,
  input: AsyncIterable<string | Uint8Array> = process.stdin
): Promise<number> {
  const parsed = parseArgs("mcp", args, [])
  if (typeof parsed === "string" || parsed.rest.length > 0) {
    write(
      `${typeof parsed === "string" ? parsed : "kirana-style ui mcp takes no arguments"}\n`
    )
    return 2
  }
  const pending: Promise<void>[] = []
  const answer = (line: string) => {
    if (line.trim() === "") return
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      write(`${JSON.stringify(failure(null, PARSE_ERROR, "not JSON"))}\n`)
      return
    }
    pending.push(
      handle(message, cwd, options).then((result) => {
        if (result !== undefined) write(`${JSON.stringify(result)}\n`)
      })
    )
  }
  const decoder = new TextDecoder()
  let buffered = ""
  for await (const chunk of input) {
    buffered +=
      typeof chunk === "string"
        ? chunk
        : decoder.decode(chunk, { stream: true })
    const lines = buffered.split("\n")
    buffered = lines.pop()!
    for (const line of lines) answer(line)
  }
  answer(buffered + decoder.decode())
  await Promise.all(pending)
  return 0
}
