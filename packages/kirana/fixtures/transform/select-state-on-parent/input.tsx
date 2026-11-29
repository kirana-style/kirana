import { css, relation, select } from "@kirana-style/core"

const card = relation("card")

// Reported: the state is the parent's, which the port rarely means.
export const links = css({ [select.child("a")]: { color: { ":hover": "red" } } })
export const icons = css({ [select.descendant("svg")]: { opacity: { ":focus-visible:hover": 1 } } })

// Not reported: the target's own state, an attribute of the parent, a relation read.
export const own = css({ [select.child("a:hover")]: { color: "red" } })
export const open = css({ [select.descendant("svg")]: { rotate: { "[data-open]": "180deg" } } })
export const read = css({ [select.child("a")]: { color: { [card.within(":hover")]: "red" } } })
export const self = css({ color: { ":hover": "red" } })
export const Card = () => <article sx={card.anchor} />

// Not reported: the element's own state said with `&` (KF-149), alone, beside an attribute, and
// nested under one as kirana-ui's field writes it. Each compiles as the key without `&` does, so
// `parent` is `links` and `marked` is `mixed`.
export const parent = css({ [select.child("a")]: { color: { "&:hover": "red" } } })
export const marked = css({ [select.descendant("svg")]: { opacity: { "&[data-open]:hover": 1 } } })
export const field = css({
  [select.child('[role="checkbox"]')]: {
    marginTop: { '[data-orientation="horizontal"]': { '&:has(> [data-slot="field-content"])': "1px" } },
  },
})

// Reported: the info writes the whole key after `&`. An error: `&` with a space after it or before a
// misspelt state, and `&` outside a target, where there is only one element.
export const mixed = css({ [select.descendant("svg")]: { opacity: { "[data-open]:hover": 1 } } })
export const spaced = css({ [select.child("a")]: { color: { "& :hover": "red", "&:hovr": "blue" } } })
export const outside = css({ color: { "&:hover": "red" } })
