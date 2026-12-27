"use client"

import type * as React from "react"

import { Accordion as AccordionPrimitive } from "@kirana-ui/react/accordion"
import { props as styleProps } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { accordion } from "./accordion.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"
import ArrowUp01Icon from "@hugeicons/core-free-icons/ArrowUp01Icon"

function Accordion<Value = unknown>({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof AccordionPrimitive.Root<Value>>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <AccordionPrimitive.Root<Value>
      data-slot="accordion"
      {...props}
      {...styleProps(accordion.root, sx)}
    />
  )
}

function AccordionItem({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof AccordionPrimitive.Item>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      {...props}
      {...styleProps(accordion.item, sx)}
    />
  )
}

function AccordionTrigger({
  sx,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof AccordionPrimitive.Trigger>,
  "className"
> & {
  sx?: Sx | undefined
}) {
  return (
    <AccordionPrimitive.Header {...styleProps(accordion.header)}>
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        {...props}
        {...styleProps(accordion.trigger, sx)}
      >
        {children}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          data-slot="accordion-trigger-icon"
          {...styleProps(accordion.iconClosed)}
        />
        <HugeiconsIcon
          icon={ArrowUp01Icon}
          strokeWidth={2}
          data-slot="accordion-trigger-icon"
          {...styleProps(accordion.iconOpen)}
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  sx,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AccordionPrimitive.Panel>, "className"> & {
  sx?: Sx | undefined
}) {
  return (
    <AccordionPrimitive.Panel
      data-slot="accordion-content"
      {...props}
      {...styleProps(accordion.content, accordion.contentBase)}
    >
      <div sx={[accordion.contentInner, accordion.contentInnerBase, sx]}>
        {children}
      </div>
    </AccordionPrimitive.Panel>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
