# Benchmarks
Source: https://site.kirana-style.workers.dev/docs/project/benchmarks

# Benchmarks

Every number the site quotes comes from
[kirana-lab](https://github.com/kirana-style/kirana-lab), a public repository
that builds the same three applications three ways: with the published Kirana
release, with a StyleX port and with the Tailwind original. The StyleX port is
built twice, by StyleX's Babel plugin and by its Rust compiler on SWC, so a
comparison with StyleX holds whichever one you use. It measures on every Kirana
release and once a week, so an update to StyleX or Tailwind shows up too, and the
site takes the newest run through a pull request.

The figures below are Kirana 0.4.6.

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
| Kirana | 0.4.6, from npm |
| Date | 2026-12-07 |
| Versions | @stylexjs/stylex 0.19.2, @stylexjs/unplugin 0.19.2, @stylexswc/unplugin 0.20.1, @stylexswc/rs-compiler 0.20.1, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, vite 8.3.8, react 19.3.1 |
| Machine | GitHub-hosted runner, 4 cores (Intel(R) Xeon(R) 6973P-C), 16 GB, Linux 7.0.0-1020-azure |
| Tools | Node.js 26.3.0, Bun 1.4.3, Chrome 158.0.8127.107 |
| Rounds | 10 cold builds per app after 1 warm-up; 20 browser runs; 20 rounds at each large-dom size; 10 cold builds at each scale-curve size |
| Scale curve | its own GitHub-hosted runner, 4 cores (AMD EPYC 9V45), 16 GB |
| Conformance | web passed, blocks passed, examples passed, large-dom passed, scale-curve/100 passed, scale-curve/1000 passed, scale-curve/10000 passed |
| Run | https://github.com/kirana-style/kirana-lab/actions/runs/47828196621 |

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

- Layout, apps/web, CPU throttled 6×, about 6199 elements: 1.07× StyleX (1.02–1.11)
- Layout, apps/web, CPU throttled 6×, about 6199 elements: 1.07× StyleX (SWC) (1.01–1.12)
- Frame time, p95, apps/web, CPU throttled 6×, about 6199 elements: 1.051× StyleX (1.004–1.098)
- Filter, to the next frame, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.09× Tailwind (1.04–1.12)
- JavaScript heap, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.006× Tailwind (1.004–1.009)
- Filter, to the next frame, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.07× Tailwind (1.03–1.09)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.11× StyleX (1.03–1.27)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.11× StyleX (SWC) (1.01–1.31)
- JavaScript heap, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.03× Tailwind (1.03–1.03)
- Build, cold, the scale curve, 10,000 components: 1.15× Tailwind (1.11–1.16)

## Build and output

Builds are each app's own `vite build`, cold (its output and Vite's cache removed
first), and interleaved, so a round builds Kirana, StyleX, StyleX (SWC) and
Tailwind in turn and a machine that slows down slows them all. Sizes are every client asset of the
type, each compressed on its own as a browser receives it: gzip at level 9,
brotli at quality 11.

### All three apps

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 6.79 s | 22.55 s | 10.52 s | 7.27 s | 0.30× (0.30–0.31) lower | 0.65× (0.63–0.65) lower | 0.93× (0.91–0.95) lower |
| CSS | 224.8 kB | 227.8 kB | 232.6 kB | 586.6 kB | 0.99× (0.99–0.99) lower | 0.97× (0.97–0.97) lower | 0.38× (0.38–0.38) lower |
| CSS, gzip | 50.7 kB | 62.4 kB | 62.9 kB | 86.5 kB | 0.81× (0.81–0.81) lower | 0.81× (0.81–0.81) lower | 0.59× (0.59–0.59) lower |
| CSS, brotli | 42.5 kB | 55.2 kB | 55.6 kB | 68.8 kB | 0.77× (0.77–0.77) lower | 0.77× (0.77–0.77) lower | 0.62× (0.62–0.62) lower |
| JavaScript | 4.89 MB | 5.01 MB | 4.97 MB | 5.09 MB | 0.97× (0.97–0.97) lower | 0.98× (0.98–0.98) lower | 0.96× (0.96–0.96) lower |
| JavaScript, gzip | 1.56 MB | 1.64 MB | 1.62 MB | 1.61 MB | 0.95× (0.95–0.95) lower | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower |
| CSS + JavaScript, gzip | 1.61 MB | 1.70 MB | 1.68 MB | 1.69 MB | 0.95× (0.95–0.95) lower | 0.96× (0.96–0.96) lower | 0.95× (0.95–0.95) lower |
| Style rules | 4,153 | 3,884 | 4,022 | 2,467 | not judged | not judged | not judged |
| Declarations | 4,606 | 4,376 | 4,505 | 3,681 | not judged | not judged | not judged |

Style rules and declarations are shown without a verdict: an atomic stylesheet
always has more, smaller rules, and what that costs is measured by the sizes and
the browser times.

### apps/web

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 1.75 s | 4.31 s | 2.65 s | 1.97 s | 0.41× (0.39–0.43) lower | 0.66× (0.65–0.70) lower | 0.89× (0.86–0.92) lower |
| CSS | 65.1 kB | 65.1 kB | 66.5 kB | 184.1 kB | 1.000× (1.000–1.000) lower | 0.98× (0.98–0.98) lower | 0.35× (0.35–0.35) lower |
| CSS, gzip | 14.6 kB | 17.7 kB | 17.9 kB | 26.7 kB | 0.83× (0.83–0.83) lower | 0.82× (0.82–0.82) lower | 0.55× (0.55–0.55) lower |
| CSS, brotli | 12.4 kB | 15.8 kB | 15.9 kB | 21.4 kB | 0.78× (0.78–0.78) lower | 0.78× (0.78–0.78) lower | 0.58× (0.58–0.58) lower |
| JavaScript | 852.1 kB | 875.1 kB | 874.3 kB | 889.5 kB | 0.97× (0.97–0.97) lower | 0.97× (0.97–0.97) lower | 0.96× (0.96–0.96) lower |
| JavaScript, gzip | 274.0 kB | 284.9 kB | 284.6 kB | 282.4 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower |
| CSS + JavaScript, gzip | 288.6 kB | 302.6 kB | 302.5 kB | 309.1 kB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 0.93× (0.93–0.93) lower |
| Style rules | 1,145 | 1,060 | 1,102 | 724 | not judged | not judged | not judged |
| Declarations | 1,291 | 1,224 | 1,263 | 1,090 | not judged | not judged | not judged |

### apps/blocks

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 2.54 s | 10.33 s | 4.08 s | 2.69 s | 0.25× (0.24–0.25) lower | 0.62× (0.61–0.64) lower | 0.94× (0.92–0.97) lower |
| CSS | 78.1 kB | 80.8 kB | 82.5 kB | 203.9 kB | 0.97× (0.97–0.97) lower | 0.95× (0.95–0.95) lower | 0.38× (0.38–0.38) lower |
| CSS, gzip | 17.6 kB | 22.0 kB | 22.2 kB | 30.2 kB | 0.80× (0.80–0.80) lower | 0.79× (0.79–0.79) lower | 0.58× (0.58–0.58) lower |
| CSS, brotli | 14.8 kB | 19.4 kB | 19.5 kB | 23.9 kB | 0.76× (0.76–0.76) lower | 0.76× (0.76–0.76) lower | 0.62× (0.62–0.62) lower |
| JavaScript | 1.93 MB | 1.99 MB | 1.97 MB | 2.04 MB | 0.97× (0.97–0.97) lower | 0.98× (0.98–0.98) lower | 0.95× (0.95–0.95) lower |
| JavaScript, gzip | 646.3 kB | 682.3 kB | 673.9 kB | 672.5 kB | 0.95× (0.95–0.95) lower | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower |
| CSS + JavaScript, gzip | 663.9 kB | 704.3 kB | 696.2 kB | 702.7 kB | 0.94× (0.94–0.94) lower | 0.95× (0.95–0.95) lower | 0.94× (0.94–0.94) lower |
| Style rules | 1,477 | 1,407 | 1,455 | 881 | not judged | not judged | not judged |
| Declarations | 1,631 | 1,571 | 1,616 | 1,298 | not judged | not judged | not judged |

### apps/examples

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 2.48 s | 7.96 s | 3.91 s | 2.61 s | 0.31× (0.30–0.32) lower | 0.63× (0.62–0.65) lower | 0.95× (0.92–0.97) lower |
| CSS | 81.6 kB | 81.9 kB | 83.5 kB | 198.6 kB | 0.997× (0.997–0.997) lower | 0.98× (0.98–0.98) lower | 0.41× (0.41–0.41) lower |
| CSS, gzip | 18.4 kB | 22.7 kB | 22.8 kB | 29.6 kB | 0.81× (0.81–0.81) lower | 0.80× (0.80–0.80) lower | 0.62× (0.62–0.62) lower |
| CSS, brotli | 15.4 kB | 20.0 kB | 20.1 kB | 23.5 kB | 0.77× (0.77–0.77) lower | 0.76× (0.76–0.76) lower | 0.65× (0.65–0.65) lower |
| JavaScript | 2.10 MB | 2.15 MB | 2.13 MB | 2.16 MB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.97× (0.97–0.97) lower |
| JavaScript, gzip | 641.4 kB | 675.2 kB | 663.4 kB | 652.3 kB | 0.95× (0.95–0.95) lower | 0.97× (0.97–0.97) lower | 0.98× (0.98–0.98) lower |
| CSS + JavaScript, gzip | 659.8 kB | 697.9 kB | 686.3 kB | 681.9 kB | 0.95× (0.95–0.95) lower | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower |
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
| Colour-scheme switch, style recalc | 990.0 ms | 975.5 ms | 1.00 s | 4.11 s | 1.01× (0.98–1.04) no clear difference | 0.99× (0.96–1.01) no clear difference | 0.24× (0.24–0.25) lower |
| Colour-scheme switch, recalcs | 10 | 10 | 10 | 11 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.91× (0.91–0.91) lower |
| Hover, style recalc | 9.7 ms | 7.1 ms | 8.6 ms | 26.3 ms | 1.37× (0.68–1.88) no clear difference | 1.13× (0.61–1.81) no clear difference | 0.37× (0.21–0.44) lower |
| Hover, recalcs | 19 | 19 | 19 | 41 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.46× (0.46–0.47) lower |
| Layout | 11.1 ms | 11.0 ms | 11.0 ms | 12.2 ms | 1.01× (0.93–1.06) no clear difference | 1.01× (0.93–1.07) no clear difference | 0.91× (0.84–0.95) lower |
| Frame time, p95 | 125.8 ms | 126.8 ms | 130.8 ms | 1.02 s | 0.99× (0.93–1.06) no clear difference | 0.96× (0.93–1.05) no clear difference | 0.12× (0.12–0.13) lower |

### CPU throttled 6×

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Colour-scheme switch, style recalc | 1.54 s | 1.52 s | 1.51 s | 6.10 s | 1.01× (0.99–1.04) no clear difference | 1.02× (0.98–1.06) no clear difference | 0.25× (0.25–0.26) lower |
| Colour-scheme switch, recalcs | 12 | 11 | 11 | 12 | 1.05× (0.92–1.10) no clear difference | 1.05× (0.92–1.10) no clear difference | 0.96× (0.92–1.05) no clear difference |
| Hover, style recalc | 11.9 ms | 11.0 ms | 10.1 ms | 36.1 ms | 1.09× (0.81–1.46) no clear difference | 1.18× (0.84–1.62) no clear difference | 0.33× (0.27–0.38) lower |
| Hover, recalcs | 19 | 19 | 19 | 39 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.49× (0.48–0.49) lower |
| Layout | 16.9 ms | 15.9 ms | 15.9 ms | 17.5 ms | 1.07× (1.02–1.11) higher | 1.07× (1.01–1.12) higher | 0.96× (0.91–1.01) no clear difference |
| Frame time, p95 | 206.2 ms | 196.1 ms | 195.4 ms | 1.57 s | 1.051× (1.004–1.098) higher | 1.055× (0.999–1.105) no clear difference | 0.13× (0.12–0.14) lower |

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
| CSS | 26.7 kB | 32.2 kB | 32.6 kB | 183.3 kB | 0.83× (0.83–0.83) lower | 0.82× (0.82–0.82) lower | 0.15× (0.15–0.15) lower |
| CSS, gzip | 6.8 kB | 9.4 kB | 9.4 kB | 26.6 kB | 0.72× (0.72–0.72) lower | 0.72× (0.72–0.72) lower | 0.25× (0.25–0.25) lower |
| CSS, brotli | 5.7 kB | 8.4 kB | 8.4 kB | 21.4 kB | 0.68× (0.68–0.68) lower | 0.68× (0.68–0.68) lower | 0.27× (0.27–0.27) lower |
| JavaScript | 412.5 kB | 416.6 kB | 415.6 kB | 439.6 kB | 0.99× (0.99–0.99) lower | 0.99× (0.99–0.99) lower | 0.94× (0.94–0.94) lower |
| JavaScript, gzip | 133.4 kB | 135.9 kB | 135.5 kB | 143.1 kB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.93× (0.93–0.93) lower |
| CSS + JavaScript, gzip | 140.2 kB | 145.3 kB | 144.8 kB | 169.7 kB | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower | 0.83× (0.83–0.83) lower |
| Style rules | 459 | 484 | 494 | 710 | not judged | not judged | not judged |
| Declarations | 545 | 644 | 655 | 1,079 | not judged | not judged | not judged |

**1,000 rows, CPU throttled 4×, about 22552 elements**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HTML | 3.92 MB | 4.33 MB | 4.33 MB | 5.76 MB | 0.91× (0.91–0.91) lower | 0.91× (0.91–0.91) lower | 0.68× (0.68–0.68) lower |
| class attributes | 1.38 MB | 1.78 MB | 1.78 MB | 3.20 MB | 0.78× (0.78–0.78) lower | 0.78× (0.78–0.78) lower | 0.43× (0.43–0.43) lower |
| Filter, to the next frame | 270.1 ms | 267.4 ms | 259.9 ms | 246.9 ms | 1.01× (0.95–1.06) no clear difference | 1.04× (0.98–1.06) no clear difference | 1.09× (1.04–1.12) higher |
| Filter, style recalc | 1.8 ms | 2.0 ms | 2.0 ms | 2.2 ms | 0.89× (0.80–1.11) no clear difference | 0.91× (0.81–1.09) no clear difference | 0.82× (0.70–0.94) lower |
| Filter, layout | 39.6 ms | 39.8 ms | 39.0 ms | 39.0 ms | 0.99× (0.95–1.02) no clear difference | 1.01× (0.98–1.04) no clear difference | 1.01× (0.97–1.04) no clear difference |
| Every row again, to the next frame | 1.32 s | 1.35 s | 1.30 s | 1.45 s | 0.98× (0.95–1.02) no clear difference | 1.02× (0.98–1.05) no clear difference | 0.91× (0.88–0.94) lower |
| Every row again, style recalc | 281.6 ms | 284.4 ms | 277.4 ms | 444.9 ms | 0.99× (0.93–1.03) no clear difference | 1.02× (0.98–1.05) no clear difference | 0.63× (0.61–0.66) lower |
| Every row again, layout | 378.3 ms | 390.8 ms | 377.0 ms | 379.2 ms | 0.968× (0.923–1.001) no clear difference | 1.004× (0.956–1.031) no clear difference | 0.998× (0.958–1.032) no clear difference |
| Scroll, frame time p95 | 87.1 ms | 82.4 ms | 86.2 ms | 89.2 ms | 1.06× (0.89–1.20) no clear difference | 1.01× (0.91–1.14) no clear difference | 0.98× (0.86–1.23) no clear difference |
| Scroll, style recalc | 1.2 ms | 1.0 ms | 1.0 ms | 2.2 ms | 1.24× (0.80–1.95) no clear difference | 1.14× (0.87–1.53) no clear difference | 0.54× (0.40–0.72) lower |
| Hover across rows, style recalc | 18.7 ms | 17.2 ms | 18.7 ms | 19.6 ms | 1.09× (0.74–1.33) no clear difference | 1.003× (0.774–1.302) no clear difference | 0.96× (0.74–1.16) no clear difference |
| JavaScript heap | 16.68 MB | 17.60 MB | 17.60 MB | 16.58 MB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 1.006× (1.004–1.009) higher |

**5,000 rows, CPU throttled 4×, about 112608 elements**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HTML | 19.60 MB | 21.63 MB | 21.63 MB | 28.77 MB | 0.91× (0.91–0.91) lower | 0.91× (0.91–0.91) lower | 0.68× (0.68–0.68) lower |
| class attributes | 6.90 MB | 8.88 MB | 8.88 MB | 15.96 MB | 0.78× (0.78–0.78) lower | 0.78× (0.78–0.78) lower | 0.43× (0.43–0.43) lower |
| Filter, to the next frame | 1.56 s | 1.64 s | 1.58 s | 1.47 s | 0.95× (0.94–0.99) lower | 0.99× (0.95–1.01) no clear difference | 1.07× (1.03–1.09) higher |
| Filter, style recalc | 3.0 ms | 9.2 ms | 8.5 ms | 7.5 ms | 0.32× (0.27–0.41) lower | 0.35× (0.28–0.52) lower | 0.40× (0.30–0.51) lower |
| Filter, layout | 332.5 ms | 300.0 ms | 299.3 ms | 293.0 ms | 1.11× (1.03–1.27) higher | 1.11× (1.01–1.31) higher | 1.13× (0.98–1.46) no clear difference |
| Every row again, to the next frame | 7.18 s | 7.18 s | 7.08 s | 8.08 s | 1.000× (0.983–1.035) no clear difference | 1.01× (0.98–1.05) no clear difference | 0.89× (0.88–0.92) lower |
| Every row again, style recalc | 1.85 s | 1.59 s | 1.57 s | 2.76 s | 1.16× (0.99–1.20) no clear difference | 1.173× (0.999–1.209) no clear difference | 0.67× (0.57–0.69) lower |
| Every row again, layout | 1.77 s | 2.07 s | 2.08 s | 1.99 s | 0.86× (0.83–0.93) lower | 0.85× (0.83–0.92) lower | 0.89× (0.87–0.96) lower |
| Scroll, frame time p95 | 469.9 ms | 512.7 ms | 517.1 ms | 475.6 ms | 0.92× (0.85–0.98) lower | 0.909× (0.854–0.999) lower | 0.99× (0.93–1.06) no clear difference |
| Scroll, style recalc | 0.1 ms | 0.1 ms | 0.2 ms | 0.6 ms | 1.28× (0.40–5.44) no clear difference | 0.55× (0.23–4.36) no clear difference | 0.19× (0.12–0.93) lower |
| Hover across rows, style recalc | 98.0 ms | 98.4 ms | 105.2 ms | 110.5 ms | 0.996× (0.798–1.177) no clear difference | 0.93× (0.76–1.11) no clear difference | 0.89× (0.73–1.15) no clear difference |
| JavaScript heap | 66.93 MB | 71.47 MB | 71.50 MB | 65.18 MB | 0.94× (0.94–0.94) lower | 0.94× (0.94–0.94) lower | 1.03× (1.03–1.03) higher |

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
| Kirana | 1.23 s | 1.74 s | 6.96 s |
| StyleX | 5.07 s | 31.90 s | 312.79 s |
| StyleX (SWC) | 1.87 s | 4.23 s | 28.77 s |
| Tailwind | 1.41 s | 1.83 s | 6.05 s |
| Kirana ÷ StyleX | 0.24× (0.24–0.25) lower | 0.05× (0.05–0.06) lower | 0.02× (0.02–0.02) lower |
| Kirana ÷ StyleX (SWC) | 0.66× (0.65–0.67) lower | 0.41× (0.41–0.43) lower | 0.24× (0.23–0.24) lower |
| Kirana ÷ Tailwind | 0.87× (0.86–0.89) lower | 0.95× (0.94–0.98) lower | 1.15× (1.11–1.16) higher |

**CSS + JavaScript, gzip, at every size**

|  | 100 | 1,000 | 10,000 |
| --- | --- | --- | --- |
| Kirana | 141.5 kB | 168.9 kB | 426.8 kB |
| StyleX | 147.3 kB | 184.5 kB | 528.0 kB |
| StyleX (SWC) | 147.0 kB | 184.3 kB | 527.9 kB |
| Tailwind | 172.4 kB | 206.5 kB | 522.7 kB |
| Kirana ÷ StyleX | 0.96× (0.96–0.96) lower | 0.92× (0.92–0.92) lower | 0.81× (0.81–0.81) lower |
| Kirana ÷ StyleX (SWC) | 0.96× (0.96–0.96) lower | 0.92× (0.92–0.92) lower | 0.81× (0.81–0.81) lower |
| Kirana ÷ Tailwind | 0.82× (0.82–0.82) lower | 0.82× (0.82–0.82) lower | 0.82× (0.82–0.82) lower |

**100 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 1.23 s | 5.07 s | 1.87 s | 1.41 s | 0.24× (0.24–0.25) lower | 0.66× (0.65–0.67) lower | 0.87× (0.86–0.89) lower |
| CSS | 26.0 kB | 31.9 kB | 32.7 kB | 185.4 kB | 0.82× (0.82–0.82) lower | 0.79× (0.79–0.79) lower | 0.14× (0.14–0.14) lower |
| CSS, gzip | 6.6 kB | 9.3 kB | 9.3 kB | 26.9 kB | 0.71× (0.71–0.71) lower | 0.70× (0.70–0.70) lower | 0.24× (0.24–0.24) lower |
| CSS, brotli | 5.5 kB | 8.3 kB | 8.3 kB | 21.6 kB | 0.67× (0.67–0.67) lower | 0.66× (0.66–0.66) lower | 0.26× (0.26–0.26) lower |
| JavaScript | 454.2 kB | 470.8 kB | 469.8 kB | 507.0 kB | 0.96× (0.96–0.96) lower | 0.97× (0.97–0.97) lower | 0.90× (0.90–0.90) lower |
| JavaScript, gzip | 134.9 kB | 138.0 kB | 137.6 kB | 145.5 kB | 0.98× (0.98–0.98) lower | 0.98× (0.98–0.98) lower | 0.93× (0.93–0.93) lower |
| CSS + JavaScript, gzip | 141.5 kB | 147.3 kB | 147.0 kB | 172.4 kB | 0.96× (0.96–0.96) lower | 0.96× (0.96–0.96) lower | 0.82× (0.82–0.82) lower |
| Style rules | 429 | 451 | 484 | 712 | not judged | not judged | not judged |
| Declarations | 511 | 611 | 645 | 1,081 | not judged | not judged | not judged |

**1,000 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 1.74 s | 31.90 s | 4.23 s | 1.83 s | 0.05× (0.05–0.06) lower | 0.41× (0.41–0.43) lower | 0.95× (0.94–0.98) lower |
| CSS | 33.9 kB | 42.1 kB | 48.2 kB | 202.0 kB | 0.81× (0.81–0.81) lower | 0.70× (0.70–0.70) lower | 0.17× (0.17–0.17) lower |
| CSS, gzip | 8.4 kB | 12.7 kB | 12.9 kB | 29.1 kB | 0.67× (0.67–0.67) lower | 0.66× (0.66–0.66) lower | 0.29× (0.29–0.29) lower |
| CSS, brotli | 6.5 kB | 10.7 kB | 10.8 kB | 22.3 kB | 0.61× (0.61–0.61) lower | 0.60× (0.60–0.60) lower | 0.29× (0.29–0.29) lower |
| JavaScript | 891.1 kB | 1.03 MB | 1.03 MB | 1.18 MB | 0.87× (0.87–0.87) lower | 0.87× (0.87–0.87) lower | 0.75× (0.75–0.75) lower |
| JavaScript, gzip | 160.4 kB | 171.8 kB | 171.4 kB | 177.4 kB | 0.93× (0.93–0.93) lower | 0.94× (0.94–0.94) lower | 0.90× (0.90–0.90) lower |
| CSS + JavaScript, gzip | 168.9 kB | 184.5 kB | 184.3 kB | 206.5 kB | 0.92× (0.92–0.92) lower | 0.92× (0.92–0.92) lower | 0.82× (0.82–0.82) lower |
| Style rules | 429 | 451 | 725 | 712 | not judged | not judged | not judged |
| Declarations | 511 | 611 | 886 | 1,081 | not judged | not judged | not judged |

**10,000 components**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 6.96 s | 312.79 s | 28.77 s | 6.05 s | 0.02× (0.02–0.02) lower | 0.24× (0.23–0.24) lower | 1.15× (1.11–1.16) higher |
| CSS | 106.2 kB | 134.9 kB | 189.2 kB | 353.1 kB | 0.79× (0.79–0.79) lower | 0.56× (0.56–0.56) lower | 0.30× (0.30–0.30) lower |
| CSS, gzip | 23.8 kB | 41.8 kB | 42.1 kB | 42.9 kB | 0.57× (0.57–0.57) lower | 0.56× (0.56–0.56) lower | 0.55× (0.55–0.55) lower |
| CSS, brotli | 14.6 kB | 31.0 kB | 31.3 kB | 28.1 kB | 0.47× (0.47–0.47) lower | 0.47× (0.47–0.47) lower | 0.52× (0.52–0.52) lower |
| JavaScript | 5.30 MB | 6.62 MB | 6.62 MB | 7.98 MB | 0.80× (0.80–0.80) lower | 0.80× (0.80–0.80) lower | 0.66× (0.66–0.66) lower |
| JavaScript, gzip | 403.0 kB | 486.2 kB | 485.7 kB | 479.8 kB | 0.83× (0.83–0.83) lower | 0.83× (0.83–0.83) lower | 0.84× (0.84–0.84) lower |
| CSS + JavaScript, gzip | 426.8 kB | 528.0 kB | 527.9 kB | 522.7 kB | 0.81× (0.81–0.81) lower | 0.81× (0.81–0.81) lower | 0.82× (0.82–0.82) lower |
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
