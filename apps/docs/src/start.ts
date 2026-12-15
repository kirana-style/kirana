/** What every request the Worker answers goes through (TanStack Start reads this file by its name). */
import { createMiddleware, createStart } from "@tanstack/react-start"

import { headersFor } from "@/lib/response-headers"

const headers = createMiddleware().server(async ({ next, request }) => {
  const result = await next()
  // A copy: the headers of a response from Cloudflare's cache, and of a redirect, cannot be changed.
  const response = new Response(result.response.body, result.response)
  for (const [name, value] of Object.entries(headersFor(request.url)))
    response.headers.set(name, value)
  return { ...result, response }
})

export const startInstance = createStart(() => ({
  requestMiddleware: [headers],
}))
