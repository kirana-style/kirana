import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { KOBALTE_NOT_STATES } from "../../../scripts/states-kobalte.ts"
import * as kobalte from "../src/kobalte.ts"
import {
  Accordion,
  Calendar,
  DateField,
  Dialog,
  Drawer,
  DropdownMenu,
  NavigationMenu,
  Progress,
  Resizable,
  SegmentedControl,
  Steps,
  Switch,
  Tabs,
  Toast,
} from "../src/kobalte.ts"
import { entries, SELECTOR } from "./entries.ts"

/** Kobalte's build folder: its `exports` map every path to `dist`, `package.json` included. */
const dist = path.join(
  realpathSync(
    path.join(import.meta.dirname, "../../../node_modules/@kobalte/core")
  ),
  "dist"
)

/** A package Kobalte depends on, found beside it as the package manager lays it out. */
function besideKobalte(name: string) {
  for (let directory = dist; ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, "node_modules", name)
    if (existsSync(candidate)) return realpathSync(candidate)
    if (directory === path.dirname(directory))
      throw new Error(`${name} is missing`)
  }
}

/** Every file under a directory. */
const files = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))

/** Each entry's exported names (`@kobalte/core/dialog` → `Dialog`, `Content`, `Root`, …). */
function exportsByEntry() {
  const out = new Map<string, Set<string>>()
  for (const entry of readdirSync(dist)) {
    const index = path.join(dist, entry, "index.jsx")
    if (!existsSync(index)) continue
    const names = [
      ...readFileSync(index, "utf8").matchAll(/export \{([^}]*)\}/g),
    ].flatMap(([, list]) =>
      list!.split(",").map((item) =>
        item
          .trim()
          .split(/\s+as\s+/)
          .at(-1)!
      )
    )
    out.set(entry, new Set(names))
  }
  return out
}

/** The attribute a selector reads. */
const attributeOf = (selector: string) => /\[([a-z-]+)/.exec(selector)![1]!

describe("@kirana-style/states/kobalte", () => {
  it("names only components and parts an entry of Kobalte exports", () => {
    const byEntry = exportsByEntry()
    const parts = new Map<string, Set<string>>()
    for (const [component, part] of entries(kobalte)) {
      expect(part, component).toBeDefined()
      parts.set(component, (parts.get(component) ?? new Set()).add(part!))
    }
    expect(parts.size).toBeGreaterThan(45)
    for (const [component, named] of parts) {
      // Its own entry (`@kobalte/core/radio-group` for `RadioGroup`) exports it beside every part.
      const names = byEntry.get(
        [...byEntry.keys()].find(
          (entry) => entry.replaceAll("-", "") === component.toLowerCase()
        ) ?? ""
      )
      expect(names?.has(component), component).toBe(true)
      for (const part of named)
        expect(names!.has(part), `${component}.${part}`).toBe(true)
    }
  })

  it("holds selectors only, one per state or value, as Kobalte's code writes them", () => {
    const all = entries(kobalte)
    expect(all.length).toBeGreaterThan(1200)
    for (const [component, part, state, selector] of all)
      expect(selector, `${component}.${part}.${state}`).toMatch(SELECTOR)
    // The switch's own dataset, and the form control's of `@solid-primitives/a11y` on every part.
    expect(Switch.Root.checked).toBe("[data-checked]")
    expect(Switch.Thumb.invalid).toBe("[data-invalid]")
    expect(Switch.Label.required).toBe("[data-required]")
    expect([Dialog.Content.expanded, Dialog.Overlay.closed]).toEqual([
      "[data-expanded]",
      "[data-closed]",
    ])
    // A trigger rendered as Collapsible's, and a menu trigger as the button with the menu's dataset.
    expect(Accordion.Trigger.expanded).toBe("[data-expanded]")
    expect(DropdownMenu.Trigger.disabled).toBe("[data-disabled]")
    expect(DropdownMenu.Trigger.expanded).toBe("[data-expanded]")
    expect(DropdownMenu.Item.highlighted).toBe("[data-highlighted]")
    // Values from the declared unions: `Orientation`, `DrawerSide`, the toast's swipe direction.
    expect(Tabs.Trigger.orientation.vertical).toBe(
      '[data-orientation="vertical"]'
    )
    expect(Drawer.Content.side.left).toBe('[data-side="left"]')
    expect(Toast.Root.swipeDirection.up).toBe('[data-swipe-direction="up"]')
    // Values from the code: a signal's setter, a `let` assigned, what a handler sets on the toast.
    expect(NavigationMenu.Content.motion.fromEnd).toBe(
      '[data-motion="from-end"]'
    )
    expect(Progress.Fill.progress.complete).toBe('[data-progress="complete"]')
    expect(Toast.Root.swipe.end).toBe('[data-swipe="end"]')
    expect(Steps.Trigger.state.open).toBe('[data-state="open"]')
    // A segment's separator, rendered in place of the segment when it is a literal, and the
    // editable segment, a component of its own that the part hands its props to.
    expect(DateField.Segment.separator).toBe("[data-separator]")
    expect(DateField.Segment.placeholder).toBe("[data-placeholder]")
    expect(DateField.Segment.type.dayPeriod).toBe('[data-type="dayPeriod"]')
    expect(DateField.Segment.invalid).toBe("[data-invalid]")
    // The tabs' indicator says when it resizes; the segmented control's writes a constant `false`.
    expect(Tabs.Indicator.resizing).toBe("[data-resizing]")
    expect(Object.keys(SegmentedControl.Indicator)).toEqual(["orientation"])
    expect(Calendar.GridBodyCellTrigger.today).toBe("[data-today]")
    expect(Resizable.Handle.dragging).toBe("[data-dragging]")
    // Not states: a collection key, markers, and the calendar cell's constant `data-type="day"`.
    expect(
      all.filter(([, , , selector]) =>
        /data-(?:key|value|kb-|popper-positioner|pointer-type)/.test(selector)
      )
    ).toEqual([])
    expect(Object.keys(Calendar.GridBodyCellTrigger).includes("type")).toBe(
      false
    )
    expect(kobalte.exclusive).toContainEqual(["[data-valid]", "[data-invalid]"])
  })

  it("groups open and closed, which Kobalte writes as the two sides of one boolean", () => {
    expect(kobalte.exclusive).toContainEqual([
      "[data-expanded]",
      "[data-closed]",
    ])
    expect(kobalte.exclusive).toContainEqual(["[data-opened]", "[data-closed]"])
    // Every `data-closed` the code writes is the negation of what writes its open side.
    const write = (attribute: string) =>
      new RegExp(
        `"?${attribute}"?(?::|=\\{)\\s*(!?)([\\w.()]+) \\? "" : void 0`,
        "g"
      )
    let checked = 0
    for (const file of files(dist).filter((name) => name.endsWith(".jsx"))) {
      const code = readFileSync(file, "utf8")
      const open = new Set(
        ["data-expanded", "data-opened"].flatMap((attribute) =>
          [...code.matchAll(write(attribute))]
            .filter(([, not]) => !not)
            .map(([, , condition]) => condition)
        )
      )
      for (const [, not, condition] of code.matchAll(write("data-closed"))) {
        expect(not && open.has(condition!), `${file}: ${condition}`).toBe(true)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(10)
  })

  it("covers every data attribute Kobalte's code names, or says why it is not a state", () => {
    const named = new Set(
      entries(kobalte).map(([, , , selector]) => attributeOf(selector))
    )
    const code = [
      ...files(dist).filter((file) => file.endsWith(".jsx")),
      path.join(
        besideKobalte("@solid-primitives/a11y"),
        "dist/form-control.js"
      ),
    ]
    const found = new Set<string>()
    for (const file of code) {
      const text = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
      for (const [attribute] of text.matchAll(/\bdata-[a-z]+(?:-[a-z]+)*/g))
        found.add(attribute)
      // `element.dataset.pointerType = …` writes `data-pointer-type`.
      for (const [, key] of text.matchAll(/\.dataset\.(\w+)\s*=[^=]/g))
        found.add(
          `data-${key!.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
        )
    }
    expect(found.size).toBeGreaterThan(55)
    const missing = [...found].filter(
      (attribute) => !named.has(attribute) && !KOBALTE_NOT_STATES.has(attribute)
    )
    expect(missing).toEqual([])
  })

  it("compiles as condition keys", () => {
    const thumb = css({
      backgroundColor: { base: "white", [Switch.Thumb.checked]: "seagreen" },
      opacity: { [Switch.Thumb.disabled]: 0.5 },
    })
    expect(String(thumb)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
