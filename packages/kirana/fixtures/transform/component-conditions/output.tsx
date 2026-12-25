import { kClassName as __k } from "@kirana-style/core/internal";


import { Loose, Separator } from "./parts"

// A merge replaces an entry, not a property. Separator sets alignSelf only under a condition, so
// nothing here shows that it sets it at all, and its entry stays: the plain value written here
// applies only outside the condition. Reported where the caller writes `sx`.
export const One = () => <Separator sx={"k1e_XDRR"} />
// Two conditions are named and the rest counted; a custom property is named as it is written.
export const Many = () => <Separator sx={"kk_XlNB k9Q1sX_vqnf"} />
// In an array, merged in order.
export const Listed = () => <Separator sx={["k5P_u3uh", "k1e_TxrM"]} />

// Not reported: over a default of the component's own, the property written under a condition as
// well, cleared first, removed, given the value the component has there, a pseudo-element's, a
// value only known at runtime, and a component whose own styles are only known at runtime.
export const Default = () => <Separator sx={"kaJ_vqnf"} />
export const Both = () => (
  <Separator sx={"k1e_XDRR k1e-z5Vz_XDRR"} />
)
export const Cleared = () => <Separator sx={"k1d/1f*_ k1e*_ k1e_XDRR"} />
export const Removed = () => <Separator sx={"k1d/1f*_ k1e*_"} />
export const Same = () => <Separator sx={"k1e_mCSQ"} />
export const After = () => <Separator sx={"k50-aje_49ob"} />
export const Runtime = ({ side }: { side: string }) => <Separator sx={/* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k1e_Qjt1", "--k1e", (side)))} />
export const Unknown = ({ tone }: { tone: never }) => <Loose tone={tone} sx={"k50_49ob"} />
export const Empty = () => <Separator sx />
