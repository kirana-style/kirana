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

The figures below are Kirana 0.4.4.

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
| Kirana | 0.4.4, from npm |
| Date | 2026-11-30 |
| Versions | @stylexjs/stylex 0.19.2, @stylexjs/unplugin 0.19.2, @stylexswc/unplugin 0.20.1, @stylexswc/rs-compiler 0.20.1, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, vite 8.3.8, react 19.3.1 |
| Machine | GitHub-hosted runner, 4 cores (INTEL(R) XEON(R) PLATINUM 8573C), 16 GB, Linux 7.0.0-1020-azure |
| Tools | Node.js 26.3.0, Bun 1.4.3, Chrome 158.0.8127.88 |
| Rounds | 10 cold builds per app after 1 warm-up; 20 browser runs; 20 rounds at each large-dom size; 10 cold builds at each scale-curve size |
| Scale curve | its own GitHub-hosted runner, 4 cores (Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz), 16 GB |
| Conformance | web passed, blocks passed, examples passed, large-dom passed, scale-curve/100 passed, scale-curve/1000 passed, scale-curve/10000 passed |
| Run | https://github.com/kirana-style/kirana-lab/actions/runs/46428901495 |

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

- Frame time, p95, apps/web, CPU throttled 4×, about 6199 elements: 1.04× StyleX (1.01–1.06)
- Layout, apps/web, CPU throttled 6×, about 6199 elements: 1.024× StyleX (1.002–1.064)
- Filter, to the next frame, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.06× Tailwind (1.03–1.08)
- JavaScript heap, the large-dom table, 1,000 rows, CPU throttled 4×, about 22552 elements: 1.007× Tailwind (1.004–1.010)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.16× StyleX (1.01–1.23)
- Filter, layout, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.09× StyleX (SWC) (1.01–1.17)
- Every row again, style recalc, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.14× StyleX (SWC) (1.13–1.16)
- JavaScript heap, the large-dom table, 5,000 rows, CPU throttled 4×, about 112608 elements: 1.03× Tailwind (1.03–1.03)
- Build, cold, the scale curve, 10,000 components: 1.18× Tailwind (1.17–1.20)

## Build and output

Builds are each app's own `vite build`, cold (its output and Vite's cache removed
first), and interleaved, so a round builds Kirana, StyleX, StyleX (SWC) and
Tailwind in turn and a machine that slows down slows them all. Sizes are every client asset of the
type, each compressed on its own as a browser receives it: gzip at level 9,
brotli at quality 11.

### All three apps

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Build, cold | 8.61 s | 29.34 s | 13.19 s | 9.11 s | 0.29× (0.29–0.30) lower | 0.65× (0.65–0.66) lower | 0.94× (0.94–0.95) lower |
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
| Build, cold | 2.24 s | 5.60 s | 3.27 s | 2.42 s | 0.40× (0.39–0.41) lower | 0.69× (0.67–0.70) lower | 0.92× (0.91–0.93) lower |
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
| Build, cold | 3.23 s | 13.46 s | 5.09 s | 3.36 s | 0.24× (0.24–0.24) lower | 0.64× (0.63–0.64) lower | 0.96× (0.95–0.97) lower |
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
| Build, cold | 3.13 s | 10.35 s | 4.86 s | 3.31 s | 0.30× (0.30–0.31) lower | 0.65× (0.64–0.65) lower | 0.95× (0.94–0.96) lower |
| CSS | 81.6 kB | 81.9 kB | 83.5 kB | 198.6 kB | 0.997× (0.997–0.997) lower | 0.98× (0.98–0.98) lower | 0.41× (0.41–0.41) lower |
| CSS, gzip | 18.4 kB | 22.7 kB | 22.8 kB | 29.6 kB | 0.81× (0.81–0.81) lower | 0.80× (0.80–0.80) lower | 0.62× (0.62–0.62) lower |
| CSS, brotli | 15.3 kB | 20.0 kB | 20.1 kB | 23.5 kB | 0.77× (0.77–0.77) lower | 0.76× (0.76–0.76) lower | 0.65× (0.65–0.65) lower |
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
| Colour-scheme switch, style recalc | 1.37 s | 1.36 s | 1.36 s | 5.08 s | 1.01× (0.99–1.03) no clear difference | 1.01× (0.99–1.03) no clear difference | 0.27× (0.26–0.27) lower |
| Colour-scheme switch, recalcs | 12 | 11 | 12 | 11 | 1.09× (0.92–1.20) no clear difference | 1.04× (0.91–1.20) no clear difference | 1.09× (0.95–1.09) no clear difference |
| Hover, style recalc | 10.4 ms | 10.7 ms | 10.5 ms | 24.9 ms | 0.97× (0.90–1.09) no clear difference | 0.99× (0.92–1.13) no clear difference | 0.42× (0.40–0.47) lower |
| Hover, recalcs | 19 | 19 | 19 | 39 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.49× (0.48–0.49) lower |
| Layout | 13.0 ms | 12.9 ms | 12.8 ms | 13.5 ms | 1.004× (0.971–1.038) no clear difference | 1.01× (0.98–1.04) no clear difference | 0.96× (0.93–0.98) lower |
| Frame time, p95 | 168.5 ms | 162.2 ms | 165.0 ms | 1.21 s | 1.04× (1.01–1.06) higher | 1.02× (0.98–1.06) no clear difference | 0.14× (0.13–0.14) lower |

### CPU throttled 6×

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Colour-scheme switch, style recalc | 2.05 s | 2.05 s | 2.05 s | 7.61 s | 0.997× (0.989–1.019) no clear difference | 0.998× (0.987–1.018) no clear difference | 0.27× (0.27–0.27) lower |
| Colour-scheme switch, recalcs | 11 | 11 | 11 | 11 | 1.000× (0.957–1.091) no clear difference | 1.000× (0.917–1.095) no clear difference | 1.000× (0.955–1.091) no clear difference |
| Hover, style recalc | 14.9 ms | 14.5 ms | 13.8 ms | 34.0 ms | 1.02× (0.91–1.16) no clear difference | 1.08× (0.92–1.21) no clear difference | 0.44× (0.38–0.47) lower |
| Hover, recalcs | 19 | 19 | 19 | 36 | 1.000× (1.000–1.000) no clear difference | 1.000× (1.000–1.000) no clear difference | 0.53× (0.52–0.53) lower |
| Layout | 19.5 ms | 19.0 ms | 18.9 ms | 20.2 ms | 1.024× (1.002–1.064) higher | 1.03× (0.99–1.07) no clear difference | 0.97× (0.94–1.01) no clear difference |
| Frame time, p95 | 269.1 ms | 271.6 ms | 267.1 ms | 1.84 s | 0.99× (0.97–1.02) no clear difference | 1.01× (0.98–1.04) no clear difference | 0.15× (0.14–0.15) lower |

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
| Filter, to the next frame | 282.4 ms | 283.6 ms | 284.6 ms | 267.4 ms | 0.996× (0.972–1.016) no clear difference | 0.99× (0.96–1.02) no clear difference | 1.06× (1.03–1.08) higher |
| Filter, style recalc | 1.8 ms | 1.8 ms | 1.8 ms | 2.4 ms | 0.99× (0.88–1.15) no clear difference | 0.999× (0.843–1.068) no clear difference | 0.75× (0.67–0.80) lower |
| Filter, layout | 41.5 ms | 42.2 ms | 42.8 ms | 41.4 ms | 0.99× (0.97–1.01) no clear difference | 0.97× (0.95–1.01) no clear difference | 1.002× (0.980–1.036) no clear difference |
| Every row again, to the next frame | 1.56 s | 1.55 s | 1.55 s | 1.73 s | 1.006× (0.999–1.017) no clear difference | 1.003× (0.990–1.015) no clear difference | 0.90× (0.89–0.91) lower |
| Every row again, style recalc | 361.6 ms | 360.7 ms | 364.9 ms | 586.2 ms | 1.002× (0.987–1.043) no clear difference | 0.99× (0.97–1.03) no clear difference | 0.62× (0.61–0.64) lower |
| Every row again, layout | 426.9 ms | 437.0 ms | 424.4 ms | 425.1 ms | 0.98× (0.96–0.99) lower | 1.01× (0.97–1.01) no clear difference | 1.004× (0.985–1.015) no clear difference |
| Scroll, frame time p95 | 100.8 ms | 99.3 ms | 100.6 ms | 102.5 ms | 1.02× (0.90–1.08) no clear difference | 1.001× (0.894–1.056) no clear difference | 0.98× (0.88–1.10) no clear difference |
| Scroll, style recalc | 0.2 ms | 0.7 ms | 1.3 ms | 2.1 ms | 0.33× (0.00–1.44) no clear difference | 0.19× (0.00–0.77) lower | 0.11× (0.00–0.44) lower |
| Hover across rows, style recalc | 21.1 ms | 24.8 ms | 24.2 ms | 25.3 ms | 0.85× (0.76–1.01) no clear difference | 0.87× (0.79–1.03) no clear difference | 0.835× (0.728–0.999) lower |
| JavaScript heap | 16.70 MB | 17.60 MB | 17.58 MB | 16.59 MB | 0.95× (0.95–0.95) lower | 0.95× (0.95–0.95) lower | 1.007× (1.004–1.010) higher |

**5,000 rows, CPU throttled 4×, about 112608 elements**

| Measure | Kirana | StyleX | StyleX (SWC) | Tailwind | Kirana ÷ StyleX | Kirana ÷ StyleX (SWC) | Kirana ÷ Tailwind |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HTML | 19.60 MB | 21.63 MB | 21.63 MB | 28.77 MB | 0.91× (0.91–0.91) lower | 0.91× (0.91–0.91) lower | 0.68× (0.68–0.68) lower |
| class attributes | 6.90 MB | 8.88 MB | 8.88 MB | 15.96 MB | 0.78× (0.78–0.78) lower | 0.78× (0.78–0.78) lower | 0.43× (0.43–0.43) lower |
| Filter, to the next frame | 1.58 s | 1.64 s | 1.67 s | 1.56 s | 0.97× (0.95–0.97) lower | 0.95× (0.93–0.97) lower | 1.013× (0.999–1.035) no clear difference |
| Filter, style recalc | 2.5 ms | 8.1 ms | 8.3 ms | 3.4 ms | 0.31× (0.25–0.51) lower | 0.30× (0.26–0.58) lower | 0.74× (0.67–0.84) lower |
| Filter, layout | 323.9 ms | 278.9 ms | 298.1 ms | 298.5 ms | 1.16× (1.01–1.23) higher | 1.09× (1.01–1.17) higher | 1.085× (0.998–1.143) no clear difference |
| Every row again, to the next frame | 8.27 s | 8.10 s | 8.07 s | 9.28 s | 1.02× (0.99–1.04) no clear difference | 1.024× (0.997–1.050) no clear difference | 0.89× (0.88–0.91) lower |
| Every row again, style recalc | 2.25 s | 2.01 s | 1.97 s | 3.51 s | 1.12× (0.98–1.15) no clear difference | 1.14× (1.13–1.16) higher | 0.64× (0.63–0.65) lower |
| Every row again, layout | 1.98 s | 2.28 s | 2.28 s | 2.17 s | 0.87× (0.85–0.89) lower | 0.87× (0.85–0.87) lower | 0.91× (0.89–0.92) lower |
| Scroll, frame time p95 | 442.6 ms | 473.2 ms | 448.1 ms | 432.5 ms | 0.94× (0.88–0.99) lower | 0.99× (0.94–1.02) no clear difference | 1.02× (0.99–1.06) no clear difference |
| Scroll, style recalc | 0.1 ms | 0.1 ms | 0.3 ms | 0.6 ms | 1.02× (0.37–4.39) no clear difference | 0.33× (0.13–3.45) no clear difference | 0.16× (0.10–0.71) lower |
| Hover across rows, style recalc | 90.4 ms | 91.5 ms | 94.1 ms | 96.5 ms | 0.99× (0.94–1.02) no clear difference | 0.96× (0.91–1.02) no clear difference | 0.94× (0.89–0.98) lower |
| JavaScript heap | 66.94 MB | 71.50 MB | 71.49 MB | 65.18 MB | 0.94× (0.94–0.94) lower | 0.94× (0.94–0.94) lower | 1.03× (1.03–1.03) higher |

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
| Kirana | 2.05 s | 2.87 s | 11.38 s |
| StyleX | 8.86 s | 53.90 s | 543.00 s |
| StyleX (SWC) | 3.17 s | 6.81 s | 43.89 s |
| Tailwind | 2.36 s | 2.97 s | 9.63 s |
| Kirana ÷ StyleX | 0.23× (0.23–0.23) lower | 0.05× (0.05–0.05) lower | 0.02× (0.02–0.02) lower |
| Kirana ÷ StyleX (SWC) | 0.65× (0.64–0.66) lower | 0.42× (0.42–0.43) lower | 0.26× (0.26–0.26) lower |
| Kirana ÷ Tailwind | 0.87× (0.86–0.88) lower | 0.97× (0.96–0.98) lower | 1.18× (1.17–1.20) higher |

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
| Build, cold | 2.05 s | 8.86 s | 3.17 s | 2.36 s | 0.23× (0.23–0.23) lower | 0.65× (0.64–0.66) lower | 0.87× (0.86–0.88) lower |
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
| Build, cold | 2.87 s | 53.90 s | 6.81 s | 2.97 s | 0.05× (0.05–0.05) lower | 0.42× (0.42–0.43) lower | 0.97× (0.96–0.98) lower |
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
| Build, cold | 11.38 s | 543.00 s | 43.89 s | 9.63 s | 0.02× (0.02–0.02) lower | 0.26× (0.26–0.26) lower | 1.18× (1.17–1.20) higher |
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
