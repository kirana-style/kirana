"use client"

import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@kirana-ui/react/combobox"
import { props as styleProps } from "@kirana-style/core"

import { useLabels } from "@workspace/ui/lib/kirana/labels-provider"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { combobox } from "./combobox.styles"
import {
  menuCheckableRowPadding,
  menuIndicator,
  menuLabel,
  menuPositioner,
  menuRowBase,
  menuSeparator,
  menuSurface,
} from "./menu.styles"
import { popupMotion } from "./overlay.styles"
import { Button } from "./button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group"
import { HugeiconsIcon } from "@hugeicons/react"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon"
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon"

type RootProps = React.ComponentProps<typeof ComboboxPrimitive.Root<unknown>>
type ChangeDetails = Parameters<NonNullable<RootProps["onValueChange"]>>[1]
type Highlight<Value> = Pick<
  React.ComponentProps<typeof ComboboxPrimitive.Root<Value>>,
  "highlightedValue" | "defaultHighlightedValue" | "onHighlightedValueChange"
>

const Items = React.createContext<readonly unknown[]>([])
const GroupItems = React.createContext<readonly unknown[]>([])
const Chosen = React.createContext<{
  value: unknown
  labelOf: (item: unknown) => string
}>({ value: null, labelOf: String })

function labelOf(item: unknown): string {
  return typeof item === "object" && item !== null && "label" in item
    ? String((item as { label: unknown }).label)
    : String(item)
}

type ComboboxGroupItems<Value> = { value: unknown; items: readonly Value[] }

function flat(items: readonly unknown[]): unknown[] {
  return items.flatMap((item) =>
    typeof item === "object" &&
    item !== null &&
    Array.isArray((item as { items?: unknown }).items)
      ? flat((item as { items: unknown[] }).items)
      : [item]
  )
}

function Combobox<Value, Multiple extends boolean | undefined = false>({
  items,
  itemToStringValue,
  itemToStringLabel,
  multiple,
  value,
  defaultValue,
  onValueChange,
  onHighlightedValueChange,
  children,
  ...props
}: Omit<
  RootProps,
  | "items"
  | "value"
  | "defaultValue"
  | "onValueChange"
  | "multiple"
  | "values"
  | "defaultValues"
  | "onValuesChange"
  | "itemToStringValue"
  | "itemToStringLabel"
  | keyof Highlight<Value>
> &
  Highlight<Value> & {
    items?: readonly (Value | ComboboxGroupItems<Value>)[] | undefined
    multiple?: Multiple | undefined
    value?: (Multiple extends true ? Value[] : Value | null) | undefined
    defaultValue?: (Multiple extends true ? Value[] : Value | null) | undefined
    onValueChange?:
      | ((
          value: Multiple extends true ? Value[] : Value | null,
          details: ChangeDetails
        ) => void)
      | undefined
    itemToStringValue?: ((item: Value) => string) | undefined
    itemToStringLabel?: ((item: Value) => string) | undefined
  }) {
  const label = (itemToStringLabel ?? labelOf) as (item: unknown) => string
  const [own, setOwn] = React.useState<unknown>(
    defaultValue ?? (multiple ? [] : null)
  )
  const current = value === undefined ? own : value
  const change = (next: unknown, details: ChangeDetails) => {
    setOwn(next)
    ;(
      onValueChange as ((value: unknown, d: ChangeDetails) => void) | undefined
    )?.(next, details)
  }
  const chosen = React.useMemo(
    () => ({ value: current, labelOf: label }),
    [current, label]
  )
  return (
    <Items value={items ?? []}>
      <Chosen value={chosen}>
        <ComboboxPrimitive.Root<unknown, boolean>
          multiple={multiple}
          value={value}
          defaultValue={defaultValue}
          onValueChange={change}
          onHighlightedValueChange={
            onHighlightedValueChange as RootProps["onHighlightedValueChange"]
          }
          itemToStringValue={
            itemToStringValue as ((item: unknown) => string) | undefined
          }
          items={flat(items ?? []).map((item) => ({
            value: item,
            label: label(item),
          }))}
          {...props}
        >
          {children}
        </ComboboxPrimitive.Root>
      </Chosen>
    </Items>
  )
}

function withChipValues(node: React.ReactNode, values: readonly unknown[]) {
  let next = 0
  const walk = (child: React.ReactNode): React.ReactNode => {
    if (Array.isArray(child)) return child.map(walk)
    if (
      !React.isValidElement<{
        children?: React.ReactNode | undefined
        value?: unknown
      }>(child)
    )
      return child
    if (child.type === ComboboxChip && child.props.value === undefined)
      return React.cloneElement(child, { value: values[next++] })
    if (child.type === React.Fragment)
      return React.cloneElement(child, undefined, walk(child.props.children))
    return child
  }
  return walk(node)
}

function ComboboxValue({
  children,
  placeholder,
}: {
  children?: React.ReactNode | ((value: any) => React.ReactNode) | undefined
  placeholder?: React.ReactNode | undefined
}) {
  const chosen = React.use(Chosen)
  if (typeof children === "function")
    return withChipValues(
      children(chosen.value),
      Array.isArray(chosen.value) ? chosen.value : [chosen.value]
    )
  if (children !== undefined) return children
  return chosen.value === null || chosen.value === undefined
    ? placeholder
    : chosen.labelOf(chosen.value)
}

function ComboboxTrigger({
  sx,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Trigger>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      {...props}
      {...styleProps(combobox.triggerOwn, sx)}
    >
      {children}
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={2}
        {...styleProps(combobox.triggerIcon)}
      />
    </ComboboxPrimitive.Trigger>
  )
}

function ComboboxClear({
  sx,
  label,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.Clear>,
  "className" | "render"
> & {
  sx?: Sx | undefined
  label?: string | undefined
}) {
  const labels = useLabels("combobox")
  return (
    <ComboboxPrimitive.Clear
      data-slot="combobox-clear"
      aria-label={label ?? labels.clear}
      {...props}
      render={<InputGroupButton variant="ghost" size="icon-xs" sx={sx} />}
    >
      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
    </ComboboxPrimitive.Clear>
  )
}

function ComboboxInput({
  sx,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Input>, "className"> & {
  showTrigger?: boolean | undefined
  showClear?: boolean | undefined
  sx?: Sx | undefined
}) {
  return (
    <InputGroup sx={[combobox.input, sx]}>
      <ComboboxPrimitive.Input
        render={<InputGroupInput disabled={disabled} />}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <ComboboxPrimitive.Trigger
            data-slot="input-group-button"
            disabled={disabled}
            render={
              <InputGroupButton
                size="icon-xs"
                variant="ghost"
                sx={combobox.trigger}
              />
            }
          >
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              strokeWidth={2}
              {...styleProps(combobox.triggerIcon)}
            />
          </ComboboxPrimitive.Trigger>
        )}
        {showClear && <ComboboxClear disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  )
}

function ComboboxContent({
  sx,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Popup>, "className"> &
  Pick<
    React.ComponentProps<typeof ComboboxPrimitive.Positioner>,
    "align" | "alignOffset" | "side" | "sideOffset" | "anchor"
  > & { sx?: Sx | undefined }) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        {...styleProps(menuPositioner)}
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          data-chips={!!anchor}
          {...props}
          {...styleProps(popupMotion, menuSurface, combobox.content, sx)}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

function ComboboxList({
  sx,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.List>,
  "className" | "children"
> & {
  children?:
    | React.ReactNode
    | ((item: any, index: number) => React.ReactNode)
    | undefined
  sx?: Sx | undefined
}) {
  const items = React.use(Items)
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      {...props}
      {...styleProps(combobox.list, sx)}
    >
      {typeof children === "function"
        ? items.map((item, index) => children(item, index))
        : children}
    </ComboboxPrimitive.List>
  )
}

function ComboboxItem({
  sx,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Item>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      {...props}
      {...styleProps(menuRowBase, menuCheckableRowPadding, combobox.item, sx)}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={<span sx={[menuIndicator, combobox.indicator]} />}
      >
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
}

function ComboboxGroup({
  sx,
  items,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Group>, "className"> & {
  items?: readonly unknown[] | undefined
  sx?: Sx | undefined
}) {
  return (
    <GroupItems value={items ?? []}>
      <ComboboxPrimitive.Group
        data-slot="combobox-group"
        {...props}
        {...styleProps(sx)}
      />
    </GroupItems>
  )
}

function ComboboxLabel({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.GroupLabel>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      {...props}
      {...styleProps(menuLabel, combobox.label, sx)}
    />
  )
}

function ComboboxCollection({
  children,
}: {
  children: (item: any, index: number) => React.ReactNode
}) {
  const items = React.use(GroupItems)
  return <>{items.map((item, index) => children(item, index))}</>
}

function ComboboxEmpty({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Empty>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      {...props}
      {...styleProps(combobox.empty, sx)}
    />
  )
}

function ComboboxSeparator({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.Separator>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      {...props}
      {...styleProps(menuSeparator, sx)}
    />
  )
}

function ComboboxChips({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Chips>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Chips
      data-slot="combobox-chips"
      {...props}
      {...styleProps(combobox.chips, sx)}
    />
  )
}

function ComboboxChip({
  sx,
  children,
  showRemove = true,
  value,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.Chip>,
  "className" | "value"
> & {
  value?: unknown
  showRemove?: boolean | undefined
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      render={<div />}
      value={value}
      {...props}
      {...styleProps(combobox.chip, sx)}
    >
      {children}
      {showRemove && (
        <ComboboxPrimitive.ChipRemove
          render={
            <Button variant="ghost" size="icon-xs" sx={combobox.chipRemove} />
          }
          data-slot="combobox-chip-remove"
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
        </ComboboxPrimitive.ChipRemove>
      )}
    </ComboboxPrimitive.Chip>
  )
}

function ComboboxChipsInput({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.Input>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-chip-input"
      {...props}
      {...styleProps(combobox.chipInput, sx)}
    />
  )
}

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null)
}

export {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
}
