import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

import { afterAll, describe, expect, it, vi } from "vite-plus/test"

import type { Diagnostic, Driver, TransformResult } from "../src/index.ts"
import {
  FileChanges,
  HostSession,
  KIRANA_LIBRARIES,
  PLACEHOLDER,
  STYLE_BEARING,
  compiledLibraries,
  configFileOf,
  configVersion,
  createReporter,
  digestOf,
  decodeMappings,
  encodeMappings,
  fillStylesheet,
  fillStylesheetMap,
  fsUrl,
  inlineMapUrl,
  linkMap,
  readInlineMap,
  readMapComment,
  importCurrent,
  modifiedAt,
  packageDirectory,
  placeDiagnostics,
  sameFile,
  shouldCompile,
  slashed,
  compilesModule,
} from "../src/host.ts"
import type { RawSourceMap } from "../src/host.ts"

const created: string[] = []
afterAll(() =>
  created.forEach((directory) =>
    rmSync(directory, { recursive: true, force: true })
  )
)

/** A folder outside the repository with `files` written into it. */
function folder(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "kirana-host-"))
  created.push(root)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    writeFileSync(path.join(root, name), text)
  }
  return root
}

let edits = 0
/** Writes a file with a modification time later than any before, whatever the file system's resolution. */
function edit(file: string, text: string) {
  writeFileSync(file, text)
  const later = new Date(Date.now() + 5000 + edits++ * 1000)
  utimesSync(file, later, later)
}

/** A diagnostic of the catalogue at each severity, which the engine renders. */
const NAMES = {
  error: ["KRN1201", "unknown-property"],
  warning: ["KRN1104", "import-cycle"],
  info: ["KRN1601", "dynamic-bridged"],
} as const

const diagnostic = (severity: Diagnostic["severity"]): Diagnostic => ({
  code: NAMES[severity][0],
  name: NAMES[severity][1],
  severity,
  file: "a.tsx",
  span: { start: 0, end: 0 },
  message: severity,
  help: [],
  href: `https://kirana.style/docs/tooling/diagnostics#${NAMES[severity][1]}`,
})

describe("host helpers", () => {
  it("passes a module that reads a relation it imports to the engine", () => {
    for (const read of ["within", "parent", "after", "before", "nearest"])
      expect(STYLE_BEARING.test(`scope.${read}(":hover")`), read).toBe(true)
    expect(STYLE_BEARING.test("scope\n  .parent ()")).toBe(true)
    expect(STYLE_BEARING.test("scope.within; node.parentNode")).toBe(false)
  })

  it("passes a module that applies a relation's anchor to the engine", () => {
    expect(STYLE_BEARING.test(";() => [toggleScope.anchor];")).toBe(true)
    expect(STYLE_BEARING.test("[item?.anchor, x]")).toBe(true)
    expect(
      STYLE_BEARING.test("selection.anchorNode; a.anchor_; a.anchor$")
    ).toBe(false)
  })

  it("selects modules for hosts without filters", () => {
    expect(
      shouldCompile("/a/b.tsx", 'import { css } from "@kirana-style/core"')
    ).toBe(true)
    expect(shouldCompile("/a/b.tsx?tsr-split=component", "<a sx={x} />")).toBe(
      true
    )
    expect(shouldCompile("/a/b.css", '"@kirana-style/"')).toBe(false)
    expect(shouldCompile("/a/b.ts?raw", '"@kirana-style/"')).toBe(false)
    // A plugin's generated module, though its id ends in `.js` (@vitejs/plugin-rsc's CSS module).
    expect(
      shouldCompile("virtual:vite-rsc/css?type=rsc&lang.js", '"@kirana-style/"')
    ).toBe(false)
    expect(shouldCompile("\0plugin:helper.js", "<a sx={x} />")).toBe(false)
    expect(shouldCompile("C:\\a\\node_modules\\b.js", '"@kirana-style/"')).toBe(
      false
    )
    expect(shouldCompile("/a/b.ts", "export const x = 1")).toBe(false)
    // A listed library is compiled from node_modules, in npm's, pnpm's and Windows' layouts.
    const code = 'import { css } from "@kirana-style/core"'
    expect(
      shouldCompile("/app/node_modules/acme-ui/dist/a.js", code, ["acme-ui"])
    ).toBe(true)
    expect(
      compilesModule(
        "/app/node_modules/.pnpm/@acme+ui@1.0.0/node_modules/@acme/ui/a.js",
        ["@acme/ui"]
      )
    ).toBe(true)
    expect(
      compilesModule("C:\\app\\node_modules\\acme-ui\\a.js", ["acme-ui"])
    ).toBe(true)
    expect(compilesModule("/app/node_modules/acme-uix/a.js", ["acme-ui"])).toBe(
      false
    )
    expect(compilesModule("/app/src/a.ts", [])).toBe(true)
    // Yarn's Plug'n'Play: inside a zip archive of its cache, and the `__virtual__` path of a
    // package with peer dependencies.
    expect(
      compilesModule(
        "/home/me/.yarn/berry/cache/acme-ui-npm-1.0.0-0a1b2c3d4e-10c0.zip/node_modules/acme-ui/a.js",
        ["acme-ui"]
      )
    ).toBe(true)
    expect(
      compilesModule(
        "/app/.yarn/__virtual__/@acme-ui-virtual-0a1b2c3d4e/0/cache/@acme-ui-npm-1.0.0-0a1b2c3d4e-10c0.zip/node_modules/@acme/ui/a.js",
        ["@acme/ui"]
      )
    ).toBe(true)
    expect(
      compilesModule(
        "/app/.yarn/__virtual__/@acme-ui-virtual-0a1b2c3d4e/0/cache/@acme-ui-npm-1.0.0-0a1b2c3d4e-10c0.zip/node_modules/@acme/ui/a.js",
        []
      )
    ).toBe(false)
  })

  it("compiles Kirana's own style packages from node_modules without listing them", () => {
    const libraries = compiledLibraries([
      "acme-ui",
      "@kirana-style/preset-scales",
    ])
    expect(libraries).toEqual(["@kirana-style/preset-scales", "acme-ui"])
    const preset =
      "/app/node_modules/@kirana-style/preset-scales/src/compose.ts"
    expect(compilesModule(preset, compiledLibraries([]))).toBe(true)
    expect(compilesModule(preset, [])).toBe(false)
    // The runtime itself is what compiled calls are written against, never compiled.
    expect(
      compilesModule(
        "/app/node_modules/@kirana-style/core/src/index.ts",
        compiledLibraries([])
      )
    ).toBe(false)
  })

  it("lists every Kirana package that declares tokens or styles", () => {
    // A package whose own modules call these at the top level ships them uncompiled; an
    // application must compile it, or the first call throws in the browser.
    const packages = path.resolve(import.meta.dirname, "../..")
    const declaring =
      /^(?:export )?(?:const|let) \w+ = (?:defineTokens|css|keyframes|recipe|defineTheme)\(/m
    const found = readdirSync(packages)
      // The runtime is what compiled calls are written against; the compiler only quotes these
      // calls, in the sample file `init` writes.
      .filter((name) => name !== "core" && name !== "compiler")
      .filter((name) => {
        const sources = path.join(packages, name, "src")
        let files: string[]
        try {
          files = readdirSync(sources, { recursive: true }) as string[]
        } catch {
          return false
        }
        return files.some(
          (file) =>
            /\.[cm]?tsx?$/.test(file) &&
            declaring.test(readFileSync(path.join(sources, file), "utf8"))
        )
      })
      .map(
        (name) =>
          (
            JSON.parse(
              readFileSync(path.join(packages, name, "package.json"), "utf8")
            ) as { name: string }
          ).name
      )
    expect([...found].sort()).toEqual([...KIRANA_LIBRARIES].sort())
  })

  it("fills the placeholder, or says there is none", () => {
    expect(fillStylesheet(`a{}${PLACEHOLDER}`, ".x{}")).toBe("a{}.x{}")
    expect(fillStylesheet("a{}", ".x{}")).toBeUndefined()
    expect(digestOf("a")).not.toBe(digestOf("b"))
  })

  it("reports each module's warnings once per text, and errors every time", () => {
    const warnings: string[] = []
    const context = {
      warn: (message: string) => void warnings.push(message),
      error: (message: string): never => {
        throw new Error(message)
      },
    }
    const reporter = createReporter()
    const found = [diagnostic("warning"), diagnostic("info")]
    reporter.module(context, "a.tsx", "one", found)
    reporter.module(context, "a.tsx", "one", found)
    expect(warnings).toHaveLength(1)
    reporter.module(context, "a.tsx", "two", found)
    expect(warnings).toHaveLength(2)
    // A compile with nothing to report forgets the text, so the warning is new again after it.
    reporter.module(context, "a.tsx", "three", [])
    reporter.module(context, "a.tsx", "two", found)
    expect(warnings).toHaveLength(3)
    expect(() =>
      reporter.module(context, "a.tsx", "two", [diagnostic("error")])
    ).toThrow("error")

    const verbose = createReporter({ reportInfo: true })
    verbose.project(context, "/nowhere", found)
    verbose.project(context, "/nowhere", found)
    expect(warnings).toHaveLength(5)
  })
})

describe("module ids on every platform", () => {
  it("writes a Windows path as Vite does, and changes nothing on POSIX", () => {
    const windows = "C:\\app\\node_modules\\@kirana-style\\core\\stylesheet.css"
    expect(slashed(windows, "\\")).toBe(
      "C:/app/node_modules/@kirana-style/core/stylesheet.css"
    )
    expect(sameFile(windows, slashed(windows, "\\"), "\\")).toBe(true)
    expect(fsUrl(windows, "\\")).toBe(
      "/@fs/C:/app/node_modules/@kirana-style/core/stylesheet.css"
    )
    const posix = "/app/a\\b/stylesheet.css"
    expect(slashed(posix, "/")).toBe(posix)
    expect(sameFile(posix, "/app/a/b/stylesheet.css", "/")).toBe(false)
    expect(fsUrl(posix, "/")).toBe("/@fs/app/a\\b/stylesheet.css")
    // This platform's own separator by default.
    expect(fsUrl(path.resolve("/x.css"))).toMatch(/^\/@fs\/[^/]/)
    expect(sameFile(path.resolve("/x.css"), path.resolve("/x.css"))).toBe(true)
  })
})

describe("installed packages", () => {
  const root = folder({
    "package.json": "{}",
    "node_modules/open/package.json": '{"name":"open"}',
    "node_modules/hidden/package.json":
      '{"name":"hidden","exports":{".":"./index.js"}}',
    "node_modules/hidden/index.js": "",
  })

  it("finds a package whose exports leave out its package.json, by its real path", () => {
    expect(packageDirectory("hidden", root)).toBe(
      path.join(root, "node_modules/hidden")
    )
    expect(packageDirectory("missing", root)).toBeUndefined()
  })

  it("resolves the package.json, then looks in node_modules, where findPackageJSON is missing or finds nothing", () => {
    // Bun's `node:module` has no `findPackageJSON`.
    expect(packageDirectory("open", root, undefined)).toBe(
      path.join(root, "node_modules/open")
    )
    expect(packageDirectory("hidden", root, undefined)).toBe(
      path.join(root, "node_modules/hidden")
    )
    expect(packageDirectory("hidden", root, () => undefined)).toBe(
      path.join(root, "node_modules/hidden")
    )
    expect(packageDirectory("missing", root, undefined)).toBeUndefined()
  })
})

describe("diagnostics placed for a host's own messages", () => {
  const at = (
    severity: Diagnostic["severity"],
    start: number,
    end: number,
    file = "a.tsx"
  ): Diagnostic => ({
    ...diagnostic(severity),
    file,
    span: { start, end },
    help: ["a help line"],
  })

  it("places each in its line, counting bytes, and leaves infos out unless asked", () => {
    // "é" is two bytes: the second line starts at byte 7.
    const source = 'é = 1\nconst x = css({ colour: "red" })\nlast'
    const start = Buffer.from(source).indexOf("colour")
    const placed = placeDiagnostics(
      [at("error", start, start + 6), at("info", 0, 1)],
      () => source
    )
    expect(placed).toEqual([
      {
        severity: "error",
        text: "error (unknown-property)",
        name: "unknown-property",
        file: "a.tsx",
        line: 2,
        column: 16,
        length: 6,
        lineText: 'const x = css({ colour: "red" })',
        help: ["a help line"],
      },
    ])
    const verbose = placeDiagnostics([at("info", 0, 3)], () => source, {
      reportInfo: true,
    })
    expect(verbose).toMatchObject([
      { severity: "info", line: 1, column: 0, length: 3, lineText: "é = 1" },
    ])
  })

  it("cuts a span at its line's end, and keeps no position where the source is unknown", () => {
    const source = "one\nlast line"
    const [spanning] = placeDiagnostics([at("warning", 1, 9)], () => source)
    expect(spanning).toMatchObject({ line: 1, column: 1, length: 2 })
    const [last] = placeDiagnostics([at("warning", 6, 99)], () => source)
    expect(last).toMatchObject({ line: 2, column: 2, length: 7 })
    const [unread] = placeDiagnostics([at("warning", 0, 1)], () => undefined)
    expect(unread!.line).toBeUndefined()
    const [project] = placeDiagnostics([at("warning", 0, 1, "")], () => source)
    expect(project!.line).toBeUndefined()
  })
})

/** A Driver's invalidations and removals, recorded. */
function recorder() {
  const calls: string[] = []
  return {
    calls,
    driver: {
      invalidate: (file: string) => (calls.push(`invalidate ${file}`), []),
      remove: (file: string) => (calls.push(`remove ${file}`), true),
    } as Pick<Driver, "invalidate" | "remove">,
  }
}

const result = (
  dependencies: string[],
  cssChanged = false
): TransformResult => ({
  code: "",
  diagnostics: [],
  cssChanged,
  dependencies,
})

describe("files changed on disk", () => {
  it("knows a file's modification time, and that a deleted one has none", () => {
    const root = folder({ "a.ts": "" })
    expect(modifiedAt(path.join(root, "a.ts"))).toBeTypeOf("number")
    expect(modifiedAt(path.join(root, "gone.ts"))).toBeUndefined()
  })

  it("invalidates what changed and removes what is gone, once each", () => {
    const root = folder({ "card.ts": "", "tokens.ts": "", "sizes.ts": "" })
    const file = (name: string) => path.join(root, name)
    const { calls, driver } = recorder()
    const changes = new FileChanges()
    // A file that cannot be read (inside an archive) is not followed.
    changes.record(file("card.ts"), [
      file("tokens.ts"),
      file("sizes.ts"),
      file("archive.zip/x.ts"),
    ])
    expect(changes.check(driver)).toBe(false)
    edit(file("tokens.ts"), "changed")
    rmSync(file("sizes.ts"))
    expect(changes.check(driver)).toBe(true)
    expect(calls.splice(0)).toEqual([
      `invalidate ${file("tokens.ts")}`,
      `remove ${file("sizes.ts")}`,
    ])
    // Changed again before any module read it: the engine reads it afresh anyway, and
    // invalidating a file it holds nothing of would resolve every import again.
    edit(file("tokens.ts"), "again")
    expect(changes.check(driver)).toBe(true)
    expect(calls.splice(0)).toEqual([])
    // Read again, then changed: invalidated again. The gone file is forgotten.
    changes.record(file("other.ts"), [file("tokens.ts")])
    edit(file("tokens.ts"), "third")
    changes.check(driver, [
      file("tokens.ts"),
      file("sizes.ts"),
      file("never.ts"),
    ])
    expect(calls).toEqual([`invalidate ${file("tokens.ts")}`])
  })

  it("compiles a module as the files it reads are now, again when one it reads for the first time changed", async () => {
    const root = folder({ "card.ts": "", "tokens.ts": "", "sizes.ts": "" })
    const file = (name: string) => path.join(root, name)
    const { calls, driver } = recorder()
    const changes = new FileChanges()
    const compiles: string[][] = []
    const compile =
      (dependencies: string[], cssChanged = false) =>
      async () => (
        compiles.push(dependencies),
        result(dependencies, cssChanged)
      )
    await changes.transform(
      driver,
      file("card.ts"),
      compile([file("tokens.ts")])
    )
    // What it read last time is checked before it compiles.
    edit(file("tokens.ts"), "changed")
    await changes.transform(
      driver,
      file("card.ts"),
      compile([file("tokens.ts")])
    )
    expect(calls.splice(0)).toEqual([`invalidate ${file("tokens.ts")}`])
    expect(compiles.splice(0)).toHaveLength(2)
    // Another module read `sizes.ts` before it changed; `card.ts` reads it for the first time, so
    // it is compiled again once the engine has dropped it, and the first compile's styles count.
    await changes.transform(
      driver,
      file("other.ts"),
      compile([file("sizes.ts")])
    )
    compiles.splice(0)
    edit(file("sizes.ts"), "changed")
    const second = await changes.transform(
      driver,
      file("card.ts"),
      compile([file("tokens.ts"), file("sizes.ts")], true)
    )
    expect(calls).toEqual([`invalidate ${file("sizes.ts")}`])
    expect(compiles).toHaveLength(2)
    expect(second.cssChanged).toBe(true)
  })
})

describe("the configuration a session reads", () => {
  it("names the file and when it changed, or nothing without one", () => {
    const root = folder({ "package.json": "{}" })
    expect(configFileOf(root)).toBeUndefined()
    expect(configVersion(root)).toBe("")
    const config = path.join(root, "kirana.config.json")
    edit(config, "{}")
    expect(configFileOf(root)).toBe(config)
    const version = configVersion(root)
    expect(version).toContain(config)
    edit(config, "{ }")
    expect(configVersion(root)).not.toBe(version)
  })

  it("imports the configuration as it is now, and other modules once", async () => {
    const root = folder({ "kirana.config.mjs": "export default { n: 1 }\n" })
    const config = pathToFileURL(path.join(root, "kirana.config.mjs")).href
    const urls: string[] = []
    const load = importCurrent((url) => (urls.push(url), import(url)))
    expect(await load(config)).toMatchObject({ default: { n: 1 } })
    edit(path.join(root, "kirana.config.mjs"), "export default { n: 2 }\n")
    expect(await load(config)).toMatchObject({ default: { n: 2 } })
    expect(urls.every((url) => url.startsWith(`${config}?t=`))).toBe(true)
    const parser = pathToFileURL(path.join(root, "parser.mjs")).href
    writeFileSync(path.join(root, "parser.mjs"), "export const p = 1\n")
    await load(parser)
    expect(urls.at(-1)).toBe(parser)
    // The default loader is Node.js's own `import()`.
    expect(importCurrent()).toBeTypeOf("function")
  })
})

describe("a host's session", () => {
  const open = (root: string) =>
    vi.fn(async () => {
      const text = readFileSync(path.join(root, "kirana.config.json"), "utf8")
      if (text.includes("broken")) throw new Error("kirana.config.json: broken")
      return { root, ...recorder().driver, text } as unknown as Driver
    })

  it("opens once, again after a failed opening, and again when the configuration changes", async () => {
    const root = folder({
      "package.json": "{}",
      "kirana.config.json": "broken",
    })
    const opening = open(root)
    const session = new HostSession(root, opening)
    expect(session.root).toBe(root)
    expect(session.configFile).toBe(path.join(root, "kirana.config.json"))
    expect(session.refresh()).toBe(false)
    await expect(session.driver()).rejects.toThrow("broken")
    await expect(session.driver()).rejects.toThrow("broken")
    expect(opening).toHaveBeenCalledTimes(2)
    edit(path.join(root, "kirana.config.json"), "{}")
    const first = await session.driver()
    expect(await session.driver()).toBe(first)
    expect(session.refresh()).toBe(false)
    edit(path.join(root, "kirana.config.json"), '{"names":{"prefix":"ds"}}')
    expect(session.refresh()).toBe(true)
    expect(await session.driver()).not.toBe(first)
  })

  it("keeps a Driver opened after an edit when the opening before it fails late", async () => {
    const root = folder({ "package.json": "{}", "kirana.config.json": "{}" })
    let fail: (error: Error) => void = () => {}
    const later = {} as Driver
    const openings = [
      new Promise<Driver>((_, reject) => (fail = reject)),
      Promise.resolve(later),
    ]
    const session = new HostSession(root, () => openings.shift()!)
    const first = session.driver()
    edit(path.join(root, "kirana.config.json"), '{"names":{"prefix":"ds"}}')
    expect(session.refresh()).toBe(true)
    expect(await session.driver()).toBe(later)
    fail(new Error("the old configuration"))
    await expect(first).rejects.toThrow("the old configuration")
    expect(await session.driver()).toBe(later)
  })

  it("at a build's start, hands the open Driver the files changed since, or drops it", async () => {
    const root = folder({
      "package.json": "{}",
      "kirana.config.json": "{}",
      "tokens.ts": "",
    })
    const tokens = path.join(root, "tokens.ts")
    const invalidated: string[] = []
    const session = new HostSession(root, async () => {
      const text = readFileSync(path.join(root, "kirana.config.json"), "utf8")
      if (text.includes("broken")) throw new Error("broken")
      return {
        invalidate: (file: string) => (invalidated.push(file), []),
        remove: () => true,
        transformAsync: async () => result([tokens]),
      } as unknown as Driver
    })
    // Nothing open yet: nothing to do.
    await session.sync()
    await session.transform(path.join(root, "card.ts"), "", { map: false })
    edit(tokens, "changed")
    await session.sync()
    expect(invalidated).toEqual([tokens])
    const first = await session.driver()
    edit(path.join(root, "kirana.config.json"), "broken")
    await session.sync()
    // The opening fails; the next build's start finds nothing open.
    await expect(session.driver()).rejects.toThrow("broken")
    const failing = session.driver().catch(() => undefined)
    await session.sync()
    await failing
    edit(path.join(root, "kirana.config.json"), "{}")
    expect(await session.driver()).not.toBe(first)
  })
})

describe("the stylesheet's map in a host's output (KRN-OUT-012)", () => {
  it("decodes and encodes mappings, segments of one to five fields", () => {
    const lines = [
      [[0], [2, 0, 3, 4], [9, 1, 0, 0, 2]],
      [],
      [
        [1, 0, 5, 1],
        [40, 1, 70, 3000],
      ],
    ]
    const text = encodeMappings(lines)
    // As `@jridgewell/sourcemap-codec` encodes them.
    expect(text).toBe("A,EAGI,OCHJE;;CDKC,uCCiEu7F")
    expect(decodeMappings(text)).toEqual(lines)
    expect(decodeMappings("")).toEqual([[]])
  })

  const own: RawSourceMap = {
    version: 3,
    file: "kirana.css",
    sources: ["src/a.ts"],
    sourcesContent: ["const a = css({})"],
    names: [],
    // `.a{…}` from the start, then an unmapped run from column 6.
    mappings: encodeMappings([[[0, 0, 0, 10], [3, 0, 0, 16], [6]]]),
  }

  it("splices the stylesheet's map into the host's, moving what follows", () => {
    const host: RawSourceMap = {
      version: 3,
      file: "out.css",
      sources: ["b.css"],
      names: ["n"],
      mappings: encodeMappings([
        [[0, 0, 0, 0]],
        [
          [0, 0, 1, 0],
          [4, 0, 1, 2, 0],
        ],
        [[1, 0, 2, 0]],
        [
          [0, 0, 3, 0],
          [1, 0, 3, 1],
        ],
        [[0, 0, 4, 0]],
      ]),
    }
    // The placeholder from line 1 column 4 to line 3 column 1, as esbuild prints it.
    const source = `.x{}\n.y{}.kirana-placeholder {\n  --kirana: "stylesheet";\n}.z{}\n.w{}`
    const css = ".a{x:1}\n.b{y:2}"
    const filled = fillStylesheetMap(source, css, own, host)!
    expect(filled.text).toBe(".x{}\n.y{}.a{x:1}\n.b{y:2}.z{}\n.w{}")
    expect(filled.map).toMatchObject({
      version: 3,
      file: "out.css",
      sources: ["b.css", "src/a.ts"],
      sourcesContent: [null, "const a = css({})"],
      names: ["n"],
    })
    expect(decodeMappings(filled.map.mappings)).toEqual([
      [[0, 0, 0, 0]],
      // The host's `.y`, then the stylesheet's first line from column 4.
      [[0, 0, 1, 0], [4, 1, 0, 10], [7, 1, 0, 16], [10]],
      // Its second line, which has no segment of its own; the host's `.z` moves to its end.
      [[7, 0, 3, 1]],
      [[0, 0, 4, 0]],
    ])
  })

  it("maps only the stylesheet when the host writes no map, apart from what is around it", () => {
    const unmapped: RawSourceMap = {
      ...own,
      sourcesContent: undefined,
      mappings: encodeMappings([[[1, 0, 0, 10]]]),
    }
    const filled = fillStylesheetMap(
      `.p{}${PLACEHOLDER}.q{}`,
      ".a{}",
      unmapped
    )!
    expect(filled.text).toBe(".p{}.a{}.q{}")
    expect(filled.map).toEqual({
      version: 3,
      file: "kirana.css",
      sources: ["src/a.ts"],
      sourcesContent: [null],
      names: [],
      mappings: encodeMappings([[[4], [5, 0, 0, 10], [8]]]),
    })
    expect(fillStylesheetMap(".p{}", ".a{}", own)).toBeUndefined()
    // A placeholder on a later line, a map with names, and a stylesheet line without segments.
    const named = fillStylesheetMap(`.p{}\n\n${PLACEHOLDER}\n`, ".a{}\n.b{}", {
      ...own,
      names: ["x"],
      mappings: encodeMappings([[[0, 0, 0, 10, 0]]]),
    })!
    expect(named.text).toBe(".p{}\n\n.a{}\n.b{}\n")
    expect(named.map.names).toEqual(["x"])
    expect(decodeMappings(named.map.mappings)).toEqual([
      [],
      [],
      [[0, 0, 0, 10, 0]],
      [[4]],
    ])
  })

  it("links a map from the end of a stylesheet, by file or inline, and reads it back", () => {
    expect(linkMap(".a{}", "a.css.map")).toBe(
      ".a{}\n/*# sourceMappingURL=a.css.map */\n"
    )
    expect(linkMap(".a{}\n", "a.css.map")).toBe(
      ".a{}\n/*# sourceMappingURL=a.css.map */\n"
    )
    const url = inlineMapUrl(own)
    expect(url).toBe(inlineMapUrl(JSON.stringify(own)))
    expect(readInlineMap(url)).toEqual(own)
    expect(
      readInlineMap(url.replace(";base64", ";charset=utf-8;base64"))
    ).toEqual(own)
    expect(readInlineMap("a.css.map")).toBeUndefined()
    expect(readMapComment(linkMap(".a{}", url))).toEqual({ text: ".a{}", url })
    expect(readMapComment(".a{}")).toBeUndefined()
  })
})
