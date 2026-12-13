/**
 * No test reaches past this machine. A request to another host is refused at once and fails the
 * test that made it: looking a name up takes as long as the resolver likes, and under load that
 * is longer than a test may run. A test that needs an answer passes its own `fetch`, or serves a
 * registry from this machine.
 */
import { afterEach, expect } from "vite-plus/test"

const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"])
const real = globalThis.fetch
let reached: string[] = []

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (!/^https?:$/.test(url.protocol) || LOCAL.has(url.hostname))
    return real(input, init)
  reached.push(url.href)
  return Promise.reject(
    new TypeError(`fetch failed: a test does not reach ${url.host}`)
  )
}) as typeof fetch

afterEach(() => {
  const requests = reached
  reached = []
  expect(
    requests,
    "requests past this machine: give the test a fetch, or a registry served here"
  ).toEqual([])
})
