"use client"

import * as React from "react"

import { props as styleProps } from "@kirana-style/core"
import { Toggle as TogglePrimitive } from "@kirana-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@kirana-ui/react/toggle-group"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { toggleGroup } from "./toggle-group.styles"
import { toggle, toggleScope } from "./toggle.styles"
import type { ToggleVariants } from "./toggle"

type GroupContext = ToggleVariants & {
  spacing?: number | undefined
  orientation?: "horizontal" | "vertical" | undefined
}

const ToggleGroupContext = React.createContext<GroupContext>({
  size: "default",
  variant: "default",
  spacing: 2,
  orientation: "horizontal",
})

function ToggleGroup<Value = unknown>({
  sx,
  variant,
  size,
  spacing = 2,
  orientation = "horizontal",
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof ToggleGroupPrimitive<Value>>,
  "className" | "style"
> &
  GroupContext & { sx?: Sx | undefined }) {
  const own = styleProps(toggleGroup.root, sx)
  return (
    <ToggleGroupPrimitive<Value>
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      data-orientation={orientation}
      orientation={orientation}
      {...props}
      className={own.className}
      style={{ "--gap": spacing, ...own.style } as React.CSSProperties}
    >
      <ToggleGroupContext.Provider
        value={{ variant, size, spacing, orientation }}
      >
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  sx,
  variant = "default",
  size = "default",
  ...props
}: Omit<React.ComponentProps<typeof TogglePrimitive>, "className"> &
  ToggleVariants & { sx?: Sx | undefined }) {
  const context = React.useContext(ToggleGroupContext)
  const chosen = {
    variant: context.variant || variant,
    size: context.size || size,
  }
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      data-variant={chosen.variant}
      data-size={chosen.size}
      data-spacing={context.spacing}
      {...props}
      {...styleProps(toggleScope.anchor, toggle(chosen), toggleGroup.item, sx)}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
