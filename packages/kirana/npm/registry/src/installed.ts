/**
 * A registry's items checked as `ui add` installs them (KRN-DX-034, D-110): for each framework and
 * base an item lists, and each design its registry's flattenings install, the files `ui add` would
 * write, with the items they need and the registry's design system, are placed in a project of their
 * own and compiled with `kirana-style check`, as `ui add` checks what it wrote. A key that only
 * another base's build has, which the style modules as written hide, is then the registry's error,
 * found where it builds, and not its reader's at install.
 */
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"

import {
  main as kirana,
  parseDiagnostics,
  position,
} from "@kirana-style/compiler"
import type { Diagnostic } from "@kirana-style/compiler"
import { hashOf } from "@kirana-style/compiler/installed-files"

import {
  designSystemsOf,
  pathArgument,
  place,
  placeOf,
  planFrom,
  readIcons,
  SCRIPT,
} from "./add.ts"
import type { IconSources, Placed, Planned } from "./add.ts"
import type { Parsed } from "./command.ts"
import { readProject } from "./project.ts"
import type { Project } from "./project.ts"
import { parseReference, RegistryError } from "./read.ts"
import { DEFAULT_ALIASES } from "./settings.ts"
import type { Settings } from "./settings.ts"
import type { Framework, Index, Item } from "./types.ts"

/** What `checkInstalled` checks, and where. */
export type InstalledOptions = {
  /**
   * Where the registry builds: the projects are assembled in a folder made under it and removed
   * afterwards, so that the packages their files import resolve from its `node_modules`, as its own
   * build resolves them.
   */
  root: string
  /** The registry's namespace, as its items name one another in full; `@registry` by default. */
  namespace?: string | undefined
  /** Its index's `requires`: a base that needs Solid 2 is checked in a project on Solid 2. */
  requires?: Index["requires"] | undefined
  /** Only these items, by name; every item by default. */
  items?: readonly string[] | undefined
  /** Only these frameworks and bases: `angular` for each of its bases, `angular/uisdk` for one. */
  combinations?: readonly string[] | undefined
  /**
   * The design system every project has installed, as `ui init` installs it: the registry's first
   * design-system item by default, `false` for none.
   */
  designSystem?: string | false | undefined
  /**
   * `every` (the default): the files as written, every design kept, and each value of each axis an
   * item installed with it is flattened for (`style=nova`), and of each axis it builds files for
   * itself. `written`: the files as written alone, a quicker run.
   */
  designs?: "every" | "written" | undefined
  /** Each item, as its projects are compiled: a long run says how far it is. */
  write?: ((text: string) => void) | undefined
}

/** Where a problem was found: a framework and base (`angular/uisdk`), and its designs. */
export type InstalledWhere = {
  combination: string
  /** The designs it was found in (`style=nova`); none when it was found in every design checked. */
  designs: string[]
}

/** What a check found: in which item's file, installed for which frameworks and designs. */
export type InstalledProblem = {
  /** The item whose file it is in, or the item installed when it is in no item's file. */
  item: string
  /** The item being installed when it was found, when that is another. */
  installing?: string
  severity: "error" | "warning"
  /** For a diagnostic, its code and name (`KRN1603`, `dynamic-key`); none for an install that stops. */
  code?: string
  name?: string
  message: string
  /** The file as the project has it, from its root (`src/components/nav-main.ts`), and where in it. */
  file?: string
  line?: number
  column?: number
  where: InstalledWhere[]
}

export type InstalledReport = {
  /** Errors, then warnings, each once. */
  problems: InstalledProblem[]
  /** An item not checked on a framework and base, and why: it needs another registry's item. */
  skipped: string[]
  /** The installs planned (an item, a framework and base, a design), and the projects compiled. */
  installs: number
  projects: number
}

/** A framework and base; none for a registry whose items list no framework. */
type Combination = { framework?: Framework; base?: string }

/** A design a project may have: `ui.design`'s values, or `ui.allDesigns`. */
type Design = { label: string; values: Record<string, string>; all?: true }

const WRITTEN: Design = { label: "ui.design unset", values: {} }
const ALL: Design = { label: "ui.allDesigns", values: {}, all: true }

/** A diagnostic found in a project, with the item whose file it is in. */
type Found = Omit<InstalledProblem, "where" | "installing">

/** Where each type installs: shadcn/ui's aliases, and a place for pages, which have none. */
const ALIASES = { ...DEFAULT_ALIASES, page: "@/pages" }

/** The packages a project on the framework lists. */
const PACKAGES: Record<Framework, Record<string, string>> = {
  react: { react: "*", "react-dom": "*" },
  vue: { vue: "*" },
  svelte: { svelte: "*" },
  solid: { "solid-js": "^1.0.0" },
  angular: { "@angular/core": "*" },
}
const SOLID_2 = { "solid-js": "^2.0.0", "@solidjs/web": "^2.0.0" }

/**
 * Icons drawn without the network: each name a package may draw is taken to be in it, and an icon
 * drawn inline is an empty `<svg>`. Kirana compiles no icon, so it finds what it would with the
 * library's own.
 */
const OFFLINE: IconSources = {
  packaged: (names) => Promise.resolve(new Set(names)),
  inline: (_, names) =>
    Promise.resolve(
      new Map(names.map((name) => [name, { attributes: [], inner: "" }]))
    ),
}

/** A dependency on another registry's item, which the check reads none of. */
class Foreign extends Error {}

const labelOf = ({ framework, base }: Combination) =>
  framework === undefined ? "every framework" : `${framework}/${base}`

/**
 * The designs to check an item in, from what it installs with (`planned`, the item last): the files
 * as written and with every design kept, each value of each axis an item of `planned` is flattened
 * for (its style modules hold the keys markup reads), and each value of each axis the item builds
 * files for itself (`flattened.axes`). Combinations of values are not checked, as they are not
 * built (D-110).
 */
function designsOf(
  planned: readonly Planned[],
  mode: InstalledOptions["designs"]
): Design[] {
  if (mode === "written") return [WRITTEN]
  const designs = [WRITTEN, ALL]
  const add = (axis: string, values: readonly string[]) => {
    for (const value of values)
      if (!designs.some(({ label }) => label === `${axis}=${value}`))
        designs.push({ label: `${axis}=${value}`, values: { [axis]: value } })
  }
  for (const { item } of planned)
    if (item.flattened?.axis !== undefined)
      add(item.flattened.axis, Object.keys(item.flattened.builds!))
  for (const [axis, values] of Object.entries(
    planned.at(-1)!.item.flattened?.axes ?? {}
  ))
    add(axis, Object.keys(values))
  return designs
}

/**
 * A project for the combination, without its files: a `tsconfig.json` mapping `@/` to `src/` (and
 * naming Solid's JSX), and a `package.json` listing the framework, on the runtime the base needs.
 */
function assemble(
  directory: string,
  { framework, base }: Combination,
  requires: Index["requires"]
): Project {
  mkdirSync(directory, { recursive: true })
  // Solid 2 as `ui add` tells it apart (`runtimeOf`), where the index says the base needs it.
  const solid2 = framework === "solid" && requires?.solid?.[base!] === "solid2"
  const options = {
    paths: { "@/*": ["./src/*"] },
    ...(framework === "solid"
      ? { jsx: "preserve", jsxImportSource: "solid-js" }
      : {}),
  }
  writeFileSync(
    path.join(directory, "tsconfig.json"),
    `${JSON.stringify({ compilerOptions: options }, null, 2)}\n`
  )
  const dependencies =
    framework === undefined ? {} : solid2 ? SOLID_2 : PACKAGES[framework]
  writeFileSync(
    path.join(directory, "package.json"),
    `${JSON.stringify({ private: true, type: "module", dependencies }, null, 2)}\n`
  )
  return readProject(directory)
}

/**
 * The project's configuration: the design system's, spread as `ui init` spreads it, else none. Its
 * module is imported by its path with its extension, which Node.js loads as written.
 */
function configure(
  directory: string,
  placed: readonly Placed[],
  design: Item | undefined
): void {
  const config = design?.setup?.config
  // `@/registry/<type>/<path>`, as the item schema holds it.
  const [type, ...rest] = (config?.module ?? "")
    .slice("@/registry/".length)
    .split("/")
  const target =
    config &&
    placed.find(
      (file) =>
        file.file.type === type &&
        placeOf(type, file.file.path) === placeOf(type!, rest.join("/"))
    )
  writeFileSync(
    path.join(directory, "kirana.config.ts"),
    target
      ? `import { ${config.export} } from "./${target.relative}"\n\nexport default { ...${config.export} }\n`
      : "export default {}\n"
  )
}

/**
 * `kirana-style check` on the scripts placed, in `directory` beside the `project`'s own files, from
 * its root, as `ui add` runs it on what it wrote: its errors and warnings, each with the item whose
 * file it is in. An info is a note to the file's author, whose own check of the sources shows it; a
 * relation a design system's file declares is read by items installed after it, so it is not unused
 * (`checkWritten`).
 */
async function compile(
  directory: string,
  project: Project,
  planned: readonly Planned[],
  placed: readonly Placed[],
  design: Item | undefined,
  owner: (key: string) => string
): Promise<Found[]> {
  mkdirSync(directory)
  for (const name of ["tsconfig.json", "package.json"])
    copyFileSync(path.join(project.root, name), path.join(directory, name))
  for (const file of placed) {
    const destination = path.join(directory, file.relative)
    mkdirSync(path.dirname(destination), { recursive: true })
    writeFileSync(destination, file.content)
  }
  configure(directory, placed, design)
  const scripts = placed.filter((file) => SCRIPT.test(file.relative))
  let output = ""
  await kirana(
    [
      "check",
      "--format",
      "json",
      "--",
      ...scripts.map((file) => pathArgument(file.relative)),
    ],
    directory,
    (text) => (output += text)
  )
  rmSync(directory, { recursive: true, force: true })
  const systems = designSystemsOf(planned)
  const byFile = new Map(placed.map((file) => [file.relative, file]))
  return parseDiagnostics(output).flatMap((diagnostic: Diagnostic): Found[] => {
    const file = byFile.get(diagnostic.file)
    if (
      diagnostic.severity === "info" ||
      (diagnostic.name === "relation-unused" &&
        file !== undefined &&
        systems.includes(file.item))
    )
      return []
    // A diagnostic with a span points into a file placed; one without names its file alone.
    const at =
      file !== undefined && diagnostic.span.end > 0
        ? position(file.content, diagnostic.span.start).split(":").map(Number)
        : undefined
    return [
      {
        item: owner(file?.item ?? ""),
        severity: diagnostic.severity,
        code: diagnostic.code,
        name: diagnostic.name,
        // A configuration that fails to load is named from its project, which is gone.
        message: diagnostic.message.replaceAll(`${directory}${path.sep}`, ""),
        file: diagnostic.file,
        ...(at === undefined ? {} : { line: at[0]!, column: at[1]! }),
      },
    ]
  })
}

/**
 * The projects `ui add` would leave for each item, compiled with Kirana (`kirana-style check`):
 * what they report but infos, each once, with every framework, base and design it was found in.
 * An install that stops (the item needs one that has no markup for the base) is an error of the
 * item installed. Projects whose files are the same are compiled once.
 */
export async function checkInstalled(
  items: readonly Item[],
  options: InstalledOptions
): Promise<InstalledReport> {
  const namespace = options.namespace ?? "@registry"
  const byName = new Map(items.map((item) => [item.name, item]))
  const asked = options.items ?? items.map((item) => item.name)
  const designName =
    options.designSystem === false
      ? undefined
      : (options.designSystem ??
        items.find((item) => item.type === "design-system")?.name)
  const unknown = [
    ...asked,
    ...(designName === undefined ? [] : [designName]),
  ].filter((name) => !byName.has(name))
  if (unknown.length > 0)
    throw new RegistryError(
      `${[...new Set(unknown)].join(", ")}: not an item of the registry`
    )
  const design = designName === undefined ? undefined : byName.get(designName)
  // Every framework and base the registry has markup for: an item that lists none installs on each.
  const every = [
    ...new Set(
      items.flatMap((item) =>
        Object.entries(item.frameworks ?? {}).flatMap(([framework, bases]) =>
          Object.keys(bases!).map((base) => `${framework}/${base}`)
        )
      )
    ),
  ]
    .sort()
    .map((pair): Combination => {
      const [framework, base] = pair.split("/") as [Framework, string]
      return { framework, base }
    })
  const wanted = (combination: Combination) =>
    options.combinations === undefined ||
    options.combinations.some(
      (entry) =>
        entry === combination.framework || entry === labelOf(combination)
    )
  const readItem = (key: string): Promise<Item> => {
    const reference = parseReference(key)
    const found = byName.get(reference.name)
    if (reference.namespace !== namespace)
      return Promise.reject(new Foreign(key))
    return found === undefined
      ? Promise.reject(new RegistryError(`${key}: not an item of the registry`))
      : Promise.resolve(found)
  }
  const index: Index = {
    items: [],
    ...(options.requires === undefined ? {} : { requires: options.requires }),
  }
  const indexOf = () => Promise.resolve(index)
  /** An item's name in the registry: bare for its own, in full for another's. */
  const owner = (key: string) =>
    key.startsWith(`${namespace}/`) ? key.slice(namespace.length + 1) : key
  const folder = mkdtempSync(path.join(options.root, ".kirana-installed-"))
  const report: InstalledReport = {
    problems: [],
    skipped: [],
    installs: 0,
    projects: 0,
  }
  const found = new Map<string, InstalledProblem>()
  /** The designs checked for each item on each framework and base. */
  const checked = new Map<string, string[]>()
  /** The items installed when each place was found. */
  const roots = new Map<InstalledWhere, Set<string>>()
  const record = (
    problem: Omit<InstalledProblem, "where">,
    root: string,
    combination: Combination,
    label: string
  ) => {
    const key = JSON.stringify([
      problem.item,
      problem.file,
      problem.line,
      problem.column,
      problem.code,
      problem.message,
    ])
    let entry = found.get(key)
    if (entry === undefined) {
      entry = { ...problem, where: [] }
      found.set(key, entry)
    }
    const at = labelOf(combination)
    let where = entry.where.find((each) => each.combination === at)
    if (where === undefined) {
      where = { combination: at, designs: [] }
      entry.where.push(where)
      roots.set(where, new Set())
    }
    roots.get(where)!.add(root)
    if (!where.designs.includes(label)) where.designs.push(label)
  }
  try {
    const projects = new Map<string, Project>()
    const compiled = new Map<string, Found[]>()
    for (const name of asked) {
      options.write?.(`installed: ${name}\n`)
      const item = byName.get(name)!
      const pairs = item.frameworks
        ? every.filter(
            ({ framework, base }) => item.frameworks![framework!]?.[base!]
          )
        : every.length > 0
          ? every
          : [{}]
      for (const combination of pairs.filter(wanted)) {
        const label = labelOf(combination)
        // Where the files are placed: a project of the combination's, its files written elsewhere.
        let project = projects.get(label)
        if (project === undefined) {
          project = assemble(
            path.join(folder, label.replace(/[/ ]/g, "-")),
            combination,
            options.requires
          )
          projects.set(label, project)
        }
        const planOf = async (chosen: Design) => {
          const settings: Settings = {
            root: project.root,
            registries: new Map([
              [namespace, { namespace, template: "{name}.json", headers: {} }],
            ]),
            ...combination,
            iconLibrary: "lucide",
            design: chosen.values,
            ...(chosen.all ? { allDesigns: true as const } : {}),
            aliases: ALIASES,
          }
          const planned = await planFrom(
            [
              ...(designName === undefined
                ? []
                : [`${namespace}/${designName}`]),
              `${namespace}/${name}`,
            ],
            settings,
            project,
            readItem,
            indexOf
          )
          await readIcons(planned, settings, project, {}, OFFLINE)
          return { planned, placed: place(planned, settings, project) }
        }
        let designs = [WRITTEN]
        const checkedHere: string[] = []
        checked.set(`${name} ${label}`, checkedHere)
        for (let at = 0; at < designs.length; at++) {
          const chosen = designs[at]!
          let planned: Planned[]
          let placed: Placed[]
          try {
            ;({ planned, placed } = await planOf(chosen))
          } catch (error) {
            if (!(error instanceof Foreign)) {
              checkedHere.push(chosen.label)
              record(
                {
                  item: name,
                  severity: "error",
                  message: (error as Error).message,
                },
                name,
                combination,
                chosen.label
              )
              continue
            }
            report.skipped.push(
              `${name} on ${label}: needs ${error.message}, another registry's`
            )
            break
          }
          // The designs come from what the item installs with, as written.
          if (at === 0) designs = designsOf(planned, options.designs)
          checkedHere.push(chosen.label)
          report.installs += 1
          const key = JSON.stringify([
            label.split("/")[0],
            project.listed,
            placed.map((file) => [file.relative, hashOf(file.content)]),
          ])
          let diagnostics = compiled.get(key)
          if (diagnostics === undefined) {
            diagnostics = await compile(
              path.join(folder, `p${report.projects}`),
              project,
              planned,
              placed,
              design,
              owner
            )
            compiled.set(key, diagnostics)
            report.projects += 1
          }
          for (const diagnostic of diagnostics)
            record(
              {
                ...diagnostic,
                item: diagnostic.item || name,
                ...(diagnostic.item === "" || diagnostic.item === name
                  ? {}
                  : { installing: name }),
              },
              name,
              combination,
              chosen.label
            )
        }
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  // A place where a problem was found in every design checked there names none.
  for (const problem of found.values())
    for (const where of problem.where)
      if (
        [...roots.get(where)!].every((root) =>
          checked
            .get(`${root} ${where.combination}`)!
            .every((label) => where.designs.includes(label))
        )
      )
        where.designs = []
  const problems = [...found.values()]
  report.problems = [
    ...problems.filter((problem) => problem.severity === "error"),
    ...problems.filter((problem) => problem.severity === "warning"),
  ]
  return report
}

/** A problem as one line: its item, file and place, what it is, and where it was found. */
export function installedLine(problem: InstalledProblem): string {
  const at =
    problem.file === undefined
      ? ""
      : ` ${problem.file}${problem.line === undefined ? "" : `:${problem.line}:${problem.column}`}:`
  const diagnostic =
    problem.code === undefined ? "" : ` ${problem.code} ${problem.name}:`
  const where = problem.where
    .map(({ combination, designs }) =>
      designs.length === 0
        ? combination
        : `${combination} (${designs.join(", ")})`
    )
    .join("; ")
  const by =
    problem.installing === undefined
      ? ""
      : `, installed with ${problem.installing}`
  return `${problem.item}${by}:${at} ${problem.severity}${diagnostic} ${problem.message} [${where}]`
}

/** The options `ui build` and `ui validate` take for the check. */
export const INSTALLED_FLAGS = ["--installed", "--as-written"]
export const INSTALLED_VALUES = ["--item", "--on", "--namespace"]

/**
 * The check a command was asked for (`--installed`, or `--item`, `--on`), run on `items` and said:
 * each problem, each item skipped, and the counts. The number of errors; 0 when not asked.
 */
export async function runInstalled(
  parsed: Parsed,
  items: readonly Item[],
  where: Pick<InstalledOptions, "root" | "requires">,
  write: (text: string) => void
): Promise<number> {
  const listed = (option: string) =>
    parsed.values.get(option)?.flatMap((value) => value.split(","))
  const only = listed("--item")
  const on = listed("--on")
  if (!parsed.flags.has("--installed") && !only && !on) return 0
  let report: InstalledReport
  try {
    report = await checkInstalled(items, {
      ...where,
      ...(only ? { items: only } : {}),
      ...(on ? { combinations: on } : {}),
      ...(parsed.flags.has("--as-written")
        ? { designs: "written" as const }
        : {}),
      namespace: parsed.values.get("--namespace")?.at(-1) ?? "@registry",
    })
  } catch (error) {
    write(`installed: ${(error as Error).message}\n`)
    return 1
  }
  for (const problem of report.problems)
    write(`installed: ${installedLine(problem)}\n`)
  for (const line of report.skipped) write(`installed: skipped ${line}\n`)
  const errors = report.problems.filter(
    (problem) => problem.severity === "error"
  ).length
  write(
    `installed: ${report.installs} install(s), ${report.projects} project(s) compiled, ${errors} error(s), ${report.problems.length - errors} warning(s)\n`
  )
  return errors
}
