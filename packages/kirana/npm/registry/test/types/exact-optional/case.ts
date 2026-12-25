// Under `exactOptionalPropertyTypes`, an option a caller hands on as it has it, set or not, is
// taken: every function reads an `undefined` option as one left out. The packages' own sources are
// part of this program, so they are checked under the option too.
import type {
  DriverOptions,
  StylesheetMapOptions,
  TransformOptions,
} from "@kirana-style/compiler"
import type { InstalledOptions, Io, Options } from "@kirana-style/registry"

/** Whether every optional key of `T` takes `undefined`. */
type TakesUndefined<T> = {
  [K in keyof T]-?: {} extends Pick<T, K>
    ? { [P in K]: undefined } extends Pick<T, K>
      ? never
      : K
    : never
}[keyof T] extends never
  ? true
  : false

export const installed: TakesUndefined<InstalledOptions> = true
export const io: TakesUndefined<Io> = true
export const options: TakesUndefined<Options> = true
export const driver: TakesUndefined<DriverOptions> = true
export const transform: TakesUndefined<TransformOptions> = true
export const map: TakesUndefined<StylesheetMapOptions> = true

// As a builder hands them on: a flag that may not have been given, an index that may lack a field.
declare const flags: { item?: string[]; on?: string[] }
declare const index: { requires?: InstalledOptions["requires"] }
export const handed: InstalledOptions = {
  root: ".",
  requires: index.requires,
  items: flags.item,
  combinations: flags.on,
}
