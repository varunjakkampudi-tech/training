# Visual QA — develop

Verified commit: e1da78637ca7b4726e9e10bd4790908dc9acdadd (19 Dec 2026). CI run [#286](https://github.com/varunjakkampudi-tech/training/actions/runs/50515262857) passed all jobs.

## Automated browser coverage

Pinned Playwright Chromium checked the 34 live lessons with JavaScript enabled. The layout matrix covers 12 widths (320, 360, 390, 430, 768, 834, 900, 901, 1024, 1280, 1440, 1920 CSS px) in normal colors and two forced-colors cases (390 and 1280 px): 476 lesson/viewport/color cases.

The Chromium run also checked reduced-motion behavior, one main landmark and h1, page overflow, clipped content, the responsive reader toggle and drawer, visible focus, and browser errors. Separate browser tests checked the keyboard-operated reader toggle at 1024/901/768/390/320 px; keyboard navigation, quiz disclosure, table-region horizontal scrolling and focus; script-disabled navigation; and AI course diagrams/skip link.

A 200% default-font preference check covers every lesson at 320 and 1280 px (68 cases). The no-JavaScript reflow suite checks each lesson at 320 and 1280 px, the JavaScript-enabled 320 px layout, and a semantic, named, keyboard-scrollable table region.

Firefox and WebKit run the 34-lesson reflow suite at 320 and 1280 px with JavaScript disabled, including semantic table scrolling and keyboard use. Chromium runs that suite with JavaScript both disabled and enabled. All three browser-engine jobs passed.

The static CI jobs passed on Ubuntu 24.04 and Windows 2025, including the 34-route/2,105-link validator, the 40-page accessibility/page-weight budget, Python tests, and JavaScript sample tests.

## Limits and remaining checks

These are browser geometry, interaction, keyboard and accessibility-basics checks; they are not pixel-diff screenshot baselines. This run did not capture or inspect screenshots, exercise physical iOS/Android devices, test actual browser zoom at 200%, test screen-reader speech, or run Lighthouse. Those remain separate verification items. Firefox and WebKit cover layout/reflow and semantic table interaction; the broader reader-toggle, keyboard-navigation and AI interaction suite runs in Chromium.

## Pixel screenshot review — 19 Dec 2026 (evening)

All 40 top-level routes were screenshot-captured in Chromium at desktop
1440x900, tablet 768x1024 and mobile 390x844 (120 captures) with
`examples/capture_visual_qa.mjs`. Retained evidence: contact sheets
`docs/visual-qa/contact-{desktop,tablet,mobile}.jpg` and
`docs/visual-qa/manifest.json` (per-capture SHA-256, byte size, horizontal
overflow, console errors). Individual captures are regenerable with the
script and are not committed.

Result: 0 routes with horizontal overflow at any width; no blank or broken
pages in the contact sheets; consistent navy/teal reader and hub styling.
The single flagged console error was the missing `/favicon.ico` on the 404
route, fixed by adding `favicon.svg` linked from every route. This is a
human-inspected contact-sheet review, not an automated pixel-diff baseline;
per-lesson scroll positions below the first viewport are covered by the
geometry matrix above, not by screenshots.
