/**
 * The VS Code client (KRN-DX-001): starts the project's `kirana-style lsp` and wires the editor to it.
 * Everything the server can answer it answers; this file only finds the server, passes settings
 * and the theme, restarts it when the configuration changes, shows command results, and hosts the
 * views the server's answers feed: the Style Inspector, Style Fold and the status bar's stylesheet
 * size. The server registers the files it watches itself, so the extension sends no file events of
 * its own: one change arrives once.
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import * as vscode from "vscode"
import { LanguageClient } from "vscode-languageclient/node"
import type { LanguageClientOptions } from "vscode-languageclient/node"

import {
  ACTIVE,
  RUNNING,
  SUPPORTED,
  argumentsFor,
  outcomeOf,
} from "./commands.ts"
import { Documents, SCHEME } from "./documents.ts"
import { CARD_COMMANDS, ColouredHints } from "./hints-view.ts"
import type { HintOptions } from "./hints-view.ts"
import { FOLD_DEFAULTS, StyleFold } from "./fold-view.ts"
import type { FoldOptions } from "./fold-view.ts"
import { Inspector, VIEW, schemeOf } from "./inspector/view.ts"
import {
  HINT_SETTINGS,
  LANGUAGES,
  SERVER_SETTINGS,
  initializationOptions,
  listsKirana,
  locateServer,
  serverOptions,
  spawnOf,
} from "./server.ts"

let client: LanguageClient | undefined
let status: vscode.StatusBarItem
let inspector: Inspector
let fold: StyleFold
let hints: ColouredHints
let documents: Documents

/** The client, while its server runs: one that failed to start or has crashed answers nothing. */
const live = () => (client?.isRunning() ? client : undefined)

/** A context key, for the `when` clauses of the manifest's menus. */
const setContext = (key: string, value: unknown) =>
  void vscode.commands.executeCommand("setContext", key, value)

/** Tells VS Code whether a server runs, so the commands that need one show only then. */
const reportRunning = () => setContext(RUNNING, live() !== undefined)

/** How Style Fold draws, from `kirana.fold.*`. */
function foldOptions(settings: vscode.WorkspaceConfiguration): FoldOptions {
  return {
    enabled: settings.get("fold.enabled", FOLD_DEFAULTS.enabled),
    mode: settings.get("fold.mode", FOLD_DEFAULTS.mode),
    opacity: Math.min(
      1,
      Math.max(0.1, settings.get("fold.opacity", FOLD_DEFAULTS.opacity))
    ),
    minLength: Math.max(
      0,
      settings.get("fold.minLength", FOLD_DEFAULTS.minLength)
    ),
    icon: settings.get("fold.icon", FOLD_DEFAULTS.icon),
  }
}

/** How summaries are drawn, from `kirana.inlayHints.*`. */
function hintOptions(settings: vscode.WorkspaceConfiguration): HintOptions {
  return {
    colors: settings.get("inlayHints.colors", true),
    icon: settings.get("inlayHints.icon", true),
    opacity: Math.min(
      1,
      Math.max(0.1, settings.get("inlayHints.opacity", 0.85))
    ),
  }
}

/** Runs `run` once `delay` ms after the last call. */
function debounced(run: () => unknown, delay: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  return () => {
    clearTimeout(timer)
    timer = setTimeout(run, delay)
  }
}

export async function activate(
  context: vscode.ExtensionContext
): Promise<void> {
  status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  )
  status.command = "kirana.restartServer"
  setContext(ACTIVE, true)
  setContext(SUPPORTED, LANGUAGES)
  // The window keeps its context keys when the extension host restarts: the last one's server is gone.
  reportRunning()
  const settings = vscode.workspace.getConfiguration("kirana")
  inspector = new Inspector(live, schemeOf(vscode.window.activeColorTheme.kind))
  fold = new StyleFold(live, foldOptions(settings))
  hints = new ColouredHints(live, hintOptions(settings))
  documents = new Documents()
  const follow = debounced(() => {
    if (
      vscode.workspace
        .getConfiguration("kirana")
        .get("inspector.followCursor", true)
    )
      void inspector.follow()
    void fold.update(vscode.window.activeTextEditor)
  }, 150)
  const stats = debounced(() => void showStats(), 500)
  // A running server asks for its own restart when `kirana.config.*` changes (`kirana/restart`); one
  // that did not start, or stopped after crashing, is started again here, so fixing the file that
  // kept it from loading brings it back.
  const configs = vscode.workspace.createFileSystemWatcher("**/kirana.config.*")
  const revive = () => {
    if (!client?.isRunning()) void restart()
  }
  context.subscriptions.push(
    status,
    configs,
    configs.onDidCreate(revive),
    configs.onDidChange(revive),
    configs.onDidDelete(revive),
    fold,
    vscode.commands.registerCommand("kirana.restartServer", restart),
    vscode.window.registerWebviewViewProvider(VIEW, inspector),
    vscode.commands.registerCommand(
      "kirana.inspect",
      // The hover's link passes a URI as a string; the context menu a `Uri`, at the cursor.
      (uri?: string | vscode.Uri, offset?: number) =>
        typeof uri === "string"
          ? inspector.inspectAt(uri, offset ?? 0)
          : vscode.commands
              .executeCommand(`${VIEW}.focus`)
              .then(() => inspector.follow())
    ),
    vscode.commands.registerCommand("kirana.toggleStyleFold", () =>
      fold.toggle()
    ),
    vscode.commands.registerCommand("kirana.foldStyles", () => fold.foldAll()),
    vscode.window.onDidChangeTextEditorSelection(follow),
    vscode.window.onDidChangeActiveTextEditor(follow),
    hints,
    documents,
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, documents),
    vscode.languages.registerHoverProvider(
      LANGUAGES.map((language) => ({ scheme: "file", language })),
      hints
    ),
    vscode.window.onDidChangeVisibleTextEditors(() => hints.drawVisible()),
    vscode.workspace.onDidSaveTextDocument(stats),
    vscode.window.onDidChangeActiveColorTheme((theme) => {
      inspector.scheme = schemeOf(theme.kind)
      void inspector.draw()
      void live()?.sendNotification("kirana/theme", {
        theme: inspector.scheme,
      })
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      const affects = (section: string) => event.affectsConfiguration(section)
      // Only another binary needs another server; `kirana.trace.server` the language client reads
      // on its own, and the inspector's setting is read where it is used.
      if (affects("kirana.server.path")) {
        void restart()
        return
      }
      const current = vscode.workspace.getConfiguration("kirana")
      if (affects("kirana.fold")) {
        fold.options = foldOptions(current)
        void fold.update(vscode.window.activeTextEditor)
      }
      let recolour = false
      if (HINT_SETTINGS.some(affects)) {
        const colors = hints.options.colors
        hints.options = hintOptions(current)
        recolour = hints.options.colors !== colors
        // Without colours VS Code draws the hints itself, so they are asked for again (below).
        if (recolour) hints.clear()
        else hints.drawVisible()
      }
      // The server takes its options as they change, and asks VS Code for the hints and lenses again.
      if (recolour || SERVER_SETTINGS.some(affects))
        void live()?.sendNotification(
          "kirana/options",
          serverOptions((key, fallback) => current.get(key, fallback))
        )
    })
  )
  await serially(start)
}

/** The status bar: the server, and the size of the stylesheet it compiles. */
async function showStats(): Promise<void> {
  const running = live()
  if (!running) return
  const { bytes, rules } = (await running.sendRequest("kirana/stats", {})) as {
    bytes: number
    rules: number
  }
  status.text = `$(symbol-color) Kirana · ${rules.toLocaleString("en")} rules · ${(bytes / 1024).toFixed(1)} KB`
}

export function deactivate(): Promise<void> {
  return serially(stop)
}

function restart(): Promise<void> {
  return serially(async () => {
    await stop()
    await start()
  })
}

/**
 * Every start, stop and restart, one after another: two restarts run concurrently start two
 * clients, whose commands collide ("command 'kirana.showCompiledCss' already exists").
 */
let queue: Promise<void> = Promise.resolve()
function serially(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task, task)
  return queue
}

async function stop(): Promise<void> {
  const running = client
  client = undefined
  hints?.clear()
  // A client whose start failed refuses to stop ("Client is not running and can't be stopped"); its
  // process has exited, and the client logs any other failure to stop in its output channel.
  await running?.stop().catch(() => undefined)
}

/**
 * Whether the workspace uses Kirana: a `kirana.config.*` anywhere outside `node_modules`, or a
 * workspace folder whose `package.json` lists `kirana-style` or an `@kirana-style/*` package. The
 * extension activates on every script and template, so a missing server is reported only here.
 */
async function usesKirana(): Promise<boolean> {
  const configs = await vscode.workspace.findFiles(
    "**/kirana.config.*",
    "**/node_modules/**",
    1
  )
  return (
    configs.length > 0 ||
    (vscode.workspace.workspaceFolders ?? []).some((folder) => {
      const manifest = path.join(folder.uri.fsPath, "package.json")
      return existsSync(manifest) && listsKirana(readFileSync(manifest, "utf8"))
    })
  )
}

async function start(): Promise<void> {
  hints.options = hintOptions(vscode.workspace.getConfiguration("kirana"))
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
  const config = vscode.workspace.getConfiguration("kirana")
  const server = locateServer(
    folder,
    config.get("server.path", ""),
    process.platform,
    existsSync
  )
  if (!server) {
    if (!(await usesKirana())) {
      status.hide()
      return
    }
    status.text = "$(warning) Kirana"
    status.tooltip =
      "No kirana-style binary: install kirana-style in this project, or set kirana.server.path."
    status.show()
    return
  }
  const spawn = spawnOf(server, process.platform)
  if ("refused" in spawn) {
    status.text = "$(warning) Kirana"
    status.tooltip = spawn.refused
    status.show()
    return
  }
  const options: LanguageClientOptions = {
    documentSelector: LANGUAGES.map((language) => ({
      scheme: "file",
      language,
    })),
    initializationOptions: initializationOptions(
      (key, fallback) => config.get(key, fallback),
      schemeOf(vscode.window.activeColorTheme.kind)
    ),
    // The hover's "Open inspector" and "Show compiled CSS" links, and nothing else, may run.
    markdown: {
      isTrusted: { enabledCommands: CARD_COMMANDS },
      // The card's side-by-side table and coloured property names: VS Code keeps only its safe
      // subset (tables, `<br>`, `<span style="color:…">`).
      supportHtml: true,
    },
    middleware: {
      // The summaries are drawn coloured by the extension, not as VS Code's one-colour hints.
      provideInlayHints: async (document, range, token, next) =>
        hints.take(document, await next(document, range, token), range),
      executeCommand: async (command, args, next) => {
        const editor = vscode.window.activeTextEditor
        const word =
          editor &&
          editor.document.getWordRangeAtPosition(editor.selection.active)
        const cursor = editor && {
          uri: editor.document.uri.toString(),
          text: editor.document.getText(),
          offset: editor.document.offsetAt(editor.selection.active),
          line: editor.selection.active.line,
          // Without a range `getText` answers with the whole document.
          word: word ? editor.document.getText(word) : "",
        }
        const sent = argumentsFor(command, args, cursor)
        if (!sent) return undefined
        const outcome = outcomeOf(command, await next(command, sent))
        if (outcome.kind === "document") {
          await documents.show(
            sent[0] as string | undefined,
            outcome.language,
            outcome.content
          )
        } else if (outcome.kind === "locations") {
          const converter = client!.protocol2CodeConverter
          const locations = outcome.locations.map((location) =>
            converter.asLocation(location as never)
          )
          await vscode.commands.executeCommand(
            "editor.action.showReferences",
            locations[0]!.uri,
            locations[0]!.range.start,
            locations
          )
        } else if (outcome.kind === "edit") {
          // The server's edit is never empty (a null result is "none" above).
          await vscode.workspace.applyEdit(
            (await client!.protocol2CodeConverter.asWorkspaceEdit(
              outcome.edit as never
            ))!
          )
        }
        return undefined
      },
    },
  }
  client = new LanguageClient(
    "kirana",
    "Kirana",
    {
      command: spawn.command,
      args: spawn.args,
      options: { cwd: folder, shell: spawn.shell },
    },
    options
  )
  // Every start, stop and crash, and the client's own restarts after one.
  client.onDidChangeState(reportRunning)
  // `kirana.config.*` is evaluated in JavaScript when the server starts, so a change restarts it.
  client.onNotification("kirana/restart", () => void restart())
  try {
    await client.start()
  } catch {
    // The reason, the server's own standard error among it, is in the Kirana output channel; the
    // status item restarts the server, and so does a change to `kirana.config.*`.
    status.text = "$(error) Kirana"
    status.tooltip =
      "The Kirana language server did not start: see the Kirana output channel. Click to restart it."
    status.show()
    return
  }
  status.text = "$(symbol-color) Kirana"
  status.tooltip = `Kirana language server: ${server.command}`
  status.show()
  await showStats()
  void inspector.follow()
  void fold.update(vscode.window.activeTextEditor)
}
