import { describe, expect, it, vi } from "vite-plus/test"

import {
  AT_ONCE,
  ATTEMPTS,
  ICON_DATA,
  LUCIDE_ANGULAR,
  dataUrl,
  fetchInlineIcons,
  fetchPackagedIcons,
  lucideAngularIcons,
  hugeiconAliases,
  kebab,
  parseHugeicon,
  parseSvg,
  remixSymbol,
} from "../src/inline-icons.ts"

const LUCIDE_X = `<!-- @license lucide-static -->
<svg
  class="lucide lucide-x"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  viewBox="0 0 24 24"
>
  <path d="M18 6 6 18" />
  <path d="m6 6 12 12" />
</svg>
`

const HUGE_CANCEL = `const Cancel01Icon = [
  ["path", { d: "M19 5L5 19", stroke: "currentColor", strokeLinecap: "round", strokeWidth: "1.5", key: "0" }]
];

export { Cancel01Icon as default };
`

const REMIX_SPRITE = `<svg><symbol viewBox="0 0 24 24" id="ri-close-line"><path d="M12 10"/></symbol><symbol id="ri-close-fill"><path d="M1 1"/></symbol></svg>`

const PHOSPHOR_X = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"><path d="M205 194Z"/></svg>`

/** A `fetch` answering from a table of URLs; anything else is a 404. */
function served(
  table: Record<string, string>,
  seen: string[] = []
): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    seen.push(url)
    const body = table[url]
    return body === undefined
      ? new Response("not found", { status: 404 })
      : new Response(body, { status: 200 })
  }) as typeof fetch
}

describe("KRN-DX-033 icons drawn inline from their library's data", () => {
  it("names files as the libraries do", () => {
    expect(kebab("RotateClockwise2")).toBe("rotate-clockwise-2")
    expect(kebab("ArrowDownSLine")).toBe("arrow-down-s-line")
    expect(kebab("Heading2")).toBe("heading-2")
    expect(kebab("UIElements")).toBe("ui-elements")
    expect(dataUrl("lucide", "Loader2Icon")).toBe(
      `https://cdn.jsdelivr.net/npm/${ICON_DATA.lucide}/icons/loader-2.svg`
    )
    expect(dataUrl("tabler", "IconChevronDown")).toMatch(
      /\/icons\/outline\/chevron-down\.svg$/
    )
    expect(dataUrl("tabler", "IconCircleCheckFilled")).toMatch(
      /\/icons\/filled\/circle-check\.svg$/
    )
    expect(dataUrl("hugeicons", "Cancel01Icon")).toMatch(
      /\/dist\/esm\/Cancel01Icon\.js$/
    )
    expect(dataUrl("phosphor", "CaretDownIcon")).toMatch(
      /\/assets\/regular\/caret-down\.svg$/
    )
    // A name Phosphor 2 renamed, kept by its packages.
    expect(dataUrl("phosphor", "ActivityIcon")).toMatch(
      /\/assets\/regular\/pulse\.svg$/
    )
  })

  it("reads an SVG's root attributes but its class, and its shapes on one line", () => {
    expect(parseSvg(LUCIDE_X)).toEqual({
      attributes: [
        ["xmlns", "http://www.w3.org/2000/svg"],
        ["width", "24"],
        ["viewBox", "0 0 24 24"],
      ],
      inner: '<path d="M18 6 6 18" /><path d="m6 6 12 12" />',
    })
    expect(() => parseSvg("<p>no</p>")).toThrow(
      "an icon's data is not an <svg>"
    )
  })

  it("draws a Hugeicons module as its packages do, with a stroke of 2", () => {
    expect(parseHugeicon(HUGE_CANCEL)).toEqual({
      attributes: [
        ["xmlns", "http://www.w3.org/2000/svg"],
        ["width", "24"],
        ["height", "24"],
        ["viewBox", "0 0 24 24"],
        ["fill", "none"],
      ],
      inner:
        '<path d="M19 5L5 19" stroke="currentColor" stroke-linecap="round" stroke-width="2" />',
    })
    expect(() => parseHugeicon("export {}")).toThrow(
      "an icon's data holds no shapes"
    )
  })

  it("finds a Remix Icon in the sprite, its view box or 24 by default", () => {
    expect(remixSymbol(REMIX_SPRITE, "RiCloseLine")?.inner).toBe(
      '<path d="M12 10"/>'
    )
    expect(remixSymbol(REMIX_SPRITE, "RiCloseFill")?.attributes).toContainEqual(
      ["viewBox", "0 0 24 24"]
    )
    expect(remixSymbol(REMIX_SPRITE, "RiMissing")).toBeUndefined()
  })

  it("reads Hugeicons' other names from its index", () => {
    const aliases = hugeiconAliases(
      "export { default as Search01FreeIcons, default as SearchIcon } from './Search01Icon.js';\n"
    )
    expect(aliases.get("SearchIcon")).toBe("Search01Icon")
    expect(aliases.get("Search01FreeIcons")).toBe("Search01Icon")
  })

  it("reads an icon's data in linear time, whatever it holds", () => {
    const timed = (run: () => unknown) => {
      const started = performance.now()
      run()
      expect(performance.now() - started).toBeLessThan(500)
    }
    timed(() => parseSvg(`<svg ${"a".repeat(200_000)}>`))
    timed(() => parseSvg(`<svg>${"\n ".repeat(100_000)}</svg>`))
    timed(() => {
      try {
        parseHugeicon(`["path", {${"a".repeat(200_000)}`.repeat(1))
      } catch {
        // No shapes: what matters is how long it took to say so.
      }
    })
    timed(() => {
      try {
        parseHugeicon('["path", {'.repeat(50_000))
      } catch {
        // As above.
      }
    })
    timed(() => hugeiconAliases("export { default as A".repeat(50_000)))
    timed(() =>
      remixSymbol(`<symbol ${'id="ri-x"'.repeat(50_000)}`, "RiCloseLine")
    )
    expect(
      remixSymbol('<symbol id="ri-close-line">', "RiCloseLine")
    ).toBeUndefined()
  })

  it("fetches each icon once, nothing when none is asked for", async () => {
    const seen: string[] = []
    expect(
      await fetchInlineIcons("lucide", [], { fetch: served({}, seen) })
    ).toEqual(new Map())
    expect(seen).toEqual([])
    const lucide = await fetchInlineIcons("lucide", ["XIcon"], {
      fetch: served({ [dataUrl("lucide", "XIcon")]: LUCIDE_X }),
    })
    expect(lucide.get("XIcon")?.inner).toContain("M18 6 6 18")
    // Phosphor's files leave the size to the page: its packages draw 1em.
    const phosphor = await fetchInlineIcons("phosphor", ["XIcon"], {
      fetch: served({ [dataUrl("phosphor", "XIcon")]: PHOSPHOR_X }),
    })
    expect(phosphor.get("XIcon")?.attributes.slice(0, 3)).toEqual([
      ["xmlns", "http://www.w3.org/2000/svg"],
      ["width", "1em"],
      ["height", "1em"],
    ])
  })

  it("reads Remix Icon from its sprite, once for every icon", async () => {
    const seen: string[] = []
    const sprite = `https://cdn.jsdelivr.net/npm/${ICON_DATA.remixicon}/fonts/remixicon.symbol.svg`
    const icons = await fetchInlineIcons(
      "remixicon",
      ["RiCloseLine", "RiCloseFill"],
      {
        fetch: served({ [sprite]: REMIX_SPRITE }, seen),
      }
    )
    expect([...icons.keys()]).toEqual(["RiCloseLine", "RiCloseFill"])
    expect(seen).toEqual([sprite])
    await expect(
      fetchInlineIcons("remixicon", ["RiMissing"], {
        fetch: served({ [sprite]: REMIX_SPRITE }),
      })
    ).rejects.toThrow(`Remix Icon ${ICON_DATA.remixicon} has no icon RiMissing`)
  })

  it("follows a Hugeicons name to its module through the index, read once", async () => {
    const index = `https://cdn.jsdelivr.net/npm/${ICON_DATA.hugeicons}/dist/esm/index.js`
    const seen: string[] = []
    const fetch = served(
      {
        [index]:
          "export { default as SearchIcon } from './Search01Icon.js';\nexport { default as HomeIcon } from './Home01Icon.js';\n",
        [dataUrl("hugeicons", "Search01Icon")]: HUGE_CANCEL,
        [dataUrl("hugeicons", "Home01Icon")]: HUGE_CANCEL,
        [dataUrl("hugeicons", "Cancel01Icon")]: HUGE_CANCEL,
      },
      seen
    )
    const icons = await fetchInlineIcons(
      "hugeicons",
      ["Cancel01Icon", "HomeIcon", "SearchIcon"],
      { fetch }
    )
    expect([...icons.keys()].sort()).toEqual([
      "Cancel01Icon",
      "HomeIcon",
      "SearchIcon",
    ])
    expect(seen.filter((url) => url === index)).toHaveLength(1)
    await expect(
      fetchInlineIcons("hugeicons", ["NoSuchIcon"], { fetch })
    ).rejects.toThrow(`Hugeicons ${ICON_DATA.hugeicons} has no icon NoSuchIcon`)
  })

  it("says what failed: a network error, an answer, a missing icon", async () => {
    await expect(
      fetchInlineIcons("lucide", ["XIcon"], {
        fetch: (async () => {
          throw new Error("offline")
        }) as typeof fetch,
        retryDelay: 0,
      })
    ).rejects.toThrow(
      `${dataUrl("lucide", "XIcon")}: could not be fetched: offline`
    )
    await expect(
      fetchInlineIcons("tabler", ["IconX"], {
        fetch: (async () => new Response("", { status: 500 })) as typeof fetch,
        retryDelay: 0,
      })
    ).rejects.toThrow(`${dataUrl("tabler", "IconX")}: answered 500`)
    await expect(
      fetchInlineIcons("lucide", ["XIcon"], { fetch: served({}) })
    ).rejects.toThrow(`${dataUrl("lucide", "XIcon")}: answered 404`)
  })

  it("uses the global fetch and its own timeout unless told otherwise", async () => {
    const stub = vi.fn(served({ [dataUrl("lucide", "XIcon")]: LUCIDE_X }))
    vi.stubGlobal("fetch", stub)
    try {
      expect((await fetchInlineIcons("lucide", ["XIcon"])).size).toBe(1)
      expect(stub).toHaveBeenCalledOnce()
      await fetchInlineIcons("lucide", ["XIcon"], { timeout: 5 })
      expect(stub).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

/** `@lucide/angular`'s declarations, as its package writes them (1.x). */
const LUCIDE_ANGULAR_TYPES = `export declare class LucideIconBase {}
export declare class LucideLoaderCircle extends LucideIconBase {
  static ɵcmp: i0.ɵɵComponentDeclaration<LucideLoaderCircle, "svg[lucideLoaderCircle], svg[lucideLoader2]", never, {}, {}, never, ["title", "*"], true, never>;
}
export declare const LucideLoader2: typeof LucideLoaderCircle;
export declare class LucideSearch extends LucideIconBase {
  static ɵcmp: i0.ɵɵComponentDeclaration<LucideSearch, "svg[lucideSearch]", never, {}, {}, never, ["title", "*"], true, never>;
}
export declare class LucideDynamicIcon extends LucideIconBase {
  static ɵcmp: i0.ɵɵComponentDeclaration<LucideDynamicIcon, "svg[lucideIcon]", never, {}, {}, never, ["title", "*"], true, never>;
}
`

describe("KF-148 the icons @lucide/angular draws", () => {
  it("reads each icon component its declarations export, by its selector, aliases too", () => {
    expect([...lucideAngularIcons(LUCIDE_ANGULAR_TYPES)].sort()).toEqual([
      "Loader2",
      "LoaderCircle",
      "Search",
    ])
  })

  it("checks a placeholder's names against them, read once, nothing read when none is asked for", async () => {
    const seen: string[] = []
    const url = `https://cdn.jsdelivr.net/npm/${LUCIDE_ANGULAR}/types/lucide-angular.d.ts`
    expect(await fetchPackagedIcons([], { fetch: served({}, seen) })).toEqual(
      new Set()
    )
    expect(seen).toEqual([])
    const has = await fetchPackagedIcons(
      ["Loader2Icon", "SearchIcon", "SparkleIcon"],
      { fetch: served({ [url]: LUCIDE_ANGULAR_TYPES }, seen) }
    )
    expect(has).toEqual(new Set(["Loader2Icon", "SearchIcon"]))
    expect(seen).toEqual([url])
    await expect(
      fetchPackagedIcons(["SearchIcon"], { fetch: served({}) })
    ).rejects.toThrow(`${url}: answered 404`)
  })
})

describe("KF-184 inlined icons read a few at a time, again after a failure, within a deadline", () => {
  const X = dataUrl("lucide", "XIcon")
  /** The message a promise rejects with; one that resolves fails the test. */
  const messageOf = (promise: Promise<unknown>) =>
    promise.then(
      () => expect.fail("resolved"),
      (error: Error) => error.message
    )

  it("makes a request again after a network error, a 429 or a 5xx, then answers", async () => {
    for (const failure of [
      () => Promise.reject(new Error("reset")),
      () => Promise.resolve(new Response("", { status: 429 })),
      () => Promise.resolve(new Response("", { status: 503 })),
    ]) {
      let calls = 0
      const fetch = (async () =>
        ++calls < ATTEMPTS
          ? failure()
          : new Response(LUCIDE_X, { status: 200 })) as typeof globalThis.fetch
      const icons = await fetchInlineIcons("lucide", ["XIcon"], {
        fetch,
        retryDelay: 0,
      })
      expect(icons.get("XIcon")!.inner).toContain("M18 6 6 18")
      expect(calls).toBe(ATTEMPTS)
    }
  })

  it("stops after its attempts, saying how many, and never asks again after a 404", async () => {
    const seen: string[] = []
    await expect(
      fetchInlineIcons("lucide", ["XIcon"], {
        fetch: (async (input: string | URL | Request) => {
          seen.push(String(input))
          return new Response("", { status: 502 })
        }) as typeof fetch,
        retryDelay: 0,
      })
    ).rejects.toThrow(`${X}: answered 502 (${ATTEMPTS} attempts)`)
    expect(seen).toHaveLength(ATTEMPTS)
    const missing: string[] = []
    // The message compared as text, not as a pattern built from the address.
    expect(
      await messageOf(
        fetchInlineIcons("lucide", ["XIcon"], {
          fetch: served({}, missing),
          retryDelay: 0,
        })
      )
    ).toBe(`${X}: answered 404`)
    expect(missing).toHaveLength(1)
  })

  it("waits longer before each new attempt, half a second at first", async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const fetch = (async () =>
        ++calls < ATTEMPTS
          ? new Response("", { status: 500 })
          : new Response(LUCIDE_X, { status: 200 })) as typeof globalThis.fetch
      const icons = fetchInlineIcons("lucide", ["XIcon"], { fetch })
      await vi.advanceTimersByTimeAsync(499)
      expect(calls).toBe(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(calls).toBe(2)
      // Doubled: a second more before the third.
      await vi.advanceTimersByTimeAsync(999)
      expect(calls).toBe(2)
      await vi.advanceTimersByTimeAsync(1)
      expect((await icons).size).toBe(1)
      expect(calls).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it("holds a body that stops arriving to the same deadline, naming the address", async () => {
    // A fetch that ignores its signal once the headers are in, as a body that never ends.
    const stalled = (async () =>
      new Response(
        new ReadableStream({
          start: (controller) =>
            controller.enqueue(new TextEncoder().encode("<svg")),
        }),
        { status: 200 }
      )) as typeof fetch
    const message = await messageOf(
      fetchInlineIcons("lucide", ["XIcon"], {
        fetch: stalled,
        timeout: 20,
        retryDelay: 0,
      })
    )
    expect(message.startsWith(`${X}: could not be fetched: `)).toBe(true)
    expect(message.endsWith(` (${ATTEMPTS} attempts)`)).toBe(true)
  })

  it(`runs at most ${AT_ONCE} requests at once, and reads every icon`, async () => {
    const names = Array.from(
      { length: AT_ONCE * 3 },
      (_, index) => `Icon${index}`
    )
    let running = 0
    let most = 0
    const fetch = (async () => {
      running++
      most = Math.max(most, running)
      await new Promise((resolve) => setTimeout(resolve, 2))
      running--
      return new Response(LUCIDE_X, { status: 200 })
    }) as typeof globalThis.fetch
    const icons = await fetchInlineIcons("tabler", names, { fetch })
    expect(icons.size).toBe(names.length)
    expect(most).toBe(AT_ONCE)
  })
})
