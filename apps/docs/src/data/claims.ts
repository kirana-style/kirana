/**
 * What the product pages say about Kirana in lists: then and now, the three promises and the
 * features behind them, and the frameworks with a guide. Each item links to the page that shows it.
 */
import { RUNTIME_SIZE } from "@/data/benchmarks"
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon"
import Bug01Icon from "@hugeicons/core-free-icons/Bug01Icon"
import CpuIcon from "@hugeicons/core-free-icons/CpuIcon"
import DashboardSpeed01Icon from "@hugeicons/core-free-icons/DashboardSpeed01Icon"
import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon"
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon"
import Moon02Icon from "@hugeicons/core-free-icons/Moon02Icon"
import Route01Icon from "@hugeicons/core-free-icons/Route01Icon"
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon"
import Target02Icon from "@hugeicons/core-free-icons/Target02Icon"
import TextIcon from "@hugeicons/core-free-icons/TextIcon"

import { FRAMEWORK_GUIDES, GUIDE_GROUPS } from "@/data/frameworks"
import type { GuideGroup } from "@/data/frameworks"
import { DIAGNOSTICS } from "@/generated/diagnostics.gen"

type IconData = typeof Target02Icon

type Linked = { title: string; text: string; href: string }
type WithIcon = Linked & { icon: IconData }

/** Runtime CSS-in-JS against Kirana, one row per complaint. `/docs/start/why-kirana` sources each. */
export const THEN_AND_NOW: { before: string; after: string }[] = [
  {
    before: "Styles serialised and injected while rendering",
    after: "Styles compiled to a stylesheet at build time",
  },
  {
    before: "A styling library shipped to every user",
    after: `Nothing for static styles; under ${RUNTIME_SIZE} for runtime values`,
  },
  {
    before: "Server rendering collects styles into the HTML",
    after: "A CSS file, linked like any other",
  },
  {
    before: "Insertion order decides which rule wins",
    after: "One stated precedence ladder, and a tool that explains it",
  },
]

export const PILLARS: WithIcon[] = [
  {
    icon: Target02Icon,
    title: "Predictable",
    text: "You can tell which style wins, and the compiler tells you when you cannot.",
    href: "/docs/styling/precedence",
  },
  {
    icon: TextIcon,
    title: "Readable",
    text: "Properties and values, with conditions inside the value they change, not a class-name grammar.",
    href: "/docs/start/mental-model",
  },
  {
    icon: DashboardSpeed01Icon,
    title: "Proportional",
    text: "One class per declaration, shared across components. Work scales with your styles, not your dependency graph.",
    href: "/docs/building/output",
  },
]

export const FEATURES: WithIcon[] = [
  {
    icon: CpuIcon,
    title: "No runtime style engine",
    text: `A stylesheet and class names. The optional helper is under ${RUNTIME_SIZE}.`,
    href: "/docs/start/how-it-works",
  },
  {
    icon: SourceCodeIcon,
    title: "Typed styles",
    text: "Real CSS properties and values, checked by TypeScript.",
    href: "/docs/styling/styles",
  },
  {
    icon: Route01Icon,
    title: "Conditions in the value",
    text: "Hover, attributes, breakpoints and container queries, written where they apply.",
    href: "/docs/styling/conditions",
  },
  {
    icon: GitMergeIcon,
    title: "Per-entry merging",
    text: "A later style replaces the entries it names, and keeps the rest.",
    href: "/docs/styling/merging",
  },
  {
    icon: Moon02Icon,
    title: "light-dark() themes",
    text: "One pair per colour. No dark variant, no second stylesheet.",
    href: "/docs/tokens/themes-and-modes",
  },
  {
    icon: Alert02Icon,
    title: `${DIAGNOSTICS.length} diagnostics`,
    text: "Codes, stable names and help text for the mistakes that used to be silent.",
    href: "/docs/tooling/diagnostics",
  },
  {
    icon: Bug01Icon,
    title: "kirana-style trace",
    text: "Ask which declaration wins for a property, and which rule decided it.",
    href: "/docs/tooling/debugging",
  },
  {
    icon: Layers01Icon,
    title: "Layers you control",
    text: "Your reset stays below every Kirana rule. Nothing is emitted unlayered.",
    href: "/docs/config/layers",
  },
]

/**
 * The frameworks with an install guide, each built and checked on every change, by the group the
 * docs sidebar shows them in: frameworks, server frameworks, desktop and mobile apps.
 */
export const FRAMEWORK_GROUPS: { label: string; items: Linked[] }[] = (
  Object.keys(GUIDE_GROUPS) as GuideGroup[]
)
  .filter((group) => group !== "bundlers")
  .map((group) => ({
    label: GUIDE_GROUPS[group],
    items: FRAMEWORK_GUIDES.filter((guide) => guide.group === group).map(
      (guide) => ({ title: guide.title, text: guide.runsOn, href: guide.href })
    ),
  }))

/** Every framework of [`FRAMEWORK_GROUPS`], in their order. */
export const FRAMEWORKS: Linked[] = FRAMEWORK_GROUPS.flatMap(
  (group) => group.items
)
