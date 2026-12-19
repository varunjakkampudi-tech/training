# Visual QA — develop

Verified commit: e78278ddc442fce962348d1567709a090655b997 (19 Dec 2026). CI run [#284](https://github.com/varunjakkampudi-tech/training/actions/runs/50514563365) passed.

## Automated browser coverage

Pinned Playwright Chromium checked the 34 live lessons with JavaScript enabled. The layout matrix covers 12 widths (320, 360, 390, 430, 768, 834, 900, 901, 1024, 1280, 1440, 1920 CSS px) in normal colors and two forced-colors cases (390 and 1280 px): 476 lesson/viewport/color cases.

The same run checked reduced-motion behavior, one main landmark and h1, page overflow, clipped content, the responsive reader toggle and drawer, visible focus, and browser errors. Separate browser tests checked the keyboard-operated reader toggle at 1024/901/768/390/320 px; keyboard navigation, quiz disclosure, table-region horizontal scrolling and focus; script-disabled navigation; and AI course diagrams/skip link.

A separate 200% default-font preference check covers all 34 lessons at 320 and 1280 px (68 cases). The no-JavaScript reflow suite checks each lesson at 320 and 1280 px, the JavaScript-enabled 320 px layout, and a semantic, named, keyboard-scrollable table region.

The run passed all browser tests. The existing static CI jobs also passed on Ubuntu 24.04 and Windows 2025, including the 34-route/2,105-link validator, the 40-page accessibility/page-weight budget, Python tests, and JavaScript sample tests.

## Limits and remaining checks

These are browser geometry, interaction, keyboard and accessibility-basics checks; they are not pixel-diff screenshot baselines. This run did not capture or inspect screenshots, exercise physical iOS/Android devices, test actual browser zoom at 200%, test screen-reader speech, or run Lighthouse. Those remain separate verification items. The automated browser matrix uses Chromium; cross-browser layout and assistive-technology confirmation remain pending.
