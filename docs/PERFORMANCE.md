# Performance Budgets and Lighthouse Evidence

Verified on 20 Dec 2026 against `develop` commit `1503a64be1aee7e86f81bd3a4f38afcca90e1fec`, CI run [#356](https://github.com/varunjakkampudi-tech/training/actions/runs/50535846941). Lighthouse 13.9.1 audited the local static site in headless Chromium. This is repeatable CI lab evidence, not a live PageSpeed run or field-user data. The full JSON and HTML reports are in the [run's visual QA artifact](https://github.com/varunjakkampudi-tech/training/actions/runs/50535846941/artifacts/17328768465), retained for seven days after the 20 Dec 2026 run (until about
27 Dec 2026); after that, rerun CI for fresh evidence.

| Page / form factor | Perf | A11y | Best practices | SEO | FCP | LCP | TBT | CLS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Home, mobile | 100 | 100 | 100 | 100 | 1.2 s | 1.2 s | 0 ms | 0 |
| Learning path, mobile | 100 | 100 | 100 | 100 | 1.2 s | 1.2 s | 0 ms | 0 |
| Practice, mobile | 100 | 100 | 100 | 100 | 1.2 s | 1.2 s | 0 ms | 0 |
| Interview practice, mobile | 100 | 100 | 100 | 100 | 1.4 s | 1.4 s | 0 ms | 0 |
| Syllabus audit, mobile | 99 | 100 | 100 | 100 | 1.7 s | 1.7 s | 0 ms | 0 |
| Home, desktop | 94 | 100 | 100 | 100 | 1.2 s | 1.2 s | 0 ms | 0 |

Lighthouse coverage is currently limited to five hub routes on mobile and the home page on desktop. The 34 course routes and the 404 page are covered by responsive, semantic, accessibility-budget and browser checks, but do not yet have per-route Lighthouse scores. Scores can vary with runner load; these results should be treated as synthetic regression signals, not a production SLA.

## Budgets, practices, and automated gates

| Budget | Limit | Gate |
|---|---|---|
| HTML page weight | ≤ 1 MB per page | Accessibility/page-weight checker in CI across 40 pages |
| Runtime dependencies | 0 | Static site; no CDN or framework dependency |
| Images | SVG/text-first, lazy reveal | Shared UI script |
| Fonts | System stack | No webfont download |
| JavaScript | Deferred shared reader/UI scripts | Versioned assets |
| Cache | GitHub Pages `max-age=600`; versioned CSS/JS | Cache-bust on change |

## Still needed

- Run live PageSpeed Insights against the deployed `main` site.
- Compare with device emulation and varied network conditions before treating
  these synthetic results as a user-facing performance guarantee.
