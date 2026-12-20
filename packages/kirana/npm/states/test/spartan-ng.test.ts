import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { SPARTAN_NOT_STATES } from "../../../scripts/states-angular.ts"
import * as states from "../src/spartan-ng.ts"
import {
  Accordion,
  AlertDialog,
  Avatar,
  Checkbox,
  Collapsible,
  Dialog,
  MessageScroller,
  NavigationMenu,
  Popover,
  Questionnaire,
  Slider,
  Sonner,
  Switch,
  Tabs,
  Tooltip,
} from "../src/spartan-ng.ts"
import { entries, SELECTOR } from "./entries.ts"

const bundles = path.join(
  realpathSync(
    path.join(import.meta.dirname, "../../../node_modules/@spartan-ng/brain")
  ),
  "fesm2022"
)

/** `AlertDialog` → `alert-dialog`, the entry point a component's bundle is named by. */
const kebab = (name: string) =>
  name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()

/** What an entry point's bundle exports, by name. */
const exportsOf = (code: string) =>
  new Set(
    [...code.matchAll(/^export \{([^}]*)\}/gm)].flatMap(([, names]) =>
      names!.split(",").map((name) => name.trim())
    )
  )

/**
 * Each class an entry point exports, with its code: the bundle from its `class` line to the next
 * one, its compiled metadata and its template included.
 */
function exportedClasses(code: string): Map<string, string> {
  const exported = exportsOf(code)
  const starts = [...code.matchAll(/^class (\w+)/gm)]
  return new Map(
    starts.flatMap((match, index) =>
      exported.has(match[1]!)
        ? [
            [
              match[1]!,
              code.slice(match.index, starts[index + 1]?.index ?? code.length),
            ] as const,
          ]
        : []
    )
  )
}

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/spartan-ng", () => {
  it("names only directives and components spartan's brain exports", () => {
    for (const [component, part] of entries(states)) {
      expect(part, component).toBeDefined()
      const code = readFileSync(
        path.join(bundles, `spartan-ng-brain-${kebab(component)}.mjs`),
        "utf8"
      )
      // `BrnDialogContent`, `BrnDialog` for its root, or a class named apart (`BrnToastAction`).
      const name = [
        `Brn${component}${part}`,
        ...(part === "Root" ? [`Brn${component}`] : []),
        `Brn${part}`,
      ].find((candidate) => exportsOf(code).has(candidate))
      expect(name, `${component}.${part}`).toBeDefined()
      // A directive or a component, not a service.
      expect(code, name).toMatch(
        new RegExp(
          `static ɵ(?:dir|cmp) = i0\\.ɵɵngDeclare\\w+\\(\\{[^\\n]*type: ${name},`
        )
      )
    }
  })

  it("holds attribute selectors only, read from bindings, types and writes", () => {
    const all = entries(states)
    expect(all.length).toBeGreaterThan(250)
    for (const [component, part, state, selector] of all)
      expect(selector, `${component}.${part}.${state}`).toMatch(SELECTOR)
    // `_collapsible?.state()`, a `Signal<BrnCollapsibleState>` the declarations alias.
    expect(Collapsible.Content.state).toEqual({
      open: '[data-state="open"]',
      closed: '[data-state="closed"]',
    })
    expect(Checkbox.Root.state.indeterminate).toBe(
      '[data-state="indeterminate"]'
    )
    // A boolean bound as it is, which Angular writes as "true" or "false".
    expect(Switch.Root.disabled).toBe('[data-disabled="true"]')
    expect(Switch.Root.focusVisible).toBe('[data-focus-visible="true"]')
    // The template's button, which the switch's `class` input styles.
    expect(Switch.Root.size.sm).toBe('[data-size="sm"]')
    // `_disabled() ? '' : undefined`: a presence.
    expect(Tabs.Trigger.disabled).toBe("[data-disabled]")
    expect(Tabs.Trigger.state.active).toBe('[data-state="active"]')
    expect(Avatar.Root.status.loaded).toBe('[data-status="loaded"]')
    expect(Tooltip.Content.side.top).toBe('[data-side="top"]')
    expect(Accordion.Root.orientation.vertical).toBe(
      '[data-orientation="vertical"]'
    )
    // A directive it composes: the navigation link's button.
    expect(NavigationMenu.Link.disabled).toBe('[data-disabled="true"]')
    // `pos.split('-')[0]` over the toaster's `Position` union.
    expect(Sonner.Toaster.yPosition).toEqual({
      top: '[data-y-position="top"]',
      bottom: '[data-y-position="bottom"]',
    })
    expect(Questionnaire.Choice.type.radio).toBe('[data-type="radio"]')
    expect(states.exclusive).toContainEqual([
      "[data-checked]",
      "[data-unchecked]",
    ])
  })

  it("names what code writes with setAttribute, on the element it lands on", () => {
    // The overlay pane and the backdrop the dialog's ref marks, which the content's and the
    // overlay's `class` inputs style.
    expect(Dialog.Content.state.open).toBe('[data-state="open"]')
    expect(Dialog.Overlay.state.closed).toBe('[data-state="closed"]')
    // The alert dialog's parts extend the dialog's.
    expect(AlertDialog.Content.state.open).toBe('[data-state="open"]')
    expect(Popover.Content.state.closed).toBe('[data-state="closed"]')
    expect(Dialog.Trigger.state.open).toBe('[data-state="open"]')
    // The hover card's content only provides its state to what it renders: brain writes none.
    expect(Object.keys(states)).not.toContain("HoverCard")
    // The element the content's template renders, in an effect.
    expect(NavigationMenu.Content.motion.fromEnd).toBe(
      '[data-motion="from-end"]'
    )
    expect(NavigationMenu.Content.state.open).toBe('[data-state="open"]')
    expect(Slider.Tick.skip).toBe("[data-skip]")
    // The scroller's controller writes on the root and the viewport they hand it.
    expect(MessageScroller.Root.scrollable).toBe("[data-scrollable]")
    expect(MessageScroller.Viewport.autoscrolling).toBe("[data-autoscrolling]")
    // Tabs' content hands itself, not its class, to a `registerContent` of the tabs' own.
    expect(Object.keys(Tabs)).not.toContain("Content")
  })

  it("leaves out what names no state", () => {
    const selectors = entries(states).map(([, , , selector]) => selector)
    for (const attribute of SPARTAN_NOT_STATES.keys())
      expect(
        selectors.some((selector) => selector.startsWith(`[${attribute}`)),
        attribute
      ).toBe(false)
    // Its ARIA attributes are not its states.
    expect(selectors.some((selector) => selector.startsWith("[aria-"))).toBe(
      false
    )
  })

  it("has every data attribute an exported part binds or writes, or a reason it is no state", () => {
    const named = new Set<string>()
    const missing: string[] = []
    for (const file of readdirSync(bundles)) {
      const entry = /^spartan-ng-brain-([\w-]+)\.mjs$/.exec(file)?.[1]
      if (!entry) continue
      const component = entry.replace(/(^|-)(\w)/g, (_, __, letter: string) =>
        letter.toUpperCase()
      )
      const vocabulary = new Set(
        entries(states)
          .filter(([name]) => name === component)
          .map(([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!)
      )
      for (const [name, code] of exportedClasses(
        readFileSync(path.join(bundles, file), "utf8")
      ))
        for (const match of code.matchAll(
          /"attr\.(data-[a-z]+(?:-[a-z]+)*)"|\[attr\.(data-[a-z]+(?:-[a-z]+)*)\]|(?:setAttribute|toggleAttribute)\([^)]*?['"](data-[a-z]+(?:-[a-z]+)*)['"]/g
        )) {
          const attribute = match[1] ?? match[2] ?? match[3]!
          named.add(attribute)
          if (!vocabulary.has(attribute) && !SPARTAN_NOT_STATES.has(attribute))
            missing.push(`${name} ${attribute}`)
        }
    }
    expect(named.size).toBeGreaterThan(30)
    expect(missing).toEqual([])
    // A reason for an attribute spartan no longer names would be stale.
    for (const attribute of SPARTAN_NOT_STATES.keys())
      expect(named.has(attribute), attribute).toBe(true)
  })

  it("compiles as condition keys", () => {
    const content = css({
      opacity: { base: 1, [Dialog.Content.state.closed]: 0 },
      color: { [Switch.Root.disabled]: "gray" },
    })
    expect(String(content)).toMatch(/^k\S+( k\S+){2}$/)
  })
})
