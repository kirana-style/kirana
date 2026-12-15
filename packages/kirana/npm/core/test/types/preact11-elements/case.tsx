// `@kirana-style/core/preact` types `sx` on Preact 11's elements, and on the attributes a component
// takes from `preact`.
import { css } from "@kirana-style/core"
import type { Sx } from "@kirana-style/core"
import { render } from "preact"
import type { HTMLAttributes } from "preact"

const root = css({ color: "red" })
function Box({ sx, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const own: Sx = sx
  return <div {...rest} sx={[root, own]} />
}
render(
  <Box sx={root} id="box">
    <a href="/" sx={[root, false]}>
      link
    </a>
    <svg sx={root}>
      <circle sx={root} />
    </svg>
  </Box>,
  document.body
)
// @ts-expect-error `sx` takes style handles
export const wrong = <p sx={1} />
