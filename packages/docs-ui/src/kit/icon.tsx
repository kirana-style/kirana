import { css, props as styleProps } from "@kirana-style/core"
import { HugeiconsIcon } from "@hugeicons/react"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { ctx } from "@workspace/ui/lib/kirana/context"

const styles = {
  root: css({
    // The size the nearest control hands down (the design system's `ctx.iconSize`), else 1rem.
    width: ctx.iconSize,
    height: ctx.iconSize,
    flexShrink: 0,
    // Decoration inside controls: the control owns the interaction.
    pointerEvents: "none",
  }),
  explicit: (value: string) => css({ width: value, height: value }),
}

export type IconProps = Omit<
  React.ComponentProps<typeof HugeiconsIcon>,
  "className" | "size" | "width" | "height"
> & {
  size?: string
  sx?: Sx
}

/** A Hugeicons icon, decorative, sized as its control says or by `size`. */
export function Icon({ size, sx, strokeWidth = 2, ...props }: IconProps) {
  return (
    <HugeiconsIcon
      aria-hidden
      strokeWidth={strokeWidth}
      {...props}
      {...styleProps(styles.root, size != null && styles.explicit(size), sx)}
    />
  )
}
