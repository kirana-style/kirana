#!/usr/bin/env node
// No directive follows the hashbang, so the runtime's import goes right after it.
import { css, props } from "@kirana-style/core"

const styles = {
  note: css({ color: "red" }),
}

export const note = (own: string) => props(styles.note, own ? styles.note : null)
