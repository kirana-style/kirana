/**
 * A callout, as `> [!NOTE] Title` writes it: a card of the page's white with a rim of colour all
 * round, in its kind's colourway: note in azure, tip in lagoon, important in orchid, warning in
 * citrus, caution in garnet. Never a stripe down one side.
 */
import { createContext } from "react"
import { css } from "@kirana-style/core"
import type { StyleHandle } from "@kirana-style/core"
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon"
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon"
import Idea01Icon from "@hugeicons/core-free-icons/Idea01Icon"
import InformationCircleIcon from "@hugeicons/core-free-icons/InformationCircleIcon"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Icon } from "../kit/icon"
import { field } from "../kit/bloom.ts"
import { theme } from "../kit/theme"
import { spacing } from "../kit/tokens"
import { fontSize, fontWeight, lineHeight } from "../kit/typography"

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
  // A note on the page: a card of the page's white with a rim of colour, the colourway its kind.
  rim: css({
    padding: "3px",
    borderRadius: "1rem",
    marginBlockEnd: spacing[5],
  }),
  callout: css({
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

/** Whether a paragraph is inside a callout, which spaces it tighter (`markdown/index.tsx`). */
export const InCallout = createContext(false)

/** A `md-callout` node. */
export function Callout({
  kind,
  title,
  children,
}: {
  kind: string
  title?: React.ReactNode
  children?: React.ReactNode
}) {
  const { icon, way } = KINDS[kind] ?? KINDS.note!

  return (
    <div sx={[field.base, way, styles.rim]}>
      {/* A note on the page, not an announcement: `role="note"`, where the alert's own is "alert". */}
      <Alert role="note" sx={styles.callout}>
        <Icon icon={icon} sx={styles.icon} />
        {title ? <AlertTitle sx={styles.title}>{title}</AlertTitle> : null}
        <AlertDescription sx={styles.body}>
          <InCallout value>{children}</InCallout>
        </AlertDescription>
      </Alert>
    </div>
  )
}
