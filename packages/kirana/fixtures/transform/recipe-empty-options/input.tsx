import { recipe } from "@kirana-style/core"

// An option that is `undefined` or `null` is the group's default, written out as at runtime
// (`options[group] ?? default`), so a component's own optional prop may be either.
const button = recipe({
  base: { display: "flex" },
  variants: {
    size: { sm: { height: "1rem" }, lg: { height: "2rem" } },
    tone: { quiet: { color: "gray" }, loud: { color: "red" } },
  },
  defaultVariants: { size: "sm" },
})

export const none = button()
export const undefinedOption = button({ size: undefined })
export const nullOption = button({ size: null })
export const beside = button({ size: null, tone: "loud" })
// A group with no default has no option then.
export const noDefault = button({ tone: null })

export function Button({ size }: { size?: "sm" | "lg" | null }) {
  return <button sx={button({ size })} />
}
