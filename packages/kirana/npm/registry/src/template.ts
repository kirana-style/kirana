/**
 * `kirana-style ui init --template <name> [directory]` (KRN-DX-029, D-111): a new project, from one
 * of Kirana's examples (the ones its CI installs and builds, as the release being run has them), a
 * registry's template (`@acme/vite-react--turbo`, listed in the registry's `templates/index.json`),
 * or a template's archive by URL. An archive is read once, as `giget` reads one (no clone); a
 * template's then names its package manager where it asks, is installed, and says which folder
 * `init` goes on in.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { gunzipSync } from "node:zlib"

import { runOf } from "./add.ts"
import type { Options } from "./command.ts"
import {
  DEFAULT_TIMEOUT,
  expandHeaders,
  fetchBytes,
  fetchJson,
  locate,
  parseReference,
  registryOf,
  RegistryError,
} from "./read.ts"
import type { Io } from "./read.ts"
import {
  REFERENCE_PATTERN,
  TEMPLATE_MANAGERS,
  TEMPLATE_OPTION,
  TEMPLATE_REFERENCE_PATTERN,
  TEMPLATES_SCHEMA,
} from "./schema.ts"
import { loadSettings } from "./settings.ts"
import type { TemplateEntry, Templates } from "./types.ts"
import { validate } from "./validate.ts"
import { version as release } from "./version.ts"

/** Kirana's source at a release, as GitHub serves a tag. */
export const SOURCE =
  "https://codeload.github.com/kirana-style/kirana/tar.gz/refs/tags/v{version}"

const EXAMPLES = "packages/kirana/examples/"

/** Every file in a tar archive, by its path; pax headers give the long paths GitHub writes. */
export function untar(archive: Uint8Array): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>()
  const text = (from: number, length: number) =>
    new TextDecoder()
      .decode(archive.subarray(from, from + length))
      .replace(/\0.*$/s, "")
  let longPath: string | undefined
  for (let at = 0; at + 512 <= archive.length;) {
    const name = text(at, 100)
    if (name === "") break
    const size = Number.parseInt(text(at + 124, 12).trim(), 8)
    const type = text(at + 156, 1)
    const prefix = text(at + 345, 155)
    const body = archive.subarray(at + 512, at + 512 + size)
    if (type === "x") {
      // "<length> path=<value>\n" records; only the path is read.
      longPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(
        new TextDecoder().decode(body)
      )?.[1]
    } else {
      if (type === "0" || type === "")
        files.set(longPath ?? (prefix ? `${prefix}/${name}` : name), body)
      longPath = undefined
    }
    at += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

/** The example's files, from the release's source archive, by their path in the example. */
export async function fetchExample(
  example: string,
  version: string,
  io: Io = {}
): Promise<Map<string, Uint8Array>> {
  const url = SOURCE.replace("{version}", version)
  let response: Response
  try {
    response = await (io.fetch ?? fetch)(url, {
      signal: AbortSignal.timeout((io.timeout ?? DEFAULT_TIMEOUT) * 4),
    })
  } catch (error) {
    throw new RegistryError(
      `${url}: could not be fetched: ${(error as Error).message}`
    )
  }
  if (!response.ok)
    throw new RegistryError(`${url}: answered ${response.status}`)
  const archive = untar(
    gunzipSync(new Uint8Array(await response.arrayBuffer()))
  )
  const found = new Map<string, Uint8Array>()
  for (const [name, body] of archive) {
    // GitHub roots the archive in `<repository>-<tag>/`.
    const inside = name.slice(name.indexOf("/") + 1)
    if (inside.startsWith(`${EXAMPLES}${example}/`))
      found.set(inside.slice(`${EXAMPLES}${example}/`.length), body)
  }
  if (found.size === 0)
    throw new RegistryError(
      `${example} is not one of Kirana ${version}'s examples (${EXAMPLES} in its repository)`
    )
  return found
}

/**
 * What a folder may already hold for a template to be written into it (KF-170): a clone's `.git`,
 * and what an editor or a coding agent puts in a folder it opens, so that a repository created on
 * GitHub, cloned and opened can take a template in place (`init --template <name> .`).
 */
const KEPT = new Set([
  ".git",
  ".agents",
  ".claude",
  ".codex",
  ".cursor",
  ".gemini",
  ".idea",
  ".vscode",
  ".zed",
  ".DS_Store",
])

/**
 * Writes the files into `directory`, which must be new or hold nothing but `KEPT` entries the files
 * do not write into: never a file of the project's is replaced.
 */
function writeFiles(
  files: ReadonlyMap<string, Uint8Array>,
  directory: string
): void {
  if (existsSync(directory)) {
    const written = new Set([...files.keys()].map((name) => name.split("/")[0]))
    const blocking = readdirSync(directory)
      .filter((entry) => !KEPT.has(entry) || written.has(entry))
      .sort()
    if (blocking.length > 0)
      throw new RegistryError(
        `${directory} is not empty (it holds ${blocking.join(", ")}): name a new directory`
      )
  }
  for (const [name, body] of files) {
    const file = path.join(directory, name)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, body)
  }
}

const readManifest = (body: Uint8Array) =>
  JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>

const manifestBytes = (manifest: Record<string, unknown>) =>
  new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`)

/**
 * Writes the example into `directory`, which must be new or empty: its `package.json` named after
 * the directory, every `@kirana-style/*` package and `kirana-style` at `version`, and the examples
 * runner's own key dropped.
 */
export function writeExample(
  files: ReadonlyMap<string, Uint8Array>,
  directory: string,
  version: string
): void {
  const written = new Map(files)
  const body = files.get("package.json")
  if (body !== undefined) {
    const manifest = readManifest(body)
    manifest.name = path.basename(directory)
    delete manifest["kirana-example"]
    for (const field of ["dependencies", "devDependencies"])
      for (const dependency of Object.keys(
        (manifest[field] ?? {}) as Record<string, string>
      ))
        if (
          dependency === "kirana-style" ||
          dependency.startsWith("@kirana-style/")
        )
          (manifest[field] as Record<string, string>)[dependency] = version
    written.set("package.json", manifestBytes(manifest))
  }
  writeFiles(written, directory)
}

/** What a template's root `package.json` writes for `packageManager` to be the one running `init`. */
export const PACKAGE_MANAGER = "{packageManager}"

/** A package manager a template's archive is for, and `init` can install it with. */
type Manager = (typeof TEMPLATE_MANAGERS)[number]

/**
 * How each package manager runs a script (`run`), a binary the project installed (`exec`), and a
 * package without installing it (`dlx`, as `init --template` is run): what a template's
 * `{run}`, `{exec}` and `{dlx}` become (KF-153).
 */
const COMMANDS: Record<Manager, Record<"run" | "exec" | "dlx", string>> = {
  npm: { run: "npm run ", exec: "npx ", dlx: "npx " },
  pnpm: { run: "pnpm ", exec: "pnpm exec ", dlx: "pnpm dlx " },
  yarn: { run: "yarn ", exec: "yarn ", dlx: "yarn dlx " },
  bun: { run: "bun run ", exec: "bunx ", dlx: "bunx " },
  deno: {
    run: "deno task ",
    exec: "deno run -A npm:",
    dlx: "deno run -A npm:",
  },
}

/** The runners, as a sentence names them. */
const RUNNER_NAMES = Object.values(COMMANDS)
  .map(({ dlx }) => dlx.trim())
  .join(", ")
  .replace(/, (?!.*, )/, " or ")

/** What `globalThis` has of Deno's namespace when Deno runs this: its version. */
type DenoRuntime = { version: { deno: string } }

/**
 * The package manager running this, and its version: from the user agent npx, pnpm dlx, yarn dlx,
 * bunx and `deno run npm:` set, else Deno itself when it runs this without one (KF-150).
 */
export function runningManager(
  env: Readonly<Record<string, string | undefined>>,
  deno = (globalThis as { Deno?: DenoRuntime }).Deno
): { name: Manager; version: string } | undefined {
  const match = new RegExp(`^(${TEMPLATE_MANAGERS.join("|")})/(\\d\\S*)`).exec(
    env.npm_config_user_agent ?? ""
  )
  if (match) return { name: match[1] as Manager, version: match[2]! }
  return deno && { name: "deno", version: deno.version.deno }
}

/** A word as a POSIX shell reads it back: quoted when it holds anything but plain characters. */
const shellWord = (word: string) =>
  /^[\w@%+=:,./{}-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`

/**
 * Whether pnpm left build scripts nobody approved in this install: the `ignoredBuilds` of
 * `node_modules/.modules.yaml`, which pnpm writes as JSON and `pnpm approve-builds` reads. No such
 * file, or one pnpm did not write so, says nothing.
 */
function ignoredBuilds(directory: string): boolean {
  try {
    const { ignoredBuilds: ignored } = JSON.parse(
      readFileSync(
        path.join(directory, "node_modules", ".modules.yaml"),
        "utf8"
      )
    ) as { ignoredBuilds?: unknown }
    return Array.isArray(ignored) && ignored.length > 0
  } catch {
    return false
  }
}

/**
 * A template's text with `{manager}`, `{run}`, `{exec}` and `{dlx}` in the package manager's own
 * spelling (KF-153): `{run} dev` is `pnpm dev` under pnpm and `deno task dev` under Deno. The space
 * after a placeholder is the command's, so `{exec} kirana-style` is `deno run -A npm:kirana-style`.
 * `{name}` is the project's name, as its `package.json` gets it (KF-173): `# {name}` titles a README.
 */
export function substitute(
  text: string,
  manager: Manager,
  project?: string
): string {
  return text.replace(
    /\{(manager|run|exec|dlx|name)\}( ?)/g,
    (
      found: string,
      name: "manager" | "run" | "exec" | "dlx" | "name",
      space: string
    ) =>
      name === "name"
        ? project === undefined
          ? found
          : `${project}${space}`
        : name === "manager"
          ? `${manager}${space}`
          : space === ""
            ? COMMANDS[manager][name].trimEnd()
            : COMMANDS[manager][name]
  )
}

/**
 * What to run once the template's install failed (KF-150): the install again in its folder, after
 * `pnpm approve-builds` where pnpm stopped at build scripts nobody approved, then `init` without the
 * template, in the folder it goes on in, with the same flags and release, by the runner that started
 * it.
 */
async function goOn(
  manager: Manager,
  running: Manager,
  directory: string,
  project: string | undefined,
  again: readonly string[]
): Promise<string> {
  const ignored = manager === "pnpm" && ignoredBuilds(directory)
  const steps = [
    `cd ${shellWord(directory)}`,
    ...(ignored ? ["pnpm approve-builds"] : []),
    `${manager} install`,
    ...(project === undefined ? [] : [`cd ${shellWord(project)}`]),
    [
      `${COMMANDS[running].dlx}@kirana-style/registry@${await release()} init`,
      ...again.map(shellWord),
    ].join(" "),
  ]
  return `${
    ignored
      ? "pnpm ignored build scripts nobody approved: pnpm approve-builds picks those that may run\n"
      : ""
  }to go on: ${steps.join(" && ")}`
}

/**
 * A template's files from its archive, a gzipped tar: everything under the archive's top folder, which
 * is left out as `giget` and `npm pack` leave it out. A path that would leave the project stops it.
 */
export function unpack(
  archive: Uint8Array,
  source: string
): Map<string, Uint8Array> {
  let tar: Uint8Array
  try {
    tar = gunzipSync(archive)
  } catch {
    throw new RegistryError(`${source}: is not a gzipped tar archive`)
  }
  const files = new Map<string, Uint8Array>()
  for (const [name, body] of untar(tar)) {
    const slash = name.indexOf("/")
    if (slash < 0) continue
    const inside = name.slice(slash + 1)
    if (/(^|\/)\.\.(\/|$)|^\//.test(inside))
      throw new RegistryError(
        `${source}: holds ${inside}, a path outside the project`
      )
    files.set(inside, body)
  }
  if (files.size === 0)
    throw new RegistryError(`${source}: holds no file under a top folder`)
  return files
}

/**
 * What `init` reads of a template before it is written (KF-134): the template as asked, the packages
 * its app lists, and for a registry's template its entry and the others its index lists.
 */
export type Unpacked = {
  template: string
  listed: Readonly<Record<string, string>>
  entry?: TemplateEntry
  index?: { namespace: string; templates: readonly TemplateEntry[] }
  /** The items the template's files import, from `kirana-template.items` (KF-174). */
  items?: readonly string[]
}

/**
 * What `init --template` goes on with: the folder it goes on in, and the items the template asks
 * for, which `init` adds with the design system (KF-174). A registry's template names its items in
 * its registry's namespace; an archive's are left bare, for the design system's registry.
 */
export type Started = { directory: string; items: readonly string[] }

/** An option a template's archive declares: what it is called, and the files it writes (KF-180). */
type TemplateOption = { title: string; description?: string; files: string[] }

/**
 * Whether `kirana-template.options` is what it must be: options by name, each with a title, perhaps
 * a description, and the archive's files it writes, at least one.
 */
function isOptions(
  declared: unknown,
  files: ReadonlyMap<string, Uint8Array>
): declared is Record<string, TemplateOption> {
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value)
  return (
    isObject(declared) &&
    Object.entries(declared).every(
      ([name, option]) =>
        TEMPLATE_OPTION.test(name) &&
        isObject(option) &&
        Object.keys(option).every((key) =>
          ["title", "description", "files"].includes(key)
        ) &&
        typeof option.title === "string" &&
        option.title !== "" &&
        ["string", "undefined"].includes(typeof option.description) &&
        Array.isArray(option.files) &&
        option.files.length > 0 &&
        option.files.every(
          (file) => typeof file === "string" && files.has(file)
        )
    )
  )
}

/** Checks a template before it is written, stopping `init` with a `RegistryError` (KF-134). */
export type Vet = (unpacked: Unpacked) => Promise<void>

/** The packages a manifest lists, development ones included; none without a manifest. */
function listedIn(body: Uint8Array | undefined): Record<string, string> {
  const manifest = (body === undefined ? {} : readManifest(body)) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  return { ...manifest.dependencies, ...manifest.devDependencies }
}

/** Where a registry's template is: its archive, for this package manager, from `templates/index.json`. */
async function locateTemplate(
  reference: string,
  start: string,
  registries: Readonly<Record<string, string>>,
  manager: Manager,
  env: Readonly<Record<string, string | undefined>>,
  options: Options
): Promise<{
  url: URL
  headers: Record<string, string>
  entry: TemplateEntry
  index: NonNullable<Unpacked["index"]>
}> {
  const settings = await loadSettings(start, options.load)
  const known = new Map(settings.registries)
  for (const [namespace, template] of Object.entries(registries))
    known.set(namespace, { namespace, template, headers: {} })
  const { namespace, name } = parseReference(reference)
  const registry = registryOf(namespace, { ...settings, registries: known })
  // Beside the registry's index: the document its template names `templates/index`.
  const index = locate(registry.template, "templates/index", settings.root)
  const headers = expandHeaders(registry, env)
  const document = await fetchJson(index, headers, options)
  const problems = validate(document, TEMPLATES_SCHEMA)
  if (problems.length > 0)
    throw new RegistryError(
      problems
        .map(
          (problem) =>
            `${index.href}: ${problem.pointer || "/"} ${problem.message}`
        )
        .join("\n")
    )
  const { templates } = document as Templates
  const entry = templates.find((candidate) => candidate.name === name)
  if (!entry)
    throw new RegistryError(
      `${reference} is not one of the ${templates.length} templates ${index.href} lists`
    )
  const file = entry.files?.[manager] ?? entry.file
  if (file === undefined)
    throw new RegistryError(
      `${reference} has no archive for ${manager}: ${index.href} has one for ${Object.keys(entry.files!).join(", ")}`
    )
  return {
    url: new URL(file, index),
    headers,
    entry,
    index: { namespace, templates },
  }
}

/**
 * Starts the project `init --template` sets up, and gives the folder `init` goes on in. A Kirana
 * example is written as `writeExample` writes it. A registry's template or an archive's URL is
 * unpacked into the new directory; its root `package.json` takes the directory's name, the package
 * manager running this where `packageManager` is `{packageManager}`, and loses `kirana-template`,
 * whose `project` names the folder `init` goes on in (the root by default, `apps/web` in a
 * workspace), and `items` the registry's items its files import, which `init` adds with the design
 * system (KF-174), and `options` the files written only when `asked` (`--with`) names them (KF-180);
 * then the template is installed with that package manager. `vet` reads each template before
 * anything is written (KF-134). A failed install says how to go on, with `again`, the flags `init`
 * passes on (KF-150).
 */
export async function startTemplate(
  template: string,
  named: string | undefined,
  start: string,
  registries: Readonly<Record<string, string>>,
  write: (text: string) => void,
  options: Options,
  vet: Vet,
  again: readonly string[] = [],
  asked: readonly string[] = []
): Promise<Started> {
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(template)) {
    if (asked.length > 0)
      throw new RegistryError(
        `${template}: Kirana's examples have no options, so nothing takes --with ${asked.join(",")}`
      )
    const current = await release()
    const directory = path.resolve(start, named ?? template)
    const example = await fetchExample(template, current, options)
    await vet({ template, listed: listedIn(example.get("package.json")) })
    writeExample(example, directory, current)
    write(`template: Kirana ${current}'s ${template} in ${directory}\n`)
    return { directory, items: [] }
  }
  const env = options.env ?? process.env
  const running = runningManager(env)
  let url: URL
  let headers: Record<string, string> = {}
  let fallback: string
  let listing: Pick<Unpacked, "entry" | "index"> = {}
  if (template.startsWith("@")) {
    if (!TEMPLATE_REFERENCE_PATTERN.test(template))
      throw new RegistryError(
        `${template}: a registry's template is @namespace/name`
      )
    let entry: TemplateEntry
    let index: NonNullable<Unpacked["index"]>
    ;({ url, headers, entry, index } = await locateTemplate(
      template,
      start,
      registries,
      running?.name ?? "npm",
      env,
      options
    ))
    listing = { entry, index }
    fallback = parseReference(template).name
  } else {
    url = locate(template, "", start)
    fallback = path.posix.basename(url.pathname).replace(/\.(tgz|tar\.gz)$/, "")
  }
  const directory = path.resolve(start, named ?? fallback)
  const files = unpack(
    await fetchBytes(url, headers, {
      ...options,
      timeout: (options.timeout ?? DEFAULT_TIMEOUT) * 4,
    }),
    url.href
  )
  const body = files.get("package.json")
  if (body === undefined)
    throw new RegistryError(`${url.href}: has no package.json at its root`)
  let manifest: Record<string, unknown>
  try {
    manifest = readManifest(body)
  } catch (error) {
    throw new RegistryError(
      `${url.href}: its package.json is not JSON: ${(error as Error).message}`
    )
  }
  const project = (manifest["kirana-template"] as { project?: unknown })
    ?.project
  if (
    project !== undefined &&
    !files.has(path.posix.join(String(project), "package.json"))
  )
    throw new RegistryError(
      `${url.href}: kirana-template.project in its package.json is ${JSON.stringify(project)}, not a folder of it with a package.json`
    )
  // The files whose text names the package manager's commands or the project: its README unless it
  // lists them.
  const listed = (manifest["kirana-template"] as { substitute?: unknown })
    ?.substitute
  if (
    listed !== undefined &&
    !(
      Array.isArray(listed) &&
      listed.every((name) => typeof name === "string" && files.has(name))
    )
  )
    throw new RegistryError(
      `${url.href}: kirana-template.substitute in its package.json is ${JSON.stringify(listed)}, not a list of its files`
    )
  // The items its files import, added by `init` once the design system is planned (KF-174).
  const itemized = (manifest["kirana-template"] as { items?: unknown })?.items
  if (
    itemized !== undefined &&
    !(
      Array.isArray(itemized) &&
      itemized.every(
        (name) => typeof name === "string" && REFERENCE_PATTERN.test(name)
      )
    )
  )
    throw new RegistryError(
      `${url.href}: kirana-template.items in its package.json is ${JSON.stringify(itemized)}, not a list of items`
    )
  // The files written only when `--with` asks for their option (KF-180).
  const declared = (manifest["kirana-template"] as { options?: unknown })
    ?.options
  if (declared !== undefined && !isOptions(declared, files))
    throw new RegistryError(
      `${url.href}: kirana-template.options in its package.json is ${JSON.stringify(declared)}, not options by name, each with a title and the files of the template it writes`
    )
  const optional = declared ?? {}
  const unknown = asked.filter((name) => !Object.hasOwn(optional, name))
  if (unknown.length > 0)
    throw new RegistryError(
      `${url.href}: has no option ${unknown.join(", ")}: ${
        Object.keys(optional).length === 0
          ? "it declares none"
          : `its options are ${Object.keys(optional).join(", ")}`
      }`
    )
  const chosen = new Set(asked.flatMap((name) => optional[name]!.files))
  for (const [name, option] of Object.entries(optional))
    if (!asked.includes(name))
      for (const file of option.files) if (!chosen.has(file)) files.delete(file)
  const home = template.startsWith("@")
    ? parseReference(template).namespace
    : undefined
  const items = ((itemized as string[] | undefined) ?? []).map((name) =>
    home === undefined || name.startsWith("@") ? name : `${home}/${name}`
  )
  delete manifest["kirana-template"]
  manifest.name = path.basename(directory)
  if (manifest.packageManager === PACKAGE_MANAGER) {
    if (!running)
      throw new RegistryError(
        `${url.href}: names the package manager running kirana-style (${PACKAGE_MANAGER}), which says nothing of itself: run it with ${RUNNER_NAMES}`
      )
    manifest.packageManager = `${running.name}@${running.version}`
  }
  // The app's packages: in a workspace, those of the folder `init` goes on in.
  await vet({
    template,
    listed: listedIn(
      project === undefined
        ? body
        : files.get(path.posix.join(String(project), "package.json"))
    ),
    ...listing,
    ...(items.length === 0 ? {} : { items }),
  })
  // The package manager the template names, else the one running this.
  const manager =
    TEMPLATE_MANAGERS.find((name) =>
      String(manifest.packageManager).startsWith(`${name}@`)
    ) ??
    running?.name ??
    "npm"
  // An option's files name the package manager's commands as the README does (KF-180).
  for (const name of new Set([
    ...((listed as string[] | undefined) ?? ["README.md"]),
    ...chosen,
  ])) {
    const text = files.get(name)
    if (text !== undefined)
      files.set(
        name,
        new TextEncoder().encode(
          substitute(
            new TextDecoder().decode(text),
            manager,
            manifest.name as string
          )
        )
      )
  }
  files.set("package.json", manifestBytes(manifest))
  writeFiles(files, directory)
  write(
    `template: ${template === url.href ? "" : `${template} from `}${url.href} in ${directory}\n`
  )
  for (const name of asked)
    write(`template: with ${name}, ${optional[name]!.files.join(", ")}\n`)
  const install = `${manager} install`
  write(`packages: ${install}\n`)
  if (runOf(options)(install, directory) !== 0)
    throw new RegistryError(
      `${install} failed: the template is in ${directory}, Kirana is not set up in it\n${await goOn(
        manager,
        running?.name ?? "npm",
        directory,
        project === undefined ? undefined : String(project),
        again
      )}`
    )
  if (project === undefined) return { directory, items }
  write(`template: init goes on in ${project}\n`)
  return { directory: path.join(directory, String(project)), items }
}
