import { defineConfig } from "@kirana-style/core/config"
import { installConfig } from "./src/lib/kirana/kirana.ts"

export default defineConfig({
  ...installConfig,
  ui: {
    framework: "react",
    base: "kirana",
    aliases: {
      ui: "@workspace/ui/components",
      lib: "@workspace/ui/lib",
      component: "@workspace/ui/components",
      hook: "@workspace/ui/hooks",
    },
    iconLibrary: "hugeicons",
    // The docs frame: installed as source from the Kirana Docs registry, beside Kirana UI.
    registries: {
      "@kirana-docs": "https://docs.kirana-style.workers.dev/r/{name}.json",
    },
    design: {
      menuColor: "default-translucent",
      menuAccent: "subtle",
      radius: "default",
      font: "inter",
      theme: "neutral",
      baseColor: "neutral",
      style: "nova",
      chartColor: "neutral",
      fontHeading: "eb-garamond",
    },
  },
})
