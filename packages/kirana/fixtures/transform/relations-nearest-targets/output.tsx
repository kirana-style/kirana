

// A container query is answered for the element a rule styles: under a `select` target the target,
// under a pseudo-element the pseudo-element, whose ancestors include the element carrying the style.
// There the read would find that element's own anchor, so it is refused (D-136).



const styles = {
  surface: "kr0nqa",
  icon: "k5U-C9M_W0yl k50-WMyw_4U33",
  // What it takes: a state that is not a selector, an option it does not know, and a relation
  // outside itself.
  wrong: "kJ-aMlc_FV0c kJ-6cpt_DeBs",
}

export const Page = () => (
  <div className="kr0nqa" data-tone="dark">
    <button className="k5U-C9M_W0yl k50-WMyw_4U33">
      <svg />
    </button>
    <div className="kr0nqa kJ-aMlc_FV0c kJ-6cpt_DeBs" />
  </div>
)
