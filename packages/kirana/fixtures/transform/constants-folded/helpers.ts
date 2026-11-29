import { Dialog, Modal } from "./states"

/** `value` under every library's key for `state`: a single `return`, which the compiler applies. */
export function when<Value>(state: { base?: string; aria?: string }, value: Value) {
  return {
    ...(state.base ? { [state.base]: value } : {}),
    ...(state.aria ? { [state.aria]: value } : {}),
  }
}

export const overlay = {
  starting: { base: Dialog.Popup.startingStyle, aria: Modal.entering },
  ending: { base: Dialog.Popup.endingStyle, aria: Modal.exiting },
}

export const axes = { style: { nova: "[data-style=nova]", vega: "[data-style=vega]" } }

export const space = { 4: "1rem", 6: "1.5rem" }
