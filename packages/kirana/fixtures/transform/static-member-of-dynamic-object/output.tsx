import { kClassName as __k, recipe as __kirana_recipe } from "@kirana-style/core/internal";


import shared, { shared as named } from "./shared"
import * as module from "./shared"

const ROW = 1.8


// `code` is known only at runtime, so it is bridged; every other member is a class.
const styles = {
  text: "k50_D9ur",
  code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (String(Date.now())))),
  card: { title: "k6z_vXXk", width: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k76_7YFQ", "--k76", (String(Date.now())))) },
}
const list = ["k5_wwfA", /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k0_NlYA", "--k0", (String(Date.now()))))]
const plain = { text: "k50_LB88" }
const runtime = /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k4e_BjPW", "--k4e", (String(Date.now()))))
const palette = { red: "crimson", later: String(Date.now()) }

// A static object spread into one with a runtime member: what it brought is still known.
const extended = { ...plain, extra: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k76_7YFQ", "--k76", (String(Date.now())))) }
// An object that is not static as a whole, spread: a member known at runtime has no expression
// here to stand for it, so the new object is read at runtime.
const respread = { ...styles, more: "k50_49ob" }

const kit = {
  button: /* @__PURE__ */ __kirana_recipe(__k, {"s": null, "b": ["k5P_Kh8G"], "v": {"tone": {"loud": ["k6z_xnnw"]}}, "c": [], "d": {}}),
  code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7e_pSfp", "--k7e", (String(Date.now())))),
}

const { text, code } = styles


// Held to the test a static object is: a `let` never assigned again is read, one that is, or a
// function's result, is not.
let settled = { text: "k50_mjaJ", code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (String(Date.now())))) }
let reassigned = { text: "k50_u0lV", code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (String(Date.now())))) }
reassigned = { text: "k50_4FEr", code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (String(Date.now())))) }
const made = () => ({ text: "k50_QvDx", code: /* @__PURE__ */ __k.cx(/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (String(Date.now())))) })

export function Card({ tone }: { tone: string }) {
  return (
    <article>
      <span className="k50_D9ur">static member</span>
      <code {...__k.sx([(styles.code)])}>dynamic member</code>
      <h2 className="k6z_vXXk">nested</h2>
      <p {...__k.sx([(styles.card.width)])}>nested dynamic</p>
      <p className="k50_D9ur">computed key</p>
      <p className="k50_D9ur">string key</p>
      <p {...__k.sx([(styles[tone])])}>key known at runtime</p>
      <p className="k50_D9ur">optional chain</p>
      <p className="k50_D9ur">wrapped</p>
      <p className="k50_wB7n">a value read in a style</p>
      <ul className="k5_wwfA">array item</ul>
      <ul {...__k.sx([(list[1])])}>dynamic array item</ul>
      <b className="k50_LB88">spread of a static object</b>
      <b {...__k.sx([(extended.extra)])}>its runtime member</b>
      <b {...__k.sx([(respread.more)])}>spread of an object with a runtime member</b>
      <button className="k5P_Kh8G k6z_xnnw">recipe beside a dynamic style</button>
      <i className="k50_D9ur">destructured</i>
      <i {...__k.sx([(code)])}>destructured dynamic</i>
      <i className="k50_D9ur">read in a helper</i>
      <em {...__k.sx(["k50_D9ur", (styles.code)])}>static and dynamic members</em>
      <em {...__k.sx(["k50_LB88", (runtime)])}>static and dynamic bindings</em>
      <small className="k50_s0K3">imported</small>
      <small {...__k.sx([(named.code)])}>imported dynamic</small>
      <small className="k50_s0K3">default import</small>
      <small className="k50_s0K3">namespace import</small>
      <s className="k50_mjaJ">let</s>
      <s {...__k.sx([(reassigned.text)])}>reassigned let</s>
      <s {...__k.sx([(made().text)])}>a function's result</s>
    </article>
  )
}
