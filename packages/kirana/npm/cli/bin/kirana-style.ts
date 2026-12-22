#!/usr/bin/env node
// The `kirana-style` command. Every subcommand lives in @kirana-style/compiler, which this package
// depends on; `npx kirana-style@latest init` runs it in a project that has nothing installed yet.
import module from "node:module"
import { isatty } from "node:tty"

// Node.js keeps the code it compiled for this command, and for a `kirana.config.ts`, in its cache
// under the system's temporary folder, so the next run reads it instead of compiling again.
// `NODE_COMPILE_CACHE` moves the cache and `NODE_DISABLE_COMPILE_CACHE=1` turns it off. It has to
// be on before the command's own modules load, which is why they are imported below it.
module.enableCompileCache?.()

// The command alone, not the package's whole entry: the Driver and what it imports stay unread.
const { colourOf, main } = await import("@kirana-style/compiler/cli")

process.exitCode = await main(
  process.argv.slice(2),
  process.cwd(),
  (text) => process.stdout.write(text),
  undefined,
  undefined,
  // Whether standard output is a terminal, asked of the descriptor: `process.stdout` would make a
  // pipe non-blocking, and `lsp` writes that pipe from the engine, which gives up on a full one.
  colourOf({ isTTY: isatty(1) })
)
