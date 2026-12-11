import * as published from "@kirana-ui/vocabulary/keys"
import { describe, expect, it } from "vite-plus/test"

import * as kiranaUi from "../src/kirana-ui.ts"
import { entries, SELECTOR } from "./entries.ts"

const components = (vocabulary: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(vocabulary).filter(([name]) => /^[A-Z]/.test(name))
  )

/** `inline-start` → `inlineStart`: a value's name as every vocabulary here writes it. */
const camel = (name: string) =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())

/** The published keys with each value map's names camelCased, nested objects walked. */
const camelValues = (node: unknown): unknown =>
  typeof node === "object" && node !== null
    ? Object.fromEntries(
        Object.entries(node).map(([name, child]) => [
          typeof child === "string" ? camel(name) : name,
          camelValues(child),
        ])
      )
    : node

describe("kirana-ui", () => {
  it("is the vocabulary the library publishes, key for key", () => {
    expect(components(kiranaUi)).toEqual(camelValues(components(published)))
    expect(entries(kiranaUi).length).toBeGreaterThan(0)
    for (const [, , , selector] of entries(kiranaUi))
      expect(selector).toMatch(SELECTOR)
  })

  it("takes the library's exclusive groups, values of one state included", () => {
    const sorted = (groups: readonly (readonly string[])[]) =>
      groups.map((group) => group.join(" ")).sort()
    expect(sorted(kiranaUi.exclusive)).toEqual(sorted(published.exclusive))
    expect(kiranaUi.exclusive).toContainEqual([
      '[data-side="top"]',
      '[data-side="right"]',
      '[data-side="bottom"]',
      '[data-side="left"]',
      '[data-side="inline-start"]',
      '[data-side="inline-end"]',
    ])
  })

  it("says whose names it shares, and names each part's custom properties", () => {
    expect(kiranaUi.sharesNamesWith).toEqual(["base-ui"])
    expect(kiranaUi.variables.Popover.Positioner.transformOrigin).toBe(
      "--transform-origin"
    )
  })

  it("follows the library's releases: 0.1.1's components, parts and custom properties", () => {
    expect(Object.keys(components(kiranaUi))).toEqual(
      expect.arrayContaining(["Combobox", "DatePicker", "Menu", "Toast"])
    )
    expect(kiranaUi.Select.ScrollUpArrow).toBeDefined()
    expect(kiranaUi.variables.Slider.Thumb.position).toBe("--position")
  })

  it("follows the library's releases: 0.3.0's checkbox group, dialog viewport and avatar status", () => {
    expect(kiranaUi.CheckboxGroup.Root.disabled).toBe("[data-disabled]")
    expect(kiranaUi.Dialog.Viewport.nested).toBe("[data-nested]")
    expect(kiranaUi.Avatar.Root.imageLoadingStatus.loaded).toBe(
      '[data-image-loading-status="loaded"]'
    )
    expect(kiranaUi.Avatar.Image.error).toBe("[data-error]")
  })

  it("follows the library's releases: 0.4.0's components, segments and directions", () => {
    expect(kiranaUi.TimeField.Root.invalid).toBe("[data-invalid]")
    expect(kiranaUi.TimeField.Segment.segment.hour).toBe(
      '[data-segment="hour"]'
    )
    expect(kiranaUi.NavigationMenu.Content.activationDirection.up).toBe(
      '[data-activation-direction="up"]'
    )
    expect(kiranaUi.Combobox.Input.popupSide.top).toBe(
      '[data-popup-side="top"]'
    )
    expect(kiranaUi.exclusive).toContainEqual([
      '[data-activation-direction="left"]',
      '[data-activation-direction="right"]',
      '[data-activation-direction="up"]',
      '[data-activation-direction="down"]',
    ])
  })

  it("follows the library's releases: 0.4.1's progress and meter values", () => {
    expect(kiranaUi.variables.Progress.Root.progressValue).toBe(
      "--progress-value"
    )
    expect(kiranaUi.variables.Meter.Root.meterValue).toBe("--meter-value")
  })

  it("follows the library's releases: 0.4.2's message scroller, carousel and resizable", () => {
    const { Root, Viewport, Button } = kiranaUi.MessageScroller
    expect([Root.atTop, Root.hasOverflowY, Viewport.atTop]).toEqual([
      "[data-at-top]",
      "[data-has-overflow-y]",
      "[data-at-top]",
    ])
    expect([Button.active, Button.atTop, Button.direction.bottom]).toEqual([
      "[data-active]",
      "[data-at-top]",
      '[data-direction="bottom"]',
    ])
    expect(kiranaUi.exclusive).toContainEqual([
      '[data-direction="top"]',
      '[data-direction="bottom"]',
    ])
    expect(kiranaUi.Carousel.Root.playing).toBe("[data-playing]")
    expect(kiranaUi.Carousel.Viewport.dragging).toBe("[data-dragging]")
    expect(kiranaUi.Resizable.Panel.collapsed).toBe("[data-collapsed]")
  })

  it("follows the library's releases: 0.4.3's message scroller items, in view and current", () => {
    expect(kiranaUi.MessageScroller.Item).toEqual({
      inView: "[data-in-view]",
      current: "[data-current]",
    })
  })

  it("follows the library's releases: 0.4.4's six components and their exclusive groups", () => {
    expect(kiranaUi.SegmentedControl.Root.activationDirection.left).toBe(
      '[data-activation-direction="left"]'
    )
    expect(kiranaUi.SortableList.Item.dropTarget).toBe("[data-drop-target]")
    expect(kiranaUi.DataGrid.Row.selected).toBe("[data-selected]")
    for (const component of [
      "DataGrid",
      "MonthPicker",
      "SegmentedControl",
      "SortableList",
      "TriggerMenu",
      "YearPicker",
    ])
      expect(kiranaUi, component).toHaveProperty(component)
    expect(kiranaUi.exclusive).toContainEqual([
      '[data-sort-direction="ascending"]',
      '[data-sort-direction="descending"]',
    ])
    expect(kiranaUi.exclusive).toContainEqual([
      "[data-dragging]",
      "[data-drop-target]",
    ])
  })

  it("names a value with a hyphen in camel case, as every vocabulary here does", () => {
    expect(kiranaUi.Popover.Positioner.side.inlineStart).toBe(
      '[data-side="inline-start"]'
    )
  })
})
