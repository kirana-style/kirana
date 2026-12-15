/**
 * What the plugin and the loader share: one Driver per compiler, found by an id the plugin puts in
 * the loader's options. An id rather than the object, because Rspack hands loader options across its
 * JavaScript–Rust boundary as data.
 */
import { Driver } from "@kirana-style/compiler"
import type { DriverOptions } from "@kirana-style/compiler"
import {
  HostSession,
  createReporter,
  importCurrent,
} from "@kirana-style/compiler/host"
import type { RawSourceMap } from "@kirana-style/compiler/host"
import type { KiranaConfig } from "@kirana-style/core/config"
import path from "node:path"

export type KiranaWebpackOptions = {
  /** The project root: where `kirana.config.*` and `@kirana-style/core` are found. Default: the compiler's context. */
  root?: string
  /** Options that override `kirana.config.*`. */
  config?: KiranaConfig
  /** Report `info` diagnostics (such as `dynamic-bridged`) as warnings. */
  reportInfo?: boolean
  /** Injected Driver options (tests). */
  driver?: Pick<DriverOptions, "native" | "importModule">
  /** The loader's path, in place of this package's (tests: one instance of the loader to measure). */
  loader?: string
}

export type Session = {
  root: string
  /** `@kirana-style/core/stylesheet.css` as the compiler resolves it. */
  stylesheetFile: string
  minify: boolean
  /**
   * Whether the compiler writes source maps (`devtool`): the stylesheet then carries its map
   * (KRN-OUT-012), and the Driver records where every key was written, which the map points at.
   */
  maps: boolean
  driver: () => Promise<Driver>
  /**
   * The project's Driver, which opens again after `kirana.config.*` changed (`refresh`) or failed to
   * load; `driver` opens it.
   */
  hosted: HostSession
  reporter: ReturnType<typeof createReporter>
  /**
   * The scripts this process's loader compiled. A persistent cache (`cache: { type: "filesystem" }`,
   * which Meteor turns on) hands back a module without running loaders, so the plugin compiles the
   * rest from disk before it writes the stylesheet.
   */
  compiled: Set<string>
  /**
   * Set while the compiler watches (a dev server, `--watch`): the stylesheet entry then holds the
   * live stylesheet and depends on this file, which the plugin rewrites when the stylesheet changes
   * so the bundler rebuilds the entry and sends its own CSS hot update (KRN-INT-009).
   */
  live?: string
}

/**
 * Registries live on `globalThis` under registered symbols, because the loader is loaded by the
 * bundler's own module loader and may be a second instance of this module (a test runner's, or a
 * duplicated install); every instance must find the same entries.
 */
export const sessions: Map<string, Session> = registry("sessions")

/**
 * The Drivers that record where keys were written, once a compiler that writes maps asked. The
 * loader reaches them through its session's `driver`, made here, so this module's set is the one.
 */
const recording = new WeakSet<Driver>()

/**
 * One Driver and one reporter per project (root and configuration), shared by every compiler that
 * builds it. Next.js compiles server components only in its server compiler but emits the stylesheet
 * from the client one, which it builds last, so a shared Driver gives that stylesheet every atom.
 * Sharing also reports a module's warnings once, not once per compiler.
 */
const projects: Map<
  string,
  Pick<Session, "driver" | "hosted" | "reporter" | "compiled">
> = registry("projects")

function registry<Value>(name: string): Map<string, Value> {
  return ((globalThis as { [key: symbol]: Map<string, Value> })[
    Symbol.for(`kirana.webpack.${name}`)
  ] ??= new Map())
}

export function createSession(
  options: KiranaWebpackOptions,
  root: string,
  stylesheetFile: string,
  minify: boolean,
  maps = false
): string {
  const id = `kirana-${sessions.size}`
  const key = JSON.stringify([
    root,
    options.config ?? null,
    options.reportInfo ?? false,
  ])
  // Injected engines (tests) are never shared, in either direction.
  let project = options.driver ? undefined : projects.get(key)
  if (!project) {
    const hosted = new HostSession(root, async () => {
      const driver = await Driver.create({
        root,
        config: options.config,
        importModule: importCurrent(),
        ...options.driver,
      })
      // Every file a watch rebuild changed or deleted reaches the engine before it compiles
      // (`watchRun`), so a module whose source and what it read are unchanged is answered from its
      // first transform: again in the next rebuild, and in Next.js's other compilers (D-085).
      driver.reuseTransforms()
      return driver
    })
    project = {
      driver: () => hosted.driver(),
      hosted,
      reporter: createReporter(options),
      compiled: new Set(),
    }
    if (!options.driver) projects.set(key, project)
  }
  const opened = project.driver
  // A compiler that writes maps has the shared Driver record keys from its first module on; one
  // that does not uses it as it is.
  const recorded = async () => {
    const compiler = await opened()
    if (!recording.has(compiler)) {
      recording.add(compiler)
      compiler.recordWritten()
    }
    return compiler
  }
  sessions.set(id, {
    root,
    stylesheetFile,
    minify,
    maps,
    ...project,
    driver: maps ? recorded : opened,
  })
  return id
}

/**
 * The stylesheet's source map as webpack and Rspack take a loader's or an asset's (KRN-OUT-012): its
 * sources as absolute paths, which `devtool` names as it names every module's
 * (`webpack://<namespace>/./src/…`).
 */
export function stylesheetMap(
  driver: Driver,
  css: string,
  root: string
): RawSourceMap {
  const map = JSON.parse(
    driver.sourceMap(css, { sourcesFrom: root })
  ) as RawSourceMap
  return {
    ...map,
    sources: map.sources.map((source) => path.resolve(root, source)),
  }
}
