/**
 * Pick a framework, see its setup. The steps are read out of that framework's
 * own guide (its install line and its first two code blocks), so this can
 * never drift from the docs it links to.
 */
import { useEffect, useState } from "react"
import { css } from "@kirana-style/core"
import type { MarkdownDocument } from "@tanstack/markdown"

import { accent, tint } from "@workspace/docs-ui/accent.ts"
import { CodeBlock } from "@workspace/docs-ui/markdown/code-block.tsx"
import { InstallTabs } from "@workspace/docs-ui/markdown/install-tabs.tsx"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { radius, theme } from "@workspace/docs-ui/kit/theme"
import { duration, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  letterSpacing,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { LogoIcon, PAGE_LOGOS } from "@/components/site/brands"
import { More } from "@/components/page-section"

import { FRAMEWORK_GROUPS, FRAMEWORKS } from "@/data/claims"

type Node = {
  type: string
  value?: string
  name?: string
  attributes?: Record<string, string>
  properties?: Record<string, unknown>
  children?: Node[]
}

type Setup = {
  install?: { packages?: string; dev?: string }
  blocks: {
    /** The heading the block sits under, without its step number. */
    step: string
    code: { html: string; source: string; lang: string; file?: string }
  }[]
}

const text = (node: Node): string =>
  node.value ?? (node.children ?? []).map(text).join("")

/** The guide's install line and its first two code blocks that name a file. */
function readSetup(document: MarkdownDocument): Setup {
  const setup: Setup = { blocks: [] }
  let heading = ""
  const walk = (node: Node) => {
    if (node.type === "heading") heading = text(node).replace(/^\d+\.\s*/, "")
    if (node.type === "component" && node.name === "install" && !setup.install)
      setup.install = node.attributes ?? {}
    if (
      node.type === "component" &&
      node.name === "code" &&
      typeof node.properties?.file === "string" &&
      setup.blocks.length < 2
    )
      setup.blocks.push({
        step: heading,
        code: node.properties as Setup["blocks"][number]["code"],
      })
    for (const child of node.children ?? []) walk(child)
  }
  walk(document as unknown as Node)
  return setup
}

/**
 * The explorer sits in a docs column as often as across a page, so it measures itself: the list
 * of frameworks goes beside the steps only when there is room for both.
 */
const WIDE = "@container install-explorer (min-width: 56rem)"

const styles = {
  frame: css({
    containerType: "inline-size",
    containerName: "install-explorer",
    marginBlock: spacing[6],
  }),
  layout: css({
    display: "grid",
    gap: { base: spacing[6], [WIDE]: spacing[12] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [WIDE]: "17rem minmax(0, 1fr)",
    },
  }),
  // Beside the steps when the explorer is wide; otherwise a dropdown in its place.
  list: css({
    display: { base: "none", [WIDE]: "grid" },
    alignContent: "start",
    gap: spacing[1],
  }),
  dropdown: css({ display: { base: "block", [WIDE]: "none" } }),
  // A group's name above its frameworks in the list, in the docs sidebar's label voice.
  group: css({
    paddingInline: spacing[3],
    paddingBlockStart: spacing[4],
    paddingBlockEnd: spacing[1],
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    fontWeight: fontWeight.medium,
    letterSpacing: letterSpacing.wide,
    textTransform: "uppercase",
    color: theme.mutedForeground,
  }),
  trigger: css({ width: "100%", height: "2.75rem" }),
  pick: css({
    display: "flex",
    minWidth: 0,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    borderRadius: radius.lg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { base: "transparent", "[data-active]": theme.border },
    backgroundColor: {
      base: "transparent",
      ":hover": tint(6),
      "[data-active]": tint(10),
    },
    paddingInline: spacing[3],
    paddingBlock: spacing[2],
    textAlign: "start",
    cursor: "pointer",
    transitionProperty: "background-color, border-color",
    transitionDuration: duration[150],
  }),
  pickName: css({
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[2],
    whiteSpace: "nowrap",
  }),
  pickTitle: css({
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.medium,
    color: theme.foreground,
  }),
  pickText: css({
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    color: theme.mutedForeground,
  }),
  steps: css({ display: "grid", gap: spacing[2], minWidth: 0 }),
  step: css({
    display: "grid",
    gridTemplateColumns: "2rem minmax(0, 1fr)",
    columnGap: spacing[3],
  }),
  number: css({
    display: "grid",
    placeItems: "center",
    width: spacing[7],
    height: spacing[7],
    borderRadius: radius.full,
    backgroundColor: tint(14),
    color: accent.base,
    fontFamily: fontFamily.mono,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  }),
  rail: css({
    justifySelf: "center",
    width: "1px",
    marginBlock: spacing[1],
    backgroundColor: theme.border,
  }),
  stepTitle: css({
    alignSelf: "center",
    fontSize: fontSize.sm,
    lineHeight: lineHeight.sm,
    fontWeight: fontWeight.semibold,
  }),
  stepBody: css({ minWidth: 0, paddingBlockStart: spacing[3] }),
  foot: css({ display: "flex", flexWrap: "wrap", gap: spacing[5] }),
}

function Step({
  n,
  title,
  last,
  children,
}: {
  n: number
  title: string
  last?: boolean
  children: React.ReactNode
}) {
  return (
    <div sx={styles.step}>
      <span sx={styles.number}>{n}</span>
      <span sx={styles.stepTitle}>{title}</span>
      {last ? <span /> : <span sx={styles.rail} />}
      <div sx={styles.stepBody}>{children}</div>
    </div>
  )
}

/** A framework's logo and name, as the list, the dropdown and its items show it. */
function Framework({ href, title }: { href: string; title: string }) {
  return (
    <span sx={styles.pickName}>
      {PAGE_LOGOS[href] ? <LogoIcon logo={PAGE_LOGOS[href]!} /> : null}
      <span sx={styles.pickTitle}>{title}</span>
    </span>
  )
}

export function InstallExplorer() {
  const [href, setHref] = useState(FRAMEWORKS[0]!.href)
  const [setups, setSetups] = useState<Record<string, Setup>>({})
  const setup = setups[href]
  const framework = FRAMEWORKS.find((item) => item.href === href)!

  useEffect(() => {
    if (setups[href]) return
    let live = true
    // Imported when a framework is first asked for: the pages' module holds the docs' manifest,
    // which a blog post showing this explorer has no other use for.
    void import("@/lib/pages")
      .then(({ loadDocument }) => loadDocument(href))
      .then((document) => {
        if (live && document)
          setSetups((known) => ({ ...known, [href]: readSetup(document) }))
      })
    return () => {
      live = false
    }
  }, [href, setups])

  return (
    <div sx={styles.frame} data-slot="install-explorer">
      <div sx={styles.layout}>
        <div sx={styles.dropdown}>
          <Select
            value={href}
            onValueChange={(value) => {
              if (typeof value === "string") setHref(value)
            }}
          >
            <SelectTrigger sx={styles.trigger} aria-label="Framework">
              <Framework href={href} title={framework.title} />
            </SelectTrigger>
            <SelectContent>
              {FRAMEWORK_GROUPS.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.items.map((item) => (
                    <SelectItem key={item.href} value={item.href}>
                      <Framework href={item.href} title={item.title} />
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div sx={styles.list} role="tablist" aria-label="Framework">
          {FRAMEWORK_GROUPS.map((group) => [
            <span key={group.label} sx={styles.group} aria-hidden="true">
              {group.label}
            </span>,
            ...group.items.map((item) => (
              <button
                key={item.href}
                type="button"
                role="tab"
                aria-selected={item.href === href}
                data-active={item.href === href ? "" : undefined}
                sx={styles.pick}
                onClick={() => setHref(item.href)}
              >
                <Framework href={item.href} title={item.title} />
                <span sx={styles.pickText}>{item.text}</span>
              </button>
            )),
          ])}
        </div>
        <div sx={styles.steps} role="tabpanel" aria-label={framework.title}>
          {setup ? (
            <>
              {setup.install ? (
                <Step n={1} title="Install">
                  <InstallTabs {...setup.install} />
                </Step>
              ) : null}
              {setup.blocks.map((block, i) => (
                <Step
                  key={block.code.file}
                  n={i + (setup.install ? 2 : 1)}
                  title={block.step}
                  last={i === setup.blocks.length - 1}
                >
                  <CodeBlock {...block.code} />
                </Step>
              ))}
            </>
          ) : (
            <Skeleton sx={css({ height: "16rem" })} />
          )}
          <div sx={styles.foot}>
            <DocsLink href={href}>
              <More>The full {framework.title} guide</More>
            </DocsLink>
            <DocsLink href="/docs/integrations/bundlers">
              <More>Other bundlers</More>
            </DocsLink>
          </div>
        </div>
      </div>
    </div>
  )
}
