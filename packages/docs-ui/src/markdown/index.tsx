import { Children, Suspense, createContext, lazy, use } from "react"
import { css } from "@kirana-style/core"
import type { MarkdownComponents } from "@tanstack/markdown/react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { Separator } from "@workspace/ui/components/separator"
import { alpha, radius, theme } from "../kit/theme"
import { spacing, breakpoint } from "../kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
  letterSpacing,
  lineHeight,
  textLeading,
  textSize,
} from "../kit/typography"
import { accent, tint } from "../accent.ts"
import { DOCS_CHROME } from "../chrome.ts"
import { PageContext } from "../page-context.ts"
import { useDocs } from "../provider.tsx"
import { Anatomy } from "./anatomy.tsx"
import { Callout, InCallout } from "./callout.tsx"
import { PrimitiveDemo } from "./primitive-demo.tsx"
import { MarkdownRuntime } from "./runtime.tsx"
import { PropsTable } from "./props-table.tsx"
import { ComponentsList } from "./components-list.tsx"
import { SectionCards } from "./section-cards.tsx"
import { MarkdownFigure } from "./figure.tsx"
import { CodeBlock } from "./code-block.tsx"
import type { CodeBlockProps } from "./code-block.tsx"
import { createCommentComponent } from "./comment-component.tsx"
import type { CommentRegistry } from "./comment-component.tsx"
import { InstallTabs } from "./install-tabs.tsx"
import { ComponentCode } from "./component-code.tsx"
import { DemoSource } from "./demo-source.tsx"
import { Installation } from "./installation.tsx"
import { MarkdownFrameworks } from "./frameworks.tsx"
import { MarkdownPreview } from "./preview.tsx"
import { MarkdownPicker, MarkdownTabPanel, MarkdownTabs } from "./tabs.tsx"

// The components' table loads with the one page that draws it, so the others do not carry it.
const LazyComponentsMatrix = lazy(() =>
  import("./components-matrix.tsx").then((module) => ({
    default: module.ComponentsMatrix,
  }))
)
function ComponentsMatrix(props: { section?: string }) {
  return (
    <Suspense>
      <LazyComponentsMatrix {...props} />
    </Suspense>
  )
}

/** Where a linked heading lands: under the docs chrome (or the site header), with room above it. */
const ANCHOR = `calc(${DOCS_CHROME} + ${spacing[4]})`

const styles = {
  // shadcn/ui's docs title: `text-3xl font-semibold tracking-tight xl:text-4xl`.
  h1: css({
    fontFamily: fontFamily.heading,
    fontSize: { base: fontSize["3xl"], [breakpoint.xl]: fontSize["4xl"] },
    lineHeight: { base: lineHeight["3xl"], [breakpoint.xl]: lineHeight["4xl"] },
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.03em",
    marginBlockEnd: spacing[4],
    scrollMarginBlockStart: ANCHOR,
  }),
  lede: css({
    marginBlockEnd: spacing[8],
    fontSize: textSize.lede,
    lineHeight: textLeading.lede,
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  // shadcn/ui's docs section heading: `text-xl font-medium tracking-tight`.
  h2: css({
    fontFamily: fontFamily.heading,
    fontSize: fontSize.xl,
    lineHeight: lineHeight.xl,
    fontWeight: fontWeight.medium,
    letterSpacing: letterSpacing.tight,
    marginBlockStart: spacing[12],
    marginBlockEnd: spacing[3],
    scrollMarginBlockStart: ANCHOR,
  }),
  step: css({ display: "flex", alignItems: "center", gap: spacing[3] }),
  stepNumber: css({
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: spacing[8],
    height: spacing[8],
    borderRadius: radius.full,
    backgroundColor: tint(14),
    color: accent.base,
    fontFamily: fontFamily.mono,
    fontSize: fontSize.sm,
    lineHeight: "1",
    fontWeight: fontWeight.semibold,
  }),
  // shadcn/ui's `<Steps>` as its guides set it (`className="mb-0 pt-2"`): `[counter-reset:step]
  // md:ml-4 md:border-l md:pl-8`, each h3 in it a step whose number sits in a disc on the line.
  steps: css({
    counterReset: "step",
    paddingBlockStart: spacing[2],
    marginInlineStart: { base: 0, [breakpoint.md]: spacing[4] },
    paddingInlineStart: { base: 0, [breakpoint.md]: spacing[8] },
    borderInlineStartWidth: { base: 0, [breakpoint.md]: "1px" },
    borderInlineStartStyle: "solid",
    borderInlineStartColor: theme.border,
  }),
  stepHeading: css({ position: "relative", counterIncrement: "step" }),
  // `.step:before`: `absolute size-9 rounded-full border-4 border-background bg-muted font-mono
  // text-base font-medium ml-[-50px] mt-[-4px]`, with the step's number.
  stepDisc: css({
    position: "absolute",
    insetInlineStart: "-50px",
    marginBlockStart: "-4px",
    display: { base: "none", [breakpoint.md]: "inline-flex" },
    alignItems: "center",
    justifyContent: "center",
    width: spacing[9],
    height: spacing[9],
    borderRadius: radius.full,
    borderWidth: "4px",
    borderStyle: "solid",
    borderColor: theme.background,
    backgroundColor: theme.muted,
    fontFamily: fontFamily.mono,
    fontSize: fontSize.base,
    lineHeight: "1",
    fontWeight: fontWeight.medium,
    "::before": { content: "counter(step)" },
  }),
  // shadcn/ui's heading anchor: the heading links to itself, underlined on hover with a `#` after it.
  anchor: css({ color: "inherit", textDecorationLine: "none" }),
  anchorText: css({
    textDecorationLine: { base: "none", ":is(a:hover > *)": "underline" },
    textUnderlineOffset: "4px",
  }),
  anchorMark: css({
    marginInlineStart: spacing[2],
    color: theme.mutedForeground,
    opacity: { base: 0, ":is(a:hover > *)": 1 },
  }),
  h3: css({
    fontSize: fontSize.lg,
    lineHeight: lineHeight.lg,
    fontWeight: fontWeight.medium,
    marginBlockStart: spacing[8],
    marginBlockEnd: spacing[2],
    scrollMarginBlockStart: ANCHOR,
  }),
  h4: css({
    fontSize: fontSize.base,
    lineHeight: lineHeight.base,
    fontWeight: fontWeight.semibold,
    marginBlockStart: spacing[6],
    marginBlockEnd: spacing[2],
    scrollMarginBlockStart: ANCHOR,
  }),
  p: css({
    marginBlockEnd: spacing[4],
    fontSize: fontSize.base,
    lineHeight: "1.75",
    color: theme.foreground,
  }),
  // In a callout, the alert's `text-sm` and `[&_p]:leading-relaxed`, in its colour.
  pCallout: css({
    marginBlockEnd: { "*": null, base: spacing[2], ":last-child": "0" },
    fontSize: { "*": null, base: "inherit" },
    lineHeight: { "*": null, base: "1.625" },
    color: { "*": null, base: "inherit" },
  }),
  // Dashed underline in the text colour; the section's accent on hover.
  a: css({
    fontWeight: fontWeight.medium,
    color: { base: theme.foreground, ":hover": accent.base },
    textDecorationLine: "underline",
    textDecorationThickness: "1px",
    textUnderlineOffset: "4px",
    textDecorationColor: { base: theme.border, ":hover": accent.base },
    transitionProperty: "color, text-decoration-color",
    transitionDuration: "150ms",
  }),
  list: css({
    marginBlockEnd: spacing[4],
    display: "grid",
    // One column that may shrink below its content, so a long item wraps instead of widening
    // the page on a phone.
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: spacing[2],
    paddingInlineStart: spacing[6],
    lineHeight: "1.75",
  }),
  ul: css({ listStyleType: "disc" }),
  ol: css({ listStyleType: "decimal" }),
  li: css({ paddingInlineStart: spacing[1] }),
  code: css({
    borderRadius: radius.sm,
    backgroundColor: alpha.muted50,
    paddingInline: spacing[1],
    paddingBlock: "0.125rem",
    fontFamily: fontFamily.mono,
    fontSize: "0.875em",
    color: theme.foreground,
    // A long string or path breaks rather than pushing a phone's page sideways.
    overflowWrap: "anywhere",
  }),
  codeCell: css({ whiteSpace: "nowrap" }),
  blockquote: css({
    marginBlockEnd: spacing[4],
    borderInlineStartWidth: "2px",
    borderInlineStartStyle: "solid",
    borderInlineStartColor: theme.border,
    paddingInlineStart: spacing[4],
    color: theme.mutedForeground,
  }),
  // A logo and its name are one label: "TanStack Start" never breaks under its logo.
  aIcon: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing["1.5"],
    whiteSpace: "nowrap",
  }),
  // Prose tables wrap: the kit's cells stay on one line, which suits data
  // grids and makes a sentence-long cell scroll the table sideways.
  prose: css({ whiteSpace: "normal", verticalAlign: "top" }),
  cell: css({
    paddingBlock: spacing["2.5"],
    lineHeight: "1.6",
    // Not `anywhere`: that lets the table shrink by breaking inside words ("Turb opac k") where
    // the wrapper should scroll it sideways on a phone.
    overflowWrap: "break-word",
  }),
  table: css({ marginBlockEnd: spacing[6], overflowX: "auto" }),
  separator: css({ marginBlock: spacing[8] }),
  image: css({
    borderRadius: radius.md,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: theme.border,
  }),
}

// Written out rather than built from `h${level}`: a tag held in a variable is a
// component to JSX, so `sx` would ride along as an unknown prop and be dropped.
/** The page title, and on a docs page its description as the lede under it. */
function H1(props: React.ComponentProps<"h1">) {
  const page = use(PageContext)
  return (
    <>
      <h1 {...props} sx={styles.h1} />
      {page?.description ? <p sx={styles.lede}>{page.description}</p> : null}
    </>
  )
}
/** A heading's text as a link to itself, as shadcn/ui's `HeadingAnchor`; plain without an id. */
function HeadingAnchor({
  id,
  children,
}: {
  id?: string
  children: React.ReactNode
}) {
  if (!id) return children
  return (
    <a href={`#${id}`} sx={styles.anchor}>
      <span sx={styles.anchorText}>{children}</span>
      <span aria-hidden="true" sx={styles.anchorMark}>
        #
      </span>
    </a>
  )
}

/** A numbered heading ("2. Add the plugin") is a step. */
const STEP = /^(\d+)\.\s+/

/**
 * An h2. A step (every install guide numbers its own) sets its number in a marker in the tab's
 * hue, as the install explorer does, so a guide reads as a sequence at a glance.
 */
function H2({ children, ...props }: React.ComponentProps<"h2">) {
  // The renderer passes the text as a nested array beside the anchor slot; flatten it.
  const parts = Children.toArray(children)
  const first = parts[0]
  const step = typeof first === "string" ? STEP.exec(first) : null
  if (!step)
    return (
      <h2 {...props} sx={styles.h2}>
        <HeadingAnchor id={props.id}>{children}</HeadingAnchor>
      </h2>
    )
  return (
    <h2 {...props} sx={[styles.h2, styles.step]}>
      <span sx={styles.stepNumber}>{step[1]}</span>
      <HeadingAnchor id={props.id}>
        {(first as string).slice(step[0].length)}
        {parts.slice(1)}
      </HeadingAnchor>
    </h2>
  )
}
/** Set inside `<!-- ::start:steps -->`, where every h3 is a numbered step. */
const InSteps = createContext(false)

/** `<!-- ::start:steps -->` … `<!-- ::end:steps -->`: shadcn/ui's `<Steps>`. */
function MarkdownSteps({ children }: { children?: React.ReactNode }) {
  return (
    <InSteps value>
      <div sx={styles.steps} data-slot="steps">
        {children}
      </div>
    </InSteps>
  )
}

function H3({ children, ...props }: React.ComponentProps<"h3">) {
  const step = use(InSteps)
  return (
    <h3 {...props} sx={[styles.h3, step ? styles.stepHeading : null]}>
      {step ? <span aria-hidden="true" sx={styles.stepDisc} /> : null}
      <HeadingAnchor id={props.id}>{children}</HeadingAnchor>
    </h3>
  )
}
const H4 = ({ children, ...props }: React.ComponentProps<"h4">) => (
  <h4 {...props} sx={styles.h4}>
    <HeadingAnchor id={props.id}>{children}</HeadingAnchor>
  </h4>
)

/** Set inside table cells, where a link to a page with a logo shows it. */
const InCell = createContext(false)

/**
 * Inline code, highlighted at build time in the language its text looks like. In a table cell it
 * keeps to one line: a name such as `next-webpack` never breaks at its hyphen.
 */
function InlineCode({ html }: { html: string }) {
  return (
    <code
      sx={[styles.code, use(InCell) ? styles.codeCell : null]}
      data-slot="code-inline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

/** A markdown link, for an embed that writes a sentence the way the page's own prose does. */
export function MarkdownLink({
  href = "",
  children,
  ...props
}: React.ComponentProps<"a">) {
  const { Link, pageIcon } = useDocs()
  const icon = use(InCell) ? pageIcon?.(href.split("#")[0]!) : null
  return (
    <Link {...props} href={href} sx={[styles.a, icon ? styles.aIcon : null]}>
      {icon}
      {children}
    </Link>
  )
}

/**
 * What every markdown tag renders as. Keyed by emitted tag name — `a`, not the
 * AST's `link` — plus the `md-*` tags docs-core's build-time extensions emit.
 * `components` adds the app's own comment components to the built-in `install`.
 */
export function createMarkdownComponents(
  components: CommentRegistry = {},
  /** Replaces the code block, to add variants the site draws itself (`editor`). */
  code?: React.ComponentType<CodeBlockProps>
): MarkdownComponents {
  return {
    ...base,
    ...(code ? { "md-code": code } : {}),
    "md-comment-component": createCommentComponent({
      install: InstallTabs as CommentRegistry[string],
      preview: MarkdownPreview as CommentRegistry[string],
      frameworks: MarkdownFrameworks as CommentRegistry[string],
      "component-code": ComponentCode as CommentRegistry[string],
      "demo-source": DemoSource as CommentRegistry[string],
      installation: Installation as CommentRegistry[string],
      tabs: MarkdownTabs as unknown as CommentRegistry[string],
      picker: MarkdownPicker as unknown as CommentRegistry[string],
      steps: MarkdownSteps as unknown as CommentRegistry[string],
      figure: MarkdownFigure as CommentRegistry[string],
      "components-list": ComponentsList as CommentRegistry[string],
      "components-matrix":
        ComponentsMatrix as unknown as CommentRegistry[string],
      "section-cards": SectionCards as CommentRegistry[string],
      anatomy: Anatomy as CommentRegistry[string],
      props: PropsTable as CommentRegistry[string],
      "primitive-demo": PrimitiveDemo as unknown as CommentRegistry[string],
      runtime: MarkdownRuntime as unknown as CommentRegistry[string],
      ...components,
    }),
  }
}

/** A markdown paragraph, for an embed that writes prose the way the page's own prose does. */
export function MarkdownParagraph(props: React.ComponentProps<"p">) {
  return (
    <p {...props} sx={[styles.p, use(InCallout) ? styles.pCallout : null]} />
  )
}

const base: MarkdownComponents = {
  h1: H1,
  h2: H2,
  h3: H3,
  h4: H4,
  p: MarkdownParagraph,
  a: MarkdownLink,
  ul: (props) => <ul {...props} sx={[styles.list, styles.ul]} />,
  ol: (props) => <ol {...props} sx={[styles.list, styles.ol]} />,
  li: (props) => <li {...props} sx={styles.li} />,
  code: (props) => <code {...props} sx={styles.code} />,
  "md-inline-code": InlineCode,
  blockquote: (props) => <blockquote {...props} sx={styles.blockquote} />,
  img: (props) => <img {...props} sx={styles.image} />,
  hr: () => <Separator sx={styles.separator} />,
  table: ({ children, ...props }) => (
    <div sx={styles.table}>
      <Table {...props}>{children}</Table>
    </div>
  ),
  thead: TableHeader,
  tbody: TableBody,
  tr: TableRow,
  th: (props) => <TableHead {...props} sx={styles.prose} />,
  td: (props) => (
    <InCell value>
      <TableCell {...props} sx={[styles.prose, styles.cell]} />
    </InCell>
  ),
  "md-code": CodeBlock,
  // A callout's title is plain text from the `> [!NOTE] Title` line; its `code` spans are set
  // as the body's are. A line that names no title gets its kind's name from the parser, which
  // shadcn/ui's callouts do not show.
  "md-callout": ({ title, ...props }: React.ComponentProps<typeof Callout>) => (
    <Callout
      {...props}
      title={
        typeof title === "string" && title.toLowerCase() === props.kind
          ? undefined
          : typeof title === "string"
            ? title.split("`").map((part, index) =>
                index % 2 === 1 ? (
                  <code key={index} sx={styles.code}>
                    {part}
                  </code>
                ) : (
                  part
                )
              )
            : title
      }
    />
  ),
  "md-tab-panel": MarkdownTabPanel,
}
