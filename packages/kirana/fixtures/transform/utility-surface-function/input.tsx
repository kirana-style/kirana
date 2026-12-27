import { css } from "@kirana-style/core"
import { fontSize, fontSizeOf } from "./scales"

// A bracketed value goes through the scale's function, to the atoms its call compiles to.
export function Bracketed() {
  return (
    <>
      <p sx="text-sm hover:text-[0.8rem]" />
      <p sx={css({ fontSize: { base: fontSize.sm, ":hover": fontSizeOf("0.8rem") } })} />
      <p sx="text-(length:--size) p-[--spacing(3)]" />
      <p sx={css({ fontSize: fontSizeOf("var(--size)") })} />
      <p sx="text-[red] leading-[1.2]" />
    </>
  )
}

export function Mistakes() {
  return <p sx="w-[3px] h-[4px] max-w-[5px]" />
}
