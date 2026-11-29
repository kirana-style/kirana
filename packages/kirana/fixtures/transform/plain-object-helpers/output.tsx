import { runtime as __kirana_runtime } from "@kirana-style/core/internal";
const __k = /* @__PURE__ */ __kirana_runtime("k", "className");



// Each is a helper whose every `return` is an object literal, so a call of it is never a handle,
// and the compiler cannot fold this call: it is reported where it stopped (KF-085).
const split = (names: string) => ({ animationName: names.split(",").map((name) => name.trim()).join(", ") })
export const methodCall = "k50_D9ur"


export const statements = ""

function branches(on: boolean) {
  function ignored() {
    return "a nested function's return is its own"
  }
  if (on) return { color: "red" } as const
  return { color: ignored() } satisfies object
}
export const declared = ""

const sized = (width: number) => ({ width })
export function Runtime({ w }: { w: number }) {
  return <div  />
}


export const pattern = ""


export const restParameter = ""


export const unfoldedDefault = ""


export const failingDefault = ""


export const unfoldedValue = ""


export const unfoldedKey = ""


export const failingSpread = ""


export const extraArgument = ""

const bound = split("c")
export const throughBinding = ""
export const imported = ""
export const InSx = () => <div  />

// Still fine: a helper that folds, one that may return a handle, a call of a runtime value, and a
// call read in a value.

export const folded = "k7E_g2Fu"
const on = "k50_D9ur"
const off = "k50_LB88"
function pick(active: boolean) {
  if (active) return on
  return off
}
export function Picked({ active }: { active: boolean }) {
  return <div {...__k.sx([(pick(active))], [], [])} />
}
const styleFor = (globalThis as unknown as { styleFor: () => string }).styleFor
export const fromRuntime = /* @__PURE__ */ __k.cx((styleFor()))
export function Valued({ w }: { w: number }) {
  return <div {...__k.sx([/* @__PURE__ */ __k.b("kaG_5ath", "--kaG", (sized(w).width))], [], [])} />
}
