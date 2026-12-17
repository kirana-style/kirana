import { describe, expect, it } from "vite-plus/test"

import { addProperty, codeOf, findList, neverRuns } from "../src/host-config.ts"

/** What follows the list `findList` finds, up to the end of its line. */
const listIn = (text: string, key = "plugins") => {
  const at = findList(text, key)
  return typeof at === "number" ? text.slice(at).trim().split("\n")[0] : at
}

describe("D-066 a host's configuration module", () => {
  it("sets comments, strings and regular expressions aside, every position kept", () => {
    const blanked = (text: string) => {
      const code = codeOf(text)
      expect(code).toHaveLength(text.length)
      return code.replace(/ +/g, " ")
    }
    expect(blanked("a // {\nb /* {\n} */ c")).toBe("a \nb \n c")
    expect(blanked("a // {")).toBe("a ")
    expect(blanked("a /* {")).toBe("a ")
    expect(blanked(`f("{", '\\'{', x)`)).toBe(`f(" , ' , x)`)
    expect(blanked('a "{')).toBe('a " ')
    // A template literal's own strings and braces, nested as they may be.
    expect(blanked("`{${f({ a: `}` }, '}')}{` + {")).toBe("` + {")
    expect(blanked("`${{")).toBe("` ")
    // A slash after a value divides.
    expect(blanked("[/[/'{]\\/{/g, a / b, return /{/, (a) / {")).toBe(
      "[ , a / b, return , (a) / {"
    )
    expect(blanked("= / {")).toBe("= / {")
  })

  it("finds the configuration's own list, written out or given by lazyPlugins", () => {
    for (const text of [
      "export default { plugins: [own()] }",
      "export default defineConfig({ plugins: [own()] })",
      "export default defineConfig(({ mode }) => ({ plugins: [own()] }))",
      "export default defineConfig(async () => {\n  const a = { b: 1 }\n  return { plugins: [own()] }\n})",
      "const config: UserConfig = { plugins: [own()] }\nexport default config",
      'module.exports = { "plugins": [own()] }',
      "export default defineConfig({ plugins: lazyPlugins(() => [own()] })",
      "export default defineConfig({ plugins: lazyPlugins(async () => ([own()] })",
      "export default defineConfig({ plugins: lazyPlugins(function () { return [own()] }) })",
      "export default defineConfig({\n  plugins: lazyPlugins(async () => {\n    const { own } = await import('own')\n    return [own()] }),\n})",
      // Not the ones in a comment, a string or another plugin's options.
      "// plugins: [no()]\nexport default { css: { postcss: { plugins: [no()] } }, plugins: [own()] }",
      'export default { define: { a: "plugins: [no()]" }, plugins: [own()] }',
    ])
      expect(listIn(text), text).toMatch(/^own\(\)\]/)
    expect(
      listIn("export default { integrations: [own()] }", "integrations")
    ).toBe("own()] }")
  })

  it("finds no list where the configuration has no such key", () => {
    expect(findList("export default defineConfig({})", "plugins")).toBe("none")
    expect(
      findList(
        "export default { css: { postcss: { plugins: [] } } }",
        "plugins"
      )
    ).toBe("none")
  })

  it("leaves any other shape to a person", () => {
    for (const text of [
      "export default { plugins: shared }",
      "export default { plugins }",
      "export default { plugins /* shared */, a: 1 }",
      "export default { plugins: lazyPlugins(load) }",
      "export default { plugins: lazyPlugins(() => load()) }",
      // Which of two lists runs is the project's to know.
      "export default { plugins: lazyPlugins(() => { if (a) return []\n return [b()] }) }",
      "export default { plugins: lazyPlugins(() => { return load() }) }",
      "export default [{ plugins: [a()] }, { plugins: [b()] }]",
    ])
      expect(findList(text, "plugins"), text).toBeUndefined()
  })

  it("adds a property, never a second one of its name", () => {
    const add = (text: string) =>
      addProperty(text, /defineConfig\(\s*\{/, ["a"], "a: 1")
    expect(add("defineConfig({})")).toBe("defineConfig({ a: 1 })")
    expect(add("defineConfig({ b })")).toBe("defineConfig({\n  a: 1, b })")
    for (const text of [
      "// defineConfig({})",
      "defineConfig({ a: 2 })",
      "defineConfig({ a })",
      'defineConfig({ b: 1, "a": 2 })',
      // It may bring one.
      "defineConfig({ ...shared })",
    ])
      expect(add(text), text).toBeUndefined()
  })

  it("says why an imported plugin never runs", () => {
    const of = (text: string) => neverRuns(text, "@kirana-style/vite")
    const from = 'from "@kirana-style/vite"\n'
    expect(of(`import kirana ${from}export default { plugins: [] }`)).toBe(
      "kirana is imported and never used, so Kirana never runs"
    )
    // Named in a comment, or as another object's property, is not used.
    expect(
      of(`import { default as $k } ${from}// $k()\nexport default { a: b.$k }`)
    ).toBe("$k is imported and never used, so Kirana never runs")
    expect(
      of(
        `import kirana ${from}export default { plugins: [kirana()], plugins: lazyPlugins(() => [a()]) }`
      )
    ).toBe(
      "a second plugins key replaces the one with kirana, so Kirana never runs: keep one"
    )
    for (const text of [
      `import kirana, { cssLayer } ${from}export default { plugins: [a(), kirana()] }`,
      `import kirana ${from}export default { plugins: [a()], plugins: [kirana()] }`,
      `import kirana ${from}export default { plugins: [...kirana()] }`,
      `import kirana ${from}const mine = kirana()\nexport default { plugins: [mine] }`,
      `const { default: kirana } = require("@kirana-style/vite")\nmodule.exports = { plugins: [kirana()] }`,
      // Nothing imported by name: nothing to say.
      `import {} ${from}`,
      `export default { plugins: ["@kirana-style/vite"] }`,
    ])
      expect(of(text), text).toBeUndefined()
  })
})
