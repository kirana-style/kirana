import { css } from "@kirana-style/core"

// A zero length spelt with a unit or without is one atom where the property reads a bare 0 as that
// length: one rule each, and the later argument replaces the earlier.
export const box = css({ padding: 0, width: 0, inset: "0rem" }, { padding: "0px", width: "0em", top: "0.0px" })
export const other = css({ padding: "0px", width: 0, flexBasis: "0px", gap: "0" })

// Anywhere a bare 0 means something else, or is not the whole value, the text stays as written.
export const kept = css({
  lineHeight: "0px",
  tabSize: "0px",
  strokeWidth: "0px",
  marginTop: "0%",
  transitionDuration: "0s",
  rotate: "0deg",
  gridAutoColumns: "0fr",
  maxWidth: "calc(0px + 100%)",
  minWidth: "var(--min, 0px)",
  translate: "0px 0px",
  "--offset": "0px",
})
export const grow = css({ lineHeight: 0, flex: 0, tabSize: 0 })
