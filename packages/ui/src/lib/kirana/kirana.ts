import * as KiranaUi from "@kirana-style/states/kirana-ui"
import * as Base from "@kirana-style/states/base-ui"
import type { KiranaConfig } from "@kirana-style/core/config"

/** The states that never hold together on one element, which Kirana reads so their rules do not compete. */
export const registryConfig = {
  conditions: {
    exclusive: [
      ...KiranaUi.exclusive,
      ...Base.exclusive,
      ['[data-orientation="horizontal"]', '[aria-orientation="vertical"]'],
      ['[data-orientation="vertical"]', '[aria-orientation="horizontal"]'],
      ['[aria-orientation="horizontal"]', '[aria-orientation="vertical"]'],
      ['[aria-invalid="true"]', "[data-focus-visible]"],
      ['[data-swipe-axis="x"]', '[data-swipe-axis="y"]'],
      ['[data-selected-single="true"]', '[data-range-start="true"]'],
      ['[data-selected-single="true"]', '[data-range-middle="true"]'],
      ['[data-selected-single="true"]', '[data-range-end="true"]'],
      ['[data-range-start="true"]', '[data-range-middle="true"]'],
      ['[data-range-end="true"]', '[data-range-middle="true"]'],
      [
        ':is([data-slot="badge"] > *)',
        ':is([data-slot="attachment"][data-orientation="vertical"] [data-slot="attachment-media"] > *)',
      ],
    ],
  },
} satisfies KiranaConfig

/** `registryConfig` with the reset and typeset layers under every Kirana rule: what `kirana.config.ts` spreads. */
export const installConfig = {
  ...registryConfig,
  layers: {
    before: ["reset", "typeset"],
  },
} satisfies KiranaConfig
