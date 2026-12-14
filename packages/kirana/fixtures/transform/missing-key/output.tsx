import { kClassName as __k, recipe as __kirana_recipe } from "@kirana-style/core/internal";




const palette: Record<string, string> = { accent: "teal", muted: "gray" }



// A read written as the entry's own value that finds no key: the entry is skipped, and reported at
// the read, with the nearest key when one is near.
export const reported = "k4U_W0yl k5_GvB4"
export const imported = ""

// An object written in this module, used by three styles: reported once, at the read.

export const one = "k0_8bbU"
export const two = "k0_8bbU k5_pq3K"
export const three = /* @__PURE__ */ __kirana_recipe(__k, {"s": null, "b": ["k0_8bbU"], "v": {"size": {"sm": [""]}}, "c": [], "d": {}})

// A miss written as meant, a read behind a conditional or an optional chain, a lookup by a
// helper's parameter, a token group's miss, and a found key whose value is undefined: not reported.


export const quiet = ""
export const looked = ""
export const token = ""

// A style object of another module: its read is reported there, not here.
export const remote = "k0_zgUg"

// An object no style reads.
export const data = { color: palette.unread }
