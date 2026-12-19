# Security Evidence

Date: 19 Dec 2026. Static site, no login/admin, synthetic lab data only.

## Live headers (GitHub Pages, curl -I 19 Dec 2026)
- Strict-Transport-Security: max-age=31556952
- Cache-Control: max-age=600, ETag present
- GitHub Pages does not allow custom CSP/X-Frame-Options headers; documented platform limit.
- Mitigation: CSP + noindex meta on all 11 nested lab pages; no inline event handlers in labs;
  no secrets in repo (env files never committed); workflow permissions contents:read, actions pinned.

## Dependencies
- Site: zero runtime dependencies (static HTML/CSS/JS, no CDN).
- Labs: pinned lockfiles where used; examples run locally with synthetic data.
- External requests: none required for reading; outbound links are references only.

## Content safety
- Copyable examples teach parameterized queries, authz checks, secret handling, upload limits.
- No tracking/analytics scripts in course pages.
