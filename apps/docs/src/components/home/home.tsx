/**
 * The homepage, top to bottom: what Kirana is, the compiler's own output, the editor, what a coding
 * agent runs, three ways to start, the numbers, the frameworks, the components, where to go next,
 * the sponsors and the blueprint. Every chapter is its own module under `components/home/`; this
 * file is only the order.
 */
import { Suspense, lazy } from "react"
import type { ComponentType } from "react"

import { Hero } from "./hero"

/**
 * A chapter below the hero, loaded on its own: the browser leaves its code out of the first
 * download and hydrates it when its chunk arrives, or first when the reader reaches into it. The
 * server must still write it in place (streamed at the end, it needs a script to move it up), so it
 * renders every chapter loaded; the browser renders the lazy one in the same boundary and keeps the
 * server's markup until its chunk arrives.
 */
function later<K extends string>(
  load: () => Promise<Record<K, ComponentType>>,
  name: K
) {
  let loaded: ComponentType | undefined
  if (import.meta.env.SSR)
    void load().then((module) => {
      loaded = module[name]
    })
  const Chapter = lazy<ComponentType>(() =>
    load().then((module) => ({ default: module[name] }))
  )
  return function Later() {
    const Loaded = loaded
    return (
      <Suspense fallback={null}>{Loaded ? <Loaded /> : <Chapter />}</Suspense>
    )
  }
}

const Showcase = later(() => import("./showcase"), "Showcase")
const Editor = later(() => import("./editor"), "Editor")
const Agents = later(() => import("./agents"), "Agents")
const Flexible = later(() => import("./flexible"), "Flexible")
const Proof = later(() => import("./proof"), "Proof")
const Stack = later(() => import("./stack"), "Stack")
const Components = later(() => import("./components"), "Components")
const WhereNext = later(() => import("./where-next"), "WhereNext")
const Sponsors = later(() => import("./closing"), "Sponsors")
const Blueprint = later(() => import("./closing"), "Blueprint")

export function Home() {
  return (
    <>
      <Hero />
      <Showcase />
      <Editor />
      <Agents />
      <Flexible />
      <Proof />
      <Stack />
      <Components />
      <WhereNext />
      <Sponsors />
      <Blueprint />
    </>
  )
}
