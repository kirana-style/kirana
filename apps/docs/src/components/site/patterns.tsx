/** The site's frame: a centred column, plain CSS in Kirana. */
import { css, props as styleProps } from "@kirana-style/core"

import type { Sx } from "@workspace/ui/lib/kirana/sx"

const styles = {
  rail: css({
    position: "relative",
    width: "100%",
    maxWidth: "76rem",
    marginInline: "auto",
  }),
}

/** The page's frame: a centred column. */
export function Rail({
  as: Tag = "div",
  sx,
  children,
  id,
}: {
  as?: "div" | "section" | "header" | "footer" | "main"
  sx?: Sx
  children?: React.ReactNode
  id?: string
}) {
  return (
    // A dynamic tag is not a host element the compiler can see, so the styles
    // are spread as props.
    <Tag id={id} {...styleProps(styles.rail, sx)}>
      {children}
    </Tag>
  )
}
