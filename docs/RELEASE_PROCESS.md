# Release Process

- Only `main` (production, protected, deployed by GitHub Pages) and `develop`.
- Course/app trees match between branches; `develop` additionally holds seven
  reference/QA images that are not promoted to `main`. Snapshot promotion
  creates parallel branch history, so compare trees, not commit ancestry.
- Release tags use `vX.Y.Z` on `main`; `version.json` carries the current
  version.
- CI: catalog validator, accessibility/page-weight budget, copy scan,
  depth audit, Python suite, selected Node tests, Chromium/Firefox/WebKit
  browser checks, screenshot capture, and Lighthouse for five mobile hub
  routes plus desktop home.
- Remaining external checks: device emulation at exact phone sizes, actual
  200% browser zoom, screen-reader speech/usability, and live PageSpeed.
  Hosting is GitHub Pages from `main`; no custom domain is configured.
