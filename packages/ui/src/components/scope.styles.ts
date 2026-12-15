import { relation } from "@kirana-style/core"

import { axes } from "@workspace/ui/lib/kirana/axes"
import { radius } from "@workspace/ui/lib/kirana/tokens"

export const tooltipScope = relation("tooltip-content", { optional: true })

export const inputGroupScope = relation("input-group", { optional: true })

export const inputGroupAddonScope = relation("input-group-addon", {
  optional: true,
})

export const dropdownMenuScope = relation("dropdown-menu-content", {
  optional: true,
})

export const messageScope = relation("message", { optional: true })

export const IN_TOOLTIP = tooltipScope.within()

export const IN_INPUT_GROUP = inputGroupScope.within()

export const IN_ADDON = inputGroupAddonScope.within()

export const CHILD_OF_ADDON = inputGroupAddonScope.parent()

export const IN_BUTTON_GROUP = ':is([data-slot="button-group"] *)'

export const BUTTON_GROUP_CHILD = ':is([data-slot="button-group"] > *)'

export const IN_OUTLINE_BUTTON_GROUP =
  ':is([data-slot="button-group"]:has(> [data-variant="outline"]) > *)'

export const joinedInButtonGroup = {
  zIndex: {
    ':is([data-slot="button-group"] *)': {
      ":focus-visible": 10,
    },
  },
  borderStartStartRadius: {
    ':is([data-slot="button-group"] *)': {
      "[data-slot]": {
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
      },
    },
  },
  borderStartEndRadius: {
    ':is([data-slot="button-group"] *)': {
      "[data-slot]": {
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]))':
          {
            base: "0",
            ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-slot="select"] > [data-slot="select-trigger"])':
          "0",
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          {
            base: "0",
            ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
      },
    },
  },
  borderEndStartRadius: {
    ':is([data-slot="button-group"] *)': {
      "[data-slot]": {
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
          "0",
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]))':
          {
            base: "0",
            ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          "0",
        ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          {
            base: "0",
            ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
      },
    },
  },
  borderEndEndRadius: {
    ':is([data-slot="button-group"] *)': {
      "[data-slot]": {
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]))':
          {
            base: "0",
            ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]))':
          {
            base: "0",
            ':not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"])))':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-slot="select"] > [data-slot="select-trigger"])':
          "0",
        ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          {
            base: "0",
            ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
        ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
          {
            base: "0",
            ':is([data-slot="button-group"][data-orientation="vertical"] > [data-scope="select"][data-part="root"]:not(:has(~ :is([data-slot], [data-scope="select"][data-part="root"]))) > [data-slot="select-trigger"])':
              {
                base: radius.lg,
                [axes.style.vega]: radius.md,
                [axes.style.lyra]: "0",
                [axes.style.maia]: radius["4xl"],
                [axes.style.mira]: radius.md,
                [axes.style.luma]: radius["4xl"],
                [axes.style.rhea]: radius["2xl"],
                [axes.style.sera]: "0",
              },
          },
      },
    },
  },
  borderInlineStartWidth: {
    ':is([data-slot="button-group"] *)': {
      ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
        "0",
      ':is([data-slot="button-group"]:not([data-orientation="vertical"]) > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
        "0",
    },
  },
  borderTopWidth: {
    ':is([data-slot="button-group"] *)': {
      ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ :is([data-slot], [data-scope="select"][data-part="root"]))':
        "0",
      ':is([data-slot="button-group"][data-orientation="vertical"] > :is([data-slot], [data-scope="select"][data-part="root"]) ~ [data-scope="select"][data-part="root"] > [data-slot="select-trigger"])':
        "0",
    },
  },
}

export const FOCUSED_IN_BUTTON_GROUP = {
  position: {
    ':is([data-slot="button-group"] *)': {
      ":focus-visible": "relative",
    },
  },
}
