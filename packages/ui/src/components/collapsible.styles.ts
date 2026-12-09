import { relation } from "@kirana-style/core"

export const collapsibleScope = relation("collapsible")

export const OPEN = {
  base: collapsibleScope.within("[data-open]"),
}
