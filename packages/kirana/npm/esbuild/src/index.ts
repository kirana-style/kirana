/**
 * The esbuild host adapter (KRN-INT-001, KRN-INT-003): `onLoad` compiles modules and loads the
 * stylesheet entry as the placeholder rule, and `onEnd` replaces it in the written CSS or in
 * `outputFiles` (`write: false`). It never interprets styles (D-028). A `naming` pattern that hashes
 * CSS keeps the placeholder's hash. With `sourcemap`, the stylesheet's map is spliced into the map
 * esbuild wrote for the CSS, linked, external or inline (KRN-OUT-012).
 */
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { Driver } from "@kirana-style/compiler"
import type { DriverOptions } from "@kirana-style/compiler"
import {
  HostSession,
  PLACEHOLDER,
  fillStylesheet,
  fillStylesheetMap,
  importCurrent,
  inlineMapUrl,
  linkMap,
  placeDiagnostics,
  readInlineMap,
  readMapComment,
  readSource,
  shouldCompile,
  stylesheetPath,
} from "@kirana-style/compiler/host"
import type {
  PlacedDiagnostic,
  RawSourceMap,
} from "@kirana-style/compiler/host"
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

/**
 * `text`, a stylesheet esbuild wrote at `file`, with `css` in place of the placeholder, and its map
 * beside it (`<file>.map`, read with `read`) or in its comment with the stylesheet's spliced in
 * (KRN-OUT-012). `undefined` when it holds no placeholder.
 */
function filled(
  text: string,
  css: string,
  map: (file: string) => RawSourceMap,
  file: string,
  read: (file: string) => string | undefined
): { text: string; map?: string } | undefined {
  const comment = readMapComment(text)
  const body = comment?.text ?? text
  const inline = comment && readInlineMap(comment.url)
  const beside = read(`${file}.map`)
  // esbuild writes a map for every output it writes when `sourcemap` is set.
  const around = inline ?? (JSON.parse(beside!) as RawSourceMap)
  const result = fillStylesheetMap(body, css, map(path.dirname(file)), around)
  if (result === undefined) return undefined
  const json = JSON.stringify(result.map)
  const rest = text.slice(body.length)
  return {
    text:
      result.text +
      (inline ? rest.replace(comment.url, inlineMapUrl(json)) : rest),
    // Both the file and the comment (`"both"`) hold the same map.
    map: beside === undefined ? undefined : json,
  }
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
      /**
       * Whether esbuild writes source maps (`sourcemap`): every module then records where its keys
       * were written, which the stylesheet's map points each rule at (KRN-OUT-012).
       */
      const maps = Boolean(build.initialOptions.sourcemap)
      let recorded: Driver | undefined
      const opened = async () => {
        const driver = await session()
        if (maps && recorded !== driver) {
          recorded = driver
          driver.recordWritten()
        }
        return driver
      }
      /** The stylesheet's map, its sources named from `folder`. */
      const mapOf = (driver: Driver, css: string) => (folder: string) =>
        JSON.parse(
          driver.sourceMap(css, { sourcesFrom: folder })
        ) as RawSourceMap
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
                written === undefined ? PLACEHOLDER : await liveStylesheet(),
              loader: "css" as const,
              watchFiles: [live],
            }
          : undefined
      )

      /**
       * The live stylesheet, and with source maps its map inline, which esbuild reads as the map
       * of what it loaded and carries into its own: sources named from the entry's folder.
       */
      const liveStylesheet = async () => {
        const driver = await opened()
        const css = driver.stylesheet(Boolean(build.initialOptions.minify))
        return maps
          ? linkMap(
              css,
              inlineMapUrl(
                driver.sourceMap(css, {
                  sourcesFrom: path.dirname(stylesheetFile),
                })
              )
            )
          : css
      }

      build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async ({ path: file }) => {
        const compiler = await opened()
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
        const compiler = await opened()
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
        const map = mapOf(compiler, css)
        if (result.outputFiles) {
          const files = result.outputFiles
          const at = new Map(files.map((file, index) => [file.path, index]))
          files.forEach((file, index) => {
            if (!file.path.endsWith(".css")) return
            if (!maps) {
              const source = fillStylesheet(file.text, css)
              if (source !== undefined) files[index] = outputFile(file, source)
              return
            }
            const done = filled(file.text, css, map, file.path, (name) =>
              at.has(name) ? files[at.get(name)!]!.text : undefined
            )
            if (done === undefined) return
            files[index] = outputFile(file, done.text)
            const beside = at.get(`${file.path}.map`)
            if (done.map !== undefined)
              files[beside!] = outputFile(files[beside!]!, done.map)
          })
          return project
        }
        for (const output of Object.keys(result.metafile!.outputs)) {
          const file = path.resolve(base(), output)
          if (!file.endsWith(".css") || !existsSync(file)) continue
          const text = await readFile(file, "utf8")
          if (!maps) {
            const source = fillStylesheet(text, css)
            if (source !== undefined) await writeFile(file, source)
            continue
          }
          const done = filled(text, css, map, file, (name) =>
            existsSync(name) ? readFileSync(name, "utf8") : undefined
          )
          if (done === undefined) continue
          await writeFile(file, done.text)
          if (done.map !== undefined) await writeFile(`${file}.map`, done.map)
        }
        return project
      })
    },
  }
}
