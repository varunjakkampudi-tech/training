# Course delivery audit

This is a cross-catalog delivery check, not a mastery or accessibility certification. For what each course teaches and what still needs evidence, use the [curriculum matrix](./CURRICULUM.md), [practice index](./practice.html), and [interview practice](./interview-practice.html).

## What the browser found

At the baseline immediately before this change, real Windows Chrome 158 reported page-wide overflow on 21 of 29 listed lessons at 320 CSS pixels and on six at 1,280 CSS pixels. One other guide hid horizontal overflow at the page root. Examples, tables, and minimum grid sizes were pushing beyond the reading column. The separate runnable app fixtures are not covered by this result.

The shared stylesheet now keeps code, diagrams, and wide tables within their own containers. It does not clip the page root, change lesson text, turn tables into generic blocks, or require JavaScript. Table wrappers can receive keyboard focus and scroll sideways while the surrounding lesson stays still.

## Repeat the check

Node 22+, the pinned `examples/mui-settings` dependency, and an installed supported browser engine are required. Chromium is the default. No external site request is needed during the measured run. From the repository root:

```sh
npm ci --prefix examples/mui-settings
npm --prefix examples/mui-settings exec -- playwright-core install chromium firefox webkit
node --test examples/verify-course-reflow.test.mjs
```

The default run selects Chromium. Set `TRAINING_ENGINE` to `firefox` or `webkit` and rerun the final command for each; a missing engine fails instead of skipping. To use a preinstalled Chrome for the Chromium check, set `TRAINING_CHROMIUM` only for that run. The test opens each listed route at 320 and 1,280 CSS pixels with JavaScript disabled, asserts its reading area is not clipped, repeats the narrow viewport with JavaScript enabled, then uses a real arrow key to scroll one wide semantic table and verifies a named, visibly focused scroll region and a long code block that remains locally scrollable. Removing the stylesheet in a disposable browser must reintroduce page overflow. The two unlisted courses are not changed or counted.

## Windows cross-engine result

Before the GCP incident course was added, the same 29 public source guides passed at 320 and 1,280 CSS pixels with JavaScript disabled and at 320 pixels with JavaScript enabled in three installed desktop engines (87 route-engine pairs). Each run also passed the focused sample table, long-code scroll, and stylesheet-removal control. This is evidence for those combinations, not all responsive states, all tables by keyboard, native Safari, or installed consumer Firefox. [Playwright documents its patched browser builds and operating-system differences](https://playwright.dev/docs/browsers).

The later GCP course addition raised that Windows check to 30 public guides. The same width/script scenario matrix passed on Windows with Chrome 158, Playwright Firefox 155 and Playwright WebKit 26.6 (90 route-engine pairs). The original baseline and reduction numbers above remain historical.

## Current Chromium result

The public source tree at [Training #150](https://github.com/varunjakkampudi-tech/training/pull/150) lists 31 guides, excluding two unlisted catalog entries. Chromium 131.0.6778.0 on Linux passed all 93 guide/scenario checks: 320 and 1,280 CSS px with JavaScript disabled, and 320 CSS px with JavaScript enabled. The focused sample table keyboard-scroll, long code block and stylesheet-removal checks also passed. This run used local source files with external requests blocked. It does not extend the earlier Windows Firefox or WebKit results to the new 31-guide cohort.

## Evidence still needed

- Native Safari/mobile and manual assistive-technology behavior need their own device and screen-reader checks.
- Clipboard and visual inspection of every individual example remain separate; this test does not reproduce every guide's technical lab.
- Keep course-specific production, hosted, and specialist gaps in the existing matrix. A passing layout check does not change those evidence states.

[W3C guidance on reflow and content that requires two-dimensional layout](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)


## Current delivery snapshot — 20 December 2026

The current public catalog contains 34 listed guides. On `develop` commit
`1503a64`, CI run [#356](https://github.com/varunjakkampudi-tech/training/actions/runs/50535846941)
passed the static/core checks, responsive Chromium suite, and Firefox/WebKit
reflow suites. The latest screenshot run covered all 40 top-level HTML pages
(including hub/error pages) at 1440, 768, 390 and 320 CSS px: 160 captures,
zero page overflow and zero console/page errors. See
[`docs/VISUAL_QA.md`](./docs/VISUAL_QA.md) for exact scope and artifact.

This update supersedes the older “current Chromium result” cohort counts
above for the shared reader geometry check. It does not close the separate
115-topic syllabus-depth audit, individual lesson technical correctness
re-verification, actual browser zoom, physical device checks, or manual
screen-reader testing. The 34-course count is catalog review status, not a
claim that each learning outcome has been independently demonstrated.
