/**
 * The editors Kirana's language server runs in, as cells of one pane on a field: each editor's
 * logo in its own colours, its name, and how it gets the server: the extension, Open VSX, or the
 * editor's own LSP configuration. Cells are split by hairlines, as rows inside a pane are.
 */
import { css } from "@kirana-style/core"
import CommandLineIcon from "@hugeicons/core-free-icons/CommandLineIcon"

import { BrandIcon } from "@workspace/docs-ui/brand-icon.tsx"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { Icon } from "@workspace/docs-ui/kit/icon"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import { fontFamily, fontWeight } from "@workspace/docs-ui/kit/typography"
import { PANE, tone } from "@workspace/docs-ui/kit/bloom.ts"

import { SVGL } from "@/generated/svgl-icons.gen"

/** In the order the editor guide sets them up. */
export const EDITORS = [
  { icon: SVGL.vscode, name: "VS Code", how: "extension" },
  { icon: SVGL.cursor, name: "Cursor", how: "Open VSX" },
  { icon: SVGL.windsurf, name: "Windsurf", how: "Open VSX" },
  { icon: SVGL.antigravity, name: "Antigravity", how: "Open VSX" },
  { icon: SVGL.zed, name: "Zed", how: "extension" },
  { icon: SVGL.neovim, name: "Neovim", how: "vim.lsp.config" },
  { icon: SVGL.helix, name: "Helix", how: "languages.toml" },
] as const

const styles = {
  grid: css({
    display: "grid",
    gridTemplateColumns: {
      base: "repeat(2, minmax(0, 1fr))",
      [breakpoint.md]: "repeat(4, minmax(0, 1fr))",
    },
    gap: "1px",
    overflow: "hidden",
    borderRadius: { base: "0.75rem", [breakpoint.md]: "1rem" },
    // The gutters: the pane's hairline showing between the cells, on the pane's own white.
    backgroundImage: `linear-gradient(${PANE.rim}, ${PANE.rim})`,
    backgroundColor: PANE.fill,
  }),
  cell: css({
    display: "grid",
    justifyItems: "center",
    alignContent: "center",
    gap: spacing[2],
    paddingInline: spacing[3],
    paddingBlock: { base: spacing[5], [breakpoint.md]: spacing[7] },
    backgroundColor: PANE.fill,
    textAlign: "center",
    color: tone.ink,
  }),
  name: css({ fontSize: "0.9375rem", fontWeight: fontWeight.medium }),
  how: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: tone.quiet,
  }),
}

export function EditorsGrid({ size = "2rem", sx }: { size?: string; sx?: Sx }) {
  return (
    <div sx={[styles.grid, sx]}>
      {EDITORS.map(({ icon, name, how }) => (
        <div key={name} sx={styles.cell}>
          <BrandIcon icon={icon} size={size} />
          <span sx={styles.name}>{name}</span>
          <span sx={styles.how}>{how}</span>
        </div>
      ))}
      {/* The eighth cell: the server itself, in any other editor. */}
      <div sx={styles.cell}>
        <Icon icon={CommandLineIcon} size={size} />
        <span sx={styles.name}>Any LSP editor</span>
        <span sx={styles.how}>kirana-style lsp</span>
      </div>
    </div>
  )
}
