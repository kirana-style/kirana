/**
 * `@kirana-style/registry`: the commands `kirana-style ui` runs (KRN-DX-020, D-103) and the component
 * registry's format (D-107), with its schemas, its types and the checks that read them. The CLI
 * resolves this package from the project and calls `main` with the arguments after `ui`.
 */
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"

import { runAdd } from "./add.ts"
import { runBuild } from "./build.ts"
import { runInit } from "./init.ts"
import { INSTALLED_FLAGS, INSTALLED_VALUES, runInstalled } from "./installed.ts"
import { runMcp } from "./mcp.ts"
import { runDiff, runOutdated } from "./status.ts"
import { runPreset } from "./preset.ts"
import { runRemove, runUpdate } from "./update.ts"
import { version } from "./version.ts"
import { check } from "./check.ts"
import type { Kind } from "./check.ts"
import { failureLine, isSettingsError, parseArgs } from "./command.ts"
import type { Options } from "./command.ts"
import {
  expectation,
  fetchJson,
  fetchReference,
  RegistryError,
} from "./read.ts"
import { REFERENCE_PATTERN } from "./schema.ts"
import { runSearch } from "./search.ts"
import { loadSettings } from "./settings.ts"
import type { Settings } from "./settings.ts"
import { expandItem } from "./share.ts"
import type { Index, ItemDocument } from "./types.ts"
import { runView } from "./view.ts"

export { check, hashOf, kindOf } from "./check.ts"
export type { Kind } from "./check.ts"
export type { Failure, Options, Run } from "./command.ts"
export { changedInPlace, isOutdated, statusOf } from "./status.ts"
export type { FileStatus, ItemStatus } from "./status.ts"
export {
  installPackages,
  missingPackages,
  place,
  placeOf,
  plan,
  planItem,
  record,
  writePlaced,
} from "./add.ts"
export type { Placed, Planned } from "./add.ts"
export {
  buildRegistry,
  importsOf,
  installedFrom,
  packageOf,
  sourcePlace,
  versionsFrom,
} from "./build.ts"
export type {
  Built,
  Combination,
  Installed,
  SourceBase,
  SourceFile,
  SourceItem,
  SourceRegistry,
  Versions,
} from "./build.ts"
export { iconPackages, inlineNames, resolveIcons } from "./icons.ts"
export { checkInstalled, installedLine } from "./installed.ts"
export type {
  InstalledOptions,
  InstalledProblem,
  InstalledReport,
  InstalledWhere,
} from "./installed.ts"
export { fetchInlineIcons } from "./inline-icons.ts"
export type { InlineIcon } from "./inline-icons.ts"
export { LOCKFILE, readLockfile, writeLockfile } from "./lockfile.ts"
export {
  attributesOf,
  decodePreset,
  documentOf,
  setUi,
  settingsOf,
  withAttributes,
} from "./preset.ts"
export { aliasDirectory, frameworkOf, readProject } from "./project.ts"
export type { Project } from "./project.ts"
export {
  FILE_TYPES,
  FRAMEWORKS,
  INDEX_SCHEMA,
  ITEM_SCHEMA,
  ITEM_TYPES,
  LOCKFILE_SCHEMA,
  NAMESPACE_PATTERN,
  ALIASED_TYPES,
  ICON_LIBRARIES,
  REFERENCE_PATTERN,
  SETTINGS_SCHEMA,
  TEMPLATE_MANAGERS,
  TEMPLATES_SCHEMA,
} from "./schema.ts"
export type { Schema } from "./schema.ts"
export { matches } from "./search.ts"
export type { Result } from "./search.ts"
export {
  DEFAULT_TIMEOUT,
  expandHeaders,
  fetchBytes,
  fetchJson,
  fetchReference,
  locate,
  parseReference,
  read,
  registryOf,
  RegistryError,
} from "./read.ts"
export type { Io } from "./read.ts"
export {
  DEFAULT_ALIASES,
  KIRANA_REGISTRY,
  loadSettings,
  SettingsError,
} from "./settings.ts"
export type { AliasedType, ImportFile, Registry, Settings } from "./settings.ts"
export { expandItem, shareItem } from "./share.ts"
export type * from "./types.ts"
export { validate } from "./validate.ts"
export type { Problem } from "./validate.ts"

/** Each command `kirana-style ui` runs: how it is written, and its help, line by line. */
const COMMANDS: readonly (readonly [string, readonly string[]])[] = [
  [
    "init",
    [
      "set a project up for a registry: Kirana where it is missing, the ui settings",
      "(--framework, --base, else the registry index's defaultBase for the",
      "framework; --registry @namespace=<template>), and the registry's",
      "design system (--design <item>) installed and wired in; --template <name>",
      "[directory] starts a new project from one of Kirana's examples, a",
      "registry's template (@namespace/name) or a template's archive (a URL),",
      "installed with the package manager running it, --with <option,…> adding",
      "the files of the template's options it names; --preset <code> sets its",
      "design (--framework and --base, and a template's framework, must agree",
      "with its code), --all-designs (ui.allDesigns) keeps every other",
      "design installed too; --pointer (data-pointer on <html>: buttons get the",
      'pointer cursor) and --rtl (dir="rtl" on <html>, and the registry\'s',
      "direction provider installed and put around the app, or named in a step",
      "by hand), --no-pointer and --no-rtl take them off; --workspace <package>",
      "(from the workspace's root, as packages/ui) makes that package the",
      "project ui installs into, named in the app's ui.workspace; --dry-run,",
      "--overwrite, --allow-newer, --no-check, --no-format;",
      "in a project set up already, --base <base> switches its base, every",
      "installed item placed again for it",
    ],
  ],
  [
    "add <item…>",
    [
      "install items and every item they need: files at the project's aliases",
      "(ui.aliases, through tsconfig.json's paths), packages with its package",
      "manager, each recorded in kirana-style.lock.json; in an app whose",
      "ui.workspace names a package, into that package; an item only needed,",
      "installed as its registry has it, is left as it is; a file the project",
      "changed stops it, unless --overwrite replaces it or --keep leaves it;",
      "--dry-run, --allow-newer, --no-check, --no-format",
    ],
  ],
  [
    "outdated [item…]",
    [
      "the installed items behind their registries: a new version, or files changed",
    ],
  ],
  [
    "diff [item…]",
    [
      "each installed file the registry or the project changed, as lines between",
      "the project's and what installing it now would write",
    ],
  ],
  [
    "update [item…]",
    [
      "write what the registry changed since install, keep what the project changed;",
      "a file both changed stops it (--overwrite takes the registry's); --dry-run,",
      "--allow-newer, --no-check, --no-format",
    ],
  ],
  [
    "remove <item…>",
    [
      "delete the files the project left as installed, unless another item needs",
      "it; --dry-run",
    ],
  ],
  [
    "preset <code>",
    [
      "change the project's design: the code read with its design system's layouts,",
      "ui.design and <html>'s attributes set, every item placed again for it;",
      "--pointer, --rtl, --no-pointer, --no-rtl as init's; --dry-run, --overwrite,",
      "--allow-newer, --no-check, --no-format",
    ],
  ],
  [
    "view <item…>",
    [
      "what an item is: its frameworks and bases, files, styles and dependencies",
      "(@acme/card, or button for @kirana's); --json prints the items as read",
    ],
  ],
  [
    "search [query]",
    [
      "the items of every registry's index whose name, title or description holds",
      "the query; --registry <namespace> (repeatable) searches only those, --json",
    ],
  ],
  [
    "validate <document…>",
    [
      "check registry items, indexes and lockfiles: their schema, and every file's",
      "hash; a document is a file, a URL, or an item of the project's registries",
      "(@acme/card, button for @kirana's, @acme/index for an index); --installed",
      "also checks the valid items as ui add installs them, as build's does",
    ],
  ],
  [
    "build [registry.json]",
    [
      "build a registry from its source: each item's files read, their imports",
      "between the registry's files written as an installed project names them,",
      "their packages and the items they need found, hashed and checked, into",
      "--out <dir> (public/r): one document per item and index.json; --share",
      "writes what several bases share once, for projects whose Kirana knows it;",
      "--installed also compiles each item as ui add installs it, on each framework",
      "and base and each design its flattenings give, with the items it needs and the",
      "design system, an error stopping the build: --item <name> and",
      "--on <framework[/base]> (repeatable) limit it, --as-written checks the",
      "files as written alone, --namespace <@ns> is the one its items name",
      "each other by",
    ],
  ],
  [
    "mcp",
    [
      "a Model Context Protocol server over stdio for AI assistants: the project's",
      "registries, searching and viewing items, their files and the add command",
    ],
  ],
]

/** What every command that writes scripts takes. */
const NO_CHECK =
  "--no-check skips the kirana-style check a command runs on the scripts it wrote."

/**
 * What `init`, `add`, `update` and `preset` take, which run the project's formatter on what they
 * wrote.
 */
const NO_FORMAT =
  "--no-format skips the project's formatter, which init, add, update and preset run on what they wrote."

/** What the same commands take where an item is built for a later Kirana than the project's. */
const NEWER =
  "--allow-newer writes an item built for a later Kirana than the project's, which stops them otherwise."

const USAGE = `Usage: kirana-style ui <command>
       npx @kirana-style/registry <command>   (where no project has the package yet)

Commands in this release:
${COMMANDS.map(
  ([command, help]) =>
    `  ${command.padEnd(23)}${help.join(`\n${" ".repeat(25)}`)}\n`
).join("")}
${NO_CHECK}
${NO_FORMAT}
${NEWER}

\`kirana-style ui <command> --help\` prints one command's help.
`

/** One command's help, for `kirana-style ui <command> --help`. */
function helpOf(name: string): string | undefined {
  const found = COMMANDS.find(([command]) => command.split(" ")[0] === name)
  if (found === undefined) return undefined
  const [command, help] = found
  const checks = help.some((line) => line.includes("--no-check"))
  const formats = help.some((line) => line.includes("--no-format"))
  return `Usage: kirana-style ui ${command}\n\n${help.join("\n")}\n${checks ? `\n${NO_CHECK}\n` : ""}${formats ? `${NO_FORMAT}\n${NEWER}\n` : ""}`
}

/**
 * A document to validate and its JSON: a URL is fetched as it is; a file is read; a registry
 * reference (`@acme/card`) is fetched with its registry's headers, when no file has that name.
 */
async function documentOf(
  target: string,
  cwd: string,
  settings: () => Promise<Settings>,
  options: Options
): Promise<{ document: unknown; reference?: string }> {
  if (/^(https?|file):/i.test(target))
    return { document: await fetchJson(new URL(target), {}, options) }
  const file = path.resolve(cwd, target)
  if (!existsSync(file) && REFERENCE_PATTERN.test(target)) {
    const { document } = await fetchReference(target, await settings(), options)
    return { document, reference: target }
  }
  try {
    return { document: JSON.parse(await readFile(file, "utf8")) }
  } catch (error) {
    throw new RegistryError((error as Error).message.split("\n")[0]!)
  }
}

/**
 * `validate <document…>`: each document's kind, or every problem with it, and for a reference
 * whether it is what was asked for; with `--installed` (or `--item`, `--on`), the items among valid
 * documents checked as `ui add` installs them, the index's `requires` read for their bases. Exit 1
 * when one has a problem, cannot be read or has an error as installed, 2 without a document, for an
 * unknown option or when the project's `ui` settings cannot be used.
 */
async function runValidate(
  args: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options
): Promise<number> {
  const parsed = parseArgs("validate", args, INSTALLED_FLAGS, INSTALLED_VALUES)
  if (typeof parsed === "string") {
    write(`${parsed}\n`)
    return 2
  }
  const targets = parsed.rest
  if (targets.length === 0) {
    write("kirana-style ui validate needs at least one document\n")
    return 2
  }
  let loaded: Promise<Settings> | undefined
  const settings = () => (loaded ??= loadSettings(cwd, options.load))
  let failed = false
  const documents: { kind: Kind; document: unknown }[] = []
  for (const target of targets) {
    let found: { document: unknown; reference?: string }
    try {
      found = await documentOf(target, cwd, settings, options)
    } catch (error) {
      if (isSettingsError(error)) {
        write(`${(error as Error).message}\n`)
        return 2
      }
      // A URL's own failure already names it.
      write(
        failureLine({ document: target, message: (error as Error).message })
      )
      failed = true
      continue
    }
    const { kind, problems } = check(found.document)
    const wrong =
      found.reference === undefined
        ? undefined
        : expectation(found.reference, found.document, kind)
    if (wrong !== undefined) problems.unshift({ pointer: "", message: wrong })
    if (problems.length === 0) write(`${target}: a valid ${kind}\n`)
    for (const problem of problems)
      write(`${target}: ${problem.pointer || "/"} ${problem.message}\n`)
    failed ||= problems.length > 0
    documents.push({ kind, document: found.document })
  }
  if (failed) return 1
  const index = documents.find(({ kind }) => kind === "index")?.document as
    | Index
    | undefined
  const errors = await runInstalled(
    parsed,
    documents
      .filter(({ kind }) => kind === "item")
      .map(({ document }) => expandItem(document as ItemDocument)),
    { root: cwd, requires: index?.requires },
    write
  )
  return errors > 0 ? 1 : 0
}

/** `kirana-style ui <argv…>`: returns the exit code (0, 1 for findings, 2 for a malformed command). */
export async function main(
  argv: readonly string[],
  cwd: string,
  write: (text: string) => void,
  options: Options = {}
): Promise<number> {
  const [command, ...rest] = argv
  if (command === undefined || ["help", "--help", "-h"].includes(command)) {
    write(USAGE)
    return 0
  }
  if (command === "--version" || command === "-v") {
    write(`@kirana-style/registry ${await version()}\n`)
    return 0
  }
  const help = helpOf(command)
  if (
    help !== undefined &&
    rest.some((arg) => arg === "--help" || arg === "-h")
  ) {
    write(help)
    return 0
  }
  // A server's output is its protocol, and `--json`'s one document.
  if (command === "mcp") return runMcp(rest, cwd, write, options)
  const told = new Set<string>()
  const noting: Options = rest.includes("--json")
    ? options
    : {
        ...options,
        // Once for the documents it is true of: `outdated` reads every installed item.
        note: (document, what) => {
          if (!told.has(what)) write(`${document}: ${what}\n`)
          told.add(what)
        },
      }
  if (command === "validate") return runValidate(rest, cwd, write, noting)
  if (command === "view") return runView(rest, cwd, write, noting)
  if (command === "add") return runAdd(rest, cwd, write, noting)
  if (command === "init") return runInit(rest, cwd, write, noting)
  if (command === "outdated") return runOutdated(rest, cwd, write, noting)
  if (command === "diff") return runDiff(rest, cwd, write, noting)
  if (command === "update") return runUpdate(rest, cwd, write, noting)
  if (command === "remove") return runRemove(rest, cwd, write, noting)
  if (command === "preset") return runPreset(rest, cwd, write, noting)
  if (command === "search") return runSearch(rest, cwd, write, noting)
  if (command === "build") return runBuild(rest, cwd, write)
  write(`kirana-style ui: unknown command ${command}\n\n${USAGE}`)
  return 2
}
