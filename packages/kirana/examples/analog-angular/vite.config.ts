import analog from "@analogjs/platform"
import angular from "@analogjs/vite-plugin-angular"
import nitro from "@analogjs/vite-plugin-nitro"
import { kiranaAngular } from "@kirana-style/angular/vite"
import { defineConfig } from "vite"

// Kirana last, after Analog's plugins: `angular()` compiles each file from disk, and Kirana compiles
// what it emitted.
export default defineConfig({
  build: { target: ["es2022"] },
  resolve: { mainFields: ["module"] },
  plugins: [
    analog({ ssr: false, static: true, prerender: { routes: [] } }),
    angular(),
    nitro(),
    kiranaAngular(),
  ],
})
