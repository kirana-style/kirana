import { runtime as __kirana_runtime } from "@kirana-style/core/internal";
const __k = /* @__PURE__ */ __kirana_runtime("k", "className");




// Gone (KF-146): constants only the folded styles read, a constant read only by another that goes,
// and the imports read only there. A bundler would keep each, since a property read or a call
// might act.







export const popup = "k88_tIfm k88-uDOx_oD60 k88-NS0g_oD60 k88-8wwh_oD60 k88-w1ZK_oD60 k0_HV2H k0-NCc5_x79H kap_oD60 kap-uDOx_WcNy kap-NS0g_WcNy k50_W0yl k50-hZpy_mjaJ"

// Kept: read at runtime, exported, read nowhere, holding a compiled style, a `let`, or built by a
// call the compiler cannot apply (`now()`, `same()` of a value known only at runtime), though the
// style reads only a known part or none of it.
const GAP = "1rem"
export const EDGE = "1px"
const unread = { base: GAP }
const inner = "k5_wwfA"
let changing = "red"
declare const ambient: string
const MIXED = { known: "2px", later: now() }
const same = (value: unknown) => value
const LATER = same(globalThis.innerWidth)

export const box = /* @__PURE__ */ __k.cx("k5_wwfA kf_GvB4 kk_hzJB", /* @__PURE__ */ __k.b("k8f_jXCf", "--k8f", (MIXED.known)), "kaP_tIfm")

export function Box({ wide }: { wide: boolean }) {
  return <div className="kJ_iExv" data-gap={wide ? GAP : undefined} />
}

function now() {
  return Date.now()
}
