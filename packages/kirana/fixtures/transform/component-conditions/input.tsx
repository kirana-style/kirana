import { css } from "@kirana-style/core"

import { Loose, Separator } from "./parts"

// A merge replaces an entry, not a property. Separator sets alignSelf only under a condition, so
// nothing here shows that it sets it at all, and its entry stays: the plain value written here
// applies only outside the condition. Reported where the caller writes `sx`.
export const One = () => <Separator sx={css({ alignSelf: "auto" })} />
// Two conditions are named and the rest counted; a custom property is named as it is written.
export const Many = () => <Separator sx={css({ borderColor: "green", "--gap": "4px" })} />
// In an array, merged in order.
export const Listed = () => <Separator sx={[css({ display: "block" }), css({ alignSelf: "center" })]} />

// Not reported: over a default of the component's own, the property written under a condition as
// well, cleared first, removed, given the value the component has there, a pseudo-element's, a
// value only known at runtime, and a component whose own styles are only known at runtime.
export const Default = () => <Separator sx={css({ width: "4px" })} />
export const Both = () => (
  <Separator sx={css({ alignSelf: { base: "auto", '[data-orientation="vertical"]': "auto" } })} />
)
export const Cleared = () => <Separator sx={css({ alignSelf: { "*": null, base: "auto" } })} />
export const Removed = () => <Separator sx={css({ alignSelf: null })} />
export const Same = () => <Separator sx={css({ alignSelf: "stretch" })} />
export const After = () => <Separator sx={css({ "::after": { color: "green" } })} />
export const Runtime = ({ side }: { side: string }) => <Separator sx={css({ alignSelf: side })} />
export const Unknown = ({ tone }: { tone: never }) => <Loose tone={tone} sx={css({ color: "green" })} />
export const Empty = () => <Separator sx />
