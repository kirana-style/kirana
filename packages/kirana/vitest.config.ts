import { fileURLToPath } from "node:url"

import kirana from "@kirana-style/vite"
import { defineConfig } from "vite-plus"

/** Run before every test file: a request past this machine fails the test that made it. */
const OFFLINE = [
  fileURLToPath(new URL("scripts/test/offline.ts", import.meta.url)),
]

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["npm/*/src/**/*.ts", "editors/vscode/src/**/*.ts"],
      exclude: ["**/*.d.ts"],
      reporter: ["text", "lcov"],
      thresholds: {
        lines: 100,
        statements: 100,
        functions: 100,
        branches: 100,
      },
    },
    projects: [
      {
        test: {
          name: "packages",
          setupFiles: OFFLINE,
          // These suites run real bundlers and development servers. A runner gives four cores to
          // every file's worker and the instrumented engine at once, and a first build that takes a
          // second on a workstation has passed Vitest's five there. A test that hangs still fails.
          testTimeout: 20_000,
          include: [
            "npm/{core,compiler,compiler-browser,rolldown,vite,webpack,rspack,bun,astro,esbuild,jest,remix,eslint-plugin,biome-plugin,postcss,next,angular,adonis,ember,parcel-transformer,gatsby,registry}/test/**/*.test.ts",
            "scripts/test/**/*.test.ts",
          ],
        },
      },
      // The VS Code extension, against a recorded `vscode` API; `test/e2e` runs it in VS Code.
      {
        resolve: {
          alias: {
            vscode: fileURLToPath(
              new URL("editors/vscode/test/unit/vscode.ts", import.meta.url)
            ),
          },
        },
        test: {
          name: "vscode",
          setupFiles: OFFLINE,
          include: ["editors/vscode/test/unit/**/*.test.ts"],
        },
      },
      // Presets are compiled by Kirana itself, as in an application.
      {
        plugins: [kirana()],
        test: {
          name: "presets",
          setupFiles: OFFLINE,
          include: ["npm/{preset-*,states}/test/**/*.test.ts"],
        },
      },
    ],
  },
})
