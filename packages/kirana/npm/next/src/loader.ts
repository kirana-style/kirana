/**
 * The Turbopack loader (KRN-INT-010): rewrites one module's styles into class names in the loader
 * process's session; `@kirana-style/postcss` writes the stylesheet, with the same names (D-037).
 * Turbopack implements part of webpack's loader API, so `addDependency` and `emitWarning` are used
 * only where they exist.
 */
import { Driver } from "@kirana-style/compiler"
import {
  HostSession,
  createReporter,
  importCurrent,
  shouldCompile,
} from "@kirana-style/compiler/host"

/** What `withKirana` puts in the rule: Turbopack hands loaders their options as JSON. */
export type LoaderOptions = { root: string; reportInfo?: boolean }

export type LoaderContext = {
  resourcePath: string
  /** Whether the compilation wants source maps; unset in a runner without it (Turbopack). */
  sourceMap?: boolean
  getOptions: () => LoaderOptions
  async: () => (error: Error | null, code?: string, map?: unknown) => void
  addDependency?: (file: string) => void
  emitWarning?: (warning: Error) => void
}

const sessions = new Map<string, HostSession>()

/**
 * The session for a project root, one per loader process. Its Driver opens again when
 * `kirana.config.*` changed, which every module depends on, so Turbopack runs the loader on each
 * again.
 */
export function sessionFor(root: string): HostSession {
  let session = sessions.get(root)
  if (!session) {
    session = new HostSession(root, () =>
      Driver.create({ root, importModule: importCurrent() })
    )
    sessions.set(root, session)
  }
  session.refresh()
  return session
}

/** The session's Driver for a project root. */
export function driverFor(root: string): Promise<Driver> {
  return sessionFor(root).driver()
}

/** A reporter for each `reportInfo` setting, shared by every module of the process. */
const reporters = new Map<boolean, ReturnType<typeof createReporter>>()
function reporterFor(reportInfo: boolean) {
  let reporter = reporters.get(reportInfo)
  if (!reporter) {
    reporter = createReporter({ reportInfo })
    reporters.set(reportInfo, reporter)
  }
  return reporter
}

export default function kiranaLoader(
  this: LoaderContext,
  source: string,
  map?: unknown
): void {
  const callback = this.async()
  const file = this.resourcePath
  const { root, reportInfo = false } = this.getOptions()
  const session = sessionFor(root)
  // Before the Driver opens, so fixing a configuration that failed to load runs the loader again.
  const configFile = session.configFile
  if (configFile) this.addDependency?.(configFile)
  session
    .driver()
    .then(async (driver) => {
      if (!shouldCompile(file, source, driver.libraries)) {
        callback(null, source, map)
        return
      }
      // The engine compiles off the bundler's thread, so the loaders of many modules run at once,
      // each as the files it reads are now: the process's engine keeps what it read until told.
      const result = await session.transform(file, source, {
        map: this.sourceMap !== false,
      })
      for (const dependency of result.dependencies)
        this.addDependency?.(dependency)
      reporterFor(reportInfo).module(
        {
          warn: (message) => this.emitWarning?.(new Error(message)),
          error: (message) => {
            throw new Error(message)
          },
        },
        file,
        source,
        result.diagnostics
      )
      if (result.code === undefined) callback(null, source, map)
      else callback(null, result.code, result.map && JSON.parse(result.map))
    })
    .catch((error: Error) => callback(error))
}
