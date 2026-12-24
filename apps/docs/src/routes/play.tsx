/**
 * The playground: an example's source and the CSS the compiler wrote for it, as two editor
 * windows in one window on the field, the examples a switch above it with what the chosen one came
 * to at the row's end. Both panes are build output (`generate-examples.ts`), read-only until
 * the compiler runs in the page.
 */
import { createFileRoute } from "@tanstack/react-router"
import { css } from "@kirana-style/core"

import { Tabs } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "@workspace/docs-ui/kit/switch.tsx"
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon"
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { theme } from "@workspace/docs-ui/kit/theme"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  fontWeight,
} from "@workspace/docs-ui/kit/typography"
import { field } from "@workspace/docs-ui/kit/bloom.ts"

import { DocsLink } from "@/components/docs-link"
import { QuickStart } from "@/components/site/cta"
import {
  EditorLines,
  EditorWindow,
  VSCODE,
} from "@/components/site/editor-window"
import { Page, PageHero, PageSection } from "@/components/site/page"
import { PLAYGROUND } from "@/data/links"
import { engine, examples } from "@/lib/compile"
import { pageHead } from "@/lib/page-head"

export const Route = createFileRoute("/play")({
  validateSearch: (search: Record<string, unknown>) => ({
    example: typeof search.example === "string" ? search.example : undefined,
  }),
  component: Play,
  head: () =>
    pageHead({
      title: "Playground · Kirana",
      description:
        "Pick an example: its source, the CSS Kirana's compiler wrote for it, and the classes it defines, all from the build of this site.",
      path: "/play",
      card: "play",
    }),
})

const UI_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", system-ui, Ubuntu, sans-serif'

const styles = {
  bench: css({
    display: "grid",
    gap: { base: spacing[4], [breakpoint.md]: spacing[5] },
  }),
  // The examples as a switch on the page, and what the chosen one came to at the row's end.
  above: css({
    display: "grid",
    alignItems: "center",
    columnGap: spacing[8],
    rowGap: spacing[3],
    // The switch may be wider than a phone: it scrolls inside its own column.
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "minmax(0, 1fr) auto",
    },
  }),
  picker: css({
    justifySelf: "start",
    maxWidth: "100%",
    overflowX: "auto",
    scrollbarWidth: "none",
    borderRadius: "0.625rem",
    fontFamily: fontFamily.mono,
  }),
  facts: css({
    display: "flex",
    flexWrap: "wrap",
    columnGap: spacing[6],
    rowGap: spacing[1],
    margin: 0,
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: theme.mutedForeground,
  }),
  fact: css({ display: "inline-flex", gap: spacing[2], margin: 0 }),
  factValue: css({ margin: 0, color: theme.foreground }),
  // One window on the field for both files: what was written, and what the compiler made of it.
  stage: css({
    padding: { base: spacing[3], [breakpoint.md]: spacing[10] },
    borderRadius: { base: "1.25rem", [breakpoint.md]: "1.75rem" },
  }),
  // What the page is, said plainly under the window: no box.
  note: css({
    display: "grid",
    alignItems: "baseline",
    gap: { base: spacing[2], [breakpoint.lg]: spacing[10] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 2fr) minmax(0, 3fr)",
    },
    marginBlockStart: { base: spacing[4], [breakpoint.md]: spacing[6] },
    paddingBlockStart: spacing[6],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: theme.border,
  }),
  noteTitle: css({
    margin: 0,
    fontSize: fontSize.xl,
    lineHeight: "1.35",
    fontWeight: fontWeight.medium,
    letterSpacing: "-0.015em",
    color: theme.foreground,
  }),
  noteText: css({
    margin: 0,
    fontSize: fontSize.base,
    lineHeight: "1.6",
    color: theme.mutedForeground,
    textWrap: "pretty",
  }),
  noteLink: css({
    color: theme.foreground,
    textDecorationLine: "underline",
    textDecorationColor: theme.border,
    textUnderlineOffset: "0.2em",
  }),
  windows: css({
    display: "grid",
    gap: { base: spacing[2], [breakpoint.md]: spacing[3] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "repeat(2, minmax(0, 1fr))",
    },
  }),
  scroll: css({
    maxHeight: "30rem",
    overflow: "auto",
    scrollbarWidth: "thin",
    scrollbarColor: "rgb(110 118 129 / 0.4) transparent",
  }),
  // VS Code's Problems panel: one row per diagnostic, under the source.
  problems: css({
    display: "grid",
    gap: "2px",
    paddingInline: spacing[3],
    paddingBlock: spacing[2],
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: VSCODE.border,
    fontFamily: UI_FONT,
    fontSize: "12px",
    color: VSCODE.foreground,
  }),
  problem: css({ display: "flex", gap: spacing[2], alignItems: "baseline" }),
  problemIcon: css({ flexShrink: 0, color: "#d29922", translate: "0 2px" }),
  problemWhere: css({ color: VSCODE.codeLens }),
  // VS Code's status bar: the counts, at the window's foot.
  status: css({
    display: "flex",
    flexWrap: "wrap",
    columnGap: spacing[4],
    paddingInline: spacing[3],
    paddingBlock: "3px",
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: VSCODE.border,
    backgroundColor: VSCODE.sidebar,
    fontFamily: UI_FONT,
    fontSize: "12px",
    color: VSCODE.codeLens,
  }),
  statusItem: css({
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
  }),
}

function Play() {
  const { example: selected } = Route.useSearch()
  const navigate = Route.useNavigate()
  const current = examples.find((item) => item.name === selected) ?? examples[0]

  return (
    <Page scene="turquoise-lake">
      <PageHero
        label="Playground"
        title="See what the compiler made"
        lede="Pick an example: its source, the CSS the compiler emitted for it, and the classes it defines."
        actions={<QuickStart href={PLAYGROUND}>Open the playground</QuickStart>}
      />
      <PageSection>
        <div sx={styles.bench}>
          <div sx={styles.above}>
            <Tabs
              value={current?.name}
              onValueChange={(name) =>
                void navigate({
                  search: { example: String(name) },
                  replace: true,
                })
              }
            >
              <div sx={styles.picker}>
                <SwitchList>
                  {examples.map((item) => (
                    <SwitchTab key={item.name} value={item.name}>
                      {item.name}
                    </SwitchTab>
                  ))}
                </SwitchList>
              </div>
            </Tabs>
            {current ? (
              <dl sx={styles.facts}>
                <div sx={styles.fact}>
                  <dt>classes</dt>
                  <dd sx={styles.factValue}>{current.classNames.length}</dd>
                </div>
                <div sx={styles.fact}>
                  <dt>diagnostics</dt>
                  <dd sx={styles.factValue}>{current.diagnostics.length}</dd>
                </div>
                <div sx={styles.fact}>
                  <dt>engine</dt>
                  <dd sx={styles.factValue}>{engine.id}</dd>
                </div>
              </dl>
            ) : null}
          </div>

          {current ? (
            <div
              sx={[field.base, field.citrus, styles.stage]}
              role="group"
              aria-label={`${current.name}.tsx and the CSS the compiler wrote for it`}
            >
              <div sx={styles.windows}>
                <EditorWindow file={`${current.name}.tsx`} path="src/examples">
                  <div sx={styles.scroll}>
                    <EditorLines html={current.sourceHtml} />
                  </div>
                  {current.diagnostics.length > 0 ? (
                    <div sx={styles.problems} aria-label="Problems">
                      {current.diagnostics.map((diagnostic) => (
                        <span
                          key={`${diagnostic.line}-${diagnostic.code}`}
                          sx={styles.problem}
                        >
                          <Icon
                            icon={Alert02Icon}
                            size="0.8125rem"
                            sx={styles.problemIcon}
                          />
                          <span>
                            {diagnostic.message}{" "}
                            <span sx={styles.problemWhere}>
                              kirana({diagnostic.name}) [Ln {diagnostic.line}]
                            </span>
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div sx={styles.status}>
                    <span sx={styles.statusItem}>
                      <Icon icon={CheckmarkCircle02Icon} size="0.75rem" />
                      {current.diagnostics.length} diagnostics
                    </span>
                    <span>TypeScript JSX</span>
                  </div>
                </EditorWindow>
                <EditorWindow file="kirana.css" path="dist">
                  <div sx={styles.scroll}>
                    <EditorLines html={current.cssHtml} />
                  </div>
                  <div sx={styles.status}>
                    <span>{current.classNames.length} classes</span>
                    <span>engine: {engine.id}</span>
                    <span>CSS</span>
                  </div>
                </EditorWindow>
              </div>
            </div>
          ) : null}

          <div sx={styles.note}>
            <h2 sx={styles.noteTitle}>
              These examples are compiled, not simulated
            </h2>
            <p sx={styles.noteText}>
              Each window was produced by the compiler in this repository when
              the site was built, so the source here is read-only. To write your
              own and compile it in the browser, with a released engine, use{" "}
              <DocsLink href={PLAYGROUND} sx={styles.noteLink}>
                the playground
              </DocsLink>
              .
            </p>
          </div>
        </div>
      </PageSection>
    </Page>
  )
}
