import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { MELT_NOT_STATES } from "../../../scripts/states-melt.ts"
import * as melt from "../src/melt.ts"
import {
  Accordion,
  Dialog,
  FileUpload,
  PinInput,
  Progress,
  RadioGroup,
  Select,
  Slider,
  SpatialMenu,
  Tabs,
  Toggle,
  Tooltip,
  Tree,
} from "../src/melt.ts"
import { entries, SELECTOR } from "./entries.ts"

/** Melt's `dist`: its `exports` name no `package.json`, so it is found by its folder. */
const dist = path.join(
  realpathSync(path.join(import.meta.dirname, "../../../node_modules/melt")),
  "dist"
)

/** Each builder's declaration file by the classes it declares, read from its text. */
function declarations() {
  const builders = path.join(dist, "builders")
  const index = readFileSync(path.join(builders, "index.d.ts"), "utf8")
  const files = [...index.matchAll(/from ["']\.\/([\w.]+)["']/g)].map(
    ([, file]) => readFileSync(path.join(builders, `${file}.d.ts`), "utf8")
  )
  const classes = new Map<string, { text: string; base?: string }>()
  for (const text of files)
    for (const [, name, base] of text.matchAll(
      /export declare class (\w+)(?:<[^{]*?>)? (?:extends (\w+))?/g
    ))
      classes.set(name!, { text, base })
  return classes
}

/** `TriggerList` → `trigger-list`, as Melt names a part in its marker and a key in `dataset`. */
const kebab = (name: string) =>
  name
    .replace(/^[A-Z]/, (letter) => letter.toLowerCase())
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

/**
 * Every `data-*` attribute Melt's code names, line comments left out: as an object's key, by
 * `setAttribute`, or through `dataset` (`el.dataset.side = …` is `data-side`).
 */
function written(): Set<string> {
  const out = new Set<string>()
  for (const entry of readdirSync(dist, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue
    const code = readFileSync(path.join(entry.parentPath, entry.name), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n")
    for (const [, name] of code.matchAll(/["'](data-[a-z-]+)["']\s*:/g))
      out.add(name!)
    for (const [, name] of code.matchAll(
      /setAttribute\(["'](data-[a-z-]+)["']/g
    ))
      out.add(name!)
    for (const [, name] of code.matchAll(/\.dataset\.(\w+)\s*=(?!=)/g))
      out.add(`data-${kebab(name!)}`)
  }
  return out
}

/** The attribute a selector reads (`'[data-side="top"]'` reads `data-side`). */
const attributeOf = (selector: string) => /^\[([\w-]+)/.exec(selector)![1]!

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/melt", () => {
  it("names only builders Melt exports, and parts each builder marks or has a getter for", () => {
    const classes = declarations()
    for (const [component, part] of entries(melt)) {
      const declared = classes.get(component)
      expect(declared, component).toBeDefined()
      const texts = [
        declared!.text,
        classes.get(declared!.base ?? "")?.text ?? "",
      ]
      const marker = new RegExp(`"data-melt-[a-z-]+-${kebab(part!)}"`)
      const getter = new RegExp(
        `get ${part![0]!.toLowerCase()}${part!.slice(1)}\\(`
      )
      expect(
        texts.some((text) => marker.test(text) || getter.test(text)),
        `${component}.${part}`
      ).toBe(true)
    }
    // A base and an item class are not components; a builder with no states has no entry.
    for (const name of ["BasePopover", "AccordionItem", "Avatar", "Toaster"])
      expect(name in melt, name).toBe(false)
  })

  it("holds selectors only, each state as Melt's code writes it", () => {
    const all = entries(melt)
    expect(all.length).toBeGreaterThan(80)
    for (const [component, part, state, selector] of all)
      expect(selector, `${component}.${part}.${state}`).toMatch(SELECTOR)
    // `"data-state": this.isExpanded ? "open" : "closed"` on an accordion item's trigger.
    expect(Accordion.Trigger.state.open).toBe('[data-state="open"]')
    // `disabledAttr(this.isDisabled)`: `true` or nothing, so the attribute's presence.
    expect(Accordion.Content.disabled).toBe("[data-disabled]")
    // `dataAttr(this.checked ? "checked" : "unchecked")`: values, with no empty one beside them.
    expect(RadioGroup.Item.state).toEqual({
      checked: '[data-state="checked"]',
      unchecked: '[data-state="unchecked"]',
    })
    // The group's shared attributes, which an item gets through `getSharedAttrs`.
    expect(RadioGroup.Item.orientation.horizontal).toBe(
      '[data-orientation="horizontal"]'
    )
    expect(Progress.Root.state.complete).toBe('[data-state="complete"]')
    expect(Tabs.TriggerList.orientation.vertical).toBe(
      '[data-orientation="vertical"]'
    )
    expect(Tabs.Trigger.active).toBe("[data-active]")
    expect(Slider.Thumb.dragging).toBe("[data-dragging]")
    expect(Select.Option.highlighted).toBe("[data-highlighted]")
    expect(Dialog.Overlay.open).toBe("[data-open]")
    expect(PinInput.Input.filled).toBe("[data-filled]")
    expect(PinInput.Root.complete).toBe("[data-complete]")
    expect(Toggle.Trigger.checked).toBe("[data-checked]")
    expect(Tree.Item.selected).toBe("[data-selected]")
    expect(SpatialMenu.Item.highlighted).toBe("[data-highlighted]")
    expect(FileUpload.Trigger.disabled).toBe("[data-disabled]")
    // `useFloating` places a popover's content and its arrow: `placement.split("-")`.
    expect(Select.Content.side.bottom).toBe('[data-side="bottom"]')
    expect(Tooltip.Content.align.center).toBe('[data-align="center"]')
    expect(Tooltip.Arrow.side.top).toBe('[data-side="top"]')
    expect(Tooltip.Trigger.open).toBe("[data-open]")
    // A popover's trigger writes no data attribute.
    expect("Trigger" in melt.Popover).toBe(false)
  })

  it("covers every data attribute Melt writes, or says why it is not a state", () => {
    const named = written()
    const inVocabulary = new Set(
      entries(melt).map(([, , , selector]) => attributeOf(selector))
    )
    for (const attribute of named)
      expect(
        inVocabulary.has(attribute) || MELT_NOT_STATES.has(attribute),
        attribute
      ).toBe(true)
    // Both lists name only what Melt writes.
    for (const attribute of [...inVocabulary, ...MELT_NOT_STATES.keys()])
      expect(named.has(attribute), attribute).toBe(true)
  })

  it("compiles as condition keys", () => {
    const trigger = css({
      backgroundColor: {
        base: "white",
        [Accordion.Trigger.state.open]: "gainsboro",
      },
      outlineStyle: { [Select.Option.highlighted]: "solid" },
    })
    expect(String(trigger)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
