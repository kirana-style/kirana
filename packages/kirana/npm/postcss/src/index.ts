/**
 * Kirana for PostCSS (KRN-INT-010, `design-notes/turbopack.md`): the plugin compiles the project and
 * writes the stylesheet in place of the `@kirana;` directive. A host with loaders but no plugins
 * (Turbopack) transforms modules in `@kirana-style/next/loader`, in another session; the two agree
 * because a class name hashes what it styles, not the compile order (D-037). A run transforms only
 * the files whose modification time changed, and what they invalidated. Where the host asks PostCSS
 * for a source map (its `map` option), the stylesheet's own is carried into it (KRN-OUT-012).
 */
import { readFileSync, statSync } from "node:fs"
import path from "node:path"

import { Driver } from "@kirana-style/compiler"
import {
  HostSession,
  KIRANA_LIBRARIES,
  PLACEHOLDER_RULE,
  createReporter,
  importCurrent,
  packageDirectory,
  sources,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import postcss from "postcss"
import type { AtRule, PluginCreator, Rule } from "postcss"

export type KiranaPostcssOptions = {
  /** The project root; defaults to the working directory, which is the project's in Next.js. */
  root?: string
  /** Minified output; defaults to on in production (`NODE_ENV`). */
  minify?: boolean
  /** Report info diagnostics too, not only warnings and errors. */
  reportInfo?: boolean
}

/** The globs a dev server watches for the plugin (`dir-dependency`). */
export const WATCHED = "**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"

export { sources }

/**
 * One project's compiled state, kept across runs in a process. A run after `kirana.config.*`
 * changed, or after it failed to load, opens a new Driver and compiles everything again.
 */
export class Project {
  readonly root: string
  readonly #session: HostSession
  /** Each compiled file's modification time at its last transform. */
  readonly #seen = new Map<string, number>()
  /** The Driver that records where keys were written, once a run asked for a map. */
  #recording: Driver | undefined

  constructor(root: string, driver?: Promise<Driver>) {
    this.root = root
    this.#session = new HostSession(
      root,
      () => driver ?? Driver.create({ root, importModule: importCurrent() })
    )
  }

  driver(): Promise<Driver> {
    return this.#session.driver()
  }

  /** The directories compiled: the project, and the packages it compiles as its own. */
  directories(driver: Driver): string[] {
    const libraries = driver.libraries.flatMap((name) => {
      const directory = packageDirectory(name, this.root)
      if (directory !== undefined) return [directory]
      // Kirana's own are compiled when the project has them; a listed library must resolve.
      if (KIRANA_LIBRARIES.includes(name)) return []
      throw new Error(
        `kirana: "${name}" is in \`libraries\` but is not installed where ${this.root} finds its packages; install it, or take it out of \`libraries\``
      )
    })
    return [this.root, ...libraries]
  }

  /**
   * Compiles what changed since the last run; returns the stylesheet. With `map`, every module
   * records where its keys were written from then on, which the stylesheet's map points each rule
   * at (KRN-OUT-012): the first run that asks compiles them all again.
   */
  async stylesheet(minify: boolean, map = false): Promise<string> {
    if (this.#session.refresh()) this.#seen.clear()
    const driver = await this.#session.driver()
    if (map && this.#recording !== driver) {
      this.#recording = driver
      driver.recordWritten()
      this.#seen.clear()
    }
    const files = this.directories(driver).flatMap((directory) =>
      sources(directory)
    )
    const present = new Set(files)
    const changed = new Set<string>()
    for (const file of files) {
      const time = statSync(file).mtimeMs
      if (this.#seen.get(file) === time) continue
      this.#seen.set(file, time)
      // A changed module, and every module that read a value from it (KRN-INT-009) still here.
      const affected = [file, ...driver.invalidate(file)]
      for (const module of affected.filter((id) => present.has(id)))
        changed.add(module)
    }
    for (const file of this.#seen.keys()) {
      if (present.has(file)) continue
      this.#seen.delete(file)
      driver.remove(file)
    }
    // All at once, off this thread: the first run's 972 files of kirana-ui in 176 ms, not 239.
    await Promise.all(
      [...changed].map((file) =>
        driver.transformAsync(file, readFileSync(file, "utf8"), { map: false })
      )
    )
    return driver.stylesheet(minify)
  }
}

const projects = new Map<string, Project>()

/** The project for a root, opened once per process. */
export function projectFor(root: string): Project {
  let project = projects.get(root)
  if (!project) {
    project = new Project(root)
    projects.set(root, project)
  }
  return project
}

/** The node the stylesheet replaces: the `@kirana;` directive or the stylesheet's placeholder. */
function target(root: postcss.Root): AtRule | Rule | undefined {
  let found: AtRule | Rule | undefined
  root.walkAtRules("kirana", (rule) => {
    found ??= rule
  })
  root.walkRules((rule) => {
    if (!found && PLACEHOLDER_RULE.test(rule.toString())) found = rule
  })
  return found
}

/**
 * The stylesheet parsed as the input it is: `@kirana-style/core/stylesheet.css`, whose map is the
 * stylesheet's own. PostCSS applies an input's map to the map it writes, so each rule maps through
 * it to the key that wrote it, and the host's stylesheet around it to its own file.
 */
function parseMapped(css: string, driver: Driver): postcss.Root {
  const from = stylesheetPath(driver.root)
  const prev = driver.sourceMap(css, { sourcesFrom: path.dirname(from) })
  return postcss.parse(css, { from, map: { prev } })
}

const plugin: PluginCreator<KiranaPostcssOptions> = (options = {}) => {
  const reporter = createReporter({ reportInfo: options.reportInfo })
  return {
    postcssPlugin: "@kirana-style/postcss",
    async Once(root, { result }) {
      const node = target(root)
      if (!node) return
      const project = projectFor(path.resolve(options.root ?? process.cwd()))
      const minify = options.minify ?? process.env.NODE_ENV === "production"
      const mapped = Boolean(result.opts.map)
      const css = await project.stylesheet(minify, mapped)
      const driver = await project.driver()
      reporter.project(
        {
          warn: (message) => {
            result.warn(message)
          },
          error: (message) => {
            throw node.error(message)
          },
        },
        driver.root,
        driver.diagnostics()
      )
      node.replaceWith(
        (mapped
          ? parseMapped(css, driver)
          : postcss.parse(css, { from: result.opts.from })
        ).nodes
      )
      // A dev server runs the plugin again when any script of the project changes, or the config.
      for (const directory of project.directories(driver)) {
        result.messages.push({
          type: "dir-dependency",
          plugin: "@kirana-style/postcss",
          dir: directory,
          glob: WATCHED,
          parent: result.opts.from,
        })
      }
      if (driver.configFile) {
        result.messages.push({
          type: "dependency",
          plugin: "@kirana-style/postcss",
          file: driver.configFile,
          parent: result.opts.from,
        })
      }
    },
  }
}
plugin.postcss = true

export default plugin
