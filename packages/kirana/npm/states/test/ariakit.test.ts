import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

import * as Ariakit from "@ariakit/react"
import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { ARIAKIT_NOT_STATES } from "../../../scripts/states-ariakit.ts"
import * as states from "../src/ariakit.ts"
import {
  Button,
  Checkbox,
  Combobox,
  ComboboxInput,
  ComboboxSelect,
  Dialog,
  Disclosure,
  FormCheckbox,
  FormInput,
  MenuButton,
  MenuItem,
  MenuItemCheckbox,
  Popover,
  Radio,
  Select,
  SelectItem,
  Separator,
  Tab,
  Toolbar,
  Tooltip,
} from "../src/ariakit.ts"
import { entries, SELECTOR } from "./entries.ts"

/** The source `@ariakit/react-components` ships, found from `@ariakit/react`, which depends on it. */
function componentSource() {
  const require = createRequire(import.meta.url)
  const react = createRequire(require.resolve("@ariakit/react/package.json"))
  return path.join(
    path.dirname(react.resolve("@ariakit/react-components/package.json")),
    "src"
  )
}

/**
 * Every `data-*` and `aria-*` attribute Ariakit's components name in their code, as a quoted
 * string or a JSX attribute, comments left out: what they write and what they read back.
 */
function attributesNamed(directory: string): Set<string> {
  const out = new Set<string>()
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue
    const code = readFileSync(path.join(entry.parentPath, entry.name), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
    for (const [, , quoted, jsx] of code.matchAll(
      /(["'])((?:data|aria)-[a-z]+(?:-[a-z]+)*)\1|\s((?:data|aria)-[a-z]+(?:-[a-z]+)*)=/g
    ))
      out.add((quoted ?? jsx)!)
  }
  return out
}

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/ariakit", () => {
  it("names only components @ariakit/react exports, each with its states at the top", () => {
    const exported = Ariakit as unknown as Record<string, unknown>
    for (const [component, part] of entries(states)) {
      expect(exported[component], component).toBeDefined()
      expect(part).toBeUndefined()
    }
  })

  it("holds selectors only, the states each component's hooks write", () => {
    const all = entries(states)
    expect(all.length).toBeGreaterThan(240)
    for (const [component, , state, selector] of all)
      expect(selector, `${component}.${state}`).toMatch(SELECTOR)
    // useCommand's press and useFocusable's keyboard focus and disabled, on every button.
    expect(Button.active).toBe("[data-active]")
    expect(Button.focusVisible).toBe("[data-focus-visible]")
    expect(Button.disabled).toBe('[aria-disabled="true"]')
    // useCheckbox writes "mixed" as well as true and false; useRadio never does, and a menu's
    // checkbox item, whose own `checked` is a boolean, never passes it on.
    expect(Checkbox.checked.mixed).toBe('[aria-checked="mixed"]')
    expect(Checkbox.checked.false).toBe('[aria-checked="false"]')
    expect(FormCheckbox.checked.mixed).toBe('[aria-checked="mixed"]')
    expect(Radio.checked).toBe('[aria-checked="true"]')
    expect(MenuItemCheckbox.checked).toBe('[aria-checked="true"]')
    // useDisclosure, through usePopoverDisclosure and useDialogDisclosure.
    expect(Disclosure.expanded).toBe('[aria-expanded="true"]')
    expect(MenuButton.expanded).toBe('[aria-expanded="true"]')
    expect(Select.expanded).toBe('[aria-expanded="true"]')
    // useDisclosureContent, which Dialog reaches through the component its store gates.
    expect([Dialog.open, Dialog.enter, Dialog.leave]).toEqual([
      "[data-open]",
      "[data-enter]",
      "[data-leave]",
    ])
    expect(Popover.open).toBe("[data-open]")
    // The hidden native select's autofill, on the button.
    expect(Select.autofill).toBe("[data-autofill]")
    expect(ComboboxSelect.autofill).toBe("[data-autofill]")
    expect([Tab.selected, SelectItem.selected]).toEqual([
      '[aria-selected="true"]',
      '[aria-selected="true"]',
    ])
    // useCompositeItem's active item, and the one its composite marks while it keeps focus.
    expect(MenuItem.activeItem).toBe("[data-active-item]")
    expect(MenuItem.focus).toBe("[data-focus]")
    // The combobox is the composite: its own active item, but not an item's states.
    expect(Combobox.activeItem).toBe("[data-active-item]")
    expect(Object.keys(Combobox)).not.toContain("focus")
    expect(ComboboxInput).toEqual(Combobox)
    expect(Toolbar.orientation.vertical).toBe('[aria-orientation="vertical"]')
    expect(Separator.orientation.horizontal).toBe(
      '[aria-orientation="horizontal"]'
    )
    expect(FormInput.invalid).toBe('[aria-invalid="true"]')
  })

  it("leaves out what names no state", () => {
    const selectors = entries(states).map(([, , , selector]) => selector)
    for (const attribute of [
      "data-dialog",
      "data-placing",
      "data-autofocus",
      "aria-hidden",
      "aria-haspopup",
    ])
      expect(
        selectors.some((selector) => selector.startsWith(`[${attribute}`)),
        attribute
      ).toBe(false)
    expect(Object.keys(Popover)).not.toContain("placing")
  })

  it("follows the library's releases: 0.4.42's data-focus and 0.4.43's data-instant", () => {
    expect(Tab.focus).toBe("[data-focus]")
    expect(Tooltip.instant).toBe("[data-instant]")
  })

  it("has every attribute the components name, or a reason it is no state", () => {
    const covered = new Set(
      entries(states).map(
        ([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!
      )
    )
    const named = attributesNamed(componentSource())
    const missing = [...named].filter(
      (attribute) =>
        !covered.has(attribute) && !ARIAKIT_NOT_STATES.has(attribute)
    )
    expect(missing).toEqual([])
    // A reason for an attribute Ariakit no longer names would be stale.
    for (const attribute of ARIAKIT_NOT_STATES.keys())
      expect(named.has(attribute), attribute).toBe(true)
  })

  it("compiles as condition keys", () => {
    const item = css({
      backgroundColor: { base: "white", [MenuItem.activeItem]: "gainsboro" },
      outlineStyle: { [Checkbox.checked.mixed]: "dashed" },
    })
    expect(String(item)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
