import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

import * as Headless from "@headlessui/react"
import { css } from "@kirana-style/core"
import { describe, expect, it } from "vite-plus/test"

import { HEADLESS_UI_NOT_STATES } from "../../../scripts/states-headless-ui.ts"
import * as states from "../src/headless-ui.ts"
import {
  CloseButton,
  Combobox,
  ComboboxInput,
  Dialog,
  DialogDescription,
  DialogPanel,
  Field,
  Label,
  Legend,
  ListboxOption,
  ListboxOptions,
  MenuItem,
  MenuItems,
  PopoverPanel,
  Switch,
  TabPanel,
  TransitionChild,
} from "../src/headless-ui.ts"
import { entries, SELECTOR } from "./entries.ts"

const dist = path.join(
  realpathSync(
    path.join(import.meta.dirname, "../../../node_modules/@headlessui/react")
  ),
  "dist"
)

/** Every file under a directory. */
const files = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))

/** A component's states, by attribute: `anchor`'s values all read as `data-anchor`. */
const attributesOf = (component: string) =>
  new Set(
    entries(states)
      .filter(([name]) => name === component)
      .map(([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!)
  )

/**
 * What each exported component's declarations say, read by their text: the boolean fields of its
 * render-prop argument, and the props it declares (`transition`, `anchor`).
 */
function declared() {
  const texts = files(path.join(dist, "components"))
    .filter((file) => file.endsWith(".d.ts"))
    .map((file) => readFileSync(file, "utf8"))
  const interfaces = new Map<string, string>()
  for (const text of texts)
    for (const [, name] of text.matchAll(/export interface (\w+)/g))
      interfaces.set(name!, text)
  const out = new Map<string, { booleans: string[]; props: string }>()
  for (const text of texts)
    for (const [, component, type] of text.matchAll(
      /export declare let (\w+): (\w+)/g
    )) {
      // The interface's call signature names its props, or the interface it extends does.
      let name = type!
      let props: string | undefined
      while (!props && interfaces.has(name)) {
        const own = interfaces.get(name)!
        const body = new RegExp(
          `export interface ${name}(?: extends (\\w+))? \\{([^}]*)\\}`
        ).exec(own)!
        props = /\(props: (\w+)</.exec(body[2]!)?.[1]
        if (props) {
          const alias = new RegExp(
            `export type ${props}<.*?> = Props<\\w+, (\\w+)(?:.*>;\\n|[^]*?\\n\\}.*>;\\n)`
          ).exec(own)
          const slot = alias
            ? new RegExp(`type ${alias[1]}(?:<[^>]*>)? = \\{([^}]*)\\}`).exec(
                own
              )?.[1]
            : undefined
          out.set(component!, {
            booleans: [...(slot ?? "").matchAll(/(\w+): boolean;/g)].map(
              ([, field]) => field!
            ),
            props: alias?.[0] ?? "",
          })
        } else name = body[1] ?? ""
      }
    }
  return out
}

// This suite runs under the Kirana Vite plugin, so the vocabulary is compiled exactly as an
// application would compile it.
describe("@kirana-style/states/headless-ui", () => {
  it("names only components Headless UI exports, flat as it exports them", () => {
    const exported = Headless as unknown as Record<string, unknown>
    for (const [component, part] of entries(states)) {
      expect(exported[component], component).toBeDefined()
      expect(part).toBeUndefined()
    }
  })

  it("holds selectors only, each part's own and those of what it renders through", () => {
    const all = entries(states)
    expect(all.length).toBeGreaterThan(250)
    for (const [component, , state, selector] of all)
      expect(selector, `${component}.${state}`).toMatch(SELECTOR)
    expect(Switch.checked).toBe("[data-checked]")
    expect(Switch.changing).toBe("[data-changing]")
    // A slot field in kebab case, as render writes it.
    expect(ListboxOption.selectedOption).toBe("[data-selected-option]")
    // `transitionDataAttributes`, spread on the items' element.
    expect(MenuItems.closed).toBe("[data-closed]")
    expect(PopoverPanel.transition).toBe("[data-transition]")
    // `TransitionChild` around the panel, and `Transition` around the dialog.
    expect(DialogPanel.enter).toBe("[data-enter]")
    expect(Dialog.leave).toBe("[data-leave]")
    expect(TransitionChild.closed).toBe("[data-closed]")
    // `useFloatingPanelProps`, with the values each panel's `anchor` prop allows.
    expect(Object.values(MenuItems.anchor)).toContain(
      '[data-anchor="bottom start"]'
    )
    expect(Object.values(ListboxOptions.anchor)).toContain(
      '[data-anchor="selection"]'
    )
    expect(Object.values(MenuItems.anchor)).not.toContain(
      '[data-anchor="selection"]'
    )
    // What a part renders as its element: `Button`, `Label`.
    expect(CloseButton.hover).toBe("[data-hover]")
    expect(Legend.disabled).toBe("[data-disabled]")
    // A slot the declarations leave empty, and the slots the providers pass a label or description.
    expect(Field.disabled).toBe("[data-disabled]")
    expect(Label.open).toBe("[data-open]")
    expect(DialogDescription.open).toBe("[data-open]")
    expect(ComboboxInput.open).toBe("[data-open]")
    expect(TabPanel.selected).toBe("[data-selected]")
    // Fields that are not booleans, which render skips.
    expect(Object.keys(Combobox)).not.toContain("activeIndex")
    expect(Object.keys(Combobox)).not.toContain("value")
    expect("TabGroup" in states).toBe(false)
    expect(Object.keys(MenuItem)).toContain("focus")
  })

  it("has every state the declarations and the code name, or says why not", () => {
    const vocabulary = new Set(
      entries(states).map(
        ([, , , selector]) => /^\[([a-z-]+)/.exec(selector)![1]!
      )
    )
    // Every attribute the code names as a string.
    for (const file of files(dist).filter((name) => name.endsWith(".js")))
      for (const [, attribute] of readFileSync(file, "utf8").matchAll(
        /["'`[](data-[a-z]+(?:-[a-z]+)*)/g
      ))
        expect(
          vocabulary.has(attribute!) || HEADLESS_UI_NOT_STATES.has(attribute!),
          `${attribute} in ${path.relative(dist, file)}`
        ).toBe(true)
    // Every boolean field each component's render-prop argument declares, and the four states of a
    // transition on each part that takes `transition`, and `anchor` on each that is anchored.
    const exported = Headless as unknown as Record<string, unknown>
    let checked = 0
    for (const [component, { booleans, props }] of declared()) {
      if (!exported[component]) continue
      const own = attributesOf(component)
      for (const field of booleans) {
        const attribute = `data-${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
        expect(own.has(attribute), `${component} ${attribute}`).toBe(true)
        checked++
      }
      if (/\btransition\?: boolean/.test(props))
        for (const flag of ["closed", "enter", "leave", "transition"])
          expect(own.has(`data-${flag}`), `${component} ${flag}`).toBe(true)
      if (/\banchor\?: /.test(props))
        expect(own.has("data-anchor"), `${component} anchor`).toBe(true)
    }
    expect(checked).toBeGreaterThan(80)
  })

  it("sets no pair one at a time: a part entering has closed beside open", () => {
    expect(states.exclusive).toEqual([])
    expect([MenuItems.open, MenuItems.closed]).toEqual([
      "[data-open]",
      "[data-closed]",
    ])
  })

  it("compiles as condition keys", () => {
    const track = css({
      backgroundColor: { base: "gray", [Switch.checked]: "blue" },
      opacity: { [Switch.disabled]: "0.5" },
    })
    expect(String(track)).toMatch(/^k\S+( k\S+){2}$/)
    const items = css({
      marginTop: { [MenuItems.anchor.bottomStart]: "4px" },
    })
    expect(String(items)).toMatch(/^k\S+$/)
  })
})
