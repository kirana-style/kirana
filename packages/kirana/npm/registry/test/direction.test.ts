import { describe, expect, it } from "vite-plus/test"

import type { Placed } from "../src/add.ts"
import {
  giveDirection,
  listsDirection,
  mountOf,
  providerOf,
  takesOf,
  withDirection,
  withMountedDirection,
} from "../src/direction.ts"
import type { Provider } from "../src/direction.ts"
import type { Index, RegistryFile } from "../src/types.ts"

/** An item's file as `place` leaves it under `src`. */
const placed = (
  where: string,
  content: string,
  type: RegistryFile["type"] = "ui"
): Placed => ({
  item: "@acme/direction",
  file: { path: where, type, content, hash: "sha256-" },
  destination: `/app/src/components/ui/${where}`,
  relative: `src/components/ui/${where}`,
  content,
  state: "new",
  packages: [],
})

const ALIASES = { ui: "@/components/ui", lib: "@/lib" }

/** A library's own provider, passed on under its name. */
const KIRANA =
  '"use client"\n\nexport { DirectionProvider, useDirection } from "@kirana-ui/react/direction"\n'

const SPECIFIER = "@/components/ui/direction"

/** The script a page mounts a React app from, as Vite's template writes it. */
const MOUNT = `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`

/** A root document as TanStack Start's template writes it. */
const DOCUMENT = `import { Scripts } from "@tanstack/react-router"

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
`

describe("the registry's direction provider (KRN-DX-029)", () => {
  it("is listed for the project's framework and base, or for every one", () => {
    const index = (frameworks?: Record<string, string[]>): Index => ({
      items: [
        { name: "kit", type: "design-system", version: "1.0.0" },
        {
          name: "direction",
          type: "component",
          version: "1.0.0",
          ...(frameworks === undefined ? {} : { frameworks }),
        },
      ],
    })
    expect(listsDirection({ items: [] }, "react", "base")).toBe(false)
    // An item with no markup of its own is every framework's.
    expect(listsDirection(index(), undefined, undefined)).toBe(true)
    const listed = index({ react: ["base", "aria"], vue: ["reka"] })
    expect(listsDirection(listed, "react", "aria")).toBe(true)
    expect(listsDirection(listed, "react", "kirana")).toBe(false)
    expect(listsDirection(listed, "solid", "ark")).toBe(false)
    // Without a base, only where the framework has one to take.
    expect(listsDirection(listed, "vue", undefined)).toBe(true)
    expect(listsDirection(listed, "react", undefined)).toBe(false)
    expect(listsDirection(listed, undefined, undefined)).toBe(false)
  })

  it("is read for what it takes from its own module, never guessed", () => {
    // A library's own provider under its own name, where the library is known.
    expect(takesOf(KIRANA)).toBe("direction")
    expect(
      takesOf(
        'export {\n  DirectionProvider,\n  useDirection,\n} from "@base-ui/react/direction-provider"\n'
      )
    ).toBe("direction")
    expect(
      takesOf('export { DirectionProvider } from "@radix-ui/react-direction"\n')
    ).toBeUndefined()
    // A locale's provider under the registry's name.
    expect(
      takesOf(
        'export {\n  LocaleProvider as DirectionProvider,\n  useLocaleContext as useDirection,\n} from "@ark-ui/solid"\n'
      )
    ).toBe("locale")
    // Another name passed on as the provider says nothing, even from a library that is known.
    expect(
      takesOf(
        'export { Provider as DirectionProvider } from "@kirana-ui/react/direction"\n'
      )
    ).toBeUndefined()
    // From a file beside it, by what that file declares; one that cannot be read says nothing.
    const index =
      'export { useDirection } from "./context"\nexport { default as DirectionProvider } from "./DirectionProvider.svelte"\n'
    expect(
      takesOf(index, (specifier) =>
        specifier === "./DirectionProvider.svelte"
          ? "let { locale = 'en-US' }: { locale?: string | undefined } = $props()"
          : undefined
      )
    ).toBe("locale")
    expect(takesOf(index)).toBeUndefined()
    // Declared in the module: its optional prop, `direction` before `locale`.
    expect(
      takesOf(
        'function DirectionProvider(props: I18nProps & { direction?: "ltr" | "rtl"; locale?: string }) {}\nexport { DirectionProvider }\n'
      )
    ).toBe("direction")
    expect(
      takesOf(
        "function DirectionProvider(props: { locale?: string | undefined }) {}\nexport { DirectionProvider }\n"
      )
    ).toBe("locale")
    // A mention in a comment, or a signal that is no prop, is no evidence.
    expect(
      takesOf(
        '// direction?: "rtl"\n/* locale?: string */\nclass DirectionProvider {\n  readonly direction = input("ltr")\n}\nexport { DirectionProvider }\n'
      )
    ).toBeUndefined()
  })

  it("is found among the item's files, as a module of the project imports it", () => {
    expect(providerOf([placed("direction.tsx", KIRANA)], ALIASES)).toEqual({
      specifier: SPECIFIER,
      installed: "src/components/ui/direction.tsx",
      takes: "direction",
    })
    // A folder's index, which passes on the component of a file beside it, named with or
    // without its extension.
    for (const from of ["./DirectionProvider.vue", "./DirectionProvider"])
      expect(
        providerOf(
          [
            placed(
              "direction/DirectionProvider.vue",
              "<script setup>\nconst { locale } = defineProps<{ locale?: string }>()\n</script>\n"
            ),
            placed(
              "direction/index.ts",
              `export { default as DirectionProvider } from "${from}"\n`
            ),
          ],
          ALIASES
        )
      ).toEqual({
        specifier: SPECIFIER,
        installed: "src/components/ui/direction/index.ts",
        takes: "locale",
      })
    // Declared and exported in one statement, in a file of another type.
    expect(
      providerOf(
        [
          placed("notes.ts", "// export { DirectionProvider }\n"),
          placed(
            "rtl/provider.tsx",
            "export function DirectionProvider(props: { direction?: string }) {}\n",
            "lib"
          ),
        ],
        ALIASES
      )
    ).toMatchObject({ specifier: "@/lib/rtl/provider", takes: "direction" })
    // No script that exports it, or a type the project has no alias for.
    expect(
      providerOf([placed("direction.css", "export { DirectionProvider }")], {})
    ).toBeUndefined()
    expect(
      providerOf([placed("direction.tsx", KIRANA, "page")], ALIASES)
    ).toBeUndefined()
  })

  it("goes around what <body> holds, on lines of their own where the children are", () => {
    expect(withDirection(DOCUMENT, "rtl", SPECIFIER)).toEqual({
      edit: "wrapped",
      text: `import { Scripts } from "@tanstack/react-router"
import { DirectionProvider } from "@/components/ui/direction"

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DirectionProvider direction="rtl">
          {children}
          <Scripts />
        </DirectionProvider>
      </body>
    </html>
  )
}
`,
    })
    // On one line, as it was written; an attribute's own `>` does not end the tag.
    expect(
      withDirection(
        "export default ({ children }) => <html><body onClick={() => 1 > 0} className='a'>{props.children}</body></html>\n",
        "rtl",
        SPECIFIER
      )
    ).toEqual({
      edit: "wrapped",
      text: 'import { DirectionProvider } from "@/components/ui/direction"\n\nexport default ({ children }) => <html><body onClick={() => 1 > 0} className=\'a\'><DirectionProvider direction="rtl">{props.children}</DirectionProvider></body></html>\n',
    })
    // Children that start beside the tag stay where they are.
    expect(
      (
        withDirection(
          "<body>{children}\n  <Scripts />\n</body>",
          "rtl",
          SPECIFIER
        ) as { text: string }
      ).text
    ).toContain(
      '<body><DirectionProvider direction="rtl">{children}\n  <Scripts />\n</DirectionProvider></body>'
    )
    // A quote in a line of text ends with its line, and one in an attribute may hold an escape;
    // the least indented child says where the provider goes.
    expect(
      (
        withDirection(
          '<body title="a \\" b">\n      <p>don\'t</p>\n    {children}\n  </body>',
          "rtl",
          SPECIFIER
        ) as { text: string }
      ).text
    ).toContain(
      '<body title="a \\" b">\n    <DirectionProvider direction="rtl">\n        <p>don\'t</p>\n      {children}\n    </DirectionProvider>\n  </body>'
    )
    // Children no further in than the tag take a step of two spaces, with a blank line kept.
    expect(
      (
        withDirection(
          "<body>\n<Outlet />\n\n<Scripts />\n</body>",
          "rtl",
          SPECIFIER
        ) as { text: string }
      ).text
    ).toContain(
      '<body>\n<DirectionProvider direction="rtl">\n  <Outlet />\n\n  <Scripts />\n</DirectionProvider>\n</body>'
    )
  })

  it("is the one already in <body>, set where it says the other direction", () => {
    const around = (attributes: string) =>
      `import { DirectionProvider } from "x"\nexport default ({ children }) => <html><body><DirectionProvider${attributes}>{children}</DirectionProvider></body></html>\n`
    expect(withDirection(around(' direction="rtl"'), "rtl", SPECIFIER)).toBe(
      "there"
    )
    expect(withDirection(around(" direction='ltr'"), "rtl", SPECIFIER)).toEqual(
      { edit: "set", text: around(" direction='rtl'") }
    )
    expect(withDirection(around(' direction="rtl"'), "ltr", "")).toEqual({
      edit: "set",
      text: around(' direction="ltr"'),
    })
    // Taken another way, it is the project's own.
    for (const own of [" direction={dir}", ' locale="ar"', ""])
      expect(withDirection(around(own), "rtl", SPECIFIER)).toBe("there")
    // One that never ends is left to whoever is writing it.
    expect(
      withDirection(
        "<body><DirectionProvider direction='ltr' </body>",
        "rtl",
        SPECIFIER
      )
    ).toBe("there")
    // Left to right, nothing is added.
    expect(withDirection(DOCUMENT, "ltr", "")).toBe("there")
  })

  it("is not written where the edit cannot be known to be right", () => {
    for (const text of [
      // No <body>, one in a comment or a string only, one that closes itself or never ends.
      "export default () => <main>{children}</main>\n",
      "// <body>{children}</body>\n/* <body> */\nconst page = '<body>{children}</body>'\n",
      "export default () => <html><body /></html>\n",
      "export default () => <html><body className={",
      "export default () => <html><body>{children}</html>\n",
      // Two of them: a conditional's branches, or a second document.
      "export default ({ children }) => (on ? <body>{children}</body> : <body>{children}</body>)\n",
      "export default ({ children }) => (on ? <body>{children}</body> : <body />)\n",
      "export default ({ children }) => (on ? <body /> : <body>{children}</body>)\n",
      "export default ({ children }) => <html><body>{children}</body></body></html>\n",
      // One that does not hold the app.
      "export default () => <html><body><div id='root' /></body></html>\n",
      // A file that names the provider for something else.
      "import { DirectionProvider } from 'other'\nexport default ({ children }) => <html><body>{children}</body></html>\n",
      // A file that ends in a comment, or in the tag itself.
      "export default () => null // <body>",
      "export default () => null /* <body>",
      "export default () => <body",
    ])
      expect(withDirection(text, "rtl", SPECIFIER), text).toBeUndefined()
    // A quote in a line of text hides the rest of the line, a template's every line: by hand too.
    expect(
      withDirection("<body>{children} don't</body>", "rtl", SPECIFIER)
    ).toBeUndefined()
    expect(
      withDirection("const a = `\\`\n<body>`\n", "rtl", SPECIFIER)
    ).toBeUndefined()
  })

  it("goes around what a script renders with createRoot, inside <StrictMode> where that is all of it", () => {
    // As Vite's template writes it.
    expect(withMountedDirection(MOUNT, "rtl", SPECIFIER)).toEqual({
      edit: "wrapped",
      text: `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App.tsx"
import { DirectionProvider } from "@/components/ui/direction"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DirectionProvider direction="rtl">
      <App />
    </DirectionProvider>
  </StrictMode>,
)
`,
    })
    const mounted = (render: string) =>
      `import { createRoot } from "react-dom/client"\n\nconst root = createRoot(el)\n${render}\n`
    const text = (render: string) =>
      (
        withMountedDirection(mounted(render), "rtl", SPECIFIER) as {
          text: string
        }
      ).text
    // On one line, as it was written, with React's own name for the mode.
    expect(
      text("root.render(<React.StrictMode><App /></React.StrictMode>)")
    ).toContain(
      'root.render(<React.StrictMode><DirectionProvider direction="rtl"><App /></DirectionProvider></React.StrictMode>)'
    )
    expect(text("root.render(<App />)")).toContain(
      'root.render(<DirectionProvider direction="rtl"><App /></DirectionProvider>)'
    )
    // An element that opens its line, with no mode around it: the provider takes its place.
    expect(
      text("root.render(\n  <RouterProvider router={router} />,\n)")
    ).toContain(
      'root.render(\n  <DirectionProvider direction="rtl">\n    <RouterProvider router={router} />\n  </DirectionProvider>,\n)'
    )
    expect(
      text(
        "root.render(\n\t<BrowserRouter>\n\t\t<App title={f(')')} />\n\t</BrowserRouter>\n)"
      )
    ).toContain(
      "root.render(\n\t<DirectionProvider direction=\"rtl\">\n\t\t<BrowserRouter>\n\t\t\t<App title={f(')')} />\n\t\t</BrowserRouter>\n\t</DirectionProvider>\n)"
    )

    // Around the app already: left where it says this direction, set where it says the other,
    // inside the mode or around it; left to right, nothing is added.
    const around = (direction: string) =>
      mounted(
        `root.render(<StrictMode><DirectionProvider direction="${direction}"><App /></DirectionProvider></StrictMode>)`
      )
    expect(withMountedDirection(around("rtl"), "rtl", SPECIFIER)).toBe("there")
    expect(withMountedDirection(around("ltr"), "rtl", SPECIFIER)).toEqual({
      edit: "set",
      text: around("rtl"),
    })
    expect(
      withMountedDirection(
        mounted(
          'root.render(<DirectionProvider direction="rtl"><StrictMode><App /></StrictMode></DirectionProvider>)'
        ),
        "ltr",
        ""
      )
    ).toEqual({
      edit: "set",
      text: mounted(
        'root.render(<DirectionProvider direction="ltr"><StrictMode><App /></StrictMode></DirectionProvider>)'
      ),
    })
    expect(withMountedDirection(MOUNT, "ltr", "")).toBe("there")
  })

  it("is not written into a script where the edit cannot be known to be right", () => {
    const client = 'import { createRoot } from "react-dom/client"\n'
    for (const text of [
      // Another library's render, or one only a comment imports.
      'import { render } from "solid-js/web"\nrender(() => <App />, el)\n',
      '// import { createRoot } from "react-dom/client"\nroot.render(<App />)\n',
      // What a server rendered is hydrated: the server's render would have no provider.
      'import { createRoot, hydrateRoot } from "react-dom/client"\ncreateRoot(el).render(<App />)\n',
      // No render, one in a comment or a string only, or several.
      `${client}createRoot(el)\n`,
      `${client}// root.render(<App />)\nconst text = "root.render(<App />)"\n`,
      `${client}a.render(<App />)\nb.render(<Other />)\n`,
      // An argument that never closes, or is not one JSX element.
      `${client}root.render(<App />\n`,
      `${client}root.render(app)\n`,
      `${client}root.render(on ? <App /> : <Other />)\n`,
      `${client}root.render(<App />, done)\n`,
      `${client}root.render()\n`,
      // A mode that holds nothing.
      `${client}root.render(<StrictMode></StrictMode>)\n`,
      // A file that names the provider for something else.
      `${client}import { DirectionProvider } from "other"\nroot.render(<App />)\n`,
    ])
      expect(withMountedDirection(text, "rtl", SPECIFIER), text).toBeUndefined()
  })

  it("finds the script a static page mounts its app from", () => {
    const files: Record<string, string> = {
      "src/main.tsx": MOUNT,
      "web/src/main.jsx": "jsx",
      "src/main.ts": "ts",
    }
    const page = (scripts: string) =>
      `<!doctype html>\n<html lang="en">\n  <body>\n    <div id="root"></div>\n    ${scripts}\n  </body>\n</html>\n`
    const mount = (file: string, scripts: string) =>
      mountOf(file, page(scripts), (name) => files[name])
    // From the server's root or beside the page, in the page's folder, past a classic script.
    expect(
      mount("index.html", '<script type="module" src="/src/main.tsx"></script>')
    ).toEqual({ file: "src/main.tsx", text: MOUNT })
    expect(
      mount(
        "index.html",
        "<script src=/analytics.js></script>\n<SCRIPT src='./src/main.tsx' type=module></SCRIPT>"
      )
    ).toEqual({ file: "src/main.tsx", text: MOUNT })
    expect(
      mount(
        "web/index.html",
        '<script type="module" src="/src/main.jsx"></script>'
      )
    ).toEqual({ file: "web/src/main.jsx", text: "jsx" })
    // Past a comment that holds another, and one that opens a second time before it closes.
    expect(
      mount(
        "index.html",
        '<!-- <script type="module" src="/src/other.tsx"></script> <!-- -->\n<script type="module" src="/src/main.tsx"></script>'
      )
    ).toEqual({ file: "src/main.tsx", text: MOUNT })
    for (const [file, scripts] of [
      // A document that is a script, or a view of another kind.
      ["app/layout.tsx", '<script type="module" src="/src/main.tsx"></script>'],
      [
        "resources/views/app.blade.php",
        '<script type="module" src="/src/main.tsx"></script>',
      ],
      // No module script, one in a comment only, or several.
      ["index.html", '<script src="/src/main.tsx"></script>'],
      [
        "index.html",
        '<!-- <script type="module" src="/src/main.tsx"></script> -->',
      ],
      [
        "index.html",
        '<script type="module" src="/src/main.tsx"></script><script type="module" src="/src/other.tsx"></script>',
      ],
      // A comment the page never closes, and an element that only starts like a script.
      [
        "index.html",
        '<!-- <script type="module" src="/src/main.tsx"></script>',
      ],
      ["index.html", '<scripted type="module" src="/src/main.tsx"></scripted>'],
      // An inline one, a script of another kind, one from elsewhere, one the project lacks.
      ["index.html", '<script type="module">import "/src/main.tsx"</script>'],
      ["index.html", '<script type="module" src="/src/main.ts"></script>'],
      [
        "index.html",
        '<script type="module" src="https://cdn.example/main.tsx"></script>',
      ],
      [
        "index.html",
        '<script type="module" src="//cdn.example/main.tsx"></script>',
      ],
      ["index.html", '<script type="module" src="/src/gone.tsx"></script>'],
    ] as const)
      expect(mount(file, scripts), scripts).toBeUndefined()
    // A page that ends inside the tag.
    expect(
      mountOf(
        "index.html",
        '<div id="root"></div><script type="module" src="/src/main.tsx"',
        (name) => files[name]
      )
    ).toBeUndefined()
  })

  it("is put around the app by --rtl where a framework hydrates the document, and said by hand elsewhere", () => {
    const provider: Provider = {
      specifier: SPECIFIER,
      installed: "src/components/ui/direction.tsx",
      takes: "direction",
    }
    const document = { file: "src/routes/__root.tsx", text: DOCUMENT }
    const start = { "@tanstack/react-start": "^1.0.0", react: "^19.0.0" }
    const give = (
      over: {
        direction?: "rtl" | "ltr"
        document?: { file: string; text: string } | null
        listed?: Record<string, string>
        provider?: Provider | null
        rendered?: boolean
        mount?: { file: string; text: string }
      } = {}
    ) =>
      giveDirection(
        over.direction ?? "rtl",
        over.document === null ? undefined : (over.document ?? document),
        over.listed ?? start,
        over.provider === null ? undefined : (over.provider ?? provider),
        "Kirana Primitives",
        "the step as it was",
        over.rendered ?? false,
        over.mount
      )
    const wrapped = give()
    expect(wrapped.report).toBe(
      'src/routes/__root.tsx: <body>\'s children in <DirectionProvider direction="rtl">, from @/components/ui/direction'
    )
    expect(wrapped.file).toBe("src/routes/__root.tsx")
    expect(wrapped.text).toContain('<DirectionProvider direction="rtl">')
    expect(wrapped.manual).toBeUndefined()
    // Around the app already: nothing; saying left to right: set.
    const there = { ...document, text: wrapped.text! }
    expect(give({ document: there })).toEqual({})
    const ltr = give({ document: there, direction: "ltr" })
    expect(ltr).toEqual({
      file: "src/routes/__root.tsx",
      text: wrapped.text!.replace('direction="rtl"', 'direction="ltr"'),
      report:
        'src/routes/__root.tsx: <DirectionProvider direction="ltr">, which stays around the app',
    })
    expect(give({ document: { ...document, text: ltr.text! } })).toEqual({
      file: "src/routes/__root.tsx",
      text: wrapped.text,
      report: 'src/routes/__root.tsx: <DirectionProvider direction="rtl">',
    })
    // Left to right, nothing else is touched: no provider there, no document, another kind of one.
    expect(give({ direction: "ltr" })).toEqual({})
    expect(give({ direction: "ltr", document: null })).toEqual({})
    expect(
      give({
        direction: "ltr",
        document: { file: "index.html", text: "<html><body></body></html>" },
      })
    ).toEqual({})

    // By hand, naming the element and the installed file: a page a script fills, a document only
    // the server renders, a framework that does not hydrate it, a <body> it cannot be sure of.
    const manual =
      'dir="rtl" is on <html>: give Kirana Primitives the direction too, which it reads from a provider: wrap the app in <DirectionProvider direction="rtl">, with import { DirectionProvider } from "@/components/ui/direction" (installed at src/components/ui/direction.tsx)'
    for (const over of [
      { document: null },
      { document: { file: "index.html", text: "<html><body></body></html>" } },
      { document: { ...document, file: "src/entry-server.tsx" } },
      { document: { ...document, file: "app/entry.server.tsx" } },
      { listed: { react: "^19.0.0", gatsby: "^5.0.0" } },
      { document: { ...document, text: "<html><body /></html>" } },
    ])
      expect(give(over), JSON.stringify(over)).toEqual({ manual })
    // A provider that takes a locale, which is the project's to choose, or nothing it shows.
    expect(give({ provider: { ...provider, takes: "locale" } }).manual).toBe(
      manual.replace(
        '<DirectionProvider direction="rtl">',
        '<DirectionProvider locale="…">, with a right-to-left locale of yours (ar, he, fa)'
      )
    )
    expect(give({ provider: { ...provider, takes: undefined } }).manual).toBe(
      manual.replace(
        '<DirectionProvider direction="rtl">',
        "its DirectionProvider, given the direction as it takes it"
      )
    )
    // A static page: around what its script renders, where that script mounts a React app.
    const page = { file: "index.html", text: "<html><body></body></html>" }
    const vite = { react: "^19.0.0", "react-dom": "^19.0.0" }
    const mount = { file: "src/main.tsx", text: MOUNT }
    const mounted = give({ document: page, listed: vite, mount })
    expect(mounted.file).toBe("src/main.tsx")
    expect(mounted.report).toBe(
      'src/main.tsx: what it renders in <DirectionProvider direction="rtl">, from @/components/ui/direction'
    )
    expect(mounted.text).toContain(
      '<StrictMode>\n    <DirectionProvider direction="rtl">\n      <App />'
    )
    const again = { ...mount, text: mounted.text! }
    expect(give({ document: page, listed: vite, mount: again })).toEqual({})
    expect(
      give({ document: page, listed: vite, mount: again, direction: "ltr" })
    ).toEqual({
      file: "src/main.tsx",
      text: mounted.text!.replace('direction="rtl"', 'direction="ltr"'),
      report:
        'src/main.tsx: <DirectionProvider direction="ltr">, which stays around the app',
    })
    expect(
      give({ document: page, listed: vite, mount, direction: "ltr" })
    ).toEqual({})
    // A script it cannot be sure of, or a provider that takes a locale: by hand.
    expect(
      give({
        document: page,
        listed: vite,
        mount: { ...mount, text: "render(() => <App />, el)\n" },
      })
    ).toEqual({ manual })
    expect(
      give({
        document: page,
        listed: vite,
        mount,
        provider: { ...provider, takes: "locale" },
      }).manual
    ).toContain('<DirectionProvider locale="…">')
    // No provider to install: the step as it was. A project that renders one is told nothing.
    expect(give({ provider: null })).toEqual({ manual: "the step as it was" })
    expect(give({ provider: null, rendered: true })).toEqual({})
    expect(give({ document: null, rendered: true })).toEqual({})
  })
})
