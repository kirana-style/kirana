"use client"

import * as React from "react"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { label } from "./label.styles"

function Label({
  sx,
  ...props
}: Omit<React.ComponentProps<"label">, "className"> & { sx?: Sx | undefined }) {
  return <label data-slot="label" {...props} sx={[label, sx]} />
}

export { Label }
