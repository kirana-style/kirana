/**
 * A recipe resolved at runtime from its compiled table (KRN-DYN-005). It is apart from the runtime's
 * merge so that only a module that writes one brings it in (D-083); it merges with the runtime the
 * module merges with.
 */

import type { Handle, Recipe } from "./internal.ts"

export const recipe =
  (runtime: { cx: (...handles: Handle[]) => Handle }, table: Recipe) =>
  (options?: Readonly<Record<string, unknown>>) => {
    const pick = (group: string) => {
      const value = options?.[group] ?? table.d[group]
      return value == null ? undefined : String(value)
    }
    const slots = (table.s ?? [""]).map((_, index) => {
      const parts: Handle[] = [table.b[index]]
      for (const group in table.v) {
        parts.push(table.v[group]![pick(group)!]?.[index])
      }
      for (const [selection, handles] of table.c) {
        if (
          Object.keys(selection).every(
            (group) => pick(group) === selection[group]
          )
        ) {
          parts.push(handles[index])
        }
      }
      return runtime.cx(parts)
    })
    return table.s
      ? Object.fromEntries(table.s.map((name, index) => [name, slots[index]]))
      : slots[0]
  }
