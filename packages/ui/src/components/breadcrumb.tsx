"use client"

import * as React from "react"
import { mergeProps, useRender } from "@kirana-ui/react/use-render"
import type { PartComponentProps } from "@kirana-ui/react/runtime"
import { props as styleProps } from "@kirana-style/core"

import { useLabels } from "@workspace/ui/lib/kirana/labels-provider"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { breadcrumb } from "./breadcrumb.styles"
import { visuallyHidden } from "./visually-hidden.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon"
import MoreHorizontalCircle01Icon from "@hugeicons/core-free-icons/MoreHorizontalCircle01Icon"

type El<T extends "nav" | "ol" | "li" | "span"> = Omit<
  React.ComponentProps<T>,
  "className"
> & { sx?: Sx | undefined }

function Breadcrumb({
  sx,
  label,
  ...props
}: El<"nav"> & {
  label?: string | undefined
}) {
  const labels = useLabels("breadcrumb")
  return (
    <nav
      aria-label={label ?? labels.label}
      data-slot="breadcrumb"
      {...props}
      sx={sx}
    />
  )
}

function BreadcrumbList({ sx, ...props }: El<"ol">) {
  return (
    <ol data-slot="breadcrumb-list" {...props} sx={[breadcrumb.list, sx]} />
  )
}

function BreadcrumbItem({ sx, ...props }: El<"li">) {
  return (
    <li data-slot="breadcrumb-item" {...props} sx={[breadcrumb.item, sx]} />
  )
}

function BreadcrumbLink({
  sx,
  render,
  ...props
}: Omit<PartComponentProps<"a">, "className"> & { sx?: Sx | undefined }) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps(styleProps(breadcrumb.link, sx), props),
    render,
    state: { slot: "breadcrumb-link" },
  })
}

function BreadcrumbPage({ sx, ...props }: El<"span">) {
  return (
    <span
      data-slot="breadcrumb-page"
      role="link"
      aria-disabled="true"
      aria-current="page"
      {...props}
      sx={[breadcrumb.page, sx]}
    />
  )
}

function BreadcrumbSeparator({ children, sx, ...props }: El<"li">) {
  return (
    <li
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      {...props}
      sx={[breadcrumb.separator, sx]}
    >
      {children ?? <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} />}
    </li>
  )
}

function BreadcrumbEllipsis({
  sx,
  label,
  ...props
}: El<"span"> & {
  label?: string | undefined
}) {
  const labels = useLabels("breadcrumb")
  return (
    <span
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      aria-hidden="true"
      {...props}
      sx={[breadcrumb.ellipsis, sx]}
    >
      <HugeiconsIcon icon={MoreHorizontalCircle01Icon} strokeWidth={2} />
      <span sx={visuallyHidden}>{label ?? labels.more}</span>
    </span>
  )
}

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
}
