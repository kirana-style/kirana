/**
 * A Kirana project held in memory, for the engine in a browser (KRN-CMP-012, D-113): its files are
 * written to the engine's file system, so imports, tokens and scale modules resolve as on disk, and
 * the language server answers on the same files. `openProject` takes the engine rather than
 * loading it, so the tests run the same code on the native engine and a directory.
 */
import { definitionNames } from "@kirana-style/compiler/definition-names"
import { engineJson } from "@kirana-style/compiler/engine-json"
import type { KiranaConfig } from "@kirana-style/core/config"

/** The file system calls a project makes: memfs's volume in a browser, `node:fs` in the tests. */
export type Volume = {
  mkdirSync: (path: string, options: { recursive: true }) => unknown
  writeFileSync: (path: string, data: string) => void
  rmSync: (path: string, options: { force: true }) => void
}

/** The engine's compilation session, as the binding gives it. */
export type Session = {
  transform: (
    id: string,
    code: string
  ) => {
    code?: string
    map?: string
    diagnostics: string
    cssChanged: boolean
    dependencies: string[]
  }
  stylesheet: (minify: boolean) => string
  /** Starts a dense build (D-084): from then on every module marks the names written into it. */
  markDense: () => void
  /** A finished bundle's stylesheet (D-086): what `named` and the rules use, and what was left out. */
  finishedStylesheet: (
    minify: boolean,
    named: string[]
  ) => { css: string; pruned: { variable: string; identity: string }[] }
  /** `text` with dense names, definitions `named` does not hold included. */
  denseStylesheet: (text: string, named: string[]) => string
  /** `code` with dense names; null when it names no Kirana class. */
  denseChunk: (code: string) => string | null
  diagnostics: () => string
  invalidate: (id: string) => string[]
  remove: (id: string) => boolean
}

/** The language server's session, as the binding gives it: JSON in, JSON out. */
export type LanguageSession = {
  request: (method: string, paramsJson: string) => string
  notify: (method: string, paramsJson: string) => string
}

/** What `openProject` needs from the engine. */
export type Engine = {
  Compiler: new (configJson: string) => Session
  LanguageServer: new (
    configJson: string,
    initializeParams: string
  ) => LanguageSession
  __volume: Volume
}

/** A notification the language server sends back. */
export type LanguageMessage = { method: string; params: unknown }

/**
 * The project's language server (KRN-DX-001, KRN-DX-004): what an editor asks over LSP, asked in
 * process. It starts on the first question, indexing the project, and from then on every file the
 * project writes is open in it with the text written.
 */
export type Language = {
  /**
   * A request, as an editor sends it (`textDocument/inlayHint` for the summary after `sx={…}`,
   * `textDocument/codeLens`, `textDocument/hover` …): its result. A file is named by its `uri`, and
   * positions count UTF-16 code units. A failed request throws its message.
   */
  request: (method: string, params: unknown) => unknown
  /** A notification; returns what the server sends back (`textDocument/publishDiagnostics`). */
  notify: (method: string, params: unknown) => LanguageMessage[]
  /** The URI of a file, relative to the root, as requests name it. */
  uri: (file: string) => string
}

/** A place in a file: line and column from 1, the column in UTF-16 code units as editors count. */
export type Position = { line: number; column: number }

/** A diagnostic, with its span as positions in the file it names as well as the engine's bytes. */
export type Diagnostic = {
  code: string
  name: string
  severity: "info" | "warning" | "error"
  /** The file, relative to the project root; empty for the project as a whole. */
  file: string
  message: string
  help: string[]
  /**
   * What an editor draws over the span, on a diagnostic whose span is exactly the entry it is about:
   * faded for one that never applies, struck through for a name CSS has replaced.
   */
  tag?: "unnecessary" | "deprecated"
  /** The diagnostic's row on the reference page, which an editor opens from its code. */
  href: string
  /** UTF-8 byte offsets, as the engine counts. */
  span: { start: number; end: number }
  /** Where the span starts and ends; undefined when the diagnostic names no file of the project. */
  start?: Position
  end?: Position
}

export type Transformed = {
  /** The rewritten module, still TypeScript and JSX; undefined when the module has no styles. */
  code?: string
  map?: string
  diagnostics: Diagnostic[]
  /** Whether the stylesheet changed. */
  cssChanged: boolean
  /** Files the module read while it compiled, relative to the root. */
  dependencies: string[]
}

export type ProjectOptions = {
  /** The configuration, already evaluated: what `kirana.config.ts`'s default export holds. */
  config?: KiranaConfig
  /** Where the project lives in the engine's file system. Default `/app`. */
  root?: string
  /** Files to write first, by path relative to the root. */
  files?: Readonly<Record<string, string>>
  /**
   * The language server's `initializationOptions`, as an editor sends them: `summaryLength`,
   * `codeLens`, `rootFontSize` …
   */
  language?: Readonly<Record<string, unknown>>
}

/** What a production build ships for the project's files. */
export type Production = {
  /** The code of each file the compiler rewrote, with dense names, by path relative to the root. */
  modules: Record<string, string>
  /**
   * The finished stylesheet, minified and in dense names: every rule, and the variable tokens and
   * keyframes the modules name or a rule reads, as a build writes it (D-084, D-086).
   */
  stylesheet: string
}

export type Project = {
  readonly root: string
  /** The configuration as the engine received it. */
  readonly configJson: string
  /**
   * Writes a file (relative to the root) and invalidates what read it: the files returned, relative
   * to the root, need transforming again.
   */
  write: (file: string, code: string) => string[]
  /** Removes a file, and what it contributed to the stylesheet. */
  remove: (file: string) => void
  /** Compiles a file written before. */
  transform: (file: string) => Transformed
  /** The stylesheet of every module transformed so far. */
  stylesheet: (minify?: boolean) => string
  /**
   * Every file of the project compiled as a production build compiles it, in a session of its own:
   * dense names, the stylesheet minified, the tokens nothing names left out. `transform`
   * and `stylesheet` keep the readable names.
   */
  production: () => Production
  /** Diagnostics about the project as a whole (token and relation checks). */
  diagnostics: () => Diagnostic[]
  /** The files written, relative to the root, in the order they were first written. */
  files: () => string[]
  /** The language server on the project's files. */
  language: Language
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** The position of a UTF-8 byte offset in `source`. */
export function positionOf(source: string, offset: number): Position {
  const before = decoder.decode(encoder.encode(source).subarray(0, offset))
  const lines = before.split("\n")
  return { line: lines.length, column: lines.at(-1)!.length + 1 }
}

/** A path relative to `root`, absolute as the engine needs it. */
function absolute(root: string, file: string): string {
  return `${root}/${file.replace(/^\.?\//, "")}`
}

/** An engine path back to one relative to `root`; a path outside it is kept as it is. */
function relative(root: string, file: string): string {
  return file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file
}

/** Opens a project on `engine`: the configuration becomes the engine's JSON, the files are written. */
export function openProject(
  engine: Engine,
  {
    config = {},
    root = "/app",
    files = {},
    language: initializationOptions = {},
  }: ProjectOptions = {}
): Project {
  const configJson = engineJson(root, config, {})
  const volume = engine.__volume
  volume.mkdirSync(root, { recursive: true })
  const session = new engine.Compiler(configJson)
  const prefix = config.names?.prefix ?? "k"
  const sources = new Map<string, string>()

  /** The language server, once a question started it, and the version of each file open in it. */
  let server: LanguageSession | undefined
  const versions = new Map<string, number>()
  const uri = (file: string) => `file://${absolute(root, file)}`
  const send = (method: string, params: unknown): LanguageMessage[] =>
    JSON.parse(
      server!.notify(method, JSON.stringify(params))
    ) as LanguageMessage[]
  /** Opens a written file in the server, or hands it the file's new text. */
  const sync = (file: string, text: string) => {
    const version = (versions.get(file) ?? 0) + 1
    versions.set(file, version)
    if (version === 1)
      send("textDocument/didOpen", {
        textDocument: { uri: uri(file), languageId: "", version, text },
      })
    else
      send("textDocument/didChange", {
        textDocument: { uri: uri(file), version },
        contentChanges: [{ text }],
      })
  }
  const started = (): LanguageSession => {
    if (server === undefined) {
      server = new engine.LanguageServer(
        configJson,
        JSON.stringify({
          rootUri: `file://${root}`,
          capabilities: {},
          initializationOptions,
        })
      )
      for (const [file, text] of sources) sync(file, text)
    }
    return server
  }

  const diagnosticsOf = (json: string): Diagnostic[] =>
    (JSON.parse(json) as Diagnostic[]).map((diagnostic) => {
      const source = sources.get(diagnostic.file)
      return source === undefined
        ? diagnostic
        : {
            ...diagnostic,
            start: positionOf(source, diagnostic.span.start),
            end: positionOf(source, diagnostic.span.end),
          }
    })

  const project: Project = {
    root,
    configJson,
    write(file, code) {
      const path = absolute(root, file)
      volume.mkdirSync(path.slice(0, path.lastIndexOf("/")), {
        recursive: true,
      })
      volume.writeFileSync(path, code)
      sources.set(relative(root, path), code)
      if (server !== undefined) sync(relative(root, path), code)
      return session.invalidate(path).map((id) => relative(root, id))
    },
    remove(file) {
      const path = absolute(root, file)
      volume.rmSync(path, { force: true })
      sources.delete(relative(root, path))
      session.remove(path)
      if (server !== undefined && versions.delete(relative(root, path)))
        send("textDocument/didClose", { textDocument: { uri: uri(file) } })
    },
    transform(file) {
      const path = absolute(root, file)
      const code = sources.get(relative(root, path))
      if (code === undefined)
        throw new Error(`${file} is not a file of this project`)
      const result = session.transform(path, code)
      return {
        code: result.code,
        map: result.map,
        diagnostics: diagnosticsOf(result.diagnostics),
        cssChanged: result.cssChanged,
        dependencies: result.dependencies.map((id) => relative(root, id)),
      }
    },
    stylesheet: (minify = false) => session.stylesheet(minify),
    production() {
      // A fresh session, as a build starts one: a dense build marks the names in every module it
      // compiles, and assigns codes from what it has seen, so the project's own session can do
      // neither. The chunks come first, as in a build: they name the definitions the stylesheet keeps.
      const build = new engine.Compiler(configJson)
      build.markDense()
      const modules: Record<string, string> = {}
      const named = new Set<string>()
      for (const [file, code] of sources) {
        const compiled = build.transform(absolute(root, file), code).code
        if (compiled === undefined) continue
        for (const name of definitionNames(compiled, prefix)) named.add(name)
        modules[file] = build.denseChunk(compiled) ?? compiled
      }
      const list = [...named]
      const { css } = build.finishedStylesheet(true, list)
      return { modules, stylesheet: build.denseStylesheet(css, list) }
    },
    diagnostics: () => diagnosticsOf(session.diagnostics()),
    files: () => [...sources.keys()],
    language: {
      request: (method, params) =>
        JSON.parse(started().request(method, JSON.stringify(params))),
      notify: (method, params) => {
        started()
        return send(method, params)
      },
      uri,
    },
  }
  for (const [file, code] of Object.entries(files)) project.write(file, code)
  return project
}
