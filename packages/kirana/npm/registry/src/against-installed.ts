/**
 * `@kirana-style/registry/against-installed`: how a file stands against what was installed, by its
 * record in the lockfile. `kirana-style check` loads this entry from the project for a file whose
 * text differs, so it judges a reformatted file as the installer does and loads nothing else of the
 * package.
 */
export { againstInstalled } from "./code.ts"
