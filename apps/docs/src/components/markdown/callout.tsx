/**
 * The site's callout: the docs registry's, as a card of the page's white with a rim of colour all
 * round in its kind's colourway: note in azure, tip in lagoon, important in orchid, warning in
 * citrus, caution in garnet. Never a stripe down one side.
 */
import { css } from "@kirana-style/core"
import type { StyleHandle } from "@kirana-style/core"
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon"
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon"
import Idea01Icon from "@hugeicons/core-free-icons/Idea01Icon"
import InformationCircleIcon from "@hugeicons/core-free-icons/InformationCircleIcon"

import { field } from "@workspace/docs-ui/kit/bloom.ts"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontSize,
  fontWeight,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"
import { Callout } from "@workspace/ui/components/docs/callout"
import type { CalloutProps } from "@workspace/ui/components/docs/callout"

const KINDS: Record<
  string,
  { icon: typeof InformationCircleIcon; way: StyleHandle }
> = {
  note: { icon: InformationCircleIcon, way: field.azure },
  tip: { icon: Idea01Icon, way: field.lagoon },
  important: { icon: CheckmarkCircle02Icon, way: field.orchid },
  warning: { icon: Alert02Icon, way: field.citrus },
  caution: { icon: Alert02Icon, way: field.garnet },
}

const styles = {
  rim: css({
    padding: "3px",
    borderRadius: "1rem",
    marginBlockEnd: spacing[5],
  }),
  // The rim's radius less its width, so the two curves run together.
  callout: css({
    marginBlockEnd: 0,
    borderColor: "transparent",
    borderRadius: "0.8125rem",
    backgroundColor: theme.background,
    paddingInline: spacing[4],
    paddingBlock: spacing[3],
    "::after": { display: "none" },
  }),
  icon: css({ color: theme.foreground }),
  // The body's size, so it reads as the heading of what follows.
  title: css({
    fontSize: fontSize.base,
    lineHeight: lineHeight.base,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
  }),
  // The body is prose, read at full contrast.
  body: css({ color: theme.foreground }),
}

export function SiteCallout(props: CalloutProps) {
  const { icon, way } = KINDS[props.kind] ?? KINDS.note!
  return (
    <div sx={[field.base, way, styles.rim]}>
      <Callout
        {...props}
        icon={<Icon icon={icon} sx={styles.icon} />}
        sx={styles.callout}
        titleSx={styles.title}
        bodySx={styles.body}
      />
    </div>
  )
}
