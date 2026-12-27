import * as React from "react"

import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { skeleton } from "./skeleton.styles"

function Skeleton({
  sx,
  ...props
}: Omit<React.ComponentProps<"div">, "className"> & { sx?: Sx | undefined }) {
  return <div data-slot="skeleton" {...props} sx={[skeleton, sx]} />
}

export { Skeleton }
