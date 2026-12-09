// Each base's key for a state, as a design system writes them once for every base.
export type StateKeys = { base?: string; aria?: string }

export function when<Value>(state: StateKeys, value: Value) {
  return {
    ...(state.base ? { [state.base]: value } : {}),
    ...(state.aria ? { [state.aria]: value } : {}),
  }
}

export const overlay = {
  starting: { base: "[data-starting-style]", aria: "[data-entering]" },
  ending: { base: "[data-ending-style]", aria: "[data-exiting]" },
} as const satisfies Record<string, StateKeys>

export { orientation } from "./config"
