import { describe, expect, it } from "vite-plus/test"

import { transientNpmError, transientStatus } from "../registry-retry.ts"

describe("transientNpmError", () => {
  // The output 0.3.1's release stopped on.
  it("retries a registry that is unavailable", () => {
    expect(
      transientNpmError(
        "npm error code E503\nnpm error 503 Service Unavailable - PUT https://registry.npmjs.org/@kirana-style%2fcore - Service Unavailable\n"
      )
    ).toBe(true)
  })

  it("retries rate limits, timeouts and dropped connections", () => {
    for (const code of [
      "E429",
      "E408",
      "E500",
      "E502",
      "ECONNRESET",
      "ETIMEDOUT",
      "EAI_AGAIN",
    ])
      expect(transientNpmError(`npm error code ${code}\n`)).toBe(true)
    expect(transientNpmError("npm ERR! code E504\n")).toBe(true)
  })

  // The output 0.4.7's release stopped on, after the tarball's own notices.
  it("retries a signing service that is unavailable", () => {
    expect(
      transientNpmError(
        "npm notice Publishing to https://registry.npmjs.org/ with tag latest and public access\n" +
          "npm error code TLOG_CREATE_ENTRY_ERROR\n" +
          "npm error error creating tlog entry - (502) Bad Gateway\n" +
          "npm error cause (502) Bad Gateway\n"
      )
    ).toBe(true)
    for (const code of [
      "CA_CREATE_SIGNING_CERTIFICATE_ERROR",
      "TLOG_FETCH_ENTRY_ERROR",
      "TSA_CREATE_TIMESTAMP_ERROR",
    ])
      expect(
        transientNpmError(
          `npm error code ${code}\nnpm error it failed - (503) Service Unavailable\n`
        )
      ).toBe(true)
  })

  it("retries a signing service that could not be reached", () => {
    expect(
      transientNpmError(
        "npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry\n"
      )
    ).toBe(true)
  })

  it("stops on a signing request the service refuses, and on the workflow's own token", () => {
    expect(
      transientNpmError(
        "npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (400) Bad Request\n"
      )
    ).toBe(false)
    for (const code of [
      "IDENTITY_TOKEN_READ_ERROR",
      "IDENTITY_TOKEN_PARSE_ERROR",
    ])
      expect(transientNpmError(`npm error code ${code}\n`)).toBe(false)
  })

  it("stops on what another attempt would meet again", () => {
    // E401 is a trusted publisher npm refuses; E403 a version that is already published.
    for (const code of ["E401", "E403", "E404", "E422", "EOTP", "ENEEDAUTH"])
      expect(transientNpmError(`npm error code ${code}\n`)).toBe(false)
    expect(transientNpmError("something else went wrong\n")).toBe(false)
  })
})

describe("transientStatus", () => {
  it("separates a failing registry from a refused request", () => {
    expect([503, 500, 429, 408].map(transientStatus)).toEqual([
      true,
      true,
      true,
      true,
    ])
    expect([200, 401, 403, 404].map(transientStatus)).toEqual([
      false,
      false,
      false,
      false,
    ])
  })
})
