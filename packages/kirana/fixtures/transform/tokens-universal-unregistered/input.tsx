import { css, defineTokens, fallback } from "@kirana-style/core"

// Inherited, of the universal syntax and with no value, `size` is what an unregistered custom
// property already is: it gets no `@property`, and no `:root` declaration, so it starts unset.
// `depth` has a type and an initial value, and is registered.
export const fade = defineTokens("fade", {
  size: { syntax: "*" },
  depth: { value: "0px", syntax: "<length-percentage>", inherits: false },
})

export const region = css({
  paddingBlockStart: fallback(fade.size, "2.5rem"),
  maskImage: `linear-gradient(transparent 0, #000 ${fade.depth})`,
})
export const deep = css({ [fade.size]: "6rem" })
