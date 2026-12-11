/**
 * The Jest host adapter (KRN-INT-003): a transformer that compiles a module's styles, then hands the
 * result to the project's transformer (`babel-jest` unless configured). No stylesheet is written.
 *
 *   transform: { "\\.[jt]sx?$": ["@kirana-style/jest", { transformer: "babel-jest" }] }
 *
 * Jest's `process` is synchronous, hence `Driver.createSync`. Jest caches a module by its own source:
 * after changing tokens another module reads, run Jest once with `--no-cache`.
 */
import { createRequire } from "node:module"
import path from "node:path"

import type { DriverOptions } from "@kirana-style/compiler"
import { Driver } from "@kirana-style/compiler"
import { createReporter, shouldCompile } from "@kirana-style/compiler/host"
import type { ReportContext } from "@kirana-style/compiler/host"
import type { KiranaConfig } from "@kirana-style/core/config"

export type KiranaJestOptions = {
  /** The project root: where `kirana.config.*` and `@kirana-style/core` are found. Default: the working directory. */
  root?: string
  /** Options that override `kirana.config.*`. */
  config?: KiranaConfig
  /** The transformer that runs after Kirana. Default: `babel-jest`. */
  transformer?: string
  /** Options for that transformer. */
  transformerConfig?: unknown
  /** Injected Driver options (tests). */
  driver?: Pick<DriverOptions, "native">
}

type Transformed = string | { code: string; map?: unknown }
type Transformer = {
  process: (source: string, file: string, options: unknown) => Transformed
}
type TransformerModule = Transformer & {
  createTransformer?: (config?: unknown) => Transformer
}

/** Warnings to the console; errors thrown, which fails the test file that imports the module. */
const REPORT: ReportContext = {
  warn: (message) => console.warn(message),
  error: (message) => {
    throw new Error(message)
  },
}

export function createTransformer(options: KiranaJestOptions = {}) {
  const root = options.root ?? process.cwd()
  let driver: Driver | undefined
  let next: Transformer | undefined
  const reporter = createReporter()
  const chained = () => {
    if (next) return next
    const loaded = createRequire(path.join(root, "package.json"))(
      options.transformer ?? "babel-jest"
    ) as TransformerModule | { default: TransformerModule }
    const module = "default" in loaded ? loaded.default : loaded
    next = module.createTransformer
      ? module.createTransformer(options.transformerConfig)
      : module
    return next
  }
  return {
    canInstrument: false,
    process(
      source: string,
      file: string,
      transformOptions: unknown
    ): Transformed {
      driver ??= Driver.createSync({
        root,
        config: options.config,
        ...options.driver,
      })
      let code = source
      if (shouldCompile(file, source, driver.libraries)) {
        const result = driver.transform(file, source, { map: false })
        // Every error fails the module as one, and a warning prints once per source text.
        reporter.module(REPORT, file, source, result.diagnostics)
        code = result.code ?? source
      }
      return chained().process(code, file, transformOptions)
    },
  }
}

export default { createTransformer }
