import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { ANGULAR_ARIA_NOT_STATES } from "../../../scripts/states-angular.ts"
import * as states from "../src/angular-aria.ts"
import {
  Accordion,
  Combobox,
  Grid,
  Listbox,
  Menu,
  Tabs,
  Toolbar,
  Tree,
} from "../src/angular-aria.ts"
import { entries, SELECTOR } from "./entries.ts"

const bundles = path.join(
  realpathSync(
    path.join(import.meta.dirname, "../../../node_modules/@angular/aria")
  ),
  "fesm2022"
)

/** What an entry point's bundle exports, by name. */
const exportsOf = (code: string) =>
  new Set(
    [...code.matchAll(/^export \{([^}]*)\}/gm)].flatMap(([, names]) =>
      names!.split(",").map((name) => name.trim())
    )
  )

/** An entry point's bundle, by the component it holds: `Accordion` is `accordion.mjs`. */
const bundleOf = (component: string) =>
  readFileSync(
    path.join(
      bundles,
      `${component.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}.mjs`
    ),
    "utf8"
  )

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/angular-aria", () => {
  it("names only directives Angular Aria exports", () => {
    for (const [component, part] of entries(states)) {
      expect(part, component).toBeDefined()
      const code = bundleOf(component)
      // `AccordionTrigger`, `Combobox` for its root, or a class named apart (`Option` in Listbox).
      const name = [
        `${component}${part}`,
        ...(part === "Root" ? [component] : []),
        part!,
      ].find((candidate) => exportsOf(code).has(candidate))
      expect(name, `${component}.${part}`).toBeDefined()
      expect(code, name).toMatch(
        new RegExp(
          `static ɵdir = i0\\.ɵɵngDeclareDirective\\(\\{[^}]*type: ${name},`
        )
      )
    }
  })

  it("holds attribute selectors only, a boolean ARIA state as its true value", () => {
    const all = entries(states)
    expect(all.length).toBeGreaterThan(50)
    for (const [component, part, state, selector] of all)
      expect(selector, `${component}.${part}.${state}`).toMatch(SELECTOR)
    // `expanded()`, a `ModelSignal<boolean>`, and `_pattern.disabled()`, a `SignalLike<boolean>`.
    expect(Accordion.Trigger.expanded).toBe('[aria-expanded="true"]')
    expect(Accordion.Trigger.disabled).toBe('[aria-disabled="true"]')
    expect(Accordion.Trigger.active).toBe('[data-active="true"]')
    expect(Listbox.Option.selected).toBe('[aria-selected="true"]')
    expect(Tabs.Tab.selected).toBe('[aria-selected="true"]')
    expect(Menu.Root.visible).toBe('[data-visible="true"]')
    expect(Menu.Item.haspopup).toBe('[aria-haspopup="true"]')
    // Values from a pattern's declared union.
    expect(Listbox.Root.orientation.horizontal).toBe(
      '[aria-orientation="horizontal"]'
    )
    expect(Tabs.TabList.orientation.vertical).toBe(
      '[aria-orientation="vertical"]'
    )
    expect(Toolbar.Root.orientation.vertical).toBe(
      '[aria-orientation="vertical"]'
    )
    expect(Combobox.Root.haspopup.listbox).toBe('[aria-haspopup="listbox"]')
    expect(Combobox.Root.autocomplete.list).toBe('[aria-autocomplete="list"]')
    // A string: the attribute's presence.
    expect(Tree.Item.current).toBe("[aria-current]")
    expect(Tree.Item.expanded).toBe('[aria-expanded="true"]')
    // Values the binding returns itself.
    expect(Grid.CellWidget.activeControl).toEqual({
      widget: '[data-active-control="widget"]',
      cell: '[data-active-control="cell"]',
    })
    // What the grid cell writes through its `_toggleAttribute(name, value)`.
    expect(Grid.Cell.anchor).toBe('[data-anchor="true"]')
    expect(Grid.Cell.selected).toBe('[aria-selected="true"]')
    expect(states.exclusive).toEqual([])
  })

  it("leaves out what names no state", () => {
    const selectors = entries(states).map(([, , , selector]) => selector)
    for (const attribute of ANGULAR_ARIA_NOT_STATES.keys())
      expect(
        selectors.some((selector) => selector.startsWith(`[${attribute}`)),
        attribute
      ).toBe(false)
    // A panel's only state is `inert`, which is no `data-*` or ARIA attribute.
    expect(Object.keys(Accordion)).toEqual(["Trigger"])
    expect(Object.keys(Grid)).not.toContain("Row")
  })

  it("has every attribute an entry point binds or writes, or a reason it is no state", () => {
    const named = new Set<string>()
    const missing: string[] = []
    for (const file of readdirSync(bundles)) {
      const entry = /^(?!_|aria\.|private\.)([\w-]+?)(?<!-testing)\.mjs$/.exec(
        file
      )?.[1]
      if (!entry) continue
      const component = entry.replace(/(^|-)(\w)/g, (_, __, letter: string) =>
        letter.toUpperCase()
      )
      const vocabulary = new Set(
        entries(states)
          .filter(([name]) => name === component)
          .map(([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!)
      )
      for (const match of readFileSync(
        path.join(bundles, file),
        "utf8"
      ).matchAll(
        /"attr\.((?:data|aria)-[a-z]+(?:-[a-z]+)*)"|\[attr\.((?:data|aria)-[a-z]+(?:-[a-z]+)*)\]|(?:setAttribute|toggleAttribute|toggle)\([^)]*?['"]((?:data|aria)-[a-z]+(?:-[a-z]+)*)['"]/g
      )) {
        const attribute = match[1] ?? match[2] ?? match[3]!
        named.add(attribute)
        if (
          !vocabulary.has(attribute) &&
          !ANGULAR_ARIA_NOT_STATES.has(attribute)
        )
          missing.push(`${component} ${attribute}`)
      }
    }
    expect(named.size).toBeGreaterThan(15)
    expect([...new Set(missing)]).toEqual([])
    // A reason for an attribute Angular Aria no longer names would be stale.
    for (const attribute of ANGULAR_ARIA_NOT_STATES.keys())
      expect(named.has(attribute), attribute).toBe(true)
  })

  it("compiles as condition keys", () => {
    const trigger = css({
      backgroundColor: {
        base: "white",
        [Accordion.Trigger.expanded]: "gainsboro",
      },
      opacity: { [Accordion.Trigger.disabled]: 0.5 },
    })
    expect(String(trigger)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
