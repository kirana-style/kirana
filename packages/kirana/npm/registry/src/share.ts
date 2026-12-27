/**
 * Entries an item shares between bases (KRN-DX-021, D-145): in a map by base, an entry equal to
 * another may be that entry's key, `"aria": "base"`. Written by `ui build --share`; read back whole
 * where a document is read, so that nothing past it meets a key in place of an entry.
 */
import type { Item, ItemDocument } from "./types.ts"
import { escape } from "./validate.ts"
import type { Problem } from "./validate.ts"

/** A map by base: `frameworks.react`, a value of `flattened.builds`, or `flattened.bases`. */
type Entries = Record<string, unknown>

/** What holds maps by base: an item, as its document or as a registry's source writes it. */
type Shared = {
  frameworks?: Record<string, Entries>
  flattened?: { builds?: Record<string, Entries>; bases?: Entries }
}

/** The item's maps by base, each with its JSON pointer. */
function mapsOf({ frameworks, flattened }: Shared): [string, Entries][] {
  return [
    ...Object.entries(frameworks ?? {}).map(
      ([framework, bases]): [string, Entries] => [
        `/frameworks/${framework}`,
        bases,
      ]
    ),
    ...Object.entries(flattened?.builds ?? {}).map(
      ([value, bases]): [string, Entries] => [
        `/flattened/builds/${escape(value)}`,
        bases,
      ]
    ),
    ...(flattened?.bases === undefined
      ? []
      : [["/flattened/bases", flattened.bases] satisfies [string, Entries]]),
  ]
}

/** The item with each of its maps by base changed, every other field and every order kept. */
function changed<T extends Shared>(
  item: T,
  change: (entries: Entries) => Entries
): T {
  const each = (maps: Record<string, Entries>) =>
    Object.fromEntries(
      Object.entries(maps).map(([key, entries]) => [key, change(entries)])
    )
  const { frameworks, flattened } = item
  return {
    ...item,
    ...(frameworks && { frameworks: each(frameworks) }),
    ...(flattened && {
      flattened: {
        ...flattened,
        ...(flattened.builds && { builds: each(flattened.builds) }),
        ...(flattened.bases && { bases: change(flattened.bases) }),
      },
    }),
  }
}

/** What an item's shared entries get wrong: each must name an entry of its own map that is written out. */
export const shareProblems = (item: Shared): Problem[] =>
  mapsOf(item).flatMap(([pointer, entries]) =>
    Object.entries(entries).flatMap(([base, entry]) => {
      if (typeof entry !== "string") return []
      const at = `${pointer}/${escape(base)}`
      if (!Object.hasOwn(entries, entry))
        return [
          { pointer: at, message: `names ${entry}, which is not beside it` },
        ]
      return typeof entries[entry] === "string"
        ? [
            {
              pointer: at,
              message: `names ${entry}, which is a key itself: name one written out`,
            },
          ]
        : []
    })
  )

/** What `item` holds with each shared entry in full; `shareProblems` found nothing in it. */
export const expanded = <T extends Shared>(item: T): T =>
  changed(item, (entries) =>
    Object.fromEntries(
      Object.entries(entries).map(([base, entry]) => [
        base,
        typeof entry === "string" ? entries[entry] : entry,
      ])
    )
  )

/** An item with each shared entry in full. `item` is valid: `check` found no problem in it. */
export const expandItem = (item: ItemDocument): Item => expanded(item) as Item

/**
 * An item with each entry equal to an earlier one of its map written as that one's key, where the
 * key is shorter: an empty build stays `[]`. `expandItem` gives the item back. A project whose
 * `@kirana-style/registry` does not know shared entries reads the document as invalid.
 */
export const shareItem = (item: Item): ItemDocument =>
  changed(item, (entries) => {
    const written = new Map<string, string>()
    return Object.fromEntries(
      Object.entries(entries).map(([base, entry]) => {
        const text = JSON.stringify(entry)
        const same = written.get(text)
        if (same !== undefined && JSON.stringify(same).length < text.length)
          return [base, same]
        written.set(text, base)
        return [base, entry]
      })
    )
  })
