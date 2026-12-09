/**
 * The chat runtime's switch, in the row of the page's bases (`frameworks.tsx`) on a page that
 * shows a chat demo, drawn as those bases are, and `<!-- ::start:runtime tanstack-ai -->` …
 * `<!-- ::end:runtime -->`: a page's text for one runtime, shown when the reader has chosen it
 * (`runtime.ts`). Every block stays in the page, the others hidden, so search and the page's
 * markdown twin read all of them.
 */
import type { ReactNode } from "react"
import { css } from "@kirana-style/core"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { Tabs } from "@workspace/ui/components/tabs"
import { SwitchList, SwitchTab } from "../kit/switch.tsx"
import { RUNTIMES, chooseRuntime, useRuntime } from "../runtime"
import type { Runtime } from "../runtime"

const styles = {
  root: css({ flexShrink: 0 }),
}

export function RuntimePicker({ sx }: { sx?: Sx }) {
  const runtime = useRuntime()
  return (
    <Tabs
      value={runtime}
      onValueChange={(value) => chooseRuntime(value as Runtime)}
      sx={[styles.root, sx]}
      data-slot="runtime-picker"
    >
      <SwitchList aria-label="Chat runtime">
        {RUNTIMES.map((each) => (
          <SwitchTab key={each.id} value={each.id}>
            {each.label}
          </SwitchTab>
        ))}
      </SwitchList>
    </Tabs>
  )
}

export function MarkdownRuntime({
  name,
  children,
}: {
  name?: string
  children?: ReactNode
}) {
  const runtime = useRuntime()
  return (
    <div
      data-slot="runtime-block"
      data-runtime={name}
      hidden={name !== runtime}
    >
      {children}
    </div>
  )
}
