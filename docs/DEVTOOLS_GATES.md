# DevTools-Emulation Gate Evidence

Run on 21 December 2026 against the local static build (all 40 top-level
routes: 34 courses, 5 hub pages, 404) in headless Chromium, using Chrome
DevTools-equivalent emulation: CDP accessibility tree, axe-core rules,
device viewports and 200% zoom-equivalent viewports. This is the accepted
substitute for physical-device and manual checks. It is not a human
screen-reader speech session and not live PageSpeed field data; those
limits are recorded at the end.

## Accessibility tree and semantics (screen-reader substitute)

- CDP `Accessibility.getFullAXTree` on all 40 routes: 33,009
  accessibility nodes inspected.
- Unnamed interactive elements (button, link, textbox, checkbox, radio,
  combobox, slider, switch, tab, menuitem, searchbox, spinbutton with an
  empty accessible name): **0 on every route**.
- Every route: exactly one `h1`, a `main` landmark, `lang="en"`, no
  duplicate IDs, no broken `aria-labelledby` / `aria-describedby` /
  `aria-controls` references, no heading-level skips, no positive
  `tabindex`, no images without `alt`, no broken images.
- axe-core (all default rules) on all 40 routes: **0 violations**
  after the fixes below (first pass found 126 violating nodes).
- Keyboard: 25 Tab stops each on home, JavaScript course, practice and
  AWS DevOps track; every focused element was visible with an outline or
  shadow indicator.

### Defects found and fixed in this pass

- Current-item pill in the course outline and hub sidebar was white text
  on `#0e9594` (contrast about 3.4:1, fails WCAG AA 4.5:1). Darkened to
  `#076b66` in `ui-standard.css`.
- AWS DevOps weekly-plan article cards kept dark body text on their dark
  navy card background (64 contrast failures). Card text is now light on
  the dark card.
- DSA binary-search cell labels kept dark text on dark cells. Cell text
  is now light, probe cell stays dark on mint.
- Skip links sat outside any landmark (axe `region`). The shared UI
  script now moves each skip link into the banner header as its first
  focusable element.
- GCP course introduction `header` created a second banner landmark. It
  is now a labelled `section` (region landmark).
- AWS course mobile-nav toggle pointed `aria-controls` at a missing
  `sideNav` ID. It now controls the real `nav` element, and the toggle
  script reads the same ID.
- Code line-numbering cloned `code` elements per line, duplicating IDs
  (for example `patch-demo` appeared 9 times on the Git course). Clones
  no longer carry the ID.
- Asset cache-busts bumped: `ui-standard.css?v=12`,
  `ui-standard.js?v=12`, `course-reader.js?v=10`, including the three
  index generators.

## 200% zoom

200% browser zoom on a 1440×900 window leaves a 720×450 CSS viewport;
on 1280×800 it leaves 640×400. Both were emulated at device scale
factor 2 on all 40 routes (80 loads):

- Page-level horizontal overflow: **0 routes**.
- Genuine clipping (content extending past the viewport outside an
  intentional scrollable code/table region): **0 routes**.
- Page errors: **0**.

## Final UI review, all routes

- Desktop 1440×900 and mobile 390×844 (touch emulation) screenshots of
  all 40 routes (80 captures) with automated checks: 0 page overflow,
  0 genuine clipping, 0 console errors, 0 page errors on both form
  factors.
- Representative captures (home desktop, JavaScript mobile, AWS DevOps
  desktop, DSA mobile) were visually inspected: Theme A navy/teal,
  readable cards, current-lesson pill, mobile bottom navigation and
  reader bar all render as designed. Automated checks cover every
  route; human inspection covered the representative set, not all 80
  captures pixel by pixel.

## Lighthouse / PageSpeed

Lighthouse 12.6.1 against the local build (this sandbox is limited to
about 1.5 shared CPUs, so performance scores are depressed versus CI;
accessibility, best practices and SEO are unaffected):

| Page / form factor | Perf | A11y | Best practices | SEO | LCP | TBT | CLS |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home, mobile | 71 | 100 | 100 | 100 | 1.5 s | 2,120 ms | 0 |
| Home, desktop | 88 | 100 | 100 | 100 | 0.7 s | 260 ms | 0 |
| JavaScript course, mobile | 43 | 100 | 100 | 100 | 5.1 s | 5,350 ms | 0 |
| Learning path, mobile | 68 | 100 | 100 | 100 | 2.5 s | 2,710 ms | 0 |
| AWS DevOps track, mobile | 54 | 100 | 100 | 100 | 4.1 s | 4,670 ms | 0 |

CI Lighthouse evidence (hub routes 99–100 performance, 100/100/100
elsewhere) remains in `docs/PERFORMANCE.md`. Live PageSpeed Insights
could not be run on 21 December 2026: the public API quota was
exhausted (HTTP 429) and headless Chrome hit an interstitial on the
deployed URL, although the live URL itself returned HTTP 200. Field
data therefore remains unmeasured; no field score is claimed.

## Honest limits

- Accessibility-tree, axe and keyboard evidence substitutes for, but is
  not identical to, a human screen-reader speech session (VoiceOver,
  NVDA or TalkBack). Speech order and verbosity were not heard.
- Zoom was emulated at the exact CSS viewports 200% zoom produces, not
  by pressing the browser zoom control.
- Lighthouse numbers above are local lab runs under CPU throttling, not
  live PageSpeed or field data.
- Screenshots were machine-checked on all routes and human-inspected on
  a representative set.
