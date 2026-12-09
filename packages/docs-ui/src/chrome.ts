/**
 * The heights of the docs chrome, for everything that sits under it: the sticky sidebar and
 * table of contents, and the headings a link scrolls to.
 */

/** The bar: the logo and the actions. */
export const BAR = "4rem"

/** The sections are in the bar itself, so no second row: kept for what adds the two. */
export const TABS = "0rem"

/** Everything sticky at the top from lg up: the bar and the tab row. */
export const DOCS_CHROME = `calc(${BAR} + ${TABS})`
