/**
 * The component registry's documents as TypeScript types, the shape `schema.ts` checks (D-107).
 */
import type { LockedFile } from "@kirana-style/compiler/installed-files"

import type {
  FILE_TYPES,
  FRAMEWORKS,
  ICON_LIBRARIES,
  ITEM_TYPES,
} from "./schema.ts"

export type Framework = (typeof FRAMEWORKS)[number]
export type IconLibrary = (typeof ICON_LIBRARIES)[number]
type ItemType = (typeof ITEM_TYPES)[number]
export type FileType = (typeof FILE_TYPES)[number]

/** A file an item installs: under the project's alias for `type`, or a `file` at `target`. */
export type RegistryFile = {
  path: string
  type: FileType
  target?: string
  /**
   * `project`: the project's own file once written, such as its theme. It is written where the
   * project has no file at its place, and never read, replaced or recorded after (D-107).
   */
  owner?: "project"
  content: string
  /** `sha256-` and the base64 SHA-256 of `content`'s UTF-8 bytes. */
  hash: string
}

/** npm packages and the version ranges an item was built with. */
export type Packages = Record<string, string>

/** One base of one framework: its markup, and the packages and items only it needs. */
export type Base = {
  files: RegistryFile[]
  dependencies?: Packages
  registryDependencies?: string[]
}

/** One item (KRN-DX-021). */
export type Item = {
  $schema?: string
  name: string
  type: ItemType
  title?: string
  description?: string
  version: string
  kirana?: string
  registryDependencies?: string[]
  dependencies?: Packages
  axes?: string[]
  styles?: RegistryFile[]
  frameworks?: Partial<Record<Framework, Record<string, Base>>>
  files?: RegistryFile[]
  font?: Font
  design?: Design
  flattened?: Flattened
  setup?: Setup
  meta?: Record<string, unknown>
}

/**
 * An item as its JSON holds it (D-145): in a map by base, an entry equal to another may be that
 * entry's key (`"aria": "base"`). `read` gives the item with each in full.
 */
export type ItemDocument = Omit<Item, "frameworks" | "flattened"> & {
  frameworks?: Partial<Record<Framework, Record<string, Base | string>>>
  flattened?: Omit<Flattened, "builds" | "bases"> & {
    builds?: Record<string, Record<string, RegistryFile[] | string>>
    bases?: Record<string, RegistryFile[] | string>
  }
}

/** A font item's family and the stylesheet that loads it. */
export type Font = { family: string; import: string }

/** One preset field, from bit 0: the axis it sets, its values in index order, and its width. */
type PresetField = { axis: string; values: string[]; bits: number }

/** A design system's axes and preset layouts (D-110). */
export type Design = {
  axes: Record<
    string,
    { attribute: string; values: string[]; items?: Record<string, string> }
  >
  flatten?: string
  presets?: Record<string, PresetField[]>
  /** The range each icon library's package is installed at, for every framework it serves. */
  iconPackages?: Packages
}

/**
 * Style modules flattened for each value of `axis` and each base (D-110), the files built for each
 * base alone (`bases`), and the files built per value of another axis (`axes`). `axis` and `builds`
 * come together; `bases` and `axes` can stand alone. A base's key may name one
 * framework's markup on it, `react/kirana`, which a project on that framework takes before the
 * base's own.
 */
export type Flattened = {
  axis?: string
  /** A value's build for a base; an empty one installs nothing in place of `styles`. */
  builds?: Record<string, Record<string, RegistryFile[]>>
  /**
   * The files built for each base alone: with `axis`, installed beside the project's
   * value's build for its base; without, in place of `styles`.
   */
  bases?: Record<string, RegistryFile[]>
  /**
   * The files that read one other axis alone, built for each of its values: each build
   * replaces the item's file of the same type and path.
   */
  axes?: Record<string, Record<string, RegistryFile[]>>
}

/** An installed module's export: `{ module: "@/registry/lib/kit/config", export: "kitConfig" }`. */
export type Export = { module: string; export: string }

/** A design system's wiring (D-109). */
export type Setup = {
  config?: Export
  stylesheets?: string[]
  document?: Export
  /** The design's own scales, which a project's Tailwind utilities read (`utilities.scales`). */
  utilities?: { scales: Record<string, SetupScale[]> }
}

/**
 * One export holding a scale's values, as `utilities.scales` takes it: of a file the item installs
 * (`@/registry/lib/tokens`), or of a package. `arbitrary` is the export a bracketed value goes through.
 */
export type SetupScale = { module: string; export: string; arbitrary?: string }

/** An index entry: what `ui search` lists. */
export type IndexEntry = Pick<
  Item,
  "name" | "type" | "title" | "description" | "version"
> & { frameworks?: Partial<Record<Framework, string[]>> }

/**
 * A registry's default base by framework: a base's name, or a list in order of preference, of
 * which a project takes the first that runs on its runtime (`requires`).
 */
export type DefaultBases = Partial<Record<Framework, string | string[]>>

/** A registry's index (KRN-DX-022). */
export type Index = {
  $schema?: string
  name?: string
  homepage?: string
  /** The base each framework takes when the project sets no `ui.base`. */
  defaultBase?: DefaultBases
  /**
   * The runtime each base needs, per framework: `{ solid: { uisdk: "solid2" } }`. A base a
   * named framework leaves out needs the framework's default runtime.
   */
  requires?: Requires
  items: IndexEntry[]
}

/** The runtime bases need, by framework and base. */
export type Requires = Partial<Record<Framework, Record<string, string>>>

/** A registry's template: a project's archive, one for every package manager or one for each. */
export type TemplateEntry = {
  name: string
  title?: string
  description?: string
  /** The framework its app is on, which `runtime` is one of. */
  framework?: Framework
  /** The framework's runtime it is on, `solid2`; none for the framework's default. */
  runtime?: string
  file?: string
  files?: Partial<Record<"npm" | "pnpm" | "yarn" | "bun" | "deno", string>>
  /** The options its archive declares, by name, as a picker offers them. */
  options?: Record<string, { title: string; description?: string }>
  meta?: Record<string, unknown>
}

/** A registry's `templates/index.json` (KRN-DX-029). */
export type Templates = {
  $schema?: string
  templates: TemplateEntry[]
}

/** An installed item in the lockfile (KRN-DX-025). */
export type Locked = {
  registry: string
  version: string
  framework?: Framework
  base?: string
  design?: string
  /** Each installed file by its path. */
  files: Record<string, LockedFile>
}

/** `kirana-style.lock.json`. */
export type Lockfile = {
  $schema?: string
  lockfileVersion: 1
  items: Record<string, Locked>
}
