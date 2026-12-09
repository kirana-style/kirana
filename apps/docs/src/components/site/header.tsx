/**
 * The site header: logo, the three menus, the repository with its stars, the sponsor heart and
 * "Quick start" (`cta.tsx`). The theme is chosen in the footer. The docs bar shows the same
 * repository and heart (`HeaderLinks`), with its theme menu before them and "Kirana UI" after.
 *
 * The menu is packages/ui's NavigationMenu (Base UI), which morphs its popup between panels and
 * slides content in from the pointer's side. One pill, measured from the DOM, glides to the
 * trigger under the pointer, or the open one; under reduced motion it jumps.
 */
import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { css, props as styleProps } from "@kirana-style/core"
import { Link } from "@tanstack/react-router"
import { FavouriteIcon, Menu01Icon } from "@hugeicons/core-free-icons"

import { accents, tint } from "@workspace/docs-ui/accent.ts"
import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import { Button } from "@workspace/ui/components/button"
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@workspace/ui/components/navigation-menu"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@workspace/ui/components/sheet"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { alpha, radius, theme } from "@workspace/docs-ui/kit/theme"
import {
  breakpoint,
  pointer,
  duration,
  easing,
  motion,
  spacing,
} from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { GITHUB } from "@/data/links"
import { SVGL } from "@/generated/svgl-icons.gen"
import { compact, useRepoStats } from "@/lib/repo-stats"

import { KiranaMark } from "@workspace/docs-ui/brand/kirana-mark-svg.tsx"
import { SCENES } from "@/brand/scenes"
import { ink, nameOf } from "@workspace/docs-ui/kit/bloom.ts"

import { Field } from "@/components/bloom/field"

import { QuickStart } from "./cta"
import { MenuArt } from "./menu-art"
import { Wordmark } from "@workspace/docs-ui/wordmark.tsx"
import { MENUS, SPONSOR } from "./nav"
import type { Featured, Menu, NavLinkItem } from "./nav"
import { LIFT, REST } from "@workspace/docs-ui/kit/recipes"
import { IconTile } from "./icon-tile"
import { Rail } from "./patterns"

/** The sponsor heart's rose: a `light-dark()` pair like the palette's, deep on paper, light on the night. */
const HEART = "light-dark(oklch(0.58 0.16 8), oklch(0.8 0.11 8))"

const styles = {
  // Frosted: the page shows through, blurred, as it scrolls under. The blur is on
  // a `::before` layer, not the header: `backdrop-filter` on the header would make
  // it the containing block of the fixed menus inside it.
  header: css({
    position: "sticky",
    insetBlockStart: "0px",
    zIndex: 40,
    isolation: "isolate",
    "::before": {
      content: "''",
      position: "absolute",
      inset: 0,
      zIndex: -1,
      backgroundColor: `color-mix(in oklab, ${theme.background} 78%, transparent)`,
      backdropFilter: "blur(18px) saturate(1.4)",
    },
  }),
  bar: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[6],
    height: spacing[16],
    paddingInline: { base: spacing[5], [breakpoint.md]: spacing[10] },
  }),
  brand: css({
    // A finger-sized target on a touch screen.
    minHeight: { [pointer.coarse]: "2.75rem" },
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    textDecorationLine: "none",
    color: theme.foreground,
  }),
  logo: css({ height: "21px", width: "auto" }),

  nav: css({
    position: "relative",
    display: { base: "none", [breakpoint.lg]: "flex" },
  }),
  // It slides to the trigger under the pointer and fades out between them, keeping its place.
  pill: css({
    position: "absolute",
    insetBlock: "4px",
    borderRadius: radius.full,
    backgroundColor: alpha.muted50,
    pointerEvents: "none",
    transitionProperty: "left, width, opacity",
    transitionDuration: {
      base: duration["300"],
      [motion.reduce]: duration["0"],
    },
    transitionTimingFunction: easing.emphasized,
  }),
  // The pill is the hover state: the trigger keeps no background of its own.
  trigger: css({
    position: "relative",
    borderRadius: radius.full,
    paddingInline: spacing["3.5"],
    backgroundColor: { "*": null, base: "transparent" },
    color: {
      base: theme.mutedForeground,
      ":hover": theme.foreground,
      "[data-popup-open]": theme.foreground,
    },
  }),

  actions: css({
    marginInlineStart: "auto",
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
  }),
  // The repository, with its star count once GitHub has answered.
  github: css({
    display: { base: "none", [breakpoint.md]: "inline-flex" },
    gap: spacing["1.5"],
    paddingInline: spacing["2.5"],
    color: { base: theme.mutedForeground, ":hover": theme.foreground },
  }),
  stars: css({
    fontFamily: fontFamily.mono,
    fontSize: fontSize.xs,
    fontVariantNumeric: "tabular-nums",
  }),
  // The heart drawn in a soft rose, on no ground of its own, deepening on hover.
  sponsor: css({
    display: { base: "none", [breakpoint.lg]: "inline-flex" },
    backgroundColor: { "*": null, base: "transparent" },
    color: {
      base: `color-mix(in oklab, ${HEART} 85%, transparent)`,
      ":hover": HEART,
    },
    transitionProperty: "color",
    transitionDuration: duration[200],
  }),
  mobileTrigger: css({
    display: { base: "inline-flex", [breakpoint.lg]: "none" },
    minWidth: { [pointer.coarse]: "2.75rem" },
    minHeight: { [pointer.coarse]: "2.75rem" },
  }),

  // Panels: a solid card in a frame of frosted pane, the editor showcase's pane in small. The
  // popup is the pane, the content's padding its width, and the panel the card inside it.
  glass: css({
    borderRadius: "1.25rem",
    backgroundColor:
      "light-dark(rgb(255 255 255 / 0.5), rgb(255 255 255 / 0.06))",
    backdropFilter: "blur(16px) saturate(1.4)",
    boxShadow:
      "0 0 0 1px light-dark(rgb(0 0 0 / 0.07), rgb(255 255 255 / 0.1)), inset 0 1px 0 light-dark(rgb(255 255 255 / 0.8), rgb(255 255 255 / 0.08)), 0 24px 60px -24px rgb(10 20 30 / 0.35)",
  }),
  frame: css({ padding: spacing["1.5"] }),
  panel: css({
    display: "grid",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(0, 1fr)",
    padding: spacing[2],
    gap: spacing[2],
    borderRadius: "0.875rem",
    backgroundColor: theme.popover,
    boxShadow: `0 0 0 1px ${alpha.foreground10}, 0 24px 48px -24px light-dark(oklch(0.3 0.12 260 / 0.25), oklch(0 0 0 / 0.6))`,
  }),
  panelWide: css({ width: "60rem" }),
  panelMedium: css({ width: "48rem" }),
  panelNarrow: css({ width: "34rem" }),
  // A framed card: the illustration on top, the words underneath. Hover lifts the card and its
  // scene; keyboard focus lights the border in the card's accent.
  featured: css({
    display: "grid",
    gridTemplateRows: "auto 1fr",
    overflow: "hidden",
    borderRadius: "0.875rem",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { base: "transparent", ":focus-visible": tint(60) },
    // The kit's link pads its content and greys on hover and focus; this
    // card sets its own padding, the picture's inset, and keeps its own
    // ground, under the same conditions.
    padding: spacing[2],
    backgroundColor: {
      base: theme.card,
      ":hover": theme.card,
      ":focus": theme.card,
      "[data-active]": theme.card,
    },
    textDecorationLine: "none",
    color: theme.foreground,
    outlineStyle: "none",
    transitionProperty: "border-color, box-shadow",
    transitionDuration: duration[200],
    boxShadow: {
      base: REST,
      ":hover": LIFT,
      ":focus-visible": `0 0 0 3px ${tint(25)}`,
    },
  }),
  art: css({
    position: "relative",
    isolation: "isolate",
    display: "grid",
    placeItems: "center",
    height: "9rem",
    overflow: "hidden",
    // Inset in the card and rounded with it, as every picture card is (framed-card.tsx).
    // A small window on the field, with the drawing on pane in front of it.
    borderRadius: "0.75rem",
    backgroundColor: theme.background,
  }),
  // The destination's landscape, softened so the illustration on it reads.
  artPhoto: css({
    position: "absolute",
    inset: 0,
    zIndex: -1,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
    scale: { base: "1.02", ":is([data-featured]:hover *)": "1.06" },
    transitionProperty: "scale",
    transitionDuration: duration[300],
    transitionTimingFunction: easing.inOut,
  }),
  artVeil: css({
    position: "absolute",
    inset: 0,
    zIndex: -1,
    display: "none",
  }),
  artScene: css({
    translate: { base: "0 0", ":is([data-featured]:hover *)": "0 -3px" },
    transitionProperty: "translate",
    transitionDuration: duration[300],
    transitionTimingFunction: easing.inOut,
  }),
  featuredCopy: css({
    display: "grid",
    alignContent: "start",
    gap: spacing[1],
    padding: spacing[3],
  }),
  featuredTitle: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.semibold,
  }),
  featuredText: css({
    fontSize: fontSize.xs,
    lineHeight: "1.55",
    color: theme.mutedForeground,
  }),
  column: css({ display: "grid", alignContent: "start", gap: spacing["0.5"] }),
  columnTitle: css({
    paddingInline: spacing[3],
    paddingBlock: spacing[2],
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    color: theme.mutedForeground,
  }),
  row: css({
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    alignItems: "center",
    gap: spacing[3],
    borderRadius: radius.lg,
    padding: spacing[2],
    paddingInlineEnd: spacing[3],
    textDecorationLine: "none",
    color: theme.foreground,
    backgroundColor: { base: "transparent", ":hover": alpha.muted50 },
    transitionProperty: "background-color",
    transitionDuration: duration[150],
  }),
  // A product that is planned: in the menu so the family reads whole, but nothing to open yet.
  rowSoon: css({
    cursor: "default",
    backgroundColor: { "*": null, base: "transparent" },
  }),
  glyphSoon: css({ opacity: 0.55 }),
  // The sheet's name in the page's own face, as every heading is.
  sheetTitle: css({
    fontFamily: fontFamily.heading,
    letterSpacing: "-0.01em",
  }),
  rowText: css({ display: "grid", minWidth: 0 }),
  rowTitle: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.medium,
  }),
  titleSoon: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[2],
    color: theme.mutedForeground,
  }),
  soonTag: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.625rem",
    lineHeight: "1",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    paddingInline: spacing["1.5"],
    paddingBlock: spacing["0.5"],
    borderRadius: radius.full,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
    color: theme.mutedForeground,
  }),
  rowDescription: css({
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    color: theme.mutedForeground,
  }),

  // Mobile
  sheet: css({ overflowY: "auto" }),
  // The sheet has the room the panels lack: the whole line, wrapped, instead of an ellipsis.
  rowDescriptionWrap: css({
    overflow: "visible",
    whiteSpace: "normal",
    textWrap: "pretty",
  }),
  mobileGroups: css({
    display: "grid",
    gap: spacing[6],
    paddingInline: spacing[4],
    paddingBlockEnd: spacing[8],
  }),
  mobileGroup: css({ display: "grid", gap: spacing[1] }),
}

/**
 * A destination's glyph in the framed tile the menu has always had (a card inset in its tile),
 * the glyph in a colour of its own, so a column of them varies.
 */
function RowGlyph({ link }: { link: NavLinkItem }) {
  return (
    <IconTile
      icon={link.icon}
      sx={[
        ink[nameOf(link.title)],
        link.href === undefined && styles.glyphSoon,
      ]}
    />
  )
}

/** A row's glyph and words; `wrap` lets the description run onto a second line (the sheet). */
function RowBody({ link, wrap }: { link: NavLinkItem; wrap?: boolean }) {
  const soon = link.href === undefined
  return (
    <>
      <RowGlyph link={link} />
      <span sx={styles.rowText}>
        <span sx={[styles.rowTitle, soon && styles.titleSoon]}>
          {link.title}
          {soon ? <span sx={styles.soonTag}>Soon</span> : null}
        </span>
        <span sx={[styles.rowDescription, wrap && styles.rowDescriptionWrap]}>
          {link.description}
        </span>
      </span>
    </>
  )
}

/** A planned product: shown, but neither a link nor focusable. */
function SoonRow({ link, wrap }: { link: NavLinkItem; wrap?: boolean }) {
  return (
    <span aria-disabled="true" sx={[styles.row, styles.rowSoon]}>
      <RowBody link={link} wrap={wrap} />
    </span>
  )
}

function Row({ link }: { link: NavLinkItem }) {
  if (link.href === undefined) return <SoonRow link={link} />
  return (
    <NavigationMenuLink render={<DocsLink href={link.href} />} sx={styles.row}>
      <RowBody link={link} />
    </NavigationMenuLink>
  )
}

function FeaturedCard({ item }: { item: Featured }) {
  return (
    <NavigationMenuLink
      render={<DocsLink href={item.href} />}
      sx={[accents[SCENES[item.scene].hue], styles.featured]}
      data-featured=""
    >
      <span sx={styles.art} aria-hidden="true">
        <Field of={item.scene} sx={styles.artPhoto} />
        <span sx={styles.artVeil} />
        <span sx={styles.artScene}>
          <MenuArt kind={item.art} />
        </span>
      </span>
      <span sx={styles.featuredCopy}>
        <span sx={styles.featuredTitle}>{item.title}</span>
        <span sx={styles.featuredText}>{item.description}</span>
      </span>
    </NavigationMenuLink>
  )
}

function Panel({ menu }: { menu: Menu }) {
  // A featured card beside two columns, or three columns of links, which need the room to keep
  // each description on one line.
  const wide =
    (menu.featured.length > 0 && menu.columns.length > 1) ||
    menu.columns.length >= 3
  const medium = menu.featured.length > 0 && !wide
  return (
    <div
      sx={[
        styles.panel,
        wide
          ? styles.panelWide
          : medium
            ? styles.panelMedium
            : styles.panelNarrow,
      ]}
    >
      {menu.featured.map((item) => (
        <FeaturedCard key={item.title} item={item} />
      ))}
      {menu.columns.map((column, index) => (
        <div key={column.title ?? index} sx={styles.column}>
          {column.title ? (
            <span sx={styles.columnTitle}>{column.title}</span>
          ) : null}
          {column.links.map((link) => (
            <Row key={link.title} link={link} />
          ))}
        </div>
      ))}
    </div>
  )
}

type PillBox = { left: number; width: number } | null

function DesktopNav() {
  const wrap = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [box, setBox] = useState<PillBox>(null)
  const [shown, setShown] = useState(false)

  const measure = useCallback((key: string | null) => {
    const root = wrap.current
    const target = key
      ? root?.querySelector<HTMLElement>(`[data-pill="${key}"]`)
      : null
    if (!root || !target) return setShown(false)
    const outer = root.getBoundingClientRect()
    const inner = target.getBoundingClientRect()
    setBox({ left: inner.left - outer.left, width: inner.width })
    setShown(true)
  }, [])

  useLayoutEffect(() => measure(hover ?? open), [hover, open, measure])

  return (
    <div
      ref={wrap}
      sx={styles.nav}
      onPointerOver={(event) => {
        const item = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-pill]"
        )
        if (item) setHover(item.dataset.pill ?? null)
      }}
      onPointerLeave={() => setHover(null)}
    >
      <span
        aria-hidden="true"
        sx={styles.pill}
        style={{ left: box?.left, width: box?.width, opacity: shown ? 1 : 0 }}
      />
      <NavigationMenu
        popupSx={styles.glass}
        // Time to cross the gap from a trigger to its panel: Kirana Primitives closes 50ms after the
        // pointer leaves, with no safe area towards the popup as Base UI keeps (PF-126).
        closeDelay={300}
        value={open}
        onValueChange={(value) => setOpen((value as string | null) ?? null)}
      >
        <NavigationMenuList>
          {MENUS.map((menu) => (
            <NavigationMenuItem key={menu.title} value={menu.title}>
              <NavigationMenuTrigger data-pill={menu.title} sx={styles.trigger}>
                {menu.title}
              </NavigationMenuTrigger>
              <NavigationMenuContent sx={styles.frame}>
                <Panel menu={menu} />
              </NavigationMenuContent>
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
      </NavigationMenu>
    </div>
  )
}

function MobileNav() {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Menu"
            sx={styles.mobileTrigger}
          />
        }
      >
        <Icon icon={Menu01Icon} />
      </SheetTrigger>
      <SheetContent side="right" sx={styles.sheet}>
        <SheetHeader>
          <SheetTitle sx={styles.sheetTitle}>Menu</SheetTitle>
        </SheetHeader>
        <nav sx={styles.mobileGroups} onClick={() => setOpen(false)}>
          {MENUS.map((menu) => (
            <div key={menu.title} sx={styles.mobileGroup}>
              <span sx={styles.columnTitle}>{menu.title}</span>
              {[...menu.featured, ...menu.columns.flatMap((c) => c.links)].map(
                (link) =>
                  link.href === undefined ? (
                    <SoonRow key={link.title} link={link} wrap />
                  ) : (
                    <DocsLink key={link.title} href={link.href} sx={styles.row}>
                      <RowBody link={link} wrap />
                    </DocsLink>
                  )
              )}
            </div>
          ))}
          <div sx={styles.mobileGroup}>
            <DocsLink href={SPONSOR.href} sx={styles.row}>
              <RowBody link={SPONSOR} wrap />
            </DocsLink>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  )
}

function GitHubLink() {
  const { stars } = useRepoStats()
  return (
    <Button
      variant="ghost"
      size="sm"
      nativeButton={false}
      aria-label={
        stars === undefined
          ? "Kirana on GitHub"
          : `Kirana on GitHub, ${stars} stars`
      }
      title="Kirana on GitHub"
      sx={styles.github}
      render={<a href={GITHUB} target="_blank" rel="noreferrer" />}
    >
      <BrandIcon icon={SVGL.github} size="1rem" />
      {stars ? <span sx={styles.stars}>{compact(stars)}</span> : null}
    </Button>
  )
}

/** The repository with its stars and the sponsor heart: the site header's, and the docs bar's. */
export function HeaderLinks() {
  return (
    <>
      <GitHubLink />
      <Button
        variant="ghost"
        size="icon"
        nativeButton={false}
        aria-label="Sponsor Kirana"
        title="Sponsor Kirana"
        sx={styles.sponsor}
        render={<DocsLink href={SPONSOR.href} />}
      >
        <Icon icon={FavouriteIcon} />
      </Button>
    </>
  )
}

export function SiteHeader() {
  return (
    <header sx={styles.header}>
      <Rail sx={styles.bar}>
        <Link
          to="/"
          aria-label="kirana style, home"
          {...styleProps(styles.brand)}
        >
          {/* The petal K in one colour (the gradients are not final), beside the name. */}
          <KiranaMark variant="blue" title={null} sx={styles.logo} />
          <Wordmark />
        </Link>
        <DesktopNav />
        <div sx={styles.actions}>
          <HeaderLinks />
          <QuickStart size="sm" hideOnPhone />
          <MobileNav />
        </div>
      </Rail>
    </header>
  )
}
