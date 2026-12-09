import { css } from "@kirana-style/core"
import type { Sx } from "@workspace/ui/lib/kirana/sx"

const styles = {
  root: css({
    position: "absolute",
    width: "1px",
    height: "1px",
    maxWidth: "1px",
    padding: 0,
    margin: "-1px",
    overflow: "hidden",
    // Clipped rather than `display: none`, so the text stays in the accessibility tree.
    clipPath: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  }),
}

export type VisuallyHiddenProps = Omit<
  React.ComponentProps<"span">,
  "className"
> & { sx?: Sx }

/** Text for assistive technology alone. */
export function VisuallyHidden({ sx, ...props }: VisuallyHiddenProps) {
  return <span {...props} sx={[styles.root, sx]} />
}

export const visuallyHidden = styles.root
