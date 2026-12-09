/**
 * `<!-- ::install packages="@kirana-style/core" dev="@kirana-style/vite" -->`: the install command
 * for each package manager, as pills (their logos alone on a phone). `run`, `exec`, `create` and
 * `script` show how each one runs a package; the commands are in
 * `@workspace/docs-core/package-managers.ts`, which the markdown twin reads too. The chosen manager
 * is remembered, and every block and dialog (`PackageManagerTabs`, `usePackageManager`) follows it.
 */
import { useSyncExternalStore } from "react"
import { css } from "@kirana-style/core"

import {
  PACKAGE_MANAGERS,
  installLines,
} from "@workspace/docs-core/package-managers.ts"
import type { PackageManager as Manager } from "@workspace/docs-core/package-managers.ts"
import { Tabs } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "../kit/switch.tsx"
import { theme } from "../kit/theme"
import { breakpoint, spacing } from "../kit/tokens"
import { fontFamily } from "../kit/typography"
import type { Sx } from "@workspace/ui/lib/kirana/sx"

import { BrandIcon, PACKAGE_MANAGER_ICONS } from "../brand-icon.tsx"
import { CopyButton } from "./code-block.tsx"

const KEY = "docs-ui:package-manager"
const EVENT = "docs-ui:package-manager"

const styles = {
  root: css({
    marginBlockEnd: spacing[5],
  }),
  bar: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    marginBlockEnd: spacing[2],
  }),
  // Six managers outgrow a phone: below `sm` each pill is its logo alone (named for assistive
  // technology and on hover), and if even that does not fit, the row scrolls; the copy button
  // stays put.
  tabs: css({
    minWidth: 0,
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  pills: css({}),
  pill: css({
    paddingInlineStart: {
      "*": null,
      base: spacing[2],
      [breakpoint.sm]: spacing["2.5"],
    },
    paddingInlineEnd: {
      "*": null,
      base: spacing[2],
      [breakpoint.sm]: spacing["2.5"],
    },
  }),
  label: css({ display: { base: "none", [breakpoint.sm]: "inline" } }),
  copy: css({
    marginInlineStart: "auto",
    marginInlineEnd: spacing[2],
    flexShrink: 0,
  }),
  panel: css({
    overflowX: "auto",
    borderRadius: "0.875rem",
    backgroundColor: theme.muted,
    paddingInline: spacing[4],
    paddingBlock: spacing["3.5"],
    fontFamily: fontFamily.mono,
    fontSize: "0.8125rem",
    lineHeight: "1.6",
    whiteSpace: "pre",
  }),
}

function stored(): Manager {
  try {
    const value = localStorage.getItem(KEY)
    if (PACKAGE_MANAGERS.includes(value as Manager)) return value as Manager
  } catch {}
  return "npm"
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  return () => window.removeEventListener(EVENT, onChange)
}

/** The package manager the reader chose, npm until they do; every block and dialog follows it. */
export function usePackageManager(): Manager {
  // npm on the server; the saved choice after hydration.
  return useSyncExternalStore<Manager>(subscribe, stored, () => "npm")
}

function choose(next: Manager) {
  try {
    localStorage.setItem(KEY, next)
  } catch {}
  window.dispatchEvent(new Event(EVENT))
}

/**
 * The managers as pills, the chosen one remembered. `managers` narrows what is offered (a Vite+
 * project runs with `vp` alone); `value` is then the one shown as chosen. `scheme` is the ground
 * the pills stand on where it is not the page's (a dialog that is always dark).
 */
export function PackageManagerTabs({
  managers = PACKAGE_MANAGERS,
  value,
  scheme,
  sx,
}: {
  managers?: readonly Manager[]
  value: Manager
  scheme?: "light" | "dark"
  sx?: Sx
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => choose(next as Manager)}
      sx={[styles.tabs, sx]}
    >
      <SwitchList aria-label="Package manager" sx={styles.pills}>
        {managers.map((name) => (
          <SwitchTab
            key={name}
            value={name}
            aria-label={name}
            title={PACKAGE_MANAGER_ICONS[name].title}
            sx={styles.pill}
          >
            <BrandIcon
              icon={PACKAGE_MANAGER_ICONS[name]}
              size="0.875rem"
              scheme={scheme}
            />
            <span sx={styles.label}>{name}</span>
          </SwitchTab>
        ))}
      </SwitchList>
    </Tabs>
  )
}

export function InstallTabs({
  packages = "",
  dev = "",
  run = "",
  exec = "",
  create = "",
  script = "",
}: {
  packages?: string
  dev?: string
  run?: string
  exec?: string
  create?: string
  script?: string
}) {
  const manager = usePackageManager()

  const command = installLines(manager, {
    packages,
    dev,
    run,
    exec,
    create,
    script,
  }).join("\n")

  return (
    <div sx={styles.root} data-slot="install-tabs">
      <div sx={styles.bar}>
        <PackageManagerTabs value={manager} />
        <CopyButton source={command} sx={styles.copy} />
      </div>
      <div sx={styles.panel}>{command}</div>
    </div>
  )
}
