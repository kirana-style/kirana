import { lazy, Suspense } from "react"
import { css } from "@kirana-style/core"

import { Tabs, TabsContent } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "@workspace/docs-ui/kit/switch.tsx"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { theme } from "@workspace/docs-ui/kit/theme"
import { field, pane, wayOf } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  fontSize,
  lineHeight,
} from "@workspace/docs-ui/kit/typography"

import { EXAMPLES } from "@/generated/examples.gen"

const modules = import.meta.glob<{ default: React.ComponentType }>(
  "../../examples/*.tsx"
)

const previews: Record<string, React.ComponentType> = Object.fromEntries(
  Object.entries(modules).map(([path, load]) => [path, lazy(load)])
)

const styles = {
  // The code block's frame: a muted card holding the tabs, and one rounded
  // panel inside it for whatever the chosen tab shows.
  root: css({
    marginBlockEnd: spacing[6],
  }),
  tabs: css({ gap: spacing[2] }),
  // The switch, then what it shows on a quiet tile under it.
  bar: css({ overflowX: "auto", scrollbarWidth: "none" }),
  panel: css({
    overflow: "hidden",
    borderRadius: "0.875rem",
    backgroundColor: theme.muted,
  }),
  // The live piece stands on a pane in front of a field of colour, as every figure on the site.
  previewField: css({
    display: "grid",
    placeItems: "center",
    minHeight: "12rem",
    padding: { base: spacing[5], [breakpoint.md]: spacing[10] },
    borderRadius: "0.875rem",
  }),
  preview: css({
    display: "flex",
    minWidth: 0,
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: { base: spacing[5], [breakpoint.md]: spacing[8] },
    borderRadius: "0.875rem",
  }),
  pane: css({ overflow: "auto", maxHeight: "26rem", scrollbarWidth: "thin" }),
  code: css({
    margin: 0,
    paddingInline: spacing[4],
    paddingBlock: spacing["3.5"],
    fontFamily: fontFamily.mono,
    fontSize: "0.8125rem",
    lineHeight: "1.6",
    tabSize: 2,
  }),
  classes: css({
    display: "flex",
    flexWrap: "wrap",
    gap: spacing[2],
    padding: spacing[4],
    fontFamily: fontFamily.mono,
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
  }),
  className: css({
    borderRadius: "0.375rem",
    backgroundColor: theme.background,
    paddingInline: spacing[2],
    paddingBlock: "0.125rem",
    color: theme.mutedForeground,
  }),
  note: css({
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: theme.border,
    paddingInline: spacing[4],
    paddingBlock: spacing[2],
    fontSize: fontSize.xs,
    lineHeight: lineHeight.xs,
    color: theme.mutedForeground,
  }),
}

/** An example's component, running; loaded on demand. */
export function ExamplePreview({ name }: { name: string }) {
  const Preview = previews[`../../examples/${name}.tsx`]
  if (!Preview) return <p>no example named {JSON.stringify(name)}</p>
  return (
    <Suspense fallback={<Skeleton />}>
      <Preview />
    </Suspense>
  )
}

/**
 * A documentation example: the component running, its source, and the CSS the
 * compiler produced from that exact file.
 *
 * Nothing here is written by hand. The source is the file; the CSS and the class
 * list come from `scripts/generate-examples.ts`, which runs the compiler.
 */
export function Example({ name }: { name: string }) {
  const example = EXAMPLES[name]
  if (!example) return <p>no example named {JSON.stringify(name)}</p>

  return (
    <div sx={styles.root} data-slot="example">
      <Tabs defaultValue="preview" sx={styles.tabs}>
        <div sx={styles.bar}>
          <SwitchList>
            <SwitchTab value="preview">Preview</SwitchTab>
            <SwitchTab value="source">Source</SwitchTab>
            <SwitchTab value="css">CSS</SwitchTab>
            <SwitchTab value="classes">
              Classes ({example.classNames.length})
            </SwitchTab>
          </SwitchList>
        </div>
        <TabsContent value="preview">
          <div sx={[field.base, wayOf(name), styles.previewField]}>
            <div sx={[pane, styles.preview]}>
              <ExamplePreview name={name} />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="source">
          <div sx={styles.panel}>
            <div sx={styles.pane}>
              <pre sx={styles.code} data-slot="code-block-source">
                <code
                  dangerouslySetInnerHTML={{ __html: example.sourceHtml }}
                />
              </pre>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="css">
          <div sx={styles.panel}>
            <div sx={styles.pane}>
              <pre sx={styles.code} data-slot="code-block-source">
                <code dangerouslySetInnerHTML={{ __html: example.cssHtml }} />
              </pre>
            </div>
            <p sx={styles.note}>
              Compiled from the file above by the compiler in this repository.
            </p>
          </div>
        </TabsContent>
        <TabsContent value="classes">
          <div sx={styles.panel}>
            <div sx={styles.classes}>
              {example.classNames.map((className) => (
                <span key={className} sx={styles.className}>
                  .{className}
                </span>
              ))}
            </div>
            <p sx={styles.note}>
              One class per declaration. Names are hashed from the property and
              the value, so two modules that write the same declaration share a
              class.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
