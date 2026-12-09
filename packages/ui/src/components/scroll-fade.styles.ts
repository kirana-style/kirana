import { css, fallback, keyframes } from "@kirana-style/core"

import { scrollFadeCtx } from "@workspace/ui/lib/kirana/context"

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

export const scrollFade = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: {
    "@supports (animation-timeline: scroll())": `${revealTop}, ${revealBottom}`,
  },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms, 1ms" },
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
})

export const scrollFadeY = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: {
    "@supports (animation-timeline: scroll())": `${revealTop}, ${revealBottom}`,
  },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms, 1ms" },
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
})

export const scrollFadeX = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: {
    "@supports (animation-timeline: scroll())": `${revealStart}, ${revealEnd}`,
  },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms, 1ms" },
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
})

export const scrollFadeT = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealTop },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self y)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `0 ${fallback(scrollFadeCtx.reveal, "6rem")}`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to bottom, transparent 0, #000 ${scrollFadeCtx.top}, #000 100%)`,
  },
  [scrollFadeCtx.top]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.topSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeB = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealBottom },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self y)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `calc(100% - ${fallback(scrollFadeCtx.reveal, "6rem")}) 100%`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to bottom, #000 0, #000 calc(100% - ${scrollFadeCtx.bottom}), transparent 100%)`,
  },
  [scrollFadeCtx.bottom]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.bottomSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeL = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealStart },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self x)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `0 ${fallback(scrollFadeCtx.reveal, "6rem")}`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to right, transparent 0, #000 ${scrollFadeCtx.start}, #000 100%)`,
  },
  [scrollFadeCtx.start]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.startSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeR = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealEnd },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self x)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `calc(100% - ${fallback(scrollFadeCtx.reveal, "6rem")}) 100%`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to right, #000 0, #000 calc(100% - ${scrollFadeCtx.end}), transparent 100%)`,
  },
  [scrollFadeCtx.end]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.endSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeS = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealStart },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self inline)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `0 ${fallback(scrollFadeCtx.reveal, "6rem")}`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to right, transparent 0, #000 ${scrollFadeCtx.start}, #000 100%)`,
    ":dir(rtl)": `linear-gradient(to left, transparent 0, #000 ${scrollFadeCtx.start}, #000 100%)`,
  },
  [scrollFadeCtx.start]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.startSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeE = css({
  maskComposite: "intersect",
  maskRepeat: "no-repeat",
  animationName: { "@supports (animation-timeline: scroll())": revealEnd },
  animationDuration: { "@supports (animation-timeline: scroll())": "1ms" },
  animationTimingFunction: {
    "@supports (animation-timeline: scroll())": "ease-in-out",
  },
  animationDelay: { "@supports (animation-timeline: scroll())": "0s" },
  animationIterationCount: { "@supports (animation-timeline: scroll())": "1" },
  animationDirection: { "@supports (animation-timeline: scroll())": "normal" },
  animationTimeline: {
    "@supports (animation-timeline: scroll())": "scroll(self inline)",
  },
  animationRange: {
    "@supports (animation-timeline: scroll())": `calc(100% - ${fallback(scrollFadeCtx.reveal, "6rem")}) 100%`,
  },
  animationFillMode: { "@supports (animation-timeline: scroll())": "both" },
  maskImage: {
    "*": null,
    base: `linear-gradient(to right, #000 0, #000 calc(100% - ${scrollFadeCtx.end}), transparent 100%)`,
    ":dir(rtl)": `linear-gradient(to left, #000 0, #000 calc(100% - ${scrollFadeCtx.end}), transparent 100%)`,
  },
  [scrollFadeCtx.end]: {
    "@supports not (animation-timeline: scroll())": fallback(
      scrollFadeCtx.endSize,
      scrollFadeCtx.size,
      "min(12%, 2.5rem)"
    ),
  },
})

export const scrollFadeNone = css({ maskImage: { "*": null, base: "none" } })
