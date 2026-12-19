# Performance Budgets

Date: 19 Dec 2026.

| Budget | Limit | Gate |
|---|---|---|
| HTML page weight | <= 1 MB per page | a11y/page-weight checker in CI, 40 pages |
| Runtime dependencies | 0 | static site, no CDN/framework |
| Images | SVG/text-first, lazy reveal | ui-standard IntersectionObserver |
| Fonts | system stack | no webfont download |
| JS | deferred shared reader/ui scripts | versioned assets |
| Cache | Pages max-age=600 + versioned CSS/JS | cache-bust on change |

Lighthouse scoring is not in CI (dependency-free CI decision); budgets above are the
regression gate. Manual Lighthouse/PageSpeed run remains an external check.
