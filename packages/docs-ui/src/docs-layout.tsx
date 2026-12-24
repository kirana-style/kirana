/**
 * The docs frame: a top bar (logo, Docs badge, the app's actions), the section
 * tabs and the search on a row under it, a sticky sidebar for the active tab, and
 * the page. The frame takes the active tab's accent, so everything that reads
 * `accent.base` changes colour with the tab.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { css, props as styleProps } from "@kirana-style/core"
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon"
import Menu01Icon from "@hugeicons/core-free-icons/Menu01Icon"
import SidebarLeftIcon from "@hugeicons/core-free-icons/SidebarLeftIcon"
import { motion, useReducedMotion } from "motion/react"
import { Button } from "@workspace/ui/components/button"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@workspace/ui/components/sheet"
import { field } from "./kit/bloom.ts"
import { Icon } from "./kit/icon"
import type { IconProps } from "./kit/icon"
import { alpha, radius, theme } from "./kit/theme"
import { breakpoint, pointer, duration, spacing } from "./kit/tokens"
import { fontSize, fontWeight, lineHeight } from "./kit/typography"
import { accent, accents, tint } from "./accent"
import { BAR, DOCS_CHROME } from "./chrome"
import { collapsedPreference, widePreference } from "./preferences"
import { tabFor, useDocs, useDocsChrome, wayOfTab } from "./provider"
import type { DocsTab } from "./provider"
import { DocsSearch } from "./search"
import { DocsSidebar } from "./sidebar"

const SIDEBAR = "17rem"
/**
 * The collapsed sidebar: a rail holding the button that opens it again. Not the tabs' icons: the
 * tabs are in the header already, and a second column of them read as a second navigation.
 */
const RAIL = "3.25rem"

const styles = {
  frame: css({ minHeight: "100dvh", backgroundColor: theme.background }),
  // One bar, sticky, on the page itself: the logo over the sidebar's column, the sections, the
  // search and the actions. No rule under it; the page passes behind it, blurred.
  header: css({
    position: "sticky",
    insetBlockStart: 0,
    zIndex: 30,
    display: "flex",
    alignItems: "center",
    height: BAR,
    // The blur is on a `::before` layer so the bar does not become the containing block of the
    // fixed popups inside it.
    isolation: "isolate",
    "::before": {
      content: "''",
      position: "absolute",
      inset: 0,
      zIndex: -1,
      backgroundColor: `color-mix(in oklab, ${theme.background} 80%, transparent)`,
      backdropFilter: "blur(18px) saturate(1.4)",
    },
  }),
  // The full-text search, a quiet field in the bar from xl up; below it an icon among the actions.
  search: css({
    display: { base: "none", [breakpoint.xl]: "block" },
    flex: "0 1 15rem",
    minWidth: 0,
    marginInlineStart: "auto",
  }),
  // The sections, from lg up; below it the menu sheet lists them.
  tabRow: css({
    display: { base: "none", [breakpoint.lg]: "flex" },
    flex: "0 1 auto",
    minWidth: 0,
    alignItems: "center",
  }),
  brand: css({
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: spacing[2],
    height: "100%",
    // Beside a collapsed sidebar the logo keeps its own width.
    width: {
      base: "auto",
      [breakpoint.lg]: { base: SIDEBAR, "[data-collapsed]": "auto" },
    },
    paddingInline: { base: spacing[3], [breakpoint.sm]: spacing[4] },
  }),
  // Hidden on a phone, where the bar has room for the mark, the name and the tools only.
  badge: css({
    display: { base: "none", [breakpoint.sm]: "inline-block" },
    borderRadius: radius.full,
    backgroundColor: alpha.muted50,
    paddingInline: spacing[2],
    paddingBlock: "1px",
    fontSize: "0.5625rem",
    lineHeight: "0.875rem",
    fontWeight: fontWeight.bold,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  // The sections as words in a row; a quiet plate slides under the one you are in.
  tabs: css({
    display: "flex",
    minWidth: 0,
    alignItems: "stretch",
    gap: spacing[1],
    height: "2.25rem",
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  tab: css({
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    paddingInline: spacing[3],
    borderRadius: "0.5rem",
    whiteSpace: "nowrap",
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.medium,
    textDecorationLine: "none",
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
      "[data-active]": theme.foreground,
    },
    transitionProperty: "color",
    transitionDuration: duration[150],
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: theme.ring,
  }),
  // The plate under the active section.
  tabLine: css({
    position: "absolute",
    inset: 0,
    borderRadius: "0.5rem",
    backgroundColor: theme.muted,
  }),
  // Each section's mark: a small field in the section's own colourway.
  tabBud: css({
    width: "0.625rem",
    height: "0.625rem",
    borderRadius: "0.1875rem",
    flexShrink: 0,
  }),
  tabContent: css({
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[2],
  }),
  actions: css({
    marginInlineStart: { base: "auto", [breakpoint.xl]: 0 },
    display: "flex",
    alignItems: "center",
    gap: { base: spacing[1], [breakpoint.sm]: spacing[2] },
    paddingInline: { base: spacing[2], [breakpoint.sm]: spacing[4] },
  }),
  menuButton: css({
    display: { base: "inline-flex", [breakpoint.lg]: "none" },
    minWidth: { [pointer.coarse]: "2.75rem" },
    minHeight: { [pointer.coarse]: "2.75rem" },
  }),
  mobileSearch: css({
    display: { base: "inline-grid", [breakpoint.xl]: "none" },
    minWidth: { [pointer.coarse]: "2.75rem" },
    minHeight: { [pointer.coarse]: "2.75rem" },
  }),
  body: css({
    display: "grid",
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: {
        base: `${SIDEBAR} minmax(0, 1fr)`,
        "[data-collapsed]": `${RAIL} minmax(0, 1fr)`,
      },
    },
  }),
  // The banner above the bar scrolls away; until it has, the sidebar is that
  // much shorter, so its footer stays on screen (`--docs-banner`, set below).
  sidebar: css({
    display: { base: "none", [breakpoint.lg]: "block" },
    position: "sticky",
    insetBlockStart: DOCS_CHROME,
    height: `calc(100dvh - ${DOCS_CHROME} - var(--docs-banner, 0px))`,
    // The first label lines up with the breadcrumb and "On this page".
    paddingBlockStart: spacing[4],
  }),
  main: css({ minWidth: 0 }),
  // The edge handle (shadcn's SidebarRail): a strip straddling the border that
  // collapses or expands the sidebar, its line showing on hover.
  edge: css({
    position: "absolute",
    insetBlock: 0,
    insetInlineEnd: `calc(${spacing[2]} * -1)`,
    zIndex: 20,
    width: spacing[4],
    cursor: { base: "w-resize", "[data-collapsed]": "e-resize" },
    "::after": {
      content: "''",
      position: "absolute",
      insetBlock: 0,
      // Physical, as `translate` is: centred in either writing direction.
      left: "50%",
      width: "2px",
      translate: "-50% 0",
      backgroundColor: { base: "transparent", ":hover": theme.border },
      transitionProperty: "background-color",
      transitionDuration: duration[150],
    },
  }),
  rail: css({
    display: "flex",
    justifyContent: "center",
    // The open sidebar's first label sits here; the button takes its line.
    marginBlockStart: 0,
    paddingBlock: spacing[3],
  }),

  // The sheet is a column: title, tabs, then the sidebar taking what is left,
  // so the sidebar's own scroller is bounded and scrolls.
  sheet: css({
    display: "flex",
    flexDirection: "column",
    padding: 0,
    overflow: "hidden",
  }),
  sheetSidebar: css({ flex: 1, minHeight: 0 }),
  sheetTitle: css({ paddingInline: spacing[4], paddingBlockStart: spacing[4] }),
  // The current section as one row; the others open as a menu over the page
  // list rather than pushing it down.
  switcher: css({
    position: "relative",
    zIndex: 10,
    marginInline: spacing[3],
    marginBlockStart: spacing[3],
  }),
  switchCurrentBox: css({
    overflow: "hidden",
    borderRadius: radius.lg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
  }),
  switchMenu: css({
    position: "absolute",
    insetInline: 0,
    insetBlockStart: `calc(100% + ${spacing[1]})`,
    overflow: "hidden",
    borderRadius: radius.lg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
    backgroundColor: theme.popover,
    boxShadow: `0 12px 32px -12px ${alpha.foreground10}`,
  }),
  switchRow: css({
    display: "flex",
    alignItems: "center",
    gap: spacing["2.5"],
    width: "100%",
    minHeight: spacing[11],
    paddingInline: spacing["2.5"],
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.medium,
    textAlign: "start",
    textDecorationLine: "none",
    color: theme.foreground,
    backgroundColor: { base: "transparent", ":hover": alpha.muted50 },
    cursor: "pointer",
  }),
  switchCurrent: css({
    backgroundColor: { base: tint(8), ":hover": tint(12) },
  }),
  switchOther: css({
    borderBlockStartWidth: { base: "1px", ":first-child": "0" },
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  switchIcon: css({
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: spacing[7],
    height: spacing[7],
    borderRadius: radius.md,
    backgroundColor: tint(14),
    color: accent.base,
  }),
  switchText: css({ display: "grid", flex: 1, minWidth: 0 }),
  switchHint: css({
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    fontWeight: fontWeight.normal,
    color: theme.mutedForeground,
  }),
  switchChevron: css({
    color: theme.mutedForeground,
    transitionProperty: "rotate",
    transitionDuration: duration[200],
    rotate: { base: "0deg", ':is([aria-expanded="true"] *)': "180deg" },
  }),
}

/** The sheet's section control: the current tab as one row; pressed, the other tabs open as a menu under it. */
function SectionSwitcher({
  tabs,
  active,
  onNavigate,
}: {
  /** The page's chrome's tabs (`useDocsChrome`). */
  tabs: readonly DocsTab[]
  active: DocsTab | undefined
  onNavigate: () => void
}) {
  const { Link } = useDocs()
  const [open, setOpen] = useState(false)
  const others = tabs.filter((tab) => tab.id !== active?.id)
  const box = useRef<HTMLElement>(null)
  // A menu closes on Escape and on a press anywhere else.
  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node)
      )
        setOpen(false)
    }
    document.addEventListener("pointerdown", close)
    document.addEventListener("keydown", close)
    return () => {
      document.removeEventListener("pointerdown", close)
      document.removeEventListener("keydown", close)
    }
  }, [open])
  const glyph = (tab: DocsTab) =>
    tab.icon ? (
      <span sx={styles.switchIcon}>
        <Icon icon={tab.icon as IconProps["icon"]} size="0.875rem" />
      </span>
    ) : null

  return (
    <nav ref={box} sx={styles.switcher} aria-label="Documentation sections">
      <div sx={styles.switchCurrentBox}>
        <button
          type="button"
          aria-expanded={open}
          sx={[styles.switchRow, styles.switchCurrent]}
          onClick={() => setOpen((current) => !current)}
        >
          {active ? glyph(active) : null}
          <span sx={styles.switchText}>
            {active?.label ?? "Sections"}
            <span sx={styles.switchHint}>
              {open ? "Choose a section" : "Switch section"}
            </span>
          </span>
          <Icon icon={ArrowDown01Icon} size="1rem" sx={styles.switchChevron} />
        </button>
      </div>
      {open ? (
        <div sx={styles.switchMenu}>
          {others.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              sx={[accents[tab.accent], styles.switchRow, styles.switchOther]}
              onClick={() => {
                setOpen(false)
                onNavigate()
              }}
            >
              {glyph(tab)}
              <span sx={styles.switchText}>{tab.label}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </nav>
  )
}

export function DocsLayout({
  current,
  logo,
  actions,
  links = [],
  banner,
  children,
}: {
  /** The current page's href. */
  current: string
  logo: React.ReactNode
  actions?: React.ReactNode
  /**
   * Links after the last tab, drawn as tabs (the site's New, to its editor): they lead out of the
   * docs, so none is ever the active one.
   */
  links?: readonly { label: string; href: string; icon?: unknown }[]
  /** A strip above the bar, e.g. a pre-release notice; it scrolls away. */
  banner?: React.ReactNode
  children: React.ReactNode
}) {
  const { pages, Link } = useDocs()
  const reduce = useReducedMotion()
  const [menuOpen, setMenuOpen] = useState(false)
  const wide = useSyncExternalStore(
    widePreference.subscribe,
    widePreference.read,
    () => false
  )
  const collapsed = useSyncExternalStore(
    collapsedPreference.subscribe,
    collapsedPreference.read,
    () => false
  )
  const toggleCollapsed = () => collapsedPreference.write(!collapsed)
  const frame = useRef<HTMLDivElement>(null)
  const bannerBox = useRef<HTMLDivElement>(null)

  // How much of the banner is still on screen, for the sidebar's height.
  useEffect(() => {
    const strip = bannerBox.current
    if (!strip) return
    const update = () =>
      frame.current?.style.setProperty(
        "--docs-banner",
        `${Math.max(0, strip.offsetHeight - window.scrollY)}px`
      )
    update()
    const observer = new ResizeObserver(update)
    observer.observe(strip)
    window.addEventListener("scroll", update, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", update)
    }
  }, [])

  // Ctrl/Cmd+B collapses the sidebar, as in shadcn's Sidebar; not while typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (
        event.key.toLowerCase() !== "b" ||
        !(event.metaKey || event.ctrlKey) ||
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      )
        return
      event.preventDefault()
      collapsedPreference.write(!collapsedPreference.read())
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  // `current` may be a URL a page's variants share (the app passes it so the sidebar, which lists
  // the page once, marks it): its section is theirs.
  const section = pages.find(
    (page) => page.href === current || page.variant?.of === current
  )?.section
  const { tabs, badge } = useDocsChrome(section)
  const active = tabFor(tabs, section)

  return (
    <div
      ref={frame}
      sx={[styles.frame, accents[active?.accent ?? "neutral"]]}
      data-wide={wide ? "" : undefined}
    >
      {banner ? <div ref={bannerBox}>{banner}</div> : null}
      <header sx={styles.header}>
        <div sx={styles.brand} data-collapsed={collapsed ? "" : undefined}>
          {logo}
          <span sx={styles.badge}>{badge}</span>
        </div>
        <div sx={styles.tabRow}>
          <nav sx={styles.tabs} aria-label="Documentation sections">
            {tabs.map((tab) => {
              const isActive = tab.id === active?.id
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  data-active={isActive ? "" : undefined}
                  sx={[accents[tab.accent], styles.tab]}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="docs-ui-tab-line"
                      transition={
                        reduce
                          ? { duration: 0 }
                          : { type: "spring", bounce: 0, duration: 0.3 }
                      }
                      {...styleProps(styles.tabLine)}
                    />
                  ) : null}
                  <span sx={styles.tabContent}>
                    <span
                      sx={[
                        field.base,
                        field[wayOfTab(tabs, tab)],
                        styles.tabBud,
                      ]}
                      aria-hidden="true"
                    />
                    {tab.label}
                  </span>
                </Link>
              )
            })}
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                sx={[accents.neutral, styles.tab]}
              >
                <span sx={styles.tabContent}>{link.label}</span>
              </Link>
            ))}
          </nav>
        </div>
        {/* A wrapper takes the display: on the field itself it would replace the field's own flex. */}
        <div sx={styles.search}>
          <DocsSearch />
        </div>
        <div sx={styles.actions}>
          {actions}
          <DocsSearch variant="icon" hotkey={false} sx={styles.mobileSearch} />
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open the documentation menu"
                  sx={styles.menuButton}
                />
              }
            >
              <Icon icon={Menu01Icon} />
            </SheetTrigger>
            <SheetContent
              side="left"
              // The sheet is portalled out of the frame, so it takes the
              // section's accent itself.
              sx={[accents[active?.accent ?? "neutral"], styles.sheet]}
            >
              <SheetTitle sx={styles.sheetTitle}>Documentation</SheetTitle>
              <SectionSwitcher
                tabs={tabs}
                active={active}
                onNavigate={() => setMenuOpen(false)}
              />
              <div
                sx={styles.sheetSidebar}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a"))
                    setMenuOpen(false)
                }}
              >
                <DocsSidebar
                  current={current}
                  section={section}
                  search="filter"
                  onNavigate={() => setMenuOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </header>
      <div sx={styles.body} data-collapsed={collapsed ? "" : undefined}>
        <aside sx={styles.sidebar}>
          {collapsed ? (
            <div sx={styles.rail}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Expand the sidebar"
                title="Expand the sidebar (Ctrl+B)"
                onClick={toggleCollapsed}
              >
                <Icon icon={SidebarLeftIcon} />
              </Button>
            </div>
          ) : (
            // The search is in the bar, so the sidebar leads with its pages.
            <DocsSidebar current={current} section={section} search={false} />
          )}
          <button
            type="button"
            tabIndex={-1}
            sx={styles.edge}
            data-collapsed={collapsed ? "" : undefined}
            aria-label={
              collapsed ? "Expand the sidebar" : "Collapse the sidebar"
            }
            title={`${collapsed ? "Expand" : "Collapse"} the sidebar (Ctrl+B)`}
            onClick={toggleCollapsed}
          />
        </aside>
        <main sx={styles.main}>{children}</main>
      </div>
    </div>
  )
}
