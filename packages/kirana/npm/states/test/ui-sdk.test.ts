import { describe, expect, it } from "vite-plus/test"

import * as uiSdk from "../src/ui-sdk.ts"
import { entries, SELECTOR } from "./entries.ts"

describe("ui-sdk", () => {
  it("names each part's states from what its slots write", () => {
    expect(uiSdk.Popover.Content.open).toBe("[data-open]")
    expect(uiSdk.Popover.Content.side.top).toBe('[data-side="top"]')
    expect(uiSdk.Checkbox.Root.checked).toBe("[data-checked]")
    expect(uiSdk.Checkbox.Root.indeterminate).toBe("[data-indeterminate]")
    expect(uiSdk.Select.Item.highlighted).toBe("[data-highlighted]")
    // One part: its states at the top, as Base UI's Button.
    expect(uiSdk.Button.pending).toBe("[data-pending]")
    // beta.17: a dialog's close part is disabled with it.
    expect(uiSdk.Dialog.Close.disabled).toBe("[data-disabled]")
    // beta.19: an indicator says when it has a tab to sit under, and a popup and its backdrop
    // still animate out, now together.
    expect(uiSdk.Tabs.Indicator.visible).toBe("[data-visible]")
    expect(uiSdk.SegmentedControl.Indicator.visible).toBe("[data-visible]")
    expect(uiSdk.Dialog.Backdrop.endingStyle).toBe("[data-ending-style]")
    expect(uiSdk.Popover.Content.endingStyle).toBe("[data-ending-style]")
    // beta.25: a toast's progress bar, a menu's arrow, a dialog's viewport as a sheet, and the
    // modality a listbox tracks itself where a combobox's or a select's content did.
    expect(uiSdk.Toast.Progress.paused).toBe("[data-paused]")
    expect(uiSdk.Menu.Arrow.side.top).toBe('[data-side="top"]')
    expect(uiSdk.Dialog.Viewport.presentation.sheet).toBe(
      '[data-presentation="sheet"]'
    )
    expect(uiSdk.Listbox.Root.modality).toBe("[data-modality]")
    expect(uiSdk.Toggle.Root.mixed).toBe("[data-mixed]")
  })

  it("holds only attribute selectors, and the pairs ui-sdk never sets together", () => {
    const all = entries(uiSdk)
    expect(all.length).toBeGreaterThan(900)
    for (const [, , , selector] of all) expect(selector).toMatch(SELECTOR)
    expect(uiSdk.exclusive).toContainEqual(["[data-open]", "[data-closed]"])
    expect(all.some(([, , , selector]) => selector === "[data-slot]")).toBe(
      false
    )
  })
})
