import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterAll, describe, expect, it } from "vite-plus/test"

import { check, hashOf } from "../src/check.ts"
import { main } from "../src/index.ts"
import { expandItem, shareItem } from "../src/share.ts"
import type { Base, Item, ItemDocument, RegistryFile } from "../src/types.ts"

const root = mkdtempSync(path.join(tmpdir(), "kirana-registry-share-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const file = (
  name: string,
  type: RegistryFile["type"],
  content: string
): RegistryFile => ({ path: name, type, content, hash: hashOf(content) })
const markup = (content: string, extra: Partial<Base> = {}): Base => ({
  files: [file("card.tsx", "ui", content)],
  ...extra,
})
const styles = (content: string) => [file("card.styles.ts", "ui", content)]

/** Entries equal within each map by base, and one that differs only in what it depends on. */
const CARD: Item = {
  name: "card",
  type: "component",
  version: "1.0.0",
  frameworks: {
    react: {
      base: markup("card\n"),
      aria: markup("card\n"),
      ark: markup("card\n", { registryDependencies: ["label"] }),
    },
    vue: { base: markup("card\n") },
  },
  flattened: {
    axis: "style",
    builds: {
      vega: {
        base: styles("vega\n"),
        aria: styles("vega\n"),
        "vue/base": styles("vega\n"),
      },
      nova: { base: [], aria: [] },
    },
    bases: { base: styles("own\n"), aria: styles("own\n") },
  },
  meta: { source: "acme" },
}

const SHARED: ItemDocument = {
  ...CARD,
  frameworks: {
    react: {
      base: markup("card\n"),
      aria: "base",
      ark: markup("card\n", { registryDependencies: ["label"] }),
    },
    vue: { base: markup("card\n") },
  },
  flattened: {
    axis: "style",
    builds: {
      vega: { base: styles("vega\n"), aria: "base", "vue/base": "base" },
      nova: { base: [], aria: [] },
    },
    bases: { base: styles("own\n"), aria: "base" },
  },
}

describe("D-145 entries shared between bases", () => {
  it("writes an entry equal to an earlier one of its map as its key, and reads it back whole", () => {
    const shared = shareItem(CARD)
    expect(shared).toEqual(SHARED)
    expect(Object.keys(shared)).toEqual(Object.keys(CARD))
    expect(JSON.stringify(expandItem(shared))).toBe(JSON.stringify(CARD))
    expect(check(shared).problems).toEqual([])
  })

  it("leaves an item with nothing to share as it is", () => {
    const { frameworks: _, flattened: __, ...bare } = CARD
    const builds: Item = {
      ...bare,
      flattened: { axis: "style", builds: { vega: { base: [] } } },
    }
    for (const item of [bare, builds]) {
      expect(shareItem(item)).toEqual(item)
      expect(expandItem(item)).toEqual(item)
    }
  })

  it("wants a shared entry to name one written out beside it", () => {
    expect(
      check({
        ...SHARED,
        frameworks: {
          react: { base: markup("card\n"), aria: "constructor", ark: "ark" },
          vue: { base: "react" },
        },
        flattened: {
          axis: "style",
          builds: {
            "a/b": { base: "vue/base", "vue/base": "aria", aria: [] },
          },
          bases: { base: "Not A Base", aria: 3 },
        },
      }).problems
    ).toEqual([
      {
        pointer: "/flattened/bases/base",
        message: expect.stringContaining("must"),
      },
      {
        pointer: "/flattened/bases/aria",
        message: "must be an array or a string",
      },
    ])
    expect(
      check({
        ...SHARED,
        frameworks: {
          react: { base: markup("card\n"), aria: "constructor", ark: "ark" },
          vue: { base: "react" },
        },
        flattened: {
          axis: "style",
          builds: {
            "a/b": { base: "vue/base", "vue/base": "aria", aria: [] },
          },
        },
      }).problems
    ).toEqual([
      {
        pointer: "/frameworks/react/aria",
        message: "names constructor, which is not beside it",
      },
      {
        pointer: "/frameworks/react/ark",
        message: "names ark, which is a key itself: name one written out",
      },
      {
        pointer: "/frameworks/vue/base",
        message: "names react, which is not beside it",
      },
      {
        pointer: "/flattened/builds/a~1b/base",
        message: "names vue/base, which is a key itself: name one written out",
      },
    ])
  })
})

describe("KRN-DX-034 ui build --share", () => {
  const run = async (cwd: string, ...args: string[]) => {
    let text = ""
    const code = await main(args, cwd, (part) => {
      text += part
    })
    return { code, text }
  }

  it("writes shared entries on request, which ui add and ui validate read whole", async () => {
    const sources = path.join(root, "source")
    mkdirSync(path.join(sources, "ui"), { recursive: true })
    writeFileSync(
      path.join(sources, "ui/card.tsx"),
      "export const Card = () => null\n"
    )
    const base = { files: ["ui/card.tsx"] }
    writeFileSync(
      path.join(sources, "registry.json"),
      JSON.stringify({
        items: [
          {
            name: "card",
            type: "component",
            version: "1.0.0",
            frameworks: { react: { base, aria: base } },
          },
        ],
      })
    )
    const written = (folder: string) =>
      JSON.parse(readFileSync(path.join(sources, folder, "card.json"), "utf8"))
        .frameworks.react as Record<string, unknown>
    expect((await run(sources, "build", "--out", "whole")).code).toBe(0)
    expect(written("whole").aria).toEqual(written("whole").base)
    expect((await run(sources, "build", "--share", "--out", "r")).code).toBe(0)
    expect(written("r")).toEqual({ base: written("whole").base, aria: "base" })
    expect(await run(sources, "validate", "r/card.json")).toEqual({
      code: 0,
      text: "r/card.json: a valid item\n",
    })

    // The source may name a base beside another too, written out in the item or as its key.
    const source = (aria: unknown) =>
      writeFileSync(
        path.join(sources, "registry.json"),
        JSON.stringify({
          items: [
            {
              name: "card",
              type: "component",
              version: "1.0.0",
              frameworks: { react: { base, aria } },
            },
          ],
        })
      )
    source("base")
    expect((await run(sources, "build", "--out", "named")).code).toBe(0)
    expect(written("named")).toEqual(written("whole"))
    source("ark")
    expect(await run(sources, "build", "--out", "wrong")).toEqual({
      code: 1,
      text: "card: /frameworks/react/aria names ark, which is not beside it\nbuild: 1 problem(s), nothing written\n",
    })

    // A project on the base that shares its markup gets the file.
    const app = path.join(root, "app")
    mkdirSync(path.join(app, "src"), { recursive: true })
    writeFileSync(
      path.join(app, "package.json"),
      '{ "dependencies": { "react": "19" } }'
    )
    writeFileSync(
      path.join(app, "tsconfig.json"),
      '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }'
    )
    writeFileSync(
      path.join(app, "kirana.config.ts"),
      `export default { ui: { base: "aria", registries: { "@acme": ${JSON.stringify(`${path.join(sources, "r")}/{name}.json`)} } } }\n`
    )
    const added = await run(app, "add", "@acme/card", "--no-check")
    expect(added.code).toBe(0)
    expect(added.text).toContain("@acme/card 1.0.0 · react/aria")
    expect(
      readFileSync(path.join(app, "src/components/ui/card.tsx"), "utf8")
    ).toBe("export const Card = () => null\n")
  })
})
