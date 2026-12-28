/**
 * A page's Markdown on this site, in the docs and on the blog: the parts installed from the Kirana
 * Docs registry in the site's colours, plus the pages' own embeds (live examples and the
 * generated reference tables).
 */
import type { ComponentProps } from "react"
import { DocsDocument } from "@kirana-docs/react/document"
import type { Directives } from "@kirana-docs/react/document"
import { css } from "@kirana-style/core"

import { accent, tint } from "@/design/accent.ts"
import { cardsDirectives } from "@workspace/ui/components/docs/cards"
import { detailsDirectives } from "@workspace/ui/components/docs/details"
import { fileTreeDirectives } from "@workspace/ui/components/docs/file-tree"
import { tabsComponents } from "@workspace/ui/components/docs/markdown-tabs"
import {
  ProseLook,
  proseComponents,
  proseDirectives,
} from "@workspace/ui/components/docs/prose"
import type { ProseLookProps } from "@workspace/ui/components/docs/prose"

import { SiteCallout } from "./callout"
import { SiteInstallTabs, SiteTabs } from "./tabs"
import { DocsShortcuts } from "./shortcuts"
import { DiagnosticsFigure } from "./diagnostics-figure"
import { DiagnosticsTable } from "./diagnostics-table"
import { Example } from "./example"
import {
  CodemodFigure,
  ConformanceFigure,
  DesignSystemFigure,
  LayersFigure,
  LibraryFigure,
  MergeFigure,
  RelationFigure,
  PipelineFigure,
  PrecedenceFigure,
  ConditionsFigure,
  DynamicFigure,
  ThemesFigure,
  ThemeFlowFigure,
  ExternalFigure,
  TraceFigure,
  StylexFigure,
  LintFigure,
  ClassNameFigure,
  MentalModelFigure,
  HabitsFigure,
} from "./figures"
import { EditorScene, EditorShowcase } from "@/components/home/editor"
import { pageIcon } from "@/components/site/brands"
import { EditorBanner } from "@/components/site/editor-banner"
import { InstallExplorer } from "@/components/site/install-explorer"
import { NpmStatus } from "./npm-status"
import { ProductTable } from "@/components/site/product-table"
import { RoadmapOverview } from "./roadmap"
import { Benchmarks } from "./benchmarks"
import { SiteCodeBlock } from "@/components/site/editor-window"
import { FrameworkGrid, GuideGrid } from "./frameworks"
import { EditorGrid, LintRuleGrid, LinterGrid } from "./tooling"
import { PackageTable } from "./package-table"

const styles = {
  // A step's number and a link under the pointer take the accent of the tab the page is in.
  number: css({ backgroundColor: tint(14), color: accent.base }),
  link: css({
    color: { ":hover": accent.base },
    textDecorationColor: { ":hover": accent.base },
    transitionProperty: "color, text-decoration-color",
  }),
}

const LOOK: ProseLookProps = {
  numberSx: styles.number,
  linkSx: styles.link,
  pageIcon,
  Callout: SiteCallout,
}

const components = {
  ...proseComponents,
  ...tabsComponents,
  "md-code": SiteCodeBlock,
}

const directives: Directives = {
  ...proseDirectives,
  ...cardsDirectives,
  ...detailsDirectives,
  ...fileTreeDirectives,
  install: SiteInstallTabs,
  tabs: SiteTabs,
  example: Example,
  diagnostics: DiagnosticsTable,
  "diagnostics-figure": DiagnosticsFigure,
  packages: PackageTable,
  frameworks: FrameworkGrid,
  guides: GuideGrid,
  "figure-codemod": CodemodFigure,
  "figure-stylex": StylexFigure,
  "figure-conformance": ConformanceFigure,
  "figure-layers": LayersFigure,
  "figure-design-system": DesignSystemFigure,
  "figure-library": LibraryFigure,
  "figure-merge": MergeFigure,
  "figure-relation": RelationFigure,
  "docs-shortcuts": DocsShortcuts,
  "install-explorer": InstallExplorer,
  "npm-status": NpmStatus,
  roadmap: RoadmapOverview,
  products: ProductTable,
  benchmarks: Benchmarks,
  "figure-pipeline": PipelineFigure,
  "figure-precedence": PrecedenceFigure,
  "figure-conditions": ConditionsFigure,
  "figure-dynamic": DynamicFigure,
  "figure-themes": ThemesFigure,
  "figure-theme-flow": ThemeFlowFigure,
  "figure-external": ExternalFigure,
  "figure-trace": TraceFigure,
  "figure-lint": LintFigure,
  "figure-class-name": ClassNameFigure,
  "figure-mental-model": MentalModelFigure,
  "figure-habits": HabitsFigure,
  editors: EditorGrid,
  linters: LinterGrid,
  "lint-rules": LintRuleGrid,
  "figure-editor": EditorScene,
  "editor-banner": EditorBanner,
  "editor-showcase": () => <EditorShowcase compact />,
}

/** A page's parsed Markdown, drawn; `page` on a docs page, whose description goes under its title. */
export function SiteDocument(
  props: Pick<ComponentProps<typeof DocsDocument>, "document" | "page">
) {
  return (
    <ProseLook value={LOOK}>
      <DocsDocument
        {...props}
        components={components}
        directives={directives}
      />
    </ProseLook>
  )
}
