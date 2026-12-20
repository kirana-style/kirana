import { existsSync, readFileSync, realpathSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

import { css } from "@kirana-style/core"
import * as Radix from "radix-ui"
import { describe, expect, it } from "vite-plus/test"

import { RADIX_NOT_STATES } from "../../../scripts/states-radix-ui.ts"
import * as states from "../src/radix-ui.ts"
import {
  Accordion,
  Checkbox,
  Dialog,
  DropdownMenu,
  Form,
  Menubar,
  NavigationMenu,
  Popover,
  Progress,
  ScrollArea,
  Select,
  Separator,
  Switch,
  Tabs,
  Toast,
  Toggle,
  Tooltip,
} from "../src/radix-ui.ts"
import { entries, SELECTOR } from "./entries.ts"

/**
 * The code of every primitive `radix-ui` depends on, each resolved as `radix-ui` resolves it: the
 * `@radix-ui/react-*` packages sit beside it in Bun's store, not in this package's `node_modules`.
 */
function primitiveCode(): Map<string, string> {
  const radix = realpathSync(
    path.join(import.meta.dirname, "../../../node_modules/radix-ui")
  )
  const manifest = JSON.parse(
    readFileSync(path.join(radix, "package.json"), "utf8")
  ) as { dependencies: Record<string, string> }
  const require = createRequire(path.join(radix, "package.json"))
  const out = new Map<string, string>()
  for (const name of Object.keys(manifest.dependencies)) {
    if (!name.startsWith("@radix-ui/react-")) continue
    let directory = path.dirname(realpathSync(require.resolve(name)))
    while (!existsSync(path.join(directory, "package.json")))
      directory = path.dirname(directory)
    const file = path.join(directory, "dist/index.mjs")
    if (existsSync(file)) out.set(name, readFileSync(file, "utf8"))
  }
  return out
}

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/radix-ui", () => {
  it("names only namespaces and parts radix-ui exports", () => {
    const exported = Radix as unknown as Record<
      string,
      Record<string, unknown> | undefined
    >
    for (const [component, part] of entries(states)) {
      expect(part, component).toBeDefined()
      expect(exported[component]?.[part!], `${component}.${part}`).toBeDefined()
    }
    // An `unstable_` namespace may change in any release, and is left out.
    expect(
      Object.keys(states).some((name) => name.startsWith("unstable_"))
    ).toBe(false)
  })

  it("holds selectors only, each part's own and those of what it renders through", () => {
    const all = entries(states)
    expect(all.length).toBeGreaterThan(350)
    for (const [component, part, state, selector] of all)
      expect(selector, `${component}.${part}.${state}`).toMatch(SELECTOR)
    // DialogContentImpl's `getState`, under DialogContentModal and DialogContentNonModal.
    expect(Dialog.Content.state.open).toBe('[data-state="open"]')
    // CheckboxTrigger, which the root renders with its forwarded ref.
    expect(Checkbox.Root.state.indeterminate).toBe(
      '[data-state="indeterminate"]'
    )
    expect(Switch.Thumb.state.checked).toBe('[data-state="checked"]')
    expect(Toggle.Root.state.on).toBe('[data-state="on"]')
    // A collapsible's trigger, which the accordion's renders.
    expect(Accordion.Trigger.state.closed).toBe('[data-state="closed"]')
    // Roving focus's item, an `asChild` wrapper, writes the orientation its type declares.
    expect(Tabs.Trigger.orientation.vertical).toBe(
      '[data-orientation="vertical"]'
    )
    expect(Menubar.Trigger.highlighted).toBe("[data-highlighted]")
    // A popper's content, reached through the menu's.
    expect(DropdownMenu.Content.align.end).toBe('[data-align="end"]')
    expect(Popover.Content.side.bottom).toBe('[data-side="bottom"]')
    expect(Select.Trigger.placeholder).toBe("[data-placeholder]")
    // The values of the tooltip's `stateAttribute`, from the provider that sets it.
    expect(Tooltip.Trigger.state.delayedOpen).toBe(
      '[data-state="delayed-open"]'
    )
    expect(Tooltip.Content.state.open).toBe('[data-state$="open"]')
    // `setAttribute` in the toast's swipe handlers, and the provider's declared directions.
    expect(Toast.Root.swipe.end).toBe('[data-swipe="end"]')
    expect(Toast.Root.swipeDirection.left).toBe('[data-swipe-direction="left"]')
    expect(NavigationMenu.Content.motion.fromStart).toBe(
      '[data-motion="from-start"]'
    )
    expect(NavigationMenu.Indicator.state.hidden).toBe('[data-state="hidden"]')
    expect(ScrollArea.Scrollbar.orientation.horizontal).toBe(
      '[data-orientation="horizontal"]'
    )
    expect(Separator.Root.orientation.vertical).toBe(
      '[data-orientation="vertical"]'
    )
    expect(Progress.Root.state.loading).toBe('[data-state="loading"]')
    expect(Form.Field.invalid).toBe("[data-invalid]")
    expect(states.exclusive).toEqual([["[data-valid]", "[data-invalid]"]])
  })

  it("leaves out what names no state", () => {
    const selectors = entries(states).map(([, , , selector]) => selector)
    expect(
      selectors.some((selector) => selector.startsWith("[data-radix-"))
    ).toBe(false)
    expect(Object.keys(Progress.Root)).toEqual(["state"])
    // An anchor's only attributes are Radix's own, so it has no entry.
    expect(Object.keys(Popover)).not.toContain("Anchor")
    // `from-end` comes in and `to-end` goes out: no `end` shared between them.
    expect(Object.keys(NavigationMenu.Content.motion)).not.toContain("end")
  })

  it("has every attribute the primitives name, or a reason it is no state", () => {
    const covered = new Set(
      entries(states).map(
        ([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!
      )
    )
    const named = new Set<string>()
    for (const code of primitiveCode().values())
      for (const [, attribute] of code.matchAll(
        /["'](data-[a-z]+(?:-[a-z]+)*)["']/g
      ))
        named.add(attribute!)
    expect(named.size).toBeGreaterThan(20)
    const missing = [...named].filter(
      (attribute) => !covered.has(attribute) && !RADIX_NOT_STATES.has(attribute)
    )
    expect(missing).toEqual([])
    // A reason for an attribute Radix no longer names would be stale.
    for (const attribute of RADIX_NOT_STATES.keys())
      expect(named.has(attribute), attribute).toBe(true)
  })

  it("compiles as condition keys", () => {
    const item = css({
      backgroundColor: {
        base: "white",
        [DropdownMenu.Item.highlighted]: "gainsboro",
      },
      outlineStyle: { [Checkbox.Root.state.indeterminate]: "dashed" },
    })
    expect(String(item)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
