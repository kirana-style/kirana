import { kClassName as __k, recipe as __kirana_recipe } from "@kirana-style/core/internal";


// A list in a list is the list written out: what comes later wins, wherever a condition stands.
const red = "k50_D9ur k0_GvB4"
const blue = "k50_LB88"
const hover = "k50-KFHz_49ob k5_8bbU"
const space = "k0_pq3K"
const button = /* @__PURE__ */ __kirana_recipe(__k, {"s": null, "b": ["k50_W0yl k0_xPh0"], "v": {"size": {"sm": ["k0_zgUg"], "lg": ["k0_MKOQ"]}, "tone": {"quiet": ["k50_jWjM"], "loud": ["k50_s0K3"]}}, "c": [], "d": {"size": "sm"}})

type Props = { on: boolean; size: "sm" | "lg"; sx?: Sx }

export const nested = ({ on, size, sx }: Props) => (
  <>
    <i className="k0_GvB4 k50_LB88 k50-KFHz_49ob k5_8bbU" />
    <i {...__k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k50-KFHz_49ob k5_8bbU"])} />
    <i {...__k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k0_pq3K", (on) ? "k50-KFHz_49ob k5_8bbU k0_pq3K" : "", (sx)])} />
    <i className="k0_MKOQ k50_LB88" />
    <i {...__k.sx([(button({ size })), (on) ? "k50_LB88" : "", "k50_D9ur k0_GvB4", (!on) ? "k50-KFHz_49ob k5_8bbU k0_pq3K" : ""])} />
    <i {.../* @__PURE__ */ __k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k50-KFHz_49ob k5_8bbU"])} />
  </>
)
export const flat = ({ on, size, sx }: Props) => (
  <>
    <i className="k0_GvB4 k50_LB88 k50-KFHz_49ob k5_8bbU" />
    <i {...__k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k50-KFHz_49ob k5_8bbU"])} />
    <i {...__k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k0_pq3K", (on) ? "k50-KFHz_49ob k5_8bbU" : "", (on) ? "k0_pq3K" : "", (sx)])} />
    <i className="k0_MKOQ k50_LB88" />
    <i {...__k.sx([(button({ size })), (on) ? "k50_LB88" : "", "k50_D9ur k0_GvB4", (!on) ? "k50-KFHz_49ob k5_8bbU" : "", (!on) ? "k0_pq3K" : ""])} />
    <i {.../* @__PURE__ */ __k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k50-KFHz_49ob k5_8bbU"])} />
  </>
)
// Nested calls in a function and a class, which run later than the module does.
export function inFunction({ on }: Props) {
  function inner() {
    return /* @__PURE__ */ __k.sx(["k0_GvB4 k50_LB88", (on) ? "k0_pq3K" : ""])
  }
  return <i {...inner()} />
}
export class InClass {
  static whole = ({"className": "k50_LB88 k0_pq3K"})
  of(on: boolean) {
    return /* @__PURE__ */ __k.sx(["k50_D9ur k0_GvB4", (on) ? "k50_LB88" : "", "k50-KFHz_49ob k5_8bbU"])
  }
}
