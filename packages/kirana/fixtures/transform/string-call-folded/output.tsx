import { kClassName as __k } from "@kirana-style/core/internal";


const ROW = 1.8


// `String(x)` of a value known at build time is what `${x}` is: a class, no bridge.
const styles = {
  code: "k7i_8N0Z",
  template: "k7i_8N0Z",
  token: "k0_zgUg",
  empty: "k5o_Fwx3",
  ignored: "k88_ufrO",
}

// A constant that holds one goes with the reads folded away.

const loose = "k7i_rR2i"

// Inside a helper the compiler applies, on the helper's arguments.

const fromHelper = "k7i_aXik"

// A `String` of the module's own is the author's function.

const shadowed = "k76_4aEo"

export function Code({ width, rows }: { width: number; rows: number[] }) {
  return (
    <pre className="k7i_8N0Z">
      <span className="k7i_8N0Z" />
      <span className="k0_zgUg" />
      <span className="k5o_Fwx3" />
      <span className="k88_ufrO" />
      <span className="k7i_rR2i" />
      <span className="k7i_aXik" />
      <span className="k76_4aEo" />
      {/* Known only at runtime, spread, or an object: bridged, as before. */}
      <span {...__k.sx([/* @__PURE__ */ __k.b("k76_7YFQ", "--k76", (String(width)))])} />
      <span {...__k.sx([/* @__PURE__ */ __k.b("k4e_BjPW", "--k4e", (String(...rows)))])} />
      <span {...__k.sx([/* @__PURE__ */ __k.b("k7i_mirG", "--k7i", (new String(ROW)))])} />
    </pre>
  )
}
