/**
 * The extension in a real VS Code: downloads VS Code, opens `test/fixture` with the extension under
 * development, and runs `suite.cjs` inside it against the real language server.
 *
 *   bun run test:e2e        # Linux CI runs it under `xvfb-run`
 *
 * The fixture finds its server the way a project does, through `node_modules/.bin/kirana-style`;
 * this script writes that shim to point at this repository's command entry, so the native addon
 * must be built first (`bun run build` in `npm/compiler`), and a module for the suite to rewrite.
 */
import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"

import { downloadAndUnzipVSCode, runTests } from "@vscode/test-electron"

const extension = path.resolve(import.meta.dirname, "../..")
const fixture = path.join(extension, "test/fixture")
const entry = path.resolve(extension, "../../npm/cli/bin/kirana-style.ts")
const bin = path.join(fixture, "node_modules/.bin")
mkdirSync(bin, { recursive: true })
writeFileSync(
  path.join(bin, "kirana-style"),
  `#!/bin/sh\nexec node ${JSON.stringify(entry)} "$@"\n`
)
chmodSync(path.join(bin, "kirana-style"), 0o755)
// A module the suite rewrites on disk, outside the editor, to see the server's file watchers at work;
// it is indexed when the server starts, and the suite deletes it.
writeFileSync(
  path.join(fixture, "src/watched.ts"),
  'import { defineTokens } from "@kirana-style/core"\nexport const watched = defineTokens("watched", { first: "#00f" })\n'
)

/**
 * VS Code itself, downloaded with a few tries: test-electron retries the archive but not the version
 * lookup before it, and one timeout reaching Microsoft's update server would fail the run with no
 * test started. The tests run once.
 */
async function vscode(): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadAndUnzipVSCode({
        extensionDevelopmentPath: extension,
      })
    } catch (error) {
      if (attempt === 4) throw error
      console.warn(
        `VS Code download failed (attempt ${attempt} of 4), retrying:`,
        error
      )
      await new Promise((done) => setTimeout(done, attempt * 10_000))
    }
  }
}

const code = await runTests({
  vscodeExecutablePath: await vscode(),
  extensionDevelopmentPath: extension,
  extensionTestsPath: path.join(import.meta.dirname, "suite.cjs"),
  launchArgs: [
    fixture,
    "--disable-extensions",
    "--skip-welcome",
    "--disable-workspace-trust",
    // Hosted Ubuntu runners restrict the unprivileged user namespaces Electron's sandbox needs.
    ...(process.env.CI ? ["--no-sandbox"] : []),
    // Without a display (no Xvfb), Electron's own headless platform still runs the extension host.
    ...(process.platform === "linux" && !process.env.DISPLAY
      ? ["--ozone-platform=headless", "--disable-gpu"]
      : []),
  ],
})
// The run ends here, with VS Code's own exit code. The editor can leave helper processes behind
// that keep this process's pipes to it open; waiting on them held a job until its time limit,
// every test passed.
process.exit(code)
