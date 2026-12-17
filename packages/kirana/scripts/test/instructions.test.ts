import { describe, expect, it } from "vite-plus/test"

import { collected, grown, LIMIT, percent, table } from "../instructions.ts"

const count = (work: string, before: number, after: number) => ({
  work,
  before,
  after,
})

describe("instructions", () => {
  it("reads the count from callgrind's closing report", () => {
    expect(
      collected("==7== Events    : Ir\n==7== Collected : 195558393\n")
    ).toBe(195558393)
  })

  it("refuses a report that counted nothing", () => {
    expect(() => collected("valgrind: failed to start")).toThrow(
      /counted nothing/
    )
    // The counted function was not found by its name.
    expect(() => collected("==7== Collected : 0\n")).toThrow(/counted nothing/)
  })

  it("answers for growth past the limit, and never for less work", () => {
    const at = count("at the limit", 1000, 1000 * (1 + LIMIT))
    const past = count("past it", 1000, 1011)
    const less = count("less", 1000, 500)
    expect(grown([at, past, less])).toEqual([past])
  })

  it("writes a difference with its sign, and none for a rounded zero", () => {
    expect(percent(count("more", 1000, 1015))).toBe("+1.5 %")
    expect(percent(count("less", 1000, 980))).toBe("-2.0 %")
    expect(percent(count("a little less", 100000, 99999))).toBe("0.0 %")
    expect(percent(count("a little more", 100000, 100001))).toBe("0.0 %")
  })

  it("prints every work as a table, the grown ones in bold", () => {
    expect(
      table([
        count("themes", 5284075, 5284075),
        count("styles", 1715472, 1801245),
      ])
    ).toBe(
      [
        "| Work | Before | With this change | Difference |",
        "| --- | ---: | ---: | ---: |",
        "| themes | 5,284 k | 5,284 k | 0.0 % |",
        "| styles | 1,715 k | 1,801 k | **+5.0 %** |",
        "",
      ].join("\n")
    )
  })
})
