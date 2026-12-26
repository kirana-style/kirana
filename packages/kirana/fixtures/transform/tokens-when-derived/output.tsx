

import { face, font, halo, palette, ui } from "./tokens"

// Sets `sans`, which `heading` reads until the page asks for serif headings: `heading` is declared
// again on the theme's element, and again under the condition with the value it has there.
export const brand = "ktIdAM"
// Sets `serif`, which only the condition's value reads.
export const editorial = "ktbo2Y"
// Sets `primary`: `ring`, `glow` and `edge` read it under a condition, `soft` two steps away.
export const accent = "ktBEP2"
// States `ring` itself: that value is kept under every condition.
export const stated = "ktxx6U"

const styles = {
  title: "k6a_0nDf",
  field: "k8c_1YRU k4M_ygsT kk_GO0v k44_7V81",
  // A token assigned as a key: what reads it is declared again on the same box, per condition too.
  keyed: "kjysuL_eHyR kjysuL-KFHz_jnlc",
  pseudo: "kosYM3-aje_037Q",
}

export function Page() {
  return (
    <main className="ktIdAM ktbo2Y ktBEP2 ktxx6U">
      <h1 className="k6a_0nDf" />
      <input className="k8c_1YRU k4M_ygsT kk_GO0v k44_7V81 kjysuL_eHyR kjysuL-KFHz_jnlc kosYM3-aje_037Q" />
    </main>
  )
}
