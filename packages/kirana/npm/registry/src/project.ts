/**
 * What `ui add` reads from the project it installs into (KRN-DX-028, D-108): its framework, the
 * packages it lists and its package manager, and the directory each import alias stands for, from
 * `tsconfig.json`'s `paths`, which Nuxt and SvelteKit generate.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

import {
  packageManagerOf,
  readJsonc,
  readPackage,
  sources,
  tsconfigExtends,
} from "@kirana-style/compiler"
import type { PackageJson, PackageManager } from "@kirana-style/compiler"
import { SKIPPED } from "@kirana-style/compiler/host"

import { RegistryError } from "./read.ts"
import type { Framework } from "./types.ts"

/**
 * The packages each framework is known by, in the order they are looked for: its own, then the
 * packages that install it as a peer, which a project may list without it: Solid 2's DOM
 * runtime, Astro's islands, Inertia's client and TanStack Start's builds.
 */
const FRAMEWORK_PACKAGES: readonly [string, Framework][] = [
  ["react", "react"],
  ["vue", "vue"],
  ["svelte", "svelte"],
  ["solid-js", "solid"],
  ["@angular/core", "angular"],
  ["@solidjs/web", "solid"],
  ["@astrojs/react", "react"],
  ["@astrojs/vue", "vue"],
  ["@astrojs/svelte", "svelte"],
  ["@astrojs/solid-js", "solid"],
  ["@inertiajs/react", "react"],
  ["@inertiajs/vue3", "vue"],
  ["@inertiajs/svelte", "svelte"],
  ["@tanstack/react-start", "react"],
  ["@tanstack/solid-start", "solid"],
]

export type Project = {
  root: string
  packageJson: PackageJson
  manager: PackageManager
  /** Every package it lists, development ones included. */
  listed: Readonly<Record<string, string>>
}

/**
 * Whether the project is on Solid 2: it lists Solid 2's DOM runtime, which renders it and which Solid 1
 * does not have. Icon packages differ between the two.
 */
export const onSolid2 = (project: Project): boolean =>
  "@solidjs/web" in project.listed

export function readProject(root: string): Project {
  const packageJson = readPackage(root)
  return {
    root,
    packageJson,
    manager: packageManagerOf(root, packageJson),
    listed: { ...packageJson.dependencies, ...packageJson.devDependencies },
  }
}

/** Vite+, whose `vp` formats a project's files and runs the binaries it installed. */
const VITE_PLUS = "vite-plus"

/** Whether one of these projects lists Vite+: `vp exec` then runs what they installed. */
export const onVitePlus = (projects: readonly Project[]): boolean =>
  projects.some((project) => VITE_PLUS in project.listed)

/**
 * Formatters a project may list, first found first: the package, its binary, and how it writes the
 * files it is given in place, quietly passing over one it cannot format or ignores.
 */
const FORMATTERS: [string, string, string[]][] = [
  [VITE_PLUS, "vp", ["fmt", "--no-error-on-unmatched-pattern"]],
  [
    "@biomejs/biome",
    "biome",
    [
      "format",
      "--write",
      "--no-errors-on-unmatched",
      "--files-ignore-unknown=true",
    ],
  ],
  ["oxfmt", "oxfmt", ["--no-error-on-unmatched-pattern"]],
  ["prettier", "prettier", ["--write", "--ignore-unknown"]],
]

/** The formatters' packages, in the order they are looked for. */
export const FORMATTER_NAMES = FORMATTERS.map(([name]) => name)

/** How each package manager runs a binary the project installed. */
const EXEC: Record<PackageManager, (binary: string) => string[]> = {
  npm: (binary) => ["npx", binary],
  pnpm: (binary) => ["pnpm", "exec", binary],
  yarn: (binary) => ["yarn", binary],
  bun: (binary) => ["bunx", binary],
  deno: (binary) => ["deno", "run", "-A", `npm:${binary}`],
}

/** How a package manager runs one of the project's scripts. */
const script = (manager: PackageManager, name: string) =>
  manager === "deno" ? ["deno", "task", name] : [manager, "run", name]

/** Whether `name` is installed where `root` resolves packages: in a `node_modules` at or above it. */
function installedFrom(root: string, name: string): boolean {
  for (let at = path.resolve(root); ; at = path.dirname(at)) {
    if (existsSync(path.join(at, "node_modules", name, "package.json")))
      return true
    if (path.dirname(at) === at) return false
  }
}

/**
 * The project's formatter (D-108): the one it lists, run on the files given (`files`), else
 * its `format` script, run on the whole project; none when it names neither. `installed`: the
 * formatter can run now (a script always can); one listed but not installed under `node_modules`
 * (Yarn's Plug'n'Play, an install still to run) is named, not run, since `npx` would fetch it.
 */
export function formatterOf(
  project: Project
): { command: string[]; files: boolean; installed: boolean } | undefined {
  const { manager, packageJson, listed, root } = project
  const found = FORMATTERS.find(([name]) => name in listed)
  if (found !== undefined) {
    const [name, binary, args] = found
    return {
      command: [...EXEC[manager](binary), ...args],
      files: true,
      installed: installedFrom(root, name),
    }
  }
  if (packageJson.scripts?.format === undefined) return undefined
  return {
    command: script(manager, "format"),
    files: false,
    installed: true,
  }
}

/**
 * A component whose markup can render `<html>` beside the script that imports what it uses: an
 * Astro layout and its frontmatter; a Svelte or Vue component and its `<script>`, which can
 * import Kirana's stylesheet (SvelteKit's `+layout.svelte`) or render Nuxt's `<Html>`.
 */
export const TEMPLATE_FILE = /\.(?:astro|svelte|vue)$/

/** The files a Vite configuration is read from, first found first. */
const VITE_CONFIGS = [
  "vite.config.ts",
  "vite.config.mts",
  "vite.config.js",
  "vite.config.mjs",
]

/**
 * The folder the project's Vite configuration names as its `root` (`root: "viewer"`), where the app's
 * `index.html` and the scripts it loads are, relative to the project with forward slashes;
 * undefined without a configuration, a `root` written as a string, or a folder of that name.
 */
export function viteRoot(root: string): string | undefined {
  const config = VITE_CONFIGS.map((name) => path.join(root, name)).find(
    (file) => existsSync(file)
  )
  if (config === undefined) return undefined
  const named = /\broot\s*:\s*(["'`])([^"'`]+)\1/.exec(
    readFileSync(config, "utf8")
  )?.[2]
  if (named === undefined) return undefined
  const folder = path.posix.normalize(named).replace(/\/$/, "")
  return folder !== "." && existsSync(path.join(root, folder))
    ? folder
    : undefined
}

/**
 * The files a root document or the stylesheet's entry can be among: the project's scripts, and its
 * `TEMPLATE_FILE`s, outside installed packages, build output and hidden folders. Where Vite's `root`
 * is another folder, only that folder's: a script elsewhere in the project (a Remotion composition)
 * is not the app's.
 */
export function documentSources(root: string): string[] {
  const vite = viteRoot(root)
  const from = vite === undefined ? root : path.join(root, vite)
  const found = sources(from)
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (TEMPLATE_FILE.test(entry.name)) found.push(file)
    }
  }
  walk(from)
  return found
}

/** The major version of SvelteKit a project lists, 3 for one without a number (`latest`). */
export const svelteKitMajor = (kit: string): number =>
  Number(/\d+/.exec(kit)?.[0] ?? 3)

/** The framework the project depends on, when it is exactly one: a project's, or a template's. */
export function frameworkOf(
  project: Pick<Project, "listed">
): Framework | undefined {
  const found = new Set(
    FRAMEWORK_PACKAGES.filter(([name]) => name in project.listed).map(
      ([, framework]) => framework
    )
  )
  return found.size === 1 ? [...found][0] : undefined
}

/** Reads a project file: from disk, or as planned changes leave it. Undefined when there is none. */
export type ReadFile = (file: string) => string | undefined

const fromDisk: ReadFile = (file) =>
  existsSync(file) && statSync(file).isFile()
    ? readFileSync(file, "utf8")
    : undefined

type Tsconfig = {
  extends?: unknown
  references?: { path?: unknown }[]
  compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> }
}

/** A tsconfig's `paths`, the directory they start from, and the file that holds them. */
export type Paths = {
  paths: Record<string, string[]>
  from: string
  file: string
}

/**
 * `paths` and the directory they start from, following `extends` (a path, a package or an array of
 * them, as TypeScript does) and then `references`.
 */
export function pathsOf(
  file: string,
  read: ReadFile = fromDisk,
  seen = new Set<string>()
): Paths | undefined {
  const text = seen.has(file) ? undefined : read(file)
  if (text === undefined) return undefined
  seen.add(file)
  const config = readJsonc(text) as Tsconfig
  const directory = path.dirname(file)
  const { paths, baseUrl } = config.compilerOptions ?? {}
  if (paths)
    return { paths, from: path.resolve(directory, baseUrl ?? "."), file }
  // What it extends, resolved as TypeScript resolves it, the last applied first.
  const next = tsconfigExtends(file, config.extends, read).reverse()
  for (const reference of config.references ?? [])
    if (typeof reference.path === "string") {
      const target = path.resolve(directory, reference.path)
      next.push(
        existsSync(target) && statSync(target).isDirectory()
          ? path.join(target, "tsconfig.json")
          : target
      )
    }
  for (const candidate of next) {
    const found = pathsOf(candidate, read, seen)
    if (found) return found
  }
  return undefined
}

/**
 * The directory an import alias (`@/components/ui`) stands for: the `paths` entry it matches most
 * closely, `@/*` to `./src/*` making it `src/components/ui`. Stops, naming what to add, when none does.
 */
export function aliasDirectory(
  root: string,
  alias: string,
  read: ReadFile = fromDisk
): string {
  const found = pathsOf(path.join(root, "tsconfig.json"), read)
  let best: { length: number; directory: string } | undefined
  for (const [pattern, targets] of Object.entries(found?.paths ?? {})) {
    const target = targets[0]
    if (target === undefined) continue
    const wildcard = pattern.endsWith("*")
    const prefix = wildcard ? pattern.slice(0, -1) : pattern
    const matches = wildcard
      ? `${alias}/`.startsWith(prefix)
      : alias === pattern
    if (!matches || (best && best.length >= prefix.length)) continue
    const rest = wildcard ? alias.slice(prefix.length) : ""
    best = {
      length: prefix.length,
      directory: path.resolve(found!.from, target.replaceAll("*", rest)),
    }
  }
  if (best) return best.directory
  throw new RegistryError(
    `${alias}: no compilerOptions.paths entry in tsconfig.json maps it to a directory (for example "@/*": ["./src/*"])`
  )
}

/**
 * A framework that writes, on its first run, the tsconfig a project's own extends or references:
 * the `tsconfig.json` its starter has, the package.json script its starter runs the
 * generator from, and the generated tsconfigs that hold its aliases, as it will write them, for the
 * files to be placed before it has run.
 */
export type Generator = {
  tsconfig: string
  /** What `init`'s report says of the starter's tsconfig. */
  about: string
  script: { name: string; command: string; runs: string }
  /** A file the generator writes: there once it has run. */
  marker: string
  generated: Record<string, string>
}

/** Nuxt 4's starter, which references what `nuxt prepare` writes. */
const NUXT_TSCONFIG = `${JSON.stringify(
  {
    files: [],
    references: [
      { path: "./.nuxt/tsconfig.app.json" },
      { path: "./.nuxt/tsconfig.server.json" },
      { path: "./.nuxt/tsconfig.shared.json" },
      { path: "./.nuxt/tsconfig.node.json" },
    ],
  },
  null,
  2
)}\n`

/** SvelteKit 3's starter (`sv create`), which extends what `svelte-kit sync` writes. */
const SVELTEKIT_TSCONFIG = `${JSON.stringify(
  {
    extends: "$app/tsconfig",
    compilerOptions: { strict: true },
    include: ["src", "vite.config.ts"],
  },
  null,
  2
)}\n`

/**
 * Nuxt or SvelteKit 3, from the packages the project lists. Nuxt maps `@/*` and `~/*` to its source
 * folder, `app/` from Nuxt 4 on, in the tsconfigs it generates, and resolves them in Vite itself;
 * SvelteKit 3 maps none (`$lib` became `#lib`, a package.json import), so `@/*` goes into the root
 * tsconfig.
 */
export function generatorOf(
  root: string,
  listed: Readonly<Record<string, string>>
): Generator | undefined {
  if ("nuxt" in listed) {
    const source = existsSync(path.join(root, "app")) ? "../app" : ".."
    const paths = JSON.stringify({
      compilerOptions: {
        paths: {
          "~": [source],
          "~/*": [`${source}/*`],
          "@": [source],
          "@/*": [`${source}/*`],
        },
      },
    })
    return {
      tsconfig: NUXT_TSCONFIG,
      about: "Nuxt's, referencing the tsconfigs nuxt prepare writes in .nuxt",
      script: {
        name: "postinstall",
        command: "nuxt prepare",
        runs: "nuxt prepare",
      },
      marker: ".nuxt/tsconfig.app.json",
      // Nuxt 3's starter extends `.nuxt/tsconfig.json`, which Nuxt 4 still writes.
      generated: {
        ".nuxt/tsconfig.app.json": paths,
        ".nuxt/tsconfig.json": paths,
      },
    }
  }
  const kit = listed["@sveltejs/kit"]
  // SvelteKit 2's is `.svelte-kit/tsconfig.json`, whose `$lib` a root `paths` would hide.
  if (kit === undefined || svelteKitMajor(kit) < 3) return undefined
  return {
    tsconfig: SVELTEKIT_TSCONFIG,
    about: "SvelteKit's, extending the $app/tsconfig svelte-kit sync writes",
    script: {
      name: "prepare",
      command: "svelte-kit sync || echo ''",
      runs: "svelte-kit sync",
    },
    marker: "node_modules/$app/tsconfig.json",
    generated: {},
  }
}

/**
 * The command that runs the framework's generator, when the tsconfig it writes is not there: by the
 * script its starter runs it from, which `init` writes. The aliases are in that tsconfig, and an
 * install of a package can remove it (npm prunes SvelteKit's `node_modules/$app`), so every command
 * that installs packages runs this after them, before its check.
 */
export function generateCommand(
  root: string,
  manager: PackageManager
): string[] | undefined {
  const packageJson = readPackage(root)
  const generator = generatorOf(root, {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  })
  if (
    generator === undefined ||
    existsSync(path.join(root, generator.marker)) ||
    !packageJson.scripts?.[generator.script.name]?.includes(
      generator.script.runs
    )
  )
    return undefined
  return script(manager, generator.script.name)
}
