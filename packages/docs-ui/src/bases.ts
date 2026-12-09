/**
 * The headless libraries a component page is written for, as Kirana UI's registry names them
 * (`registry/core/config.ts` in kirana-ui): Base UI, React Aria, Ark UI, ng-primitives, Reka UI,
 * Bits UI, ui-sdk and Kirana Primitives. The docs read only the names, so the list is kept here
 * rather than importing the registry.
 */
export const BASES = [
  "base",
  "aria",
  "ark",
  "ng",
  "reka",
  "bits",
  "uisdk",
  "kirana",
] as const
export type Base = (typeof BASES)[number]

/**
 * The bases shadcn/ui's export leaves out, as `<framework>-<base>`: their pages give no shadcn/ui
 * command. kirana-ui's `UNEXPORTED_BASES`.
 */
export const UNEXPORTED_BASES: readonly string[] = ["react-kirana"]
