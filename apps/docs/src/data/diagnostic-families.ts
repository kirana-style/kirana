/**
 * An icon for each family the compiler groups its diagnostics in, so a reader finds a family by
 * its picture before its name. The families themselves come from the compiler's catalogue
 * (`generated/diagnostics.gen.ts`); one it adds later shows the fallback until it is named here.
 */
import AlertCircleIcon from "@hugeicons/core-free-icons/AlertCircleIcon"
import BracketsIcon from "@hugeicons/core-free-icons/BracketsIcon"
import ColorsIcon from "@hugeicons/core-free-icons/ColorsIcon"
import FlashIcon from "@hugeicons/core-free-icons/FlashIcon"
import FunctionIcon from "@hugeicons/core-free-icons/FunctionIcon"
import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon"
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon"
import Link01Icon from "@hugeicons/core-free-icons/Link01Icon"
import PencilEdit01Icon from "@hugeicons/core-free-icons/PencilEdit01Icon"
import Settings02Icon from "@hugeicons/core-free-icons/Settings02Icon"
import SlidersHorizontalIcon from "@hugeicons/core-free-icons/SlidersHorizontalIcon"

import type { IconProps } from "@workspace/docs-ui/kit/icon"

const ICONS: Record<string, IconProps["icon"]> = {
  Parsing: BracketsIcon,
  Evaluation: FunctionIcon,
  "Properties and values": SlidersHorizontalIcon,
  Conditions: GitBranchIcon,
  Relations: Link01Icon,
  Tokens: ColorsIcon,
  "Dynamic styles": FlashIcon,
  Authoring: PencilEdit01Icon,
  Recipes: Layers01Icon,
  Configuration: Settings02Icon,
}

export const familyIcon = (family: string): IconProps["icon"] =>
  ICONS[family] ?? AlertCircleIcon
