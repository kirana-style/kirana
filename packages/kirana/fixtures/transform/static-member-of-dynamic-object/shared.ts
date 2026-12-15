import { css } from "@kirana-style/core"

const ROW = 1.8

// One member is known only at runtime; an importer reads the others as the classes they are.
export const shared = {
  text: css({ color: "teal" }),
  code: css({ lineHeight: String(Date.now()) }),
}

export default shared
