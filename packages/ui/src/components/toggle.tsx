"use client"

import type * as React from "react"

import { props as styleProps } from "@kirana-style/core"
import { Toggle as TogglePrimitive } from "@kirana-ui/react/toggle"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { toggle, toggleScope } from "./toggle.styles"

type ToggleVariants = NonNullable<Parameters<typeof toggle>[0]>

function Toggle({
  sx,
  variant = "default",
  size = "default",
  ...props
}: Omit<React.ComponentProps<typeof TogglePrimitive>, "className"> &
  ToggleVariants & { sx?: Sx | undefined }) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      {...props}
      {...styleProps(toggleScope.anchor, toggle({ variant, size }), sx)}
    />
  )
}

export { Toggle, toggle as toggleVariants }
export type { ToggleVariants }
