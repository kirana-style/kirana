/**
 * Kirana for Parcel (D-070). Parcel runs transformers in worker processes and offers no step that
 * sees every module, so the work is split as it is for Turbopack (D-065): this transformer rewrites
 * styles in each script into class names, and `@kirana-style/postcss` compiles the whole project where the
 * stylesheet says `@kirana;`. The two sessions agree because a class name is a hash of what it
 * styles (D-037).
 *
 *   .parcelrc   { "extends": "@parcel/config-default",
 *                 "transformers": { "*.{js,mjs,jsx,ts,tsx}": ["@kirana-style/parcel-transformer", "..."] } }
 *   .postcssrc  { "plugins": { "@kirana-style/postcss": {} } }
 */
import { Driver } from "@kirana-style/compiler"
import {
  HostSession,
  createReporter,
  importCurrent,
  shouldCompile,
} from "@kirana-style/compiler/host"
import { Transformer } from "@parcel/plugin"

/** The part of Parcel's mutable asset the transformer uses. */
export type Asset = {
  filePath: string
  getCode: () => Promise<string>
  setCode: (code: string) => void
  invalidateOnFileChange: (file: string) => void
}

/** The part of Parcel's plugin logger the transformer uses. */
export type Logger = { warn: (diagnostic: { message: string }) => void }

const sessions = new Map<string, HostSession>()

/**
 * The session for a project root, one per worker. Its Driver opens again when `kirana.config.*`
 * changed, which Parcel answers by transforming every script again.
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

const reporter = createReporter()

/** Compiles one script asset in place; errors fail the build, warnings go to Parcel's logger. */
export async function transform({
  asset,
  options,
  logger,
}: {
  asset: Asset
  options: { projectRoot: string }
  logger: Logger
}): Promise<Asset[]> {
  const session = sessionFor(options.projectRoot)
  // Watched before the Driver opens, so fixing a configuration that failed to load runs this again.
  const configFile = session.configFile
  if (configFile) asset.invalidateOnFileChange(configFile)
  const driver = await session.driver()
  const source = await asset.getCode()
  if (!shouldCompile(asset.filePath, source, driver.libraries)) return [asset]
  // The engine compiles off Parcel's thread, so its other work goes on meanwhile, and each script
  // as the files it reads are now: the worker's engine keeps what it read until told.
  const result = await session.transform(asset.filePath, source, {
    map: false,
  })
  for (const dependency of result.dependencies)
    asset.invalidateOnFileChange(dependency)
  reporter.module(
    {
      warn: (message) => logger.warn({ message }),
      error: (message) => {
        throw new Error(message)
      },
    },
    asset.filePath,
    source,
    result.diagnostics
  )
  if (result.code !== undefined) asset.setCode(result.code)
  return [asset]
}

export default new Transformer({
  transform: transform as unknown as ConstructorParameters<
    typeof Transformer
  >[0]["transform"],
})
