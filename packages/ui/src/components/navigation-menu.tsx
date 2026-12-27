import * as React from "react"

import { NavigationMenu as NavigationMenuPrimitive } from "@kirana-ui/react/navigation-menu"
import { props as styleProps } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { navigationMenu } from "./navigation-menu.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"

function NavigationMenu({
  align = "start",
  sx,
  popupSx,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Root>,
  "className"
> &
  Pick<
    React.ComponentProps<typeof NavigationMenuPrimitive.Positioner>,
    "align"
  > & {
    sx?: Sx | undefined
    popupSx?: Sx | undefined
  }) {
  return (
    <NavigationMenuPrimitive.Root
      data-slot="navigation-menu"
      {...props}
      {...styleProps(navigationMenu.root, sx)}
    >
      {children}
      <NavigationMenuPositioner align={align} popupSx={popupSx} />
    </NavigationMenuPrimitive.Root>
  )
}

function NavigationMenuList({
  sx,
  ...props
}: Omit<
  React.ComponentPropsWithRef<typeof NavigationMenuPrimitive.List>,
  "className"
> & { sx?: Sx | undefined }) {
  return (
    <NavigationMenuPrimitive.List
      data-slot="navigation-menu-list"
      {...props}
      {...styleProps(navigationMenu.list, sx)}
    />
  )
}

function NavigationMenuItem({
  sx,
  ...props
}: Omit<
  React.ComponentPropsWithRef<typeof NavigationMenuPrimitive.Item>,
  "className"
> & { sx?: Sx | undefined }) {
  return (
    <NavigationMenuPrimitive.Item
      data-slot="navigation-menu-item"
      {...props}
      {...styleProps(navigationMenu.item, sx)}
    />
  )
}

const navigationMenuTriggerStyle = navigationMenu.triggerLook

function NavigationMenuTrigger({
  sx,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Trigger>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <NavigationMenuPrimitive.Trigger
      data-slot="navigation-menu-trigger"
      {...props}
      {...styleProps(navigationMenu.trigger, sx)}
    >
      {children}{" "}
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={2}
        aria-hidden="true"
        {...styleProps(navigationMenu.triggerIcon)}
      />
    </NavigationMenuPrimitive.Trigger>
  )
}

function NavigationMenuContent({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Content>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <NavigationMenuPrimitive.Content
      data-slot="navigation-menu-content"
      {...props}
      {...styleProps(navigationMenu.content, sx)}
    />
  )
}

function NavigationMenuPositioner({
  sx,
  popupSx,
  side = "bottom",
  sideOffset = 8,
  align = "start",
  alignOffset = 0,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Positioner>,
  "className"
> & {
  sx?: Sx | undefined
  popupSx?: Sx | undefined
}) {
  return (
    <NavigationMenuPrimitive.Portal>
      <NavigationMenuPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        {...props}
        {...styleProps(navigationMenu.positioner, sx)}
      >
        <NavigationMenuPrimitive.Popup
          {...styleProps(navigationMenu.popup, popupSx)}
        >
          <NavigationMenuPrimitive.Viewport
            {...styleProps(navigationMenu.viewport)}
          />
        </NavigationMenuPrimitive.Popup>
      </NavigationMenuPrimitive.Positioner>
    </NavigationMenuPrimitive.Portal>
  )
}

function NavigationMenuLink({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Link>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <NavigationMenuPrimitive.Link
      data-slot="navigation-menu-link"
      {...props}
      {...styleProps(navigationMenu.link, sx)}
    />
  )
}

function NavigationMenuIndicator({
  sx,
  ...props
}: Omit<
  React.ComponentPropsWithRef<typeof NavigationMenuPrimitive.Icon>,
  "className"
> & { sx?: Sx | undefined }) {
  return (
    <NavigationMenuPrimitive.Icon
      data-slot="navigation-menu-indicator"
      {...props}
      {...styleProps(navigationMenu.indicator, sx)}
    >
      <div sx={navigationMenu.arrow} />
    </NavigationMenuPrimitive.Icon>
  )
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
  NavigationMenuPositioner,
}
