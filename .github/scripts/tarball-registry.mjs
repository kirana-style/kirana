/**
 * Runs a command while npm finds this commit's packages in a folder of tarballs:
 *
 *   node .github/scripts/tarball-registry.mjs packages/kirana/dist-packages -- <command> [arguments]
 *
 * For the release gate, which tests a version npm serves only once the gate has passed.
 * `kirana-style ui init` adds that exact version with `npm install <name>@<version>`, and npm asks the
 * registry for a package named on the command line whatever the project's overrides say.
 *
 * Only the `@kirana-style` scope comes here, and a package the folder does not hold is npm's own.
 */
import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { once } from "node:events"
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import path from "node:path"
import process from "node:process"

const [folder, separator, command, ...rest] = process.argv.slice(2)
if (!folder || separator !== "--" || !command) {
  console.error("usage: node tarball-registry.mjs <folder> -- <command>")
  process.exit(2)
}

/** Each tarball by its file name: where it is, and the `package.json` inside it. */
const tarballs = new Map()
for (const file of readdirSync(folder)) {
  if (!file.endsWith(".tgz")) continue
  const tarball = path.resolve(folder, file)
  const manifest = execFileSync("tar", [
    "-xzOf",
    tarball,
    "package/package.json",
  ])
  tarballs.set(file, {
    path: tarball,
    manifest: JSON.parse(manifest.toString()),
  })
}

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost")
  const asked = decodeURIComponent(pathname.slice(1))
  const file = tarballs.get(asked)
  if (file) {
    response.end(readFileSync(file.path))
    return
  }

  const held = [...tarballs].find(([, { manifest }]) => manifest.name === asked)
  if (!held) {
    response.writeHead(302, {
      location: `https://registry.npmjs.org${pathname}`,
    })
    response.end()
    return
  }
  const [name, { path: tarball, manifest }] = held
  const integrity = createHash("sha512")
    .update(readFileSync(tarball))
    .digest("base64")
  response.setHeader("content-type", "application/json")
  response.end(
    JSON.stringify({
      name: manifest.name,
      "dist-tags": { latest: manifest.version },
      versions: {
        [manifest.version]: {
          ...manifest,
          dist: {
            tarball: `http://${request.headers.host}/${name}`,
            integrity: `sha512-${integrity}`,
          },
        },
      },
    })
  )
})
server.listen(0, "127.0.0.1")
await once(server, "listening")
const { port } = server.address()

const home = mkdtempSync(path.join(tmpdir(), "kirana-npmrc-"))
const npmrc = path.join(home, ".npmrc")
writeFileSync(npmrc, `@kirana-style:registry=http://127.0.0.1:${port}/\n`)
const child = spawn(command, rest, {
  stdio: "inherit",
  env: { ...process.env, NPM_CONFIG_USERCONFIG: npmrc },
})
const [code] = await once(child, "exit")
rmSync(home, { recursive: true, force: true })
process.exit(code ?? 1)
