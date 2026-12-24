import { kClassName as __k, recipe as __kirana_recipe } from "@kirana-style/core/internal";


// An option that is `undefined` or `null` is the group's default, written out as at runtime
// (`options[group] ?? default`), so a component's own optional prop may be either.
const button = /* @__PURE__ */ __kirana_recipe(__k, {"s": null, "b": ["k5P_23ai"], "v": {"size": {"sm": ["k6W_EOeu"], "lg": ["k6W_5QUl"]}, "tone": {"quiet": ["k50_jWjM"], "loud": ["k50_D9ur"]}}, "c": [], "d": {"size": "sm"}})

export const none = "k5P_23ai k6W_EOeu"
export const undefinedOption = "k5P_23ai k6W_EOeu"
export const nullOption = "k5P_23ai k6W_EOeu"
export const beside = "k5P_23ai k6W_EOeu k50_D9ur"
// A group with no default has no option then.
export const noDefault = "k5P_23ai k6W_EOeu"

export function Button({ size }: { size?: "sm" | "lg" | null }) {
  return <button {...__k.sx([(button({ size }))])} />
}
