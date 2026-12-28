/**
 * The docs' sections where there is no room for a row of tabs: the one a reader is in as a wide
 * row that opens the others as a menu of links. For the sheet a sidebar is in on a small screen.
 */
import type { ReactNode } from "react"
import type { LinkedTab } from "@kirana-docs/react/navigation"
import { useDocs } from "@kirana-docs/react/provider"
import { props as styleProps } from "@kirana-style/core"
import type { Sx } from "@kirana-style/core"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"

import { sectionSwitcher } from "./section-tabs.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"

export function SectionSwitcher({
  tabs,
  active,
  mark,
  onNavigate,
  label = "Sections",
  hint = "Switch section",
  sx,
}: {
  tabs: readonly LinkedTab[]
  /** The id of the tab a reader is in (`tabFor`). */
  active: string | undefined
  /** A tab's own mark before its name. */
  mark?: (tab: LinkedTab) => ReactNode
  /** Called when a section is chosen: the sheet the switcher is in closes. */
  onNavigate?: () => void
  /** What the row says when no tab is the reader's. */
  label?: string
  /** What the row does, under the section's name. */
  hint?: string
  sx?: Sx
}) {
  const { Link } = useDocs()
  const current = tabs.find((tab) => tab.id === active)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<button type="button" sx={[sectionSwitcher.current, sx]} />}
      >
        {current ? mark?.(current) : null}
        <span sx={sectionSwitcher.text}>
          {current?.label ?? label}
          <span sx={sectionSwitcher.hint}>{hint}</span>
        </span>
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          aria-hidden="true"
          {...styleProps(sectionSwitcher.chevron)}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sx={sectionSwitcher.menu}>
        {tabs
          .filter((tab) => tab.id !== active)
          .map((tab) => (
            <DropdownMenuItem
              key={tab.id}
              sx={sectionSwitcher.item}
              render={<Link href={tab.href} />}
              onClick={onNavigate}
            >
              {mark?.(tab)}
              {tab.label}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
