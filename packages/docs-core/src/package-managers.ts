/**
 * How each package manager installs and runs a package, for the docs' install blocks: the page
 * draws them as tabs (`InstallTabs` in docs-ui) and the markdown twin writes them out
 * (`plainInstall`), from this one table.
 *
 * Three kinds of command:
 * - install: `packages` as dependencies, `dev` as dev dependencies;
 * - run: a package that is not installed, fetched for one command (`npx kirana-style@latest init`);
 * - exec: a package the project has installed (`pnpm exec kirana-style check`);
 * - create: a `create-<name>` package scaffolding a project (`pnpm create vite-plus …`), named
 *   without its prefix, the first word; npm takes the arguments after `--`;
 * - install: the project's packages, as its lockfile has them (`pnpm install`);
 * - script: the project's own scripts, by name (`pnpm lint`, `npm run lint`), one line each.
 *
 * `run` and `exec` take several commands, separated by `;`, one line each.
 *
 * Vite+ (`vp`) drives the project's own package manager: `vp add` installs, `vpx` fetches a package
 * for one command and `vp exec` runs one from `node_modules/.bin`. Deno takes `npm:` specifiers and
 * runs with every permission (`-A`), since the commands read and write the project.
 */
export const PACKAGE_MANAGERS = [
  "npm",
  "pnpm",
  "yarn",
  "bun",
  "vp",
  "deno",
] as const

export type PackageManager = (typeof PACKAGE_MANAGERS)[number]

type Commands = {
  add: string
  dev: string
  install: string
  /** Prefixes the package and its arguments; `npm:` joins without a space. */
  run: string
  exec: string
  /** Prefixes the `create-` package's name; `{name}` where it goes when it is not last. */
  create: string
  /** Prefixes the name of one of the project's scripts. */
  script: string
  /** Whether each package is written as an `npm:` specifier. */
  specifiers?: boolean
}

const COMMANDS: Record<PackageManager, Commands> = {
  npm: {
    add: "npm install",
    dev: "npm install -D",
    install: "npm install",
    run: "npx ",
    exec: "npx ",
    create: "npm create {name}@latest --",
    script: "npm run ",
  },
  pnpm: {
    add: "pnpm add",
    dev: "pnpm add -D",
    install: "pnpm install",
    run: "pnpm dlx ",
    exec: "pnpm exec ",
    create: "pnpm create {name}",
    script: "pnpm ",
  },
  yarn: {
    add: "yarn add",
    dev: "yarn add -D",
    install: "yarn install",
    run: "yarn dlx ",
    exec: "yarn ",
    create: "yarn create {name}",
    script: "yarn ",
  },
  // `--bun` runs the command under Bun even when its file asks for Node.
  bun: {
    add: "bun add",
    dev: "bun add -d",
    install: "bun install",
    run: "bunx --bun ",
    exec: "bunx ",
    create: "bun create {name}",
    script: "bun run ",
  },
  vp: {
    add: "vp add",
    dev: "vp add -D",
    install: "vp install",
    run: "vpx ",
    exec: "vp exec ",
    create: "vpx create-{name}",
    script: "vp run ",
  },
  deno: {
    add: "deno add",
    dev: "deno add -D",
    install: "deno install",
    run: "deno run -A npm:",
    exec: "deno run -A npm:",
    create: "deno run -A npm:create-{name}",
    script: "deno task ",
    specifiers: true,
  },
}

/** What an install block asks for; the attributes of `<!-- ::install … -->`. */
export type InstallRequest = {
  packages?: string
  dev?: string
  run?: string
  exec?: string
  create?: string
  /** The project's scripts to run, by name, separated by spaces. */
  script?: string
  install?: boolean
}

/** The lines a block shows for one package manager. */
export function installLines(
  manager: PackageManager,
  request: InstallRequest
): string[] {
  const commands = COMMANDS[manager]
  const names = (list: string) =>
    list
      .split(/\s+/)
      .filter(Boolean)
      .map((name) => (commands.specifiers ? `npm:${name}` : name))
      .join(" ")
  const [created = "", ...creation] = (request.create ?? "").split(/\s+/)
  // Several commands of a kind, one line each.
  const each = (list: string | undefined) =>
    (list ?? "")
      .split(";")
      .map((command) => command.trim())
      .filter(Boolean)
  return [
    request.install ? commands.install : "",
    request.create
      ? [commands.create.replace("{name}", created), ...creation].join(" ")
      : "",
    request.packages ? `${commands.add} ${names(request.packages)}` : "",
    request.dev ? `${commands.dev} ${names(request.dev)}` : "",
    ...each(request.run).map((command) => `${commands.run}${command}`),
    ...each(request.exec).map((command) => `${commands.exec}${command}`),
    ...(request.script ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((name) => `${commands.script}${name}`),
  ].filter(Boolean)
}
