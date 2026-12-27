import { css, fallback, keyframes, relation, select } from "@kirana-style/core"

import { ctx, scrollFadeCtx } from "@workspace/ui/lib/kirana/context"
import {
  alpha,
  font,
  fontSize,
  radius,
  theme,
} from "@workspace/ui/lib/kirana/tokens"

const revealStart = keyframes({
  from: { [scrollFadeCtx.start]: "0px" },
  to: {
    [scrollFadeCtx.start]: fallback(
      scrollFadeCtx.startSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})
const revealEnd = keyframes({
  from: {
    [scrollFadeCtx.end]: fallback(
      scrollFadeCtx.endSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
  to: { [scrollFadeCtx.end]: "0px" },
})
const revealTop = keyframes({
  from: { [scrollFadeCtx.top]: "0px" },
  to: {
    [scrollFadeCtx.top]: fallback(
      scrollFadeCtx.topSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})
const revealBottom = keyframes({
  from: {
    [scrollFadeCtx.bottom]: fallback(
      scrollFadeCtx.bottomSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
  to: { [scrollFadeCtx.bottom]: "0px" },
})

export const codeBlockScope = relation("code-block")

export const codeBlockContentScope = relation("code-block-content")

export const codeBlock = {
  root: css(codeBlockScope.anchor, {
    position: "relative",
    display: "flex",
    width: "100%",
    minWidth: "0",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.lg,
    fontSize: { base: fontSize.sm, '[data-size="sm"]': fontSize.xs },
    lineHeight: { base: "1.42858", '[data-size="sm"]': "1.33334" },
    borderWidth: "1px",
    borderColor: {
      base: theme.input,
      ':has(> [data-slot="code-block-content"]:focus-visible)': theme.ring,
      '[data-variant="destructive"]': {
        base: `light-dark(${alpha.destructive30}, ${alpha.destructive40})`,
        ':has(> [data-slot="code-block-content"]:focus-visible)': `light-dark(${alpha.destructive30}, ${alpha.destructive40})`,
      },
    },
    color: {
      base: theme.foreground,
      '[data-variant="destructive"]': theme.destructive,
    },
    backgroundColor: {
      base: `light-dark(transparent, ${alpha.input30})`,
      '[data-variant="destructive"]': "transparent",
    },
    boxShadow: {
      ':has(> [data-slot="code-block-content"]:focus-visible)': `0 0 0 3px ${alpha.ring50}`,
    },
  }),
  header: css({
    display: "flex",
    minWidth: "0",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.5rem",
    paddingInline: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    paddingTop: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    color: {
      base: theme.mutedForeground,
      [codeBlockScope.within('[data-variant="destructive"]')]:
        theme.destructive,
    },
    [select.child(':has(> [data-slot="code-block-title"])')]: { minWidth: "0" },
  }),
  footer: css({
    display: "flex",
    minWidth: "0",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.5rem",
    paddingInline: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    paddingBottom: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    color: theme.mutedForeground,
  }),
  title: css({
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.sans,
    fontSize: {
      base: fontSize.sm,
      [codeBlockScope.within('[data-size="sm"]')]: fontSize.xs,
    },
    lineHeight: {
      base: "1.42858",
      [codeBlockScope.within('[data-size="sm"]')]: "1.33334",
    },
    fontWeight: "500",
    color: {
      base: theme.foreground,
      [codeBlockScope.within('[data-variant="destructive"]')]:
        theme.destructive,
    },
    [ctx.iconSize]: "0.875rem",
    [select.descendant("svg")]: {
      pointerEvents: "none",
      display: "inline-block",
      verticalAlign: "middle",
      width: ctx.iconSize,
      height: ctx.iconSize,
    },
    [select.child("svg")]: { marginInlineEnd: "0.375rem" },
  }),
  actions: css({
    marginInlineStart: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.25rem",
    marginBlock: { base: "calc(0.25rem * -1)", [codeBlockScope.parent()]: "0" },
    marginInlineEnd: {
      base: "calc(0.375rem * -1)",
      [codeBlockScope.parent()]: "0",
    },
    position: { [codeBlockScope.parent()]: "absolute" },
    zIndex: { [codeBlockScope.parent()]: 10 },
    opacity: {
      [codeBlockScope.parent()]: {
        base: 0,
        [codeBlockScope.within(":hover")]: 1,
        [codeBlockScope.within(":focus-within")]: 1,
        "@media (pointer: coarse)": 1,
      },
    },
    transitionProperty: { [codeBlockScope.parent()]: "opacity" },
    transitionDuration: { [codeBlockScope.parent()]: "150ms" },
    transitionTimingFunction: {
      [codeBlockScope.parent()]: "cubic-bezier(0.4, 0, 0.2, 1)",
    },
    top: {
      [codeBlockScope.parent()]: {
        base: "0.5rem",
        [codeBlockScope.within('[data-size="sm"]')]: "0.375rem",
      },
    },
    insetInlineEnd: {
      [codeBlockScope.parent()]: {
        base: "0.5rem",
        [codeBlockScope.within('[data-size="sm"]')]: "0.375rem",
      },
    },
    [select.child("button")]: {
      backgroundColor: { [codeBlockScope.parent()]: theme.background },
      boxShadow: {
        [codeBlockScope.parent()]: `0 0 0 1px color-mix(in oklab, ${theme.foreground} 10%, transparent)`,
      },
    },
  }),
  copyButton: css({}),
  content: css(codeBlockContentScope.anchor, {
    maskComposite: "intersect",
    maskRepeat: "no-repeat",
    animationName: {
      "@supports (animation-timeline: scroll())": `${revealStart}, ${revealEnd}`,
    },
    animationDuration: {
      "@supports (animation-timeline: scroll())": "1ms, 1ms",
    },
    animationTimingFunction: {
      "@supports (animation-timeline: scroll())": "ease-in-out, ease-in-out",
    },
    animationDelay: { "@supports (animation-timeline: scroll())": "0s, 0s" },
    animationIterationCount: {
      "@supports (animation-timeline: scroll())": "1, 1",
    },
    animationDirection: {
      "@supports (animation-timeline: scroll())": "normal, normal",
    },
    animationTimeline: {
      "@supports (animation-timeline: scroll())":
        "scroll(self inline), scroll(self inline)",
    },
    animationRange: {
      "@supports (animation-timeline: scroll())": `0 ${fallback(scrollFadeCtx.reveal, "6rem")}, calc(100% - ${fallback(scrollFadeCtx.reveal, "6rem")}) 100%`,
    },
    animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
    maskImage: {
      "*": null,
      base: `linear-gradient(to right, transparent 0, #000 ${scrollFadeCtx.start}, #000 calc(100% - ${scrollFadeCtx.end}), transparent 100%)`,
      ":dir(rtl)": `linear-gradient(to left, transparent 0, #000 ${scrollFadeCtx.start}, #000 calc(100% - ${scrollFadeCtx.end}), transparent 100%)`,
    },
    [scrollFadeCtx.start]: {
      "@supports not (animation-timeline: scroll())": fallback(
        scrollFadeCtx.startSize,
        scrollFadeCtx.size,
        "min(12%, 2.5rem)"
      ),
    },
    [scrollFadeCtx.end]: {
      "@supports not (animation-timeline: scroll())": fallback(
        scrollFadeCtx.endSize,
        scrollFadeCtx.size,
        "min(12%, 2.5rem)"
      ),
    },
    minHeight: "0",
    minWidth: "0",
    overflow: "auto",
    scrollbarWidth: "thin",
    textAlign: "start",
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
    outlineStyle: "none",
    lineHeight: "1.625",
    paddingInline: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    paddingTop: {
      base: "0.75rem",
      [codeBlockScope.within(':has([data-slot="code-block-header"])')]:
        "0.5rem",
      [codeBlockScope.within('[data-size="sm"]')]: {
        base: "0.625rem",
        [codeBlockScope.within(':has([data-slot="code-block-header"])')]:
          "0.375rem",
      },
    },
    paddingBottom: {
      base: "0.75rem",
      [codeBlockScope.within(':has([data-slot="code-block-footer"])')]:
        "0.5rem",
      [codeBlockScope.within('[data-size="sm"]')]: {
        base: "0.625rem",
        [codeBlockScope.within(':has([data-slot="code-block-footer"])')]:
          "0.5rem",
      },
    },
  }),
  contentWrap: css({
    maskComposite: "intersect",
    maskRepeat: "no-repeat",
    animationName: {
      "@supports (animation-timeline: scroll())": `${revealTop}, ${revealBottom}`,
    },
    animationDuration: {
      "@supports (animation-timeline: scroll())": "1ms, 1ms",
    },
    animationTimingFunction: {
      "@supports (animation-timeline: scroll())": "ease-in-out, ease-in-out",
    },
    animationDelay: { "@supports (animation-timeline: scroll())": "0s, 0s" },
    animationIterationCount: {
      "@supports (animation-timeline: scroll())": "1, 1",
    },
    animationDirection: {
      "@supports (animation-timeline: scroll())": "normal, normal",
    },
    animationTimeline: {
      "@supports (animation-timeline: scroll())":
        "scroll(self y), scroll(self y)",
    },
    animationRange: {
      "@supports (animation-timeline: scroll())": `0 ${fallback(scrollFadeCtx.reveal, "6rem")}, calc(100% - ${fallback(scrollFadeCtx.reveal, "6rem")}) 100%`,
    },
    animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
    maskImage: {
      "*": null,
      base: `linear-gradient(to bottom, transparent 0, #000 ${scrollFadeCtx.top}, #000 calc(100% - ${scrollFadeCtx.bottom}), transparent 100%)`,
    },
    [scrollFadeCtx.top]: {
      "@supports not (animation-timeline: scroll())": fallback(
        scrollFadeCtx.topSize,
        scrollFadeCtx.size,
        "min(12%, 2.5rem)"
      ),
    },
    [scrollFadeCtx.bottom]: {
      "@supports not (animation-timeline: scroll())": fallback(
        scrollFadeCtx.bottomSize,
        scrollFadeCtx.size,
        "min(12%, 2.5rem)"
      ),
    },
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
  }),
  code: css({
    display: "grid",
    minHeight: "1lh",
    minWidth: {
      base: "max-content",
      [codeBlockContentScope.within("[data-wrap]")]: "0",
    },
    alignContent: "start",
    gridTemplateColumns: {
      [codeBlockContentScope.within("[data-numbered]")]: "auto 1fr",
    },
  }),
  line: css({
    position: "relative",
    display: {
      base: "block",
      [codeBlockContentScope.within("[data-numbered]")]: "grid",
    },
    minHeight: "1lh",
    gridColumn: {
      [codeBlockContentScope.within("[data-numbered]")]: "span 2 / span 2",
    },
    gridTemplateColumns: {
      [codeBlockContentScope.within("[data-numbered]")]: "subgrid",
    },
    counterIncrement: {
      [codeBlockContentScope.within("[data-numbered]")]: "line",
    },
    columnGap: { [codeBlockContentScope.within("[data-numbered]")]: "0.75rem" },
    marginInline: {
      base: "calc(0.75rem * -1)",
      [codeBlockScope.within('[data-size="sm"]')]: "calc(0.625rem * -1)",
    },
    paddingInline: {
      base: "0.75rem",
      [codeBlockScope.within('[data-size="sm"]')]: "0.625rem",
    },
    backgroundColor: {
      '[data-variant="highlighted"]': theme.muted,
      '[data-variant="added"]': theme.muted,
      '[data-variant="removed"]': alpha.destructive10,
    },
    "::before": {
      content: {
        [codeBlockContentScope.within("[data-numbered]")]: "counter(line)",
        "@supports (content: counter(line) / '')": {
          [codeBlockContentScope.within("[data-numbered]")]:
            "counter(line) / ''",
        },
      },
      userSelect: "none",
      minWidth: "1.5rem",
      textAlign: "end",
      color: theme.mutedForeground,
    },
    "::after": {
      position: "absolute",
      top: "0",
      insetInlineStart: "0.25rem",
      userSelect: "none",
      color: {
        base: theme.mutedForeground,
        '[data-variant="removed"]': theme.destructive,
      },
      content: {
        '[data-variant="added"]': "'+'",
        '[data-variant="removed"]': "'−'",
      },
    },
  }),
  lineContent: css({ minWidth: "0" }),
}
