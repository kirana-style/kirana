/**
 * Finding the language server (D-064): the project's own `node_modules/.bin/kirana-style`, so the
 * editor runs the engine release the build does, searched upwards for a monorepo's hoisted install;
 * or the `kirana.server.path` setting. In each directory an older install's `kirana`, the command's
 * name before it was `kirana-style`, is the fallback.
 */
import path from "node:path"

export type ServerCommand = { command: string; args: string[] }

/**
 * The languages the server answers for: scripts, Vue, Svelte and Astro components, Angular templates,
 * and server templates.
 */
export const LANGUAGES = [
  "typescript",
  "typescriptreact",
  "javascript",
  "javascriptreact",
  "vue",
  "svelte",
  "astro",
  // Angular templates (D-068): the server compiles an `.html` file only when a component beside it
  // names it in `templateUrl`, and leaves every other one alone.
  "html",
  // Server templates (D-069): Blade (`blade`, or `php` without a Blade extension), ERB, Twig, HEEx
  // and Edge. The server reads only a template file's `kirana(…)` calls.
  "blade",
  "php",
  "erb",
  "twig",
  "phoenix-heex",
  "edge",
]

export function locateServer(
  folder: string | undefined,
  configured: string,
  platform: NodeJS.Platform,
  exists: (file: string) => boolean
): ServerCommand | undefined {
  if (configured) {
    const file = folder ? path.resolve(folder, configured) : configured
    // A script runs with Node, as `node_modules/.bin/kirana-style` itself does.
    return /\.[cm]?[jt]s$/.test(file)
      ? { command: "node", args: [file, "lsp"] }
      : { command: file, args: ["lsp"] }
  }
  if (!folder) return undefined
  const names = ["kirana-style", "kirana"].map((name) =>
    platform === "win32" ? `${name}.cmd` : name
  )
  let directory = folder
  for (;;) {
    const bin = path.join(directory, "node_modules", ".bin")
    const name = names.find((candidate) => exists(path.join(bin, candidate)))
    if (name) return { command: path.join(bin, name), args: ["lsp"] }
    const parent = path.dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

/** How the server is spawned: the command, its arguments and whether through a shell. */
export type Spawn = { command: string; args: string[]; shell: boolean }

/**
 * The server command as `child_process.spawn` takes it. On Windows the project's binary is a `.cmd`
 * file, which Node.js runs only through cmd.exe, and with a shell Node.js joins the command and its
 * arguments with spaces as they are: each is quoted here, so `C:\Users\First Last\…` stays one word,
 * and `&`, `^`, `|`, `<`, `>` and parentheses are taken literally inside the quotes. cmd.exe still
 * expands `%NAME%` inside them and has no way to escape a `"`: a word with either is refused, with
 * the reason.
 */
export function spawnOf(
  server: ServerCommand,
  platform: NodeJS.Platform
): Spawn | { refused: string } {
  if (platform !== "win32") return { ...server, shell: false }
  const words = [server.command, ...server.args]
  const unsafe = words.find((word) => /[%"\r\n]/.test(word))
  if (unsafe !== undefined)
    return {
      refused: `cmd.exe cannot run ${unsafe}: rename the folder or set kirana.server.path to a path without %, " or a line break.`,
    }
  const [command, ...args] = words.map((word) => `"${word}"`)
  return { command: command!, args, shell: true }
}

/**
 * Whether a `package.json` lists Kirana among its dependencies or dev dependencies: `kirana-style`,
 * or any `@kirana-style/*` package.
 */
export function listsKirana(manifest: string): boolean {
  try {
    const parsed = JSON.parse(manifest) as Record<string, unknown>
    return ["dependencies", "devDependencies"].some((field) =>
      Object.keys((parsed[field] ?? {}) as object).some(
        (name) => name === "kirana-style" || name.startsWith("@kirana-style/")
      )
    )
  } catch {
    return false
  }
}

/**
 * The settings the server reads, as its options: a change to one reaches the running server as the
 * `kirana/options` notification, with no restart (`SERVER_SETTINGS`).
 */
export function serverOptions(get: <T>(key: string, fallback: T) => T) {
  return {
    summary: get("inlayHints.enabled", true),
    codeLens: get("codeLens.enabled", true),
    // VS Code renders `data:` images in hovers.
    images: get("hover.diagrams", true),
    summaryLength: get("inlayHints.maxLength", 100),
    rootFontSize: get("rootFontSize", 16),
  }
}

/** The settings `serverOptions` reads. */
export const SERVER_SETTINGS = [
  "kirana.inlayHints.enabled",
  "kirana.codeLens.enabled",
  "kirana.hover.diagrams",
  "kirana.inlayHints.maxLength",
  "kirana.rootFontSize",
]

/** The settings only the extension's drawing of the summaries reads. */
export const HINT_SETTINGS = [
  "kirana.inlayHints.colors",
  "kirana.inlayHints.icon",
  "kirana.inlayHints.opacity",
]

/** What the server lets a client turn off or tune (its `initializationOptions`). */
export function initializationOptions(
  get: <T>(key: string, fallback: T) => T,
  theme: "light" | "dark"
) {
  return {
    ...serverOptions(get),
    // VS Code runs trusted `command:` links and renders its safe HTML in hovers, shows what a
    // command returns (a document, a list of locations), and restarts the server on `kirana/restart`.
    commandLinks: true,
    html: true,
    commandResults: true,
    restart: true,
    theme,
  }
}
