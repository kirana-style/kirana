/**
 * The manifest's menus against the code: VS Code checks neither a command's name nor
 * a context key's, and a wrong one is an entry that never shows.
 */
import { describe, expect, it } from "vite-plus/test"

import manifest from "../../package.json" with { type: "json" }
import {
  ACTIVE,
  CONVERT,
  EXPLAIN,
  RUNNING,
  SHOW_CSS,
  SUPPORTED,
} from "../../src/commands.ts"
import { LANGUAGES } from "../../src/server.ts"

const { commands, menus } = manifest.contributes
const declared = commands.map(({ command }) => command)
const palette = menus.commandPalette
const context = menus["editor/context"]
const entries = [...palette, ...context]

/** VS Code's own context keys that the clauses read. */
const BUILT_IN = ["editorLangId", "isInEmbeddedEditor"]

describe("the manifest", () => {
  it("names declared commands and context keys the extension sets", () => {
    for (const { command, when } of entries) {
      expect(declared).toContain(command)
      for (const key of when.match(/[\w.]+/g)!)
        if (key !== "in")
          expect([ACTIVE, RUNNING, SUPPORTED, ...BUILT_IN]).toContain(key)
    }
  })

  it("activates in the server's languages, the only list it repeats", () => {
    const prefix = "onLanguage:"
    expect(
      manifest.activationEvents
        .filter((event) => event.startsWith(prefix))
        .map((event) => event.slice(prefix.length))
    ).toEqual(LANGUAGES)
  })

  it("hides every command that needs a server while none runs", () => {
    expect(palette.map(({ command }) => command)).toEqual(declared)
    for (const { command, when } of entries)
      if (command === "kirana.restartServer") expect(when).toBe(ACTIVE)
      else expect(when.split(" && ")).toContain(RUNNING)
  })

  it("asks for a language wherever a command acts on the open file", () => {
    const onFile = [SHOW_CSS, EXPLAIN, CONVERT, "kirana.foldStyles"]
    const filed = palette.filter(({ command }) => onFile.includes(command))
    for (const { when } of [...filed, ...context])
      expect(when.split(" && ")).toContain(`editorLangId in ${SUPPORTED}`)
  })

  // An extension's keys win over the editor's own, and a chord on Ctrl+K makes a fork that uses
  // Ctrl+K alone (Cursor's inline edit) wait for a second key. No key is known free in every fork.
  it("binds no key, so it takes none of the editor's or its fork's", () => {
    expect(manifest.contributes).not.toHaveProperty("keybindings")
  })
})
