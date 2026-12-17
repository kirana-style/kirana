/**
 * What a change adds to the work of compiling: the instructions the engine runs for each work in
 * `crates/kirana_project/examples/instructions.rs`, counted by Valgrind's Callgrind for this
 * checkout and for the commit it starts from. A count repeats where a time does not, so a change of
 * one percent shows. It depends on the machine and the toolchain, so nothing is recorded: both
 * engines are built and counted here, one after the other, on this checkout's modules.
 *
 *   node scripts/instructions.ts                  against where the branch left origin/main
 *   node scripts/instructions.ts --base <commit>  against that commit
 *   … --check                                     fails when a work grew by more than LIMIT
 *   … --summary                                   also writes the table to $GITHUB_STEP_SUMMARY
 */
import { execFile, execFileSync } from "node:child_process"
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  rmSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs, promisify } from "node:util"

import { rustEnvironment } from "./rust.ts"

/** One work's instructions, before the change and with it. */
export type Count = { work: string; before: number; after: number }

/**
 * The growth a change answers for. Moving code without changing it makes the compiler inline
 * differently, which moves a count by a few tenths of a percent.
 */
export const LIMIT = 0.01

const kirana = path.resolve(import.meta.dirname, "..")
const workspace = path.resolve(kirana, "../..")

/** What the engine is built from, beside `crates`. */
const MANIFESTS = ["Cargo.toml", "Cargo.lock", "rust-toolchain.toml"]
const PROGRAM = "crates/kirana_project/examples/instructions.rs"

/** The instructions in Callgrind's closing report. */
export function collected(report: string): number {
  const match = /Collected : (\d+)/.exec(report)
  if (!match || match[1] === "0")
    throw new Error(`Callgrind counted nothing:\n${report}`)
  return Number(match[1])
}

const growth = ({ before, after }: Count) => (after - before) / before

/** The works a change made slower by more than the limit. */
export function grown(counts: readonly Count[]): Count[] {
  return counts.filter((count) => growth(count) > LIMIT)
}

export function percent(count: Count): string {
  const rounded = (growth(count) * 100).toFixed(1)
  if (rounded === "0.0" || rounded === "-0.0") return "0.0 %"
  return `${growth(count) > 0 ? "+" : ""}${rounded} %`
}

/** The counts as a Markdown table, in thousands of instructions. */
export function table(counts: readonly Count[]): string {
  const thousands = (count: number) =>
    Math.round(count / 1000).toLocaleString("en-US")
  return [
    "| Work | Before | With this change | Difference |",
    "| --- | ---: | ---: | ---: |",
    ...counts.map(
      (count) =>
        `| ${count.work} | ${thousands(count.before)} k | ${thousands(count.after)} k | ${
          growth(count) > LIMIT ? `**${percent(count)}**` : percent(count)
        } |`
    ),
    "",
  ].join("\n")
}

/**
 * Builds the counted program from the sources `place` puts in a folder of its own, and returns where
 * it is. Both engines are built at the same path, so no path in the program differs. The files are
 * written again each time, so Cargo, which goes by their times, rebuilds every crate of Kirana's and
 * keeps the dependencies.
 */
function build(name: string, place: (tree: string) => void): string {
  const folder = path.join(kirana, "target/instructions")
  const tree = path.join(folder, "tree")
  mkdirSync(tree, { recursive: true })
  rmSync(path.join(tree, "crates"), { recursive: true, force: true })
  place(tree)
  // The change's program measures both, so both do the same work.
  mkdirSync(path.dirname(path.join(tree, PROGRAM)), { recursive: true })
  copyFileSync(path.join(kirana, PROGRAM), path.join(tree, PROGRAM))
  execFileSync(
    "cargo",
    ["build", "--release", "-p", "kirana_project", "--example", "instructions"],
    {
      cwd: tree,
      // Callgrind finds the counted function by its name, which the release profile strips.
      env: {
        ...rustEnvironment(),
        CARGO_PROFILE_RELEASE_STRIP: "none",
        // Without it the program has two writable segments, which a kernel maps as one when they
        // land on neighbouring pages; Valgrind then reads no name from it and nothing is counted.
        RUSTFLAGS: "-Crelro-level=off",
        CARGO_TARGET_DIR: path.join(tree, "target"),
      },
      stdio: ["ignore", "inherit", "inherit"],
    }
  )
  const program = path.join(folder, name)
  copyFileSync(path.join(tree, "target/release/examples/instructions"), program)
  return program
}

async function callgrind(program: string, work: string): Promise<number> {
  const { stderr } = await promisify(execFile)(
    "valgrind",
    [
      "--tool=callgrind",
      "--callgrind-out-file=/dev/null",
      "--collect-atstart=no",
      "--toggle-collect=*instructions*counted*",
      program,
      work,
      workspace,
    ],
    // mimalloc gives freed memory back once some milliseconds have passed, so on a busy machine that
    // lands inside a count now and then, more than one percent of a small one. Here it never does.
    { env: { ...process.env, MIMALLOC_PURGE_DELAY: "-1" } }
  )
  return collected(stderr)
}

export async function main(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      base: { type: "string" },
      check: { type: "boolean", default: false },
      summary: { type: "boolean", default: false },
    },
  })
  const git = (...command: string[]) =>
    execFileSync("git", command, { cwd: kirana, encoding: "utf8" }).trim()
  const say = (text: string) => {
    console.log(text)
    if (values.summary && process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `## Instructions\n\n${text}\n`
      )
  }

  const base = values.base ?? git("merge-base", "HEAD", "origin/main")
  const sources = ["crates", ...MANIFESTS]
  if (
    git("diff", "--name-only", base, "--", ...sources) === "" &&
    git("ls-files", "--others", "--exclude-standard", "--", ...sources) === ""
  ) {
    say("The engine is the same as before this change: nothing to count.")
    return 0
  }
  try {
    execFileSync("valgrind", ["--version"], { stdio: "ignore" })
  } catch {
    console.error(
      "Counting instructions needs Valgrind, on Linux: sudo apt-get install valgrind"
    )
    return 1
  }

  const after = build("after", (tree) => {
    for (const file of MANIFESTS)
      copyFileSync(path.join(kirana, file), path.join(tree, file))
    cpSync(path.join(kirana, "crates"), path.join(tree, "crates"), {
      recursive: true,
      filter: (file) => !file.endsWith(".profraw"),
    })
  })
  let before: string
  try {
    before = build("before", (tree) => {
      const archive = execFileSync("git", ["archive", base, ...sources], {
        cwd: kirana,
        maxBuffer: 2 ** 30,
      })
      execFileSync("tar", ["-xm", "-C", tree], { input: archive })
    })
  } catch {
    const message =
      "Not compared: the engine before this change does not build with this change's `examples/instructions.rs`."
    say(message)
    if (process.env.GITHUB_ACTIONS)
      console.log(`::warning title=Instructions::${message}`)
    return 0
  }

  const works = execFileSync(after, { encoding: "utf8" }).trim().split("\n")
  const counts = await Promise.all(
    works.map(async (work) => ({
      work,
      before: await callgrind(before, work),
      after: await callgrind(after, work),
    }))
  )
  say(table(counts))

  const slower = grown(counts)
  if (slower.length === 0 || !values.check) return 0
  const list = slower.map((one) => `${one.work} ${percent(one)}`).join(", ")
  const message = `Compiling takes more instructions than before this change: ${list}. Find what it added (valgrind --tool=callgrind on target/instructions/after), or say in the pull request why it is worth it: this check does not stop a merge.`
  console.log(
    process.env.GITHUB_ACTIONS
      ? `::error title=Compiling is slower::${message}`
      : message
  )
  return 1
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2))
