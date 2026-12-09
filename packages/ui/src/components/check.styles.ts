import {} from "@kirana-style/core"

import { checkCtx } from "@workspace/ui/lib/kirana/context"
import { alpha, surface, theme } from "@workspace/ui/lib/kirana/tokens"
import { fieldLabelScope } from "./field-scope.styles"

export const checkControl = {
  [checkCtx.stateEdge]: {
    base: checkCtx.edge,
    ":focus-visible": {
      base: theme.ring,
      '[aria-invalid="true"]': surface.borderInvalid,
      "[data-invalid]": surface.borderInvalid,
      [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.edge,
    },
    "[data-focus-visible]": {
      base: theme.ring,
      '[aria-invalid="true"]': surface.borderInvalid,
      "[data-invalid]": surface.borderInvalid,
      [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.edge,
    },
    '[aria-invalid="true"]': surface.borderInvalid,
    "[data-invalid]": surface.borderInvalid,
  },
  borderColor: {
    base: checkCtx.stateEdge,
    "[data-checked]": {
      base: checkCtx.checkedEdge,
      '[aria-invalid="true"]': `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
      "[data-invalid]": `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
    },
    "[data-selected]": {
      base: checkCtx.checkedEdge,
      '[aria-invalid="true"]': `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
      "[data-invalid]": `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
    },
    '[data-state="checked"]': {
      base: checkCtx.checkedEdge,
      '[aria-invalid="true"]': `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
      "[data-invalid]": `light-dark(${checkCtx.checkedEdge}, ${alpha.destructive50})`,
    },
  },
  backgroundColor: {
    base: checkCtx.fill,
    "[data-checked]": checkCtx.checkedFill,
    "[data-selected]": checkCtx.checkedFill,
    '[data-state="checked"]': checkCtx.checkedFill,
  },
  boxShadow: {
    ":focus-visible": {
      base: `0 0 0 ${checkCtx.ringWidth} ${checkCtx.ringFocus}, ${checkCtx.shadow}`,
      '[aria-invalid="true"]': `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
      "[data-invalid]": `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
      [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.shadow,
    },
    "[data-focus-visible]": {
      base: `0 0 0 ${checkCtx.ringWidth} ${checkCtx.ringFocus}, ${checkCtx.shadow}`,
      '[aria-invalid="true"]': `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
      "[data-invalid]": `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
      [fieldLabelScope.within(":has(:focus-visible)")]: checkCtx.shadow,
    },
    '[aria-invalid="true"]': `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
    "[data-invalid]": `0 0 0 ${checkCtx.ringWidth} ${surface.ringInvalid}, ${checkCtx.shadow}`,
  },
}
