

// Surfaces nest: a dark one inside a light one inside a dark one. A reader takes the tone of the
// nearest surface above it, which `within` cannot say: under it, both tones match (D-136).




const styles = {
  surface: "kr7anx k0_HV2H",
  // Two states of the nearest surface never meet: no `ambiguous-precedence`, one tier.
  text: "k50_W0yl k50-FLz0_4U33 k50-GzoN_W0yl",
  // A state of its own under the read, and the read under a breakpoint.
  link: "k9E-zBKp_ k9H-zBKp_k0XC k9M-zBKp_JLlq k9L-zBKp_H6xW k9F-zBKp_UnUb k6z-ADrE_vXXk",
  // Both states at once match nothing: `unreachable-entry`.
  never: "",
  // With no state and no `outside`, the read is `within()`: one atom for both.
  any: "k5-ueiW_wwfA",
}

export const Page = () => (
  <section className="kr7anx k0_HV2H" data-tone="dark">
    <section className="kr7anx k0_HV2H" data-tone="light">
      <section className="kr7anx k0_HV2H" data-tone="dark">
        <p className="k50_W0yl k50-FLz0_4U33 k50-GzoN_W0yl k5-ueiW_wwfA">
          <a className="k9H-zBKp_k0XC k9M-zBKp_JLlq k9L-zBKp_H6xW k9F-zBKp_UnUb k6z-ADrE_vXXk">x</a>
        </p>
      </section>
    </section>
  </section>
)
