# Performance Budgets and Lighthouse Evidence

Date: 19 Dec 2026 (evening). Lighthouse 12.8.2, local Chromium against a
local static server (live PageSpeed API quota was exhausted, HTTP 429, and
the sandbox proxy blocks Chrome loading the live site, so these are local
runs, not PageSpeed field/lab data). Raw reports:
`docs/visual-qa/lh-*.json`.

| Page / form factor | Perf | A11y | Best practices | SEO | LCP | CLS | TBT | Bytes |
|---|---|---|---|---|---|---|---|---|
| Home, mobile | 72 | 100 | 96 | 100 | 2.3 s | 0 | 1630 ms | 34 KiB |
| Home, desktop | 75 | 100 | 100 | 100 | 0.5 s | 0.877 | 80 ms | 34 KiB |
| JavaScript course, mobile | 35 | 100 | 100 | 100 | 6.3 s | 0 | 3230 ms | 244 KiB |
| JavaScript course, desktop | 58 | 96 | 96 | 92 | 1.3 s | 0.198 | 670 ms | 244 KiB |

Honest limits: the sandbox VM has heavily throttled shared CPU, which
inflates main-thread/TBT and depresses performance scores (total byte weight
is only 34-244 KiB and bootup time <=0.7 s); treat performance numbers as a
floor, not production values. Desktop JavaScript a11y/SEO deductions were
traced to href-less sidebar section titles, an accessible-name mismatch and
the missing favicon, all fixed after that run; the re-run mobile course
report scores 100/100/100. Home desktop CLS came from the catalog rendering
after fetch; reserved space (`#sections` min-height) and cacheable
`courses.json` fetch were added after measurement and need a confirming
re-run on unthrottled hardware. A live PageSpeed run remains an external
check.

| Budget | Limit | Gate |
|---|---|---|
| HTML page weight | <= 1 MB per page | a11y/page-weight checker in CI, 40 pages |
| Runtime dependencies | 0 | static site, no CDN/framework |
| Images | SVG/text-first, lazy reveal | ui-standard IntersectionObserver |
| Fonts | system stack | no webfont download |
| JS | deferred shared reader/ui scripts | versioned assets |
| Cache | Pages max-age=600 + versioned CSS/JS | cache-bust on change |

Lighthouse is not in CI (dependency-free CI decision); budgets above are the
regression gate.
