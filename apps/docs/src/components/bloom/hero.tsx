/**
 * The homepage's hero: the headline with its second thought in grey and the way in beside it,
 * then what Kirana does as three steps. The steps are a list on the left, one open at a time, and
 * on the right a card for each: a field of colour of its own, with the step's real piece on a
 * pane in front of it. The list takes turns; the pointer on a step or on its card holds it.
 */
import { useEffect, useState } from "react"
import { css, keyframes } from "@kirana-style/core"

import { CopyMark, useCopied } from "@workspace/docs-ui/kit/copy-mark.tsx"

import { PANE, field, pane, tone } from "@workspace/docs-ui/kit/bloom.ts"
import { breakpoint, spacing } from "@workspace/docs-ui/kit/tokens"
import {
  fontFamily,
  textLeading,
  textSize,
  textTracking,
} from "@workspace/docs-ui/kit/typography"

import { DocsLink } from "@/components/docs-link"
import { Rail } from "@/components/site/patterns"
import { VERSION } from "@/data/release"

const REDUCED = "@media (prefers-reduced-motion: reduce)"
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"
const COMMAND = "npx kirana-style@latest init"

/** The three declarations of the card, each with the class and the rule the compiler wrote. */
const DECLARATIONS = [
  { property: "display", source: '"grid"', name: "k5P", rule: "display: grid" },
  {
    property: "padding",
    source: "space[4]",
    name: "k0H",
    rule: "padding: 1rem",
  },
  {
    property: "backgroundColor",
    source: "theme.card",
    name: "k44",
    rule: "background-color: var(--card)",
  },
] as const

const STEPS = [
  {
    label: "Write",
    text: "Real CSS property names in typed objects, next to the component they style.",
  },
  {
    label: "Compile",
    text: "A Rust engine reads each module once, at build time, and writes one class per declaration.",
  },
  {
    label: "Ship",
    text: "Class names in your markup and one static stylesheet. No style engine in the browser.",
  },
] as const

/** A rule changes with the declaration followed: the new one settles in from just under. */
const settle = keyframes({
  from: { opacity: 0, translate: "0 5px" },
  to: { opacity: 1, translate: "0 0" },
})

/** The code's colours on a pane, by day and by night: the docs' own, one for each kind. */
const SYNTAX = {
  keyword: "light-dark(oklch(0.5 0.19 320), oklch(0.8 0.13 320))",
  call: "light-dark(oklch(0.52 0.15 255), oklch(0.8 0.11 250))",
  property: "light-dark(oklch(0.45 0.1 230), oklch(0.82 0.08 220))",
  value: "light-dark(oklch(0.5 0.13 150), oklch(0.82 0.13 150))",
} as const

/** A card arrives once as the page opens: up a little and into focus, each after the one before. */
const arrive = keyframes({
  from: { opacity: 0, translate: "0 18px", scale: "0.98" },
  to: { opacity: 1, translate: "0 0", scale: "1" },
})

const styles = {
  hero: css({ position: "relative" }),
  inner: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: { base: spacing[10], [breakpoint.md]: spacing[14] },
    paddingInline: { base: spacing[5], [breakpoint.md]: spacing[10] },
    paddingBlockStart: { base: spacing[10], [breakpoint.md]: spacing[20] },
    paddingBlockEnd: { base: spacing[12], [breakpoint.md]: spacing[20] },
  }),
  // The claim: what is released, the headline at the page's width, then the lede with the way
  // in at the row's end.
  top: css({ display: "grid", gap: spacing[6], justifyItems: "start" }),
  under: css({
    display: "grid",
    alignItems: "end",
    width: "100%",
    columnGap: spacing[8],
    rowGap: spacing[6],
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 1fr) auto",
    },
  }),
  status: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing["2.5"],
    fontFamily: fontFamily.mono,
    fontSize: textSize.label,
    lineHeight: textLeading.label,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: { base: tone.quiet, ":hover": tone.ink },
    textDecorationLine: "none",
    transitionProperty: "color",
    transitionDuration: "150ms",
  }),
  // The mark beside a label: a small field of its own.
  bud: css({
    width: "0.75rem",
    height: "0.75rem",
    borderRadius: "0.25rem",
  }),
  title: css({
    margin: 0,
    fontFamily: fontFamily.heading,
    fontSize: textSize.display1,
    lineHeight: textLeading.display1,
    letterSpacing: textTracking.display1,
    fontWeight: 500,
    color: tone.ink,
  }),
  // The second thought of the headline, in grey, on a line of its own.
  titleQuiet: css({ display: "block", color: tone.faint }),
  actions: css({ display: "flex", flexWrap: "wrap", gap: spacing[2] }),
  go: css({
    display: "inline-flex",
    alignItems: "center",
    height: "2.75rem",
    paddingInline: spacing[5],
    borderRadius: "0.625rem",
    backgroundColor: tone.ink,
    fontSize: "0.9375rem",
    fontWeight: 500,
    color: tone.onInk,
    textDecorationLine: "none",
    whiteSpace: "nowrap",
    scale: { base: "1", ":active": "0.97" },
    transitionProperty: "scale",
    transitionDuration: "150ms",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: tone.blue,
  }),
  // The command, as a key beside the first: what you would type, taken with one press.
  command: css({
    display: "inline-flex",
    alignItems: "center",
    gap: spacing[3],
    height: "2.75rem",
    paddingInline: spacing[4],
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: tone.line,
    borderRadius: "0.625rem",
    backgroundColor: { base: tone.paper, ":hover": tone.mist },
    boxShadow: `0 1px 2px ${tone.line}`,
    fontFamily: fontFamily.mono,
    fontSize: "0.8125rem",
    color: tone.ink,
    position: "relative",
    cursor: "pointer",
    whiteSpace: "nowrap",
    scale: { base: "1", ":active": "0.97" },
    transitionProperty: "scale, background-color",
    transitionDuration: "150ms",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: tone.blue,
  }),
  prompt: css({ color: tone.faint, userSelect: "none" }),
  // The mark at the command's end, on a small tile: what a press does, and that it took.
  copyTile: css({
    display: "grid",
    placeItems: "center",
    width: "1.75rem",
    height: "1.75rem",
    marginInlineEnd: `calc(${spacing[2]} * -1)`,
    borderRadius: "0.4375rem",
    backgroundColor: {
      base: tone.mist,
      ":is(button:hover *)": tone.paper,
    },
    boxShadow: `inset 0 0 0 1px ${tone.line}`,
    color: tone.quiet,
  }),
  // Said to assistive technology only: the mark says it to the eye.
  said: css({
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  }),
  lede: css({
    margin: 0,
    maxWidth: "38rem",
    fontSize: textSize.lede,
    lineHeight: textLeading.lede,
    color: tone.quiet,
    textWrap: "pretty",
  }),

  // The steps and their cards.
  work: css({
    display: "grid",
    alignItems: "start",
    gap: { base: spacing[6], [breakpoint.lg]: spacing[8] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.lg]: "minmax(0, 17rem) minmax(0, 1fr)",
    },
  }),
  // Below `md` each card says its own step, so the list would only repeat them.
  steps: css({
    display: { base: "none", [breakpoint.md]: "grid" },
    margin: 0,
    padding: 0,
    listStyleType: "none",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: tone.line,
  }),
  step: css({
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: tone.line,
  }),
  // A step's name is a control: it opens the step and brings its card forward.
  pick: css({
    display: "grid",
    gridTemplateColumns: "1.75rem minmax(0, 1fr)",
    alignItems: "baseline",
    width: "100%",
    paddingBlock: spacing[5],
    paddingInline: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    fontFamily: fontFamily.sans,
    fontSize: "1.25rem",
    lineHeight: "1.3",
    fontWeight: 500,
    letterSpacing: "-0.02em",
    textAlign: "start",
    color: { base: tone.faint, ":hover": tone.ink },
    cursor: "pointer",
    transitionProperty: "color",
    transitionDuration: "200ms",
    outlineStyle: { base: "none", ":focus-visible": "solid" },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: tone.blue,
  }),
  pickOn: css({ color: { base: tone.ink, ":hover": tone.ink } }),
  number: css({
    fontFamily: fontFamily.mono,
    fontSize: "0.6875rem",
    fontWeight: 400,
    letterSpacing: 0,
    color: tone.faint,
  }),
  // The open step's sentence: the row grows to hold it, and closes again.
  more: css({
    display: "grid",
    gridTemplateRows: "0fr",
    transitionProperty: "grid-template-rows",
    transitionDuration: { base: "320ms", [REDUCED]: "0s" },
    transitionTimingFunction: EASE,
  }),
  moreOn: css({ gridTemplateRows: "1fr" }),
  moreInner: css({ minHeight: 0, overflow: "hidden" }),
  text: css({
    margin: 0,
    paddingInlineStart: "1.75rem",
    paddingBlockEnd: spacing[5],
    fontSize: "0.9375rem",
    lineHeight: "1.6",
    color: tone.quiet,
    textWrap: "pretty",
  }),

  slot: css({ display: "grid", gap: spacing[3], minWidth: 0 }),
  // A card's own step, under it, on a phone.
  caption: css({
    display: { base: "grid", [breakpoint.md]: "none" },
    gridTemplateColumns: "1.75rem minmax(0, 1fr)",
    alignItems: "baseline",
    rowGap: spacing[1],
    paddingInline: spacing[1],
    paddingBlockEnd: spacing[4],
  }),
  captionTitle: css({
    fontSize: "1.125rem",
    fontWeight: 500,
    letterSpacing: "-0.02em",
    color: tone.ink,
  }),
  captionText: css({
    gridColumn: "2",
    margin: 0,
    fontSize: "0.9375rem",
    lineHeight: "1.6",
    color: tone.quiet,
    textWrap: "pretty",
  }),
  cards: css({
    display: "grid",
    gap: { base: spacing[3], [breakpoint.md]: spacing[4] },
    gridTemplateColumns: {
      base: "minmax(0, 1fr)",
      [breakpoint.md]: "repeat(3, minmax(0, 1fr))",
    },
  }),
  card: css({
    display: "grid",
    placeItems: "center",
    minHeight: {
      base: "17rem",
      [breakpoint.md]: "24rem",
      [breakpoint.xl]: "27rem",
    },
    padding: {
      base: spacing[6],
      [breakpoint.md]: spacing[4],
      [breakpoint.xl]: spacing[6],
    },
    borderRadius: "1.25rem",
    animationName: { base: arrive, [REDUCED]: "none" },
    animationDuration: "800ms",
    animationTimingFunction: EASE,
    animationFillMode: "backwards",
  }),
  // The piece in a card: at rest a little back, and forward while its step is open.
  piece: css({
    width: "100%",
    maxWidth: "21rem",
    overflow: "hidden",
    borderRadius: "1rem",
    textAlign: "start",
    scale: "0.95",
    transitionProperty: "scale",
    transitionDuration: { base: "420ms", [REDUCED]: "0s" },
    transitionTimingFunction: EASE,
  }),
  pieceOn: css({ scale: "1" }),
  // A piece's bar: what it is, and whose turn it is.
  bar: css({
    display: "flex",
    alignItems: "center",
    gap: spacing["2.5"],
    paddingInline: spacing["3.5"],
    height: "2.5rem",
    borderBlockEndWidth: "1px",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: PANE.rim,
    fontSize: "0.75rem",
    whiteSpace: "nowrap",
  }),
  barName: css({ fontWeight: 500, color: tone.ink }),
  barNote: css({
    marginInlineStart: "auto",
    display: {
      base: "inline",
      [breakpoint.md]: "none",
      [breakpoint.xl]: "inline",
    },
    color: tone.faint,
  }),

  // Write: the file as an editor shows it, a number a line, the followed line marked.
  code: css({
    display: "grid",
    paddingBlock: spacing[3],
    fontFamily: fontFamily.mono,
    fontSize: {
      base: "0.75rem",
      [breakpoint.md]: "0.6875rem",
      [breakpoint.xl]: "0.8125rem",
    },
    lineHeight: "1.9",
  }),
  codeLine: css({
    display: "grid",
    gridTemplateColumns: "2.25rem minmax(0, 1fr)",
    alignItems: "baseline",
    boxShadow: "inset 2px 0 0 transparent",
    transitionProperty: "background-color, box-shadow",
    transitionDuration: "220ms",
  }),
  codeLineOn: css({
    backgroundColor: PANE.inner,
    boxShadow: `inset 2px 0 0 ${tone.blue}`,
  }),
  lineNumber: css({
    textAlign: "end",
    paddingInlineEnd: spacing[3],
    fontSize: "0.6875rem",
    color: tone.faint,
    userSelect: "none",
  }),
  codeText: css({
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInlineEnd: spacing[3],
    color: tone.ink,
  }),
  keyword: css({ color: SYNTAX.keyword }),
  call: css({ color: SYNTAX.call }),
  property: css({ color: SYNTAX.property }),
  value: css({ color: SYNTAX.value }),
  mark: css({ color: tone.faint }),

  // Compile: a declaration a row, and the class it became at the row's end.
  rows: css({ display: "grid", gap: spacing["1.5"], padding: spacing["2.5"] }),
  row: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto auto",
    alignItems: "center",
    gap: spacing["1.5"],
    paddingInlineStart: spacing["2.5"],
    paddingInlineEnd: spacing["1.5"],
    height: "2.5rem",
    borderRadius: "0.625rem",
    backgroundColor: PANE.inner,
    fontFamily: fontFamily.mono,
    fontSize: {
      base: "0.75rem",
      [breakpoint.md]: "0.6875rem",
      [breakpoint.xl]: "0.75rem",
    },
    color: tone.quiet,
    transitionProperty: "background-color, color, box-shadow",
    transitionDuration: "220ms",
  }),
  rowOn: css({
    backgroundColor: tone.paper,
    boxShadow: `0 0 0 1px ${PANE.rim}, 0 6px 14px -8px ${PANE.fall}`,
    color: tone.ink,
  }),
  rowText: css({
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  }),
  rowArrow: css({
    color: tone.faint,
    translate: "0 0",
    transitionProperty: "translate, color",
    transitionDuration: { base: "260ms", [REDUCED]: "0s" },
    transitionTimingFunction: EASE,
  }),
  rowArrowOn: css({ color: tone.blue, translate: "3px 0" }),
  className: css({
    paddingInline: spacing[2],
    paddingBlock: "0.125rem",
    borderRadius: "0.375rem",
    backgroundColor: tone.paper,
    boxShadow: `inset 0 0 0 1px ${PANE.rim}`,
    color: tone.ink,
  }),
  classNameOn: css({
    backgroundColor: tone.ink,
    boxShadow: "none",
    color: tone.onInk,
  }),
  tally: css({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
    paddingInline: spacing[4],
    height: "2.5rem",
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: PANE.rim,
    fontSize: "0.75rem",
    color: tone.quiet,
  }),
  tallyValue: css({ fontWeight: 500, color: tone.ink }),

  // Ship: the card itself as the browser draws it, the classes on it, and the rule behind one.
  shipped: css({ display: "grid", gap: spacing[3], padding: spacing[3] }),
  preview: css({
    display: "grid",
    gap: "0.375rem",
    padding: "1rem",
    borderRadius: "0.75rem",
    backgroundColor: PANE.inner,
  }),
  previewTitle: css({
    fontSize: "0.9375rem",
    fontWeight: 500,
    letterSpacing: "-0.01em",
    color: tone.ink,
  }),
  previewText: css({
    fontSize: "0.8125rem",
    lineHeight: "1.5",
    color: tone.quiet,
  }),
  classes: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing["1.5"],
    fontFamily: fontFamily.mono,
    fontSize: "0.75rem",
    color: tone.faint,
  }),
  rule: css({
    paddingInline: spacing[4],
    paddingBlock: spacing[2],
    // Room for the longest rule on two lines, kept for the short ones: the pane does not step
    // as the declaration followed changes.
    minHeight: "3.75rem",
    display: "flex",
    alignItems: "center",
    borderBlockStartWidth: "1px",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: PANE.rim,
    fontFamily: fontFamily.mono,
    fontSize: {
      base: "0.75rem",
      [breakpoint.md]: "0.6875rem",
      [breakpoint.xl]: "0.75rem",
    },
    lineHeight: "1.6",
    color: tone.ink,
  }),
  ruleText: css({
    minWidth: 0,
    overflowWrap: "anywhere",
    animationName: { base: settle, [REDUCED]: "none" },
    animationDuration: "300ms",
    animationTimingFunction: EASE,
    animationFillMode: "backwards",
  }),
}

/** The install command as a key: a press takes it, and the mark at its end says so. */
function Command() {
  const [copied, copy] = useCopied()
  return (
    <button
      type="button"
      sx={styles.command}
      aria-label={`Copy the command: ${COMMAND}`}
      onClick={() => copy(COMMAND)}
    >
      <span sx={styles.prompt} aria-hidden="true">
        $
      </span>
      {COMMAND}
      <span sx={styles.copyTile}>
        <CopyMark copied={copied} />
      </span>
      <span sx={styles.said} aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  )
}

/** A piece's bar: its name, and a word for whose turn it is. */
function Bar({ name, note }: { name: string; note: string }) {
  return (
    <div sx={styles.bar}>
      <span sx={styles.barName}>{name}</span>
      <span sx={styles.barNote}>{note}</span>
    </div>
  )
}

/** Write: the card's style in its file, as an editor shows it. */
function Source({ on, lit }: { on: boolean; lit: number }) {
  return (
    <div sx={[pane, styles.piece, on ? styles.pieceOn : null]}>
      <Bar name="card.tsx" note="You write" />
      <div sx={styles.code}>
        <span sx={styles.codeLine}>
          <span sx={styles.lineNumber}>1</span>
          <span sx={styles.codeText}>
            <span sx={styles.keyword}>const</span> card ={" "}
            <span sx={styles.call}>css</span>
            <span sx={styles.mark}>{"({"}</span>
          </span>
        </span>
        {DECLARATIONS.map((item, index) => (
          <span
            key={item.property}
            sx={[styles.codeLine, lit === index ? styles.codeLineOn : null]}
          >
            <span sx={styles.lineNumber}>{index + 2}</span>
            <span sx={styles.codeText}>
              {"  "}
              <span sx={styles.property}>{item.property}</span>
              <span sx={styles.mark}>:</span>{" "}
              <span sx={styles.value}>{item.source}</span>
              <span sx={styles.mark}>,</span>
            </span>
          </span>
        ))}
        <span sx={styles.codeLine}>
          <span sx={styles.lineNumber}>{DECLARATIONS.length + 2}</span>
          <span sx={styles.codeText}>
            <span sx={styles.mark}>{"})"}</span>
          </span>
        </span>
      </div>
    </div>
  )
}

/** Compile: each declaration, and the class the compiler made of it. */
function Build({ on, lit }: { on: boolean; lit: number }) {
  return (
    <div sx={[pane, styles.piece, on ? styles.pieceOn : null]}>
      <Bar name="kirana-style build" note="At build" />
      <div sx={styles.rows}>
        {DECLARATIONS.map((item, index) => {
          const here = lit === index
          return (
            <span key={item.name} sx={[styles.row, here ? styles.rowOn : null]}>
              <span sx={styles.rowText}>{item.rule}</span>
              <span
                sx={[styles.rowArrow, here ? styles.rowArrowOn : null]}
                aria-hidden="true"
              >
                →
              </span>
              <span sx={[styles.className, here ? styles.classNameOn : null]}>
                .{item.name}
              </span>
            </span>
          )
        })}
      </div>
      <div sx={styles.tally}>
        <span>
          <span sx={styles.tallyValue}>{DECLARATIONS.length}</span> declarations
        </span>
        <span>
          <span sx={styles.tallyValue}>{DECLARATIONS.length}</span> classes
        </span>
      </div>
    </div>
  )
}

/** Ship: the card as the browser draws it, the classes on it, and the rule behind one. */
function Sheet({ on, lit }: { on: boolean; lit: number }) {
  const chosen = DECLARATIONS[lit]!
  return (
    <div sx={[pane, styles.piece, on ? styles.pieceOn : null]}>
      <Bar name="In the browser" note="You ship" />
      <div sx={styles.shipped}>
        <div sx={styles.preview}>
          <span sx={styles.previewTitle}>A card</span>
          <span sx={styles.previewText}>
            Three declarations, three classes, no style engine.
          </span>
        </div>
        <div sx={styles.classes}>
          class=
          {DECLARATIONS.map((item, index) => (
            <span
              key={item.name}
              sx={[styles.className, lit === index ? styles.classNameOn : null]}
            >
              {item.name}
            </span>
          ))}
        </div>
      </div>
      <div sx={styles.rule}>
        <span key={chosen.name} sx={styles.ruleText}>
          .{chosen.name} <span sx={styles.mark}>{"{"}</span> {chosen.rule}{" "}
          <span sx={styles.mark}>{"}"}</span>
        </span>
      </div>
    </div>
  )
}

const WAYS = [field.ember, field.azure, field.orchid] as const

/** The three steps: the list, and a card each. One declaration is followed across all three. */
function Work() {
  const [open, setOpen] = useState(0)
  const [held, setHeld] = useState(false)
  const [lit, setLit] = useState(0)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = setInterval(() => {
      setLit((index) => (index + 1) % DECLARATIONS.length)
    }, 1800)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (held) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = setInterval(
      () => setOpen((index) => (index + 1) % STEPS.length),
      5400
    )
    return () => clearInterval(timer)
  }, [held])
  const hold = (index: number) => {
    setOpen(index)
    setHeld(true)
  }
  const pieces = [Source, Build, Sheet] as const
  return (
    <div
      sx={styles.work}
      onPointerLeave={() => setHeld(false)}
      onBlur={() => setHeld(false)}
    >
      <ol sx={styles.steps}>
        {STEPS.map((step, index) => {
          const on = index === open
          return (
            <li key={step.label} sx={styles.step}>
              <button
                type="button"
                sx={[styles.pick, on ? styles.pickOn : null]}
                aria-expanded={on}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") hold(index)
                }}
                onFocus={() => hold(index)}
                onClick={() => hold(index)}
              >
                <span sx={styles.number}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                {step.label}
              </button>
              <div sx={[styles.more, on ? styles.moreOn : null]}>
                <div sx={styles.moreInner}>
                  <p sx={styles.text}>{step.text}</p>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <div sx={styles.cards}>
        {pieces.map((Piece, index) => (
          <div key={STEPS[index]!.label} sx={styles.slot}>
            <div
              sx={[field.base, WAYS[index], styles.card]}
              style={{ animationDelay: `${120 + index * 90}ms` }}
              data-card=""
              aria-hidden="true"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") hold(index)
              }}
            >
              <Piece on={index === open} lit={lit} />
            </div>
            <p sx={styles.caption}>
              <span sx={styles.number}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <span sx={styles.captionTitle}>{STEPS[index]!.label}</span>
              <span sx={styles.captionText}>{STEPS[index]!.text}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Hero() {
  return (
    <header sx={styles.hero}>
      <Rail sx={styles.inner}>
        <div sx={styles.top}>
          <DocsLink href="/changelog" sx={styles.status}>
            <span
              sx={[field.base, field.dawn, styles.bud]}
              aria-hidden="true"
            />
            Kirana {VERSION} is on npm
          </DocsLink>
          <h1 sx={styles.title}>
            Styles beside your components.
            <span sx={styles.titleQuiet}>One stylesheet in the build.</span>
          </h1>
          <div sx={styles.under}>
            <p sx={styles.lede}>
              Typed style objects, compiled by a Rust engine into atomic CSS at
              build time. A misspelt property, condition or token fails the
              build with a code, the line and the fix.
            </p>
            <div sx={styles.actions}>
              <DocsLink href="/docs/start/quick-start" sx={styles.go}>
                Quick start
              </DocsLink>
              <Command />
            </div>
          </div>
        </div>
        <Work />
      </Rail>
    </header>
  )
}
