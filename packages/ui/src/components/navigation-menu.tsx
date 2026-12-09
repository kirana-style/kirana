import * as React from "react"

import { NavigationMenu as NavigationMenuPrimitive } from "@kirana-ui/react/navigation-menu"
import { props as styleProps } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { navigationMenu } from "./navigation-menu.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"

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
    sx?: Sx
    /** The popup's own style, merged over the menu's (design-system's UF-012). */
    popupSx?: Sx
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
> & { sx?: Sx }) {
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
> & { sx?: Sx }) {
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
  sx?: Sx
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
  sx?: Sx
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
  sx?: Sx
  popupSx?: Sx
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
          render={(drawn) => <HoverPopup {...drawn} />}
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

/**
 * The popup's element, its hover handlers listening on the DOM. Each content is portaled into the
 * viewport from its item, so React reports the pointer entering it to the item and never to the
 * popup: the close the trigger scheduled on leaving ran out under the pointer, and the menu could
 * not be clicked (design-system's PF-125). A DOM `pointerenter` fires for whatever is inside.
 */
function HoverPopup({
  ref,
  onPointerEnter,
  onPointerLeave,
  ...props
}: React.ComponentProps<"div">) {
  const handlers = React.useRef({ onPointerEnter, onPointerLeave })
  React.useLayoutEffect(() => {
    handlers.current = { onPointerEnter, onPointerLeave }
  })
  const listen = React.useCallback(
    (element: HTMLDivElement | null) => {
      give(ref, element)
      if (!element) return
      const enter = (event: PointerEvent) =>
        handlers.current.onPointerEnter?.(
          event as unknown as React.PointerEvent<HTMLDivElement>
        )
      const leave = (event: PointerEvent) =>
        handlers.current.onPointerLeave?.(
          event as unknown as React.PointerEvent<HTMLDivElement>
        )
      element.addEventListener("pointerenter", enter)
      element.addEventListener("pointerleave", leave)
      return () => {
        element.removeEventListener("pointerenter", enter)
        element.removeEventListener("pointerleave", leave)
        // A ref that returns a cleanup is not called with `null`: the part still needs it.
        give(ref, null)
      }
    },
    [ref]
  )
  return <div {...props} ref={listen} />
}

function give<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value)
  else if (ref) ref.current = value
}

function NavigationMenuLink({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof NavigationMenuPrimitive.Link>,
  "className"
> & {
  sx?: Sx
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
> & { sx?: Sx }) {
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
