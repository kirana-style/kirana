import { describe, expect, it } from "vite-plus/test"

import {
  checkedNames,
  ICON_PACKAGES,
  iconPackages,
  iconProblems,
  PHOSPHOR_RENAMED,
  inlineNames,
  isPlaceholderImport,
  keepsPlaceholder,
  resolveIcons,
} from "../src/icons.ts"
import type { InlineIcon } from "../src/inline-icons.ts"

const REACT = `import "./select.css"
import { Select } from "@base-ui/react/select"
import { IconPlaceholder } from "@/registry/lib/kit/icons/icon-placeholder"
import { select } from "@/registry/ui/select.styles"

export const Trigger = () => (
  <Select.Icon
    render={
      <IconPlaceholder
        lucide="ChevronDownIcon"
        hugeicons="UnfoldMoreIcon"
        tabler="IconSelector"
        {...props(select.icon, { onClick: () => go(a > b) })}
      />
    }
  />
)
export const Check = () => <IconPlaceholder lucide="CheckIcon" hugeicons="Tick02Icon" tabler="IconCheck" />
`

const VUE = `<script setup lang="ts">
import IconPlaceholder from "@/registry/lib/kit/icons/IconPlaceholder.vue"
import { select } from "@/registry/ui/select.styles"
</script>

<template>
  <IconPlaceholder lucide="ChevronDownIcon" hugeicons="UnfoldMoreIcon" tabler="IconSelector" phosphor="CaretDownIcon" remixicon="RiArrowDownSLine" :sx="[select.icon]" />
</template>
`

describe("KRN-DX-028 the icon placeholder, resolved at install", () => {
  it("draws Lucide's components in React, every other attribute kept, the placeholder's import dropped", () => {
    const { content, packages } = resolveIcons("x", REACT, "react", "lucide")
    expect(packages).toEqual(["lucide-react"])
    expect(content).not.toContain("IconPlaceholder")
    expect(content).toContain(
      'import { select } from "@/registry/ui/select.styles"\nimport { CheckIcon, ChevronDownIcon } from "lucide-react"\n'
    )
    expect(content).toContain(
      "<ChevronDownIcon\n        {...props(select.icon, { onClick: () => go(a > b) })} />"
    )
    expect(content).toContain("export const Check = () => <CheckIcon />")
  })

  it("draws Hugeicons through its own component, and Tabler as itself", () => {
    const huge = resolveIcons("x", REACT, "react", "hugeicons")
    expect(huge.packages).toEqual([
      "@hugeicons/react",
      "@hugeicons/core-free-icons",
    ])
    expect(huge.content).toContain(
      'import { HugeiconsIcon } from "@hugeicons/react"\nimport Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon"\nimport UnfoldMoreIcon from "@hugeicons/core-free-icons/UnfoldMoreIcon"\n'
    )
    expect(huge.content).not.toContain('from "@hugeicons/core-free-icons"')
    expect(huge.content).toContain(
      "<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />"
    )
    expect(resolveIcons("x", REACT, "react", "tabler").content).toContain(
      "<IconCheck />"
    )
    for (const library of ["phosphor", "remixicon"] as const)
      expect(() => resolveIcons("x", REACT, "react", library)).toThrow(
        `x:9: an <IconPlaceholder> names no ${library} icon`
      )
  })

  it("imports each Hugeicons icon from its own module, a short name from the one it names", () => {
    const drawn = (names: string[]) =>
      `import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"\nexport const Icons = () => <>${names
        .map((name) => `<IconPlaceholder lucide="XIcon" hugeicons="${name}" />`)
        .join("")}</>\n`
    // `SearchIcon` and `HomeIcon` are the root's other names for `Search01Icon` and `Home01Icon`;
    // `Search02Icon` and `ArrowDownAzIcon` have modules, the second through an entry of its own.
    const { content } = resolveIcons(
      "x",
      drawn(["SearchIcon", "Search02Icon", "HomeIcon", "ArrowDownAzIcon"]),
      "react",
      "hugeicons"
    )
    expect(content).toBe(
      `import { HugeiconsIcon } from "@hugeicons/react"
import ArrowDownAzIcon from "@hugeicons/core-free-icons/ArrowDownAzIcon"
import HomeIcon from "@hugeicons/core-free-icons/Home01Icon"
import Search02Icon from "@hugeicons/core-free-icons/Search02Icon"
import SearchIcon from "@hugeicons/core-free-icons/Search01Icon"

export const Icons = () => <><HugeiconsIcon icon={SearchIcon} strokeWidth={2} /><HugeiconsIcon icon={Search02Icon} strokeWidth={2} /><HugeiconsIcon icon={HomeIcon} strokeWidth={2} /><HugeiconsIcon icon={ArrowDownAzIcon} strokeWidth={2} /></>
`
    )
    // A name in another of the package's forms follows no rule: it stays a named import.
    expect(
      resolveIcons(
        "x",
        drawn(["Search01Icon", "Search", "HomeFreeIcons"]),
        "react",
        "hugeicons"
      ).content
    ).toContain(
      'import { HugeiconsIcon } from "@hugeicons/react"\nimport Search01Icon from "@hugeicons/core-free-icons/Search01Icon"\nimport { HomeFreeIcons, Search } from "@hugeicons/core-free-icons"\n'
    )
  })

  it("draws them in a Vue part's template, with the imports in its <script setup>", () => {
    const lucide = resolveIcons("x", VUE, "vue", "lucide")
    expect(lucide.packages).toEqual(["@lucide/vue"])
    expect(lucide.content).toBe(`<script setup lang="ts">
import { select } from "@/registry/ui/select.styles"
import { ChevronDownIcon } from "@lucide/vue"
</script>

<template>
  <ChevronDownIcon :sx="[select.icon]" />
</template>
`)
    expect(resolveIcons("x", VUE, "vue", "hugeicons").content)
      .toBe(`<script setup lang="ts">
import { select } from "@/registry/ui/select.styles"
import { HugeiconsIcon } from "@hugeicons/vue"
import UnfoldMoreIcon from "@hugeicons/core-free-icons/UnfoldMoreIcon"
</script>

<template>
  <HugeiconsIcon :icon="UnfoldMoreIcon" :stroke-width="2" :sx="[select.icon]" />
</template>
`)
    for (const library of ["tabler", "phosphor", "remixicon"] as const)
      expect(resolveIcons("x", VUE, "vue", library).packages).toHaveLength(1)
  })

  it("finds a Vue part's script whatever its tag's case", () => {
    const upper = VUE.replace("<script setup", "<SCRIPT setup")
    expect(resolveIcons("x", upper, "vue", "lucide").content).toContain(
      '<SCRIPT setup lang="ts">\nimport { select } from "@/registry/ui/select.styles"\nimport { ChevronDownIcon } from "@lucide/vue"\n'
    )
  })

  it("leaves a file without placeholders, and stops where it cannot draw one", () => {
    expect(resolveIcons("x", "const a = 1\n", "svelte", "lucide")).toEqual({
      content: "const a = 1\n",
      packages: [],
    })
    expect(() => resolveIcons("x", REACT, undefined, "lucide")).toThrow(
      "x draws icons, which a file for every framework cannot resolve yet"
    )
    expect(() =>
      resolveIcons(
        "x",
        '<IconPlaceholder lucide="A" title="unclosed>',
        "react",
        "lucide"
      )
    ).toThrow("an <IconPlaceholder> is not closed with />")
    expect(() =>
      resolveIcons("x", '<IconPlaceholder lucide="A"', "react", "lucide")
    ).toThrow("an <IconPlaceholder> is not closed with />")
  })
})

const SVELTE = `<script lang="ts">
  import IconPlaceholder from "@/registry/lib/kit/icons/IconPlaceholder.svelte"
  import { dialog } from "@/registry/ui/dialog.styles"
</script>

<IconPlaceholder lucide="XIcon" tabler="IconX" hugeicons="Cancel01Icon" phosphor="XIcon" remixicon="RiCloseLine" sx={dialog.close} />
`

const SOLID = `import { IconPlaceholder } from "./icon-placeholder"

export const Close = () => <IconPlaceholder lucide="XIcon" tabler="IconX" hugeicons="Cancel01Icon" phosphor="XIcon" remixicon="RiCloseLine" class="close" width="16" />
`

const ANGULAR = `import { Component } from "@angular/core"
import { SxDirective } from "@kirana-style/angular"
import { IconPlaceholder } from "@/registry/lib/kit/icons/angular"

/** \`<svg iconPlaceholder lucide="…">\`, as written in documentation. */
@Component({
  selector: "kui-close",
  imports: [IconPlaceholder, SxDirective],
  template: \`
    <button>
      <svg
        iconPlaceholder
        lucide="XIcon"
        tabler="IconX"
        hugeicons="Cancel01Icon"
        phosphor="XIcon"
        remixicon="RiCloseLine"
        [sx]="styles.icon"
        data-label="a > b"
      ></svg>
      <svg viewBox="0 0 1 1"></svg>
    </button>
  \`,
})
export class Close {}
`

const X: InlineIcon = {
  attributes: [
    ["xmlns", "http://www.w3.org/2000/svg"],
    ["width", "24"],
    ["viewBox", "0 0 24 24"],
  ],
  inner: '<path d="M18 6 6 18" />',
}
const DRAWN = new Map([
  ["XIcon", X],
  ["IconX", X],
  ["Cancel01Icon", X],
  ["RiCloseLine", X],
])

describe("the packages an icon library's icons come from", () => {
  it("are the ones a file that draws an icon takes, and none where every icon is inline", () => {
    expect(iconPackages("react", "lucide")).toEqual(
      resolveIcons("a", REACT, "react", "lucide").packages
    )
    expect(iconPackages("vue", "hugeicons")).toEqual([
      "@hugeicons/vue",
      "@hugeicons/core-free-icons",
    ])
    expect(iconPackages("solid", "lucide")).toEqual(["lucide-solid"])
    expect(iconPackages("solid", "lucide", true)).toEqual(["@lucide/solid"])
    // Solid 2 is Solid's alone, whatever the project lists.
    expect(iconPackages("react", "tabler", true)).toEqual([
      "@tabler/icons-react",
    ])
    expect(iconPackages("solid", "tabler", true)).toEqual([])
    expect(iconPackages("angular", "phosphor")).toEqual([])
  })

  it("are known by name, whatever the framework", () => {
    for (const name of ["lucide-react", "@lucide/solid", "phosphor-svelte"])
      expect(ICON_PACKAGES.has(name)).toBe(true)
    expect(ICON_PACKAGES.has("lucide")).toBe(false)
  })
})

describe("KRN-DX-033 icons on Svelte, Solid and Angular", () => {
  it("draws Svelte's packages where they exist, imports in its <script>", () => {
    const lucide = resolveIcons("x", SVELTE, "svelte", "lucide")
    expect(lucide.packages).toEqual(["@lucide/svelte"])
    expect(lucide.content).toContain('import { XIcon } from "@lucide/svelte"')
    expect(lucide.content).toContain("<XIcon sx={dialog.close} />")
    expect(lucide.content).not.toContain("IconPlaceholder")
    const huge = resolveIcons("x", SVELTE, "svelte", "hugeicons").content
    expect(huge).toContain(
      "<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} sx={dialog.close} />"
    )
    expect(huge).toContain(
      'import { HugeiconsIcon } from "@hugeicons/svelte"\nimport Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon"\n'
    )
    expect(resolveIcons("x", SVELTE, "svelte", "tabler").packages).toEqual([
      "@tabler/icons-svelte",
    ])
    expect(resolveIcons("x", SVELTE, "svelte", "phosphor").packages).toEqual([
      "phosphor-svelte",
    ])
  })

  it("names Phosphor's icons as Vue's and Svelte's packages export them", () => {
    const vue = resolveIcons("x", VUE, "vue", "phosphor")
    expect(vue.packages).toEqual(["@phosphor-icons/vue"])
    expect(vue.content).toContain(
      'import { PhCaretDown } from "@phosphor-icons/vue"'
    )
    expect(vue.content).toContain('<PhCaretDown :sx="[select.icon]" />')
    // phosphor-svelte has React's names, but not the old names of renamed icons.
    expect(resolveIcons("x", SVELTE, "svelte", "phosphor").content).toContain(
      "<XIcon sx={dialog.close} />"
    )
    const renamed = resolveIcons(
      "x",
      SVELTE.replace('phosphor="XIcon"', 'phosphor="ActivityIcon"'),
      "svelte",
      "phosphor"
    )
    expect(renamed.content).toContain(
      'import { PulseIcon } from "phosphor-svelte"'
    )
    expect(renamed.content).toContain("<PulseIcon sx={dialog.close} />")
    expect(PHOSPHOR_RENAMED.FileSearch).toBe("FileMagnifyingGlass")
  })

  it("hides an inlined icon from assistive technology unless the placeholder names it", () => {
    const drawn = (attribute: string) =>
      resolveIcons(
        "x",
        SVELTE.replace("sx={dialog.close}", `${attribute} sx={dialog.close}`),
        "svelte",
        "remixicon",
        DRAWN
      ).content
    expect(drawn('aria-label="Close"')).toContain(
      'viewBox="0 0 24 24" aria-label="Close" sx={dialog.close}>'
    )
    for (const attribute of [
      'aria-label="Close"',
      ':title="label"',
      'v-bind:aria-labelledby="id"',
      '[attr.aria-label]="label"',
      'role="img"',
      'aria-hidden="false"',
    ])
      expect(drawn(attribute), attribute).not.toContain('aria-hidden="true"')
    // A name that only ends like one is not one.
    expect(drawn('data-title="x"')).toContain(
      'aria-hidden="true" data-title="x"'
    )
  })

  it("draws a library a framework has no package for inline, with its notice", () => {
    const remix = resolveIcons("x", SVELTE, "svelte", "remixicon", DRAWN)
    expect(remix.packages).toEqual([])
    expect(remix.content).toMatch(
      /^<!-- Icons drawn from Remix Icon, https:\/\/remixicon\.com/
    )
    expect(remix.content).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" viewBox="0 0 24 24" aria-hidden="true" sx={dialog.close}><path d="M18 6 6 18" /></svg>'
    )
    expect(remix.content).not.toContain("IconPlaceholder")
    // A size the placeholder gives wins over the data's.
    const huge = resolveIcons("x", SOLID, "solid", "hugeicons", DRAWN)
    expect(huge.content).toMatch(/^\/\* Icons drawn from Hugeicons, /)
    expect(huge.content).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" class="close" width="16"><path d="M18 6 6 18" /></svg>'
    )
    expect(huge.content).not.toContain("./icon-placeholder")
    expect(resolveIcons("x", SOLID, "solid", "lucide").content).toContain(
      'import { XIcon } from "lucide-solid"'
    )
    expect(() => resolveIcons("x", SOLID, "solid", "phosphor")).toThrow(
      "x: the phosphor icon XIcon was not read"
    )
  })

  it("draws Solid 2's icons with its own packages: Lucide's for Solid 2, Tabler's inline", () => {
    const lucide = resolveIcons("x", SOLID, "solid", "lucide", DRAWN, true)
    expect(lucide.packages).toEqual(["@lucide/solid"])
    expect(lucide.content).toContain('import { XIcon } from "@lucide/solid"')
    const tabler = resolveIcons("x", SOLID, "solid", "tabler", DRAWN, true)
    expect(tabler.packages).toEqual([])
    expect(tabler.content).toMatch(/^\/\* Icons drawn from Tabler Icons, /)
    expect(inlineNames(SOLID, "solid", "tabler", true)).toEqual(["IconX"])
    expect(inlineNames(SOLID, "solid", "tabler")).toEqual([])
    expect(inlineNames(SOLID, "solid", "lucide", true)).toEqual([])
    // Only Solid's drawings change.
    expect(
      resolveIcons("x", SVELTE, "svelte", "tabler", DRAWN, true).packages
    ).toEqual(["@tabler/icons-svelte"])
  })

  it("fills Angular's <svg iconPlaceholder>, its import and its imports entry dropped", () => {
    const { content, packages } = resolveIcons(
      "x",
      ANGULAR,
      "angular",
      "lucide",
      DRAWN
    )
    expect(packages).toEqual([])
    expect(content).toMatch(
      /^\/\* Icons drawn from Lucide, https:\/\/lucide\.dev/
    )
    expect(content).not.toContain("import { IconPlaceholder }")
    expect(content).toContain("imports: [SxDirective]")
    expect(content).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" viewBox="0 0 24 24" aria-hidden="true"\n        [sx]="styles.icon"\n        data-label="a > b"><path d="M18 6 6 18" /></svg>'
    )
    // Documentation and another <svg> stay as written.
    expect(content).toContain('<svg iconPlaceholder lucide="…">')
    expect(content).toContain('<svg viewBox="0 0 1 1"></svg>')
  })

  it("keeps an Angular import that names more than the placeholder", () => {
    const shared = ANGULAR.replace(
      'import { IconPlaceholder } from "@/registry/lib/kit/icons/angular"',
      'import { ICON_LIBRARY, IconPlaceholder } from "@/registry/lib/kit/icons/angular"'
    )
    expect(
      resolveIcons("x", shared, "angular", "tabler", DRAWN).content
    ).toContain(
      'import { ICON_LIBRARY } from "@/registry/lib/kit/icons/angular"\n'
    )
  })

  it("leaves Angular's bound placeholders to the directive, with its import, in an item that keeps it", () => {
    const bound = ANGULAR.replace(
      "      <svg viewBox",
      '      <svg iconPlaceholder [lucide]="icon.lucide"></svg>\n      <svg viewBox'
    )
    expect(() => resolveIcons("x", bound, "angular", "lucide", DRAWN)).toThrow(
      "x:21: an <svg iconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder"
    )
    const { content } = resolveIcons(
      "x",
      bound,
      "angular",
      "lucide",
      DRAWN,
      false,
      true
    )
    expect(content).toContain(
      '<svg iconPlaceholder [lucide]="icon.lucide"></svg>'
    )
    expect(content).toContain("import { IconPlaceholder }")
    expect(content).toContain("imports: [IconPlaceholder, SxDirective]")
    const only =
      'const t = `<svg iconPlaceholder [lucide]="icon.lucide"></svg>`\n'
    expect(
      resolveIcons("x", only, "angular", "lucide", DRAWN, false, true).content
    ).toBe(only)
    expect(
      resolveIcons("x", "const a = 1\n", "angular", "lucide").content
    ).toBe("const a = 1\n")
  })

  it("takes an Angular closing tag with whitespace before its >, as a formatter writes it", () => {
    const hugged =
      '`<span>{{ label }}<svg iconPlaceholder lucide="XIcon" [sx]="s"></svg\n  ></span>`'
    const { content } = resolveIcons("x", hugged, "angular", "lucide", DRAWN)
    expect(content).not.toContain("iconPlaceholder")
    expect(content).toMatch(/<svg [^>]*\[sx\]="s"[^>]*>.*<\/svg><\/span>`$/s)
  })

  it("stops where an Angular placeholder cannot be drawn", () => {
    expect(() =>
      resolveIcons(
        "x",
        '`<svg iconPlaceholder lucide="XIcon"><path /></svg>`',
        "angular",
        "lucide",
        DRAWN
      )
    ).toThrow("x:1: an <svg iconPlaceholder> holds content")
    expect(() =>
      resolveIcons(
        "x",
        '`<svg iconPlaceholder tabler="IconX"></svg>`',
        "angular",
        "lucide",
        DRAWN
      )
    ).toThrow("x:1: an <svg iconPlaceholder> names no lucide icon")
    expect(() =>
      resolveIcons(
        "x",
        '`<svg iconPlaceholder lucide="XIcon"></svg>`',
        "angular",
        "lucide"
      )
    ).toThrow("x: the lucide icon XIcon was not read")
    expect(() =>
      resolveIcons("x", '`<svg iconPlaceholder title="a>', "angular", "lucide")
    ).toThrow("an <svg> is not closed with >")
    expect(() =>
      resolveIcons("x", "`<svg iconPlaceholder", "angular", "lucide")
    ).toThrow("an <svg> is not closed with >")
  })

  it("lists the icons a file draws inline, once each", () => {
    expect(inlineNames(SVELTE, "svelte", "remixicon")).toEqual(["RiCloseLine"])
    expect(inlineNames(SVELTE + SVELTE, "svelte", "remixicon")).toEqual([
      "RiCloseLine",
    ])
    expect(inlineNames(SVELTE, "svelte", "lucide")).toEqual([])
    expect(inlineNames(SVELTE, undefined, "remixicon")).toEqual([])
    expect(inlineNames(ANGULAR, "angular", "phosphor")).toEqual(["XIcon"])
    expect(
      inlineNames(
        '`<svg iconPlaceholder tabler="IconX"></svg>`',
        "angular",
        "lucide"
      )
    ).toEqual([])
    // A placeholder on a comment's line is documentation.
    expect(
      inlineNames(
        '// <IconPlaceholder remixicon="RiX" />\n',
        "solid",
        "remixicon"
      )
    ).toEqual([])
  })
})

const SPINNER = `import { Directive, computed, input } from "@angular/core"
import { partSx, provideSxPart } from "@kirana-style/angular"

/** A spinner, drawn on the caller's \`<svg kuiSpinner>\`. */
@Directive({
  selector: "svg[kuiSpinner]",
  providers: [provideSxPart()],
  host: {
    iconPlaceholder: "",
    lucide: "Loader2Icon",
    tabler: "IconLoader",
    hugeicons: "Loading03Icon",
    phosphor: "SpinnerIcon",
    remixicon: "RiLoaderLine",
    "data-slot": "spinner",
    role: "status",
    // The caller's size wins over the icon's.
    "[attr.width]": "size()",
    "[class]": "part().class",
  },
})
class Spinner {
  readonly sx = input()
  protected readonly part = computed(() => partSx(spinner, this.sx()))
}

export { Spinner }
`

const LOADER: InlineIcon = {
  attributes: [
    ["xmlns", "http://www.w3.org/2000/svg"],
    ["width", "24"],
    ["height", "24"],
    ["viewBox", "0 0 24 24"],
    ["fill", "none"],
    ["stroke", "currentColor"],
    ["stroke-width", "2"],
  ],
  inner: '<path d="M21 12a9 9 0 1 1-6.219-8.56" />',
}

describe("Angular's icons from @lucide/angular, on a host, and named at run time", () => {
  it("draws Lucide on Angular with @lucide/angular's component on the <svg>, in place of the placeholder", () => {
    const { content, packages } = resolveIcons(
      "x",
      ANGULAR,
      "angular",
      "lucide"
    )
    expect(packages).toEqual(["@lucide/angular"])
    expect(content).not.toMatch(/Icons drawn from/)
    expect(content).toContain(
      '<svg lucideX\n        [sx]="styles.icon"\n        data-label="a > b"></svg>'
    )
    expect(content).toContain('import { LucideX } from "@lucide/angular"')
    expect(content).toContain("imports: [LucideX, SxDirective]")
    expect(content).not.toContain("import { IconPlaceholder }")
    // `Loader2Icon` is `LucideLoader2`, an alias the package exports.
    const loader = resolveIcons(
      "x",
      '@Component({ imports: [IconPlaceholder], template: `<svg iconPlaceholder lucide="Loader2Icon"></svg>` })\nclass A {}\n',
      "angular",
      "lucide"
    ).content
    expect(loader).toContain(
      "@Component({ imports: [LucideLoader2], template: `<svg lucideLoader2></svg>` })"
    )
  })

  it("draws inline an icon @lucide/angular lacks, one outside a component, and every other library", () => {
    // An icon read inline is one the package lacks (`readIcons`).
    const lacking = resolveIcons("x", ANGULAR, "angular", "lucide", DRAWN)
    expect(lacking.packages).toEqual([])
    expect(lacking.content).toMatch(/^\/\* Icons drawn from Lucide, /)
    expect(lacking.content).toContain("imports: [SxDirective]")
    // No component's `imports` to join: a template's string outside one.
    const loose = '`<svg iconPlaceholder lucide="XIcon"></svg>`\n'
    expect(checkedNames(loose, "angular", "lucide")).toEqual([])
    expect(inlineNames(loose, "angular", "lucide")).toEqual(["XIcon"])
    expect(
      resolveIcons("x", loose, "angular", "lucide", DRAWN).content
    ).toContain('<svg xmlns="http://www.w3.org/2000/svg"')
    // Tabler, Hugeicons, Phosphor and Remix Icon stay inline on Angular.
    for (const library of [
      "tabler",
      "hugeicons",
      "phosphor",
      "remixicon",
    ] as const) {
      expect(checkedNames(ANGULAR, "angular", library)).toEqual([])
      expect(
        resolveIcons("x", ANGULAR, "angular", library, DRAWN).packages
      ).toEqual([])
    }
  })

  it("checks the names @lucide/angular draws, and lists the others to read inline", () => {
    expect(checkedNames(ANGULAR, "angular", "lucide")).toEqual(["XIcon"])
    expect(checkedNames(ANGULAR, "react", "lucide")).toEqual([])
    expect(inlineNames(ANGULAR, "angular", "lucide")).toEqual(["XIcon"])
    expect(
      inlineNames(ANGULAR, "angular", "lucide", false, new Set(["XIcon"]))
    ).toEqual([])
  })

  it("joins each component's own imports, or gives a component without them its own", () => {
    const two = `@Component({
  selector: "a",
  template: \`<svg iconPlaceholder lucide="XIcon"></svg>\`,
})
class A {}

@Component({
  selector: "b",
  imports: [SxDirective, IconPlaceholder],
  template: \`<svg iconPlaceholder lucide="CheckIcon"></svg><svg iconPlaceholder lucide="XIcon"></svg>\`,
})
class B {}
`
    const { content } = resolveIcons("x", two, "angular", "lucide")
    expect(content).toContain(
      '@Component({\n  imports: [LucideX],\n  selector: "a",'
    )
    expect(content).toContain("imports: [SxDirective, LucideCheck, LucideX]")
    expect(content).toMatch(
      /^import \{ LucideCheck, LucideX \} from "@lucide\/angular"\n/
    )
    // A one-line decorator with no `imports` gets one on its line.
    expect(
      resolveIcons(
        "x",
        '@Component({template: `<svg iconPlaceholder lucide="XIcon"></svg>`})\nclass C {}\n',
        "angular",
        "lucide"
      ).content
    ).toContain("@Component({ imports: [LucideX],template:")
  })

  it("adds the package's components beside the placeholder an item keeps, and drops a bound name beside a written one", () => {
    const mixed = ANGULAR.replace(
      "      <svg viewBox",
      '      <svg iconPlaceholder [lucide]="icon.lucide"></svg>\n      <svg iconPlaceholder tabler="IconX" [lucide]="icon.lucide"></svg>\n      <svg viewBox'
    )
    const kept = resolveIcons(
      "x",
      mixed,
      "angular",
      "lucide",
      new Map(),
      false,
      true
    )
    expect(kept.content).toContain(
      "imports: [LucideX, IconPlaceholder, SxDirective]"
    )
    expect(kept.content).toContain("import { IconPlaceholder }")
    const tabler = resolveIcons(
      "x",
      mixed,
      "angular",
      "tabler",
      DRAWN,
      false,
      true
    )
    expect(tabler.content).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18" /></svg>\n      <svg viewBox'
    )
  })

  it("draws a part on its host inline: a @Component whose template is the icon, its <svg>'s attributes on the host", () => {
    for (const library of ["lucide", "remixicon"] as const) {
      const drawn = new Map([
        [library === "lucide" ? "Loader2Icon" : "RiLoaderLine", LOADER],
      ])
      const { content, packages } = resolveIcons(
        "x",
        SPINNER,
        "angular",
        library,
        drawn
      )
      // Lucide's package draws no host: its icons are components, which `hostDirectives` refuses.
      expect(packages).toEqual([])
      expect(content).toMatch(/^\/\* Icons drawn from /)
      expect(content).toContain(
        'import { computed, input, Component } from "@angular/core"'
      )
      expect(content).toContain(`@Component({
  selector: "svg[kuiSpinner]",
  providers: [provideSxPart()],
  host: {
    height: "24",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "data-slot": "spinner",
    role: "status",
    // The caller's size wins over the icon's.
    "[attr.width]": "size()",
    "[class]": "part().class",
  },
  template: \`<svg:path d="M21 12a9 9 0 1 1-6.219-8.56" />\`,
})
class Spinner {`)
    }
    expect(inlineNames(SPINNER, "angular", "lucide")).toEqual(["Loader2Icon"])
    expect(inlineNames(SPINNER, "angular", "tabler")).toEqual(["IconLoader"])
    expect(checkedNames(SPINNER, "angular", "lucide")).toEqual([])
  })

  it("keeps a host's @Component, escapes the template and the host's values, and keeps Directive while it is used", () => {
    const component = `import { Component, Directive } from "@angular/core"
@Component({ selector: "svg[a]", host: { iconPlaceholder: "", lucide: "AIcon" } })
class A {}
@Directive({ selector: "[b]" })
class B {}
`
    const odd: InlineIcon = {
      attributes: [
        ["viewBox", "0 0 1 1"],
        ["data-x", "a\\"],
      ],
      inner: "<text>`${a}\\</text>",
    }
    const { content } = resolveIcons(
      "x",
      component,
      "angular",
      "lucide",
      new Map([["AIcon", odd]])
    )
    expect(content).toContain(
      '@Component({ selector: "svg[a]", host: { viewBox: "0 0 1 1", "data-x": "a\\\\", "aria-hidden": "true" }, template: `<svg:text>\\`\\${a}\\\\</svg:text>` })'
    )
    expect(content).toContain(
      'import { Component, Directive } from "@angular/core"'
    )
    // A host that names the icon keeps it for assistive technology.
    const labelled = component.replace(
      'iconPlaceholder: "",',
      'iconPlaceholder: "", "[attr.aria-label]": "label",'
    )
    expect(
      resolveIcons(
        "x",
        labelled,
        "angular",
        "lucide",
        new Map([["AIcon", odd]])
      ).content
    ).not.toContain("aria-hidden")
    // Only names it writes: a host that is not an object, or names no placeholder, stays.
    const other =
      '@Component({ host: HOST, template: "" })\n@Directive({ host: { role: "x" } })\nclass C {}\n'
    expect(resolveIcons("x", other, "angular", "lucide").content).toBe(other)
  })

  it("reads a host past comments, shorthand entries and a decorator in a comment, and a tight host object", () => {
    const tight = `import { Directive } from "@angular/core"
// @Component({ broken
@Directive({selector, host: {iconPlaceholder: "", lucide: "XIcon"}})
class A {}
`
    const { content } = resolveIcons("x", tight, "angular", "lucide", DRAWN)
    expect(content).toContain(
      '@Component({selector, host: { width: "24", viewBox: "0 0 24 24", "aria-hidden": "true"}, template: `<svg:path d="M18 6 6 18" />`})'
    )
    expect(content).toContain('import { Component } from "@angular/core"')
    expect(inlineNames(tight, "angular", "tabler")).toEqual([])
    // Another decorator's host, which names no placeholder, stays.
    const other = `${tight}@Directive({ host: { role: "x" } })\nclass B {}\n`
    expect(
      resolveIcons("x", other, "angular", "lucide", DRAWN).content
    ).toContain('@Directive({ host: { role: "x" } })')
    expect(
      resolveIcons("x", other, "angular", "lucide", DRAWN).content
    ).toContain('import { Directive, Component } from "@angular/core"')
  })

  it("adds the package's components to imports without the placeholder", () => {
    expect(
      resolveIcons(
        "x",
        '@Component({ imports: [SxDirective], template: `<svg iconPlaceholder lucide="XIcon"></svg>` })\n',
        "angular",
        "lucide"
      ).content
    ).toContain("imports: [SxDirective, LucideX]")
  })

  it("stops on a host it cannot draw", () => {
    expect(() =>
      resolveIcons(
        "x",
        '@Directive({\n  host: { iconPlaceholder: "", tabler: "IconX" },\n})\nclass A {}\n',
        "angular",
        "lucide"
      )
    ).toThrow("x:2: host: { iconPlaceholder } names no lucide icon")
    expect(() =>
      resolveIcons(
        "x",
        '@Component({\n  host: { iconPlaceholder: "", lucide: "XIcon" },\n  template: "<b></b>",\n})\nclass A {}\n',
        "angular",
        "lucide",
        DRAWN
      )
    ).toThrow(
      "x:3: a part drawn on its host (host: { iconPlaceholder }) has a template of its own"
    )
    expect(() =>
      resolveIcons(
        "x",
        '@Directive({\n  host: { iconPlaceholder: "", lucide: "XIcon" /* open',
        "angular",
        "lucide"
      )
    ).toThrow("x:1: an object is not closed with }")
    expect(() =>
      resolveIcons(
        "x",
        '@Directive({\n  host: { iconPlaceholder: "", lucide: "XIcon',
        "angular",
        "lucide"
      )
    ).toThrow("x:1: an object is not closed with }")
  })

  it("stops on a placeholder named at run time, unless the item keeps the placeholder", () => {
    const spread = `import { IconPlaceholder } from "@/registry/lib/icons/icon-placeholder"
export const A = () => <IconPlaceholder {...item.icon} />
`
    expect(() => resolveIcons("x", spread, "react", "hugeicons")).toThrow(
      "x:2: an <IconPlaceholder> names its icons at run time: write each library's name on it"
    )
    expect(
      resolveIcons("x", spread, "react", "lucide", new Map(), false, true)
    ).toEqual({ content: spread, packages: [] })
    const both = `${spread}export const B = () => <IconPlaceholder lucide="XIcon" />\n`
    const kept = resolveIcons(
      "x",
      both,
      "react",
      "lucide",
      new Map(),
      false,
      true
    )
    expect(kept.content).toContain("import { IconPlaceholder }")
    expect(kept.content).toContain("<IconPlaceholder {...item.icon} />")
    expect(kept.content).toContain("export const B = () => <XIcon />")
    const vue = `<script setup lang="ts">
import IconPlaceholder from "@/registry/lib/icons/IconPlaceholder.vue"
</script>
<template>
  <IconPlaceholder v-bind="item.icon" />
  <IconPlaceholder :lucide="name" tabler="IconX" />
</template>
`
    expect(() => resolveIcons("x", vue, "vue", "lucide")).toThrow(
      "x:5: an <IconPlaceholder> names its icons at run time"
    )
    expect(() =>
      resolveIcons(
        "x",
        vue.replace('  <IconPlaceholder v-bind="item.icon" />\n', ""),
        "vue",
        "lucide"
      )
    ).toThrow("x:5: an <IconPlaceholder> names its icons at run time")
  })

  it("stops on the placeholder used as a value, unless the item keeps it", () => {
    const render = `import { h } from "vue"
import IconPlaceholder from "@/registry/lib/icons/IconPlaceholder.vue"
export const icon = () => h(IconPlaceholder, { lucide: "XIcon" })
`
    expect(() => resolveIcons("x", render, "vue", "lucide")).toThrow(
      "x:3: uses IconPlaceholder as a value, which names its icons at run time"
    )
    expect(
      resolveIcons("x", render, "vue", "lucide", new Map(), false, true).content
    ).toBe(render)
    const host = `import { IconPlaceholder } from "./icons"
@Component({ hostDirectives: [IconPlaceholder], template: "" })
class A {}
`
    expect(() => resolveIcons("x", host, "angular", "lucide")).toThrow(
      "x:2: uses IconPlaceholder as a value"
    )
    expect(
      resolveIcons("x", host, "angular", "lucide", new Map(), false, true)
        .content
    ).toBe(host)
  })

  it("drops the placeholder's import by its name too, whatever its module", () => {
    expect(
      isPlaceholderImport('import { IconPlaceholder } from "./placeholder"')
    ).toBe(true)
    expect(
      isPlaceholderImport('import IconPlaceholder from "./Placeholder.vue"')
    ).toBe(true)
    expect(isPlaceholderImport('import { X } from "./icon-placeholder"')).toBe(
      true
    )
    expect(
      isPlaceholderImport('import { X, IconPlaceholder } from "./icons"')
    ).toBe(false)
    expect(isPlaceholderImport('import "./icon-placeholder.css"')).toBe(false)
    // A long run of spaces is read once, not once per way to split it.
    const spaced = `import{IconPlaceholder${" ".repeat(100_000)}`
    const started = performance.now()
    expect(isPlaceholderImport(`${spaced}from "./icons"`)).toBe(false)
    expect(isPlaceholderImport(`${spaced}} from "./icons"`)).toBe(true)
    expect(performance.now() - started).toBeLessThan(100)
    const moved = `import {
  IconPlaceholder,
} from "@/registry/lib/icons/placeholder"
export const A = () => <IconPlaceholder lucide="XIcon" />
`
    expect(resolveIcons("x", moved, "react", "lucide").content).toBe(
      'import { XIcon } from "lucide-react"\n\nexport const A = () => <XIcon />\n'
    )
  })

  it("takes a bound name with no written one as a name given at run time, for every library", () => {
    const vue = '<IconPlaceholder :lucide="name" />'
    expect(iconProblems(vue)).toEqual([
      {
        line: 1,
        message: expect.stringMatching(/names its icons at run time/),
      },
    ])
    expect(iconProblems("<IconPlaceholder />")).toEqual([
      {
        line: 1,
        message:
          "an <IconPlaceholder> names no icon for lucide, tabler, hugeicons, phosphor, remixicon",
      },
    ])
    expect(
      inlineNames('<IconPlaceholder lucide="XIcon" />', "solid", "remixicon")
    ).toEqual([])
  })

  it("drops a placeholder's import on a file's last line", () => {
    expect(
      resolveIcons(
        "x",
        'export const A = () => <IconPlaceholder lucide="XIcon" />\nimport { IconPlaceholder } from "./icon-placeholder"',
        "react",
        "lucide"
      ).content
    ).toBe(
      'import { XIcon } from "lucide-react"\n\nexport const A = () => <XIcon />\n'
    )
  })

  it("knows an item that keeps the placeholder by its dependency on icon-placeholder", () => {
    expect(keepsPlaceholder(["icon-placeholder"])).toBe(true)
    expect(keepsPlaceholder(["@kit/icon-placeholder"])).toBe(true)
    expect(keepsPlaceholder(["https://kit.dev/r/icon-placeholder.json"])).toBe(
      true
    )
    expect(keepsPlaceholder(["icon-placeholders", "button"])).toBe(false)
    expect(keepsPlaceholder()).toBe(false)
  })
})

describe("placeholders the installer cannot resolve, reported per line", () => {
  it("reports a missing name, names given at run time, and the placeholder as a value", () => {
    const react = `import { IconPlaceholder } from "./icon-placeholder"
export const A = () => <IconPlaceholder lucide="XIcon" tabler="IconX" />
export const B = () => <IconPlaceholder {...item.icon} />
export const C = () => <IconPlaceholder lucide={name} tabler="IconX" hugeicons="X" phosphor="X" remixicon="X" />
export const D = () => createElement(IconPlaceholder, item.icon)
// <IconPlaceholder {...documented} />
export const E = () => <IconPlaceholder lucide="X" tabler="X" hugeicons="X" phosphor="X" remixicon="X" {...props} />
`
    expect(iconProblems(react)).toEqual([
      {
        line: 2,
        message:
          "an <IconPlaceholder> names no icon for hugeicons, phosphor, remixicon",
      },
      {
        line: 3,
        message:
          "an <IconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder",
      },
      {
        line: 4,
        message:
          "an <IconPlaceholder> names its icons at run time: write each library's name on it, or list icon-placeholder in the item's registryDependencies to keep the placeholder",
      },
      {
        line: 5,
        message:
          "uses IconPlaceholder as a value, which names its icons at run time: write each icon as an <IconPlaceholder> naming every library, or list icon-placeholder in the item's registryDependencies to keep the placeholder",
      },
    ])
    // Kept by its item, only the missing name is a problem.
    expect(iconProblems(react, true).map(({ line }) => line)).toEqual([2])
  })

  it("reports Angular's bound names, a placeholder holding content, and a host it cannot draw", () => {
    const angular = `@Component({
  template: \`
    <svg iconPlaceholder [lucide]="icon.lucide"></svg>
    <svg iconPlaceholder lucide="X" tabler="X" hugeicons="X" phosphor="X" remixicon="X"><path /></svg>
  \`,
})
class A {}
@Directive({
  host: { iconPlaceholder: "", lucide: "X" },
})
class B {}
@Component({
  host: { iconPlaceholder: "", lucide: "X", tabler: "X", hugeicons: "X", phosphor: "X", remixicon: "X" },
  templateUrl: "./c.html",
})
class C {}
`
    expect(iconProblems(angular)).toEqual([
      {
        line: 3,
        message: expect.stringMatching(
          /^an <svg iconPlaceholder> names its icons at run time/
        ),
      },
      { line: 4, message: "an <svg iconPlaceholder> holds content" },
      {
        line: 9,
        message:
          "host: { iconPlaceholder } names no icon for tabler, hugeicons, phosphor, remixicon",
      },
      {
        line: 14,
        message:
          "a part drawn on its host (host: { iconPlaceholder }) has a template of its own: the icon is its template",
      },
    ])
    expect(iconProblems(angular, true).map(({ line }) => line)).toEqual([
      4, 9, 14,
    ])
  })

  it("reports where a file cannot be read, and nothing for a file without placeholders", () => {
    expect(iconProblems("const a = 1\n")).toEqual([])
    expect(iconProblems('a\n<IconPlaceholder lucide="A"')).toEqual([
      { line: 2, message: "an <IconPlaceholder> is not closed with />" },
    ])
    expect(iconProblems("a\n`<svg iconPlaceholder")).toEqual([
      { line: 2, message: "an <svg> is not closed with >" },
    ])
    expect(iconProblems("@Directive({ host: {")).toEqual([
      { line: 1, message: "an object is not closed with }" },
    ])
  })
})
