import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { runBuild } from "../src/build.ts"
import type { SourceRegistry } from "../src/build.ts"
import { hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { checkInstalled, installedLine } from "../src/installed.ts"
import type { InstalledProblem } from "../src/installed.ts"
import type { Item, RegistryFile } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-installed-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (
  where: string,
  type: RegistryFile["type"],
  content: string
): RegistryFile => ({ path: where, type, content, hash: hashOf(content) })

/** A design system whose configuration a project spreads, and a relation only items read. */
const KIT: Item = {
  name: "kit",
  type: "design-system",
  version: "1.0.0",
  files: [
    file("kit/config.ts", "lib", "export const kitConfig = {}\n"),
    file(
      "kit/scope.ts",
      "lib",
      'import { css, relation } from "@kirana-style/core"\nexport const scope = relation("scope")\nexport const html = css(scope.anchor, { color: "black" })\n'
    ),
  ],
  setup: {
    config: { module: "@/registry/lib/kit/config", export: "kitConfig" },
  },
  // Flattened for the styles its items are, and building nothing of its own.
  flattened: { axis: "style", builds: { plain: {}, bold: {} } },
}

const opens = (...bases: string[]) =>
  `import { css, relation } from "@kirana-style/core"\nexport const collapsible = relation("collapsible")\nexport const root = css(collapsible.anchor, { display: "block" })\nexport const OPEN = {\n${bases.map((base) => `  ${base}: collapsible.within("[data-${base}]"),\n`).join("")}}\n`

/** A style module with one key per base, flattened by its registry for each style and base. */
const COLLAPSIBLE: Item = {
  name: "collapsible",
  type: "component",
  version: "1.0.0",
  registryDependencies: ["kit"],
  styles: [file("collapsible.styles.ts", "ui", opens("base", "aria"))],
  flattened: {
    axis: "style",
    builds: Object.fromEntries(
      ["plain", "bold"].map((style) => [
        style,
        {
          base: [file("collapsible.styles.ts", "ui", opens("base"))],
          aria: [file("collapsible.styles.ts", "ui", opens("aria"))],
        },
      ])
    ),
  },
  frameworks: {
    react: Object.fromEntries(
      ["base", "aria"].map((base) => [
        base,
        {
          files: [
            file(
              "collapsible.tsx",
              "ui",
              `import { css } from "@kirana-style/core"\nimport { OPEN, root } from "./collapsible.styles"\nconst shown = css({ opacity: { [OPEN.${base}]: 1 } })\nexport const Collapsible = () => <div sx={root}><div sx={shown} /></div>\n`
            ),
          ],
        },
      ])
    ),
  },
}

const reading = (base: string) =>
  `import { css } from "@kirana-style/core"\nimport { OPEN, root } from "@/registry/ui/collapsible.styles"\n\nexport const chevron = css({ rotate: { [OPEN.${base}]: "90deg" } })\nexport const Nav = () => <div sx={root}><span sx={chevron} /></div>\n`

/** A block whose markup on one base reads another base's key, as copied markup does. */
const NAV: Item = {
  name: "nav",
  type: "block",
  version: "1.0.0",
  registryDependencies: ["collapsible"],
  frameworks: {
    react: {
      base: { files: [file("nav.tsx", "component", reading("base"))] },
      aria: { files: [file("nav.tsx", "component", reading("base"))] },
    },
  },
}

const ITEMS = [KIT, COLLAPSIBLE, NAV]

const where = (problem: InstalledProblem) =>
  problem.where.map(
    ({ combination, designs }) => `${combination} ${designs.join(", ")}`
  )

describe("KRN-DX-034 checkInstalled", () => {
  it("finds a key only another base's build has, on the base and designs that install it", async () => {
    const report = await checkInstalled(ITEMS, { root })
    const errors = report.problems.filter(
      (problem) => problem.severity === "error"
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      item: "nav",
      code: "KRN1603",
      name: "dynamic-key",
      file: "src/components/nav.tsx",
      line: 4,
    })
    // The files as written have every base's key: only the flattened designs find it.
    expect(where(errors[0]!)).toEqual(["react/aria style=plain, style=bold"])
    expect(installedLine(errors[0]!)).toMatch(
      /^nav: src\/components\/nav\.tsx:4:\d+: error KRN1603 dynamic-key: .+ \[react\/aria \(style=plain, style=bold\)\]$/
    )
    expect(report.problems).toEqual(errors)
    // Every design but the flattened ones installs the same files: compiled once.
    expect(report.projects).toBeLessThan(report.installs)
    expect(report.skipped).toEqual([])
    // Nothing is left where the projects were assembled.
    expect(readdirSync(root).filter((name) => name.startsWith("."))).toEqual([])
  })

  it("passes once the markup reads its own base's key", async () => {
    const fixed: Item = {
      ...NAV,
      frameworks: {
        react: {
          ...NAV.frameworks!.react!,
          aria: { files: [file("nav.tsx", "component", reading("aria"))] },
        },
      },
    }
    const report = await checkInstalled([KIT, COLLAPSIBLE, fixed], { root })
    expect(report.problems).toEqual([])
  })

  it("limits the check to some items, frameworks and bases, or to the files as written", async () => {
    const one = await checkInstalled(ITEMS, {
      root,
      items: ["nav"],
      combinations: ["react/base"],
    })
    expect(one.problems).toEqual([])
    // Every design of the base: as written, every design kept, each style.
    expect(one.installs).toBe(4)
    const framework = await checkInstalled(ITEMS, {
      root,
      items: ["nav"],
      combinations: ["react"],
    })
    expect(framework.installs).toBe(8)
    const written = await checkInstalled(ITEMS, {
      root,
      items: ["nav"],
      designs: "written",
    })
    expect(written).toMatchObject({ problems: [], installs: 2, projects: 2 })
    const none = await checkInstalled(ITEMS, {
      root,
      combinations: ["vue"],
    })
    // The design system lists no framework: it installs on each of the registry's, none of them Vue.
    expect(none.installs).toBe(0)
  })

  it("says each item it reads, and refuses an item the registry does not have", async () => {
    const said: string[] = []
    await checkInstalled(ITEMS, {
      root,
      items: ["kit"],
      designs: "written",
      write: (text) => said.push(text),
    })
    expect(said).toEqual(["installed: kit\n"])
    await expect(
      checkInstalled(ITEMS, { root, items: ["nav", "gone"] })
    ).rejects.toThrow("gone: not an item of the registry")
    await expect(
      checkInstalled(ITEMS, { root, designSystem: "missing" })
    ).rejects.toThrow("missing: not an item of the registry")
  })

  it("installs the design system with every item, the one named, or none", async () => {
    const faulty: Item = {
      ...KIT,
      files: [
        ...KIT.files!,
        file(
          "kit/wrong.ts",
          "lib",
          'import { css } from "@kirana-style/core"\nexport const wrong = css({ colour: "red" })\n'
        ),
      ],
    }
    const lone: Item = {
      name: "lone",
      type: "lib",
      version: "1.0.0",
      files: [file("lone.ts", "lib", "export const lone = 1\n")],
    }
    // A registry with no framework at all: each item checked once, for every framework.
    const found = await checkInstalled([faulty, lone], {
      root,
      items: ["lone", "kit"],
    })
    // Found installing either item, said once.
    expect(found.problems.map(installedLine)).toEqual([
      "kit, installed with lone: src/lib/kit/wrong.ts:2:28: error KRN1201 unknown-property: colour is not a CSS property [every framework]",
    ])
    const named = await checkInstalled(
      [faulty, { ...lone, type: "design-system" }],
      {
        root,
        items: ["lone"],
        designSystem: "lone",
      }
    )
    expect(named.problems).toEqual([])
    const none = await checkInstalled([faulty, lone], {
      root,
      items: ["lone"],
      designSystem: false,
    })
    expect(none.problems).toEqual([])
  })

  it("reports an install that stops, and skips an item of another registry", async () => {
    const needsVue: Item = {
      ...NAV,
      name: "needs",
      registryDependencies: ["only-vue", "@acme/other"],
    }
    const onlyVue: Item = {
      name: "only-vue",
      type: "component",
      version: "1.0.0",
      frameworks: { vue: { ark: { files: [file("A.vue", "ui", "")] } } },
    }
    const missing: Item = {
      ...NAV,
      name: "missing",
      registryDependencies: ["gone"],
    }
    const foreign: Item = {
      ...NAV,
      name: "foreign",
      registryDependencies: ["@acme/other"],
    }
    const report = await checkInstalled(
      [KIT, COLLAPSIBLE, needsVue, onlyVue, missing, foreign],
      { root, items: ["needs", "missing", "foreign"], designs: "written" }
    )
    expect(report.problems.map(installedLine)).toEqual([
      "needs: error @registry/only-vue has no markup for react: it supports vue (ark) [react/aria; react/base]",
      "missing: error @registry/gone: not an item of the registry [react/aria; react/base]",
    ])
    expect(report.skipped).toEqual([
      "foreign on react/aria: needs @acme/other, another registry's",
      "foreign on react/base: needs @acme/other, another registry's",
    ])
  })

  it("reports a build that stops installing, for its design alone", async () => {
    const broken: Item = {
      ...COLLAPSIBLE,
      name: "broken",
      flattened: {
        axis: "style",
        builds: {
          plain: {
            base: [
              file(
                "broken.styles.ts",
                "ui",
                'import { x } from "@/registry/ui/nowhere"\nexport const y = x\n'
              ),
            ],
          },
        },
      },
      frameworks: { react: COLLAPSIBLE.frameworks!.react },
    }
    const report = await checkInstalled([KIT, broken], {
      root,
      items: ["broken"],
      combinations: ["react/base"],
    })
    expect(report.problems.map(installedLine)).toEqual([
      "broken: error @registry/broken: broken.styles.ts imports @/registry/ui/nowhere, which no item being installed provides [react/base (style=plain)]",
    ])
  })

  it("checks a base on Solid 2 in a project on Solid 2, and each value of an item's own axes", async () => {
    const solid: Item = {
      name: "card",
      type: "component",
      version: "1.0.0",
      flattened: {
        axes: {
          tone: {
            dark: [
              file(
                "card.styles.ts",
                "ui",
                'import { css } from "@kirana-style/core"\nexport const card = css({ colour: "black" })\n'
              ),
            ],
          },
        },
      },
      frameworks: {
        solid: {
          uisdk: {
            files: [
              file(
                "card.styles.ts",
                "ui",
                'import { css } from "@kirana-style/core"\nexport const card = css({ color: "white" })\n'
              ),
              file(
                "card.tsx",
                "ui",
                'import { card } from "./card.styles"\nexport const Card = () => <div sx={card} />\n'
              ),
            ],
          },
          ark: {
            files: [
              file(
                "card.tsx",
                "ui",
                'import { css } from "@kirana-style/core"\nexport const Card = () => <div sx={css({ color: "red" })} />\n'
              ),
            ],
          },
        },
      },
    }
    const report = await checkInstalled([solid], {
      root,
      requires: { solid: { uisdk: "solid2" } },
    })
    expect(report.problems.map(installedLine)).toEqual([
      expect.stringMatching(
        /^card: src\/components\/ui\/card\.styles\.ts:2:\d+: error KRN1201 unknown-property: colour is not a CSS property \[solid\/uisdk \(tone=dark\)\]$/
      ),
    ])
  })

  it("draws icons without the network, an Angular package's taken to have every icon", async () => {
    const angular: Item = {
      name: "chevron",
      type: "component",
      version: "1.0.0",
      frameworks: {
        angular: {
          ng: {
            files: [
              file(
                "chevron.ts",
                "ui",
                'import { Component } from "@angular/core"\nimport { IconPlaceholder } from "@/registry/ui/icon-placeholder"\n\n@Component({\n  selector: "ui-chevron",\n  imports: [IconPlaceholder],\n  template: `<svg iconPlaceholder lucide="ChevronRightIcon"></svg>`,\n})\nexport class Chevron {}\n'
              ),
              // A part drawn on its host, which is drawn inline.
              file(
                "spinner.ts",
                "ui",
                'import { Directive } from "@angular/core"\n\n@Directive({\n  selector: "svg[uiSpinner]",\n  host: { iconPlaceholder: "", lucide: "Loader2Icon" },\n})\nexport class Spinner {}\n'
              ),
            ],
          },
        },
      },
    }
    const report = await checkInstalled([angular], { root })
    expect(report).toMatchObject({ problems: [], installs: 2 })
  })

  it("names a configuration that does not load from the project's root", async () => {
    const failing: Item = {
      ...KIT,
      files: [
        file(
          "kit/config.ts",
          "lib",
          'import "not-a-package-anywhere"\nexport const kitConfig = {}\n'
        ),
      ],
    }
    const report = await checkInstalled([failing], { root })
    expect(report.problems).toEqual([
      {
        item: "kit",
        severity: "error",
        code: "KRN1901",
        name: "invalid-config",
        message: expect.stringMatching(/^loading kirana\.config\.ts: /),
        file: "kirana.config.ts",
        where: [{ combination: "every framework", designs: [] }],
      },
    ])
  })
})

describe("KRN-DX-034 installedLine", () => {
  it("writes what a problem has", () => {
    expect(
      installedLine({
        item: "a",
        severity: "warning",
        message: "m",
        file: "src/a.ts",
        where: [{ combination: "react/base", designs: [] }],
      })
    ).toBe("a: src/a.ts: warning m [react/base]")
  })
})

/** A source registry of the items above, for `ui build`. */
function source(directory: string, nav = reading("base")): string {
  const at = mkdtempSync(path.join(root, directory))
  const files: Record<string, string> = {
    "lib/kit/config.ts": KIT.files![0]!.content,
    "lib/kit/scope.ts": KIT.files![1]!.content,
    "ui/collapsible.styles.ts": opens("base", "aria"),
    "ui/collapsible.tsx": "export {}\n",
    "components/nav.tsx": nav,
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(at, name)), { recursive: true })
    writeFileSync(path.join(at, name), text)
  }
  const registry: SourceRegistry = {
    items: [
      {
        name: "kit",
        type: "design-system",
        version: "1.0.0",
        files: ["lib/kit/config.ts", "lib/kit/scope.ts"],
        setup: KIT.setup!,
      },
      {
        name: "nav",
        type: "block",
        version: "1.0.0",
        registryDependencies: ["kit"],
        styles: ["ui/collapsible.styles.ts"],
        frameworks: { react: { base: { files: ["components/nav.tsx"] } } },
      },
    ],
  }
  writeFileSync(path.join(at, "registry.json"), JSON.stringify(registry))
  return at
}

describe("KRN-DX-034 ui build --installed", () => {
  const run = async (cwd: string, ...args: string[]) => {
    let out = ""
    const code = await runBuild(args, cwd, (text) => void (out += text))
    return { code, out }
  }

  it("checks each item as installed, and writes nothing on an error", async () => {
    const at = source("build-", reading("missing"))
    const { code, out } = await run(at, "--installed")
    expect(code).toBe(1)
    expect(out).toMatch(
      /^installed: nav: src\/components\/nav\.tsx:4:\d+: error KRN1603 dynamic-key: .+ \[react\/base\]\n/
    )
    expect(out).toMatch(
      /installed: 4 install\(s\), 2 project\(s\) compiled, 1 error\(s\), 1 warning\(s\)\nbuild: 1 error\(s\) as installed, nothing written\n$/
    )
    expect(existsSync(path.join(at, "public"))).toBe(false)
  })

  it("builds what passes, limited by item, framework and base, and namespace", async () => {
    const at = source("build-ok-")
    const { code, out } = await run(
      at,
      "--item",
      "nav,kit",
      "--on",
      "react/base",
      "--as-written",
      "--namespace",
      "@acme"
    )
    expect(code).toBe(0)
    expect(out).toBe(
      "installed: 2 install(s), 2 project(s) compiled, 0 error(s), 0 warning(s)\nbuild: 2 item(s) and the index in public/r\n"
    )
    // Without the option the build checks nothing more.
    expect((await run(at)).out).toBe(
      "build: 2 item(s) and the index in public/r\n"
    )
    expect(await run(at, "--item", "gone")).toEqual({
      code: 1,
      out: "installed: gone: not an item of the registry\nbuild: 1 error(s) as installed, nothing written\n",
    })
  })
})

describe("KRN-DX-024 ui validate --installed", () => {
  const validate = async (cwd: string, ...args: string[]) => {
    let out = ""
    const code = await main(
      ["validate", ...args],
      cwd,
      (text) => void (out += text)
    )
    return { code, out }
  }

  it("checks the valid items it read as installed, with the index's runtimes", async () => {
    const at = mkdtempSync(path.join(root, "validate-"))
    for (const item of ITEMS)
      writeFileSync(path.join(at, `${item.name}.json`), JSON.stringify(item))
    writeFileSync(
      path.join(at, "index.json"),
      JSON.stringify({
        items: ITEMS.map(({ name, type, version }) => ({
          name,
          type,
          version,
        })),
        requires: {},
      })
    )
    const names = [...ITEMS.map((item) => `${item.name}.json`), "index.json"]
    const found = await validate(
      at,
      ...names,
      "--installed",
      "--on",
      "react/aria"
    )
    expect(found.code).toBe(1)
    expect(found.out).toContain("index.json: a valid index\n")
    expect(found.out).toContain(
      "installed: 12 install(s), 5 project(s) compiled, 1 error(s), 0 warning(s)\n"
    )
    // Without an index, and on a base where the markup is right; an item of another registry's
    // skipped.
    writeFileSync(
      path.join(at, "foreign.json"),
      JSON.stringify({
        ...NAV,
        name: "foreign",
        registryDependencies: ["@acme/other"],
      })
    )
    const right = await validate(
      at,
      "kit.json",
      "collapsible.json",
      "nav.json",
      "foreign.json",
      "--on",
      "react/base"
    )
    expect(right.code).toBe(0)
    expect(right.out).toContain(
      "installed: skipped foreign on react/base: needs @acme/other, another registry's\n"
    )
    // An invalid document stops before the check; an unknown option before anything.
    writeFileSync(path.join(at, "bad.json"), "{}")
    const bad = await validate(at, "bad.json", "nav.json", "--installed")
    expect(bad.code).toBe(1)
    expect(bad.out).not.toContain("installed:")
    expect(await validate(at, "nav.json", "--deep")).toEqual({
      code: 2,
      out: "kirana-style ui validate: unknown option --deep\n",
    })
  })
})
