# Visual QA

**Deployed state (20 Dec 2026):** the course/app files are live on `main`.
Verified release snapshot (20 Dec 2026): `develop` `4d952a0` with CI
run #378 successful and `main` `2447383` with CI run #379 and Pages
deployment #424 successful; all five CI jobs passed on each branch. Later
commits supersede those SHAs. The evidence below describes the automated
checks behind that release; older commit references are historical.

**Asset decision:** the four `designs/*-desktop-mobile.webp` reference
screens and three `docs/visual-qa/contact-*.jpg` contact sheets exist only
on `develop`. They are design-reference/QA evidence, not
deployed app assets, and are intentionally not promoted to `main`/Pages.
Course/app files on `develop` and deployed `main` are otherwise identical.

## Automated browser coverage

Pinned Playwright Chromium checked the 34 course pages with JavaScript enabled. The layout matrix covers 12 widths (320, 360, 390, 430, 768, 834, 900, 901, 1024, 1280, 1440, 1920 CSS px) in normal colors and two forced-colors cases (390 and 1280 px): 476 lesson/viewport/color cases.

The Chromium run also checked reduced-motion behavior, one main landmark and one `h1`, page overflow, clipped content, the responsive reader toggle and drawer, visible focus, and browser errors. Separate browser tests checked the keyboard-operated reader toggle at 1024/901/768/390/320 px; keyboard navigation, quiz disclosure, table-region horizontal scrolling and focus; script-disabled navigation; and AI course diagrams/skip link.

A 200% default-font preference check covers every lesson at 320 and 1280 px (68 cases). The no-JavaScript reflow suite checks each lesson at 320 and 1280 px, the JavaScript-enabled 320 px layout, and a semantic, named, keyboard-scrollable table region.

Firefox and WebKit run the 34-lesson reflow suite at 320 and 1280 px with JavaScript disabled, including semantic table scrolling and keyboard use. Chromium runs that suite with JavaScript both disabled and enabled. All three browser-engine jobs passed.

The static CI jobs passed on Ubuntu 24.04 and Windows 2025, including the 34-route/2,105-link validator, the 40-page accessibility/page-weight budget, Python tests, and JavaScript sample tests.

## Limits and remaining checks

Automated geometry, interaction, keyboard and accessibility-basics checks passed, but automated checks do not substitute for hands-on assistive-technology or device testing. The doubled default-font test (68 cases) is not equivalent to using browser zoom at 200%. Neither physical iOS/Android devices nor screen-reader speech was tested;
device checks use browser emulation. The screenshot matrix is not a pixel-diff baseline.

## Screenshot and Lighthouse evidence — 20 Dec 2026

Historical evidence run [#356](https://github.com/varunjakkampudi-tech/training/actions/runs/50535846941) passed on `develop` commit `1503a64be1aee7e86f81bd3a4f38afcca90e1fec`; the verified deployed snapshot is `main` `2447383` (Pages #424, CI #379, above).

- Chromium captured **160 screenshots**: all 40 top-level HTML routes at 1440x900 desktop, 768x1024 tablet, 390x844 mobile, and 320x720 small mobile.
- The capture manifest reports **zero horizontal overflow and zero console/page errors** across those screenshots.
- Overflow-offender classification (rerun 20 Dec 2026, `examples/capture_visual_qa.mjs`): elements wider than the viewport are classified by ancestor chain — intentional only when a scrollable container (code block or table region) fits the viewport and contains them; anything else is genuine clipping and fails the run. Result across 160 captures: **164 intentional-scrollable offenders** (60 code-token spans inside scrollable `pre` blocks; 104 table internals inside scrollable `table`/`.lesson-table-scroll` regions), **0 genuine-clipping offenders**, 0 page overflow, 0 console/page errors. The earlier manifest's 100 offenders were the same population capped at 8 per capture, now recorded uncapped with per-offender classification and container in `docs/visual-qa/manifest.json`.
- **Visual sign-off bar:** either (a) the automated 160-capture matrix
  above (0 page overflow, 0 genuine clipping, 0 console/page errors) plus
  representative human review of home and course-reader screenshots at
  desktop/mobile sizes against the selected navy/teal reference, or
  (b) human review of the `docs/visual-qa/contact-*.jpg` contact sheets
  covering all 40 routes. Bar (a) is met and is the current sign-off
  basis; bar (b) has not been claimed. Neither bar is a pixel-perfect
  comparison against the reference.
- The downloadable [training-visual-qa artifact](https://github.com/varunjakkampudi-tech/training/actions/runs/50535846941/artifacts/17328768465) contains screenshots, manifest and Lighthouse reports; GitHub expires it seven days after the 20 Dec 2026 run (about
27 Dec 2026); after that, rerun CI for fresh evidence.
- Lighthouse 13.9.1 runs in CI for five hub pages on mobile and the home page on desktop. Scores and limits are in [PERFORMANCE.md](./PERFORMANCE.md).

The screenshots show the actual static learning library. Reference-only user profiles, streaks, course ratings and personalized completion data are not fabricated because this app has no verified learner-account source for those values.

Still open: hands-on 200% browser zoom, exact-size device emulation, and
screen-reader speech/usability. Live PageSpeed field data is also not captured. Browser coverage details above describe the automated cases and their limits.

## DevTools emulation, 200% zoom and console pass — 20 December 2026

Chromium device emulation (Playwright contexts, the DevTools-equivalent
profiles agreed instead of physical devices) over all 40 routes:

| Profile | Routes | Console/page/request errors | Page overflow | Genuine clipping |
|---|---:|---:|---:|---:|
| iPhone 390×844, DSF 3, touch, Safari UA | 40 | 0 | 0 | 0 |
| Android 412×915, DSF 2.625, touch, Chrome UA | 40 | 0 | 0 | 0 |
| 200% zoom equivalent 720×450 CSS px (1440×900 @200%) | 40 | 0 | 0 | 0 |
| 200% zoom equivalent 640×400 CSS px (1280×800 @200%) | 40 | 0 | 0 | 0 |

Intentional scrollable code/table content was classified separately and is
not clipping. Interaction checks on the iPhone profile passed: catalog
search filters to "2 of 34 courses", reader More menu opens and Escape
closes it with focus returned to More, A+ measures 44×44, and the code
Wrap toggle sets `aria-pressed`. Screenshots of home, JavaScript reader
and practice were captured for each profile during the run.

Defects found and fixed in this pass: back links and Copy buttons below
44px tap height; five course pages (application security, CI/CD,
Kubernetes, observability, web platform) missing the shared UI
stylesheet; reader Next pager contrast (now #06554f on white text).
Remaining sub-24px items are inline text links and the skip link, which
is hidden until focused.
