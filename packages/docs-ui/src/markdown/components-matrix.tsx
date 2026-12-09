/**
 * `<!-- ::components-matrix -->`: where each component is, as a table read one framework at a
 * time. A row is a component; with a framework chosen, a column is one of its headless libraries,
 * named in words, and a cell a tick that opens the component's page there, or a dash. "All
 * frameworks" is the overview: a column a framework, and in a cell one mark a library, filled
 * where the component has a page, with the count beside them. A component every one of whose pages
 * is on the same library is marked as that library's alone.
 *
 * It reads the pages the site hands the provider (each variant page names the URL its siblings
 * share), so a component or a library is listed the day its page is written. A second choice
 * narrows the rows to the components that are one library's alone, or missing somewhere.
 */
import { useMemo, useState, useSyncExternalStore } from "react"
import { css } from "@kirana-style/core"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { Tabs } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "../kit/switch.tsx"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"
import type { Base } from "../bases"
import { BaseLogo, hasBaseLogo } from "../base-logos"
import { BrandIcon } from "../brand-icon"
import { FRAMEWORK_LOGOS } from "../framework-logos"
import { NewDot } from "../new-dot"
import { useDocs } from "../provider"
import { Icon } from "../kit/icon"
import { alpha, radius, theme } from "../kit/theme"
import { fontSize, fontWeight, lineHeight, textSize } from "../kit/typography"
import { spacing } from "../kit/tokens"

/** The choice that shows every framework at once. */
const ALL = "all"

type Column = {
  id: string
  framework: string
  /** The library's id in the variant (`ark`), which names its mark. */
  mark: string
  /** The library's name: the variant's label without its framework. */
  base: string
}

type Row = {
  title: string
  href: string
  new: boolean
  pages: Map<string, string>
  /** The one library every page of it is on, when there is only one. */
  only?: string
  /** That library's id, which names its mark. */
  onlyMark?: string
}

const styles = {
  // One column that may be narrower than the table: the table scrolls in its box, not the page.
  root: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    marginBlock: spacing[8],
  }),
  // What the table holds, a tile a figure.
  stats: css({
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(7.5rem, 1fr))",
    gap: spacing[3],
    marginBlockEnd: spacing[6],
  }),
  stat: css({
    display: "flex",
    flexDirection: "column",
    gap: spacing[1],
    borderRadius: radius.xl,
    backgroundColor: alpha.muted50,
    padding: spacing[4],
  }),
  statValue: css({
    fontSize: fontSize["2xl"],
    lineHeight: lineHeight["2xl"],
    fontWeight: fontWeight.semibold,
    fontVariantNumeric: "tabular-nums",
  }),
  statLabel: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    color: theme.mutedForeground,
  }),
  controls: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    marginBlockEnd: spacing[4],
  }),
  // A row of choices wider than a phone scrolls, with no scrollbar drawn beside it.
  tabs: css({
    minWidth: 0,
    maxWidth: "100%",
    overflowX: "auto",
    scrollbarWidth: "none",
  }),
  // Positioned, so the cells' text for assistive technology (`hidden`, absolute) scrolls with it.
  scroll: css({
    position: "relative",
    overflowX: "auto",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
    borderRadius: radius.xl,
  }),
  table: css({
    width: "100%",
    borderCollapse: "separate",
    borderSpacing: 0,
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
  }),
  // The names stay while the columns scroll under them.
  nameHead: css({
    position: "sticky",
    insetInlineStart: 0,
    zIndex: 1,
    minWidth: "10rem",
    backgroundColor: theme.background,
    paddingInline: spacing[4],
    paddingBlock: spacing[3],
    textAlign: "start",
    verticalAlign: "bottom",
    fontWeight: fontWeight.medium,
    color: theme.mutedForeground,
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  // A column's head: a mark, its name in words, and how many components it has.
  head: css({
    minWidth: "6.5rem",
    paddingInline: spacing[3],
    paddingBlock: spacing[3],
    verticalAlign: "bottom",
    textAlign: "start",
    fontWeight: fontWeight.medium,
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
    borderInlineStartWidth: "1px",
    borderInlineStartStyle: "solid",
    borderInlineStartColor: theme.border,
  }),
  headName: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    color: theme.foreground,
  }),
  // In the overview a framework's head opens that framework's own table.
  headButton: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    fontFamily: "inherit",
    fontSize: "inherit",
    lineHeight: "inherit",
    fontWeight: fontWeight.medium,
    color: theme.foreground,
    cursor: "pointer",
    textDecorationLine: { base: "none", ":hover": "underline" },
    textUnderlineOffset: "4px",
  }),
  markBox: css({
    display: "inline-flex",
    flexShrink: 0,
    width: spacing[4],
    height: spacing[4],
    alignItems: "center",
    justifyContent: "center",
    color: theme.foreground,
  }),
  // A library with no mark: its initials.
  initials: css({
    fontSize: textSize.micro,
    fontWeight: fontWeight.medium,
  }),
  count: css({
    display: "block",
    marginBlockStart: spacing[1],
    fontSize: textSize.micro,
    fontWeight: fontWeight.normal,
    color: theme.mutedForeground,
    fontVariantNumeric: "tabular-nums",
  }),
  row: css({
    backgroundColor: { ":hover": alpha.muted50 },
  }),
  name: css({
    position: "sticky",
    insetInlineStart: 0,
    zIndex: 1,
    backgroundColor: theme.background,
    paddingInline: spacing[4],
    paddingBlock: spacing[2],
    textAlign: "start",
    fontWeight: fontWeight.medium,
    whiteSpace: "nowrap",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
  }),
  nameLink: css({
    color: "inherit",
    textDecorationLine: { base: "none", ":hover": "underline" },
    textUnderlineOffset: "4px",
  }),
  // A component one library has alone: that library's mark after its name.
  onlyMark: css({
    display: "inline-flex",
    width: spacing[3],
    height: spacing[3],
    marginInlineStart: spacing[2],
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    verticalAlign: "middle",
    color: theme.foreground,
    cursor: "default",
  }),
  badge: css({
    marginInlineStart: spacing[2],
    borderRadius: "9999px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
    paddingInline: spacing[2],
    paddingBlock: "1px",
    fontSize: textSize.micro,
    fontWeight: fontWeight.normal,
    color: theme.mutedForeground,
  }),
  cell: css({
    padding: 0,
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: theme.border,
    borderInlineStartWidth: "1px",
    borderInlineStartStyle: "solid",
    borderInlineStartColor: theme.border,
  }),
  lastRow: css({ borderBlockEndWidth: 0 }),
  // With a framework chosen the whole cell is the link, so a tick is easy to press.
  yes: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[2],
    height: spacing[9],
    paddingInline: spacing[3],
    color: { base: theme.foreground, ":is(a):hover": theme.foreground },
    backgroundColor: { base: "transparent", ":is(a):hover": theme.muted },
    textDecorationLine: "none",
    outlineOffset: "-2px",
    transitionProperty: "background-color",
    transitionDuration: "150ms",
  }),
  no: css({
    display: "flex",
    alignItems: "center",
    height: spacing[9],
    paddingInline: spacing[3],
    color: theme.mutedForeground,
    opacity: 0.6,
  }),
  // In the overview: a mark a library of the framework, filled where the component has a page,
  // and the count beside them. A full cell is quiet; one with a library missing is in ink.
  cover: css({
    display: "flex",
    alignItems: "center",
    gap: spacing[3],
    height: spacing[9],
    paddingInline: spacing[3],
    color: theme.mutedForeground,
    fontSize: textSize.micro,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  }),
  coverPartial: css({ color: theme.foreground, fontWeight: fontWeight.medium }),
  segments: css({ display: "inline-flex", gap: "3px" }),
  segment: css({
    width: "0.625rem",
    height: "0.375rem",
    borderRadius: "9999px",
    backgroundColor: "transparent",
    boxShadow: `inset 0 0 0 1px ${theme.border}`,
  }),
  segmentOn: css({
    backgroundColor: theme.foreground,
    boxShadow: "none",
    opacity: 0.28,
  }),
  // Beside a missing library the ones present are drawn in full ink, so the gap is what is seen.
  segmentOnPartial: css({ opacity: 1 }),
  hidden: css({
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  }),
  legend: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing[5],
    rowGap: spacing[2],
    marginBlockStart: spacing[3],
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    color: theme.mutedForeground,
  }),
  legendItem: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[2],
  }),
  legendMark: css({
    display: "inline-flex",
    width: spacing[3],
    height: spacing[3],
    color: theme.foreground,
  }),
  empty: css({
    padding: spacing[6],
    textAlign: "center",
    color: theme.mutedForeground,
  }),
}

/** Nothing to listen to: the answer only differs between the server and the browser. */
const never = () => () => {}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** A variant's library: its label without the framework it may open with (`Vue · Ark UI`). */
const baseOf = (label: string) => label.split(" · ").pop() ?? label

export function ComponentsMatrix({
  section = "components",
}: {
  section?: string
}) {
  const { pages, nav, Link } = useDocs()
  // A framework's own table is the one that reads at a glance, so the first framework is open;
  // `undefined` until the reader chooses, since the frameworks are only known below.
  const [chosen, setFramework] = useState<string>()
  const [show, setShow] = useState("all")
  // A dot becomes its link once the page runs. A site that prerenders what its pages link to
  // would otherwise write a file for every variant page from this one table, where it serves them
  // on request (over a thousand files here, past the host's limit).
  const linked = useSyncExternalStore(
    never,
    () => true,
    () => false
  )

  const { columns, rows } = useMemo(() => {
    const labels = new Map<string, string>()
    const byComponent = new Map<string, Row>()
    // The order the variants are published in: the longest list any one component has, then any
    // variant it lacks.
    let longest: readonly { id: string }[] = []
    const fresh = new Set(
      (nav.find((group) => group.slug === section)?.items ?? [])
        .flatMap((node) => ("items" in node ? node.items : [node]))
        .filter((item) => item.new)
        .map((item) => item.href)
    )
    for (const page of pages) {
      const variant = page.variant
      if (page.section !== section || !variant) continue
      labels.set(variant.id, variant.label)
      let row = byComponent.get(variant.of)
      if (!row) {
        row = {
          title: page.title,
          href: variant.of,
          new: fresh.has(variant.of),
          pages: new Map(),
        }
        byComponent.set(variant.of, row)
      }
      row.pages.set(variant.id, page.href)
      for (const sibling of variant.siblings) {
        labels.set(sibling.id, sibling.label)
        row.pages.set(sibling.id, sibling.href)
      }
      if (variant.siblings.length > longest.length) longest = variant.siblings
    }
    const ids = [
      ...longest.map((sibling) => sibling.id),
      ...[...labels.keys()].filter(
        (id) => !longest.some((sibling) => sibling.id === id)
      ),
    ]
    // A framework's columns together, the frameworks in the order they first appear.
    const frameworks = [...new Set(ids.map((id) => id.split("/")[0] ?? id))]
    const found: Column[] = frameworks.flatMap((name) =>
      ids
        .filter((id) => id.split("/")[0] === name)
        .map((id) => ({
          id,
          framework: name,
          mark: id.split("/")[1] ?? "",
          base: baseOf(labels.get(id) ?? id),
        }))
    )
    const libraries = new Set(found.map((column) => column.base))
    const list = [...byComponent.values()].sort((a, b) =>
      a.title.localeCompare(b.title)
    )
    for (const row of list) {
      const on = new Set(
        found
          .filter((column) => row.pages.has(column.id))
          .map((column) => column.base)
      )
      if (on.size === 1 && libraries.size > 1) {
        row.only = [...on][0]
        row.onlyMark = found.find((column) => row.pages.has(column.id))?.mark
      }
    }
    return { columns: found, rows: list }
  }, [pages, nav, section])

  if (!rows.length) return null

  const frameworks = [...new Set(columns.map((column) => column.framework))]
  const framework = chosen ?? frameworks[0] ?? ALL
  const overview = framework === ALL
  const shown = columns.filter(
    (column) => overview || column.framework === framework
  )
  const exclusive = rows.filter((row) => row.only)
  const everywhere = rows.filter((row) =>
    columns.every((column) => row.pages.has(column.id))
  )
  // The library the exclusive components share, when it is one: the filter names it.
  const owners = new Set(exclusive.map((row) => row.only))
  const onlyLabel =
    owners.size === 1 ? `${[...owners][0]} only` : "One library only"
  const visible = rows.filter((row) => {
    if (show === "only") return !!row.only
    if (show === "partial")
      return !row.only && shown.some((column) => !row.pages.has(column.id))
    return true
  })
  const libraries = new Set(columns.map((column) => column.base)).size
  const has = (column: Column) =>
    rows.filter((row) => row.pages.has(column.id)).length

  return (
    <div sx={styles.root} data-slot="components-matrix">
      <div sx={styles.stats}>
        <div sx={styles.stat}>
          <span sx={styles.statValue}>{rows.length}</span>
          <span sx={styles.statLabel}>components</span>
        </div>
        <div sx={styles.stat}>
          <span sx={styles.statValue}>{frameworks.length}</span>
          <span sx={styles.statLabel}>frameworks</span>
        </div>
        <div sx={styles.stat}>
          <span sx={styles.statValue}>{libraries}</span>
          <span sx={styles.statLabel}>headless libraries</span>
        </div>
        <div sx={styles.stat}>
          <span sx={styles.statValue}>{everywhere.length}</span>
          <span sx={styles.statLabel}>on every one of them</span>
        </div>
        {exclusive.length ? (
          <div sx={styles.stat}>
            <span sx={styles.statValue}>{exclusive.length}</span>
            <span sx={styles.statLabel}>{onlyLabel}</span>
          </div>
        ) : null}
      </div>

      <div sx={styles.controls}>
        <Tabs value={framework} onValueChange={setFramework} sx={styles.tabs}>
          <SwitchList aria-label="Framework">
            {frameworks.map((name) => (
              <SwitchTab key={name} value={name}>
                {capital(name)}
              </SwitchTab>
            ))}
            <SwitchTab value={ALL}>All frameworks</SwitchTab>
          </SwitchList>
        </Tabs>
        <Tabs value={show} onValueChange={setShow} sx={styles.tabs}>
          <SwitchList aria-label="Components shown">
            <SwitchTab value="all">All</SwitchTab>
            {exclusive.length ? (
              <SwitchTab value="only">{onlyLabel}</SwitchTab>
            ) : null}
            <SwitchTab value="partial">Missing somewhere</SwitchTab>
          </SwitchList>
        </Tabs>
      </div>

      <div sx={styles.scroll}>
        <table sx={styles.table}>
          <caption sx={styles.hidden}>
            {overview
              ? "Each component, and how many of each framework's libraries it is on"
              : `Each component, and the libraries it is on with ${capital(framework)}`}
          </caption>
          <thead>
            <tr>
              <th scope="col" sx={styles.nameHead}>
                Component
              </th>
              {overview
                ? frameworks.map((name) => {
                    const mine = columns.filter(
                      (column) => column.framework === name
                    )
                    return (
                      <th key={name} scope="col" sx={styles.head}>
                        <button
                          type="button"
                          sx={styles.headButton}
                          onClick={() => setFramework(name)}
                          title={`Show ${capital(name)}'s libraries`}
                        >
                          {FRAMEWORK_LOGOS[name] ? (
                            <BrandIcon
                              icon={FRAMEWORK_LOGOS[name]}
                              size="0.875rem"
                            />
                          ) : null}
                          {capital(name)}
                        </button>
                        <span sx={styles.count}>
                          {mine.length}{" "}
                          {mine.length === 1 ? "library" : "libraries"}
                        </span>
                      </th>
                    )
                  })
                : shown.map((column) => (
                    <th key={column.id} scope="col" sx={styles.head}>
                      <span sx={styles.headName}>
                        {hasBaseLogo(column.mark as Base) ? (
                          <span sx={styles.markBox} aria-hidden="true">
                            <BaseLogo base={column.mark as Base} />
                          </span>
                        ) : (
                          <span sx={styles.initials} aria-hidden="true">
                            {column.base.slice(0, 2)}
                          </span>
                        )}
                        {column.base}
                      </span>
                      <span sx={styles.count}>
                        {has(column)} of {rows.length}
                      </span>
                    </th>
                  ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => {
              const last = index === visible.length - 1 ? styles.lastRow : null
              return (
                <tr key={row.href} sx={styles.row}>
                  <th scope="row" sx={[styles.name, last]}>
                    <Link href={row.href} sx={styles.nameLink}>
                      {row.title}
                    </Link>
                    {row.new ? <NewDot /> : null}
                    {row.only ? (
                      row.onlyMark && hasBaseLogo(row.onlyMark as Base) ? (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                sx={styles.onlyMark}
                                aria-label={`Only on ${row.only}`}
                              />
                            }
                          >
                            <BaseLogo base={row.onlyMark as Base} />
                          </TooltipTrigger>
                          <TooltipContent>Only on {row.only}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <span sx={styles.badge}>{row.only} only</span>
                      )
                    ) : null}
                  </th>
                  {overview
                    ? frameworks.map((name) => {
                        const mine = columns.filter(
                          (column) => column.framework === name
                        )
                        const on = mine.filter((column) =>
                          row.pages.has(column.id)
                        )
                        const partial = on.length > 0 && on.length < mine.length
                        const said =
                          on.length === 0
                            ? `Not on ${capital(name)}`
                            : `On ${capital(name)} with ${on
                                .map((column) => column.base)
                                .join(", ")}${
                                partial
                                  ? `; not with ${mine
                                      .filter((column) => !on.includes(column))
                                      .map((column) => column.base)
                                      .join(", ")}`
                                  : ""
                              }`
                        return (
                          <td key={name} sx={[styles.cell, last]} title={said}>
                            <span
                              sx={[
                                styles.cover,
                                partial ? styles.coverPartial : null,
                              ]}
                            >
                              <span sx={styles.segments} aria-hidden="true">
                                {mine.map((column) => (
                                  <span
                                    key={column.id}
                                    sx={[
                                      styles.segment,
                                      row.pages.has(column.id)
                                        ? styles.segmentOn
                                        : null,
                                      row.pages.has(column.id) && partial
                                        ? styles.segmentOnPartial
                                        : null,
                                    ]}
                                  />
                                ))}
                              </span>
                              <span aria-hidden="true">
                                {on.length === 0
                                  ? "none"
                                  : `${on.length} of ${mine.length}`}
                              </span>
                              <span sx={styles.hidden}>{said}</span>
                            </span>
                          </td>
                        )
                      })
                    : shown.map((column) => {
                        const href = row.pages.get(column.id)
                        const on = `${capital(column.framework)} with ${column.base}`
                        return (
                          <td key={column.id} sx={[styles.cell, last]}>
                            {href && linked ? (
                              <Link
                                href={href}
                                sx={styles.yes}
                                title={`${row.title} on ${on}`}
                                aria-label={`${row.title} on ${on}`}
                              >
                                <Icon icon={Tick02Icon} size="0.875rem" />
                              </Link>
                            ) : href ? (
                              <span sx={styles.yes}>
                                <Icon icon={Tick02Icon} size="0.875rem" />
                                <span sx={styles.hidden}>On {on}</span>
                              </span>
                            ) : (
                              <span sx={styles.no}>
                                <span aria-hidden="true">–</span>
                                <span sx={styles.hidden}>Not on {on}</span>
                              </span>
                            )}
                          </td>
                        )
                      })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible.length ? null : (
          <p sx={styles.empty}>
            Every component is on each of these libraries.
          </p>
        )}
      </div>

      <div sx={styles.legend}>
        {overview ? (
          <span>
            A mark is one of the framework's libraries, filled where the
            component has a page. Press a framework's name for its libraries by
            name.
          </span>
        ) : (
          <>
            <span sx={styles.legendItem}>
              <Icon icon={Tick02Icon} size="0.875rem" /> Has a page there: press
              it to open it
            </span>
            <span sx={styles.legendItem}>
              <span aria-hidden="true">–</span> Not on that library
            </span>
          </>
        )}
        {owners.size === 1 && exclusive[0]?.onlyMark ? (
          <span sx={styles.legendItem}>
            <span sx={styles.legendMark} aria-hidden>
              <BaseLogo base={exclusive[0].onlyMark as Base} />
            </span>
            After a name: only on {exclusive[0].only}
          </span>
        ) : null}
      </div>
    </div>
  )
}
