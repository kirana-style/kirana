import { relation } from "@kirana-style/core"

export const fieldScope = relation("field", { optional: true })

export const fieldLabelScope = relation("field-label", { optional: true })

export const controlPeer = relation("control-peer", { optional: true })

export const CHILD_OF_VERTICAL = fieldScope.parent(
  '[data-orientation="vertical"]'
)

export const CHILD_OF_RESPONSIVE = fieldScope.parent(
  '[data-orientation="responsive"]'
)

export const fillInField = {
  base: "fit-content",
  [fieldScope.parent('[data-orientation="vertical"]')]: "100%",
  [fieldScope.parent('[data-orientation="responsive"]')]: {
    base: "100%",
    "@container field-group (min-width: 28rem)": "auto",
  },
}

export const fullInField = {
  base: "100%",
  [fieldScope.parent('[data-orientation="responsive"]')]: {
    "@container field-group (min-width: 28rem)": "auto",
  },
}
