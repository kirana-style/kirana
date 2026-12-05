
import { alpha, surface, theme } from "./tokens"

// Overrides `primary`: `alpha.primary80` and `surface.glow` are declared again on the element.
export const card = "ktjJY7"
// Overrides `input` and a nested token: two steps reach `surface.control`.
export const field = "ktej8J"
// States a derived token itself: that value is kept, not declared again.
export const stated = "kteuE9"
export const both = "kto54F"
// One theme over two groups, stating a token and one built from it: the stated value is kept.
export const together = "ktWyHT"
// Overrides a token nothing reads: nothing more to declare.
export const ringOnly = "kt2ick"

const styles = {
  button: "k44_wism k44-KFHz_PFbp kk_S9Kd k4M_5VmB k50_dIQA k8c_WopI",
  // A token assigned as a key: the tokens that read it are declared again on the same element,
  // under the same conditions.
  keyed: "kmVGMd_eHyR kmVGMd-K7vS_jnlc",
  // On a pseudo-element and on descendants: declared again on the same box.
  pseudo: "k7S2ZA-aje_s0K3",
  descendants: "kmVGMd-7Hh_mjaJ",
  // A token no other token reads: nothing more to declare.
  ring: "kpylvt_F2Xx",
}

export function Card() {
  return (
    <section className="ktjJY7 ktej8J kteuE9 kto54F kt2ick ktWyHT">
      <button className="k44_wism k44-KFHz_PFbp kk_S9Kd k4M_5VmB k50_dIQA k8c_WopI kmVGMd_eHyR kmVGMd-K7vS_jnlc k7S2ZA-aje_s0K3 kmVGMd-7Hh_mjaJ kpylvt_F2Xx" />
    </section>
  )
}
