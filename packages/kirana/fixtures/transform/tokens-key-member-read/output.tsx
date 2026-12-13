
import { accents, brand, targets } from "./shared"

const ctx = ({"highlight": "var(--kvG0Wt,)"})


// A token's key is read back by the same token, as a spread of the object reads it: the value is
// written, not dropped as `undefined`.
export const one = "k50_49ob k5_GvB4"
export const two = "kqHONc_49ob"
export const three = "k50_s0K3"
export const four = "kqHONc_49ob"

// Every kind of token key: a nested path of a variable group, from another module, through `in`,
// and inside a function the compiler folds.

export const nested = "k44_4U33 k50_W0yl k88_tIfm"

// A condition or a `select` target reads back the entry written under it.
const wide = "@media (width >= 40rem)"


export const conditions = "k0-yJgH_xmAD kJ-yJgH_v6Bq k5U-C9M_D9ur"

// A key the object lacks reads `undefined`, as before: nothing is written for it.
export const missing = "k5_8bbU"
