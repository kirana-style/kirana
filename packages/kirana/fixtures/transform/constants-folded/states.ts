// Each library's key for a state, as `@kirana-style/states` writes them: loading it only declares
// values, so an importer whose every read is folded need not load it.
export const Dialog = {
  Popup: { startingStyle: "[data-starting-style]", endingStyle: "[data-ending-style]" },
}
export const Modal = { entering: "[data-entering]", exiting: "[data-exiting]" }
