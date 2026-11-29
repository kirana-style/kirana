

const card = ({"name": "card", "anchor": "krZC3H"})

// Reported: the state is the parent's, which the port rarely means.
export const links = "k50-dcN-KFHz_D9ur"
export const icons = "k88-C9M-wPbZ_tIfm"

// Not reported: the target's own state, an attribute of the parent, a relation read.
export const own = "k50-R9Q_D9ur"
export const open = "k8L-C9M-slFi_u8ni"
export const read = "k50-dcN-beKy_D9ur"
export const self = "k50-KFHz_D9ur"
export const Card = () => <article className="krZC3H" />

// Not reported: the element's own state said with `&` (KF-149), alone, beside an attribute, and
// nested under one as kirana-ui's field writes it. Each compiles as the key without `&` does, so
// `parent` is `links` and `marked` is `mixed`.
export const parent = "k50-dcN-KFHz_D9ur"
export const marked = "k88-C9M-OrhI_tIfm"
export const field = "k9-ZBm-wyeD_eK8R"

// Reported: the info writes the whole key after `&`. An error: `&` with a space after it or before a
// misspelt state, and `&` outside a target, where there is only one element.
export const mixed = "k88-C9M-OrhI_tIfm"
export const spaced = ""
export const outside = ""
