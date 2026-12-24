/**
 * The docs bar's theme control: one icon button, the sun or the moon the page is showing, that
 * opens Light, Dark and System (the site's is the footer's `ThemeToggle`); `D` steps the mode here
 * too.
 */
import { css } from "@kirana-style/core"
import ComputerIcon from "@hugeicons/core-free-icons/ComputerIcon"
import Moon02Icon from "@hugeicons/core-free-icons/Moon02Icon"
import Sun03Icon from "@hugeicons/core-free-icons/Sun03Icon"
import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { Icon } from "./kit/icon"
import type { IconProps } from "./kit/icon"
import { touchTarget } from "./kit/recipes"
import { useTheme } from "./kit/theme-provider"
import type { ThemeMode } from "./kit/theme-provider"
import { spacing } from "./kit/tokens"
import { schemeMarker } from "./scheme"
import { useThemeHotkey } from "./theme-toggle"

const prefersDark = "@media (prefers-color-scheme: dark)"
const dark = '[data-mode="dark"]'
const system = '[data-mode="system"]'

const styles = {
  // The trigger shows the scheme on screen: `schemeMarker` carries the mode, and `system`
  // follows the OS, as the brand logos do.
  sun: css({
    display: {
      base: "inline-flex",
      [schemeMarker.within(dark)]: "none",
      [schemeMarker.within(system)]: { [prefersDark]: "none" },
    },
  }),
  moon: css({
    display: {
      base: "none",
      [schemeMarker.within(dark)]: "inline-flex",
      [schemeMarker.within(system)]: { [prefersDark]: "inline-flex" },
    },
  }),
  menu: css({ width: "auto", minWidth: "12rem" }),
  item: css({ gap: spacing[2] }),
}

const SCHEMES: { value: ThemeMode; icon: IconProps["icon"]; label: string }[] =
  [
    { value: "light", icon: Sun03Icon, label: "Light" },
    { value: "dark", icon: Moon02Icon, label: "Dark" },
    { value: "system", icon: ComputerIcon, label: "System" },
  ]

export function ThemeMenu() {
  const { mode, setMode } = useTheme()
  useThemeHotkey()
  const label = "Theme (D)"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            title={label}
            sx={touchTarget}
          />
        }
      >
        <Icon icon={Sun03Icon} sx={styles.sun} />
        <Icon icon={Moon02Icon} sx={styles.moon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sx={styles.menu}>
        {/* A label must sit inside its group, or Base UI throws when the menu opens. */}
        <DropdownMenuRadioGroup
          value={mode}
          onValueChange={(value) => setMode(value as ThemeMode)}
        >
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          {SCHEMES.map((scheme) => (
            <DropdownMenuRadioItem
              key={scheme.value}
              value={scheme.value}
              sx={styles.item}
            >
              <Icon icon={scheme.icon} />
              {scheme.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
