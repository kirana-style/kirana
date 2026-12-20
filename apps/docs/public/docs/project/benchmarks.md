# Benchmarks
Source: https://kirana.style/docs/project/benchmarks

# Benchmarks

Every number the site quotes comes from
[kirana-lab](https://github.com/kirana-style/kirana-lab), a public repository
that builds the same three applications three ways: with the published Kirana
release, with a StyleX port and with the Tailwind original. The StyleX port is
built twice, by StyleX's Babel plugin and by its Rust compiler on SWC, so a
comparison with StyleX holds whichever one you use. It measures on every Kirana
release and once a week, so an update to StyleX or Tailwind shows up too, and the
site takes the newest run through a pull request.

The figures below are Kirana 0.4.9.

## What the numbers include

A styling compiler can be timed on a few lines in memory, or on an application.
The two answer different questions, and only the second is the one you have.
Every headline number here is the second kind:

- **Real applications, built whole.** The corpus is a demo page, sixty-odd
  shadcn/ui blocks and a page for every component, written three times, plus a
  large order table. Each number is that app's own production build, cold, from
  source. Parsing, extracting, transforming, bundling and minifying are all
  inside the time, and the sizes are the files a browser downloads.
- **The release you would install.** Kirana comes from npm at the measured
  version, never from a build of this repository, and StyleX and Tailwind from
  their own pinned releases.
- **The same pages in every build.** Before anything is timed, every element on
  every route is compared property by property, at three widths in both colour
  schemes. A run whose builds do not render alike is published as a pre-release,
  and the site does not take it.
- **A difference only where the rounds show one.** Each cell is a median over
  interleaved rounds, with a 95 % confidence interval. A ratio whose interval
  includes 1 is "level", in Kirana's favour or not.
- **What is not counted.** No input is prepared in advance, no compiler is timed
  apart from its bundler, and no figure is one fast round. The scale curve,
  generated components of growing size, is reported on its own and never as a
  headline.

| | |
| --- | --- |
| Kirana | 0.4.9, from npm |
| Date | 2026-12-20 |
| Versions | @stylexjs/stylex 0.19.2, @stylexjs/unplugin 0.19.2, @stylexswc/unplugin 0.20.2, @stylexswc/rs-compiler 0.20.2, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, vite 8.4.2, react 19.3.1 |
| Machine | GitHub-hosted runner, 4 cores (AMD EPYC 9V45), 16 GB, Linux 7.0.0-1024-azure |
| Tools | Node.js 26.3.0, Bun 1.4.3, Chrome 159.0.8154.112 |
| Rounds | 10 cold builds per app after 1 warm-up; 20 browser runs; 20 rounds at each large-dom size; 10 cold builds at each scale-curve size |
| No sample | Tailwind, CPU throttled 6×: Hover, style recalc; Hover, recalcs; Layout. The hover failed (hover: Timeout 5000ms exceeded.) in all 20 rounds. |
| Scale curve | its own GitHub-hosted runner, 4 cores (AMD EPYC 9V74), 16 GB |
| Conformance | web passed, blocks passed, examples passed, scale-curve/100 passed, scale-curve/1000 passed, scale-curve/10000 passed, large-dom passed |
| Run | https://github.com/kirana-style/kirana-lab/actions/runs/50605379754 |

## How to read it

Each cell is the median of every round. **Kirana ÷ StyleX** is Kirana's median
over StyleX's, so below 1 is lower for Kirana, and lower is better for every
measure. Beside each ratio is its 95 % confidence interval, from resampling the
rounds, and a difference is called one only when that interval excludes 1. A
ratio whose interval includes 1 is "no clear difference", and the site words it
as "level".

**StyleX** is the port built by StyleX's Babel plugin, and **StyleX (SWC)** the
same port built by `@stylexswc/unplugin`. Where the site makes one claim about
StyleX, it compares Kirana with whichever of the two Kirana does less well
against on that measure, and names it.

Before anything is timed, the builds of each app are crawled and compared
property by property, at three widths in both colour schemes; the SWC build is
compared with the Babel one. A run whose builds
do not render alike publishes its numbers as a pre-release, and the site does not
take them.

## Where Kirana is behind

Every measure on which Kirana measured higher, by its interval:

- Filter, to the next frame, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.031× Tailwind (1.004–1.064)
- JavaScript heap, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.005× Tailwind (1.002–1.007)
- Filter, to the next frame, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.06× Tailwind (1.02–1.09)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.09× StyleX (1.01–1.16)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.20× StyleX (SWC) (1.02–1.46)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.31× Tailwind (1.15–1.40)
- JavaScript heap, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.03× Tailwind (1.03–1.03)
- Build, cold, the scale curve, 10,000 components: 1.14× Tailwind (1.11–1.17)

## Build and output

Builds are each app's own `vite build`, cold (its output and Vite's cache removed
first), and interleaved, so a round builds Kirana, StyleX, StyleX (SWC) and
Tailwind in turn and a machine that slows down slows them all. Sizes are every client asset of the
type, each compressed on its own as a browser receives it: gzip at level 9,
brotli at quality 11.

### All three apps

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 5.57 s | 18.68 s | 7.65 s | 5.88 s | 0.30× (0.29–0.30) lower | 0.73× (0.71–0.75) lower | 0.95× (0.92–0.98) lower |
| CSS | 220.7 kB | 227.8 kB | 232.5 kB | 586.6 kB | 0.97× (0.97–0.97) lower | 0.95× (0.95–0.95) lower | 0.38× (0.38–0.38) lower |
| CSS, gzip | 49.1 kB | 62.4 kB | 62.8 kB | 86.5 kB | 0.79× (0.79–0.79) lower | 0.78× (0.78–0.78) lower | 0.57× (0.57–0.57) lower |
| CSS, brotli | 40.6 kB | 55.2 kB | 55.4 kB | 68.8 kB | 0.74× (0.74–0.74) lower | 0.73× (0.73–0.73) lower | 0.59× (0.59–0.59) lower |
| JavaScript | 4.82 MB | 4.91 MB | 4.91 MB | 5.04 MB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.96× (0.96–0.96) lower |
| JavaScript, gzip | 1.52 MB | 1.58 MB | 1.58 MB | 1.57 MB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower |
| CSS + JavaScript, gzip | 1.57 MB | 1.64 MB | 1.64 MB | 1.66 MB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower |
| Style rules | 4,153 | 3,884 | 4,022 | 2,467 | not judged | not judged | not judged |
| Declarations | 4,606 | 4,376 | 4,505 | 3,681 | not judged | not judged | not judged |

Style rules and declarations are shown without a verdict: an atomic stylesheet
always has more, smaller rules, and what that costs is measured by the sizes and
the browser times.

### apps/web

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 1.45 s | 3.52 s | 1.91 s | 1.57 s | 0.41× (0.40–0.43) lower | 0.76× (0.72–0.79) lower | 0.92× (0.89–0.94) lower |
| CSS | 63.9 kB | 65.1 kB | 66.5 kB | 184.1 kB | 0.98× (0.98–0.98) lower | 0.96× (0.96–0.96) lower | 0.35× (0.35–0.35) lower |
| CSS, gzip | 14.2 kB | 17.7 kB | 17.8 kB | 26.7 kB | 0.80× (0.80–0.80) lower | 0.80× (0.80–0.80) lower | 0.53× (0.53–0.53) lower |
| CSS, brotli | 11.8 kB | 15.8 kB | 15.9 kB | 21.4 kB | 0.75× (0.75–0.75) lower | 0.75× (0.75–0.75) lower | 0.55× (0.55–0.55) lower |
| JavaScript | 849.4 kB | 874.6 kB | 873.8 kB | 889.0 kB | 0.97× (0.97–0.97) lower | 0.97× (0.97–0.97) lower | 0.96× (0.96–0.96) lower |
| JavaScript, gzip | 273.0 kB | 284.7 kB | 284.5 kB | 282.3 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower |
| CSS + JavaScript, gzip | 287.2 kB | 302.5 kB | 302.4 kB | 309.0 kB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 0.93× (0.93–0.93) lower |
| Style rules | 1,145 | 1,060 | 1,102 | 724 | not judged | not judged | not judged |
| Declarations | 1,291 | 1,224 | 1,263 | 1,090 | not judged | not judged | not judged |

### apps/blocks

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 2.06 s | 8.55 s | 2.94 s | 2.16 s | 0.24× (0.23–0.25) lower | 0.70× (0.67–0.73) lower | 0.95× (0.90–0.99) lower |
| CSS | 76.7 kB | 80.8 kB | 82.5 kB | 203.9 kB | 0.95× (0.95–0.95) lower | 0.93× (0.93–0.93) lower | 0.38× (0.38–0.38) lower |
| CSS, gzip | 17.1 kB | 22.0 kB | 22.1 kB | 30.2 kB | 0.78× (0.78–0.78) lower | 0.77× (0.77–0.77) lower | 0.57× (0.57–0.57) lower |
| CSS, brotli | 14.1 kB | 19.4 kB | 19.5 kB | 23.9 kB | 0.73× (0.73–0.73) lower | 0.72× (0.72–0.72) lower | 0.59× (0.59–0.59) lower |
| JavaScript | 1.90 MB | 1.94 MB | 1.94 MB | 2.02 MB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.94× (0.94–0.94) lower |
| JavaScript, gzip | 626.7 kB | 654.5 kB | 654.6 kB | 657.8 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.95× (0.95–0.95) lower |
| CSS + JavaScript, gzip | 643.8 kB | 676.5 kB | 676.7 kB | 688.0 kB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 0.94× (0.94–0.94) lower |
| Style rules | 1,477 | 1,407 | 1,455 | 881 | not judged | not judged | not judged |
| Declarations | 1,631 | 1,571 | 1,616 | 1,298 | not judged | not judged | not judged |

### apps/examples

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 2.04 s | 6.62 s | 2.78 s | 2.13 s | 0.31× (0.30–0.32) lower | 0.73× (0.72–0.75) lower | 0.96× (0.94–0.99) lower |
| CSS | 80.1 kB | 81.9 kB | 83.5 kB | 198.6 kB | 0.98× (0.98–0.98) lower | 0.96× (0.96–0.96) lower | 0.40× (0.40–0.40) lower |
| CSS, gzip | 17.9 kB | 22.7 kB | 22.8 kB | 29.6 kB | 0.79× (0.79–0.79) lower | 0.78× (0.78–0.78) lower | 0.60× (0.60–0.60) lower |
| CSS, brotli | 14.7 kB | 20.0 kB | 20.1 kB | 23.5 kB | 0.73× (0.73–0.73) lower | 0.73× (0.73–0.73) lower | 0.62× (0.62–0.62) lower |
| JavaScript | 2.06 MB | 2.10 MB | 2.10 MB | 2.13 MB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.97× (0.97–0.97) lower |
| JavaScript, gzip | 616.7 kB | 640.3 kB | 639.8 kB | 628.8 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.98× (0.98–0.98) lower |
| CSS + JavaScript, gzip | 634.5 kB | 663.0 kB | 662.6 kB | 658.4 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower |
| Style rules | 1,531 | 1,417 | 1,465 | 862 | not judged | not judged | not judged |
| Declarations | 1,684 | 1,581 | 1,626 | 1,293 | not judged | not judged | not judged |

## In the browser

The `web` app is grown to the same number of elements in each build, the CPU is
throttled, and Chrome's own counters are read through the DevTools protocol: the
style recalculation when the colour scheme switches, a hover, layout, and the
95th percentile of frame times.

### CPU throttled 4×

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Colour-scheme switch, style recalc | 1.75 s | 1.73 s | 1.80 s | 6.45 s | 1.01× (0.97–1.04) no clear difference | 0.97× (0.91–1.02) no clear difference | 0.27× (0.26–0.28) lower |
| Colour-scheme switch, recalcs | 11 | 12 | 11 | 11 | 0.957× (0.909–1.000) no clear difference | 1.000× (0.913–1.100) no clear difference | 1.000× (0.955–1.000) no clear difference |
| Hover, style recalc | 9.5 ms | 9.0 ms | 9.5 ms | 25.2 ms | 1.06× (0.94–1.16) no clear difference | 1.002× (0.935–1.101) no clear difference | 0.38× (0.36–0.41) lower |
| Hover, recalcs | 19 | 19 | 19 | 39 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.49× (0.47–0.49) lower |
| Layout | 15.9 ms | 15.4 ms | 15.8 ms | 16.6 ms | 1.03× (0.93–1.10) no clear difference | 1.01× (0.93–1.07) no clear difference | 0.962× (0.902–1.003) no clear difference |
| Frame time, p95 | 221.8 ms | 214.2 ms | 218.8 ms | 1.56 s | 1.04× (0.94–1.12) no clear difference | 1.01× (0.94–1.07) no clear difference | 0.14× (0.13–0.15) lower |

### CPU throttled 6×

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Colour-scheme switch, style recalc | 2.70 s | 2.68 s | 2.65 s | 9.75 s | 1.01× (0.95–1.07) no clear difference | 1.02× (0.94–1.09) no clear difference | 0.28× (0.26–0.29) lower |
| Colour-scheme switch, recalcs | 11 | 11 | 11 | 11 | 1.048× (1.000–1.100) no clear difference | 1.000× (1.000–1.100) no clear difference | 1.000× (1.000–1.000) no clear difference |
| Hover, style recalc | 13.2 ms | 13.1 ms | 13.3 ms | missing | 1.01× (0.82–1.33) no clear difference | 0.998× (0.779–1.146) no clear difference | no sample |
| Hover, recalcs | 19 | 19 | 19 | missing | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | no sample |
| Layout | 24.3 ms | 23.2 ms | 24.1 ms | missing | 1.05× (0.96–1.13) no clear difference | 1.01× (0.92–1.11) no clear difference | no sample |
| Frame time, p95 | 326.3 ms | 326.1 ms | 329.9 ms | 2.16 s | 1.000× (0.937–1.046) no clear difference | 0.99× (0.94–1.09) no clear difference | 0.15× (0.14–0.16) lower |

## A large page

The demos above are small pages. The large-dom corpus is an order table of
thousands of rows, as an admin screen has, written in each implementation with its
own components: a status badge, a select, an icon button, and an Approve button on
pending orders. Every build renders the same rows, from one seeded generator.

Each round filters the table to the overdue orders and back to all of them, each
timed from the click to the next frame, scrolls through it, moves the pointer
across rows, and reads the JavaScript heap after a garbage collection. The page's
HTML and `class` attributes are its size.

**The app's build**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CSS | 26.5 kB | 32.2 kB | 32.6 kB | 183.3 kB | 0.82× (0.82–0.82) lower | 0.81× (0.81–0.81) lower | 0.14× (0.14–0.14) lower |
| CSS, gzip | 6.7 kB | 9.4 kB | 9.4 kB | 26.6 kB | 0.72× (0.72–0.72) lower | 0.71× (0.71–0.71) lower | 0.25× (0.25–0.25) lower |
| CSS, brotli | 5.6 kB | 8.4 kB | 8.4 kB | 21.4 kB | 0.67× (0.67–0.67) lower | 0.67× (0.67–0.67) lower | 0.26× (0.26–0.26) lower |
| JavaScript | 411.4 kB | 416.1 kB | 415.2 kB | 439.1 kB | 0.99× (0.99–0.99) lower | 0.99× (0.99–0.99) lower | 0.94× (0.94–0.94) lower |
| JavaScript, gzip | 133.1 kB | 135.8 kB | 135.4 kB | 143.1 kB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.93× (0.93–0.93) lower |
| CSS + JavaScript, gzip | 139.8 kB | 145.2 kB | 144.8 kB | 169.7 kB | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower | 0.82× (0.82–0.82) lower |
| Style rules | 459 | 484 | 494 | 710 | not judged | not judged | not judged |
| Declarations | 545 | 644 | 655 | 1,079 | not judged | not judged | not judged |

**1,000 rows, CPU throttled 4×, about 22552 elements**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HTML | 3.92 MB | 4.33 MB | 4.33 MB | 5.76 MB | 0.91× (0.91–0.91) lower | 0.91× (0.91–0.91) lower | 0.68× (0.68–0.68) lower |
| class attributes | 1.38 MB | 1.78 MB | 1.78 MB | 3.20 MB | 0.77× (0.77–0.77) lower | 0.77× (0.77–0.77) lower | 0.43× (0.43–0.43) lower |
| Filter, to the next frame | 233.8 ms | 238.7 ms | 240.8 ms | 226.8 ms | 0.98× (0.95–1.01) no clear difference | 0.97× (0.95–1.01) no clear difference | 1.031× (1.004–1.064) higher |
| Filter, style recalc | 1.6 ms | 1.7 ms | 1.8 ms | 2.3 ms | 0.94× (0.81–1.18) no clear difference | 0.87× (0.79–1.10) no clear difference | 0.70× (0.63–0.87) lower |
| Filter, layout | 35.8 ms | 36.2 ms | 37.5 ms | 37.0 ms | 0.99× (0.96–1.02) no clear difference | 0.96× (0.94–0.99) lower | 0.968× (0.940–0.999) lower |
| Every row again, to the next frame | 1.12 s | 1.16 s | 1.15 s | 1.23 s | 0.97× (0.92–1.02) no clear difference | 0.972× (0.929–0.999) lower | 0.91× (0.87–0.93) lower |
| Every row again, style recalc | 283.6 ms | 287.4 ms | 290.0 ms | 448.0 ms | 0.99× (0.96–1.01) no clear difference | 0.98× (0.96–0.99) lower | 0.63× (0.62–0.64) lower |
| Every row again, layout | 280.4 ms | 289.5 ms | 291.8 ms | 290.3 ms | 0.97× (0.93–1.04) no clear difference | 0.96× (0.93–1.01) no clear difference | 0.97× (0.94–1.02) no clear difference |
| Scroll, frame time p95 | 69.2 ms | 65.3 ms | 68.8 ms | 69.1 ms | 1.06× (0.91–1.24) no clear difference | 1.01× (0.85–1.22) no clear difference | 1.001× (0.836–1.175) no clear difference |
| Scroll, style recalc | 0.9 ms | 1.0 ms | 1.2 ms | 2.3 ms | 0.87× (0.51–1.72) no clear difference | 0.70× (0.43–4.33) no clear difference | 0.38× (0.23–1.16) no clear difference |
| Hover across rows, style recalc | 13.6 ms | 16.2 ms | 15.9 ms | 18.0 ms | 0.84× (0.76–0.93) lower | 0.85× (0.76–0.95) lower | 0.76× (0.70–0.83) lower |
| JavaScript heap | 16.68 MB | 17.58 MB | 17.58 MB | 16.60 MB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 1.005× (1.002–1.007) higher |

**5,000 rows, CPU throttled 4×, about 112608 elements**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HTML | 19.58 MB | 21.63 MB | 21.63 MB | 28.77 MB | 0.91× (0.91–0.91) lower | 0.91× (0.91–0.91) lower | 0.68× (0.68–0.68) lower |
| class attributes | 6.88 MB | 8.88 MB | 8.88 MB | 15.96 MB | 0.77× (0.77–0.77) lower | 0.77× (0.77–0.77) lower | 0.43× (0.43–0.43) lower |
| Filter, to the next frame | 1.50 s | 1.47 s | 1.45 s | 1.41 s | 1.02× (0.98–1.04) no clear difference | 1.03× (0.98–1.06) no clear difference | 1.06× (1.02–1.09) higher |
| Filter, style recalc | 5.0 ms | 5.8 ms | 7.5 ms | 8.9 ms | 0.87× (0.52–1.39) no clear difference | 0.67× (0.48–1.09) no clear difference | 0.56× (0.45–0.86) lower |
| Filter, layout | 367.1 ms | 336.8 ms | 305.2 ms | 280.6 ms | 1.09× (1.01–1.16) higher | 1.20× (1.02–1.46) higher | 1.31× (1.15–1.40) higher |
| Every row again, to the next frame | 7.04 s | 6.92 s | 6.97 s | 7.80 s | 1.02× (0.97–1.05) no clear difference | 1.01× (0.97–1.03) no clear difference | 0.90× (0.87–0.93) lower |
| Every row again, style recalc | 1.59 s | 1.58 s | 1.59 s | 2.41 s | 1.004× (0.984–1.018) no clear difference | 1.001× (0.983–1.015) no clear difference | 0.66× (0.65–0.67) lower |
| Every row again, layout | 2.09 s | 2.07 s | 2.12 s | 2.13 s | 1.01× (0.99–1.03) no clear difference | 0.99× (0.97–1.01) no clear difference | 0.984× (0.966–1.001) no clear difference |
| Scroll, frame time p95 | 462.9 ms | 459.9 ms | 455.5 ms | 462.4 ms | 1.01× (0.96–1.06) no clear difference | 1.02× (0.95–1.08) no clear difference | 1.001× (0.954–1.127) no clear difference |
| Scroll, style recalc | 0.1 ms | 0.1 ms | 0.1 ms | 0.6 ms | 1.05× (0.19–6.53) no clear difference | 0.98× (0.20–6.28) no clear difference | 0.17× (0.10–1.26) no clear difference |
| Hover across rows, style recalc | 95.7 ms | 97.3 ms | 98.8 ms | 102.0 ms | 0.98× (0.88–1.19) no clear difference | 0.97× (0.88–1.13) no clear difference | 0.94× (0.84–1.09) no clear difference |
| JavaScript heap | 66.83 MB | 71.45 MB | 71.46 MB | 65.16 MB | 0.94× (0.93–0.94) lower | 0.94× (0.93–0.94) lower | 1.03× (1.03–1.03) higher |

## The same components, more of them

The scale curve asks how the cost grows. A generator writes the same components
for every implementation, each in its own idiom: tokens, a recipe and a font size
with its line height in every one, and in fixed shares a hover state, a
breakpoint, a relation and a value known only at runtime. Each size is built cold,
and the curve is read across the sizes, never from one of them. It runs on a
runner of its own beside the rest, so compare its numbers with each other, not
with the tables above.

**Build, cold, at every size**

|  | 100 | 1,000 | 10,000 |
| --- | --- | --- | --- |
| Kirana | 1.68 s | 2.39 s | 9.30 s |
| StyleX | 7.08 s | 45.47 s | 459.00 s |
| StyleX (SWC) | 2.40 s | 5.15 s | 34.35 s |
| Tailwind | 1.94 s | 2.49 s | 8.17 s |
| Kirana ÷ StyleX | 0.24× (0.23–0.24) lower | 0.05× (0.05–0.05) lower | 0.02× (0.02–0.02) lower |
| Kirana ÷ StyleX (SWC) | 0.70× (0.68–0.72) lower | 0.46× (0.45–0.48) lower | 0.27× (0.27–0.28) lower |
| Kirana ÷ Tailwind | 0.86× (0.85–0.90) lower | 0.96× (0.93–0.98) lower | 1.14× (1.11–1.17) higher |

**CSS + JavaScript, gzip, at every size**

|  | 100 | 1,000 | 10,000 |
| --- | --- | --- | --- |
| Kirana | 140.8 kB | 165.6 kB | 398.8 kB |
| StyleX | 147.3 kB | 184.4 kB | 527.9 kB |
| StyleX (SWC) | 146.9 kB | 184.2 kB | 527.8 kB |
| Tailwind | 172.4 kB | 206.4 kB | 522.7 kB |
| Kirana ÷ StyleX | 0.96× (0.96–0.96) lower | 0.90× (0.90–0.90) lower | 0.76× (0.76–0.76) lower |
| Kirana ÷ StyleX (SWC) | 0.96× (0.96–0.96) lower | 0.90× (0.90–0.90) lower | 0.76× (0.76–0.76) lower |
| Kirana ÷ Tailwind | 0.82× (0.82–0.82) lower | 0.80× (0.80–0.80) lower | 0.76× (0.76–0.76) lower |

**100 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 1.68 s | 7.08 s | 2.40 s | 1.94 s | 0.24× (0.23–0.24) lower | 0.70× (0.68–0.72) lower | 0.86× (0.85–0.90) lower |
| CSS | 25.7 kB | 31.9 kB | 32.7 kB | 185.4 kB | 0.81× (0.81–0.81) lower | 0.79× (0.79–0.79) lower | 0.14× (0.14–0.14) lower |
| CSS, gzip | 6.4 kB | 9.3 kB | 9.3 kB | 26.9 kB | 0.69× (0.69–0.69) lower | 0.69× (0.69–0.69) lower | 0.24× (0.24–0.24) lower |
| CSS, brotli | 5.4 kB | 8.3 kB | 8.3 kB | 21.6 kB | 0.65× (0.65–0.65) lower | 0.64× (0.64–0.64) lower | 0.25× (0.25–0.25) lower |
| JavaScript | 452.7 kB | 470.4 kB | 469.4 kB | 506.5 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.89× (0.89–0.89) lower |
| JavaScript, gzip | 134.4 kB | 138.0 kB | 137.6 kB | 145.5 kB | 0.97× (0.97–0.97) lower | 0.98× (0.98–0.98) lower | 0.92× (0.92–0.92) lower |
| CSS + JavaScript, gzip | 140.8 kB | 147.3 kB | 146.9 kB | 172.4 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.82× (0.82–0.82) lower |
| Style rules | 429 | 451 | 484 | 712 | not judged | not judged | not judged |
| Declarations | 511 | 611 | 645 | 1,081 | not judged | not judged | not judged |

**1,000 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 2.39 s | 45.47 s | 5.15 s | 2.49 s | 0.05× (0.05–0.05) lower | 0.46× (0.45–0.48) lower | 0.96× (0.93–0.98) lower |
| CSS | 33.2 kB | 42.1 kB | 48.3 kB | 202.0 kB | 0.79× (0.79–0.79) lower | 0.69× (0.69–0.69) lower | 0.16× (0.16–0.16) lower |
| CSS, gzip | 7.8 kB | 12.7 kB | 12.8 kB | 29.1 kB | 0.62× (0.62–0.62) lower | 0.61× (0.61–0.61) lower | 0.27× (0.27–0.27) lower |
| CSS, brotli | 6.0 kB | 10.7 kB | 10.8 kB | 22.3 kB | 0.55× (0.55–0.55) lower | 0.55× (0.55–0.55) lower | 0.27× (0.27–0.27) lower |
| JavaScript | 885.2 kB | 1.03 MB | 1.03 MB | 1.18 MB | 0.86× (0.86–0.86) lower | 0.86× (0.86–0.86) lower | 0.75× (0.75–0.75) lower |
| JavaScript, gzip | 157.8 kB | 171.7 kB | 171.3 kB | 177.3 kB | 0.92× (0.92–0.92) lower | 0.92× (0.92–0.92) lower | 0.89× (0.89–0.89) lower |
| CSS + JavaScript, gzip | 165.6 kB | 184.4 kB | 184.2 kB | 206.4 kB | 0.90× (0.90–0.90) lower | 0.90× (0.90–0.90) lower | 0.80× (0.80–0.80) lower |
| Style rules | 429 | 451 | 725 | 712 | not judged | not judged | not judged |
| Declarations | 511 | 611 | 886 | 1,081 | not judged | not judged | not judged |

**10,000 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 9.30 s | 459.00 s | 34.35 s | 8.17 s | 0.02× (0.02–0.02) lower | 0.27× (0.27–0.28) lower | 1.14× (1.11–1.17) higher |
| CSS | 101.0 kB | 134.9 kB | 189.2 kB | 353.1 kB | 0.75× (0.75–0.75) lower | 0.53× (0.53–0.53) lower | 0.29× (0.29–0.29) lower |
| CSS, gzip | 19.4 kB | 41.8 kB | 42.1 kB | 42.9 kB | 0.46× (0.46–0.46) lower | 0.46× (0.46–0.46) lower | 0.45× (0.45–0.45) lower |
| CSS, brotli | 10.9 kB | 31.0 kB | 31.3 kB | 28.1 kB | 0.35× (0.35–0.35) lower | 0.35× (0.35–0.35) lower | 0.39× (0.39–0.39) lower |
| JavaScript | 5.25 MB | 6.62 MB | 6.62 MB | 7.98 MB | 0.79× (0.79–0.79) lower | 0.79× (0.79–0.79) lower | 0.66× (0.66–0.66) lower |
| JavaScript, gzip | 379.4 kB | 486.1 kB | 485.6 kB | 479.8 kB | 0.78× (0.78–0.78) lower | 0.78× (0.78–0.78) lower | 0.79× (0.79–0.79) lower |
| CSS + JavaScript, gzip | 398.8 kB | 527.9 kB | 527.8 kB | 522.7 kB | 0.76× (0.76–0.76) lower | 0.76× (0.76–0.76) lower | 0.76× (0.76–0.76) lower |
| Style rules | 429 | 451 | 2,914 | 712 | not judged | not judged | not judged |
| Declarations | 511 | 611 | 3,075 | 1,081 | not judged | not judged | not judged |

## What it does not say

- **The machine is a shared CI runner.** Absolute times move from run to run,
  and GitHub does not promise the same processor twice: the run above names the
  one it had. Compare ratios within one run, never times from two runs.
- **The applications are one shadcn/ui port.** Many small components, shared
  tokens, and one large table. A codebase with other habits may measure
  otherwise, and the lab's corpus will grow.
- **The editor is not measured here yet.** The language server's latency and the
  time from saving a file to the updated stylesheet are from one developer
  machine, in
  [the benchmark notes](https://github.com/kirana-style/kirana/blob/main/packages/kirana/design-notes/benchmark-results.md).

The rules a quoted number has to meet, the fairness checks and the statistics are
in the lab's
[METHODOLOGY.md](https://github.com/kirana-style/kirana-lab/blob/main/METHODOLOGY.md).
