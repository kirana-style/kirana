/**
 * The esbuild host adapter (KRN-INT-001, KRN-INT-003): `onLoad` compiles modules and loads the
 * stylesheet entry as the placeholder rule, and `onEnd` replaces it in the written CSS or in
 * `outputFiles` (`write: false`). It never interprets styles (D-028). A `naming` pattern that hashes
 * CSS keeps the placeholder's hash.
 */
import { createHash } from "node:crypto"
import { existsSync, writeFileSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { Driver } from "@kirana-style/compiler"
import type { DriverOptions } from "@kirana-style/compiler"
import {
  HostSession,
  PLACEHOLDER,
  fillStylesheet,
  importCurrent,
  placeDiagnostics,
  readSource,
  shouldCompile,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import type { PlacedDiagnostic } from "@kirana-style/compiler/host"
import type { KiranaConfig } from "@kirana-style/core/config"
import type {
  Loader,
  OutputFile as EsbuildOutputFile,
  PartialMessage,
  Plugin,
} from "esbuild"

export type KiranaEsbuildOptions = {
  /** The project root: where `kirana.config.*` and `@kirana-style/core` are found. Default: the working directory. */
  root?: string
  /** Options that override `kirana.config.*`. */
  config?: KiranaConfig
  /** Report `info` diagnostics (such as `dynamic-bridged`) as warnings. */
  reportInfo?: boolean
  /** Injected Driver options (tests). */
  driver?: Pick<DriverOptions, "native" | "importModule">
}

const LOADERS: Record<string, Loader> = {
  tsx: "tsx",
  ts: "ts",
  mts: "ts",
  cts: "ts",
  jsx: "jsx",
}

/**
 * Diagnostics as esbuild's own messages, placed in the file they name as esbuild writes paths
 * (relative to its working directory), so `logLevel`, `result.warnings` and tools built on esbuild
 * show them like any other.
 */
function messages(
  placed: readonly PlacedDiagnostic[],
  root: string,
  base: string
): { errors: PartialMessage[]; warnings: PartialMessage[] } {
  const errors: PartialMessage[] = []
  const warnings: PartialMessage[] = []
  for (const diagnostic of placed) {
    const message: PartialMessage = {
      text: diagnostic.text,
      // Every diagnostic names its file; the position is unset when the file cannot be read.
      location: {
        file: path.relative(base, path.resolve(root, diagnostic.file)),
        line: diagnostic.line,
        column: diagnostic.column,
        length: diagnostic.length,
        lineText: diagnostic.lineText,
      },
      notes: diagnostic.help.map((text) => ({ text })),
    }
    if (diagnostic.severity === "error") errors.push(message)
    else warnings.push(message)
  }
  return { errors, warnings }
}

/** An output file with new text, in the shape esbuild gives them. */
function outputFile(file: EsbuildOutputFile, text: string): EsbuildOutputFile {
  return { ...file, contents: new TextEncoder().encode(text), text }
}

export default function kirana(options: KiranaEsbuildOptions = {}): Plugin {
  return {
    name: "kirana",
    setup(build) {
      const root = options.root ?? process.cwd()
      const stylesheetFile = stylesheetPath(root)
      // The written outputs are found through the metafile.
      build.initialOptions.metafile = true
      const base = () => build.initialOptions.absWorkingDir ?? process.cwd()
      const hosted = new HostSession(root, () =>
        Driver.create({
          root,
          config: options.config,
          importModule: importCurrent(),
          ...options.driver,
        })
      )
      const session = () => hosted.driver()
      // A rebuild (watch, serve, `rebuild()`): a changed `kirana.config.*` opens a new Driver, and
      // files changed on disk reach the engine, which keeps what it read until told.
      build.onStart(() => hosted.sync())

      // Watch and serve: the entry follows a file `onEnd` writes whenever the stylesheet changes, so a
      // rebuild loads the live stylesheet, which `serve` sends from its own copy of the outputs. The
      // first load, and every load of a one-shot build, is the placeholder.
      const live = path.join(
        tmpdir(),
        `kirana-esbuild-${createHash("sha256").update(root).digest("hex").slice(0, 12)}.css`
      )
      let written: string | undefined
      writeFileSync(live, "")
      build.onLoad({ filter: /stylesheet\.css$/ }, async ({ path: file }) =>
        file === stylesheetFile
          ? {
              contents:
                written === undefined
                  ? PLACEHOLDER
                  : (await session()).stylesheet(
                      Boolean(build.initialOptions.minify)
                    ),
              loader: "css" as const,
              watchFiles: [live],
            }
          : undefined
      )

      build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async ({ path: file }) => {
        const compiler = await session()
        if (!compiler.compiles(file)) return undefined
        const code = await readFile(file, "utf8")
        if (!shouldCompile(file, code, compiler.libraries)) return undefined
        // esbuild takes the code alone: a map would be built and dropped. The engine compiles off
        // esbuild's thread, so modules compile in parallel: a 1,000-module build 294 to 147 ms.
        const result = await hosted.transform(file, code, { map: false })
        const configFile = hosted.configFile
        return {
          contents: result.code ?? code,
          loader: LOADERS[file.slice(file.lastIndexOf(".") + 1)] ?? "js",
          ...messages(
            placeDiagnostics(result.diagnostics, () => code, options),
            compiler.root,
            base()
          ),
          // What the module's styles read, which esbuild watches only when it bundles them too.
          watchFiles: configFile
            ? [...result.dependencies, configFile]
            : result.dependencies,
        }
      })

      build.onEnd(async (result) => {
        const compiler = await session()
        const project = messages(
          placeDiagnostics(
            compiler.diagnostics(),
            (file) => readSource(compiler.root, file),
            options
          ),
          compiler.root,
          base()
        )
        // A build that failed wrote nothing to finish.
        if (project.errors.length > 0 || result.errors.length > 0)
          return project
        const css = compiler.stylesheet(Boolean(build.initialOptions.minify))
        if (css !== written) {
          written = css
          await writeFile(live, css)
        }
        if (result.outputFiles) {
          result.outputFiles.forEach((file, index) => {
            const source = file.path.endsWith(".css")
              ? fillStylesheet(file.text, css)
              : undefined
            if (source !== undefined)
              result.outputFiles![index] = outputFile(file, source)
          })
          return project
        }
        for (const output of Object.keys(result.metafile!.outputs)) {
          const file = path.resolve(base(), output)
          if (!file.endsWith(".css") || !existsSync(file)) continue
          const source = fillStylesheet(await readFile(file, "utf8"), css)
          if (source !== undefined) await writeFile(file, source)
        }
        return project
      })
    },
  }
}
