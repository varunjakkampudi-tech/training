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

## Lighthouse re-run — 20 December 2026 (local, CPU-throttled sandbox)

Lighthouse 13.9.1 against the local static build. This sandbox is limited
to about 1.5 shared CPUs, so performance scores are depressed versus CI
and are recorded only as a regression signal; accessibility, best
practices and SEO are unaffected by CPU load. Live PageSpeed Insights
could not be run: the public API quota was exhausted (HTTP 429) and the
sandbox browser cannot reach the deployed site (interstitial), although
the live URL itself returned HTTP 200.

| Page / form factor | Perf | A11y | Best practices | SEO | LCP | TBT | CLS |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home, mobile | 78 | 100 | 100 | 100 | 1.8 s | 930 ms | 0 |
| Learning path, mobile | 72 | 100 | 100 | 100 | 1.6 s | 1,660 ms | 0 |
| Practice, mobile | 74 | 100 | 100 | 100 | 1.3 s | 1,410 ms | 0 |
| Interview practice, mobile | 82 | 100 | 100 | 100 | 1.4 s | 750 ms | 0 |
| Syllabus audit, mobile | 70 | 100 | 100 | 100 | 1.8 s | 2,030 ms | 0 |
| JavaScript course, mobile | 36 | 96 | 100 | 100 | 6.8 s | 9,310 ms | 0 |
| Home, desktop | 96 | 100 | 100 | 100 | 0.3 s | 160 ms | 0 |

The JavaScript course accessibility deduction was one color-contrast
failure on the reader Next pager, fixed after this run by darkening the
pager background to #06554f. Its performance score reflects the very
large single-page course under severe CPU throttling; CI Lighthouse on
the hub routes (table above) remains the comparable performance evidence.
